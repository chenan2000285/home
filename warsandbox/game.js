/* 战境沙盒 · 河谷桥梁 —— 单机可玩原型
   核心：快速建造 + 局部破坏 + 补给线博弈 + AI 小队防守 */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------- 画面 ----------------
let W = 0, H = 0, DPR = 1, zoom = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.floor(W * DPR); cv.height = Math.floor(H * DPR);
  zoom = clamp(Math.min(W / 1150, H / 720), 0.55, 1.1);
}
window.addEventListener('resize', resize);
resize();

const cam = { x: 0, y: 0 };
const WORLD = { w: 2100, h: 1150 };

// 地形：一条竖直的河谷，中间一座桥，上游浅滩
const RIVER = { x0: 900, x1: 1120 };
const BRIDGE = { x0: 900, x1: 1120, y0: 520, y1: 660 };
const FORD = { x0: 900, x1: 1120, y0: 120, y1: 250 };

// ---------------- 资源与建筑 ----------------
const BT = {
  sandbag: { key: '1', name: '沙袋', cost: 10, hp: 220, w: 56, h: 20, col: '#8c7a55', edge: '#a89264', desc: '挡路 + 掩体' },
  trench:  { key: '2', name: '战壕', cost: 8,  hp: 9999, w: 68, h: 36, col: '#3d3527', edge: '#5a4f3a', desc: '减伤 + 回血' },
  post:    { key: '3', name: '兵站', cost: 30, hp: 320, w: 42, h: 42, col: '#2f6b4d', edge: '#4d9a70', desc: '前线重生点' },
  turret:  { key: '4', name: '炮塔', cost: 40, hp: 280, w: 34, h: 34, col: '#46525d', edge: '#7791a3', desc: '自动射击，吃补给' },
  supply:  { key: '5', name: '补给站', cost: 25, hp: 260, w: 40, h: 40, col: '#8a5f2c', edge: '#d0954a', desc: '延伸补给覆盖' },
};
const BT_ORDER = ['sandbag', 'trench', 'post', 'turret', 'supply'];

const ENEMY_T = {
  grunt: { hp: 60, sp: 62, dmg: 7, rate: 0.9, range: 230, col: '#c94b3f', r: 9, reward: 2 },
  runner:{ hp: 40, sp: 108, dmg: 5, rate: 0.55, range: 150, col: '#e0703a', r: 8, reward: 2 },
  heavy: { hp: 150, sp: 42, dmg: 12, rate: 1.3, range: 250, col: '#8e2f3a', r: 12, reward: 4 },
};

// ---------------- 游戏状态 ----------------
const G = {
  running: false, over: false, win: false, t: 0,
  mats: 45, fuel: 12,
  wave: 0, MAXWAVE: 12, phase: 'prep', prepT: 20, spawnQueue: [],
  core: { x: 300, y: 575, hp: 1200, max: 1200, r: 34 },
  buildings: [], bullets: [], parts: [], floats: [], pickups: [], enemies: [], allies: [],
  shake: 0, buildKey: null, rot: 0, placing: false,
  kills: 0, built: 0, killsThisWave: 0,
  sel: null,
};

const player = { x: 420, y: 575, r: 11, hp: 120, max: 120, sp: 190, ang: 0, fireCd: 0, dead: 0 };

// ---------------- 输入 ----------------
const keys = Object.create(null);
const mouse = { x: 0, y: 0, sx: 0, sy: 0, down: false, active: false };

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === 'r') { G.rot = (G.rot + 1) % 2; }
  if (k >= '1' && k <= '5') { const id = BT_ORDER[+k - 1]; G.buildKey = G.buildKey === id ? null : id; }
  if (k === 'escape') G.buildKey = null;
  if (k === ' ') { e.preventDefault(); }
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

cv.addEventListener('mousemove', (e) => { mouse.sx = e.clientX; mouse.sy = e.clientY; mouse.active = true; toWorld(e.clientX, e.clientY, mouse); });
cv.addEventListener('mousedown', (e) => {
  if (!G.running || G.over) return;
  if (e.button === 0) {
    if (G.buildKey) tryBuild(toWorld(e.clientX, e.clientY, {}));
    else mouse.down = true;
  } else if (e.button === 2) { G.buildKey = null; }
});
addEventListener('mouseup', () => { mouse.down = false; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());

// 触屏：点地面移动，建造模式点一下放置
let touchMove = null;
cv.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const t = e.changedTouches[0];
  const p = toWorld(t.clientX, t.clientY, {});
  if (!G.running || G.over) return;
  if (G.buildKey) { tryBuild(p); return; }
  touchMove = p;
}, { passive: false });
cv.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });

function toWorld(sx, sy, out) {
  out.x = sx / zoom + cam.x; out.y = sy / zoom + cam.y; return out;
}

// ---------------- 建造 ----------------
function canPlace(type, x, y) {
  const d = BT[type];
  const w = G.rot ? d.h : d.w, h = G.rot ? d.w : d.h;
  const rect = { x: x - w / 2, y: y - h / 2, w, h };
  if (rect.x < 40 || rect.y < 40 || rect.x + w > WORLD.w - 40 || rect.y + h > WORLD.h - 40) return false;
  const cx = rect.x + w / 2, cy = rect.y + h / 2;
  // 河里不能建（桥上可以）
  if (cx > RIVER.x0 && cx < RIVER.x1 && !(cy > BRIDGE.y0 && cy < BRIDGE.y1)) return false;
  // 核心附近留空
  if (Math.hypot(cx - G.core.x, cy - G.core.y) < 70) return false;
  // 敌人出生区禁建
  if (cx > 1750) return false;
  // 与已有建筑重叠
  for (const b of G.buildings) {
    if (!b.alive) continue;
    if (rect.x < b.x + b.w && rect.x + w > b.x && rect.y < b.y + b.h && rect.y + h > b.y) return false;
  }
  return true;
}

