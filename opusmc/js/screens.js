'use strict';
// ---------------------------------------------------------------------------
// Menu screens
// ---------------------------------------------------------------------------
const SPLASHES = ['也试试 Java 版！', '100% 纯手工打造！', '方块！', '在浏览器里运行！', '无需安装！', '还有苦力怕！', '挖矿与合成！', 'WebGL2！', '平滑光照！', '流动的水！', '会爆炸的 TNT！', '自带昼夜循环！', '小心岩浆！', '钻石！', '羊毛有很多颜色！'];

class TitleScreen extends MenuScreen {
  constructor(game) { super(game, null); this.bgDim = 0; this.splash = SPLASHES[(Math.random() * SPLASHES.length) | 0]; }
  layout() {
    const u = this.game.ui, cx = u.w / 2, y = u.h / 4 + 48;
    this.widgets = [
      { x: cx - 100, y, w: 200, h: 20, label: '单人游戏', onClick: () => this.game.ui.open(new WorldListScreen(this.game)) },
      { x: cx - 100, y: y + 24, w: 200, h: 20, label: '多人游戏 · 局域网', onClick: () => this.game.ui.open(new MultiplayerScreen(this.game)) },
      { x: cx - 100, y: y + 52, w: 200, h: 20, label: '游戏说明', onClick: () => this.game.ui.open(new HelpScreen(this.game, this)) },
      { x: cx - 100, y: y + 80, w: 200, h: 20, label: () => (CLOUD.loggedIn ? '云存档 · ' + (CLOUD.st.name || '已登录') : '账号 / 云存档'), onClick: () => this.game.ui.open(new CloudScreen(this.game, this)) },
      { x: cx - 100, y: y + 112, w: 64, h: 20, label: '选项…', onClick: () => this.game.ui.open(new OptionsScreen(this.game, this)) },
      { x: cx - 32, y: y + 112, w: 64, h: 20, label: '模组…', onClick: () => this.game.ui.open(new ModsScreen(this.game, this)) },
      { x: cx + 36, y: y + 112, w: 64, h: 20, label: '全屏', onClick: () => toggleFullscreen() },
    ];
  }
  drawExtra(ui) {
    const c = ui.ctx, w = ui.w;
    const gr = c.createLinearGradient(0, 0, 0, ui.h);
    gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.1)'); gr.addColorStop(1, 'rgba(0,0,0,0.45)');
    c.fillStyle = gr; c.fillRect(0, 0, ui.w, ui.h);
    const logoW = 256, logoH = 64;
    const lx = Math.floor(w / 2 - logoW / 2), ly = 30;
    c.imageSmoothingEnabled = true;
    c.drawImage(ui.img.logo, 0, 0, 1024, 256, lx, ly, logoW, logoH);
    c.drawImage(ui.img.edition, 0, 0, 512, 64, Math.floor(w / 2 - 64), ly + 50, 128, 16);
    c.imageSmoothingEnabled = false;
    // splash
    c.save();
    c.translate(lx + logoW - 30, ly + 48);
    c.rotate(-20 * Math.PI / 180);
    const s = 1.8 - Math.abs(Math.sin(performance.now() / 1000 * Math.PI * 2 % (Math.PI * 2)) * 0.1);
    const sw = Font.width(this.splash);
    c.scale(s * 100 / (sw + 32) , s * 100 / (sw + 32));
    Font.center(c, this.splash, 0, -8, '#FFFF00');
    c.restore();
    Font.draw(c, 'Minecraft JS 复刻 (使用 26.2 官方材质)', 2, ui.h - 10, '#FFFFFF');
    const t = '非官方作品 · 仅供比赛展示';
    Font.draw(c, t, ui.w - Font.width(t) - 2, ui.h - 10, '#FFFFFF');
  }
}

