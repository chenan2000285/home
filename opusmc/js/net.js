'use strict';
// ---------------------------------------------------------------------------
// 局域网多人（最多 10 人）
//
// 设计要点：
//  - 只用 WebRTC 点对点，游戏数据不出局域网；不配置 STUN，因此只有同一
//    局域网里的设备能真正连通。
//  - 「自动扫描房间」靠一个极轻的信令通道（Supabase Realtime broadcast），
//    只用来交换房间信息和 WebRTC 的 offer/answer/ICE，几 KB 流量。
//    频道名用「公网出口 IP 的哈希」生成，所以只有同一网络的人能互相看见。
//  - 房主是权威端：世界种子、方块改动、时间天气、生物都由房主模拟，
//    其他人只渲染 + 上报自己的位置和操作。
//  - 客机不写本地存档，退出即结束。
// ---------------------------------------------------------------------------
const NET = {
  MAX_PLAYERS: 10,                 // 含房主
  SIGNAL_URL: 'wss://hspmhmtnhirygxnffjgq.supabase.co/realtime/v1/websocket',
  SIGNAL_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhzcG1obXRuaGlyeWd4bmZmamdxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NzcwMDQsImV4cCI6MjExMjA1MzAwNH0.WTezrwA9h6yKXH1qvMxi9gij9N55-CZFfwB96ujPoxk',
  net: null,                       // 当前会话（Game.net）
};

function netRnd(n = 6) {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += c[Math.random() * c.length | 0];
  return s;
}
// 稳定哈希：用于把公网 IP 变成频道后缀（不传输明文 IP）
function netHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function netB64FromU16(arr) {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function netU16FromB64(b64) {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return new Uint16Array(bytes.buffer);
}
function netChunkPack(ch) {
  const e = encodeChunk(ch);
  return { b: netB64FromU16(e.b), m: netB64FromU16(e.m) };
}
function netChunkUnpack(rec) {
  return { b: netU16FromB64(rec.b), m: netU16FromB64(rec.m) };
}

// ---------------------------------------------------------------------------
// 极简 Phoenix / Supabase Realtime 客户端：一个频道，broadcast 收发
// ---------------------------------------------------------------------------
class NetSignal {
  constructor() {
    this.ws = null; this.channel = null; this.open = false;
    this.ref = 0; this.reconnectT = 0; this.alive = false;
    this.heartbeat = 0;
    this.onEvent = null;      // (event, payload) => void
    this.lastMsg = 0;         // 最后一次收到任何消息的时间（毫秒）
    this.onOpen = null;       // () => void
  }
  start(channel) {
    this.channel = channel; this.alive = true;
    this._connect();
  }
  stop() {
    this.alive = false;
    clearTimeout(this.reconnectT); clearInterval(this.heartbeat);
    if (this.ws) { try { this.ws.close(); } catch (e) { } }
    this.ws = null; this.open = false;
  }
  _connect() {
    if (!this.alive) return;
    const url = NET.SIGNAL_URL + '?apikey=' + encodeURIComponent(NET.SIGNAL_KEY) + '&vsn=1.0.0';
    let ws;
    try { ws = new WebSocket(url); } catch (e) { this._retry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
      this.lastMsg = Date.now();
      this.ref++;
      this._send({ topic: 'realtime:' + this.channel, event: 'phx_join', payload: { config: { broadcast: { ack: false, self: false } }, access_token: NET.SIGNAL_KEY }, ref: String(this.ref) });
      clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => {
        if (!this.open) return;
        // 服务器静默太久（半死连接）就主动断开重连，否则房间看着在线却收不到任何广播
        if (this.lastMsg && Date.now() - this.lastMsg > 45000) { try { ws.close(); } catch (e) { } return; }
        this._send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++this.ref) });
      }, 15000);
      if (this.onOpen) this.onOpen();
    };
    ws.onmessage = (ev) => {
      this.lastMsg = Date.now();
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.event === 'broadcast' && m.payload) {
        const evt = m.payload.event, data = m.payload.payload;
        if (this.onEvent) this.onEvent(evt, data);
      }
    };
    ws.onclose = () => { this.open = false; clearInterval(this.heartbeat); this._retry(); };
    ws.onerror = () => { try { ws.close(); } catch (e) { } };
  }
  _retry() {
    if (!this.alive) return;
    clearTimeout(this.reconnectT);
    this.reconnectT = setTimeout(() => this._connect(), 1500 + Math.random() * 1500);
  }
  _send(obj) {
    if (!this.ws || this.ws.readyState !== 1) return;
    try { this.ws.send(JSON.stringify(obj)); } catch (e) { }
  }
  broadcast(event, payload) {
    this._send({ topic: 'realtime:' + this.channel, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: String(++this.ref) });
  }
}

// ---------------------------------------------------------------------------
// 一次联机会话：房主 / 客机
// ---------------------------------------------------------------------------
class NetSession {
  constructor(game) {
    this.game = game;
    this.role = null;            // 'host' | 'guest'
    this.id = netRnd(6);
    this.name = '';
    this.room = '';              // 房间号
    this.roomInfo = null;        // 广播的房间信息
    this.sig = new NetSignal();
    this.netKey = '';
    this.peers = new Map();      // id -> {pc, dc, name, joined, host}
    this.rooms = new Map();      // roomId -> {info, t}
    this.players = new Map();    // id -> {name, slot}
    this.discovering = false;
    this.meAcc = 0; this.envAcc = 0; this.entAcc = 0;
    this.pendingChunks = null;
    this.joined = false;         // 客机：收到 welcome
    this.loaded = false;         // 客机：区块收完
    this.remotePlayers = new Map();
    this.pendingBlockSends = new Map();
    this.pendingMetas = new Map();
    this.suppress = 0;           // >0 时不广播方块（应用远端改动）
    this._eid = 0;
    this._picked = new Set();    // 客机已捡起、等待房主确认的物品 id
    this._pickSent = new Set();  // 客机已发出拾取请求的物品 id
    this._iceQ = new Map();      // id -> 收到远端描述前暂存的 ICE
    this._joinReq = null;        // 客机：重连后要补发的 join
    this.beWatch = new Map();    // 房主：key -> Set(peerId)，正在看这个箱子/熔炉的人
    this.beLock = new Map();     // 房主：key -> 正在使用容器的人（'host' 或 peerId）
    this.beLockT = new Map();    // 房主：key -> 锁的最后刷新时间
    this.remoteApply = 0;        // >0 表示正在应用远端方块改动（区别于本地预测）
    this._bePending = null;      // 客机：等待打开容器的坐标
    this._beWatching = null;     // 客机：当前打开的容器
    this.beAcc = 0;
  }