function tryBuild(p) {
  const type = G.buildKey; if (!type) return;
  const d = BT[type];
  if (G.mats < d.cost) { toast('物资不够（需要 ' + d.cost + '）'); return; }
  if (!canPlace(type, p.x, p.y)) { toast('这里不能建：太挤或在河里'); return; }
  const w = G.rot ? d.h : d.w, h = G.rot ? d.w : d.h;
  const b = {
    type, x: p.x - w / 2, y: p.y - h / 2, w, h, hp: d.hp, max: d.hp,
    alive: true, cd: 0, sup: 'red', buildT: 0.35, ang: 0, aliveT: 0,
  };
  G.buildings.push(b);
  G.mats -= d.cost;
  G.built++;
  puff(p.x, p.y, d.col, 10);
  beep(300, 0.05, 0.05);
}

// ---------------- 补给 ----------------
function supplyNodes() {
  const out = [{ x: G.core.x, y: G.core.y, r: 460, src: true }];
  for (const b of G.buildings) {
    if (!b.alive || b.type !== 'supply') continue;
    if (b.hp <= 0) continue;
    out.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, r: 340 });
  }
  return out;
}

function updateSupply() {
  const nodes = supplyNodes();
  // 补给站自身要连在某个节点上，才有电
  const live = [nodes[0]];
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    let ok = false;
    for (const l of live) {
      if (Math.hypot(n.x - l.x, n.y - l.y) < l.r) { ok = true; break; }
    }
    n.ok = ok;
    if (ok) live.push(n);
  }
  nodes[0].ok = true;
  let g = 0, y = 0, r = 0;
  for (const b of G.buildings) {
    if (!b.alive) continue;
    if (b.type === 'trench') { b.sup = 'na'; continue; }
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    let best = 'red';
    for (const n of live) {
      if (!n.ok) continue;
      const dd = Math.hypot(cx - n.x, cy - n.y);
      if (dd < n.r) { best = 'green'; break; }
      if (dd < n.r * 1.35) best = 'yellow';
    }
    b.sup = best;
    if (best === 'green') g++; else if (best === 'yellow') y++; else r++;
  }
  return { g, y, r, live };
}

// ---------------- 实体 ----------------
function spawnEnemy(type, x, y) {
  const t = ENEMY_T[type];
  G.enemies.push({ type, x, y, hp: t.hp, max: t.hp, r: t.r, cd: rnd(0, 0.6), ang: 0, sp: t.sp, hitT: 0, dead: false });
}

function spawnWave(n) {
  const count = Math.min(4 + n * 2, 30);
  const q = [];
  for (let i = 0; i < count; i++) {
    let type = 'grunt';
    const roll = Math.random();
    if (n >= 3 && roll < 0.28) type = 'runner';
    if (n >= 5 && roll > 0.82) type = 'heavy';
    q.push({ type, delay: i * 0.55 + rnd(0, 0.8), side: Math.random() < 0.28 ? 1 : 0 });
  }
  G.spawnQueue = q;
  G.phase = 'fight';
  G.killsThisWave = 0;
  toast('第 ' + n + ' 波来了');
  beep(220, 0.12, 0.06);
}

function updateSpawn(dt) {
  if (!G.spawnQueue.length) return;
  for (let i = G.spawnQueue.length - 1; i >= 0; i--) {
    const s = G.spawnQueue[i];
    s.delay -= dt;
    if (s.delay <= 0) {
      const x = s.side ? 1980 : 1850 + rnd(-40, 60);
      const y = s.side ? rnd(150, 1000) : rnd(400, 800);
      spawnEnemy(s.type, x, y);
      G.spawnQueue.splice(i, 1);
    }
  }
}

function damageBuilding(b, dmg) {
  b.hp -= dmg;
  if (b.hp <= 0 && b.alive) {
    b.alive = false;
    b.deadAt = G.t;
    puff(b.x + b.w / 2, b.y + b.h / 2, BT[b.type].col, 16);
    G.shake = Math.max(G.shake, 4);
    beep(120, 0.1, 0.05);
  }
}

// ---------------- 碰撞 ----------------
function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = clamp(cx, rx, rx + rw), ny = clamp(cy, ry, ry + rh);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

function blocked(x, y, r, self) {
  for (const b of G.buildings) {
    if (!b.alive || b === self) continue;
    if (b.type === 'trench') continue;
    if (circleRect(x, y, r, b.x, b.y, b.w, b.h)) return b;
  }
  return null;
}

function moveEnt(e, dx, dy) {
  const nx = e.x + dx;
  let b = blocked(nx, e.y, e.r, null);
  if (!b) e.x = nx;
  const ny = e.y + dy;
  b = blocked(e.x, ny, e.r, null);
  if (!b) e.y = ny;
  // 河流不可通行
  if (inWater(e.x, e.y)) {
    e.x -= dx; e.y -= dy;
  }
  e.x = clamp(e.x, 20, WORLD.w - 20);
  e.y = clamp(e.y, 20, WORLD.h - 20);
}