// ---------------------------------------------------------------------------
// 账号 / 云存档界面
// ---------------------------------------------------------------------------
class CloudScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '账号 / 云存档');
    this.parent = parent;
    this.bgDirt = true;
    this.user = (window.CLOUD && CLOUD.lastUser) || '';
    this.pass = '';
    this.field = -1;
    this.busy = false;
    this.refreshing = false;
    this.msg = '';
    this.msgColor = '#FFFFFF';
    this.remote = null;
    this.sel = -1;
    this.scroll = 0;
    this.confirmDel = null;
  }
  get inGame() { return this.game.state === 'play' && !!this.game.worldMeta; }
  layout() {
    const u = this.game.ui, cx = u.w / 2;
    this.fields = [];
    if (!CLOUD.loggedIn) {
      this.fields = [
        { x: cx - 100, y: 92, w: 200, h: 20, type: 'text', max: 16, label: '用户名', get: () => this.user, set: (v) => { this.user = v; } },
        { x: cx - 100, y: 128, w: 200, h: 20, type: 'password', max: 40, label: '密码', get: () => this.pass, set: (v) => { this.pass = v; } },
      ];
      this.widgets = [
        { x: cx - 100, y: 158, w: 98, h: 20, label: () => this.busy ? '请稍候…' : '登录', enabled: !this.busy, onClick: () => this.submit(false) },
        { x: cx + 2, y: 158, w: 98, h: 20, label: () => this.busy ? '请稍候…' : '注册', enabled: !this.busy, onClick: () => this.submit(true) },
        { x: cx - 100, y: u.h - 28, w: 200, h: 20, label: '返回', onClick: () => this.game.ui.open(this.parent) },
      ];
      this.titleY = 20;
    } else {
      const top = 56, has = this.remote && this.sel >= 0 && this.remote[this.sel];
      this.widgets = [];
      if (this.inGame) {
        this.widgets.push({ x: cx - 154, y: top, w: 150, h: 20, label: () => this.busy ? '正在上传…' : '上传当前世界', enabled: !this.busy, onClick: () => this.upload() });
        this.widgets.push({ x: cx + 4, y: top, w: 150, h: 20, label: '刷新列表', onClick: () => this.refresh() });
      } else {
        this.widgets.push({ x: cx - 100, y: top, w: 200, h: 20, label: '刷新列表', onClick: () => this.refresh() });
      }
      this.widgets.push({ x: cx - 154, y: top + 26, w: 150, h: 20, label: '下载选中的世界', enabled: !!has && !this.busy, onClick: () => this.download() });
      this.widgets.push({ x: cx + 4, y: top + 26, w: 150, h: 20, label: () => this.confirmDel ? '确认删除？' : '删除云端存档', enabled: !!has && !this.busy, onClick: () => this.remove() });
      this.widgets.push({ x: cx - 100, y: u.h - 52, w: 200, h: 20, label: '返回', onClick: () => this.game.ui.open(this.parent) });
      this.widgets.push({ x: cx - 100, y: u.h - 28, w: 200, h: 20, label: '退出登录', onClick: () => { CLOUD.logout(); this.remote = null; this.sel = -1; this.msg = '已退出登录'; this.msgColor = '#AAAAAA'; this.layout(); } });
      this.listY = top + 54; this.listH = u.h - 34 - 52 - this.listY;
      this.titleY = 16;
      if (this.remote === null && !this.refreshing) this.refresh();
    }
  }
  focus(i) {
    this.field = i;
    const f = this.fields[i], u = this.game.ui;
    u.showInput(f.x + 3, f.y + 2, f.w - 6, f.h - 4, f.get(), () => this.submit(false), {
      type: f.type, max: f.max,
      onInput: (v) => f.set(v),
      onEsc: () => { this.field = -1; u.hideInput(); },
    });
  }
  async submit(isSignup) {
    if (this.busy) return;
    this.field = -1;
    this.game.ui.hideInput();
    this.busy = true; this.msg = isSignup ? '正在注册…' : '正在登录…'; this.msgColor = '#FFFF55'; this.layout();
    try {
      if (isSignup) await CLOUD.signup(this.user, this.pass);
      else await CLOUD.login(this.user, this.pass);
      this.msg = '登录成功：' + CLOUD.st.name + '（会记住登录）'; this.msgColor = '#55FF55';
      this.pass = '';
    } catch (e) {
      this.msg = '失败：' + e.message; this.msgColor = '#FF5555';
    }
    this.busy = false; this.layout();
  }
  async refresh() {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      this.remote = await CLOUD.listRemote();
    } catch (e) {
      this.remote = [];
      this.msg = '读取云端失败：' + e.message; this.msgColor = '#FF5555';
    }
    this.refreshing = false;
    this.layout();
  }
  async upload() {
    if (this.busy || !this.inGame) return;
    this.busy = true; this.msg = '正在上传存档…'; this.msgColor = '#FFFF55'; this.layout();
    try {
      const g = this.game;
      await g.saveWorld(true);
      await CLOUD.upload(g.worldMeta, g.world.savedChunks);
      this.msg = '上传成功（' + new Date().toLocaleTimeString('zh-CN') + '）'; this.msgColor = '#55FF55';
      this.remote = null;
    } catch (e) {
      this.msg = '上传失败：' + e.message; this.msgColor = '#FF5555';
    }
    this.busy = false; this.layout();
  }
  async download() {
    const row = this.remote && this.remote[this.sel];
    if (!row || this.busy) return;
    this.busy = true; this.msg = '正在下载…'; this.msgColor = '#FFFF55'; this.layout();
    try {
      const meta = await CLOUD.download(row.world_id);
      this.msg = '已下载到世界列表：' + meta.name; this.msgColor = '#55FF55';
    } catch (e) {
      this.msg = '下载失败：' + e.message; this.msgColor = '#FF5555';
    }
    this.busy = false; this.layout();
  }
  async remove() {
    const row = this.remote && this.remote[this.sel];
    if (!row || this.busy) return;
    if (this.confirmDel !== row.world_id) {
      this.confirmDel = row.world_id;
      this.msg = '再点一次“删除云端存档”确认删除'; this.msgColor = '#FFAA55';
      this.layout();
      return;
    }
    this.confirmDel = null;
    this.busy = true; this.msg = '正在删除…'; this.msgColor = '#FFFF55'; this.layout();
    try {
      await CLOUD.removeRemote(row.world_id);
      this.remote = null; this.sel = -1;
      this.msg = '已从云端删除'; this.msgColor = '#AAAAAA';
    } catch (e) {
      this.msg = '删除失败：' + e.message; this.msgColor = '#FF5555';
    }
    this.busy = false; this.layout();
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2, u = ui;
    if (!CLOUD.loggedIn) {
      Font.center(c, '不用邮箱，用户名 + 密码就是你的账号', cx, 46, '#A0A0A0');
      Font.center(c, '登录状态会记住；存档只在你点了上传 / 下载时才动', cx, 58, '#808080');
      this.fields.forEach((f, i) => {
        u.nine(i === this.field ? 'text_field_hl' : 'text_field', f.x, f.y, f.w, f.h, 1);
        Font.draw(c, f.label, f.x, f.y - 11, '#A0A0A0');
        if (i !== this.field) {
          const shown = f.type === 'password' ? '•'.repeat(Math.min(f.get().length, 24)) : f.get();
          Font.draw(c, shown || '点击输入', f.x + 5, f.y + 6, shown ? '#E0E0E0' : '#707070');
        }
      });
    } else {
      Font.center(c, '已登录：' + (CLOUD.st.name || '玩家'), cx, 34, '#55FF55');
      if (this.inGame) Font.center(c, '上传会把这个世界的云端旧存档整个替换掉', cx, 46, '#808080');
      else Font.center(c, '进游戏后在菜单里打开这里，就能上传 / 下载', cx, 46, '#808080');
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, this.listY, ui.w, this.listH);
      if (this.refreshing) { Font.center(c, '正在读取云端…', cx, this.listY + 20, '#AAAAAA'); }
      else if (!this.remote || !this.remote.length) Font.center(c, '云端还没有存档', cx, this.listY + 20, '#AAAAAA');
      else {
        const vis = Math.max(1, Math.floor(this.listH / 30));
        this.remote.slice(this.scroll, this.scroll + vis).forEach((r, i) => {
          const idx = i + this.scroll, y = this.listY + 4 + i * 30, x = cx - 160;
          if (idx === this.sel) { c.strokeStyle = '#FFFFFF'; c.lineWidth = 1; c.strokeRect(x - 2.5, y - 2.5, 325, 29); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x - 2, y - 2, 324, 28); }
          Font.draw(c, r.name || r.world_id, x + 2, y, '#FFFFFF');
          Font.draw(c, new Date(r.updated_at).toLocaleString('zh-CN'), x + 2, y + 10, '#808080');
          Font.draw(c, (r.mode === 'creative' ? '创造' : '生存') + ' · ' + (r.meta && r.meta.seed ? '种子 ' + r.meta.seed : r.world_id), x + 2, y + 20, '#808080');
        });
      }
    }
    if (this.msg) Font.center(c, this.msg, cx, ui.h - 42, this.msgColor);
  }
  mouseDown(ui, mx, my, b) {
    if (b !== 0) return;
    for (let i = 0; i < this.fields.length; i++) {
      if (ui.hit(this.fields[i], mx, my)) { this.focus(i); return; }
    }
    if (CLOUD.loggedIn && this.remote && this.remote.length && my >= this.listY && my < this.listY + this.listH && Math.abs(mx - ui.w / 2) < 162) {
      const i = Math.floor((my - this.listY - 4) / 30) + this.scroll;
      if (i >= 0 && i < this.remote.length) { this.sel = i; this.confirmDel = null; Sound.init(); Sound.click(); this.layout(); }
      return;
    }
    super.mouseDown(ui, mx, my, b);
  }
  wheel(ui, dy) {
    if (this.remote && this.remote.length) this.scroll = clamp(this.scroll + Math.sign(dy), 0, Math.max(0, this.remote.length - Math.floor(this.listH / 30)));
  }
  onEsc() { this.game.ui.open(this.parent); }
}

class LoadingScreen extends MenuScreen {
  constructor(game, text) { super(game, null); this.text = text; this.bgDirt = true; this.pauses = false; }
  drawExtra(ui) {
    const c = ui.ctx, g = this.game;
    const msg = g.state === 'loading' ? '正在生成地形…' : this.text;
    Font.center(c, msg, ui.w / 2, ui.h / 2 - 20, '#FFFFFF');
    const p = g.loadProgress || 0, bw = 182, bx = Math.floor(ui.w / 2 - bw / 2), by = Math.floor(ui.h / 2);
    c.fillStyle = '#808080'; c.fillRect(bx, by, bw, 3);
    c.fillStyle = '#80FF80'; c.fillRect(bx, by, Math.floor(bw * p), 3);
    Font.center(c, `区块: ${g.world ? g.world.chunks.size : 0}`, ui.w / 2, by + 10, '#A0A0A0');
  }
}

