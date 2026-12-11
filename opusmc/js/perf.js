'use strict';
// ---------------------------------------------------------------------------
// 性能适配：开机检测设备 → 选一个合适的画质；运行时盯 FPS 自动升降档
// 画质档位同时控制：渲染距离 / 渲染分辨率 / 云层
// ---------------------------------------------------------------------------
const PERF = {
  ORDER: ['low', 'medium', 'high'],
  levels: {
    low:    { renderDist: 3, resScale: 0.65, clouds: false, label: '低' },
    medium: { renderDist: 5, resScale: 0.85, clouds: false, label: '中' },
    high:   { renderDist: 8, resScale: 1.0,  clouds: true,  label: '高' },
  },
  mode: 'auto',      // auto | custom
  cur: 'medium',
  acc: 0, low: 0, high: 0,
  info: { mobile: false, cores: 4, mem: 4, gpu: '' },

  detect() {
    this.info.mobile = window.DEVICE ? DEVICE.isTouch()
      : (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
        || (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
    this.info.cores = navigator.hardwareConcurrency || 4;
    this.info.mem = navigator.deviceMemory || 4;
    try {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl2') || cv.getContext('webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (ext) this.info.gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      }
    } catch (e) { /* 忽略 */ }
    return this.info;
  },

  pickStart() {
    const i = this.info;
    const gpu = i.gpu.toLowerCase();
    // 明确的弱显卡 / 软件渲染：直接低档
    if (/swiftshader|software|llvmpipe|basic render/.test(gpu)) return 'low';
    if (i.mobile) {
      // 手机：内存和核心数够就中档，太弱就低档
      if (i.mem >= 6 && i.cores >= 8) return 'medium';
      return 'low';
    }
    if (i.mem >= 8 && i.cores >= 8 && !/intel.*(hd|uhd) graphics (5|6|3)/.test(gpu)) return 'high';
    return 'medium';
  },

  init(game) {
    this.detect();
    this.mode = game.settings.quality || 'auto';
    if (this.mode === 'auto') {
      this.cur = this.pickStart();
      this.apply(game, true);
    } else if (this.levels[this.mode]) {
      this.cur = this.mode;
    }
  },

  level() { return this.levels[this.cur]; },
  label() { return this.mode === 'auto' ? ('自动 · ' + this.level().label) : this.level().label; },

  apply(game, silent) {
    const L = this.level();
    game.settings.renderDist = L.renderDist;
    game.settings.resScale = L.resScale;
    game.settings.clouds = L.clouds;
    game.applySettings();
    if (!silent) game.ui.message('性能适配：画质切到「' + L.label + '」', '#FFFF55');
  },

  setMode(game, mode) {
    this.mode = mode;
    game.settings.quality = mode;
    if (mode === 'auto') {
      this.cur = this.pickStart();
      this.apply(game, true);
    } else if (this.levels[mode]) {
      this.cur = mode;
      this.apply(game, true);
    }
    game.saveSettings();
  },

  // 每次渲染后调用；约 2 秒评估一次
  update(game, dt) {
    if (this.mode !== 'auto') return;
    if (game.state !== 'play' && game.state !== 'title') return;
    this.acc += dt;
    if (this.acc < 2000) return;
    this.acc = 0;
    const fps = game.fps;
    if (!fps) return;
    if (fps < 24) { this.low++; this.high = 0; }
    else if (fps > 52) { this.high++; this.low = 0; }
    else { this.low = Math.max(0, this.low - 1); this.high = Math.max(0, this.high - 1); }
    // 连续掉帧 3 次（约 6 秒）降一档；持续流畅 10 次（约 20 秒）升一档
    if (this.low >= 3) { this.low = 0; this.step(game, -1); }
    else if (this.high >= 10) { this.high = 0; this.step(game, 1); }
  },

  step(game, dir) {
    const i = this.ORDER.indexOf(this.cur) + dir;
    if (i < 0 || i >= this.ORDER.length) return;
    this.cur = this.ORDER[i];
    this.apply(game);
  },

  // 用户手动改了渲染距离 / 分辨率：退出自动档，避免被覆盖
  markCustom(game) {
    if (this.mode === 'auto') {
      this.mode = 'custom';
      game.settings.quality = 'custom';
      game.saveSettings();
    }
  },
};