// 跨河寻路：先纵向对齐桥或浅滩，再横向通过
function navDir(e, tx, ty) {
  const inBand = e.x > RIVER.x0 - 2 && e.x < RIVER.x1 + 2;
  const cross = (e.x < RIVER.x0 && tx > RIVER.x1) || (e.x > RIVER.x1 && tx < RIVER.x0);
  if ((cross || inBand) && Math.abs(tx - e.x) > 26) {
    const by = (BRIDGE.y0 + BRIDGE.y1) / 2, fy = (FORD.y0 + FORD.y1) / 2;
    const laneY = Math.abs(e.y - by) <= Math.abs(e.y - fy) * 1.15 ? by : fy;
    if (Math.abs(e.y - laneY) > 24) return [0, Math.sign(laneY - e.y)];
    if (e.x < RIVER.x0) return [1, 0];
    if (e.x > RIVER.x1) return [-1, 0];
    return [Math.sign(tx - e.x) || 1, 0];
  }
  const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
  return [dx / d, dy / d];
}

function inWater(x, y) {
  if (x < RIVER.x0 || x > RIVER.x1) return false;
  if (y > BRIDGE.y0 && y < BRIDGE.y1) return false;
  if (y > FORD.y0 && y < FORD.y1) return false;
  return true;
}

// ---------------- 更新 ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.running && !G.over) { update(dt); updateHUD(dt); syncBuildUIThrottle(dt); }
  render(dt);
  requestAnimationFrame(frame);
}