// ---------------------------------------------------------------------------
class MultiplayerScreen extends MenuScreen {
  constructor(game) {
    super(game, '多人游戏 · 局域网');
    this.bgDirt = true; this.titleY = 16;
    this.net = game.net || (game.net = new NetSession(game));
    this.name = this.net.name || this.net.defaultName();
    this.net.setName(this.name);
    if (this.net.role === 'guest') { this.net.leave(); }
    if (this.net.role !== 'host') this.net.role = null;
    this.status = '正在扫描同一 WiFi 里的房间…';
    this.sel = null; this.scroll = 0;
    this.listY = 44;
    this.startScan();
  }
  startScan() {
    const n = this.net;
    if (!n.discovering) n.startDiscovery();
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (this.game.ui.screen !== this) { clearInterval(this.timer); return; }
      if (this._joining) return;
      this.layout();
    }, 1000);
  }
  stopScan() {
    clearInterval(this.timer);
    if (this.net && !this.net.active) this.net.stopDiscovery();
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2;
    this.listY = 40; this.listH = Math.max(46, u.h - 40 - 100);
    const rooms = this.rooms();
    this.widgets = [
      { x: cx - 100, y: u.h - 80, w: 200, h: 20, label: () => this._joining ? '连接中…' : '创建房间（选一个世界）', enabled: !this._joining, onClick: () => this.create() },
      { x: cx - 100, y: u.h - 56, w: 96, h: 20, label: () => '名字：' + this.name, onClick: () => this.editName() },
      { x: cx + 4, y: u.h - 56, w: 96, h: 20, label: '重新扫描', onClick: () => { this.net.sig.broadcast('m', { k: 'who', from: this.net.id }); this.game.ui.message('正在重新扫描…', '#AAAAAA'); } },
      { x: cx - 100, y: u.h - 32, w: 96, h: 20, label: '返回', onClick: () => this.back() },
      { x: cx + 4, y: u.h - 32, w: 96, h: 20, label: () => '加入房间', enabled: this.sel != null && !this._joining, onClick: () => this.join() },
    ];
    if (this.sel != null && !this.roomById(this.sel)) this.sel = null;
  }
  rooms() {
    const out = [];
    for (const [id, r] of this.net.rooms) {
      const i = r.info;
      if (!i || i.room !== id) continue;
      out.push(i);
    }
    out.sort((a, b) => (b.players || 0) - (a.players || 0));
    return out;
  }
  roomById(id) { const r = this.net.rooms.get(id); return r && r.info; }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2;
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, this.listY, ui.w, this.listH);
    const rooms = this.rooms();
    if (!rooms.length) {
      Font.center(c, this._joining ? '正在连接房主…' : '还没有发现房间', cx, this.listY + 16, '#AAAAAA');
      Font.center(c, '让房主在「多人游戏」里创建房间，两台设备连同一个 WiFi', cx, this.listY + 30, '#777777');
      Font.center(c, '最多 ' + NET.MAX_PLAYERS + ' 人 · 只走局域网，不经过服务器', cx, this.listY + 44, '#777777');
    } else {
      const vis = Math.floor(this.listH / 36);
      rooms.slice(this.scroll, this.scroll + vis).forEach((r, i) => {
        const y = this.listY + 4 + i * 36, x = cx - 130, idx = rooms.indexOf(r);
        if (r.room === this.sel) {
          c.strokeStyle = '#FFFFFF'; c.lineWidth = 1; c.strokeRect(x - 2.5, y - 2.5, 265, 35);
          c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x - 2, y - 2, 264, 34);
        }
        Font.draw(c, r.world || '世界', x + 4, y + 1, '#FFFFFF');
        Font.draw(c, '房主 ' + (r.name || '玩家') + '  ·  房间 ' + r.room, x + 4, y + 12, '#AAAAAA');
        Font.draw(c, (r.mode === 'creative' ? '创造' : '生存') + '  ·  ' + (r.players || 1) + '/' + (r.max || NET.MAX_PLAYERS) + ' 人', x + 4, y + 23, '#FFFF55');
      });
    }
    Font.draw(c, this._joining ? '正在连接房主…' : '自动扫描中 · 只显示同一 WiFi 下的房间', 2, ui.h - 8, '#808080');
  }
  mouseDown(ui, mx, my, b) {
    if (my >= this.listY && my < this.listY + this.listH && Math.abs(mx - ui.w / 2) < 132) {
      const rooms = this.rooms();
      const vis = Math.floor(this.listH / 36);
      const i = Math.floor((my - this.listY - 4) / 36) + this.scroll;
      if (i < rooms.length && i >= 0) {
        this.sel = rooms[i].room;
        this.layout(); Sound.init(); Sound.click();
        return;
      }
    }
    super.mouseDown(ui, mx, my, b);
  }
  wheel(ui, dy) {
    const rooms = this.rooms();
    this.scroll = clamp(this.scroll + Math.sign(dy), 0, Math.max(0, rooms.length - Math.floor(this.listH / 36)));
  }
  editName() {
    const u = this.game.ui, cx = u.w / 2;
    u.showInput(cx - 100, u.h - 56, 96, 14, this.name, (v) => {
      this.name = (v.trim() || this.net.defaultName()).slice(0, 12);
      this.net.setName(this.name);
      u.hideInput(); this.layout();
    }, { max: 12, onEsc: () => u.hideInput() });
  }
  create() {
    this.stopScan();
    this.game.ui.open(new WorldListScreen(this.game, true));
  }
  async join() {
    if (this.sel == null || this._joining) return;
    const room = this.roomById(this.sel);
    if (!room) return;
    this._joining = true; this.status = '正在连接…';
    this.net.setName(this.name);
    await this.net.joinRoom(this.sel);
    this.layout();
    // 连接结果由 NetSession 回调处理：成功会切到加载界面，失败会提示超时
    setTimeout(() => { if (this.game.ui.screen === this) { this._joining = false; this.layout(); } }, 16000);
  }
  back() {
    this.stopScan();
    // 正在连接中就点返回时也要真正断开：role 已经是 guest，留着会被房主拉进游戏
    this.net.leave();
    this.game.ui.open(new TitleScreen(this.game));
  }
  onEsc() { this.back(); }
}

class WorldListScreen extends MenuScreen {
  constructor(game, hostMode) {
    super(game, hostMode ? '选择要开房的世界' : '选择世界');
    this.bgDirt = true; this.hostMode = !!hostMode; this.worlds = null; this.sel = -1; this.scroll = 0;
    DB.listWorlds().then(w => { this.worlds = w; this.layout(); });
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, by = u.h - 76;
    const has = this.sel >= 0 && this.worlds && this.worlds[this.sel];
    const canUp = has && !this.upBusy && window.CLOUD && CLOUD.loggedIn;
    this.widgets = [
      { x: cx - 154, y: by, w: 150, h: 20, label: this.hostMode ? '用这个世界开房' : '进入选中的世界', enabled: !!has, onClick: () => this.play() },
      { x: cx + 4, y: by, w: 150, h: 20, label: '创建新的世界', onClick: () => this.game.ui.open(new CreateWorldScreen(this.game, this)) },
      { x: cx - 154, y: by + 24, w: 98, h: 20, label: () => this.upBusy ? '上传中…' : '上传到云端', enabled: !!canUp, onClick: () => this.uploadSel() },
      { x: cx - 52, y: by + 24, w: 98, h: 20, label: () => CLOUD.loggedIn ? '云存档…' : '登录云存档', onClick: () => this.game.ui.open(new CloudScreen(this.game, this)) },
      { x: cx + 50, y: by + 24, w: 98, h: 20, label: '取消', onClick: () => this.game.ui.open(new TitleScreen(this.game)) },
      { x: cx - 154, y: by + 48, w: 72, h: 20, label: '删除', enabled: !!has, onClick: () => this.del() },
      { x: cx - 78, y: by + 48, w: 72, h: 20, label: '重命名', enabled: !!has, onClick: () => this.rename() },
      { x: cx + 4, y: by + 48, w: 150, h: 20, label: () => '自动上传：' + (CLOUD.autoOn ? '开（每 60 秒）' : '关'), onClick: () => { CLOUD.setAuto(!CLOUD.autoOn); this.layout(); } },
    ];
    this.listY = 36; this.listH = by - 8 - 36; this.titleY = 16;
  }
  // 在世界列表里直接把本地世界推到云端：不用先开游戏
  async uploadSel() {
    const w = this.worlds && this.worlds[this.sel];
    if (!w) return;
    if (!CLOUD.loggedIn) { this.game.ui.message('先点「登录云存档」登录，再上传', '#FFAA00'); return; }
    if (this.upBusy) return;
    this.upBusy = true;
    this.game.ui.message('正在上传「' + w.name + '」…', '#FFFF55');
    this.layout();
    try {
      const chunks = await DB.loadChunks(w.id);
      await CLOUD.upload(w, chunks);
      this.game.ui.message('已上传到云端：' + w.name, '#55FF55');
    } catch (e) {
      this.game.ui.message('上传失败：' + e.message, '#FF5555');
    }
    this.upBusy = false;
    this.layout();
  }
  play() {
    const w = this.worlds[this.sel];
    if (!w) return;
    if (this.hostMode) {
      this.game.pendingHost = true;
      this.game.loadWorld(w.id);
    } else this.game.loadWorld(w.id);
  }
  async del() {
    const w = this.worlds[this.sel]; if (!w) return;
    if (this.confirmDel !== w.id) { this.confirmDel = w.id; this.game.ui.message(`再次点击“删除”以确认删除 “${w.name}”`, '#FF5555'); this.widgets[5].label = '确认删除？'; return; }
    await DB.deleteWorld(w.id); this.confirmDel = null; this.sel = -1;
    this.worlds = await DB.listWorlds(); this.layout();
  }
  rename() {
    const w = this.worlds[this.sel]; if (!w) return;
    const u = this.game.ui, cx = u.w / 2;
    u.showInput(cx - 100, this.listY + 4 + (this.sel - this.scroll) * 36, 200, 14, w.name, async (v) => { w.name = v.trim() || w.name; await DB.putWorld(w); u.hideInput(); });
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2;
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, this.listY, ui.w, this.listH);
    if (DB.backend === 'memory') Font.center(c, '注意：当前浏览器禁止本地存储，存档在关闭页面后会丢失', cx, this.listY + this.listH + 2 - 12, '#FF5555');
    if (!this.worlds) { Font.center(c, '载入中…', cx, this.listY + 20, '#AAAAAA'); return; }
    if (!this.worlds.length) Font.center(c, '还没有世界，点击“创建新的世界”开始吧！', cx, this.listY + 20, '#AAAAAA');
    const vis = Math.floor(this.listH / 36);
    this.worlds.slice(this.scroll, this.scroll + vis).forEach((w, i) => {
      const y = this.listY + 4 + i * 36, x = cx - 110, idx = i + this.scroll;
      if (idx === this.sel) { c.strokeStyle = '#FFFFFF'; c.lineWidth = 1; c.strokeRect(x - 2.5, y - 2.5, 225, 35); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x - 2, y - 2, 224, 34); }
      ui.drawItem({ id: w.mode === 'creative' ? item('grass_block') : item('iron_pickaxe'), count: 1 }, x + 4, y + 7);
      Font.draw(c, w.name, x + 28, y + 1, '#FFFFFF');
      Font.draw(c, new Date(w.lastPlayed).toLocaleString('zh-CN'), x + 28, y + 11, '#808080');
      Font.draw(c, (w.mode === 'creative' ? '创造模式' : '生存模式') + (w.flat ? '  超平坦' : '  种子: ' + w.seed), x + 28, y + 21, '#808080');
    });
  }
  mouseDown(ui, mx, my, b) {
    if (this.worlds && my >= this.listY && my < this.listY + this.listH && Math.abs(mx - ui.w / 2) < 112) {
      const i = Math.floor((my - this.listY - 4) / 36) + this.scroll;
      if (i < this.worlds.length && i >= 0) {
        const now = performance.now();
        if (this.sel === i && now - (this.lastT || 0) < 350) { this.play(); return; }
        this.sel = i; this.lastT = now; this.confirmDel = null; this.layout(); Sound.init(); Sound.click();
      }
      return;
    }
    super.mouseDown(ui, mx, my, b);
  }
  wheel(ui, dy) { if (this.worlds) this.scroll = clamp(this.scroll + Math.sign(dy), 0, Math.max(0, this.worlds.length - Math.floor(this.listH / 36))); }
  onEsc() { this.game.ui.open(this.hostMode ? new MultiplayerScreen(this.game) : new TitleScreen(this.game)); }
}

