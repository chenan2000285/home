'use strict';
// ---------------------------------------------------------------------------
// 触屏控制层：手机 / 平板的虚拟摇杆与按钮
// 只在触摸设备上启用；桌面键鼠完全不受影响。
// 按钮使用原版 Minecraft 的 GUI 按钮贴图（assets.js 里的 button / button_hl），
// 通过九宫格 border-image 拉伸，跟游戏菜单里的按钮完全一致。
// ---------------------------------------------------------------------------
(function () {
  // 加 ?touch=1 可强制启用（桌面调试 / 浏览器检测不准时）
  const touchy = window.DEVICE ? DEVICE.isTouch()
    : (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      || (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
  if (!touchy) return;
  window.__opusTouch = true;

  const A = (window.ASSETS && (window.ASSETS.images || window.ASSETS)) || {};
  const TEX_BTN = A.button;              // 原版 widgets.png 的按钮
  const TEX_HL = A.button_hl || A.button; // 悬停/高亮态
  const hasTex = !!TEX_BTN;

  // 贴图拿不到时的兜底：纯色石头质感
  const FALLBACK = 'linear-gradient(#8b8b8b,#6b6b6b)';

  let CSS = [
    // 尺寸变量集中在这里调：--bs 是按钮高度，宽高比 1.45
    '#tctl{position:fixed;inset:0;z-index:20;display:none;touch-action:none;',
    '-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;',
    '--bs:clamp(54px,16vh,88px);--bw:calc(var(--bs) * 0.17);--gap:clamp(8px,1.8vh,14px)}',
    '#tctl.on{display:block}',
    '#tlook{position:absolute;inset:0}',

    // ---- 左下摇杆：深色圆盘 + MC 风格的灰白滑块 ----
    '#tjoy{position:absolute;left:20px;bottom:20px;width:clamp(116px,33vh,168px);height:clamp(116px,33vh,168px);',
    'border-radius:50%;background:rgba(0,0,0,.45);border:3px solid #1b1b1b;',
    'box-shadow:inset 0 0 0 3px rgba(255,255,255,.32),0 3px 8px rgba(0,0,0,.35)}',
    '#tjoyk{position:absolute;left:50%;top:50%;width:44%;height:44%;margin:-22% 0 0 -22%;border-radius:50%;',
    'background:#c6c6c6;border:3px solid #1b1b1b;',
    'box-shadow:inset 0 3px 0 rgba(255,255,255,.6),inset 0 -3px 0 rgba(0,0,0,.3)}',

    // ---- 右侧动作按钮：基岩版式（跳 / 潜行 / 交互），原版材质 ----
    '.tb,.ts{box-sizing:border-box;padding:0;margin:0;background:' + FALLBACK + ';',
    'color:#fff;text-shadow:calc(var(--bs) * 0.05) calc(var(--bs) * 0.05) 0 #3f3f3f;',
    'font-family:"Microsoft YaHei","PingFang SC",sans-serif;font-weight:700;',
    'display:flex;align-items:center;justify-content:center;',
    'touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}',

    '.tb{position:absolute;right:14px;width:calc(var(--bs) * 1.45);height:var(--bs);',
    'border:var(--bw) solid transparent;',
    'border-image-slice:4 fill;border-image-width:var(--bw);border-image-outset:0;border-image-repeat:stretch;',
    'font-size:calc(var(--bs) * 0.34)}',
    // 跳最常用：放在右下偏中的顺手位置且更大；交互、潜行少用：收进边角
    '#tbj{right:16%;bottom:20%;width:calc(var(--bs) * 1.7);height:calc(var(--bs) * 1.15);font-size:calc(var(--bs) * 0.38)}',
    '#tbu{right:14px;top:14px}',
    '#tbs{right:14px;bottom:20px}',

    // ---- 顶部中间：关闭当前界面（手机没有 Esc 键）----
    '#tclose{position:fixed;left:50%;top:14px;transform:translateX(-50%);',
    '--cs:clamp(40px,10vh,58px);width:var(--cs);height:var(--cs);display:none;',
    'border-radius:50%;background:rgba(18,18,18,.82);border:2px solid #c9c9c9;color:#fff;',
    'font:700 calc(var(--cs) * 0.46)/1 "Microsoft YaHei","PingFang SC",sans-serif;',
    'align-items:center;justify-content:center;z-index:30;touch-action:none;padding:0;',
    '-webkit-tap-highlight-color:transparent;box-shadow:0 2px 6px rgba(0,0,0,.4)}',
    '#tclose.on{display:flex}',
    '#tclose.hit{filter:brightness(.7);transform:translateX(-50%) translateY(2px)}',

    // ---- 左上：背包 / 暂停，同样材质，矮一点 ----
    '#ttop{position:absolute;left:14px;top:14px;display:flex;gap:var(--gap)}',
    '.ts{width:calc(var(--bs) * 1.7);height:calc(var(--bs) * 0.62);',
    'border:var(--bw) solid transparent;',
    'border-image-slice:4 fill;border-image-width:var(--bw);border-image-outset:0;border-image-repeat:stretch;',
    'font-size:calc(var(--bs) * 0.28)}',

    // 按下：换成高亮贴图再压暗一点 + 整体下沉 2px，跟原版手感一致
    '.tb.hit,.ts.hit{filter:brightness(.72);transform:translateY(2px)}',
    // 潜行 / 连锁采集等开关的常亮状态
    '.tb.tg,.ts.tg{filter:brightness(.66);box-shadow:inset 0 0 0 calc(var(--bw) * 0.6) #55ff55}',
    // 连锁采集开关：右上角「交互」下面，狭长的次要位置，不挤顶栏
    '#tbchain{position:absolute;right:14px;top:calc(var(--bs) + 24px);width:calc(var(--bs) * 1.1);font-size:calc(var(--bs) * 0.24)}'
  ].join('');

  if (hasTex) {
    CSS += [
      '.tb{border-image-source:url("' + TEX_BTN + '")}',
      '.ts{border-image-source:url("' + TEX_BTN + '")}',
      '.tb.hit,.ts.hit{border-image-source:url("' + (TEX_HL || TEX_BTN) + '")}'
    ].join('');
  }

  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  const root = document.createElement('div');
  root.id = 'tctl';
  root.innerHTML =
    '<div id="tlook"></div>' +
    '<div id="tjoy"><div id="tjoyk"></div></div>' +
    '<button class="tb" id="tbs" data-a="sneak">潜行</button>' +
    '<button class="tb" id="tbj" data-a="jump">跳</button>' +
    '<button class="tb" id="tbu" data-a="use">交互</button>' +
    '<button class="ts" id="tbchain" data-a="chain">连锁</button>' +
    '<div id="ttop">' +
    '<button class="ts" data-a="bag">背包</button>' +
    '<button class="ts" data-a="pause">暂停</button>' +
    '<button class="ts" data-a="view">视角</button>' +
    '</div>';
  document.body.appendChild(root);
  // 关闭按钮单独挂在 body：界面打开时摇杆层会隐藏，它得一直可用
  const closeBtn = document.createElement('button');
  closeBtn.id = 'tclose';
  closeBtn.setAttribute('aria-label', '关闭');
  closeBtn.textContent = '✕';
  document.body.appendChild(closeBtn);

  const G = () => window.game;
  const MOVE = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];
  const joy = document.getElementById('tjoy');
  const knob = document.getElementById('tjoyk');
  const look = document.getElementById('tlook');
  let joyPid = -1, lookPid = -1, lx = 0, ly = 0;

  function releaseAll() {
    const g = G();
    if (!g) return;
    for (const k of MOVE) g.keys[k] = false;
    g.keys.Space = false; g.keys.ShiftLeft = false;
    g.mouseBtn[0] = false; g.mouseBtn[2] = false;
    g.sprintToggle = false;
    clearTimeout(holdTimer); holdTimer = null; holdKind = 0;
    joyPid = -1; lookPid = -1;
    knob.style.transform = '';
    for (const b of root.querySelectorAll('[data-a]')) b.classList.remove('hit', 'tg');
  }

  // --- 虚拟摇杆（左下）---
  function joyMove(e) {
    const r = joy.getBoundingClientRect();
    const R = r.width * 0.3;                       // 滑块可移动半径，跟着摇杆尺寸走
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    const g = G(); if (!g) return;
    const nx = dx / R, ny = dy / R, t = 0.3;
    g.keys.KeyW = ny < -t; g.keys.KeyS = ny > t;
    g.keys.KeyA = nx < -t; g.keys.KeyD = nx > t;
    g.sprintToggle = Math.hypot(nx, ny) > 0.93 && ny < -0.3;
  }
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (joyPid !== -1) return;
    joyPid = e.pointerId;
    try { joy.setPointerCapture(e.pointerId); } catch (err) { }
    joyMove(e);
  });
  joy.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPid) return;
    e.preventDefault(); joyMove(e);
  });
  const joyEnd = (e) => {
    if (e.pointerId !== joyPid) return;
    joyPid = -1;
    knob.style.transform = '';
    const g = G(); if (!g) return;
    for (const k of MOVE) g.keys[k] = false;
    g.sprintToggle = false;
  };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);

  // 摇杆热区：圆盘外再放宽一圈。按在这圈里只算移动，绝不转视角，
  // 避免手指没按正圆盘时被 look 层当成拖拽，出现「推摇杆视角跟着转」。
  function joyHit(e) {
    const r = joy.getBoundingClientRect();
    return Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) < r.width * 0.62;
  }

  // --- 屏幕区域：基岩版手感（短按=放/吃/挖一下，长按=挖或吃，拖动=转视角）---
  let lookStart = 0, lookMoved = 0, holdTimer = null, holdKind = 0; // 0=无 1=挖 2=用
  const TAP_MS = 190, MOVE_TOL = 12, HOLD_TOL = 40;
  function itemDef(id) { try { return (typeof ITEMS !== 'undefined' && ITEMS[id]) || null; } catch (e) { return null; } }
  function startHold() {
    holdTimer = null;
    if (lookPid === -1 || holdKind) return;
    const g = G();
    if (!g || !g.player || g.state !== 'play' || !g.ui || g.ui.screen) return;
    const def = itemDef(g.player.inv && g.player.inv.held && g.player.inv.held.id);
    if (def && def.food) { holdKind = 2; g.mouseBtn[2] = true; g.useCd = 0; }
    else { holdKind = 1; g.mouseBtn[0] = true; g.mouseClicked0 = true; }
  }
  function endHold() {
    clearTimeout(holdTimer); holdTimer = null;
    const had = holdKind, g = G();
    if (had === 1 && g) g.mouseBtn[0] = false;
    else if (had === 2 && g) g.mouseBtn[2] = false;
    holdKind = 0;
    return had;
  }
  function tapAction() {
    const g = G();
    if (!g || !g.player || g.state !== 'play' || !g.ui || g.ui.screen) return;
    const def = itemDef(g.player.inv && g.player.inv.held && g.player.inv.held.id);
    if (def && def.food) {          // 吃东西：自动按住一小会儿
      g.mouseBtn[2] = true; g.useCd = 0;
      setTimeout(() => { if (!holdKind) g.mouseBtn[2] = false; }, 1800);
      return;
    }
    if (def && def.block) {         // 放方块 / 使用物品
      g.mouseBtn[2] = true; g.useCd = 0;
      setTimeout(() => { if (!holdKind) g.mouseBtn[2] = false; }, 60);
      return;
    }
    g.mouseBtn[0] = true; g.mouseClicked0 = true;   // 空手/工具：挖一下
    setTimeout(() => { if (!holdKind) g.mouseBtn[0] = false; }, 60);
  }

  look.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (lookPid !== -1) return;
    const hi = hotbarIndex(e);
    if (hi >= 0) { const g = G(); if (g && g.player) { g.player.inv.sel = hi; Sound.init(); Sound.click(); } return; }
    if (joyPid === -1 && joyHit(e)) {                 // 摇杆热区：只移动，不转视角
      joyPid = e.pointerId;
      try { look.setPointerCapture(e.pointerId); } catch (err) { }
      joyMove(e);
      return;
    }
    lookPid = e.pointerId; lx = e.clientX; ly = e.clientY;
    lookStart = performance.now(); lookMoved = 0; holdKind = 0;
    try { look.setPointerCapture(e.pointerId); } catch (err) { }
    clearTimeout(holdTimer);
    holdTimer = setTimeout(startHold, TAP_MS);
  });
  look.addEventListener('pointermove', (e) => {
    if (e.pointerId === joyPid) { e.preventDefault(); joyMove(e); return; }
    if (e.pointerId !== lookPid) return;
    e.preventDefault();
    const dx = e.clientX - lx, dy = e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    lookMoved += Math.abs(dx) + Math.abs(dy);
    // 长按挖掘的容错要松一点：边推摇杆边按住时手会抖，12px 就取消太高。
    if (lookMoved > HOLD_TOL && !holdKind) { clearTimeout(holdTimer); holdTimer = null; }
    const g = G();
    if (!g || !g.player || g.state !== 'play' || !g.ui || g.ui.screen) return;
    const s = (g.settings.sens * 0.006 + 0.0006) * 1.6;
    g.player.yaw -= dx * s;
    g.player.pitch = clamp(g.player.pitch - dy * s, -Math.PI / 2 + 0.001, Math.PI / 2 - 0.001);
  });
  const lookUp = (e) => {
    if (e.pointerId === joyPid) {
      joyPid = -1; knob.style.transform = '';
      const g = G();
      if (g) { for (const k of MOVE) g.keys[k] = false; g.sprintToggle = false; }
      return;
    }
    if (e.pointerId !== lookPid) return;
    lookPid = -1;
    const had = endHold();
    if (!had && lookMoved <= MOVE_TOL && performance.now() - lookStart < TAP_MS + 120) tapAction();
  };
  look.addEventListener('pointerup', lookUp);
  look.addEventListener('pointercancel', lookUp);

  // --- 物品栏：点哪格选哪格（手机没有 1-9 数字键）---
  function hotbarIndex(e) {
    const g = G();
    if (!g || !g.player || g.state !== 'play' || !g.ui || g.ui.screen) return -1;
    const u = g.ui;
    let gx, gy;
    try { [gx, gy] = u.toGui(e); } catch (err) { return -1; }
    if (gy < u.h - 24 || gy > u.h + 2) return -1;      // 底部 22px 的快捷栏
    const hx = Math.floor(u.w / 2 - 91);
    if (gx < hx - 3 || gx > hx + 185) return -1;
    const i = Math.floor((gx - hx) / 20);
    return (i >= 0 && i < 9) ? i : -1;
  }

  // --- 关闭当前界面（背包 / 合成台 / 箱子……）---
  closeBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    closeBtn.classList.add('hit');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  });
  const closeUp = () => closeBtn.classList.remove('hit');
  closeBtn.addEventListener('pointerup', closeUp);
  closeBtn.addEventListener('pointercancel', closeUp);
  closeBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  // --- 动作按钮 ---
  function press(code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: code, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: code, bubbles: true }));
  }
  for (const btn of root.querySelectorAll('[data-a]')) {
    const a = btn.dataset.a;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { if (window.Sound) Sound.init(); } catch (err) { }
      const g = G(); if (!g) return;
      if (a === 'bag') { press('KeyE'); return; }
      if (a === 'pause') { press('Escape'); return; }
      if (a === 'view') { g.perspective = (g.perspective + 1) % 3; btn.classList.add('hit'); setTimeout(() => btn.classList.remove('hit'), 120); return; }
      if (a === 'chain') {
        const on = g.toggleChainMine();
        btn.classList.toggle('tg', on);
        btn.classList.add('hit'); setTimeout(() => btn.classList.remove('hit'), 120);
        return;
      }
      btn.classList.add('hit');
      g.lastTap = g.lastTap || {};
      if (a === 'jump') {
        const now = performance.now();
        if (g.mode === 'creative' && now - (g.lastTap.space || 0) < 300) {
          g.player.flying = !g.player.flying; g.player.vel[1] = 0; g.lastTap.space = 0;
        } else g.lastTap.space = now;
        g.keys.Space = true;
      } else if (a === 'sneak') {
        g.keys.ShiftLeft = !g.keys.ShiftLeft;
        btn.classList.toggle('tg', !!g.keys.ShiftLeft);
      } else if (a === 'use') { g.mouseBtn[2] = true; g.useCd = 0; }
    });
    const up = (e) => {
      if (e) e.preventDefault();
      btn.classList.remove('hit');
      const g = G(); if (!g) return;
      if (a === 'jump') g.keys.Space = false;
      else if (a === 'use') g.mouseBtn[2] = false;
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // --- 首次进入游戏时尝试全屏 ---
  let fsDone = false;
  root.addEventListener('pointerdown', () => {
    const g = G();
    if (fsDone || !g || g.state !== 'play') return;
    fsDone = true;
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      try {
        const p = document.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(function () { });
      } catch (err) { }
    }
  }, true);

  // --- 只在游戏内显示，打开界面时让位给原有 UI ---
  let on = false;
  (function sync() {
    // 注意：game 实例在 load 时就有了，但 g.ui 是在异步 init() 里才创建的，
    // 这中间会跑好几帧 rAF。以前这里直接读 g.ui.screen 会抛错，
    // 异常一抛 rAF 循环就断了，触屏按钮再也不出来、视角也拖不动。
    try {
      const g = G();
      if (g && g.ui) {
        const want = g.state === 'play' && !g.ui.screen;
        if (want !== on) {
          on = want;
          root.classList.toggle('on', want);
          if (!want) releaseAll();
        }
        closeBtn.classList.toggle('on', !!g.ui.screen);
        const chainBtn = document.getElementById('tbchain');
        if (chainBtn) chainBtn.classList.toggle('tg', !!g.settings.chainMine);
      }
    } catch (e) {
      // 单帧异常不能带走整个循环，下一帧继续
    }
    requestAnimationFrame(sync);
  })();
})();