function update(dt) {
  G.t += dt;

  // ---- 玩家 ----
  if (player.dead > 0) {
    player.dead -= dt;
    if (player.dead <= 0) respawn(player);
  } else {
    let mx = 0, my = 0;
    if (keys['a'] || keys['arrowleft']) mx -= 1;
    if (keys['d'] || keys['arrowright']) mx += 1;
    if (keys['w'] || keys['arrowup']) my -= 1;
    if (keys['s'] || keys['arrowdown']) my += 1;
    if (touchMove) {
      const d = Math.hypot(touchMove.x - player.x, touchMove.y - player.y);
      if (d > 12) { mx = (touchMove.x - player.x) / d; my = (touchMove.y - player.y) / d; }
      else touchMove = null;
    }
    const len = Math.hypot(mx, my) || 1;
    const spd = player.sp * (inWater(player.x, player.y) ? 0.55 : 1);
    moveEnt(player, mx / len * spd * dt, my / len * spd * dt);

    // 瞄准
    let tgt = mouse.active ? mouse : null;
    let near = nearestEnemy(player, 460);
    if (near) {
      const a = Math.atan2(near.y - player.y, near.x - player.x);
      if (!tgt) player.ang = a;
      else {
        const am = Math.atan2(mouse.y - player.y, mouse.x - player.x);
        player.ang = am;
      }
    } else if (mouse.active) player.ang = Math.atan2(mouse.y - player.y, mouse.x - player.x);

    // 射击
    player.fireCd -= dt;
    if (player.fireCd <= 0) {
      const wantFire = mouse.down || !!near;
      if (wantFire) {
        if (near && Math.hypot(near.x - player.x, near.y - player.y) < 470) {
          shoot(player, near);
        } else if (mouse.down) {
          shootAt(player, player.ang);
        }
      }
    }
  }

  // ---- 友军 ----
  for (const a of G.allies) {
    if (a.dead) { a.respawn -= dt; if (a.respawn <= 0) reviveAlly(a); continue; }
    a.cd -= dt;
    const e = nearestEnemy(a, 330);
    if (e) {
      const d = Math.hypot(e.x - a.x, e.y - a.y);
      if (d > 240) {
        const ang = Math.atan2(e.y - a.y, e.x - a.x);
        moveEnt(a, Math.cos(ang) * 90 * dt, Math.sin(ang) * 90 * dt);
      }
      if (a.cd <= 0) { a.cd = 0.55 + Math.random() * 0.2; shootAt(a, Math.atan2(e.y - a.y, e.x - a.x), 8); }
    } else {
      // 跟随玩家
      const d = Math.hypot(player.x - a.x, player.y - a.y);
      if (d > 130) {
        const [nx, ny] = navDir(a, player.x, player.y);
        moveEnt(a, nx * 110 * dt, ny * 110 * dt);
      }
    }
  }

  // ---- 敌人 ----
  for (const e of G.enemies) {
    if (e.hp <= 0) continue;
    e.hitT = Math.max(0, e.hitT - dt);
    e.cd -= dt;
    const tgt = pickTarget(e);
    if (!tgt) continue;
    const d = Math.hypot(tgt.x - e.x, tgt.y - e.y);
    const range = ENEMY_T[e.type].range;
    const blocking = blocked(e.x, e.y, e.r, null);
    if (tgt.kind === 'building') {
      if (d > 26) {
        const [nx, ny] = navDir(e, tgt.x, tgt.y);
        moveEnt(e, nx * ENEMY_T[e.type].sp * dt, ny * ENEMY_T[e.type].sp * dt);
      }
      if (e.cd <= 0 && d < 40) { e.cd = ENEMY_T[e.type].rate; damageBuilding(tgt.b, ENEMY_T[e.type].dmg * 2.2); }
      continue;
    }
    if (d > range * 0.82) {
      const [nx, ny] = navDir(e, tgt.x, tgt.y);
      const sp = ENEMY_T[e.type].sp * (inWater(e.x, e.y) ? 0.55 : 1);
      moveEnt(e, nx * sp * dt, ny * sp * dt);
    }
    if (e.cd <= 0 && d < range) {
      e.cd = ENEMY_T[e.type].rate;
      shootAt(e, Math.atan2(tgt.y - e.y, tgt.x - e.x), ENEMY_T[e.type].dmg, true);
    }
  }
  G.enemies = G.enemies.filter((e) => e.hp > 0);

  // ---- 建筑 ----
  for (const b of G.buildings) {
    if (!b.alive) continue;
    b.buildT = Math.max(0, b.buildT - dt);
    if (b.type === 'turret') {
      b.cd -= dt;
      if (b.cd <= 0) {
        const e = nearestEnemy({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, 400);
        if (e) {
          const rate = b.sup === 'green' ? 0.42 : b.sup === 'yellow' ? 0.68 : 1.1;
          b.cd = rate;
          const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
          shootAt(c, Math.atan2(e.y - c.y, e.x - c.x), 15, true);
        }
      }
    }
    if (b.type === 'trench') {
      b.hp = b.max;
    }
  }

  // ---- 子弹 ----
  for (const bl of G.bullets) {
    bl.life -= dt;
    bl.x += bl.vx * dt; bl.y += bl.vy * dt;
    if (bl.team === 'player') {
      for (const e of G.enemies) {
        if (e.hp <= 0) continue;
        if (Math.hypot(e.x - bl.x, e.y - bl.y) < e.r + 3) {
          e.hp -= bl.dmg; e.hitT = 0.12; bl.life = 0;
          if (e.hp <= 0) { onKill(e); }
          break;
        }
      }
      if (bl.life > 0) {
        for (const b of G.buildings) {
          if (!b.alive || b.type === 'trench') continue;
          if (bl.x > b.x && bl.x < b.x + b.w && bl.y > b.y && bl.y < b.y + b.h) { bl.life = 0; break; }
        }
      }
    } else {
      if (player.dead <= 0 && Math.hypot(player.x - bl.x, player.y - bl.y) < player.r + 3) {
        hurtPlayer(bl.dmg); bl.life = 0;
      }
      for (const a of G.allies) {
        if (a.dead || bl.life <= 0) continue;
        if (Math.hypot(a.x - bl.x, a.y - bl.y) < a.r + 3) { hurtAlly(a, bl.dmg); bl.life = 0; }
      }
      if (bl.life > 0) {
        for (const b of G.buildings) {
          if (!b.alive || b.type === 'trench') continue;
          if (bl.x > b.x && bl.x < b.x + b.w && bl.y > b.y && bl.y < b.y + b.h) { damageBuilding(b, bl.dmg * 0.8); bl.life = 0; break; }
        }
      }
      if (bl.life > 0 && Math.hypot(G.core.x - bl.x, G.core.y - bl.y) < G.core.r) {
        G.core.hp -= bl.dmg; bl.life = 0; G.shake = Math.max(G.shake, 3);
        if (G.core.hp <= 0) { G.core.hp = 0; gameOver(false); }
      }
    }
  }
  G.bullets = G.bullets.filter((b) => b.life > 0);

  // ---- 粒子 / 飘字 ----
  for (const p of G.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
  G.parts = G.parts.filter((p) => p.life > 0);
  for (const f of G.floats) { f.life -= dt; f.y -= 24 * dt; }
  G.floats = G.floats.filter((f) => f.life > 0);

  // ---- 资源点 ----
  for (const p of G.pickups) {
    p.t -= dt;
    if (p.t <= 0 && !p.ready) { p.ready = true; }
    if (!p.ready) continue;
    if (player.dead <= 0 && Math.hypot(player.x - p.x, player.y - p.y) < 34) {
      p.ready = false; p.t = 50;
      G.mats += 14;
      G.floats.push({ x: p.x, y: p.y, text: '+14 物资', life: 1.2, col: '#ffb84d' });
      beep(520, 0.07, 0.04);
    }
  }

  // ---- 补给 ----
  const sup = updateSupply();
  G.supStat = sup;

  // 核心慢修：有补给才修
  if (G.core.hp > 0 && G.core.hp < G.core.max) {
    G.core.hp = Math.min(G.core.max, G.core.hp + (sup.g > 0 ? 3.2 : 0) * dt);
  }

  // ---- 波次 ----
  if (G.phase === 'prep') {
    G.prepT -= dt;
    if (G.prepT <= 0) { G.wave++; spawnWave(G.wave); }
  } else {
    updateSpawn(dt);
    if (!G.spawnQueue.length && !G.enemies.length) {
      if (G.wave >= G.MAXWAVE) { gameOver(true); }
      else {
        G.phase = 'prep';
        G.prepT = 22;
        G.mats += 18; G.fuel += 4;
        toast('第 ' + G.wave + ' 波清空，休整 22 秒');
        beep(660, 0.1, 0.05);
      }
    }
  }

  // ---- 相机 ----
  const vw = W / zoom, vh = H / zoom;
  let tx = player.x - vw / 2, ty = player.y - vh / 2;
  tx = clamp(tx, 0, Math.max(0, WORLD.w - vw));
  ty = clamp(ty, 0, Math.max(0, WORLD.h - vh));
  cam.x = lerp(cam.x, tx, Math.min(1, dt * 7));
  cam.y = lerp(cam.y, ty, Math.min(1, dt * 7));

  G.shake = Math.max(0, G.shake - dt * 22);

  // 清理消失的废墟
  G.buildings = G.buildings.filter((b) => b.alive || G.t - b.deadAt < 999);
}

function pickTarget(e) {
  // 攻击范围内的目标：玩家 > 友军 > 近处建筑 > 核心
  let best = null, bd = 1e9;
  if (player.dead <= 0) { const d = Math.hypot(player.x - e.x, player.y - e.y); if (d < 620) { best = { x: player.x, y: player.y, kind: 'unit' }; bd = d; } }
  for (const a of G.allies) {
    if (a.dead) continue;
    const d = Math.hypot(a.x - e.x, a.y - e.y);
    if (d < bd * 0.85) { best = { x: a.x, y: a.y, kind: 'unit' }; bd = d; }
  }
  for (const b of G.buildings) {
    if (!b.alive || b.type === 'trench') continue;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const d = Math.hypot(cx - e.x, cy - e.y);
    const blocking = blocked(e.x, e.y, e.r, null) === b;
    if (blocking && d < 90) return { x: cx, y: cy, kind: 'building', b };
    if (b.type === 'turret' && d < 300 && d < bd * 1.15) { best = { x: cx, y: cy, kind: 'unit' }; bd = d; }
  }
  if (!best) {
    const d = Math.hypot(G.core.x - e.x, G.core.y - e.y);
    best = { x: G.core.x, y: G.core.y, kind: 'core' };
  }
  return best;
}

function nearestEnemy(from, range) {
  let best = null, bd = range;
  for (const e of G.enemies) {
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - from.x, e.y - from.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function shoot(unit, e) {
  const ang = Math.atan2(e.y - unit.y, e.x - unit.x);
  shootAt(unit, ang, 13, false);
}

function shootAt(unit, ang, dmg, enemy) {
  unit.fireCd = 0.15;
  G.bullets.push({
    x: unit.x + Math.cos(ang) * 12, y: unit.y + Math.sin(ang) * 12,
    vx: Math.cos(ang) * 900, vy: Math.sin(ang) * 900,
    dmg, team: enemy ? 'enemy' : 'player', life: 0.62,
  });
  beep(enemy ? 180 : 620, 0.03, 0.02);
}

function hurtPlayer(d) {
  const inTrench = G.buildings.some((b) => b.alive && b.type === 'trench' &&
    player.x > b.x && player.x < b.x + b.w && player.y > b.y && player.y < b.y + b.h);
  player.hp -= d * (inTrench ? 0.65 : 1);
  G.shake = Math.max(G.shake, 2.2);
  if (player.hp <= 0 && player.dead <= 0) {
    player.dead = respawnTime();
    player.hp = 0;
    puff(player.x, player.y, '#7fe0a0', 14);
    G.floats.push({ x: player.x, y: player.y, text: '倒下 · ' + Math.ceil(player.dead) + 's', life: 1.6, col: '#ff6b5e' });
  }
}

function hurtAlly(a, d) {
  a.hp -= d;
  if (a.hp <= 0 && !a.dead) {
    a.dead = true; a.respawn = respawnTime();
    puff(a.x, a.y, '#7fd6e8', 10);
  }
}

function respawnTime() {
  const s = G.supStat;
  const base = 6;
  return base + (s && s.g === 0 ? 6 : 0);
}

function respawn(p) {
  const post = G.buildings.find((b) => b.alive && b.type === 'post' && b.sup !== 'red');
  const x = post ? post.x + post.w / 2 : G.core.x + 50;
  const y = post ? post.y + post.h / 2 + 20 : G.core.y + 60;
  p.x = x; p.y = y; p.hp = p.max; p.dead = 0;
  puff(x, y, '#7fe0a0', 12);
}

function reviveAlly(a) {
  const post = G.buildings.find((b) => b.alive && b.type === 'post' && b.sup !== 'red');
  a.x = post ? post.x + post.w / 2 + rnd(-14, 14) : G.core.x + rnd(-30, 30);
  a.y = post ? post.y + post.h / 2 + rnd(-14, 14) : G.core.y + 50;
  a.hp = a.max; a.dead = false;
  puff(a.x, a.y, '#7fd6e8', 8);
}

function onKill(e) {
  G.kills++; G.killsThisWave++;
  const t = ENEMY_T[e.type];
  G.mats += t.reward;
  puff(e.x, e.y, t.col, 8);
  G.floats.push({ x: e.x, y: e.y, text: '+' + t.reward, life: 0.9, col: '#ffcf70' });
}

function puff(x, y, col, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = rnd(30, 170);
    G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.25, 0.7), col, r: rnd(1.5, 3.5) });
  }
}