class CreateWorldScreen extends MenuScreen {
  constructor(game, parent) { super(game, '创建新的世界'); this.bgDirt = true; this.parent = parent; this.name = '新的世界'; this.seed = ''; this.mode = 'survival'; this.flat = false; this.field = 0; }
  layout() {
    const u = this.game.ui, cx = u.w / 2;
    this.fields = [{ x: cx - 100, y: 60, w: 200, h: 20 }, { x: cx - 100, y: 104, w: 200, h: 20 }];
    this.widgets = [
      { x: cx - 100, y: 136, w: 200, h: 20, label: () => '游戏模式: ' + (this.mode === 'creative' ? '创造' : '生存'), onClick: () => { this.mode = this.mode === 'creative' ? 'survival' : 'creative'; },
        tip: ['生存：收集资源、合成、对抗怪物', '创造：无限方块、飞行、无敌'] },
      { x: cx - 100, y: 160, w: 200, h: 20, label: () => '世界类型: ' + (this.flat ? '超平坦' : '默认'), onClick: () => { this.flat = !this.flat; },
        tip: ['默认：山地、森林、海洋、洞穴与矿石', '超平坦：一望无际的草地，适合建筑'] },
      { x: cx - 154, y: u.h - 28, w: 150, h: 20, label: '创建新的世界', onClick: () => this.create() },
      { x: cx + 4, y: u.h - 28, w: 150, h: 20, label: '取消', onClick: () => this.game.ui.open(this.parent) },
    ];
    this.focus(this.field);
  }
  focus(i) {
    this.field = i;
    const f = this.fields[i], u = this.game.ui;
    u.showInput(f.x + 4, f.y + 2, f.w - 8, f.h - 4, i === 0 ? this.name : this.seed, () => this.create(), { onInput: (v) => { if (this.field === 0) this.name = v; else this.seed = v; }, onEsc: () => u.open(this.parent), max: 32 });
  }
  create() { this.game.ui.hideInput(); this.game.createWorld(this.name.trim() || '新的世界', this.seed.trim(), this.mode, this.flat); }
  drawExtra(ui) {
    const c = ui.ctx;
    Font.draw(c, '世界名称', this.fields[0].x, this.fields[0].y - 11, '#A0A0A0');
    Font.draw(c, '世界生成器的种子（留空则随机）', this.fields[1].x, this.fields[1].y - 11, '#A0A0A0');
    this.fields.forEach((f, i) => { ui.nine(i === this.field ? 'text_field_hl' : 'text_field', f.x, f.y, f.w, f.h, 1); });
  }
  mouseDown(ui, mx, my, b) {
    for (let i = 0; i < 2; i++) if (ui.hit(this.fields[i], mx, my)) { this.focus(i); return; }
    super.mouseDown(ui, mx, my, b);
  }
  onEsc() { this.game.ui.open(this.parent); }
}

class OptionsScreen extends MenuScreen {
  constructor(game, parent) { super(game, '选项'); this.parent = parent; this.pauses = !(parent instanceof TitleScreen); this.bgDim = parent instanceof TitleScreen ? 0 : 0.6; this.bgDirt = parent instanceof TitleScreen; }
  layout() {
    const u = this.game.ui, cx = u.w / 2, s = this.game.settings, g = this.game;
    const sl = (x, y, label, val, set) => ({ slider: true, x, y, w: 150, h: 20, value: val, label, onChange: (v) => { set(v); g.applySettings(); g.saveSettings(); } });
    const bt = (x, y, label, fn) => ({ x, y, w: 150, h: 20, label, onClick: () => { fn(); g.applySettings(); g.saveSettings(); } });
    let y = 40;
    this.widgets = [
      sl(cx - 155, y, () => '视野: ' + Math.round(s.fov), (s.fov - 30) / 80, v => s.fov = Math.round(30 + v * 80)),
      sl(cx + 5, y, () => '渲染距离: ' + s.renderDist + ' 区块', (s.renderDist - 2) / 14, v => { s.renderDist = Math.round(2 + v * 14); if (window.PERF) PERF.markCustom(g); }),
      sl(cx - 155, y += 24, () => '鼠标灵敏度: ' + Math.round(s.sens * 200) + '%', s.sens, v => s.sens = Math.max(0.05, v)),
      sl(cx + 5, y, () => '亮度: ' + (s.gamma < 0.05 ? '昏暗' : s.gamma > 0.95 ? '明亮' : Math.round(s.gamma * 100) + '%'), s.gamma, v => s.gamma = v),
      sl(cx - 155, y += 24, () => '音效音量: ' + Math.round(s.volume * 100) + '%', s.volume, v => s.volume = v),
      sl(cx + 5, y, () => '音乐音量: ' + Math.round(s.music * 100) + '%', s.music, v => s.music = v),
      bt(cx - 155, y += 24, () => '画质: ' + (window.PERF ? PERF.label() : '自动'), () => {
        if (!window.PERF) return;
        const next = PERF.mode === 'auto' ? 'high' : PERF.mode === 'high' ? 'medium' : PERF.mode === 'medium' ? 'low' : 'auto';
        PERF.setMode(g, next);
      }),
      bt(cx + 5, y, () => '视角摇晃: ' + (s.bobbing ? '开' : '关'), () => s.bobbing = !s.bobbing),
      bt(cx - 155, y += 24, () => '界面尺寸: ' + (s.guiScale || '自动'), () => { s.guiScale = (s.guiScale + 1) % 5; setTimeout(() => g.ui.resize(), 0); }),
      bt(cx + 5, y, () => '渲染分辨率: ' + Math.round(s.resScale * 100) + '%', () => { s.resScale = s.resScale >= 1 ? 0.5 : s.resScale + 0.25; if (window.PERF) PERF.markCustom(g); }),
      bt(cx - 155, y += 24, () => '云: ' + (s.clouds ? '开' : '关'), () => s.clouds = !s.clouds),
      bt(cx + 5, y, () => '云存档…', () => g.ui.open(new CloudScreen(g, this))),
      bt(cx - 155, y += 24, () => '高级提示框: ' + (s.advTooltips ? '开' : '关'), () => s.advTooltips = !s.advTooltips),
      bt(cx + 5, y, () => '全屏', () => toggleFullscreen()),
      bt(cx - 155, y += 24, () => '操作方式: ' + (window.DEVICE ? (DEVICE.isAuto() ? '自动(' + (DEVICE.isTouch() ? '触屏' : '电脑') + ')' : DEVICE.label()) : '自动'), () => this.switchDevice()),
      bt(cx + 5, y, () => '视角: ' + ['第一人称', '第三人称', '第三人称(正面)'][g.perspective] + ' (F5)', () => { g.perspective = (g.perspective + 1) % 3; }),
      bt(cx - 155, y += 24, () => '个性化…', () => g.ui.open(new PersonalizeScreen(g, this))),
      bt(cx + 5, y, () => '模组…', () => g.ui.open(new ModsScreen(g, this))),
      bt(cx - 155, y += 24, () => '光影: ' + (['关', '低', '中'][g.lightLevel()] || '中'), () => { s.lighting = (g.lightLevel() + 1) % 3; if (s.lighting > 0 && window.LIGHT && LIGHT.state === 'off') g.ui.message('光影核心没加载成功，先用基础效果', '#FFAA55'); }),
      bt(cx + 5, y, () => '重置为默认设置', () => this.resetSettings()),
      { x: cx - 100, y: u.h - 30, w: 200, h: 20, label: '完成', onClick: () => this.done() },
    ];
  }
  drawExtra(ui) {
    const g = this.game, c = ui.ctx;
    const fps = g.fps || 0;
    let line = 'FPS ' + fps + ' · 画质 ' + (window.PERF ? PERF.label() : '自动') + ' · 渲染 ' + Math.round(g.settings.resScale * 100) + '%';
    if (window.PERF && PERF.info.gpu) line += ' · ' + PERF.info.gpu.replace(/^ANGLE \(|\)$/g, '').slice(0, 42);
    Font.center(c, line, ui.w / 2, ui.h - 44, fps && fps < 25 ? '#FF7777' : '#809080');
  }
  switchDevice() {
    const g = this.game;
    if (!window.DEVICE) { g.ui.message('这个版本还没有操作方式开关，请强制刷新页面', '#FF5555'); return; }
    const before = DEVICE.isTouch();
    DEVICE.cycle();
    g.saveSettings();
    const after = DEVICE.isTouch();
    const lab = DEVICE.isAuto() ? '自动（本机识别为' + (after ? '触屏' : '电脑') + '）' : DEVICE.label();
    if (before === after) { g.ui.message('操作方式：' + lab, '#AAAAAA'); return; }
    g.ui.message('操作方式已改为「' + lab + '」，正在重新载入…', '#FFFF55');
    setTimeout(async () => {
      try { if (g.state === 'play') await g.saveWorld(true); } catch (e) { }
      location.reload();
    }, 900);
  }
  resetSettings() {
    try { localStorage.removeItem('mcjs-settings'); localStorage.removeItem('mcjs-device'); } catch (e) { }
    this.game.ui.message('已恢复默认设置，正在重新载入…', '#FFFF55');
    setTimeout(() => location.reload(), 900);
  }
  done() { this.game.saveSettings(); this.game.ui.open(this.parent); }
  onEsc() { this.done(); }
}

