'use strict';
// ---------------------------------------------------------------------------
// 操作方式：自动 / 触屏 / 电脑
// 学习机、平板常被浏览器识别成桌面（没有 touch 事件、UA 是桌面版），
// 所以给玩家一个手动开关，存在本地，下次打开还记得。
// 地址栏 ?touch=1 强制触屏，?touch=0 强制电脑（临时覆盖用）。
// ---------------------------------------------------------------------------
window.DEVICE = (function () {
  const KEY = 'mcjs-device';   // auto | touch | pc

  function param(name) {
    const m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search);
    return m ? m[1] : null;
  }

  function stored() {
    try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; }
  }

  function guess() {
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
      if ((navigator.maxTouchPoints || 0) > 0) return true;
      if ('ontouchstart' in window) return true;
      const ua = navigator.userAgent || '';
      if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|HarmonyOS|OpenHarmony/i.test(ua)) return true;
    } catch (e) { /* 忽略 */ }
    return false;
  }

  function mode() {
    const t = param('touch');
    if (t === '1') return 'touch';
    if (t === '0') return 'pc';
    return stored();
  }

  const LABEL = { auto: '自动', touch: '触屏', pc: '电脑' };

  return {
    mode: mode,
    isTouch() {
      const m = mode();
      return m === 'touch' ? true : m === 'pc' ? false : guess();
    },
    isAuto() { return mode() === 'auto'; },
    set(m) { try { localStorage.setItem(KEY, m); } catch (e) { } },
    label() { return LABEL[mode()] || '自动'; },
    // 点一下循环：自动 → 触屏 → 电脑 → 自动
    cycle() {
      const o = ['auto', 'touch', 'pc'];
      const next = o[(o.indexOf(mode()) + 1) % 3];
      this.set(next);
      return next;
    }
  };
})();