// ---------------- 音效 ----------------
let actx = null;
function beep(freq, dur, vol) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.value = vol;
    o.connect(g); g.connect(actx.destination);
    o.start(); 
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.stop(actx.currentTime + dur + 0.01);
  } catch (e) {}
}

// ---------------- 渲染 ----------------
function render(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#101417';
  ctx.fillRect(0, 0, W, H);

  const sh = G.shake;
  const ox = sh ? rnd(-sh, sh) : 0, oy = sh ? rnd(-sh, sh) : 0;
  ctx.setTransform(DPR * zoom, 0, 0, DPR * zoom, (-cam.x + ox) * DPR * zoom, (-cam.y + oy) * DPR * zoom);

  drawGround();
  drawBuildings();
  drawPickups();
  drawUnits();
  drawBullets();
  drawParticles();

  // HUD 世界层（补给线）
  drawSupplyLines();

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBuildPreview();
}

function drawGround() {
  // 世界底
  ctx.fillStyle = '#1b2226';
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);

  // 草地斑块
  for (let i = 0; i < 90; i++) {
    const x = (i * 137.5) % WORLD.w, y = (i * 91.7) % WORLD.h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(48,66,52,.32)' : 'rgba(36,46,42,.34)';
    ctx.beginPath(); ctx.ellipse(x, y, 60 + (i % 5) * 14, 34 + (i % 4) * 12, i, 0, TAU); ctx.fill();
  }

  // 河道
  ctx.fillStyle = '#12303a';
  ctx.fillRect(RIVER.x0, 0, RIVER.x1 - RIVER.x0, WORLD.h);
  // 水纹
  ctx.strokeStyle = 'rgba(120,190,210,.10)';
  ctx.lineWidth = 2;
  for (let y = 0; y < WORLD.h; y += 26) {
    ctx.beginPath();
    for (let x = RIVER.x0; x <= RIVER.x1; x += 20) {
      ctx.lineTo(x, y + Math.sin((x + G.t * 30) * 0.02) * 4);
    }
    ctx.stroke();
  }
  // 岸
  ctx.fillStyle = 'rgba(120,110,80,.35)';
  ctx.fillRect(RIVER.x0 - 8, 0, 10, WORLD.h);
  ctx.fillRect(RIVER.x1 - 2, 0, 10, WORLD.h);

  // 桥
  ctx.fillStyle = '#4a3e30';
  ctx.fillRect(BRIDGE.x0, BRIDGE.y0, BRIDGE.x1 - BRIDGE.x0, BRIDGE.y1 - BRIDGE.y0);
  ctx.strokeStyle = '#332a20'; ctx.lineWidth = 3;
  for (let x = BRIDGE.x0; x < BRIDGE.x1; x += 22) {
    ctx.beginPath(); ctx.moveTo(x, BRIDGE.y0); ctx.lineTo(x, BRIDGE.y1); ctx.stroke();
  }
  ctx.strokeStyle = '#6b5a44'; ctx.lineWidth = 5;
  ctx.strokeRect(BRIDGE.x0, BRIDGE.y0, BRIDGE.x1 - BRIDGE.x0, BRIDGE.y1 - BRIDGE.y0);

  // 浅滩
  ctx.fillStyle = 'rgba(150,190,200,.16)';
  ctx.fillRect(RIVER.x0, FORD.y0, RIVER.x1 - RIVER.x0, FORD.y1 - FORD.y0);
  ctx.strokeStyle = 'rgba(180,220,230,.22)'; ctx.lineWidth = 2;
  for (let y = FORD.y0; y < FORD.y1; y += 18) {
    ctx.beginPath(); ctx.moveTo(RIVER.x0, y); ctx.lineTo(RIVER.x1, y + 6); ctx.stroke();
  }

  // 敌人出生区
  ctx.fillStyle = 'rgba(160,50,40,.10)';
  ctx.fillRect(1800, 0, WORLD.w - 1800, WORLD.h);

  // 核心底座
  ctx.fillStyle = '#232b30';
  ctx.beginPath(); ctx.arc(G.core.x, G.core.y, 58, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3a4a52'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(G.core.x, G.core.y, 58, 0, TAU); ctx.stroke();
}