// ---------------------------------------------------------------------------
// 模组：所有玩法扩展的独立开关，保存在本机，所有世界通用
// ---------------------------------------------------------------------------
class ModsScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '模组');
    this.parent = parent;
    this.bgDirt = true;
    this.titleY = 26;
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, g = this.game, s = g.settings;
    this.widgets = [
      {
        x: cx - 110, y: 54, w: 220, h: 22,
        label: () => '连锁采集：' + (s.chainMine ? '已开启' : '已关闭'),
        onClick: () => { g.toggleChainMine(); },
      },
      { x: cx - 110, y: 96, w: 220, h: 20, label: '完成', onClick: () => this.done() },
    ];
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2;
    const lines = [
      ['开关保存在本机，所有世界通用', '#808080'],
      ['', ''],
      ['连锁采集：挖原木 / 矿石时，相连的同类方块一起掉落；', '#AAAAAA'],
      ['挖树叶只掉树叶，不会把木头也带下来。', '#AAAAAA'],
      ['电脑：长按 A 键 5 秒 开 / 关（聊天栏会提示）', '#FFFFFF'],
      ['手机：点屏幕上方「连锁」按钮 开 / 关', '#FFFFFF'],
    ];
    let y = 120;
    for (const [t, col] of lines) { if (t) Font.center(c, t, cx, y, col); y += 13; }
  }
  done() { this.game.saveSettings(); this.game.ui.open(this.parent); }
  onEsc() { this.done(); }
}

// ---------------------------------------------------------------------------
// 个性化：皮肤与披风（分页网格 + 3D 预览）
// ---------------------------------------------------------------------------
// 文本超出宽度时截断加省略号（Font.width 按实际字形量）
function fitText(t, maxW) {
  if (typeof Font === 'undefined' || Font.width(t) <= maxW) return t;
  let s = t;
  while (s.length > 1 && Font.width(s + '…') > maxW) s = s.slice(0, -1);
  return s + '…';
}
class PersonalizeScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '个性化');
    this.parent = parent;
    this.bgDirt = true;
    this.tab = 'skin';
    this.scroll = { skin: 0, cape: 0 };
    this.maxScroll = { skin: 0, cape: 0 };
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2;
    this.titleY = 12;
    const ph = Math.round(clamp(u.h * 0.27, 76, 128));
    this.ps = ph / 38;
    const total = 16 * this.ps * 2 + 14 * this.ps;
    const pw = Math.min(Math.round(total + 14), u.w - 16);
    this.pv = { x: Math.round(cx - pw / 2), y: 20, w: pw, h: ph };
    // 分页标签
    const tabY = this.pv.y + ph + 4;
    const tw = Math.min(122, Math.floor((u.w - 28) / 2));
    const skins = (window.SKINS ? SKINS.SKINS : [{ id: 'steve', name: '史蒂夫' }]);
    const capes = (window.SKINS ? SKINS.CAPES : [{ id: 'none', name: '无' }]);
    this.tabs = [
      { x: Math.round(cx - tw - 3), y: tabY, w: tw, h: 17, id: 'skin', label: '皮肤 ' + skins.length },
      { x: Math.round(cx + 3), y: tabY, w: tw, h: 17, id: 'cape', label: '披风 ' + Math.max(0, capes.length - 1) },
    ];
    const gap = 5, cols = u.w >= 340 ? 4 : 3;
    const gw = Math.min(430, u.w - 14);
    this.area = { x: Math.round(cx - gw / 2), y: tabY + 21, w: gw, h: Math.max(36, u.h - (tabY + 21) - 30) };
    const cw = Math.floor((gw - gap * (cols - 1)) / cols);
    const sh = 62;
    this.skinCards = skins.map((sk, i) => ({
      x: this.area.x + (i % cols) * (cw + gap),
      y: this.area.y + Math.floor(i / cols) * (sh + gap),
      w: cw, h: sh, id: sk.id, name: sk.name,
    }));
    this.maxScroll.skin = Math.max(0, Math.ceil(skins.length / cols) * (sh + gap) - this.area.h);
    const chh = 56;
    this.capeCards = capes.map((c, i) => ({
      x: this.area.x + (i % cols) * (cw + gap),
      y: this.area.y + Math.floor(i / cols) * (chh + gap),
      w: cw, h: chh, id: c.id, name: c.name,
    }));
    this.maxScroll.cape = Math.max(0, Math.ceil(capes.length / cols) * (chh + gap) - this.area.h);
    this.scroll.skin = clamp(this.scroll.skin, 0, this.maxScroll.skin);
    this.scroll.cape = clamp(this.scroll.cape, 0, this.maxScroll.cape);
    this.widgets = [{ x: cx - 80, y: u.h - 25, w: 160, h: 20, label: '完成', onClick: () => this.done() }];
  }
  drawExtra(ui) {
    const c = ui.ctx, s = this.game.settings, pv = this.pv;
    // 预览窗口
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(pv.x, pv.y, pv.w, pv.h);
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 1;
    c.strokeRect(pv.x + 0.5, pv.y + 0.5, pv.w - 1, pv.h - 1);
    const sk = window.SKINS ? SKINS.skinById(s.skin) : null;
    const cp = window.SKINS ? SKINS.capeById(s.cape) : null;
    const cur = (sk ? sk.name : '') + ' · ' + (cp && cp.id !== 'none' ? cp.name + ' 披风' : '无披风');
    Font.center(c, cur, pv.x + pv.w / 2, pv.y + 3, '#C0C0C0');
    const ps = this.ps, total = 16 * ps * 2 + 14 * ps;
    const x1 = pv.x + (pv.w - total) / 2 + 8 * ps, y0 = pv.y + 13;
    if (window.SKINS) {
      SKINS.drawPlayer2D(c, s.skin, s.cape, Math.round(x1), Math.round(y0), ps, false);
      SKINS.drawPlayer2D(c, s.skin, s.cape, Math.round(x1 + 16 * ps + 14 * ps), Math.round(y0), ps, true);
    }
    Font.center(c, '正面', x1, pv.y + pv.h - 9, '#707070');
    Font.center(c, '背面', x1 + 16 * ps + 14 * ps, pv.y + pv.h - 9, '#707070');
    // 标签
    for (const t of this.tabs) {
      const sel = this.tab === t.id;
      ui.nine(sel ? 'button_hl' : 'button', t.x, t.y, t.w, t.h, 3);
      Font.center(c, t.label, t.x + t.w / 2, t.y + (t.h - 8) / 2, sel ? '#FFFF55' : '#FFFFFF');
    }
    // 网格
    const a = this.area;
    c.save(); c.beginPath(); c.rect(a.x, a.y, a.w, a.h); c.clip();
    if (this.tab === 'skin') {
      for (const card of this.skinCards) {
        const y = Math.round(card.y - this.scroll.skin);
        if (y + card.h < a.y - 2 || y > a.y + a.h + 2) continue;
        const sel = card.id === s.skin;
        ui.nine(sel ? 'button_hl' : 'button', card.x, y, card.w, card.h, 3);
        const th = window.SKINS ? SKINS.skinThumb(card.id) : null;
        const sz = Math.min(40, card.w - 14);
        if (th) {
          c.imageSmoothingEnabled = false;
          // 头像下垫一块深色，避免浅色皮肤看不清
          c.fillStyle = 'rgba(0,0,0,0.28)';
          c.fillRect(Math.round(card.x + (card.w - sz) / 2) - 2, y + 4, sz + 4, sz + 4);
          c.drawImage(th, 0, 0, 8, 8, Math.round(card.x + (card.w - sz) / 2), y + 6, sz, sz);
        }
        Font.center(c, fitText(card.name, card.w - 6), card.x + card.w / 2, y + card.h - 12, sel ? '#FFFF55' : '#FFFFFF');
      }
    } else {
      for (const card of this.capeCards) {
        const y = Math.round(card.y - this.scroll.cape);
        if (y + card.h < a.y - 2 || y > a.y + a.h + 2) continue;
        const sel = card.id === s.cape;
        ui.nine(sel ? 'button_hl' : 'button', card.x, y, card.w, card.h, 3);
        const th = window.SKINS ? SKINS.capeThumb(card.id) : null;
        c.imageSmoothingEnabled = false;
        if (th) c.drawImage(th, 0, 0, 10, 16, card.x + card.w / 2 - 10, y + 4, 20, 32);
        else {
          c.strokeStyle = '#555'; c.strokeRect(card.x + card.w / 2 - 10.5, y + 4.5, 20, 32);
          c.beginPath(); c.moveTo(card.x + card.w / 2 - 10, y + 5); c.lineTo(card.x + card.w / 2 + 10, y + 36); c.stroke();
        }
        Font.center(c, fitText(card.name, card.w - 6), card.x + card.w / 2, y + card.h - 12, sel ? '#FFFF55' : '#FFFFFF');
      }
    }
    c.restore();
    // 滚动条
    const maxS = this.maxScroll[this.tab];
    if (maxS > 0) {
      const t = a.h / (a.h + maxS);
      const bh = Math.max(10, a.h * t), by = a.y + (a.h - bh) * (this.scroll[this.tab] / maxS);
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(a.x + a.w + 2, a.y, 3, a.h);
      c.fillStyle = 'rgba(200,200,200,0.6)'; c.fillRect(a.x + a.w + 2, by, 3, bh);
    }
  }
  mouseDown(ui, mx, my, b) {
    const s = this.game.settings;
    for (const t of this.tabs) {
      if (mx >= t.x && mx < t.x + t.w && my >= t.y && my < t.y + t.h) {
        if (this.tab !== t.id) { this.tab = t.id; Sound.click(); }
        return;
      }
    }
    const a = this.area;
    if (mx >= a.x && mx < a.x + a.w && my >= a.y && my < a.y + a.h) {
      const off = this.scroll[this.tab], cards = this.tab === 'skin' ? this.skinCards : this.capeCards;
      for (const card of cards) {
        const y = card.y - off;
        if (mx >= card.x && mx < card.x + card.w && my >= y && my < y + card.h) {
          const key = this.tab === 'skin' ? 'skin' : 'cape';
          if (s[key] !== card.id) { s[key] = card.id; this.game.saveSettings(); Sound.click(); }
          return;
        }
      }
      return;
    }
    super.mouseDown(ui, mx, my, b);
  }
  wheel(ui, dy) {
    const k = this.tab;
    this.scroll[k] = clamp(this.scroll[k] + Math.sign(dy) * 36, 0, this.maxScroll[k]);
  }
  done() { this.game.saveSettings(); this.game.ui.open(this.parent); }
  onEsc() { this.done(); }
}