  get active() { return this.role === 'host' || this.role === 'guest'; }
  get connectedCount() { let n = 0; for (const p of this.peers.values()) if (p.joined) n++; return n; }
  get isHost() { return this.role === 'host'; }

  // ---- 名字 ----
  defaultName() {
    let n = '';
    try { n = localStorage.getItem('mcjs-net-name') || ''; } catch (e) { }
    if (!n) n = (window.CLOUD && CLOUD.st && CLOUD.st.name) || '玩家' + netRnd(2);
    return String(n).slice(0, 12);
  }
  setName(n) {
    this.name = String(n || '').trim().slice(0, 12) || this.defaultName();
    try { localStorage.setItem('mcjs-net-name', this.name); } catch (e) { }
  }

  // ---- 网络指纹（决定信令频道）----
  async resolveKey() {
    if (this.netKey) return this.netKey;
    let ip = '';
    try {
      const r = await fetch('https://ipinfo.io/json', { cache: 'no-store' });
      if (r.ok) ip = (await r.json()).ip || '';
    } catch (e) { }
    if (!ip) {
      try {
        const t = await (await fetch('https://www.cloudflare.com/cdn-cgi/trace', { cache: 'no-store' })).text();
        const m = t.match(/^ip=(.+)$/m); if (m) ip = m[1].trim();
      } catch (e) { }
    }
    // 同一局域网 IPv4 完全一致；IPv6 只比前 64 位
    const norm = ip ? (ip.indexOf(':') >= 0 ? ip.split(':').slice(0, 4).join(':') : ip) : 'offline';
    this.netKey = netHash('opusmc-lan-v1:' + norm);
    return this.netKey;
  }

  // ---- 发现 ----
  async startDiscovery() {
    if (this.discovering) return;
    this.discovering = true;
    await this.resolveKey();
    this.sig.onEvent = (evt, data) => this._onSignal(data);
    this.sig.onOpen = () => {
      if (this.role === 'host') this.broadcastAd();
      else {
        const j = this._joinReq;
        if (j && !this.joined) this.sig.broadcast('m', { k: 'join', room: j.room, to: j.host, from: this.id, name: this.name });
        this.sig.broadcast('m', { k: 'who', from: this.id });
      }
    };
    this.sig.start('opusmc-lan-' + this.netKey);
    this._discoTimer = setInterval(() => {
      if (this.role === 'host') this.broadcastAd();
      else if (this.discovering && !this.joined) this.sig.broadcast('m', { k: 'who', from: this.id });
      this._pruneRooms();
    }, 2500);
  }
  stopDiscovery() {
    this.discovering = false;
    clearInterval(this._discoTimer);
    this.sig.stop();
    this.rooms.clear();
  }
  _pruneRooms() {
    const now = performance.now();
    for (const [id, r] of this.rooms) if (now - r.t > 8000) this.rooms.delete(id);
  }

  broadcastAd() {
    if (this.role !== 'host' || !this.room) return;
    const g = this.game;
    this.sig.broadcast('m', {
      k: 'ad', room: this.room, host: this.id, name: this.name,
      players: 1 + this.connectedCount, max: NET.MAX_PLAYERS,
      world: g.worldMeta && g.worldMeta.name || '世界', mode: g.mode,
    });
    if (this.roomInfo) { this.roomInfo.players = 1 + this.connectedCount; this.roomInfo.t = performance.now(); }
  }