function drawSupplyLines() {
  const nodes = supplyNodes();
  if (!nodes) return;
  ctx.save();
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 8]);
  ctx.lineDashOffset = -G.t * 30;
  for (const b of G.buildings) {
    if (!b.alive || b.type === 'trench') continue;
    if (!b.sup) continue;
    const col = b.sup === 'green' ? 'rgba(93,220,138,.5)' : b.sup === 'yellow' ? 'rgba(242,193,78,.5)' : 'rgba(255,90,77,.42)';
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    let best = nodes[0], bd = 1e9;
    for (const n of nodes) {
      const d = Math.hypot(cx - n.x, cy - n.y);
      if (d < bd) { bd = d; best = n; }
    }
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.moveTo(best.x, best.y); ctx.lineTo(cx, cy); ctx.stroke();
  }
  ctx.restore();
}

function drawBuildings() {
  for (const b of G.buildings) {
    if (!b.alive) {
      // 废墟
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#2a2620';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(90,80,64,.4)'; ctx.lineWidth = 1;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      continue;
    }
    const d = BT[b.type];
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const building = b.buildT > 0;
    ctx.globalAlpha = building ? 0.75 : 1;

    if (b.type === 'trench') {
      ctx.fillStyle = d.col;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
      ctx.setLineDash([]);
    } else if (b.type === 'turret') {
      ctx.fillStyle = d.col;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      // 炮塔头
      ctx.fillStyle = b.sup === 'red' ? '#6d5a5a' : '#9fb3c0';
      ctx.beginPath(); ctx.arc(cx, cy, 9, 0, TAU); ctx.fill();
      const e = nearestEnemy({ x: cx, y: cy }, 400);
      const ang = e ? Math.atan2(e.y - cy, e.x - cx) : 0;
      ctx.strokeStyle = b.sup === 'red' ? '#8a6a6a' : '#c9d6df';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * 16, cy + Math.sin(ang) * 16); ctx.stroke();
      // 补给状态点
      dot(cx, b.y - 7, b.sup);
    } else if (b.type === 'post') {
      ctx.fillStyle = d.col;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#e8f5ee';
      ctx.font = 'bold 16px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('+', cx, cy);
      dot(cx, b.y - 7, b.sup);
    } else if (b.type === 'supply') {
      ctx.fillStyle = d.col;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = '#f0c88a'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x + 8, cy); ctx.lineTo(b.x + b.w - 8, cy);
      ctx.moveTo(cx, b.y + 8); ctx.lineTo(cx, b.y + b.h - 8);
      ctx.stroke();
      dot(cx, b.y - 7, b.sup);
      // 补给半径
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = '#f2a33c';
      ctx.beginPath(); ctx.arc(cx, cy, 340, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = d.col;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
      for (let x = b.x + 6; x < b.x + b.w; x += 8) {
        ctx.beginPath(); ctx.moveTo(x, b.y + 3); ctx.lineTo(x, b.y + b.h - 3); ctx.stroke();
      }
    }
    // 血条
    if (b.hp < b.max && b.type !== 'trench') {
      const p = b.hp / b.max;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(b.x, b.y - 4, b.w, 3);
      ctx.fillStyle = p > 0.5 ? '#5ddc8a' : p > 0.25 ? '#f2c14e' : '#ff5a4d';
      ctx.fillRect(b.x, b.y - 4, b.w * p, 3);
    }
    ctx.globalAlpha = 1;
  }
}