class PauseScreen extends MenuScreen {
  constructor(game) { super(game, '游戏菜单'); this.pauses = true; this.titleY = 40; }
  layout() {
    const u = this.game.ui, cx = u.w / 2, y = u.h / 4 + 8, g = this.game;
    this.widgets = [
      { x: cx - 102, y, w: 204, h: 20, label: '回到游戏', onClick: () => g.ui.close() },
      { x: cx - 102, y: y + 24, w: 98, h: 20, label: '进度', onClick: () => g.ui.open(new AdvancementsScreen(g, this)) },
      { x: cx + 4, y: y + 24, w: 98, h: 20, label: '统计信息', onClick: () => g.ui.open(new StatsScreen(g, this)) },
      { x: cx - 102, y: y + 48, w: 98, h: 20, label: '游戏说明', onClick: () => g.ui.open(new HelpScreen(g, this)) },
      { x: cx + 4, y: y + 48, w: 98, h: 20, label: () => '模式: ' + (g.mode === 'creative' ? '创造' : '生存'), onClick: () => { g.setMode(g.mode === 'creative' ? 'survival' : 'creative'); } },
      { x: cx - 102, y: y + 72, w: 66, h: 20, label: '选项…', onClick: () => g.ui.open(new OptionsScreen(g, this)) },
      { x: cx - 33, y: y + 72, w: 66, h: 20, label: '模组…', onClick: () => g.ui.open(new ModsScreen(g, this)) },
      { x: cx + 36, y: y + 72, w: 66, h: 20, label: '云存档', onClick: () => g.ui.open(new CloudScreen(g, this)) },
      {
        x: cx - 102, y: y + 100, w: 204, h: 20,
        label: () => (g.net && g.net.active) ? '离开房间' : '保存并退回到标题屏幕',
        onClick: () => { if (g.net && g.net.active) g.net.leave(); else g.quitToTitle(); },
      },
    ];
  }
  drawExtra(ui) {
    const g = this.game;
    if (g.net && g.net.active) {
      const t = g.net.isHost
        ? '房间 ' + g.net.room + ' · ' + (1 + g.net.connectedCount) + '/' + NET.MAX_PLAYERS + ' 人 · 等待同一 WiFi 的玩家'
        : '已联机 · 房间 ' + g.net.room + ' · 房主 ' + (g.net.hostInfo && g.net.hostInfo.name || '玩家');
      Font.center(ui.ctx, t, ui.w / 2, 24, '#55FF55');
    }
  }
  onEsc() { this.game.ui.close(); }
}

class AdvancementsScreen extends MenuScreen {
  constructor(game, parent) { super(game, '进度'); this.parent = parent; this.pauses = true; this.bgDim = 0.75; this.titleY = 16; }
  layout() { const u = this.game.ui; this.widgets = [{ x: u.w / 2 - 100, y: u.h - 28, w: 200, h: 20, label: '完成', onClick: () => this.game.ui.open(this.parent) }]; }
  drawExtra(ui) {
    const c = ui.ctx, keys = Object.keys(ADVANCEMENTS);
    const done = keys.filter(k => this.game.adv[k]).length;
    Font.center(c, `已完成 ${done} / ${keys.length}`, ui.w / 2, 28, '#AAAAAA');
    const cols = 2, cw = 150, x0 = ui.w / 2 - cw;
    keys.forEach((k, i) => {
      const x = x0 + (i % cols) * cw, y = 42 + Math.floor(i / cols) * 20;
      const got = !!this.game.adv[k];
      c.fillStyle = got ? 'rgba(40,120,40,0.6)' : 'rgba(0,0,0,0.5)'; c.fillRect(x + 2, y, cw - 4, 18);
      ui.drawItem({ id: item(ADVANCEMENTS[k][1]), count: 1 }, x + 4, y + 1);
      Font.draw(c, ADVANCEMENTS[k][0], x + 24, y + 5, got ? '#FFFF55' : '#808080');
    });
  }
  onEsc() { this.game.ui.open(this.parent); }
}