  _onSignal(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.k) {
      case 'ad': {
        if (m.host === this.id) return;
        this.rooms.set(m.room, { info: m, t: performance.now() });
        break;
      }
      case 'who': {
        if (this.role === 'host') this.broadcastAd();
        break;
      }
      case 'join': {
        if (this.role !== 'host' || m.room !== this.room || m.to !== this.id) return;
        this._acceptJoin(m.from, m.name || '玩家');
        break;
      }
      case 'full': {
        if (m.to !== this.id) return;
        this.game.ui.message('房间已满（最多 ' + NET.MAX_PLAYERS + ' 人）', '#FF5555');
        clearTimeout(this._joinT); clearInterval(this._joinRetry);
        this._joinReq = null;
        const sc = this.game.ui.screen;
        if (sc && sc._joining !== undefined) { sc._joining = false; if (sc.layout) sc.layout(); }
        this.leave();
        break;
      }
      case 'offer': {
        if (m.to !== this.id || this.role !== 'guest') return;
        this._onOffer(m.from, m.sdp);
        break;
      }
      case 'answer': {
        if (m.to !== this.id) return;
        const p = this.peers.get(m.from);
        if (p && p.pc) p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp })
          .then(() => this._flushIce(m.from, p.pc)).catch(() => { });
        break;
      }
      case 'ice': {
        if (m.to !== this.id) return;
        const p = this.peers.get(m.from);
        if (!p || !p.pc || !m.c) return;
        if (!p.pc.remoteDescription) {
          if (!this._iceQ.has(m.from)) this._iceQ.set(m.from, []);
          this._iceQ.get(m.from).push(m.c);
          return;
        }
        p.pc.addIceCandidate(m.c).catch(() => { });
        break;
      }
      case 'bye': {
        if (m.to && m.to !== this.id) return;
        this._dropPeer(m.from, m.reason);
        break;
      }
    }
  }

  // ---- 房主：开房 ----
  async hostRoom() {
    const g = this.game;
    this.role = 'host';
    this.setName(this.name || this.defaultName());
    // 同一 WiFi 里已有相同房间号就重取，否则两台设备的房间会互相顶掉
    for (let i = 0; i < 40; i++) {
      this.room = String(1000 + (Math.random() * 9000 | 0));
      if (!this.rooms.has(this.room)) break;
    }
    this.players.set(this.id, { name: this.name, slot: 0 });
    this.roomInfo = {
      k: 'ad', room: this.room, host: this.id, name: this.name, players: 1, max: NET.MAX_PLAYERS,
      world: g.worldMeta && g.worldMeta.name || '世界', mode: g.mode,
    };
    await this.startDiscovery();
    // 先听 400ms 别人的房间广播，这样撞号时能避开
    await new Promise(r => setTimeout(r, 400));
    this.broadcastAd();
    return this.room;
  }

  _acceptJoin(from, name) {
    if (!this.room) return;
    if (this.peers.size >= NET.MAX_PLAYERS - 1) {
      this.sig.broadcast('m', { k: 'full', to: from, from: this.id });
      return;
    }
    if (this.peers.has(from)) return;
    const pc = new RTCPeerConnection({ iceServers: [] });
    const dc = pc.createDataChannel('mc', { ordered: true });
    const peer = { pc, dc, name, joined: false };
    this.peers.set(from, peer);
    this._wireDc(from, peer);
    // 对方可能根本收不到 offer（信令丢包 / 已经离开）：15 秒没连上就释放占位，
    // 否则 peers 里会堆一堆永远不连的幽灵，房间会一直显示"已满"
    clearTimeout(peer._joinDeadline);
    peer._joinDeadline = setTimeout(() => {
      const p2 = this.peers.get(from);
      if (p2 && !p2.joined) this._dropPeer(from, '');
    }, 15000);
    pc.onicecandidate = (e) => {
      if (e.candidate) this.sig.broadcast('m', { k: 'ice', to: from, from: this.id, c: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') { this._dropPeer(from, ''); return; }
      // 手机切后台/短暂抖动会先变 disconnected，给 8 秒恢复时间，避免被瞬间踢掉
      if (st === 'disconnected') {
        clearTimeout(peer._dcT);
        peer._dcT = setTimeout(() => {
          const s2 = pc.connectionState;
          if (s2 === 'disconnected' || s2 === 'failed') this._dropPeer(from, '');
        }, 8000);
      } else if (st === 'connected') clearTimeout(peer._dcT);
    };
    pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => {
      this.sig.broadcast('m', { k: 'offer', to: from, from: this.id, sdp: pc.localDescription.sdp });
    }).catch(() => this._dropPeer(from, ''));
  }

  // ---- 客机：加入 ----
  async joinRoom(roomId) {
    const g = this.game;
    const room = this.rooms.get(roomId);
    if (!room) { g.ui.message('房间已经关闭了', '#FF5555'); return; }
    this.role = 'guest';
    this.setName(this.name || this.defaultName());
    this.room = roomId;
    this.roomInfo = room.info;
    await this.startDiscovery();
    this._joinReq = { room: roomId, host: room.info.host };
    this._sendJoin();
    // 信令可能刚重连/还没 open：每秒重发一次 join，直到收到 welcome
    clearInterval(this._joinRetry);
    this._joinRetry = setInterval(() => {
      if (this.joined || !this.active) { clearInterval(this._joinRetry); return; }
      this._sendJoin();
    }, 1200);
    g.ui.message('正在连接「' + (room.info.world || '世界') + '」…', '#FFFF55');
    clearTimeout(this._joinT);
    this._joinT = setTimeout(() => {
      if (!this.joined) {
        this.game.ui.message('连接超时：请确认和房主在同一个 WiFi 下', '#FF5555');
        this.leave();
      }
    }, 15000);
  }

  _sendJoin() {
    const j = this._joinReq;
    if (!j || this.isHost) return;
    this.sig.broadcast('m', { k: 'join', room: j.room, to: j.host, from: this.id, name: this.name });
  }

  _flushIce(id, pc) {
    const q = this._iceQ.get(id);
    this._iceQ.delete(id);
    if (!q) return;
    for (const c of q) pc.addIceCandidate(c).catch(() => { });
  }

  _onOffer(from, sdp) {
    if (this.peers.has(from)) return;
    const pc = new RTCPeerConnection({ iceServers: [] });
    const peer = { pc, dc: null, name: '', joined: false, host: from };
    this.peers.set(from, peer);
    pc.onicecandidate = (e) => {
      if (e.candidate) this.sig.broadcast('m', { k: 'ice', to: from, from: this.id, c: e.candidate });
    };
    pc.ondatachannel = (e) => { peer.dc = e.channel; this._wireDc(from, peer); };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') { this._dropPeer(from, ''); return; }
      if (st === 'disconnected') {
        clearTimeout(peer._dcT);
        peer._dcT = setTimeout(() => {
          const s2 = pc.connectionState;
          if (s2 === 'disconnected' || s2 === 'failed') this._dropPeer(from, '');
        }, 8000);
      } else if (st === 'connected') clearTimeout(peer._dcT);
    };
    pc.setRemoteDescription({ type: 'offer', sdp })
      .then(() => this._flushIce(from, pc))
      .then(() => pc.createAnswer())
      .then(a => pc.setLocalDescription(a))
      .then(() => this.sig.broadcast('m', { k: 'answer', to: from, from: this.id, sdp: pc.localDescription.sdp }))
      .catch(() => this._dropPeer(from, ''));
  }

  _wireDc(id, peer) {
    const dc = peer.dc;
    if (!dc) return;
    dc.onopen = () => { clearTimeout(peer._joinDeadline); peer.joined = true; this._onPeerOpen(id); };
    dc.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m) this._onData(id, m);
    };
    dc.onclose = () => this._dropPeer(id, '');
    dc.onerror = () => this._dropPeer(id, '');
  }

  _onPeerOpen(id) {
    const g = this.game;
    if (this.isHost) {
      if (!this.players.has(id)) this.players.set(id, { name: this.peers.get(id).name || '玩家', slot: this.players.size });
      this._sendTo(id, {
        t: 'welcome', seed: g.world.seed, flat: !!g.world.flat, mode: g.mode,
        time: g.worldTime, weather: g.weather, rain: g.rainTarget,
        name: this.name, room: this.room, world: g.worldMeta && g.worldMeta.name || '世界',
        players: [...this.players].map(([pid, v]) => ({ id: pid, name: v.name })),
        spawn: [...g.player.pos], max: NET.MAX_PLAYERS,
      });
      this._sendChunks(id);
    } else {
      this._sendTo(id, { t: 'hello', name: this.name });
    }
  }

  _beSnapshot(be) {
    const m = { t: 'be', type: be.type, x: be.pos[0], y: be.pos[1], z: be.pos[2] };
    if (be.type === 'chest') m.slots = (be.slots || []).map(s => s ? { id: s.id, count: s.count, dmg: s.dmg || 0 } : null);
    else { m.input = be.input; m.fuel = be.fuel; m.output = be.output; m.burn = be.burn; m.burnMax = be.burnMax; m.cook = be.cook; }
    return m;
  }
  _fillBE(be, m) {
    if (m.type === 'chest' || be.type === 'chest') { be.slots = (m.slots || []).map(s => s ? { id: s.id, count: s.count, dmg: s.dmg || 0 } : null); }
    else {
      if (m.input !== undefined) be.input = m.input;
      if (m.fuel !== undefined) be.fuel = m.fuel;
      if (m.output !== undefined) be.output = m.output;
      if (m.burn !== undefined) be.burn = m.burn;
      if (m.burnMax !== undefined) be.burnMax = m.burnMax;
      if (m.cook !== undefined) be.cook = m.cook;
    }
  }
  // 这个坐标现在还是不是对应的容器：客机可能还开着已经被拆掉的箱子/熔炉，
  // 这时若按老坐标重建 be，物品会被写进空气里（能复制，也能吞掉）
  beValid(x, y, z, type) {
    const w = this.game.world;
    if (!w) return false;
    const id = w.getBlock(x, y, z);
    if (!id) return false;
    const b = BLOCKS[id];
    return !!(b && b.onUse === type);
  }
  _hostBE(x, y, z, type) {
    const g = this.game, be = g.getBlockEntity(x, y, z, type);
    if (type === 'chest' && (g.world.getMeta(x, y, z) & 8)) {
      g.fillLoot(be, x, y, z);
      g.world.setMeta(x, y, z, g.world.getMeta(x, y, z) & 7);
    }
    return be;
  }
  _applyBE(m) {
    const g = this.game, be = g.getBlockEntity(m.x, m.y, m.z, m.type);
    // 自己正打开这个容器时以本地改动为准，只在关闭时回传，避免被每秒推送覆盖丢物品
    if (this._beWatching === be) {
      if (be.type !== 'chest') {
        be.burn = m.burn; be.burnMax = m.burnMax; be.cook = m.cook;
        // 产物是房主烧出来的，必须同步过来，否则客机开着熔炉永远看不到新烧好的东西
        if (m.output !== undefined) be.output = m.output;
      }
      return;
    }
    this._fillBE(be, m);
    const pd = this._bePending;
    if (pd && pd.x === m.x && pd.y === m.y && pd.z === m.z) {
      this._bePending = null;
      clearTimeout(this._beT);
      this._beWatching = be;
      if (g.openNetContainer) g.openNetContainer(be);
      const hid = this.hostId();
      if (hid) this._sendTo(hid, { t: 'be_watch', x: m.x, y: m.y, z: m.z });
    }
  }
  beBusyName(x, y, z) {
    if (!this.isHost) return null;
    const owner = this.beLock.get(x + ',' + y + ',' + z);
    if (!owner || owner === this.id) return null;
    return (this.players.get(owner) || {}).name || '其他玩家';
  }
  lockBE(x, y, z) { if (this.isHost) { const k = x + ',' + y + ',' + z; this.beLock.set(k, this.id); this.beLockT.set(k, Date.now()); } }
  unlockBE(x, y, z) { if (this.isHost) { const k = x + ',' + y + ',' + z; this.beLock.delete(k); this.beLockT.delete(k); } }

  requestBE(x, y, z, type) {
    if (this.isHost) return false;
    const hid = this.hostId();
    if (!hid) return false;
    const pd = { x, y, z, type };
    this._bePending = pd;
    this._sendTo(hid, { t: 'be_get', x, y, z, type });
    // 房主没回应时退化成空容器，别让玩家点了箱子没反应
    clearTimeout(this._beT);
    this._beT = setTimeout(() => {
      if (this._bePending !== pd) return;
      // 房主没回应时不能拿一个本地空容器顶上：玩家一放东西就会把房主那边的真实内容覆盖掉
      this._bePending = null;
      this.game.ui.message('打开容器失败：房主没有响应', '#FF5555');
    }, 2000);
    return true;
  }
  sendBE(be) {
    if (this.isHost || !be || !be.pos) return;
    const hid = this.hostId();
    if (!hid) return;
    // 只发包里的槽位，不带烧炼进度，免得把房主的进度覆盖倒退
    const m = { t: 'be_set', type: be.type, x: be.pos[0], y: be.pos[1], z: be.pos[2] };
    if (be.type === 'chest') m.slots = (be.slots || []).map(s => s ? { id: s.id, count: s.count, dmg: s.dmg || 0 } : null);
    else { m.input = be.input; m.fuel = be.fuel; m.output = be.output; }
    this._sendTo(hid, m);
  }
  stopWatch(be) {
    const hid = this.hostId();
    if (hid && be && be.pos) this._sendTo(hid, { t: 'be_unwatch', x: be.pos[0], y: be.pos[1], z: be.pos[2] });
    this._beWatching = null;
  }

  playerInfo(id) {
    const nm = (this.players.get(id) || {}).name || '玩家';
    if (id === this.id) {
      const p = this.game.player;
      if (!p) return null;
      return { id, name: nm, x: p.pos[0], y: p.pos[1], z: p.pos[2], yaw: p.yaw, pitch: p.pitch, sneak: p.sneaking ? 1 : 0, hp: p.health, food: p.food, item: p.inv.held ? p.inv.held.id : -1, swing: p.swingT, creative: p.creative ? 1 : 0 };
    }
    const rp = this.remotePlayers.get(id);
    if (!rp) return null;
    return { id, name: nm, x: rp.x, y: rp.y, z: rp.z, yaw: rp.yaw, pitch: rp.pitch, sneak: rp.sneak, hp: rp.hp, food: rp.food, item: rp.item, swing: rp.swing };
  }

  _sendChunks(id) {
    const w = this.game.world;
    if (!w || !w.chunks) return;
    let list = [], bytes = 0;
    const flush = () => {
      if (!list.length) return;
      this._sendTo(id, { t: 'chunks', list, last: false });
      list = []; bytes = 0;
    };
    for (const ch of w.chunks.values()) {
      // modified 会在保存后被清零，所以还要看 savedChunks：凡是改动过的区块都补发
      const saved = w.savedChunks && w.savedChunks.has(ckey(ch.cx, ch.cz));
      if (!ch.modified && !saved) continue;
      const pack = netChunkPack(ch);
      const sz = pack.b.length + pack.m.length;
      // 单条 DataChannel 消息有上限，按体积切包，否则大区块会 send 失败且丢内容
      if (list.length && (bytes + sz > 180000 || list.length >= 8)) flush();
      list.push({ cx: ch.cx, cz: ch.cz, b: pack.b, m: pack.m });
      bytes += sz;
    }
    flush();
    this._sendTo(id, { t: 'chunks', list: [], last: true });
  }

  // ---- 发送 ----
  _sendTo(id, obj) {
    const p = this.peers.get(id);
    if (!p || !p.dc || p.dc.readyState !== 'open') return;
    try { p.dc.send(JSON.stringify(obj)); } catch (e) { }
  }
  broadcast(obj, except) {
    for (const id of this.peers.keys()) if (id !== except) this._sendTo(id, obj);
  }

  // ---- 数据回调 ----
  _onData(from, m) {
    const g = this.game;
    switch (m.t) {
      case 'hello': {
        if (!this.isHost) return;
        const peer = this.peers.get(from);
        if (peer) peer.name = String(m.name || '玩家').slice(0, 12);
        if (this.players.has(from)) this.players.get(from).name = peer.name;
        this.broadcastAd();
        break;
      }
      case 'welcome': {
        if (this.isHost) return;
        this._applyWelcome(m);
        break;
      }
      case 'chunks': {
        if (this.isHost) return;
        this._applyChunks(m);
        break;
      }
      case 'ready': {
        if (!this.isHost) return;
        const nm = (this.players.get(from) || {}).name || '玩家';
        this.broadcast({ t: 'spawn', id: from, name: nm }, from);
        g.ui.message(nm + ' 加入了游戏', '#55FF55');
        this.broadcastAd();
        break;
      }
      case 'me': {
        if (!this.isHost) return;
        let rp = this.remotePlayers.get(from);
        if (!rp) { rp = {}; this.remotePlayers.set(from, rp); }
        Object.assign(rp, m);
        // 房主自己也要创建远程玩家实体，否则看不到别人的形象
        const nm = (this.players.get(from) || {}).name || '玩家';
        this._applyRemotePlayer(Object.assign({ name: nm }, m));
        break;
      }
      case 'players': {
        if (this.isHost) return;
        for (const o of m.list) this._applyRemotePlayer(o);
        break;
      }
      case 'spawn': {
        if (this.isHost) return;
        this._applyRemotePlayer({ id: m.id, x: 0, y: 0, z: 0, name: m.name, yaw: 0, pitch: 0, sneak: 0, hp: 20, food: 20, item: -1, swing: 0 });
        g.ui.message((m.name || '玩家') + ' 加入了游戏', '#55FF55');
        break;
      }
      case 'leave': {
        this._removeRemote(m.id);
        break;
      }
      case 'meta': {
        const w2 = g.world;
        if (!w2 || !m.list) return;
        this.suppress++; this.remoteApply++;
        try { for (const b of m.list) { if (w2.isLoaded(b[0], b[2])) w2.setMeta(b[0], b[1], b[2], b[3]); } } finally { this.suppress--; this.remoteApply--; }
        if (this.isHost) this.broadcast({ t: 'meta', list: m.list }, from);
        break;
      }
      case 'blk': {
        if (this.isHost && m.list) {
          // 房主没加载的区块里客机放不了方块，回滚成空气
          const bad = [];
          for (const b of m.list) if (!g.world || !g.world.isLoaded(b[0], b[2])) bad.push([b[0], b[1], b[2], 0, 0]);
          if (bad.length) this._sendTo(from, { t: 'blk', list: bad });
        }
        this._applyBlocks(m.list);
        if (this.isHost) this.broadcast({ t: 'blk', list: m.list }, from);
        break;
      }
      case 'dig': {
        if (!this.isHost) return;
        const w = g.world;
        if (!w) return;
        if (!w.isLoaded(m.x, m.z)) {
          // 房主没加载这块，拒绝并把原方块还给客机，避免两边不一致
          if (m.oid != null) this._sendTo(from, { t: 'blk', list: [[m.x, m.y, m.z, m.oid, m.ometa | 0]] });
          return;
        }
        g.breakBlock(m.x, m.y, m.z, false, false, m.held ? { id: m.held.id, dmg: m.held.dmg || 0 } : null);
        if (g._netXp) { this._sendTo(from, { t: 'xp', n: g._netXp }); g._netXp = 0; }
        break;
      }
      case 'place': {
        if (!this.isHost) return;
        const w = g.world;
        if (!w || !w.isLoaded(m.x, m.z)) return;
        this.suppress++; this.remoteApply++;
        try { w.setBlock(m.x, m.y, m.z, m.id, m.meta | 0); } finally { this.suppress--; this.remoteApply--; }
        break;
      }
      case 'chat': {
        g.ui.message('<' + (m.name || '玩家') + '> ' + String(m.text || '').slice(0, 200), '#FFFFFF');
        if (this.isHost) this.broadcast({ t: 'chat', name: m.name, text: m.text }, from);
        break;
      }
      case 'env': {
        if (this.isHost) return;
        g.worldTime = m.time; g.weather = m.weather; g.rainTarget = m.rain;
        break;
      }
      case 'ents': {
        if (this.isHost) return;
        this._applyEnts(m);
        break;
      }
      case 'pick': {
        if (!this.isHost) return;
        const e = g.entities.find(en => en.netId === m.id && en instanceof ItemEntity);
        if (e && !e.dead) {
          e.dead = true;
          this._sendTo(from, { t: 'got', id: m.id, sid: e.stack.id, count: e.stack.count, dmg: e.stack.dmg || 0 });
        }
        break;
      }
      case 'hit': {
        if (!this.isHost) return;
        const e = g.entities.find(en => en.netId === m.id && en instanceof Mob);
        if (e && !e.dead) {
          // 客机没有本地 Mob 实体，伤害在房主这边结算，掉落物再由房主同步回去
          e.hurt(Math.max(1, m.dmg | 0), { type: 'player', player: true, knockFrom: m.from, knock: m.knock ?? 0.4 });
          this.broadcast({ t: 'hitfx', id: m.id });
        }
        break;
      }
      case 'hitfx': {
        if (this.isHost) return;
        const e = g.netEntities && g.netEntities.get('m' + m.id);
        if (e) e.hurtTime = 8;
        break;
      }
      case 'be_get': {
        if (!this.isHost) return;
        if (!this.beValid(m.x, m.y, m.z, m.type)) return;
        const key = m.x + ',' + m.y + ',' + m.z;
        const owner = this.beLock.get(key);
        if (owner && owner !== from && owner !== this.id) {
          this._sendTo(from, { t: 'be_busy', name: (this.players.get(owner) || {}).name || '其他玩家' });
          return;
        }
        if (owner === this.id) {
          this._sendTo(from, { t: 'be_busy', name: '房主' });
          return;
        }
        this.beLock.set(key, from); this.beLockT.set(key, Date.now());
        this._sendTo(from, this._beSnapshot(this._hostBE(m.x, m.y, m.z, m.type)));
        break;
      }
      case 'be_watch': {
        if (!this.isHost) return;
        if (!this.beValid(m.x, m.y, m.z, m.type)) return;
        const key = m.x + ',' + m.y + ',' + m.z;
        let set = this.beWatch.get(key);
        if (!set) this.beWatch.set(key, set = new Set());
        set.add(from);
        const be = this.game.blockEntities.get(key);
        if (be) this._sendTo(from, this._beSnapshot(be));
        break;
      }
      case 'be_unwatch': {
        if (!this.isHost) return;
        const key = m.x + ',' + m.y + ',' + m.z;
        const set = this.beWatch.get(key);
        if (set) { set.delete(from); if (!set.size) this.beWatch.delete(key); }
        if (this.beLock.get(key) === from) this.beLock.delete(key);
        break;
      }
      case 'be_set': {
        if (!this.isHost) return;
        if (!this.beValid(m.x, m.y, m.z, m.type)) return;
        this.beLockT.set(m.x + ',' + m.y + ',' + m.z, Date.now());
        const be = this._hostBE(m.x, m.y, m.z, m.type);
        this._fillBE(be, m);
        this.broadcast(this._beSnapshot(be), from);
        break;
      }
      case 'be': {
        if (this.isHost) return;
        this._applyBE(m);
        break;
      }
      case 'be_busy': {
        if (this.isHost) return;
        this._bePending = null;
        clearTimeout(this._beT);
        this.game.ui.message((m.name || '其他玩家') + ' 正在使用这个容器', '#FF5555');
        break;
      }
      case 'xp': {
        if (this.isHost) return;
        if (g && m.n > 0) g.addXp(m.n);
        break;
      }
      case 'death_drops': {
        if (!this.isHost) return;
        for (const s of m.items || []) {
          if (!s || !s.count) continue;
          g.dropItem(m.x, m.y + 1, m.z, { id: s.id, count: s.count, dmg: s.dmg || 0 }, [(Math.random() - 0.5) * 0.5, 0.3, (Math.random() - 0.5) * 0.5]);
        }
        break;
      }
      case 'tnt': {
        if (!this.isHost) return;
        g.entities.push(new PrimedTNT(g, m.x, m.y, m.z));
        break;
      }
      case 'hurt': {
        if (this.isHost) return;
        const p2 = g.player;
        if (p2 && p2.deathTime === 0) p2.hurt(Math.max(1, m.amount | 0), { type: m.src || 'mob' });
        break;
      }
      case 'drop': {
        if (!this.isHost) return;
        const d = m.d || [0, 0, -1];
        const e = g.dropItem(m.x, m.y, m.z, { id: m.s.id, count: m.s.count, dmg: m.s.dmg || 0 }, [d[0] * 0.3, d[1] * 0.3 + 0.1, d[2] * 0.3]);
        if (e) e.pickup = 40;
        break;
      }
      case 'mob_use': {
        if (!this.isHost) return;
        const e = g.entities.find(en => en.netId === m.id && en instanceof Mob);
        if (!e || e.dead) return;
        if (m.act === 'shear') g.shearMob(e);
        else if (m.act === 'feed') g.feedMob(e);
        break;
      }
      case 'got': {
        if (this.isHost) return;
        this._picked.add(m.id);
        this._pickSent.delete(m.id);
        const p = g.player;
        if (p) {
          const st = { id: m.sid, count: m.count, dmg: m.dmg || 0 };
          const left = p.inv.add(st);
          const got = (m.count || 1) - left;
          if (got > 0) { g.onPickup(m.sid, got); Sound.pop(p.pos); }
          // 背包塞不下的部分退回给房主重新掉出来，不能凭空消失
          if (left > 0) this.sendDrop(p.pos, 0.4, [0, 0, 1], { id: m.sid, count: left, dmg: m.dmg || 0 });
        }
        const e = g.netEntities && g.netEntities.get('i' + m.id);
        if (e) { e.dead = true; g.netEntities.delete('i' + m.id); }
        break;
      }
    }
  }

  // ---- 客机：进入世界 ----
  _applyWelcome(m) {
    if (this.joined) return;
    this.joined = true;
    clearTimeout(this._joinT);
    this.hostInfo = m;
    // 客机也显示加载界面，否则会一直停在多人列表上
    this.game.ui.open(new LoadingScreen(this.game, '正在进入「' + (m.world || '联机世界') + '」…'));
    this.game.startNetClient(m);
  }

  _applyChunks(m) {
    const g = this.game;
    const q = g.netChunkQueue || (g.netChunkQueue = []);
    if (m.list) for (const c of m.list) q.push(c);
    if (m.last) {
      this.loaded = true;
      g.netChunksDone();
      const hid = this.hostId();
      if (hid) this._sendTo(hid, { t: 'ready' });
    }
  }

  hostId() {
    if (this.isHost) return this.id;
    for (const [id, p] of this.peers) if (p.host) return id;
    return '';
  }

  _applyRemotePlayer(o) {
    const g = this.game;
    if (!o || o.id === this.id) return;
    if (!g.netPlayerList) g.netPlayerList = new Map();
    let rp = g.netPlayerList.get(o.id);
    if (!rp) {
      if (!window.RemotePlayer) return;
      rp = new window.RemotePlayer(g, o.id, o.name || '玩家');
      g.netPlayerList.set(o.id, rp);
      g.entities.push(rp);
    }
    if (o.name) rp.netName = o.name;
    rp.netSet(o);
    if (o.creative !== undefined) rp.netCreative = !!o.creative;
    if (typeof o.hp === 'number') {
      rp.netHp = o.hp; rp.health = o.hp;
      if (o.hp <= 0) rp.deathTime = 1; else if (rp.deathTime === 1) rp.deathTime = 0;
    }
  }

  _removeRemote(id) {
    const g = this.game;
    if (g.netPlayerList) {
      const rp = g.netPlayerList.get(id);
      if (rp) { rp.dead = true; g.netPlayerList.delete(id); }
    }
  }

  // ---- 方块 ----
  queueBlock(x, y, z, id, meta) {
    this.pendingBlockSends.set(x + ',' + y + ',' + z, [x, y, z, id, meta]);
  }
  queueMeta(x, y, z, meta) {
    this.pendingMetas.set(x + ',' + y + ',' + z, [x, y, z, meta]);
  }
  flushBlocks() {
    if (!this.active) return;
    if (this.pendingMetas.size) {
      const mlist = [...this.pendingMetas.values()];
      this.pendingMetas.clear();
      if (this.isHost) this.broadcast({ t: 'meta', list: mlist });
      else { const hid = this.hostId(); if (hid) this._sendTo(hid, { t: 'meta', list: mlist }); }
    }
    if (!this.pendingBlockSends.size) return;
    const list = [...this.pendingBlockSends.values()];
    this.pendingBlockSends.clear();
    this.pendingMetas.clear();
    if (this.isHost) this.broadcast({ t: 'blk', list });
    else { const hid = this.hostId(); if (hid) this._sendTo(hid, { t: 'blk', list }); }
  }
  _applyBlocks(list) {
    const g = this.game, w = g.world;
    if (!w) return;
    this.suppress++; this.remoteApply++;
    try {
      for (const b of list) {
        const x = b[0], y = b[1], z = b[2], id = b[3], meta = b[4];
        if (!w.isLoaded(x, z)) continue;
        w.setBlock(x, y, z, id, meta | 0);
      }
      g.flushMesh();
    } finally { this.suppress--; this.remoteApply--; }
  }

  // ---- 实体 ----
  _applyEnts(m) {
    const g = this.game;
    const list = g.netEntities || (g.netEntities = new Map());
    const seen = new Set();
    if (m.mobs) for (const a of m.mobs) {
      const eid = a[0], type = a[1], x = a[2], y = a[3], z = a[4], yaw = a[5], hp = a[6], flags = a[7];
      seen.add('m' + eid);
      let e = list.get('m' + eid);
      if (!e) {
        if (!MOB_TYPES[type]) continue;
        e = new Mob(g, type, x, y, z);
        e.netId = eid;
        e.persistent = false;
        g.entities.push(e); list.set('m' + eid, e);
      }
      if (e.savePrev) e.savePrev();
      e.pos[0] = x; e.pos[1] = y; e.pos[2] = z; e.yaw = yaw; e.bodyYaw = yaw;
      e.health = hp;
      if (flags & 1) e.sheared = true;
      if (flags & 2 && !e.baby) { e.baby = true; e.w *= 0.5; e.h *= 0.5; }
    }
    if (m.items) for (const a of m.items) {
      const eid = a[0], x = a[1], y = a[2], z = a[3], sid = a[4], count = a[5], dmg = a[6];
      seen.add('i' + eid);
      // 已经捡起、或正在等房主确认的物品不要再显示
      if (this._picked.has(eid) || this._pickSent.has(eid)) continue;
      let e = list.get('i' + eid);
      if (!e) {
        e = new ItemEntity(g, x, y, z, { id: sid, count: count || 1, dmg: dmg || 0 }, [0, 0, 0]);
        e.netId = eid; e.netGhost = true; e.netBorn = performance.now();
        g.entities.push(e); list.set('i' + eid, e);
      }
      e.pos[0] = x; e.pos[1] = y; e.pos[2] = z;
    }
    for (const [k, e] of list) if (!seen.has(k)) { e.dead = true; list.delete(k); }
    for (const id of this._picked) if (!seen.has('i' + id)) this._picked.delete(id);
    for (const id of this._pickSent) if (!seen.has('i' + id)) this._pickSent.delete(id);
  }

  _collectEnts(cx, cz) {
    const g = this.game;
    const mobs = [], items = [];
    // 数量上限只约束"发多少"：按距离排序取最近的，否则远处的怪会把近处的挤掉，
    // 客机上表现为怪物一闪一闪地消失又出现
    const near = [];
    for (const e of g.entities) {
      if (e.dead) continue;
      if (window.RemotePlayer && e instanceof RemotePlayer) continue;
      if (!(e instanceof Mob || e instanceof ItemEntity)) continue;
      const dx = e.pos[0] - cx, dz = e.pos[2] - cz, d2 = dx * dx + dz * dz;
      if (d2 > 48 * 48) continue;
      near.push([d2, e]);
    }
    near.sort((a, b) => a[0] - b[0]);
    let nm = 0, ni = 0;
    for (const [, e] of near) {
      if (!e.netId) e.netId = ++this._eid;
      if (e instanceof Mob) {
        if (nm++ >= 60) continue;
        let flags = 0;
        if (e.sheared) flags |= 1;
        if (e.baby) flags |= 2;
        mobs.push([e.netId, e.type, r2(e.pos[0]), r2(e.pos[1]), r2(e.pos[2]), r2(e.yaw), Math.round(e.health), flags]);
      } else if (e instanceof ItemEntity) {
        if (ni++ >= 60) continue;
        const s = e.stack;
        items.push([e.netId, r2(e.pos[0]), r2(e.pos[1]), r2(e.pos[2]), s.id, s.count, s.dmg || 0]);
      }
    }
    return { mobs, items };
  }

  // ---- 每帧 ----
  update(dt) {
    if (!this.active) return;
    this.meAcc += dt;
    // 20Hz：和 Minecraft 的服务端 tick（50ms）一致
    if (this.meAcc >= 50) {
      this.meAcc = 0;
      if (this.role === 'guest') {
        const info = this.playerInfo(this.id);
        const hid = this.hostId();
        if (hid && info) this._sendTo(hid, Object.assign({ t: 'me' }, info));
        this._tryPickup();
        // 客机不 tick 怪物，受伤闪红时间在这里自己递减
        if (this.game.netEntities) for (const e of this.game.netEntities.values()) if (e.hurtTime > 0) e.hurtTime--;
      } else {
        const list = [this.playerInfo(this.id)];
        for (const id of this.remotePlayers.keys()) { const o = this.playerInfo(id); if (o) list.push(o); }
        this.broadcast({ t: 'players', list });
        this.envAcc += 50;
        if (this.envAcc >= 1000) {
          this.envAcc = 0;
          this.broadcast({ t: 'env', time: this.game.worldTime, weather: this.game.weather, rain: this.game.rainTarget });
          this._pushBE();
        }
        this.entAcc += 50;
        if (this.entAcc >= 100) {
          this.entAcc = 0;
          const p = this.game.player;
          for (const id of this.peers.keys()) {
            const rp = this.remotePlayers.get(id);
            const e = this._collectEnts(rp ? rp.x : p.pos[0], rp ? rp.z : p.pos[2]);
            // 即使附近没有实体也要发空包，否则客机上残留的怪物/掉落物永远不消失
            this._sendTo(id, { t: 'ents', mobs: e.mobs, items: e.items });
          }
        }
      }
    }
    this.flushBlocks();
  }

  _pushBE() {
    // 客机崩溃/断网时不会发 be_unwatch，锁会一直占着让谁都打不开：超过 60 秒自动释放
    const now = Date.now();
    for (const [k, t] of this.beLockT) if (now - t > 60000) { this.beLock.delete(k); this.beLockT.delete(k); }
    if (!this.beWatch.size) return;
    for (const [key, set] of this.beWatch) {
      const be = this.game.blockEntities.get(key);
      if (!be) continue;
      const data = this._beSnapshot(be);
      for (const id of set) this._sendTo(id, data);
    }
  }

  // 客机不模拟物品，走到掉落物上就让房主判定并回发
  _tryPickup() {
    const g = this.game, p = g.player, list = g.netEntities;
    if (!list || !list.size || !p || p.deathTime) return;
    const hid = this.hostId();
    if (!hid) return;
    const now = performance.now(), b = p.box();
    for (const [k, e] of list) {
      if (k[0] !== 'i' || e.dead) continue;
      const eid = e.netId;
      if (this._pickSent.has(eid) || this._picked.has(eid)) continue;
      if (now - (e.netBorn || 0) < 600) continue;
      if (e.pos[0] > b[0] - 1 && e.pos[0] < b[3] + 1 && e.pos[1] > b[1] - 0.5 && e.pos[1] < b[4] + 0.5 && e.pos[2] > b[2] - 1 && e.pos[2] < b[5] + 1) {
        if (e.stack && p.inv.canHold && !p.inv.canHold(e.stack)) continue;
        this._pickSent.add(eid);
        this._sendTo(hid, { t: 'pick', id: eid });
      }
    }
  }

  // ---- 客机动作 ----
  sendDig(x, y, z, held, oid, ometa) {
    if (this.isHost) return;
    const hid = this.hostId();
    if (hid) this._sendTo(hid, { t: 'dig', x, y, z, oid, ometa, held: held ? { id: held.id, dmg: held.dmg || 0 } : null });
  }
  sendPlace(x, y, z, id, meta) {
    if (this.isHost) return;
    const hid = this.hostId();
    if (hid) this._sendTo(hid, { t: 'place', x, y, z, id, meta });
  }
  sendChat(text) {
    if (!this.active) return false;
    if (this.isHost) this.broadcast({ t: 'chat', name: this.name, text });
    else { const hid = this.hostId(); if (hid) this._sendTo(hid, { t: 'chat', name: this.name, text }); else return false; }
    return true;
  }
  sendHit(id, dmg, from, knock, crit) {
    if (this.isHost) return;
    const hid = this.hostId();
    if (hid) this._sendTo(hid, { t: 'hit', id, dmg, from, knock });
  }
  sendDeathDrops(pos, items) {
    const hid = this.hostId();
    if (!hid || !items || !items.length) return;
    this._sendTo(hid, { t: 'death_drops', x: pos[0], y: pos[1], z: pos[2], items });
  }
  placeTNT(x, y, z) {
    if (this.isHost) return;
    const hid = this.hostId();
    if (hid) this._sendTo(hid, { t: 'tnt', x, y, z });
  }
  sendHurt(id, amount, type) {
    if (!this.isHost) return;
    this._sendTo(id, { t: 'hurt', amount, src: type || 'mob' });
  }
  sendDrop(pos, eye, dir, stack) {
    if (this.isHost) return;
    const hid = this.hostId();
    if (hid && stack) this._sendTo(hid, { t: 'drop', x: pos[0], y: pos[1] + (eye || 1.6) - 0.3, z: pos[2], d: dir || [0, 0, -1], s: { id: stack.id, count: stack.count, dmg: stack.dmg || 0 } });
  }
  mobUse(id, act, item) {
    if (this.isHost) return;
    const hid = this.hostId();
    if (hid) this._sendTo(hid, { t: 'mob_use', id, act, item });
  }
  sendPick(id) {
    if (this.isHost) return;
    const hid = this.hostId();
    if (hid) this._sendTo(hid, { t: 'pick', id });
  }

  // ---- 离开 ----
  leave(reason) {
    const g = this.game;
    if (this.role === 'host') {
      for (const id of this.peers.keys()) this._sendTo(id, { t: 'leave', id: this.id });
    } else if (this.role === 'guest') {
      const hid = this.hostId();
      if (hid) {
        this._sendTo(hid, { t: 'leave', id: this.id });
        this.sig.broadcast('m', { k: 'bye', from: this.id, to: hid, reason });
      }
    }
    this._teardown();
    if (g) g.netLeft();
  }

  _dropPeer(id, reason) {
    const wasHost = this.role === 'guest' && this.hostId() === id;
    const p = this.peers.get(id);
    if (p) {
      try { if (p.pc) p.pc.close(); } catch (e) { }
      this.peers.delete(id);
    }
    this.remotePlayers.delete(id);
    this.players.delete(id);
    this._iceQ.delete(id);
    for (const [k, set] of this.beWatch) { set.delete(id); if (!set.size) this.beWatch.delete(k); }
    for (const [k, owner] of this.beLock) if (owner === id) { this.beLock.delete(k); this.beLockT.delete(k); }
    if (this.game.netPlayerList) {
      const rp = this.game.netPlayerList.get(id);
      if (rp) { rp.dead = true; this.game.netPlayerList.delete(id); }
    }
    if (this.isHost) {
      this.broadcast({ t: 'leave', id });
      this.broadcastAd();
      if (this.game.ui) this.game.ui.message('有玩家离开了游戏', '#AAAAAA');
    } else if (wasHost) {
      this.game.ui.message('房主关闭了房间', '#FF5555');
      this.leave('host-left');
    }
  }

  _teardown() {
    clearTimeout(this._joinT);
    clearInterval(this._joinRetry);
    for (const p of this.peers.values()) { try { if (p.pc) p.pc.close(); } catch (e) { } }
    this.peers.clear();
    this.remotePlayers.clear();
    this.players.clear();
    this.stopDiscovery();
    this.role = null; this.room = ''; this.roomInfo = null;
    this.joined = false; this.loaded = false;
    this.pendingBlockSends.clear();
    this._picked.clear(); this._pickSent.clear(); this._iceQ.clear();
    this.beWatch.clear(); this.beLock.clear(); this.beLockT.clear();
    this._bePending = null; this._beWatching = null;
    this._joinReq = null;
  }
}

function r2(v) { return Math.round(v * 100) / 100; }