function dot(x, y, sup) {
  ctx.fillStyle = sup === 'green' ? '#5ddc8a' : sup === 'yellow' ? '#f2c14e' : '#ff5a4d';
  ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fill();
}

function drawPickups() {
  for (const p of G.pickups) {
    const a = p.ready ? 1 : 0.3;
    ctx.globalAlpha = a;
    ctx.fillStyle = p.ready ? '#c8963c' : '#5a4a30';
    ctx.fillRect(p.x - 11, p.y - 9, 22, 18);
    ctx.strokeStyle = '#e8c078'; ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x - 11, p.y - 9, 22, 18);
    ctx.fillStyle = '#2a2118';
    ctx.fillRect(p.x - 7, p.y - 2, 14, 3);
    ctx.globalAlpha = 1;
  }
}

function drawUnits() {
  // 友军
  for (const a of G.allies) {
    if (a.dead) continue;
    unit(a.x, a.y, a.r, '#4fa8c4', '#8fe0f5');
    bar(a.x, a.y - a.r - 8, a.hp / a.max, '#4fa8c4');
  }
  // 玩家
  if (player.dead <= 0) {
    const inT = G.buildings.some((b) => b.alive && b.type === 'trench' &&
      player.x > b.x && player.x < b.x + b.w && player.y > b.y && player.y < b.y + b.h);
    if (inT) { ctx.strokeStyle = 'rgba(93,220,138,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(player.x, player.y, 18, 0, TAU); ctx.stroke(); }
    ctx.save();
    ctx.translate(player.x, player.y); ctx.rotate(player.ang);
    ctx.fillStyle = '#7fe0a0';
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-9, 8); ctx.lineTo(-5, 0); ctx.lineTo(-9, -8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d6ffe6'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
    bar(player.x, player.y - 20, player.hp / player.max, '#7fe0a0');
  } else {
    ctx.fillStyle = 'rgba(127,224,160,.35)';
    ctx.beginPath(); ctx.arc(player.x, player.y, 9, 0, TAU); ctx.fill();
  }
  // 核心
  const cp = G.core.hp / G.core.max;
  ctx.save();
  ctx.translate(G.core.x, G.core.y);
  ctx.fillStyle = '#2c3a40';
  ctx.beginPath(); ctx.arc(0, 0, G.core.r, 0, TAU); ctx.fill();
  ctx.strokeStyle = cp > 0.5 ? '#5ddc8a' : cp > 0.25 ? '#f2c14e' : '#ff5a4d';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, G.core.r, 0, TAU); ctx.stroke();
  ctx.rotate(G.t * 0.5);
  ctx.fillStyle = cp > 0.5 ? '#7fe0a0' : cp > 0.25 ? '#f2c14e' : '#ff5a4d';
  for (let i = 0; i < 3; i++) {
    ctx.rotate(TAU / 3);
    ctx.fillRect(-3, -8, 6, 16);
  }
  ctx.restore();

  // 敌人
  for (const e of G.enemies) {
    const t = ENEMY_T[e.type];
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = e.hitT > 0 ? '#fff' : t.col;
    ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
    bar(e.x, e.y - e.r - 7, e.hp / e.max, t.col, true);
  }
}

function unit(x, y, r, col, edge) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.stroke();
}

function bar(x, y, p, col, narrow) {
  const w = narrow ? 16 : 22;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(x - w / 2, y, w, 3);
  ctx.fillStyle = col;
  ctx.fillRect(x - w / 2, y, w * clamp(p, 0, 1), 3);
}

function drawBullets() {
  for (const b of G.bullets) {
    ctx.strokeStyle = b.team === 'player' ? '#ffe9a8' : '#ff8a70';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.vx * 0.012, b.y - b.vy * 0.012);
    ctx.stroke();
  }
}

function drawParticles() {
  for (const p of G.parts) {
    ctx.globalAlpha = clamp(p.life * 1.6, 0, 1);
    ctx.fillStyle = p.col;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of G.floats) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillStyle = f.col;
    ctx.font = 'bold 13px system-ui';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function drawBuildPreview() {
  if (!G.buildKey) return;
  const d = BT[G.buildKey];
  const p = mouse.active ? mouse : { x: player.x, y: player.y };
  const w = G.rot ? d.h : d.w, h = G.rot ? d.w : d.h;
  const x = (p.x - w / 2 - cam.x) * zoom, y = (p.y - h / 2 - cam.y) * zoom;
  const ok = canPlace(G.buildKey, p.x, p.y) && G.mats >= d.cost;
  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = ok ? 'rgba(111,211,232,.22)' : 'rgba(255,90,77,.22)';
  ctx.fillRect(x, y, w * zoom, h * zoom);
  ctx.strokeStyle = ok ? '#6fd3e8' : '#ff5a4d';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w * zoom, h * zoom);
  ctx.restore();
}