class StatsScreen extends MenuScreen {
  constructor(game, parent) { super(game, '统计信息'); this.parent = parent; this.pauses = true; this.bgDim = 0.75; }
  layout() { const u = this.game.ui; this.widgets = [{ x: u.w / 2 - 100, y: u.h - 28, w: 200, h: 20, label: '完成', onClick: () => this.game.ui.open(this.parent) }]; }
  drawExtra(ui) {
    const g = this.game, s = g.stats, c = ui.ctx;
    const lines = [['游戏天数', Math.floor(g.worldTime / 24000) + 1], ['放置的方块', s.placed], ['挖掘的方块', s.mined], ['连锁采集的方块', s.chainMined || 0], ['击杀的生物', s.kills], ['经验等级', g.xpLevel()], ['世界种子', g.world.seed]];
    lines.forEach(([a, b], i) => { Font.draw(c, a, ui.w / 2 - 100, 50 + i * 14, '#FFFFFF'); const t = String(b); Font.draw(c, t, ui.w / 2 + 100 - Font.width(t), 50 + i * 14, '#FFFF55'); });
  }
  onEsc() { this.game.ui.open(this.parent); }
}

class DeathScreen extends MenuScreen {
  constructor(game) { super(game, null); this.bgDim = 0; this.pauses = false; this.t = performance.now(); }
  layout() {
    const u = this.game.ui, cx = u.w / 2, y = u.h / 4 + 72;
    this.widgets = [
      { x: cx - 100, y, w: 200, h: 20, label: '重生', onClick: () => this.game.respawn() },
      { x: cx - 100, y: y + 24, w: 200, h: 20, label: '标题屏幕', onClick: () => { this.game.player.health = 20; this.game.player.deathTime = 0; this.game.respawn(); this.game.quitToTitle(); } },
    ];
  }
  draw(ui) {
    const c = ui.ctx;
    c.save(); c.translate(ui.w / 2, 60); c.scale(2, 2); Font.center(c, '你死了！', 0, 0, '#FFFFFF'); c.restore();
    Font.center(c, this.game.deathMsg || '', ui.w / 2, 85, '#FFFFFF');
    Font.center(c, '分数: ' + (this.game.deathScore || 0), ui.w / 2, 100, '#FFFF55');
    const ok = performance.now() - this.t > 1000;
    for (const w of this.widgets) { w.enabled = ok; ui.button(w); }
  }
}

class HelpScreen extends MenuScreen {
  constructor(game, parent) { super(game, '游戏说明'); this.parent = parent; this.pauses = true; this.bgDim = 0.8; this.bgDirt = parent instanceof TitleScreen; this.page = 0; this.titleY = 10; }
  layout() {
    const u = this.game.ui, cx = u.w / 2;
    this.widgets = [
      { x: cx - 154, y: u.h - 26, w: 74, h: 20, label: '< 上一页', onClick: () => this.page = Math.max(0, this.page - 1) },
      { x: cx - 76, y: u.h - 26, w: 152, h: 20, label: '完成', onClick: () => this.game.ui.open(this.parent) },
      { x: cx + 80, y: u.h - 26, w: 74, h: 20, label: '下一页 >', onClick: () => this.page = Math.min(HELP_PAGES.length - 1, this.page + 1) },
    ];
  }
  drawExtra(ui) {
    const c = ui.ctx, pg = HELP_PAGES[this.page];
    const touch = window.DEVICE ? DEVICE.isTouch() : !!window.__opusTouch;
    Font.center(c, `${pg.title}  (${this.page + 1}/${HELP_PAGES.length})`, ui.w / 2, 24, '#FFFF55');
    let y = 40;
    for (const line of (touch && this.page === 0 ? TOUCH_HELP_LINES : pg.lines)) {
      if (y > ui.h - 40) break;
      const [k, v] = line.split('|');
      if (v !== undefined) { Font.draw(c, k, ui.w / 2 - 150, y, '#FFFFA0'); Font.draw(c, v, ui.w / 2 - 60, y, '#FFFFFF'); }
      else Font.draw(c, k, ui.w / 2 - 150, y, '#E0E0E0');
      y += 11;
    }
  }
  onEsc() { this.game.ui.open(this.parent); }
}
// 触屏模式下的操作说明（替换第一页的键鼠说明）
const TOUCH_HELP_LINES = [
  '左下摇杆|移动（推到底疾跑）',
  '「跳」按钮|跳跃 / 游泳上浮；创造模式双击切飞行',
  '「潜行」按钮|潜行开关（不会从边缘掉落）',
  '「交互」按钮|放置 / 使用 / 打开容器 / 吃 / 拉弓',
  '拖动画面|转动视角（摇杆那一圈不转视角）',
  '按住画面|挖掘方块 / 攻击生物（长按持续挖）',
  '点快捷栏|选择手持物品（底部那一排）',
  '左上「背包」|打开物品栏',
  '左上「暂停」|游戏菜单 / 设置',
  '左上「视角」|切换 第一人称 / 第三人称 / 正面（电脑按 F5）',
  '顶部「连锁」|开 / 关 连锁采集（挖原木/矿石时连挖同类方块）',
  '顶部 ✕|关闭当前界面（等同 Esc）',
  '',
  '选项 → 操作方式：可在「自动 / 触屏 / 电脑」之间切换',
  '平板被识别成电脑时，选「触屏」即可出现摇杆',
];
const HELP_PAGES = [
  { title: '基本操作', lines: ['W A S D|移动', '空格|跳跃 / 游泳上浮 / (创造) 双击切换飞行', '左 Shift|潜行（不会从边缘掉落）/ 飞行下降', '左 Ctrl 或 双击 W|疾跑', '鼠标移动|转动视角', '鼠标左键|挖掘方块 / 攻击生物（按住持续挖掘）', '鼠标右键|放置方块 / 使用物品 / 打开容器 / 吃东西 / 拉弓', '鼠标中键|选取方块', '滚轮 / 1-9|切换快捷栏', 'E|打开物品栏', 'Q|丢弃物品 (Ctrl+Q 丢弃一组)', 'F1 / F3 / F5|隐藏界面 / 调试信息 / 切换视角', 'T 或 /|打开聊天与命令', '长按 A 5 秒|开 / 关 连锁采集', 'Esc|游戏菜单（暂停）'] },
  { title: '物品栏操作', lines: ['左键|拿起 / 放下整组物品', '右键|拿起一半 / 放下一个', 'Shift + 左键|快速移动物品', '按住左键拖动|在多个格子之间平均分配', '按住右键拖动|每个格子放一个', '双击|收集同类物品', '悬停 + 数字键|与快捷栏交换', '悬停 + Q|丢弃物品', '', '创造模式物品栏：点击顶部标签切换分类，', '滚轮滚动；最后一个标签可以搜索物品。', '把物品放到右下角的 X 格可以删除。'] },
  { title: '生存入门', lines: ['1. 徒手撸树获得原木，合成木板（在物品栏 2x2 合成格）', '2. 4 个木板合成工作台，右键打开 3x3 合成', '3. 木板竖放 2 个合成木棍，制作木镐', '4. 挖石头获得圆石，制作石镐、熔炉', '5. 煤炭 + 木棍合成火把，照亮洞穴防止怪物生成', '6. 用熔炉把粗铁冶炼成铁锭，制作铁镐与铁甲', '7. 铁镐可以挖掘钻石矿（在 Y<16 的深层）', '', '饥饿值不足时无法疾跑、不能回血，记得吃东西！', '夜晚会生成僵尸、骷髅、苦力怕和蜘蛛。', '摔落、溺水、岩浆、仙人掌都会造成伤害。', '按 Esc → 进度 查看你的成就目标。'] },
  { title: '常用配方', lines: ['工作台|4 木板 (2x2)', '木棍|2 木板竖放', '镐|上排 3 材料 + 中间竖放 2 木棍', '斧 / 锹 / 剑 / 锄|同原版摆法', '熔炉|8 圆石围一圈', '箱子|8 木板围一圈', '火把|煤炭/木炭 在 木棍 上方', '面包|3 小麦横排', 'TNT|火药与沙子交错 (5 火药 + 4 沙子)', '床|3 羊毛 + 3 木板，夜晚右键睡觉跳过黑夜', '弓 / 箭|木棍+线 / 燧石+木棍+羽毛', '桶|3 铁锭 V 形；可装水和熔岩', '盔甲|皮革/铁/钻石，同原版摆法', '其他: 楼梯、台阶、门、梯子、书架、砖块…'] },
  { title: '玩法机制', lines: ['• 平滑光照与环境光遮蔽，火把/荧石/熔岩发光', '• 真实的水与熔岩流动，水遇熔岩生成黑曜石/圆石', '• 沙子与沙砾会受重力下落', '• TNT 与苦力怕爆炸可以破坏地形并连锁引爆', '• 用锄头耕地、种小麦，骨粉催熟；树苗可以长成树', '• 用剪刀剪羊毛，用小麦/种子/胡萝卜引诱并繁殖动物', '• 熔炉冶炼矿石与烹饪食物，获得经验', '• 昼夜循环、月相、星空、云层、雨雪天气；床可跳过夜晚', '• 多种生物群系：平原、森林、桦木林、针叶林、', '  雪原、沙漠、山地、海洋、河流、沙滩', '• 世界自动保存，可在主菜单管理多个存档'] },
  { title: '命令 (按 T 或 /)', lines: ['/gamemode creative|survival|切换游戏模式', '/time set day|night|noon|<数值>|设置时间', '/weather clear|rain|设置天气', '/give <物品英文名> [数量]|给予物品，如 /give diamond 64', '/tp <x> <y> <z>|传送', '/summon <生物>|生成 pig cow sheep chicken zombie ...', '/kill|自杀', '/spawnpoint|设置重生点为当前位置', '/seed|显示世界种子', '/clear|清空物品栏', '/xp <数量>|获得经验'] },
];

