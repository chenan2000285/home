'use strict';
// ---------------------------------------------------------------------------
// 皮肤与披风
// 贴图在运行时用 canvas 画出来，不额外打包图片文件（体积小、可随时改）。
// 皮肤：史蒂夫 / 爱丽丝 + 50 款 YouTube 我的世界主播皮肤（按各自形象配色手绘）
// 披风：Minecraft 官方款的像素重绘（Mojang / Migrator / MineCon 系列 / Cobalt …
// ---------------------------------------------------------------------------
window.SKINS = (function () {
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function fill(ctx, x, y, w, h, col) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }
  // k>0 提亮，k<0 压暗
  function shade(col, k) {
    const n = parseInt(String(col).replace('#', ''), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }
  function disc(ctx, cx, cy, r, col) {
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r - y * y));
      if (w > 0) fill(ctx, cx - w, cy + y, w * 2 + 1, 1, col);
    }
  }

  // ---- 人形皮肤的贴图分区（64x64 标准布局，各面的左上角） -------------------
  const HEAD = { front: [8, 8], back: [24, 8], right: [0, 8], left: [16, 8], top: [8, 0], bottom: [16, 0] };
  const BODY = { front: [20, 20], back: [32, 20], right: [16, 20], left: [28, 20], top: [20, 16], bottom: [28, 16] };
  const ARM_R = { right: [40, 20], front: [44, 20], left: [48, 20], back: [52, 20], top: [44, 16], bottom: [48, 16] };
  const ARM_L = { right: [32, 52], front: [36, 52], left: [40, 52], back: [44, 52], top: [36, 48], bottom: [40, 48] };
  const LEG_R = { right: [0, 20], front: [4, 20], left: [8, 20], back: [12, 20], top: [4, 16], bottom: [8, 16] };
  const LEG_L = { right: [16, 52], front: [20, 52], left: [24, 52], back: [28, 52], top: [20, 48], bottom: [24, 48] };

  function palette(def) {
    const p = def.p || {};
    const skin = p.skin || '#e8b48a';
    const hair = p.hair || '#4b3524';
    const shirt = p.shirt || '#5a8fd0';
    const sleeve = p.sleeve || shirt;
    return {
      skin, skin2: p.skin2 || shade(skin, -0.13),
      hair, hair2: p.hair2 || shade(hair, -0.2),
      eye: p.eye || '#2b4459',
      shirt, shirt2: p.shirt2 || shade(shirt, -0.22),
      sleeve, sleeve2: p.sleeve2 || shade(sleeve, -0.22),
      pants: p.pants || '#3c4460', pants2: p.pants2 || shade(p.pants || '#3c4460', -0.16),
      shoe: p.shoe || '#2a2a2a',
      acc: p.acc || '#f2f2f2', acc2: p.acc2 || shade(p.acc || '#f2f2f2', -0.24),
    };
  }

  // ---- 头（8x8x8） ----------------------------------------------------------
  function paintHead(x, H, o) {
    const hair = o.hair, hair2 = o.hair2, skin = o.skin, skin2 = o.skin2, acc = o.acc;
    const hk = o.hk, face = o.face;
    fill(x, H.top[0], H.top[1], 8, 8, hair);
    fill(x, H.back[0], H.back[1], 8, 8, hair);
    fill(x, H.right[0], H.right[1], 8, 8, skin);
    fill(x, H.left[0], H.left[1], 8, 8, skin);
    fill(x, H.right[0], H.right[1], 8, 3, hair);
    fill(x, H.left[0], H.left[1], 8, 3, hair);
    fill(x, H.bottom[0], H.bottom[1], 8, 8, skin2);
    const f = H.front, r = (dx, dy, w, h, c) => fill(x, f[0] + dx, f[1] + dy, w, h, c);
    fill(x, f[0], f[1], 8, 8, skin);

    // 发型 / 头饰
    if (hk === 'bald') {
      fill(x, H.top[0], H.top[1], 8, 8, skin2);
      fill(x, H.right[0], H.right[1], 8, 3, skin);
      fill(x, H.left[0], H.left[1], 8, 3, skin);
    } else if (hk === 'cap' || hk === 'hood') {
      fill(x, H.top[0], H.top[1], 8, 8, acc);
      fill(x, H.back[0], H.back[1], 8, 8, acc);
      fill(x, H.right[0], H.right[1], 8, 8, acc);
      fill(x, H.left[0], H.left[1], 8, 8, acc);
      if (hk === 'cap') {
        r(0, 0, 8, 2, acc);
        r(0, 2, 8, 1, shade(acc, -0.3));
        fill(x, H.top[0], H.top[1], 8, 1, shade(acc, -0.35));
      } else {
        r(0, 0, 8, 3, acc); r(0, 3, 1, 2, acc); r(7, 3, 1, 2, acc);
        fill(x, H.top[0], H.top[1], 8, 2, shade(acc, -0.2));
      }
    } else {
      r(0, 0, 8, 3, hair);
      const sd = hk === 'long' ? 6 : 3;
      r(0, 3, 1, sd, hair2); r(7, 3, 1, sd, hair2);
      if (hk === 'long') { fill(x, H.right[0], H.right[1], 8, 5, hair); fill(x, H.left[0], H.left[1], 8, 5, hair); }
      if (hk === 'bun') { fill(x, H.top[0] + 3, H.top[1] + 1, 2, 2, hair2); r(3, 0, 2, 1, hair2); }
      if (hk === 'crown') {
        r(1, 0, 6, 1, '#ffd83d'); r(2, 1, 1, 1, '#ffd83d'); r(5, 1, 1, 1, '#ffd83d');
        r(3, 1, 2, 1, '#ffd83d'); r(1, 1, 1, 1, '#ffe97a'); r(6, 1, 1, 1, '#ffe97a');
      }
      if (hk === 'ears') {
        fill(x, H.top[0], H.top[1], 2, 2, hair);
        fill(x, H.top[0] + 6, H.top[1], 2, 2, hair);
        fill(x, H.top[0], H.top[1], 1, 1, '#f2a5b9');
        fill(x, H.top[0] + 7, H.top[1], 1, 1, '#f2a5b9');
      }
    }

    // 脸
    if (face === 'mask') {
      r(0, 0, 8, 8, acc);
      r(1, 2, 1, 2, '#111'); r(6, 2, 1, 2, '#111');
      r(2, 5, 4, 1, '#111'); r(3, 4, 2, 1, '#111');
    } else if (face === 'demon') {
      r(0, 0, 8, 8, '#1b1b22');
      r(1, 2, 2, 2, '#ffffff'); r(5, 2, 2, 2, '#ffffff');
      r(2, 2, 1, 2, '#111');
      r(2, 5, 4, 1, '#ffffff'); r(3, 6, 1, 1, '#ffffff'); r(4, 6, 1, 1, '#ffffff');
    } else if (face === 'diamond') {
      r(0, 0, 8, 8, '#5fd6e8');
      r(0, 0, 8, 1, '#8ae7f5'); r(0, 7, 8, 1, '#2b9cb0');
      r(2, 3, 1, 1, '#ffffff'); r(5, 3, 1, 1, '#ffffff');
      r(3, 5, 2, 1, '#2b8fa8');
    } else if (face === 'fox') {
      r(0, 0, 8, 8, '#d97a26');
      r(0, 0, 8, 2, '#b85f1a');
      r(2, 5, 4, 3, '#f7f3ea'); r(3, 4, 2, 1, '#1a1a1a');
      r(1, 2, 1, 2, '#1a1a1a'); r(6, 2, 1, 2, '#1a1a1a');
      r(0, 0, 1, 1, '#b85f1a'); r(7, 0, 1, 1, '#b85f1a');
    } else if (face === 'ender') {
      r(0, 0, 4, 8, '#f2f2f2'); r(4, 0, 4, 8, '#1d1d24');
      r(1, 3, 1, 2, '#1d1d24'); r(5, 3, 1, 2, '#f2f2f2');
      r(2, 6, 1, 1, '#c9c9c9'); r(5, 6, 1, 1, '#3a3a45');
    } else {
      r(2, 4, 1, 1, o.eye); r(5, 4, 1, 1, o.eye);
      r(3, 5, 1, 1, skin2);
      r(3, 6, 2, 1, '#8a4a3a');
    }
  }

  // ---- 身体（8x12x4） ------------------------------------------------------
  function paintBody(x, B, o) {
    const shirt = o.shirt, shirt2 = o.shirt2, acc = o.acc;
    fill(x, B.front[0], B.front[1], 8, 12, shirt);
    fill(x, B.back[0], B.back[1], 8, 12, shirt2);
    fill(x, B.right[0], B.right[1], 4, 12, shade(shirt, -0.12));
    fill(x, B.left[0], B.left[1], 4, 12, shade(shirt, -0.12));
    fill(x, B.top[0], B.top[1], 8, 4, shirt2);
    fill(x, B.bottom[0], B.bottom[1], 8, 4, shirt2);
    const r = (dx, dy, w, h, c) => fill(x, B.front[0] + dx, B.front[1] + dy, w, h, c);
    const top = o.top;
    if (top === 'stripes') {
      for (let y = 0; y < 12; y += 3) r(0, y, 8, 1, acc);
    } else if (top === 'checker') {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2 === 0) r(i * 2, j * 2, 2, 2, acc);
    } else if (top === 'suit') {
      r(0, 0, 8, 12, '#1c1c22');
      r(3, 0, 2, 5, '#f4f4f4');
      r(3, 1, 1, 4, acc);
      r(0, 0, 8, 1, '#0f0f14');
    } else if (top === 'hoodie') {
      r(0, 0, 8, 1, shirt2);
      r(3, 0, 1, 12, shirt2);
      r(1, 8, 3, 2, shirt2); r(4, 8, 3, 2, shirt2);
      r(2, 1, 1, 2, acc); r(5, 1, 1, 2, acc);
    } else if (top === 'jacket') {
      r(0, 0, 1, 12, acc); r(7, 0, 1, 12, acc);
      r(2, 0, 4, 1, shirt2);
      r(3, 1, 2, 8, shade(shirt, 0.12));
    } else if (top === 'dress') {
      r(0, 7, 8, 5, acc);
      r(0, 7, 8, 1, o.acc2);
    } else if (top === 'tee') {
      r(0, 0, 8, 1, shirt2);
      r(1, 0, 6, 1, o.skin);
    } else {
      r(2, 0, 4, 1, shirt2);
    }
  }

  // ---- 手臂 / 腿（4x12x4） -------------------------------------------------
  function paintArm(x, A, o) {
    const sleeve = o.sleeve, sleeve2 = o.sleeve2, skin = o.skin, skin2 = o.skin2;
    for (const k of ['right', 'front', 'left', 'back']) {
      const u = A[k][0], v = A[k][1];
      fill(x, u, v, 4, 12, sleeve);
      fill(x, u, v, 4, 4, sleeve2);
      if (!o.long) {
        fill(x, u, v + 4, 4, 8, skin);
        fill(x, u, v + 10, 4, 2, skin2);
      }
    }
    fill(x, A.top[0], A.top[1], 4, 4, sleeve2);
    fill(x, A.bottom[0], A.bottom[1], 4, 4, o.long ? sleeve2 : skin2);
  }
  function paintLeg(x, L, o) {
    const pants = o.pants, shoe = o.shoe;
    for (const k of ['right', 'front', 'left', 'back']) {
      const u = L[k][0], v = L[k][1];
      fill(x, u, v, 4, 12, pants);
      fill(x, u, v + 9, 4, 3, shoe);
    }
    fill(x, L.top[0], L.top[1], 4, 4, pants);
    fill(x, L.bottom[0], L.bottom[1], 4, 4, shoe);
  }

  function buildSkinCanvas(def) {
    const c = mk(64, 64), x = c.getContext('2d');
    x.clearRect(0, 0, 64, 64);
    const o = palette(def);
    o.hk = def.hk || 'short';
    o.face = def.face || 'normal';
    o.top = def.top || 'plain';
    o.long = !!def.longSleeve;
    paintHead(x, HEAD, o);
    paintBody(x, BODY, o);
    paintArm(x, ARM_R, o);
    paintArm(x, ARM_L, o);
    paintLeg(x, LEG_R, o);
    paintLeg(x, LEG_L, o);
    return c;
  }

  // ---- 皮肤数据 ------------------------------------------------------------
  // 主播皮肤是 js/skins-data.js 里的真实贴图（按账号从 Mojang 官方皮肤服务器抓取）
  const DATA = (window.SKINS_DATA && window.SKINS_DATA.list) || {};
  const SKINS = [
    { id: 'steve', name: '史蒂夫', model: 'steve' },
    { id: 'alex', name: '爱丽丝', model: 'alex' },
  ];
  for (const id in DATA) {
    const d = DATA[id];
    SKINS.push({ id, name: d.name || id, model: d.model === 'slim' ? 'alex' : 'steve', src: d.url });
  }
  // 官方史蒂夫 / 爱丽丝贴图缺失时的兜底绘制
  const FALLBACK = {
    steve: { model: 'steve', hk: 'short', face: 'normal', top: 'plain', p: { skin: '#c99a74', hair: '#3b2a1c', shirt: '#00a8a8', pants: '#4a4a94', shoe: '#3a3a3a', eye: '#4a4a94' } },
    alex: { model: 'alex', hk: 'short', face: 'normal', top: 'plain', p: { skin: '#f9c9a4', hair: '#d97a26', shirt: '#5fa84a', pants: '#6b4a2b', shoe: '#3d3d3d', eye: '#2f7d32' } },
  };

  // ---- 披风 ----------------------------------------------------------------
  // deco 是中央图案；base/base2 是竖直渐变的起止色
  // 官方披风的真实贴图来自 js/capes-data.js；没有该文件时用下面的程序化绘制兜底
  const CAPES = [{ id: 'none', name: '无' }].concat(
    (window.CAPES_DATA || []).map((c) => ({ id: c.id, name: c.name, src: c.url }))
  );
  const FALLBACK_CAPES = [
    { id: 'mojang', name: 'Mojang', base: '#cf2f34', base2: '#8e1a1e', acc: '#f4f4f4', deco: 'mojang' },
    { id: 'migrator', name: 'Migrator', base: '#e2564a', base2: '#8c1f1c', acc: '#ffe2b0', deco: 'mojang' },
    { id: 'minecon2011', name: 'MineCon 2011', base: '#214d99', base2: '#122f63', acc: '#ffd83d', deco: 'pick' },
    { id: 'minecon2012', name: 'MineCon 2012', base: '#3c3c3c', base2: '#1c1c1c', acc: '#eaeaea', deco: 'creeper' },
  ];

  const DECO = {
    mojang(x, a) {
      fill(x, 2, 4, 1, 8, a); fill(x, 7, 4, 1, 8, a);
      fill(x, 3, 5, 1, 2, a); fill(x, 4, 4, 2, 1, a); fill(x, 5, 5, 1, 2, a); fill(x, 6, 4, 1, 8, a);
    },
    pick(x, a) {
      fill(x, 1, 4, 8, 1, a); fill(x, 2, 3, 1, 1, a); fill(x, 7, 3, 1, 1, a);
      fill(x, 4, 5, 2, 8, a); fill(x, 3, 12, 4, 1, a);
    },
    creeper(x, a) {
      fill(x, 2, 5, 2, 2, a); fill(x, 6, 5, 2, 2, a);
      fill(x, 4, 7, 2, 4, a); fill(x, 3, 8, 1, 3, a); fill(x, 6, 8, 1, 3, a);
    },
    diag(x, a) {
      for (let y = 0; y < 16; y++) for (let i = 0; i < 10; i++) if ((i + y) % 6 < 2) fill(x, i, y, 1, 1, a);
    },
    heart(x, a) {
      fill(x, 3, 5, 2, 1, a); fill(x, 5, 5, 2, 1, a);
      fill(x, 2, 6, 6, 2, a); fill(x, 3, 8, 4, 1, a); fill(x, 4, 9, 2, 1, a);
    },
    border(x, a) {
      fill(x, 0, 0, 10, 1, a); fill(x, 0, 15, 10, 1, a);
      fill(x, 0, 0, 1, 16, a); fill(x, 9, 0, 1, 16, a);
    },
    star(x, a) {
      fill(x, 4, 4, 2, 8, a); fill(x, 1, 7, 8, 2, a);
      fill(x, 3, 5, 1, 1, a); fill(x, 6, 5, 1, 1, a);
      fill(x, 3, 10, 1, 1, a); fill(x, 6, 10, 1, 1, a);
    },
    scroll(x, a) {
      fill(x, 3, 3, 4, 10, '#f2e0b8');
      fill(x, 2, 2, 6, 2, a); fill(x, 2, 12, 6, 2, a);
      fill(x, 4, 5, 2, 1, '#8a6a3a'); fill(x, 4, 7, 2, 1, '#8a6a3a'); fill(x, 4, 9, 2, 1, '#8a6a3a');
    },
    checker(x, a) {
      for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2 === 0) fill(x, i * 2, j * 2, 2, 2, a);
    },
    map(x, a) {
      fill(x, 1, 3, 8, 10, a);
      fill(x, 2, 5, 2, 2, '#7cb342'); fill(x, 5, 8, 3, 2, '#7cb342');
      fill(x, 3, 10, 1, 1, '#5d4037'); fill(x, 6, 4, 1, 1, '#5d4037');
      fill(x, 7, 4, 1, 1, '#5d4037');
    },
    ring(x, a) {
      disc(x, 5, 8, 4, a);
      disc(x, 5, 8, 3, '#2f7d32');
      disc(x, 5, 8, 2, a);
      disc(x, 5, 8, 1, '#2f7d32');
    },
    turtle(x, a) {
      fill(x, 1, 3, 8, 9, a);
      fill(x, 2, 4, 6, 2, '#5f9a3a'); fill(x, 2, 8, 6, 2, '#5f9a3a');
      fill(x, 4, 5, 2, 5, '#5f9a3a');
    },
    petal(x, a) {
      disc(x, 3, 6, 2, '#ffd0e2'); disc(x, 7, 9, 2, '#ffe4ee'); disc(x, 5, 12, 1, '#ffd0e2');
      fill(x, 4, 4, 2, 1, a); fill(x, 8, 7, 2, 1, a);
    },
    num15(x, a) {
      fill(x, 2, 5, 1, 6, a); fill(x, 1, 6, 1, 1, a);
      fill(x, 5, 5, 3, 1, a); fill(x, 5, 6, 1, 3, a); fill(x, 5, 9, 3, 1, a); fill(x, 7, 7, 1, 2, a);
    },
    cobble(x, a) {
      fill(x, 1, 3, 3, 2, a); fill(x, 5, 3, 4, 3, a);
      fill(x, 2, 6, 2, 3, a); fill(x, 5, 7, 3, 2, a);
      fill(x, 1, 10, 4, 2, a); fill(x, 6, 10, 3, 1, a);
    },
    pan(x, a) {
      fill(x, 2, 4, 6, 2, a); fill(x, 1, 6, 8, 1, a);
      fill(x, 4, 9, 2, 5, '#5a5a64'); fill(x, 3, 13, 4, 1, '#5a5a64');
    },
    cake(x, a) {
      fill(x, 2, 7, 6, 5, a); fill(x, 2, 7, 6, 1, '#ff6b9d');
      fill(x, 3, 5, 1, 2, '#ffffff'); fill(x, 5, 5, 1, 2, '#ffffff'); fill(x, 7, 5, 1, 2, '#ffffff');
    },
    code(x, a) {
      fill(x, 2, 5, 1, 1, a); fill(x, 1, 6, 1, 1, a); fill(x, 2, 7, 1, 1, a);
      fill(x, 7, 5, 1, 1, a); fill(x, 8, 6, 1, 1, a); fill(x, 7, 7, 1, 1, a);
      fill(x, 4, 4, 1, 1, a); fill(x, 5, 5, 1, 2, a); fill(x, 4, 8, 1, 1, a);
    },
  };

  function buildCapeCanvas(def) {
    const c = mk(64, 32), x = c.getContext('2d');
    x.clearRect(0, 0, 64, 32);
    const W = 10, H = 16;
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, def.base);
    g.addColorStop(1, def.base2 || shade(def.base, -0.35));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // 顶边高光 / 底边阴影 / 两侧收边，避免看起来像一张纸
    fill(x, 0, 0, W, 1, 'rgba(255,255,255,0.16)');
    fill(x, 0, H - 2, W, 2, 'rgba(0,0,0,0.3)');
    fill(x, 0, 0, 1, H, 'rgba(0,0,0,0.10)');
    fill(x, W - 1, 0, 1, H, 'rgba(0,0,0,0.18)');
    const a = def.acc || '#ffffff';
    if (DECO[def.deco]) DECO[def.deco](x, a);
    fill(x, 52, 0, 1, 16, 'rgba(0,0,0,0.15)'); // 内面占位，防止采样到空白
    return c;
  }

  // ---- 缓存 / 安装 ---------------------------------------------------------
  const _skinCanvas = {}, _capeCanvas = {}, _thumb = {}, _skinImg = {};
  function skinCanvas(id) {
    if (!_skinCanvas[id]) _skinCanvas[id] = buildSkinCanvas(FALLBACK[id] || FALLBACK.steve);
    return _skinCanvas[id];
  }
  function skinImage(sk) {
    if (!sk.src) return null;
    if (!_skinImg[sk.id]) { const im = new Image(); im.src = sk.src; _skinImg[sk.id] = im; }
    return _skinImg[sk.id];
  }
  function skinReady(id) {
    const im = skinImage(skinById(id));
    return !!(im && im.complete && im.naturalWidth);
  }
  function skinSource(id) {
    const sk = skinById(id);
    const im = skinImage(sk);
    if (im && im.complete && im.naturalWidth) return im;
    return skinCanvas('steve');
  }
  const _capeImg = {};
  function capeImage(def) {
    if (!def.src) return null;
    if (!_capeImg[def.id]) { const im = new Image(); im.src = def.src; _capeImg[def.id] = im; }
    return _capeImg[def.id];
  }
  function capeCanvas(id) {
    const def = capeById(id);
    const im = capeImage(def);
    if (im) return im;
    if (!_capeCanvas[id]) _capeCanvas[id] = buildCapeCanvas(FALLBACK_CAPES.find((c) => c.id === id) || def);
    return _capeCanvas[id];
  }
  function capeThumb(id) {
    if (id === 'none') return null;
    return capeCanvas(id);
  }
  // UI 用的小头像（取头部正面 8x8）
  function skinThumb(id) {
    const ready = id === 'steve' || id === 'alex' || skinReady(id);
    if (!ready) {
      const c = mk(8, 8);
      c.getContext('2d').drawImage(skinCanvas('steve'), 8, 8, 8, 8, 0, 0, 8, 8);
      return c;
    }
    if (!_thumb[id]) {
      const src = skinSource(id), c = mk(8, 8), x = c.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(src, 8, 8, 8, 8, 0, 0, 8, 8);
      x.drawImage(src, 40, 8, 8, 8, 0, 0, 8, 8);   // 帽子 / 面具层
      _thumb[id] = c;
    }
    return _thumb[id];
  }

  function install(images) {
    if (!images) return;
    for (const sk of SKINS) {
      if (sk.src) { skinImage(sk); images['skin_' + sk.id] = sk.src; continue; }
      // 资源包里自带的官方史蒂夫 / 爱丽丝贴图
      images['skin_' + sk.id] = images[sk.id] || skinCanvas(sk.id).toDataURL();
    }
    images.steve = images['skin_steve'];
    images.alex = images['skin_alex'];
    for (const cape of CAPES) {
      if (cape.id === 'none') continue;
      if (cape.src) { capeImage(cape); images['cape_' + cape.id] = cape.src; }
      else images['cape_' + cape.id] = capeCanvas(cape.id).toDataURL();
    }
  }

  // 2D 人形预览（不依赖 WebGL，用来在设置里看皮肤与披风）
  // cx 是模型中心，topY 是头顶，s 是每皮肤像素的屏幕像素；back=true 画背面
  function drawPlayer2D(ctx, skinId, capeId, cx, topY, s, back) {
    const def = skinById(skinId);
    const img = skinSource(def.id);
    const aw = def.model === 'alex' ? 3 : 4;
    const cap = capeId && capeId !== 'none' ? capeThumb(capeId) : null;
    const old = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    const part = (sx, sy, sw, sh, dx, dy) => ctx.drawImage(img, sx, sy, sw, sh, Math.round(cx + dx * s), Math.round(topY + dy * s), Math.round(sw * s), Math.round(sh * s));
    const capeAt = () => { if (cap) ctx.drawImage(cap, 0, 0, 10, 16, Math.round(cx - 5 * s), Math.round(topY + 8 * s), Math.round(10 * s), Math.round(16 * s)); };
    if (!back) capeAt();  // 正面：披风在身后，只从身体两侧和下方露出
    // 腿
    part(back ? 12 : 4, 20, 4, 12, 0, 20);
    part(back ? 28 : 20, 52, 4, 12, -4, 20);
    // 身体
    part(back ? 32 : 20, 20, 8, 12, -4, 8);
    // 手臂
    part(back ? 52 : 44, 20, aw, 12, 4, 8);
    part(back ? 44 : 36, 52, aw, 12, -4 - aw, 8);
    // 头 + 第二层（帽子 / 面具 / 头发）
    part(back ? 24 : 8, 8, 8, 8, -4, 0);
    part(back ? 56 : 40, 8, 8, 8, -4, 0);
    if (back) capeAt();   // 背面：披风整块盖在背上
    ctx.imageSmoothingEnabled = old;
  }

  function skinById(id) { return SKINS.find((s) => s.id === id) || SKINS[0]; }
  function capeById(id) { return CAPES.find((c) => c.id === id) || CAPES[0]; }

  try { install(window.ASSETS && window.ASSETS.images); } catch (e) { }

  return { SKINS, CAPES, install, skinById, capeById, capeThumb, skinThumb, drawPlayer2D };
})();