// ---------------- HUD ----------------
let uiT = 0;
function updateHUD(dt) {
  uiT -= dt;
  if (uiT > 0) return;
  uiT = 0.1;
  $('mat').textContent = Math.floor(G.mats);
  $('fuel').textContent = Math.floor(G.fuel);
  $('wv').textContent = G.wave;
  $('wbar').style.width = (G.phase === 'prep' ? (1 - G.prepT / 22) : 1) * 100 + '%';
  $('wtip').textContent = G.phase === 'prep'
    ? (G.wave ? '休整 · ' + Math.ceil(G.prepT) + 's 后下一波' : '准备 · ' + Math.ceil(G.prepT) + 's')
    : '交战中 · 剩 ' + (G.enemies.length + G.spawnQueue.length) + ' 个';
  const cp = clamp(G.core.hp / G.core.max, 0, 1);
  $('cbar').style.width = cp * 100 + '%';
  $('cbar').style.background = cp > 0.5 ? 'var(--green)' : cp > 0.25 ? 'var(--yellow)' : 'var(--red)';
  $('cnum').textContent = Math.ceil(G.core.hp);
  const s = G.supStat || { g: 0, y: 0, r: 0 };
  $('s-gn').textContent = s.g; $('s-yn').textContent = s.y; $('s-rn').textContent = s.r;
}

const mobileHint = 'ontouchstart' in window;

function toast(msg) {
  const box = $('tips');
  const d = document.createElement('div');
  d.textContent = msg;
  box.appendChild(d);
  setTimeout(() => { d.style.opacity = '0'; d.style.transition = 'opacity .3s'; }, 2200);
  setTimeout(() => d.remove(), 2600);
}

// ---------------- 流程 ----------------
function newGame() {
  G.running = true; G.over = false; G.win = false; G.t = 0;
  G.mats = 45; G.fuel = 12; G.wave = 0; G.phase = 'prep'; G.prepT = 25;
  G.buildings = []; G.bullets = []; G.parts = []; G.floats = [];
  G.enemies = []; G.allies = []; G.spawnQueue = [];
  G.kills = 0; G.built = 0; G.shake = 0; G.buildKey = null; G.rot = 0;
  G.core.hp = G.core.max;
  player.x = 430; player.y = 575; player.hp = player.max; player.dead = 0; player.ang = 0;

  // 初始友军
  for (let i = 0; i < 2; i++) {
    G.allies.push({ x: 380 + i * 40, y: 640 + i * 30, r: 9, hp: 90, max: 90, sp: 110, cd: 0, dead: false, respawn: 0 });
  }
  // 资源点
  G.pickups = [
    { x: 200, y: 260, t: 0, ready: true },
    { x: 190, y: 900, t: 0, ready: true },
    { x: 620, y: 175, t: 0, ready: true },
    { x: 640, y: 1010, t: 0, ready: true },
  ];
  updateSupply();
  buildUI();
  $('overlay').classList.add('hidden');
}

function gameOver(win) {
  if (G.over) return;
  G.over = true; G.win = win; G.running = false;
  const ov = $('overlay');
  $('ov-t').textContent = win ? '守住了' : '核心被摧毁';
  $('ov-p').textContent = win
    ? '十二波全部打退。补给线没断，工事就是这一仗里最值钱的东西。'
    : '核心没撑住。下一次先把补给站护住，再考虑炮塔。';
  $('ov-stats').innerHTML =
    '<div><b>' + G.kills + '</b><span>击杀</span></div>' +
    '<div><b>' + G.built + '</b><span>建造</span></div>' +
    '<div><b>' + G.wave + '</b><span>波次</span></div>' +
    '<div><b>' + Math.floor(G.core.hp) + '</b><span>核心剩血</span></div>';
  $('ov-btn').textContent = win ? '再守一次' : '重来';
  ov.classList.remove('hidden');
  beep(win ? 880 : 110, 0.4, 0.06);
}

function buildUI() {
  const box = $('build');
  box.innerHTML = '';
  for (const id of BT_ORDER) {
    const d = BT[id];
    const el = document.createElement('div');
    el.className = 'bcard';
    el.dataset.id = id;
    el.innerHTML = '<b>' + d.key + ' · ' + d.name + '</b><i>' + d.cost + ' 物资 · ' + d.desc + '</i>';
    el.addEventListener('click', () => {
      if (!G.running || G.over) return;
      G.buildKey = G.buildKey === id ? null : id;
      syncBuildUI();
    });
    box.appendChild(el);
  }
  syncBuildUI();
}

function syncBuildUI() {
  document.querySelectorAll('.bcard').forEach((el) => {
    el.classList.toggle('on', el.dataset.id === G.buildKey);
    el.classList.toggle('no', G.mats < BT[el.dataset.id].cost);
  });
}

// 建造栏资源不足时刷新
setInterval(() => { if (G.running) syncBuildUI(); }, 400);

$('ov-btn').addEventListener('click', () => { newGame(); });

// ---------------- 主循环 ----------------
let _syncT = 0;
function syncBuildUIThrottle(dt) {
  _syncT -= dt;
  if (_syncT <= 0) { _syncT = 0.35; syncBuildUI(); }
}

requestAnimationFrame(frame);
cam.x = clamp(player.x - W / (2 * zoom), 0, Math.max(0, WORLD.w - W / zoom));
cam.y = clamp(player.y - H / (2 * zoom), 0, Math.max(0, WORLD.h - H / zoom));
})();