class ChatScreen extends MenuScreen {
  constructor(game, prefill = '') { super(game, null); this.bgDim = 0; this.isChat = true; this.prefill = prefill; this.hist = game.chatHistory || (game.chatHistory = []); this.hi = this.hist.length; }
  layout() {
    const u = this.game.ui;
    u.showInput(2, u.h - 14, u.w - 4, 12, this.prefill, (v) => { u.close(); if (v.trim()) { this.hist.push(v); runCommand(this.game, v.trim()); } }, { onEsc: () => u.close(), max: 256 });
    const el = u.input, prev = el.onkeydown;
    el.onkeydown = (e) => {
      if (e.key === 'ArrowUp' && this.hi > 0) { this.hi--; el.value = this.hist[this.hi]; e.preventDefault(); }
      else if (e.key === 'ArrowDown') { this.hi = Math.min(this.hist.length, this.hi + 1); el.value = this.hist[this.hi] || ''; e.preventDefault(); }
      else if (e.key === 'Tab') { e.preventDefault(); this.complete(el); }
      prev(e);
    };
  }
  complete(el) {
    const v = el.value, parts = v.split(' ');
    if (parts[0] === '/give' && parts.length === 2) { const m = Object.keys(ITEM_KEY).filter(k => k.startsWith(parts[1])); if (m.length) el.value = '/give ' + m[0]; }
    else if (parts[0] === '/summon' && parts.length === 2) { const m = Object.keys(MOB_TYPES).filter(k => k.startsWith(parts[1])); if (m.length) el.value = '/summon ' + m[0]; }
    else if (parts.length === 1) { const m = ['/gamemode', '/time', '/weather', '/give', '/tp', '/summon', '/kill', '/spawnpoint', '/seed', '/clear', '/xp', '/help'].filter(k => k.startsWith(v)); if (m.length) el.value = m[0] + ' '; }
  }
  draw(ui) { const c = ui.ctx; c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(2, ui.h - 14, ui.w - 4, 12); }
}

function runCommand(g, text) {
  const p = g.player, ui = g.ui;
  if (text.startsWith('/') && g.net && g.net.active && g.net.role === 'guest') {
    const c0 = text.slice(1).trim();
    if (c0 !== 'help' && c0 !== 'seed') { ui.message('联机时不能使用命令（只有房主可以）', '#FF5555'); return; }
  }
  if (!text.startsWith('/')) {
    if (g.net && g.net.active) {
      const nm = g.net.name || '玩家';
      ui.message('<' + nm + '> ' + text);
      g.net.sendChat(text);
    } else ui.message('<玩家> ' + text);
    return;
  }
  const [cmd, ...a] = text.slice(1).split(/\s+/);
  const err = (m) => ui.message(m, '#FF5555');
  try {
    switch (cmd) {
      case 'help': ui.message('可用命令: /gamemode /time /weather /give /tp /summon /kill /spawnpoint /seed /clear /xp', '#FFFF55'); break;
      case 'gamemode': case 'gm': {
        const m = { creative: 'creative', c: 'creative', 1: 'creative', survival: 'survival', s: 'survival', 0: 'survival' }[a[0]];
        if (!m) return err('用法: /gamemode creative|survival');
        g.setMode(m); break;
      }
      case 'time': {
        if (a[0] === 'set' || a[0] === 'add') {
          const named = { day: 1000, noon: 6000, night: 13000, midnight: 18000, sunrise: 23000, sunset: 12000 };
          let v = named[a[1]] ?? parseInt(a[1]);
          if (isNaN(v)) return err('用法: /time set day|night|noon|midnight|<数值>');
          if (a[0] === 'set') g.worldTime = Math.floor(g.worldTime / 24000) * 24000 + v; else g.worldTime += v;
          ui.message('时间已设置为 ' + v, '#AAAAAA');
        } else ui.message('当前时间: ' + g.dayTime(), '#AAAAAA');
        break;
      }
      case 'weather': {
        if (a[0] === 'clear') { g.rainTarget = 0; g.weather = 0; g.weatherTimer = 24000; }
        else if (a[0] === 'rain' || a[0] === 'thunder') { g.rainTarget = 1; g.weather = 1; g.weatherTimer = 12000; }
        else return err('用法: /weather clear|rain');
        ui.message('天气已更改', '#AAAAAA'); break;
      }
      case 'give': {
        const key = (a[0] || '').replace('minecraft:', '');
        const id = ITEM_KEY[key];
        if (id === undefined) return err('未知物品: ' + key);
        const n = Math.max(1, Math.min(64 * 36, parseInt(a[1]) || 1));
        let left = n;
        while (left > 0) { const k = Math.min(left, maxStack(id)); const r = p.inv.add({ id, count: k, dmg: 0 }); if (r) { g.dropFromPlayer({ id, count: r, dmg: 0 }); } left -= k; }
        ui.message(`已将 ${n} 个 [${ITEMS[id].cn}] 给予玩家`, '#AAAAAA'); break;
      }
      case 'tp': {
        const v = a.map((s, i) => s.startsWith('~') ? p.pos[i] + (parseFloat(s.slice(1)) || 0) : parseFloat(s));
        if (v.length < 3 || v.some(isNaN)) return err('用法: /tp <x> <y> <z>');
        p.pos = [v[0], v[1], v[2]]; p.prev = [...p.pos]; p.vel = [0, 0, 0]; p.fallDist = 0;
        ui.message(`已传送至 ${v.map(x => x.toFixed(1)).join(', ')}`, '#AAAAAA'); break;
      }
      case 'summon': {
        const t = (a[0] || '').replace('minecraft:', '');
        if (t === 'tnt') { g.addEntity(new PrimedTNT(g, Math.floor(p.pos[0]), p.pos[1], Math.floor(p.pos[2]))); break; }
        if (!MOB_TYPES[t]) return err('未知生物: ' + t + '（可用: ' + Object.keys(MOB_TYPES).join(' ') + '）');
        const d = g.lookDir();
        const m = new Mob(g, t, p.pos[0] + d[0] * 3, p.pos[1] + 0.5, p.pos[2] + d[2] * 3);
        m.persistent = true;
        g.addEntity(m);
        ui.message('已生成 ' + MOB_TYPES[t].cn, '#AAAAAA'); break;
      }
      case 'kill': if (g.mode === 'creative') { p.health = 0; p.die({ type: 'void' }); } else p.hurt(1000, { type: 'void' }); break;
      case 'spawnpoint': p.spawn = [Math.floor(p.pos[0]), Math.floor(p.pos[1]), Math.floor(p.pos[2])]; ui.message('已设置重生点', '#AAAAAA'); break;
      case 'seed': ui.message('种子: [' + g.world.seed + ']', '#FFFFFF'); break;
      case 'clear': p.inv.slots.fill(null); ui.message('已清空物品栏', '#AAAAAA'); break;
      case 'xp': g.addXp(parseInt(a[0]) || 0); break;
      default: err('未知命令。输入 /help 查看帮助');
    }
  } catch (e) { err('命令出错: ' + e.message); }
}

Game.prototype.setMode = function (m) {
  this.mode = m;
  const p = this.player;
  if (m === 'survival') { p.flying = false; }
  this.ui.message('游戏模式已更新为' + (m === 'creative' ? '创造模式' : '生存模式'), '#AAAAAA');
};

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().then(() => { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Escape']).catch(() => { }); }).catch(() => { });
  } else document.exitFullscreen();
}
