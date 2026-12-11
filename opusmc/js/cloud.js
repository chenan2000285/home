'use strict';
// ---------------------------------------------------------------------------
// 云存档：Supabase 账号（用户名 + 密码，不需要邮箱）+ 存档上传/下载
// 完全用 fetch 直连 GoTrue / PostgREST，不引入 supabase-js。
// ---------------------------------------------------------------------------
const CLOUD = {
  url: 'https://hspmhmtnhirygxnffjgq.supabase.co',
  anon: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhzcG1obXRuaGlyeWd4bmZmamdxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NzcwMDQsImV4cCI6MjExMjA1MzAwNH0.WTezrwA9h6yKXH1qvMxi9gij9N55-CZFfwB96ujPoxk',

  st: { token: null, refresh: null, uid: null, name: null, at: 0 },
  busy: false,
  lastSync: 0,
  lastError: '',

  get loggedIn() { return !!this.st.token && !!this.st.uid; },

  // 自动上传开关（默认开，每 60 秒一次，仅登录后生效）
  autoOn: (function () { try { return localStorage.getItem('mcjs:cloudAuto') !== '0'; } catch (e) { return true; } })(),
  setAuto(v) {
    this.autoOn = !!v;
    try { localStorage.setItem('mcjs:cloudAuto', v ? '1' : '0'); } catch (e) { /* 忽略 */ }
  },
  // 自动上传：先落本地再传云端；用 syncing 互斥，避免和手动上传撞车
  async autoUpload(game) {
    if (!this.autoOn || !this.loggedIn || this.syncing || this.busy) return false;
    if (!game || game.state !== 'play' || !game.worldMeta) return false;
    this.syncing = true;
    try {
      await game.saveWorld(true);
      await this.upload(game.worldMeta, game.world.savedChunks);
      return true;
    } catch (e) {
      this.lastError = e && e.message || String(e);
      return false;
    } finally {
      this.syncing = false;
    }
  },

  init() {
    try {
      const raw = localStorage.getItem('mcjs:cloud');
      if (raw) Object.assign(this.st, JSON.parse(raw));
      this.lastUser = localStorage.getItem('mcjs:lastuser') || '';
    } catch (e) { /* 忽略 */ }
  },

  // 有 refresh token 就静默续期；只有真的过期（401/400）才清空，网络错误不清
  async restore() {
    if (!this.st.refresh) return false;
    if (this.st.token && Date.now() - this.st.at < 45 * 60 * 1000) return true;
    try { await this.refreshSession(); return true; } catch (e) { return false; }
  },

  // 续期/请求成功后刷新本地时间戳，让登录状态活得更久
  touch() {
    const now = Date.now();
    if (now - (this._touched || 0) < 60000) return;
    this._touched = now; this.st.at = now; this.persist();
  },

  persist() {
    try { localStorage.setItem('mcjs:cloud', JSON.stringify(this.st)); } catch (e) { /* 忽略 */ }
  },

  clear() {
    this.st = { token: null, refresh: null, uid: null, name: null, at: 0 };
    try { localStorage.removeItem('mcjs:cloud'); } catch (e) { /* 忽略 */ }
  },

  async raw(path, opts) {
    opts = opts || {};
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), opts.timeout || 30000);
    try {
      const headers = {
        'apikey': this.anon,
        'Authorization': 'Bearer ' + (opts.token || this.anon),
        'Content-Type': 'application/json',
      };
      if (opts.prefer) headers['Prefer'] = opts.prefer;
      const res = await fetch(this.url + path, {
        method: opts.method || 'GET',
        signal: ctl.signal,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
      if (!res.ok) {
        const msg = (data && (data.msg || data.message || data.error_description || data.error)) || ('HTTP ' + res.status);
        const err = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  },

  async refreshSession() {
    if (!this.st.refresh) throw new Error('登录已过期，请重新登录');
    let d;
    try {
      d = await this.raw('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: this.st.refresh },
      });
    } catch (e) {
      if (e.status === 400 || e.status === 401 || e.status === 403) {
        this.clear();
        throw new Error('登录已过期，请重新登录');
      }
      throw e;
    }
    this.applySession(d);
  },

  applySession(d) {
    this.st.token = d.access_token;
    this.st.refresh = d.refresh_token;
    this.st.uid = d.user && d.user.id;
    this.st.at = Date.now();
    const meta = (d.user && d.user.user_metadata) || {};
    this.st.name = meta.username || this.st.name || '';
    this.persist();
  },

  async paged(path, opts) {
    opts = Object.assign({}, opts, { token: this.st.token });
    try { const r = await this.raw(path, opts); this.touch(); return r; }
    catch (e) {
      if (e.status === 401 && this.st.refresh) {
        await this.refreshSession();
        const r = await this.raw(path, Object.assign({}, opts, { token: this.st.token }));
        this.touch();
        return r;
      }
      throw e;
    }
  },

  async signup(username, password) {
    const name = String(username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,16}$/.test(name)) throw new Error('用户名需要 3-16 位小写字母、数字或下划线');
    if (String(password || '').length < 6) throw new Error('密码至少 6 位');
    const r = await this.raw('/rest/v1/rpc/mc_signup', {
      method: 'POST', body: { p_username: name, p_password: password },
    });
    if (!r || !r.ok) throw new Error((r && r.error) || '注册失败');
    await this.login(name, password);
    return r;
  },

  async login(username, password) {
    const name = String(username || '').trim().toLowerCase();
    if (!name) throw new Error('请输入用户名');
    const d = await this.raw('/auth/v1/token?grant_type=password', {
      method: 'POST', body: { email: name + '@opus.mc', password: String(password || '') },
    });
    if (!d || !d.access_token) throw new Error('登录失败');
    this.applySession(d);
    try { localStorage.setItem('mcjs:lastuser', name); this.lastUser = name; } catch (e) { /* 忽略 */ }
    return d;
  },

  logout() { this.clear(); this.lastError = ''; },

  encU16(arr) {
    const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  },

  decU16(str) {
    const s = atob(str);
    const len = s.length + (s.length & 1);
    const u8 = new Uint8Array(len);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return new Uint16Array(u8.buffer);
  },

  packChunks(map) {
    const out = {};
    for (const [k, v] of map) {
      if (!v || !v.b || !v.m) continue;
      out[k] = { b: this.encU16(v.b), m: this.encU16(v.m) };
    }
    return out;
  },

  unpackChunks(obj) {
    const out = new Map();
    if (!obj) return out;
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (!v || !v.b || !v.m) continue;
      out.set(Number(k), { b: this.decU16(v.b), m: this.decU16(v.m) });
    }
    return out;
  },

  async upload(meta, chunksMap) {
    if (!this.loggedIn) throw new Error('请先登录');
    if (this.uploading) throw new Error('正在上传，请稍候');
    this.uploading = true;
    try {
      return await this._upload(meta, chunksMap);
    } finally {
      this.uploading = false;
    }
  },

  async _upload(meta, chunksMap) {
    const body = {
      user_id: this.st.uid,
      world_id: meta.id,
      name: meta.name,
      mode: meta.mode,
      meta,
      chunks: this.packChunks(chunksMap),
      version: 'opusmc-1',
      updated_at: new Date().toISOString(),
    };
    await this.paged('/rest/v1/mc_saves?on_conflict=user_id,world_id', {
      method: 'POST',
      body,
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
    this.lastSync = Date.now();
    return true;
  },

  async listRemote() {
    if (!this.loggedIn) throw new Error('请先登录');
    const rows = await this.paged('/rest/v1/mc_saves?select=world_id,name,mode,updated_at,meta&order=updated_at.desc', {});
    return rows || [];
  },

  async fetchRemote(worldId) {
    if (!this.loggedIn) throw new Error('请先登录');
    const rows = await this.paged('/rest/v1/mc_saves?select=*&world_id=eq.' + encodeURIComponent(worldId), {});
    if (!rows || !rows.length) throw new Error('云端没有这个世界');
    return rows[0];
  },

  async removeRemote(worldId) {
    if (!this.loggedIn) throw new Error('请先登录');
    await this.paged('/rest/v1/mc_saves?world_id=eq.' + encodeURIComponent(worldId), { method: 'DELETE' });
  },

  async download(worldId) {
    const row = await this.fetchRemote(worldId);
    const meta = row.meta || {};
    meta.id = row.world_id;
    meta.name = row.name || meta.name || '云端世界';
    meta.mode = row.mode || meta.mode || 'survival';
    const chunks = this.unpackChunks(row.chunks);
    const list = [];
    for (const [k, v] of chunks) list.push([Math.floor(k / 65536) - 32768, (k % 65536) - 32768, v]);
    await DB.putChunks(meta.id, list);
    await DB.putWorld(meta);
    return meta;
  },
};

CLOUD.init();
