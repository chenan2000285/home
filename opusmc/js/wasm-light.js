'use strict';
// ---------------------------------------------------------------------------
// 光影：Rust/WASM 核心（js/opusmc_light.wasm）
//
// 用 Rust 计算每一帧的光照数据：
//   · 太阳/月亮的光色、强度、色温
//   · 天空 / 雾 / 水下颜色
//   · 云影噪声图（256x256，初始化时生成一次）
//   · 后处理参数（曝光、饱和度、对比度、光柱、暗角）
//
// JS 只负责把参数交给 GLSL；wasm 加载失败时用内置 JS 兜底，
// 游戏照常运行（光影会退化成基础版本）。
// ---------------------------------------------------------------------------
window.LIGHT = (function () {
  const FIELDS = ['exposure', 'saturation', 'contrast', 'godray', 'cloudShadow', 'cloudOffX', 'cloudOffZ',
    'sunGlow', 'sunR', 'sunG', 'sunB', 'skyR', 'skyG', 'skyB', 'fogR', 'fogG', 'fogB',
    'nightR', 'nightG', 'nightB', 'waterR', 'waterG', 'waterB', 'dayFactor',
    'sunAlt', 'moonAlpha', 'starBright', 'rainWet', 'fogNearMul', 'fogFarMul', 'heat', 'nightExtra'];
  let ex = null, mem = null, out = null, noise = null;
  let state = 'init'; // init | loading | ready | off
  let lastError = '';
  let cache = null;

  function fallback() {
    const o = {};
    for (const k of FIELDS) o[k] = 0;
    o.exposure = 1.0; o.saturation = 1.1; o.contrast = 1.05;
    o.sunR = 1; o.sunG = 1; o.sunB = 1; o.dayFactor = 1;
    o.skyR = 0.4; o.skyG = 0.6; o.skyB = 1;
    o.fogR = 0.7; o.fogG = 0.82; o.fogB = 1;
    o.nightR = 0.05; o.nightG = 0.058; o.nightB = 0.095;
    o.waterR = 0.03; o.waterG = 0.16; o.waterB = 0.28;
    o.starBright = 0; o.moonAlpha = 0; o.fogNearMul = 1; o.fogFarMul = 1;
    return o;
  }

  async function load(url) {
    if (state !== 'init') return;
    state = 'loading';
    try {
      const res = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      const r = await WebAssembly.instantiate(buf, {});
      ex = r.instance ? r.instance.exports : r.exports;
      if (typeof ex.light_version !== 'function') throw new Error('缺少导出函数');
      const ver = ex.light_version();
      if (ver !== 4) throw new Error('版本不匹配: ' + ver);
      mem = ex.memory;
      ex.light_init();
      const nw = ex.light_noise_w();
      noise = new Uint8Array(mem.buffer, ex.light_noise_ptr(), nw * nw);
      out = new Float32Array(mem.buffer, ex.light_out_ptr(), 32);
      state = 'ready';
      if (window.GAME_CONSOLE) window.GAME_CONSOLE.log('光影已启用（Rust/WASM）');
    } catch (e) {
      lastError = String(e && e.message || e);
      state = 'off';
    }
  }

  let curLevel = -1;

  /// level: 0 = 低（克制），1 = 中（默认，参考 Java 版光影包）
  function update(cel, rain, gamma, underwater, nightExtra, level) {
    const lv = (level | 0) > 0 ? 1 : 0;
    if (state === 'ready') {
      if (lv !== curLevel) {
        try { ex.light_set_level(lv); } catch (e) { }
        curLevel = lv;
      }
      ex.light_update(cel, rain, gamma, underwater, nightExtra || 0);
      // wasm 内存可能增长，每次重新取视图
      out = new Float32Array(mem.buffer, ex.light_out_ptr(), 32);
      if (!cache) cache = {};
      for (let i = 0; i < FIELDS.length; i++) cache[FIELDS[i]] = out[i];
      return cache;
    }
    if (!cache) cache = fallback();
    return cache;
  }

  function noiseTex() { return noise; }

  const p = load('js/opusmc_light.wasm?v=2');
  if (p && p.catch) p.catch(function () { });

  return {
    get state() { return state; },
    get error() { return lastError; },
    get noiseW() { return 256; },
    noiseTex,
    update,
  };
})();
