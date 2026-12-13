/* 战境沙盒 · 河谷桥梁 —— 单机完整原型
   建造 / 破坏 / 补给线 / 载具 / 改装 / 科技升级 / 指挥技能 / 动态事件 / 指挥模式 / 沙盒 */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------------- 画面 ----------------
let W = 0, H = 0, DPR = 1, zoom = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.floor(W * DPR); cv.height = Math.floor(H * DPR);
  zoom = clamp(Math.min(W / 1150, H / 720), 0.55, 1.1);
}
addEventListener('resize', resize);
resize();
const cam = { x: 0, y: 0 };
const WORLD = { w: 2100, h: 1150 };
const RIVER = { x0: 900, x1: 1120 };
const BRIDGE = { x0: 900, x1: 1120, y0: 520, y1: 660 };
const FORD = { x0: 900, x1: 1120, y0: 120, y1: 250 };

// ---------------- 建筑 ----------------
const BT = {
  sandbag: { key: '1', name: '沙袋', cost: 10, hp: 220, w: 56, h: 20, col: '#8c7a55', edge: '#a89264', desc: '挡路 + 掩体' },
  trench:  { key: '2', name: '战壕', cost: 8,  hp: 9999, w: 68, h: 36, col: '#3d3527', edge: '#5a4f3a', desc: '减伤 + 回血' },
  post:    { key: '3', name: '兵站', cost: 30, hp: 320, w: 42, h: 42, col: '#2f6b4d', edge: '#4d9a70', desc: '重生 + 改装' },
  turret:  { key: '4', name: '炮塔', cost: 40, hp: 280, w: 34, h: 34, col: '#46525d', edge: '#7791a3', desc: '自动射击，吃补给' },
  supply:  { key: '5', name: '补给站', cost: 25, hp: 240, w: 40, h: 40, col: '#8a5f2c', edge: '#d0954a', desc: '延伸补给覆盖' },
  repair:  { key: '6', name: '维修站', cost: 35, hp: 260, w: 44, h: 36, col: '#3f5666', edge: '#6fa0bd', desc: '修车修建筑', locked: 'upgrade_repair', key: '·' },
  medic:   { key: '7', name: '医疗帐篷', cost: 30, hp: 240, w: 46, h: 38, col: '#5a4a56', edge: '#b98aa8', desc: '范围回血', locked: 'upgrade_medic', key: '·' },
  wire:    { key: '8', name: '铁丝网', cost: 12, hp: 160, w: 50, h: 16, col: '#6b6b6b', edge: '#9a9a9a', desc: '减速敌人', locked: 'upgrade_wire', key: '·' },
};
const BT_ORDER = ['sandbag', 'trench', 'post', 'turret', 'supply', 'repair', 'medic', 'wire'];

// ---------------- 敌人 ----------------
const ENEMY_T = {
  grunt:  { hp: 60,  sp: 62,  dmg: 7,  rate: 0.9,  range: 230, col: '#c94b3f', r: 9,  reward: 2 },
  runner: { hp: 40,  sp: 108, dmg: 5,  rate: 0.55, range: 150, col: '#e0703a', r: 8,  reward: 2 },
  heavy:  { hp: 150, sp: 42,  dmg: 12, rate: 1.3,  range: 250, col: '#8e2f3a', r: 12, reward: 4 },
  marks:  { hp: 70,  sp: 52,  dmg: 16, rate: 2.1,  range: 460, col: '#a4404c', r: 9,  reward: 3 },
};

// ---------------- 改装 ----------------
const MODS = {
  barrel: { label: '枪管', opts: [
    { id: 'std', name: '标准', desc: '无修正', m: {} },
    { id: 'long', name: '长枪管', desc: '射程 +25% · 射速 -12%', m: { range: 1.25, rate: 1.12 } },
    { id: 'short', name: '短枪管', desc: '射速 +20% · 射程 -18%', m: { rate: 0.83, range: 0.82 } },
  ] },
  mag: { label: '弹匣', opts: [
    { id: 'std', name: '标准', desc: '无修正', m: {} },
    { id: 'ap', name: '穿甲', desc: '伤害 +30% · 射速 -15%', m: { dmg: 1.3, rate: 1.15 } },
    { id: 'fast', name: '快弹匣', desc: '射速 +25% · 伤害 -12%', m: { rate: 0.8, dmg: 0.88 } },
  ] },
  sight: { label: '瞄具', opts: [
    { id: 'irons', name: '机瞄', desc: '无修正', m: {} },
    { id: 'dot', name: '红点', desc: '伤害 +12%', m: { dmg: 1.12 } },
    { id: 'scope', name: '倍镜', desc: '射程 +35% · 移速 -8%', m: { range: 1.35, sp: 0.92 } },
  ] },
  under: { label: '下挂', opts: [
    { id: 'none', name: '无', desc: '—', m: {} },
    { id: 'gl', name: '榴弹', desc: '手雷伤害 +60%', m: { grenade: 1.6 } },
    { id: 'med', name: '医疗发射器', desc: '医疗包回复 +60%', m: { medkit: 1.6 } },
  ] },
};

// ---------------- 升级池 ----------------
const UPGRADES = [
  { id: 'upgrade_sandbag', tag: '工事', name: '加固沙袋', desc: '沙袋血量 +80%' },
  { id: 'upgrade_trench', tag: '工事', name: '深挖战壕', desc: '战壕减伤从 35% 提到 55%' },
  { id: 'upgrade_cheap', tag: '工事', name: '快速建造', desc: '所有工事造价 -20%' },
  { id: 'upgrade_wire', tag: '工事', name: '铁丝网', desc: '解锁铁丝网：减速敌人 60%' },
  { id: 'upgrade_turret', tag: '火力', name: '自动炮塔', desc: '炮塔射速 +35%' },
  { id: 'upgrade_ap', tag: '火力', name: '穿甲弹', desc: '步枪伤害 +25%' },
  { id: 'upgrade_long', tag: '火力', name: '长枪管', desc: '步枪射程 +20%' },
  { id: 'upgrade_car', tag: '机动', name: '越野车蓝图', desc: '解锁建造越野车' },
  { id: 'upgrade_hmg', tag: '机动', name: '车载重机枪', desc: '车载机枪伤害 +50%' },
  { id: 'upgrade_repair', tag: '后勤', name: '维修站', desc: '解锁维修站：修车、修工事' },
  { id: 'upgrade_medic', tag: '后勤', name: '医疗帐篷', desc: '解锁医疗帐篷：范围回血' },
  { id: 'upgrade_airdrop', tag: '后勤', name: '空投配额', desc: '每波开始送 20 物资' },
];

// ---------------- 技能 ----------------
const SKILLS = [
  { id: 'nade',   key: '6', name: '手雷',   cp: 2, cd: 3,  desc: '向鼠标位置投掷', noTarget: true },
  { id: 'strike', key: '7', name: '炮击',   cp: 6, cd: 14, desc: '标记区域，3 秒后覆盖' },
  { id: 'smoke',  key: '8', name: '烟幕',   cp: 4, cd: 12, desc: '12 秒遮蔽视线' },
  { id: 'drop',   key: '9', name: '空投',   cp: 5, cd: 16, desc: '空投 40 物资' },
  { id: 'scan',   key: '0', name: '侦察',   cp: 3, cd: 10, desc: '15 秒显示全部敌情' },
];

// ---------------- 状态 ----------------
const G = {
  mode: 'menu', running: false, paused: false, over: false, win: false, t: 0,
  mats: 45, fuel: 12, cp: 0,
  wave: 0, MAXWAVE: 12, phase: 'prep', prepT: 22, spawnQueue: [],
  core: { x: 300, y: 575, hp: 1200, max: 1200, r: 34 },
  buildings: [], bullets: [], parts: [], floats: [], pickups: [], enemies: [], allies: [],
  craters: [], smokes: [], strikes: [], drops: [],
  shake: 0, buildKey: null, rot: 0,
  kills: 0, built: 0, upgrades: new Set(),
  mods: { barrel: 'std', mag: 'std', sight: 'std', under: 'none' },
  scanT: 0, suppress: 0,
  car: null, inCar: false,
  event: null, eventT: 0,
  cmdSel: new Set(), cmdDrag: null,
  bridgeHp: 600, bridgeMax: 600,
  upgradesPending: 0,
  medCd: 0,
};

const player = { x: 420, y: 575, r: 11, hp: 120, max: 120, sp: 190, ang: 0, fireCd: 0, dead: 0 };

// ---------------- 输入 ----------------
const keys = Object.create(null);
const mouse = { x: 0, y: 0, sx: 0, sy: 0, down: false, active: false };

function toWorld(sx, sy, out) { out.x = sx / zoom + cam.x; out.y = sy / zoom + cam.y; return out; }

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (G.mode === 'menu') return;
  if (k === 'r') G.rot = (G.rot + 1) % 2;
  if (k >= '1' && k <= '5') { const id = BT_ORDER[+k - 1]; G.buildKey = G.buildKey === id ? null : id; G.buildCarMode = false; }
  if (k === '6' || k === '7' || k === '8' || k === '9' || k === '0') {
    const sk = SKILLS.find((s) => s.key === k);
    if (sk) useSkill(sk);
  }
  if (k === 'e') interact();
  if (k === 'h') medkit();
  if (k === 'tab') { e.preventDefault(); G.cmdMode = !G.cmdMode; toast(G.cmdMode ? '指挥视角：框选后右键下令' : '回到直接操控'); }
  if (k === 'escape') { G.buildKey = null; G.targeting = null; }
  if (k === 'p') G.paused = !G.paused;
});

addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

cv.addEventListener('mousemove', (e) => {
  mouse.sx = e.clientX; mouse.sy = e.clientY; mouse.active = true;
  toWorld(e.clientX, e.clientY, mouse);
  if (G.cmdDrag) G.cmdDrag.x1 = e.clientX, G.cmdDrag.y1 = e.clientY;
});

cv.addEventListener('mousedown', (e) => {
  if (!G.running || G.over || G.paused) return;
  if (e.button === 0) {
    if (G.buildCarMode) { buildCar(toWorld(e.clientX, e.clientY, {})); G.buildCarMode = false; return; }
    if (G.targeting) { castAt(toWorld(e.clientX, e.clientY, {})); return; }
    if (G.buildKey) { tryBuild(toWorld(e.clientX, e.clientY, {})); return; }
    if (G.cmdMode) { G.cmdDrag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY }; return; }
    mouse.down = true;
  } else if (e.button === 2) {
    if (G.cmdMode) { orderAt(toWorld(e.clientX, e.clientY, {})); return; }
    G.buildKey = null; G.targeting = null;
  }
});

addEventListener('mouseup', (e) => {
  mouse.down = false;
  if (G.cmdDrag) {
    const a = toWorld(G.cmdDrag.x0, G.cmdDrag.y0, {}), b = toWorld(G.cmdDrag.x1, G.cmdDrag.y1, {});
    selectUnits(a, b);
    G.cmdDrag = null;
  }
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());

let touchMove = null;
const stick = { active: false, id: null, x0: 0, y0: 0, dx: 0, dy: 0 };

cv.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (!G.running || G.over || G.paused) return;
  const t = e.changedTouches[0];
  const p = toWorld(t.clientX, t.clientY, {});
  // 左下角是摇杆
  if (t.clientX < W * 0.46 && t.clientY > H * 0.52) {
    stick.active = true; stick.id = t.identifier;
    stick.x0 = t.clientX; stick.y0 = t.clientY; stick.dx = 0; stick.dy = 0;
    return;
  }
  if (G.buildCarMode) { buildCar(p); G.buildCarMode = false; return; }
  if (G.targeting) { castAt(p); return; }
  if (G.buildKey) { tryBuild(p); return; }
  if (G.cmdMode) { if (G.cmdSel.size) orderAt(p); else selectAt(p); return; }
  touchMove = p;
}, { passive: false });

cv.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (stick.active) {
    for (const t of e.changedTouches) {
      if (t.identifier !== stick.id) continue;
      const dx = t.clientX - stick.x0, dy = t.clientY - stick.y0;
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 46);
      stick.dx = dx / d * k; stick.dy = dy / d * k;
    }
  }
}, { passive: false });

cv.addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) if (t.identifier === stick.id) { stick.active = false; stick.dx = stick.dy = 0; }
}, { passive: false });
cv.addEventListener('touchcancel', () => { stick.active = false; stick.dx = stick.dy = 0; });

document.addEventListener('DOMContentLoaded', () => {});
if ('ontouchstart' in window) document.body.classList.add('touch');
$('btn-e').addEventListener('click', () => interact());

// ---------------- 数值 ----------------
function modMul() {
  const m = { dmg: 1, rate: 1, range: 1, sp: 1, grenade: 1, medkit: 1 };
  for (const slot in MODS) {
    const o = MODS[slot].opts.find((x) => x.id === G.mods[slot]);
    if (!o) continue;
    for (const k in o.m) m[k] *= o.m[k];
  }
  if (G.upgrades.has('upgrade_ap')) m.dmg *= 1.25;
  if (G.upgrades.has('upgrade_long')) m.range *= 1.2;
  return m;
}
function costOf(id) {
  let c = BT[id].cost;
  if (G.upgrades.has('upgrade_cheap')) c = Math.round(c * 0.8);
  return c;
}
function unlocked(id) {
  const b = BT[id];
  return !b.locked || G.upgrades.has(b.locked) || G.mode === 'sandbox';
}

// ---------------- 建造 ----------------
function canPlace(type, x, y) {
  const d = BT[type];
  const w = G.rot ? d.h : d.w, h = G.rot ? d.w : d.h;
  const rect = { x: x - w / 2, y: y - h / 2, w, h };
  if (rect.x < 40 || rect.y < 40 || rect.x + w > WORLD.w - 40 || rect.y + h > WORLD.h - 40) return false;
  const cx = rect.x + w / 2, cy = rect.y + h / 2;
  const onBridge = cy > BRIDGE.y0 && cy < BRIDGE.y1 && cx > RIVER.x0 && cx < RIVER.x1;
  if (cx > RIVER.x0 && cx < RIVER.x1 && !onBridge) return false;
  if (Math.hypot(cx - G.core.x, cy - G.core.y) < 70) return false;
  if (cx > 1750) return false;
  for (const b of G.buildings) {
    if (!b.alive) continue;
    if (rect.x < b.x + b.w && rect.x + w > b.x && rect.y < b.y + b.h && rect.y + h > b.y) return false;
  }
  if (G.car && G.car.alive) {
    if (Math.hypot(cx - G.car.x, cy - G.car.y) < 40) return false;
  }
  return true;
}

function tryBuild(p) {
  const type = G.buildKey; if (!type) return;
  if (!unlocked(type)) { toast('还没解锁，打完这一波选升级'); return; }
  const d = BT[type];
  const cost = G.mode === 'sandbox' ? 0 : costOf(type);
  if (G.mats < cost) { toast('物资不够（需要 ' + cost + '）'); return; }
  if (!canPlace(type, p.x, p.y)) { toast('这里不能建：太挤或在河里'); return; }
  const w = G.rot ? d.h : d.w, h = G.rot ? d.w : d.h;
  const b = {
    type, x: p.x - w / 2, y: p.y - h / 2, w, h, hp: d.hp, max: d.hp,
    alive: true, cd: 0, sup: 'red', buildT: 0.35, aliveT: 0,
  };
  if (type === 'sandbag' && G.upgrades.has('upgrade_sandbag')) { b.max = b.hp = Math.round(d.hp * 1.8); }
  G.buildings.push(b);
  G.mats -= cost;
  G.built++;
  puff(p.x, p.y, d.col, 10);
  beep(300, 0.05, 0.04);
}

// 造车
function buildCar(p) {
  if (G.car && G.car.alive) { toast('已经有车了'); return; }
  const costM = G.mode === 'sandbox' ? 0 : 60, costF = G.mode === 'sandbox' ? 0 : 15;
  if (G.mats < costM || G.fuel < costF) { toast('造车要 60 物资 + 15 燃料'); return; }
  if (!canPlace('sandbag', p.x, p.y)) { toast('这里放不下车'); return; }
  G.car = { x: p.x, y: p.y, ang: 0, hp: 420, max: 420, alive: true, fireCd: 0 };
  G.mats -= costM; G.fuel -= costF;
  puff(p.x, p.y, '#7f9db0', 14);
  toast('越野车就绪 · 靠近按 E 上车');
}

// ---------------- 补给 ----------------
function supplyNodes() {
  const out = [{ x: G.core.x, y: G.core.y, r: 460, ok: true }];
  for (const b of G.buildings) {
    if (!b.alive || b.type !== 'supply') continue;
    out.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, r: 340, ok: false });
  }
  return out;
}

function updateSupply() {
  const nodes = supplyNodes();
  const live = [nodes[0]];
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    let ok = false;
    for (const l of live) if (Math.hypot(n.x - l.x, n.y - l.y) < l.r) { ok = true; break; }
    n.ok = ok;
    if (ok) live.push(n);
  }
  let g = 0, y = 0, r = 0;
  for (const b of G.buildings) {
    if (!b.alive) continue;
    if (b.type === 'trench' || b.type === 'wire') { b.sup = 'na'; continue; }
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    let best = 'red';
    for (const n of live) {
      const dd = Math.hypot(cx - n.x, cy - n.y);
      if (dd < n.r) { best = 'green'; break; }
      if (dd < n.r * 1.35) best = 'yellow';
    }
    b.sup = best;
    if (best === 'green') g++; else if (best === 'yellow') y++; else r++;
  }
  return { g, y, r };
}

// ---------------- 实体 ----------------
function spawnEnemy(type, x, y) {
  const t = ENEMY_T[type];
  G.enemies.push({ type, x, y, hp: t.hp, max: t.hp, r: t.r, cd: rnd(0, 0.6), ang: 0, hitT: 0, sup: 0, dead: false });
}

function spawnWave(n) {
  const count = Math.min(4 + n * 2, 30);
  const q = [];
  for (let i = 0; i < count; i++) {
    let type = 'grunt';
    const roll = Math.random();
    if (n >= 2 && roll < 0.26) type = 'runner';
    if (n >= 4 && roll > 0.84) type = 'heavy';
    if (n >= 5 && roll > 0.72 && roll < 0.8) type = 'marks';
    q.push({ type, delay: i * 0.5 + rnd(0, 0.7), side: Math.random() < 0.28 ? 1 : 0 });
  }
  G.spawnQueue = q;
  G.phase = 'fight';
  startEvent(n);
  toast('第 ' + n + ' 波来了');
  beep(220, 0.12, 0.05);
}

function spawnSandboxWave() {
  if (G.mode !== 'sandbox') return;
  for (let i = 0; i < 6; i++) spawnEnemy('grunt', 1900 + rnd(-60, 80), rnd(200, 950));
  toast('刷了一波训练兵');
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
    b.alive = false; b.deadAt = G.t;
    puff(b.x + b.w / 2, b.y + b.h / 2, BT[b.type].col, 16);
    G.shake = Math.max(G.shake, 4);
    beep(120, 0.1, 0.05);
  }
}

// ---------------- 碰撞 / 寻路 ----------------
function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = clamp(cx, rx, rx + rw), ny = clamp(cy, ry, ry + rh);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

function blocked(x, y, r) {
  for (const b of G.buildings) {
    if (!b.alive || b.type === 'trench') continue;
    if (circleRect(x, y, r, b.x, b.y, b.w, b.h)) return b;
  }
  return null;
}

function moveEnt(e, dx, dy) {
  const nx = e.x + dx;
  if (!blocked(nx, e.y, e.r)) e.x = nx;
  const ny = e.y + dy;
  if (!blocked(e.x, ny, e.r)) e.y = ny;
  if (inWater(e.x, e.y)) { e.x -= dx; e.y -= dy; }
  e.x = clamp(e.x, 20, WORLD.w - 20);
  e.y = clamp(e.y, 20, WORLD.h - 20);
}

function inWater(x, y) {
  if (x < RIVER.x0 || x > RIVER.x1) return false;
  if (y > BRIDGE.y0 && y < BRIDGE.y1 && G.bridgeHp > 0) return false;
  if (y > FORD.y0 && y < FORD.y1) return false;
  return true;
}

function navDir(e, tx, ty) {
  const inBand = e.x > RIVER.x0 - 2 && e.x < RIVER.x1 + 2;
  const cross = (e.x < RIVER.x0 && tx > RIVER.x1) || (e.x > RIVER.x1 && tx < RIVER.x0);
  if ((cross || inBand) && Math.abs(tx - e.x) > 26) {
    const by = (BRIDGE.y0 + BRIDGE.y1) / 2, fy = (FORD.y0 + FORD.y1) / 2;
    let laneY = fy;
    if (G.bridgeHp > 0 && Math.abs(e.y - by) <= Math.abs(e.y - fy) * 1.15) laneY = by;
    if (Math.abs(e.y - laneY) > 24) return [0, Math.sign(laneY - e.y)];
    if (e.x < RIVER.x0) return [1, 0];
    if (e.x > RIVER.x1) return [-1, 0];
    return [Math.sign(tx - e.x) || 1, 0];
  }
  const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
  return [dx / d, dy / d];
}

// ---------------- 技能 ----------------
function useSkill(sk) {
  if (!G.running || G.paused) return;
  if (G.cp < sk.cp) { toast('指挥点不够（要 ' + sk.cp + '）'); return; }
  if (sk.id === 'nade') {
    const src = G.inCar && G.car ? G.car : player;
    const p = mouse.active ? mouse : { x: src.x + Math.cos(player.ang) * 120, y: src.y + Math.sin(player.ang) * 120 };
    throwGrenade(p.x, p.y, src);
    return;
  }
  G.targeting = sk;
  toast('点击地图投放：' + sk.name);
}

function castAt(p) {
  const sk = G.targeting;
  if (!sk) return;
  if (G.cp < sk.cp) { G.targeting = null; return; }
  G.cp -= sk.cp;
  if (sk.id === 'strike') {
    G.strikes.push({ x: p.x, y: p.y, t: 3, r: 95 });
    beep(320, 0.15, 0.05);
  } else if (sk.id === 'smoke') {
    G.smokes.push({ x: p.x, y: p.y, r: 115, t: 12 });
    beep(420, 0.12, 0.04);
  } else if (sk.id === 'drop') {
    G.drops.push({ x: p.x, y: p.y, t: 1.4 });
    beep(520, 0.1, 0.04);
  } else if (sk.id === 'scan') {
    G.scanT = 15;
    beep(700, 0.1, 0.04);
  }
  G.targeting = null;
}

function throwGrenade(x, y, src) {
  const m = modMul();
  src = src || player;
  const g = { x: src.x, y: src.y, tx: x, ty: y, t: 0.85, dmg: 70 * m.grenade, r: 78 };
  G.nades = G.nades || [];
  G.nades.push(g);
}

function explode(x, y, r, dmg, friendly) {
  G.shake = Math.max(G.shake, 7);
  puff(x, y, '#ffb056', 26);
  craters(x, y, r * 0.6);
  for (const e of G.enemies) {
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < r) { e.hp -= dmg * (1 - d / r * 0.6); e.hitT = 0.15; if (e.hp <= 0) onKill(e); }
  }
  if (friendly) {
    if (player.dead <= 0 && Math.hypot(player.x - x, player.y - y) < r * 0.7) hurtPlayer(20);
  }
  for (const b of G.buildings) {
    if (!b.alive) continue;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (Math.hypot(cx - x, cy - y) < r) damageBuilding(b, dmg * 0.7);
  }
  if (x > RIVER.x0 && x < RIVER.x1 && Math.hypot(x - 1010, y - 590) < 150) {
    G.bridgeHp = Math.max(0, G.bridgeHp - dmg);
  }
  beep(90, 0.25, 0.07);
}

function craters(x, y, r) {
  G.craters.push({ x, y, r });
  if (G.craters.length > 60) G.craters.shift();
}

// ---------------- 交互 ----------------
function interact() {
  if (!G.running || G.paused) return;
  // 车
  if (G.inCar) { exitCar(); return; }
  if (G.car && G.car.alive && Math.hypot(player.x - G.car.x, player.y - G.car.y) < 46) { enterCar(); return; }
  // 救友军
  for (const a of G.allies) {
    if (a.downed && Math.hypot(player.x - a.x, player.y - a.y) < 40) {
      a.downed = false; a.hp = a.max * 0.6; a.downT = 0;
      G.cp += 2;
      toast('救起一名队友 +2 指挥点');
      return;
    }
  }
  // 改装
  const post = G.buildings.find((b) => b.alive && b.type === 'post' && Math.hypot(player.x - (b.x + b.w / 2), player.y - (b.y + b.h / 2)) < 60);
  if (post) { openMods(); return; }
  toast('附近没有可交互的东西');
}

function enterCar() {
  G.inCar = true;
  toast('已上车 · E 下车');
  beep(300, 0.08, 0.05);
}
function exitCar() {
  G.inCar = false;
  player.x = G.car.x + 34; player.y = G.car.y + 30;
  toast('已下车');
}

function medkit() {
  if (G.paused) return;
  const m = modMul();
  if (G.medCd > 0) { toast('医疗包还在冷却'); return; }
  if (player.hp >= player.max) { toast('血是满的'); return; }
  player.hp = Math.min(player.max, player.hp + 45 * m.medkit);
  G.medCd = 12;
  for (const a of G.allies) {
    if (!a.downed && Math.hypot(player.x - a.x, player.y - a.y) < 90) a.hp = Math.min(a.max, a.hp + 30);
  }
  puff(player.x, player.y, '#7fe0a0', 10);
  toast('医疗包 +' + Math.round(45 * m.medkit));
}

// ---------------- 指挥模式 ----------------
function selectUnits(a, b) {
  const r = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  G.cmdSel.clear();
  for (const g of G.allies) {
    if (g.downed) continue;
    if (g.x > r.x0 && g.x < r.x1 && g.y > r.y0 && g.y < r.y1) G.cmdSel.add(g);
  }
  if (!G.cmdSel.size) toast('框里没有单位');
}

function selectAt(p) {
  G.cmdSel.clear();
  let best = null, bd = 40;
  for (const g of G.allies) {
    const d = Math.hypot(g.x - p.x, g.y - p.y);
    if (d < bd) { bd = d; best = g; }
  }
  if (best) { G.cmdSel.add(best); toast('选中 1 个单位'); }
}

function orderAt(p) {
  if (!G.cmdSel.size) { toast('先框选单位'); return; }
  let target = null, bd = 40;
  for (const e of G.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bd) { bd = d; target = e; }
  }
  for (const g of G.cmdSel) {
    g.order = target ? { type: 'attack', target } : { type: 'move', x: p.x, y: p.y };
  }
  toast(target ? '攻击目标' : '移动到标记点');
}

// ---------------- 更新 ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.running && !G.over && !G.paused) { update(dt); updateHUD(dt); syncUI(dt); }
  render(dt);
  requestAnimationFrame(frame);
}

function update(dt) {
  G.t += dt;
  G.medCd = Math.max(0, G.medCd - dt);
  if (G.scanT > 0) G.scanT -= dt;

  if (G.mode !== 'cmd') updatePlayer(dt);
  updateAllies(dt);
  updateEnemies(dt);
  updateBuildings(dt);
  updateBullets(dt);
  updateSkills(dt);
  updateFx(dt);
  updatePickups(dt);

  const sup = updateSupply();
  G.supStat = sup;
  if (G.core.hp > 0 && G.core.hp < G.core.max) {
    const medic = G.buildings.some((b) => b.alive && b.type === 'medic');
    G.core.hp = Math.min(G.core.max, G.core.hp + (sup.g > 0 ? 3.2 : 0) * dt + (medic ? 1.2 : 0) * dt);
  }
  if (G.car && G.car.alive) updateCar(dt);

  updateWave(dt);
  updateEvent(dt);

  // 相机
  const focus = G.inCar && G.car ? G.car : (G.mode === 'cmd' ? { x: 900, y: 575 } : player);
  const vw = W / zoom, vh = H / zoom;
  let tx = focus.x - vw / 2, ty = focus.y - vh / 2;
  tx = clamp(tx, 0, Math.max(0, WORLD.w - vw));
  ty = clamp(ty, 0, Math.max(0, WORLD.h - vh));
  cam.x = lerp(cam.x, tx, Math.min(1, dt * 7));
  cam.y = lerp(cam.y, ty, Math.min(1, dt * 7));

  G.shake = Math.max(0, G.shake - dt * 22);
}

function updatePlayer(dt) {
  if (player.dead > 0) {
    player.dead -= dt;
    if (player.dead <= 0) respawn(player);
    return;
  }
  let mx = 0, my = 0;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  if (keys['w'] || keys['arrowup']) my -= 1;
  if (keys['s'] || keys['arrowdown']) my += 1;
  if (stick.active) { mx = stick.dx; my = stick.dy; }
  else if (touchMove) {
    const d = Math.hypot(touchMove.x - player.x, touchMove.y - player.y);
    if (d > 12) { mx = (touchMove.x - player.x) / d; my = (touchMove.y - player.y) / d; }
    else touchMove = null;
  }
  const m = modMul();
  const len = Math.hypot(mx, my) || 1;
  const spd = player.sp * m.sp * (inWater(player.x, player.y) ? 0.55 : 1) * craterSlow(player.x, player.y);

  if (G.inCar && G.car && G.car.alive) {
    const cs = 265 * len;
    if (mx || my) G.car.ang = Math.atan2(my, mx);
    const nx = G.car.x + mx * cs * dt, ny = G.car.y + my * cs * dt;
    if (!blocked(nx, G.car.y, 16)) G.car.x = nx;
    if (!blocked(G.car.x, ny, 16)) G.car.y = ny;
    G.car.x = clamp(G.car.x, 20, WORLD.w - 20);
    G.car.y = clamp(G.car.y, 20, WORLD.h - 20);
    player.x = G.car.x; player.y = G.car.y;
    // 车载机枪
    G.car.fireCd -= dt;
    const near = nearestEnemy(G.car, 430);
    if (near && G.car.fireCd <= 0) {
      G.car.fireCd = 0.09;
      const dmg = 9 * (G.upgrades.has('upgrade_hmg') ? 1.5 : 1);
      shootAt(G.car, Math.atan2(near.y - G.car.y, near.x - G.car.x), dmg, true);
    }
    return;
  }

  moveEnt(player, mx / len * spd * dt, my / len * spd * dt);

  let near = nearestEnemy(player, 470);
  if (mouse.active) player.ang = Math.atan2(mouse.y - player.y, mouse.x - player.x);
  else if (near) player.ang = Math.atan2(near.y - player.y, near.x - player.x);

  player.fireCd -= dt;
  if (player.fireCd <= 0 && (mouse.down || near)) {
    if (near && Math.hypot(near.x - player.x, near.y - player.y) < 470 * m.range) shoot(player, near);
    else if (mouse.down) shootAt(player, player.ang, 13 * m.dmg, true);
  }
}

function craterSlow(x, y) {
  for (const c of G.craters) if (Math.hypot(x - c.x, y - c.y) < c.r) return 0.72;
  return 1;
}

function updateAllies(dt) {
  for (const a of G.allies) {
    if (a.downed) {
      a.downT -= dt;
      if (a.downT <= 0) { a.downed = false; a.hp = a.max * 0.35; toast('队友自己爬起来了'); }
      continue;
    }
    a.cd -= dt;
    if (a.hp <= 0) { a.downed = true; a.downT = 14; puff(a.x, a.y, '#7fd6e8', 8); continue; }

    // 指挥模式下的命令
    if (G.mode === 'cmd' && a.order) {
      if (a.order.type === 'attack' && a.order.target && a.order.target.hp > 0) {
        const t = a.order.target;
        const d = Math.hypot(t.x - a.x, t.y - a.y);
        if (d > 220) {
          const [nx, ny] = navDir(a, t.x, t.y);
          moveEnt(a, nx * 95 * dt, ny * 95 * dt);
        }
        if (a.cd <= 0) { a.cd = 0.5; shootAt(a, Math.atan2(t.y - a.y, t.x - a.x), 9, true); }
        continue;
      }
      if (a.order.type === 'move') {
        const d = Math.hypot(a.order.x - a.x, a.order.y - a.y);
        if (d > 14) {
          const [nx, ny] = navDir(a, a.order.x, a.order.y);
          moveEnt(a, nx * 100 * dt, ny * 100 * dt);
        }
        const e = nearestEnemy(a, 300);
        if (e && a.cd <= 0) { a.cd = 0.55; shootAt(a, Math.atan2(e.y - a.y, e.x - a.x), 9, true); }
        continue;
      }
    }

    const e = nearestEnemy(a, 330);
    if (e) {
      const d = Math.hypot(e.x - a.x, e.y - a.y);
      if (d > 240) {
        const [nx, ny] = navDir(a, e.x, e.y);
        moveEnt(a, nx * 90 * dt, ny * 90 * dt);
      }
      if (a.cd <= 0) { a.cd = 0.55 + Math.random() * 0.2; shootAt(a, Math.atan2(e.y - a.y, e.x - a.x), 8 * (G.upgrades.has('upgrade_ap') ? 1.2 : 1), true); }
    } else {
      const d = Math.hypot(player.x - a.x, player.y - a.y);
      if (d > 130) {
        const [nx, ny] = navDir(a, player.x, player.y);
        moveEnt(a, nx * 110 * dt, ny * 110 * dt);
      }
      // 医疗帐篷回血
      continue;
    }
  }
}

function updateEnemies(dt) {
  for (const e of G.enemies) {
    if (e.hp <= 0) continue;
    e.hitT = Math.max(0, e.hitT - dt);
    e.sup = Math.max(0, e.sup - dt * 0.5);
    e.cd -= dt;

    // 烟幕：看不见就别开枪
    let inSmoke = false;
    for (const s of G.smokes) if (Math.hypot(e.x - s.x, e.y - s.y) < s.r) inSmoke = true;

    const tgt = pickTarget(e);
    if (!tgt) continue;
    const d = Math.hypot(tgt.x - e.x, tgt.y - e.y);
    const range = ENEMY_T[e.type].range;
    const spMul = (1 - Math.min(0.6, e.sup * 0.35)) * (inSmoke ? 0.7 : 1);

    if (tgt.kind === 'building') {
      if (d > 26) {
        const [nx, ny] = navDir(e, tgt.x, tgt.y);
        moveEnt(e, nx * ENEMY_T[e.type].sp * spMul * dt, ny * ENEMY_T[e.type].sp * spMul * dt);
      }
      if (e.cd <= 0 && d < 42) { e.cd = ENEMY_T[e.type].rate; damageBuilding(tgt.b, ENEMY_T[e.type].dmg * 2.2); }
      continue;
    }
    if (d > range * 0.82) {
      const [nx, ny] = navDir(e, tgt.x, tgt.y);
      const sp = ENEMY_T[e.type].sp * spMul * (inWater(e.x, e.y) ? 0.55 : 1) * craterSlow(e.x, e.y);
      moveEnt(e, nx * sp * dt, ny * sp * dt);
    }
    if (e.cd <= 0 && d < range && !inSmoke) {
      e.cd = ENEMY_T[e.type].rate;
      shootAt(e, Math.atan2(tgt.y - e.y, tgt.x - e.x), ENEMY_T[e.type].dmg, false);
    }
  }
  const before = G.enemies.length;
  G.enemies = G.enemies.filter((e) => e.hp > 0);
  if (before && !G.enemies.length && G.phase === 'fight' && !G.spawnQueue.length) { /* 由 wave 逻辑处理 */ }
}

function updateBuildings(dt) {
  for (const b of G.buildings) {
    if (!b.alive) continue;
    b.buildT = Math.max(0, b.buildT - dt);
    if (b.type === 'turret') {
      b.cd -= dt;
      if (b.cd <= 0) {
        const e = nearestEnemy({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, 400);
        if (e) {
          const boost = G.upgrades.has('upgrade_turret') ? 0.74 : 1;
          b.cd = (b.sup === 'green' ? 0.42 : b.sup === 'yellow' ? 0.68 : 1.1) * boost;
          const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
          shootAt(c, Math.atan2(e.y - c.y, e.x - c.x), 15, true);
        }
      }
    }
    if (b.type === 'trench') b.hp = b.max;
    if (b.type === 'medic' && b.sup !== 'red') {
      for (const a of G.allies) {
        if (a.downed) continue;
        if (Math.hypot(a.x - (b.x + b.w / 2), a.y - (b.y + b.h / 2)) < 130) a.hp = Math.min(a.max, a.hp + 6 * dt);
      }
      if (player.dead <= 0 && Math.hypot(player.x - (b.x + b.w / 2), player.y - (b.y + b.h / 2)) < 130) {
        player.hp = Math.min(player.max, player.hp + 3 * dt);
      }
    }
    if (b.type === 'repair') {
      if (G.car && G.car.alive && Math.hypot(G.car.x - (b.x + b.w / 2), G.car.y - (b.y + b.h / 2)) < 120) {
        G.car.hp = Math.min(G.car.max, G.car.hp + 12 * dt);
      }
      for (const o of G.buildings) {
        if (!o.alive || o === b || o.type === 'trench') continue;
        if (Math.hypot(o.x - b.x, o.y - b.y) < 130 && o.hp < o.max) o.hp = Math.min(o.max, o.hp + 8 * dt);
      }
    }
  }
}

function updateCar(dt) {
  const c = G.car;
  if (c.hp <= 0) { c.alive = false; if (G.inCar) { G.inCar = false; toast('车被打爆了'); } return; }
  // 被动修复已由维修站处理
}

function updateBullets(dt) {
  for (const bl of G.bullets) {
    bl.life -= dt;
    bl.x += bl.vx * dt; bl.y += bl.vy * dt;
    if (bl.team === 'player') {
      for (const e of G.enemies) {
        if (e.hp <= 0) continue;
        if (Math.hypot(e.x - bl.x, e.y - bl.y) < e.r + 3) {
          e.hp -= bl.dmg; e.hitT = 0.12; e.sup = Math.min(1.6, e.sup + 0.5); bl.life = 0;
          if (e.hp <= 0) onKill(e);
          break;
        }
      }
      if (bl.life > 0) for (const b of G.buildings) {
        if (!b.alive || b.type === 'trench' || b.type === 'wire') continue;
        if (bl.x > b.x && bl.x < b.x + b.w && bl.y > b.y && bl.y < b.y + b.h) { bl.life = 0; break; }
      }
    } else {
      if (player.dead <= 0 && G.mode !== 'cmd' && Math.hypot(player.x - bl.x, player.y - bl.y) < player.r + 3) {
        if (G.inCar && G.car && G.car.alive) { G.car.hp -= bl.dmg; }
        else hurtPlayer(bl.dmg);
        bl.life = 0;
      }
      for (const a of G.allies) {
        if (a.downed || bl.life <= 0) continue;
        if (Math.hypot(a.x - bl.x, a.y - bl.y) < a.r + 3) { a.hp -= bl.dmg; bl.life = 0; }
      }
      if (bl.life > 0) for (const b of G.buildings) {
        if (!b.alive || b.type === 'trench') continue;
        if (bl.x > b.x && bl.x < b.x + b.w && bl.y > b.y && bl.y < b.y + b.h) { damageBuilding(b, bl.dmg * 0.8); bl.life = 0; break; }
      }
      if (bl.life > 0 && Math.hypot(G.core.x - bl.x, G.core.y - bl.y) < G.core.r) {
        G.core.hp -= bl.dmg; bl.life = 0; G.shake = Math.max(G.shake, 3);
        if (G.core.hp <= 0) { G.core.hp = 0; gameOver(false); }
      }
      if (bl.life > 0 && G.car && G.car.alive && Math.hypot(G.car.x - bl.x, G.car.y - bl.y) < 20) {
        G.car.hp -= bl.dmg; bl.life = 0;
      }
    }
  }
  G.bullets = G.bullets.filter((b) => b.life > 0);
}

function updateSkills(dt) {
  if (G.nades) {
    for (const g of G.nades) {
      g.t -= dt;
      if (g.t <= 0) { explode(g.tx, g.ty, g.r, g.dmg, true); g.done = true; }
    }
    G.nades = G.nades.filter((g) => !g.done);
  }
  for (const s of G.strikes) {
    s.t -= dt;
    if (s.t <= 0) { explode(s.x, s.y, s.r, 130, true); s.done = true; }
  }
  G.strikes = G.strikes.filter((s) => !s.done);
  for (const s of G.smokes) s.t -= dt;
  G.smokes = G.smokes.filter((s) => s.t > 0);
  for (const d of G.drops) {
    d.t -= dt;
    if (d.t <= 0) { G.mats += 40; G.floats.push({ x: d.x, y: d.y, text: '+40 物资', life: 1.4, col: '#ffcf70' }); d.done = true; puff(d.x, d.y, '#d0954a', 12); }
  }
  G.drops = G.drops.filter((d) => !d.done);
}

function updateFx(dt) {
  for (const p of G.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
  G.parts = G.parts.filter((p) => p.life > 0);
  for (const f of G.floats) { f.life -= dt; f.y -= 24 * dt; }
  G.floats = G.floats.filter((f) => f.life > 0);
}

function updatePickups(dt) {
  G.pickups = G.pickups.filter((p) => !p.remove);
  for (const p of G.pickups) {
    p.t -= dt;
    if (p.t <= 0 && !p.ready) p.ready = true;
    if (!p.ready) continue;
    const d = player.dead > 0 ? 1e9 : Math.hypot(player.x - p.x, player.y - p.y);
    if (d < 40) {
      p.ready = false; p.t = p.big ? 0 : 50;
      const gain = p.big ? 40 : 14;
      G.mats += gain;
      if (p.big) { p.remove = true; G.cp += 3; }
      G.floats.push({ x: p.x, y: p.y, text: '+' + gain + ' 物资', life: 1.2, col: '#ffb84d' });
      beep(520, 0.07, 0.04);
    }
  }
}

function updateWave(dt) {
  if (G.mode !== 'defense') return;
  if (G.phase === 'prep') {
    G.prepT -= dt;
    if (G.prepT <= 0) { G.wave++; spawnWave(G.wave); }
  } else {
    updateSpawn(dt);
    if (!G.spawnQueue.length && !G.enemies.length) {
      if (G.wave >= G.MAXWAVE) { gameOver(true); return; }
      G.phase = 'prep';
      G.prepT = 24;
      G.mats += 20; G.fuel += 4; G.cp += 3;
      if (G.upgrades.has('upgrade_airdrop')) G.mats += 20;
      toast('第 ' + G.wave + ' 波清空 · 选个升级');
      offerUpgrade();
    }
  }
}

function updateEvent(dt) {
  if (!G.event) return;
  G.eventT -= dt;
  if (G.event.id === 'order') {
    if (G.event.kills >= G.event.need) { G.cp += 5; toast('急单完成 +5 指挥点'); G.event = null; }
  }
  if (G.eventT <= 0) { G.event = null; }
}

function startEvent(n) {
  if (G.mode !== 'defense') return;
  const pool = ['airdrop', 'bridge', 'order'];
  const id = pool[Math.floor(Math.random() * pool.length)];
  if (id === 'airdrop') {
    const x = rnd(1150, 1700), y = rnd(250, 900);
    G.pickups.push({ x, y, t: 0, ready: true, big: true });
    G.event = { id: 'airdrop', title: '空投争夺', text: '中立空投落在 (地图右侧)，双方都能抢，抢到给 40 物资。', t: 0 };
    G.eventT = 30;
  } else if (id === 'bridge') {
    G.event = { id: 'bridge', title: '桥梁急报', text: '敌人正在炸桥，桥的血量被打空就只剩上游浅滩可走。', t: 0 };
    G.eventT = 25;
    G.bridgeHp = Math.max(0, G.bridgeHp - 120);
  } else {
    G.event = { id: 'order', title: '前线急单', text: '60 秒内击杀 6 个敌人，奖励 5 指挥点。', kills: 0, need: 6, t: 0 };
    G.eventT = 60;
  }
}

function onKill(e) {
  G.kills++;
  const t = ENEMY_T[e.type];
  G.mats += t.reward;
  G.cp += 1;
  if (G.event && G.event.id === 'order') G.event.kills++;
  puff(e.x, e.y, t.col, 8);
  G.floats.push({ x: e.x, y: e.y, text: '+' + t.reward, life: 0.9, col: '#ffcf70' });
  // 回收废墟逻辑在 interact 外：自动回收
}

function pickTarget(e) {
  let best = null, bd = 1e9;
  if (player.dead <= 0 && G.mode !== 'cmd') {
    const d = Math.hypot(player.x - e.x, player.y - e.y);
    if (d < 620) { best = { x: player.x, y: player.y, kind: 'unit' }; bd = d; }
  }
  for (const a of G.allies) {
    if (a.downed) continue;
    const d = Math.hypot(a.x - e.x, a.y - e.y);
    if (d < bd * 0.85) { best = { x: a.x, y: a.y, kind: 'unit' }; bd = d; }
  }
  for (const b of G.buildings) {
    if (!b.alive || b.type === 'trench') continue;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const d = Math.hypot(cx - e.x, cy - e.y);
    const blk = blocked(e.x, e.y, e.r) === b;
    if (blk && d < 90) return { x: cx, y: cy, kind: 'building', b };
    if (b.type === 'turret' && d < 300 && d < bd * 1.15) { best = { x: cx, y: cy, kind: 'unit' }; bd = d; }
  }
  if (!best) best = { x: G.core.x, y: G.core.y, kind: 'core' };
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
  const m = modMul();
  shootAt(unit, Math.atan2(e.y - unit.y, e.x - unit.x), 13 * m.dmg, true);
  unit.fireCd = 0.15 * m.rate;
}
function shootAt(unit, ang, dmg, playerSide) {
  if (unit.fireCd === undefined) unit.fireCd = 0;
  G.bullets.push({
    x: unit.x + Math.cos(ang) * 12, y: unit.y + Math.sin(ang) * 12,
    vx: Math.cos(ang) * 900, vy: Math.sin(ang) * 900,
    dmg, team: playerSide ? 'player' : 'enemy', life: 0.62,
  });
  beep(playerSide ? 620 : 180, 0.03, 0.02);
}

function hurtPlayer(d) {
  const inTrench = G.buildings.some((b) => b.alive && b.type === 'trench' &&
    player.x > b.x && player.x < b.x + b.w && player.y > b.y && player.y < b.y + b.h);
  const red = G.upgrades.has('upgrade_trench') ? 0.45 : 0.65;
  player.hp -= d * (inTrench ? red : 1);
  G.shake = Math.max(G.shake, 2.2);
  if (player.hp <= 0 && player.dead <= 0) {
    player.dead = 6;
    player.hp = 0;
    puff(player.x, player.y, '#7fe0a0', 14);
    G.floats.push({ x: player.x, y: player.y, text: '倒下', life: 1.6, col: '#ff6b5e' });
  }
}

function respawn(p) {
  const post = G.buildings.find((b) => b.alive && b.type === 'post' && b.sup !== 'red');
  const x = post ? post.x + post.w / 2 : G.core.x + 50;
  const y = post ? post.y + post.h / 2 + 20 : G.core.y + 60;
  p.x = x; p.y = y; p.hp = p.max; p.dead = 0;
  puff(x, y, '#7fe0a0', 12);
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
  ctx.fillStyle = '#101417'; ctx.fillRect(0, 0, W, H);
  const sh = G.shake;
  const ox = sh ? rnd(-sh, sh) : 0, oy = sh ? rnd(-sh, sh) : 0;
  ctx.setTransform(DPR * zoom, 0, 0, DPR * zoom, (-cam.x + ox) * DPR * zoom, (-cam.y + oy) * DPR * zoom);

  drawGround();
  drawSupplyLines();
  drawBuildings();
  drawPickups();
  drawCars();
  drawUnits();
  drawBullets();
  drawEffects();
  drawOverlays();

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawTargeting();
  drawBuildPreview();
  drawCmdBox();
  drawStick();
}

function drawGround() {
  ctx.fillStyle = '#1b2226';
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  for (let i = 0; i < 80; i++) {
    const x = (i * 137.5) % WORLD.w, y = (i * 91.7) % WORLD.h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(48,66,52,.30)' : 'rgba(36,46,42,.32)';
    ctx.beginPath(); ctx.ellipse(x, y, 60 + (i % 5) * 14, 34 + (i % 4) * 12, i, 0, TAU); ctx.fill();
  }
  // 弹坑
  for (const c of G.craters) {
    ctx.fillStyle = 'rgba(20,16,12,.5)';
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(90,74,52,.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.stroke();
  }
  // 河
  ctx.fillStyle = '#12303a';
  ctx.fillRect(RIVER.x0, 0, RIVER.x1 - RIVER.x0, WORLD.h);
  ctx.strokeStyle = 'rgba(120,190,210,.10)'; ctx.lineWidth = 2;
  for (let y = 0; y < WORLD.h; y += 26) {
    ctx.beginPath();
    for (let x = RIVER.x0; x <= RIVER.x1; x += 20) ctx.lineTo(x, y + Math.sin((x + G.t * 30) * 0.02) * 4);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(120,110,80,.35)';
  ctx.fillRect(RIVER.x0 - 8, 0, 10, WORLD.h);
  ctx.fillRect(RIVER.x1 - 2, 0, 10, WORLD.h);

  // 桥
  if (G.bridgeHp > 0) {
    ctx.fillStyle = '#4a3e30';
    ctx.fillRect(BRIDGE.x0, BRIDGE.y0, BRIDGE.x1 - BRIDGE.x0, BRIDGE.y1 - BRIDGE.y0);
    ctx.strokeStyle = '#332a20'; ctx.lineWidth = 3;
    for (let x = BRIDGE.x0; x < BRIDGE.x1; x += 22) {
      ctx.beginPath(); ctx.moveTo(x, BRIDGE.y0); ctx.lineTo(x, BRIDGE.y1); ctx.stroke();
    }
    ctx.strokeStyle = '#6b5a44'; ctx.lineWidth = 5;
    ctx.strokeRect(BRIDGE.x0, BRIDGE.y0, BRIDGE.x1 - BRIDGE.x0, BRIDGE.y1 - BRIDGE.y0);
    // 桥血条
    const p = G.bridgeHp / G.bridgeMax;
    if (p < 1) {
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(BRIDGE.x0, BRIDGE.y0 - 10, BRIDGE.x1 - BRIDGE.x0, 5);
      ctx.fillStyle = p > 0.5 ? '#5ddc8a' : p > 0.25 ? '#f2c14e' : '#ff5a4d';
      ctx.fillRect(BRIDGE.x0, BRIDGE.y0 - 10, (BRIDGE.x1 - BRIDGE.x0) * p, 5);
    }
  } else {
    ctx.strokeStyle = 'rgba(90,74,52,.5)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(BRIDGE.x0, BRIDGE.y0); ctx.lineTo(BRIDGE.x0 + 40, BRIDGE.y0 + 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(BRIDGE.x1, BRIDGE.y1); ctx.lineTo(BRIDGE.x1 - 50, BRIDGE.y1 - 24); ctx.stroke();
  }

  // 浅滩
  ctx.fillStyle = 'rgba(150,190,200,.16)';
  ctx.fillRect(RIVER.x0, FORD.y0, RIVER.x1 - RIVER.x0, FORD.y1 - FORD.y0);
  ctx.strokeStyle = 'rgba(180,220,230,.22)'; ctx.lineWidth = 2;
  for (let y = FORD.y0; y < FORD.y1; y += 18) {
    ctx.beginPath(); ctx.moveTo(RIVER.x0, y); ctx.lineTo(RIVER.x1, y + 6); ctx.stroke();
  }

  ctx.fillStyle = 'rgba(160,50,40,.10)';
  ctx.fillRect(1800, 0, WORLD.w - 1800, WORLD.h);

  ctx.fillStyle = '#232b30';
  ctx.beginPath(); ctx.arc(G.core.x, G.core.y, 58, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3a4a52'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(G.core.x, G.core.y, 58, 0, TAU); ctx.stroke();
}

function drawSupplyLines() {
  const nodes = supplyNodes();
  const live = [nodes[0]];
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    let ok = false;
    for (const l of live) if (Math.hypot(n.x - l.x, n.y - l.y) < l.r) { ok = true; break; }
    if (ok) live.push(n);
  }
  ctx.save();
  ctx.lineWidth = 2.5; ctx.setLineDash([8, 8]); ctx.lineDashOffset = -G.t * 30;
  for (const b of G.buildings) {
    if (!b.alive || b.type === 'trench' || b.type === 'wire') continue;
    const col = b.sup === 'green' ? 'rgba(93,220,138,.45)' : b.sup === 'yellow' ? 'rgba(242,193,78,.45)' : 'rgba(255,90,77,.38)';
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    let best = nodes[0], bd = 1e9;
    for (const n of live) {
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
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#2a2620';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(90,80,64,.4)'; ctx.lineWidth = 1; ctx.strokeRect(b.x, b.y, b.w, b.h);
      continue;
    }
    const d = BT[b.type], cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.globalAlpha = b.buildT > 0 ? 0.75 : 1;
    if (b.type === 'trench') {
      ctx.fillStyle = d.col; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); ctx.setLineDash([]);
    } else if (b.type === 'turret') {
      ctx.fillStyle = d.col; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = b.sup === 'red' ? '#6d5a5a' : '#9fb3c0';
      ctx.beginPath(); ctx.arc(cx, cy, 9, 0, TAU); ctx.fill();
      const e = nearestEnemy({ x: cx, y: cy }, 400);
      const ang = e ? Math.atan2(e.y - cy, e.x - cx) : 0;
      ctx.strokeStyle = b.sup === 'red' ? '#8a6a6a' : '#c9d6df'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * 16, cy + Math.sin(ang) * 16); ctx.stroke();
      dot(cx, b.y - 7, b.sup);
    } else if (b.type === 'post') {
      ctx.fillStyle = d.col; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#e8f5ee'; ctx.font = 'bold 16px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('+', cx, cy);
      dot(cx, b.y - 7, b.sup);
    } else if (b.type === 'supply') {
      ctx.fillStyle = d.col; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = '#f0c88a'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x + 8, cy); ctx.lineTo(b.x + b.w - 8, cy);
      ctx.moveTo(cx, b.y + 8); ctx.lineTo(cx, b.y + b.h - 8);
      ctx.stroke();
      dot(cx, b.y - 7, b.sup);
      ctx.globalAlpha = 0.05; ctx.fillStyle = '#f2a33c';
      ctx.beginPath(); ctx.arc(cx, cy, 340, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    } else if (b.type === 'repair') {
      ctx.fillStyle = d.col; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = '#cfe4f0'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy);
      ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8);
      ctx.stroke();
      dot(cx, b.y - 7, b.sup);
    } else if (b.type === 'medic') {
      ctx.fillStyle = d.col; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#e8dce6'; ctx.font = 'bold 15px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('✚', cx, cy);
      dot(cx, b.y - 7, b.sup);
    } else if (b.type === 'wire') {
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = b.x; x < b.x + b.w; x += 10) {
        ctx.moveTo(x, b.y + 3); ctx.lineTo(x + 5, b.y + b.h - 3);
        ctx.moveTo(x + 5, b.y + 3); ctx.lineTo(x, b.y + b.h - 3);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = d.col; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = d.edge; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
      for (let x = b.x + 6; x < b.x + b.w; x += 8) {
        ctx.beginPath(); ctx.moveTo(x, b.y + 3); ctx.lineTo(x, b.y + b.h - 3); ctx.stroke();
      }
    }
    if (b.hp < b.max && b.type !== 'trench') {
      const p = b.hp / b.max;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(b.x, b.y - 4, b.w, 3);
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
    ctx.globalAlpha = p.ready ? 1 : 0.3;
    const s = p.big ? 15 : 11;
    ctx.fillStyle = p.ready ? (p.big ? '#e0a63c' : '#c8963c') : '#5a4a30';
    ctx.fillRect(p.x - s, p.y - s * 0.82, s * 2, s * 1.64);
    ctx.strokeStyle = '#e8c078'; ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x - s, p.y - s * 0.82, s * 2, s * 1.64);
    ctx.fillStyle = '#2a2118';
    ctx.fillRect(p.x - s * 0.6, p.y - 2, s * 1.2, 3);
    ctx.globalAlpha = 1;
  }
}

function drawCars() {
  if (!G.car) return;
  const c = G.car;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.ang);
  if (!c.alive) {
    ctx.fillStyle = 'rgba(60,52,44,.7)';
    ctx.fillRect(-24, -14, 48, 28);
  } else {
    ctx.fillStyle = '#3d5666';
    ctx.fillRect(-24, -14, 48, 28);
    ctx.strokeStyle = '#7f9db0'; ctx.lineWidth = 2;
    ctx.strokeRect(-24, -14, 48, 28);
    ctx.fillStyle = '#22303a';
    ctx.fillRect(6, -9, 12, 18);
    ctx.fillStyle = '#9fb3c0';
    ctx.beginPath(); ctx.arc(10, 0, 4, 0, TAU); ctx.fill();
  }
  ctx.restore();
  if (c.alive && c.hp < c.max) {
    const p = c.hp / c.max;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(c.x - 22, c.y - 26, 44, 4);
    ctx.fillStyle = p > 0.5 ? '#5ddc8a' : p > 0.25 ? '#f2c14e' : '#ff5a4d';
    ctx.fillRect(c.x - 22, c.y - 26, 44 * p, 4);
  }
}

function drawUnits() {
  for (const a of G.allies) {
    if (a.downed) {
      ctx.globalAlpha = 0.85; ctx.fillStyle = '#4a6f7e';
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#7fd6e8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r + 4, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#7fd6e8'; ctx.font = '10px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('救', a.x, a.y - 16);
      continue;
    }
    const sel = G.cmdSel.has(a);
    unit(a.x, a.y, a.r, '#4fa8c4', sel ? '#ffffff' : '#8fe0f5');
    if (sel) { ctx.strokeStyle = '#8fe0f5'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(a.x, a.y, a.r + 5, 0, TAU); ctx.stroke(); }
    bar(a.x, a.y - a.r - 8, a.hp / a.max, '#4fa8c4');
  }
  if (G.mode !== 'cmd' && player.dead <= 0) {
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
  }
  // 核心
  const cp = G.core.hp / G.core.max;
  ctx.save();
  ctx.translate(G.core.x, G.core.y);
  ctx.fillStyle = '#2c3a40';
  ctx.beginPath(); ctx.arc(0, 0, G.core.r, 0, TAU); ctx.fill();
  ctx.strokeStyle = cp > 0.5 ? '#5ddc8a' : cp > 0.25 ? '#f2c14e' : '#ff5a4d';
  ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, G.core.r, 0, TAU); ctx.stroke();
  ctx.rotate(G.t * 0.5);
  ctx.fillStyle = cp > 0.5 ? '#7fe0a0' : cp > 0.25 ? '#f2c14e' : '#ff5a4d';
  for (let i = 0; i < 3; i++) { ctx.rotate(TAU / 3); ctx.fillRect(-3, -8, 6, 16); }
  ctx.restore();

  for (const e of G.enemies) {
    const t = ENEMY_T[e.type];
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = e.hitT > 0 ? '#fff' : t.col;
    ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    // 压制标记
    if (e.sup > 0.6) {
      ctx.strokeStyle = 'rgba(242,193,78,' + Math.min(0.8, e.sup * 0.5) + ')';
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, e.r + 5, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    bar(e.x, e.y - e.r - 7, e.hp / e.max, t.col, true);
    if (G.scanT > 0) {
      ctx.strokeStyle = 'rgba(111,211,232,.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 8, 0, TAU); ctx.stroke();
    }
  }
}

function unit(x, y, r, col, edge) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.stroke();
}

function bar(x, y, p, col, narrow) {
  const w = narrow ? 16 : 22;
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - w / 2, y, w, 3);
  ctx.fillStyle = col; ctx.fillRect(x - w / 2, y, w * clamp(p, 0, 1), 3);
}

function drawBullets() {
  for (const b of G.bullets) {
    ctx.strokeStyle = b.team === 'player' ? '#ffe9a8' : '#ff8a70'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.vx * 0.012, b.y - b.vy * 0.012); ctx.stroke();
  }
}

function drawEffects() {
  for (const p of G.parts) {
    ctx.globalAlpha = clamp(p.life * 1.6, 0, 1);
    ctx.fillStyle = p.col;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const n of (G.nades || [])) {
    ctx.fillStyle = '#c9d6a0';
    ctx.beginPath(); ctx.arc(n.x + (n.tx - n.x) * (1 - n.t / 0.85), n.y + (n.ty - n.y) * (1 - n.t / 0.85), 3, 0, TAU); ctx.fill();
  }
  for (const s of G.strikes) {
    ctx.strokeStyle = 'rgba(255,90,77,' + (0.35 + Math.sin(G.t * 12) * 0.2) + ')';
    ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const d of G.drops) {
    ctx.strokeStyle = 'rgba(232,192,120,.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(d.x, d.y, 26, 0, TAU); ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of G.floats) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillStyle = f.col; ctx.font = 'bold 13px system-ui';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function drawOverlays() {
  // 烟幕
  for (const s of G.smokes) {
    const a = Math.min(1, s.t / 1.5) * 0.55;
    ctx.fillStyle = 'rgba(190,190,190,' + a + ')';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
  }
}

function drawTargeting() {
  if (!G.targeting) return;
  const p = mouse.active ? mouse : { x: player.x, y: player.y };
  const x = (p.x - cam.x) * zoom, y = (p.y - cam.y) * zoom;
  ctx.strokeStyle = 'rgba(180,142,240,.9)'; ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath(); ctx.arc(x, y, (G.targeting.id === 'strike' ? 95 : 115) * zoom, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(180,142,240,.9)'; ctx.font = '11px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(G.targeting.name + ' · ' + G.targeting.cp + ' 指挥点', x, y - 12);
}

function drawBuildPreview() {
  if (!G.buildKey) return;
  const d = BT[G.buildKey];
  const p = mouse.active ? mouse : { x: player.x, y: player.y };
  const w = G.rot ? d.h : d.w, h = G.rot ? d.w : d.h;
  const x = (p.x - w / 2 - cam.x) * zoom, y = (p.y - h / 2 - cam.y) * zoom;
  const ok = canPlace(G.buildKey, p.x, p.y) && G.mats >= (G.mode === 'sandbox' ? 0 : costOf(G.buildKey));
  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = ok ? 'rgba(111,211,232,.22)' : 'rgba(255,90,77,.22)';
  ctx.fillRect(x, y, w * zoom, h * zoom);
  ctx.strokeStyle = ok ? '#6fd3e8' : '#ff5a4d'; ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w * zoom, h * zoom);
  ctx.restore();
}

function drawStick() {
  if (!stick.active) return;
  const bx = 78, by = H - 110;
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(bx, by, 46, 0, TAU); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.08)';
  ctx.beginPath(); ctx.arc(bx, by, 46, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(127,224,160,.55)';
  ctx.beginPath(); ctx.arc(bx + stick.dx * 34, by + stick.dy * 34, 17, 0, TAU); ctx.fill();
}

function drawCmdBox() {
  if (!G.cmdDrag) return;
  const x0 = G.cmdDrag.x0, y0 = G.cmdDrag.y0, x1 = G.cmdDrag.x1, y1 = G.cmdDrag.y1;
  ctx.fillStyle = 'rgba(111,211,232,.12)';
  ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
  ctx.strokeStyle = 'rgba(111,211,232,.7)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
}

// ---------------- HUD ----------------
let uiT = 0;
function updateHUD(dt) {
  uiT -= dt;
  if (uiT > 0) return;
  uiT = 0.1;
  $('mat').textContent = G.mode === 'sandbox' ? '∞' : Math.floor(G.mats);
  $('fuel').textContent = G.mode === 'sandbox' ? '∞' : Math.floor(G.fuel);
  $('cp').textContent = Math.floor(G.cp);
  $('wv').textContent = G.wave;
  $('wmax').textContent = G.mode === 'sandbox' ? '∞' : G.MAXWAVE;
  $('wbar').style.width = (G.phase === 'prep' ? (1 - G.prepT / 24) : 1) * 100 + '%';
  $('wtip').textContent = G.mode === 'sandbox'
    ? '沙盒 · 按 T 刷训练兵'
    : G.mode === 'cmd'
      ? '指挥模式 · 框选后右键下令'
      : G.phase === 'prep'
        ? (G.wave ? '休整 · ' + Math.ceil(Math.max(0, G.prepT)) + 's' : '准备 · ' + Math.ceil(G.prepT) + 's')
        : '交战中 · 剩 ' + (G.enemies.length + G.spawnQueue.length);
  const cp = clamp(G.core.hp / G.core.max, 0, 1);
  $('cbar').style.width = cp * 100 + '%';
  $('cbar').style.background = cp > 0.5 ? 'var(--green)' : cp > 0.25 ? 'var(--yellow)' : 'var(--red)';
  $('cnum').textContent = Math.ceil(G.core.hp);
  const s = G.supStat || { g: 0, y: 0, r: 0 };
  $('s-gn').textContent = s.g; $('s-yn').textContent = s.y; $('s-rn').textContent = s.r;
  renderEvent();
}

let syncT = 0;
function syncUI(dt) {
  syncT -= dt;
  if (syncT > 0) return;
  syncT = 0.3;
  document.querySelectorAll('.bcard').forEach((el) => {
    el.classList.toggle('on', el.dataset.id === G.buildKey);
    el.classList.toggle('no', !unlocked(el.dataset.id) || (G.mode !== 'sandbox' && G.mats < costOf(el.dataset.id)));
  });
  document.querySelectorAll('.scard').forEach((el) => {
    el.classList.toggle('on', G.targeting && G.targeting.id === el.dataset.id);
    el.classList.toggle('no', G.cp < (+el.dataset.cp));
  });
}

const mobileHint = 'ontouchstart' in window;

function toast(msg) {
  const box = $('tips');
  const d = document.createElement('div');
  d.textContent = msg;
  box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => { d.style.opacity = '0'; d.style.transition = 'opacity .3s'; }, 2200);
  setTimeout(() => d.remove(), 2600);
}

function renderEvent() {
  const el = $('event');
  if (!G.event) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  let extra = '';
  if (G.event.id === 'order') extra = '<br>击杀 ' + G.event.kills + ' / ' + G.event.need;
  if (G.event.id === 'bridge') extra = '<br>桥血 ' + Math.max(0, Math.ceil(G.bridgeHp)) + ' / 600';
  el.innerHTML = '<b>' + G.event.title + '</b>' + G.event.text + extra;
}

// ---------------- 模态 ----------------
function showModal(html) {
  $('panel').innerHTML = html;
  $('modal').classList.remove('hidden');
}
function hideModal() {
  $('modal').classList.add('hidden');
}

function renderMenu() {
  showModal(
    '<h1>战境沙盒</h1>' +
    '<p>河谷桥梁 · 单机完整原型</p>' +
    '<div class="modes">' +
    '<div class="mode" data-mode="defense"><div class="mi">⚔️</div><div><b>战役防守</b><span>守 12 波。每波之间三选一升级，解锁铁丝网、维修站、医疗帐篷和越野车。</span></div></div>' +
    '<div class="mode" data-mode="sandbox"><div class="mi">🧱</div><div><b>沙盒</b><span>无限资源、全解锁，随手刷训练兵试工事和改装。</span></div></div>' +
    '<div class="mode" data-mode="cmd"><div class="mi">🎯</div><div><b>指挥模式</b><span>俯视视角带一支 AI 小队：框选后右键下令进攻或转移，自己不拿枪。</span></div></div>' +
    '</div>' +
    '<div class="foot">WASD 移动 · 鼠标射击 · 1-8 建造 · 6 手雷 7 炮击 8 烟幕 9 空投 0 侦察 · E 上车/救援/改装 · H 医疗包 · Tab 指挥视角</div>'
  );
  $('panel').querySelectorAll('.mode').forEach((el) => {
    el.addEventListener('click', () => startGame(el.dataset.mode));
  });
}

function offerUpgrade() {
  const pool = UPGRADES.filter((u) => !G.upgrades.has(u.id));
  if (!pool.length) return;
  const picked = [];
  while (picked.length < 3 && pool.length) picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  G.paused = true;
  let html = '<h2>战术升级</h2><p>选一个带进后面的波次</p><div class="upgrade">';
  html += '<div class="ug" data-id="_skip"><b><em>略过</em>不选</b><span>省着点，下次再说</span></div>';
  for (const u of picked) {
    html += '<div class="ug" data-id="' + u.id + '"><b><em>' + u.tag + '</em>' + u.name + '</b><span>' + u.desc + '</span></div>';
  }
  html += '</div>';
  showModal(html);
  $('panel').querySelectorAll('.ug').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.id;
      if (id !== '_skip') { G.upgrades.add(id); toast('解锁：' + (UPGRADES.find((u) => u.id === id) || {}).name); }
      hideModal(); G.paused = false;
      buildUI();
    });
  });
}

function openMods() {
  G.paused = true;
  let html = '<h2>武器改装</h2><p>在兵站里改，改动立刻生效</p><div class="modslots">';
  for (const slot in MODS) {
    const s = MODS[slot];
    html += '<div class="mslot"><div class="st">' + s.label + '</div><div class="mopts">';
    for (const o of s.opts) {
      html += '<div class="mopt' + (G.mods[slot] === o.id ? ' on' : '') + '" data-slot="' + slot + '" data-id="' + o.id + '">' + o.name + '<i>' + o.desc + '</i></div>';
    }
    html += '</div></div>';
  }
  html += '</div><button id="mod-done">完成</button>';
  showModal(html);
  $('panel').querySelectorAll('.mopt').forEach((el) => {
    el.addEventListener('click', () => {
      G.mods[el.dataset.slot] = el.dataset.id;
      openMods();
    });
  });
  $('mod-done').addEventListener('click', () => { hideModal(); G.paused = false; });
}

function gameOver(win) {
  if (G.over) return;
  G.over = true; G.win = win; G.running = false; G.paused = false;
  showModal(
    '<h1>' + (win ? '守住了' : '核心被摧毁') + '</h1>' +
    '<p>' + (win ? '十二波全部打退，补给线没断。' : '核心没撑住。下一次先把补给站护住。') + '</p>' +
    '<div class="stats">' +
    '<div><b>' + G.kills + '</b><span>击杀</span></div>' +
    '<div><b>' + G.built + '</b><span>建造</span></div>' +
    '<div><b>' + G.wave + '</b><span>波次</span></div>' +
    '<div><b>' + G.upgrades.size + '</b><span>升级</span></div>' +
    '</div><button id="again">再来一局</button>' +
    '<button id="menu" style="background:rgba(255,255,255,.08)">回到菜单</button>'
  );
  $('again').addEventListener('click', () => startGame(G.mode));
  $('menu').addEventListener('click', () => { G.mode = 'menu'; renderMenu(); });
  beep(win ? 880 : 110, 0.4, 0.06);
}

// ---------------- 流程 ----------------
function startGame(mode) {
  hideModal();
  G.mode = mode; G.running = true; G.over = false; G.paused = false; G.t = 0;
  G.mats = mode === 'sandbox' ? 9999 : 45;
  G.fuel = mode === 'sandbox' ? 999 : 12;
  G.cp = mode === 'sandbox' ? 999 : 0;
  G.wave = 0; G.phase = 'prep'; G.prepT = mode === 'defense' ? 25 : 1e9;
  G.buildings = []; G.bullets = []; G.parts = []; G.floats = [];
  G.enemies = []; G.allies = []; G.spawnQueue = [];
  G.craters = []; G.smokes = []; G.strikes = []; G.drops = []; G.nades = [];
  G.kills = 0; G.built = 0; G.shake = 0; G.buildKey = null; G.rot = 0;
  G.upgrades = new Set(); G.mods = { barrel: 'std', mag: 'std', sight: 'std', under: 'none' };
  G.car = null; G.inCar = false; G.cmdMode = mode === 'cmd';
  G.cmdSel.clear(); G.event = null; G.eventT = 0;
  G.bridgeHp = 600; G.scanT = 0; G.medCd = 0; G.supStat = { g: 0, y: 0, r: 0 };
  G.core.hp = G.core.max;
  player.x = 430; player.y = 575; player.hp = player.max; player.dead = 0; player.ang = 0;

  if (mode === 'sandbox') G.upgrades = new Set(UPGRADES.map((u) => u.id));

  const n = mode === 'cmd' ? 5 : 2;
  for (let i = 0; i < n; i++) {
    G.allies.push({
      x: 380 + i * 36, y: 620 + i * 26, r: 9, hp: 90, max: 90,
      cd: 0, downed: false, downT: 0, order: null,
    });
  }
  G.pickups = [
    { x: 200, y: 260, t: 0, ready: true },
    { x: 190, y: 900, t: 0, ready: true },
    { x: 620, y: 175, t: 0, ready: true },
    { x: 640, y: 1010, t: 0, ready: true },
  ];
  updateSupply();
  buildUI();
  updateHUD(1);
  syncUI(1);
  if (mode === 'defense') toast('先把兵站和沙袋立起来，再想炮塔');
  if (mode === 'cmd') toast('左键拖框选兵，右键下令');
  if (mode === 'sandbox') toast('无限资源，按 T 刷兵');
}

function buildUI() {
  const box = $('build');
  box.innerHTML = '';
  for (const id of BT_ORDER) {
    const d = BT[id];
    const el = document.createElement('div');
    el.className = 'bcard';
    el.dataset.id = id;
    const lock = unlocked(id) ? '' : ' 🔒';
    el.innerHTML = '<b>' + d.key + ' · ' + d.name + lock + '</b><i>' + (d.locked && !unlocked(id) ? '未解锁' : (G.mode === 'sandbox' ? '免费 · ' + d.desc : costOf(id) + ' 物资 · ' + d.desc)) + '</i>';
    el.addEventListener('click', () => {
      if (!G.running || G.over || G.paused) return;
      if (!unlocked(id)) { toast('还没解锁，打完这一波选升级'); return; }
      G.buildKey = G.buildKey === id ? null : id;
      G.targeting = null;
      syncUI(1);
    });
    box.appendChild(el);
  }
  // 造车
  if (G.mode === 'sandbox' || G.upgrades.has('upgrade_car')) {
    const el = document.createElement('div');
    el.className = 'bcard';
    el.dataset.id = 'car';
    el.innerHTML = '<b>越野车</b><i>' + (G.mode === 'sandbox' ? '免费' : '60 物资 + 15 燃料') + '</i>';
    el.addEventListener('click', () => {
      if (!G.running || G.paused) return;
      G.buildKey = null;
      G.buildCarMode = true;
      toast('选择空地停放越野车');
    });
    box.appendChild(el);
  }
  // 技能
  const sk = $('skills');
  sk.innerHTML = '';
  for (const s of SKILLS) {
    const el = document.createElement('div');
    el.className = 'scard';
    el.dataset.id = s.id; el.dataset.cp = s.cp;
    el.innerHTML = '<b>' + s.key + ' · ' + s.name + '</b><i>' + s.cp + ' 点 · ' + s.desc + '</i>';
    el.addEventListener('click', () => { if (!G.paused) useSkill(s); });
    sk.appendChild(el);
  }
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 't' && G.mode === 'sandbox' && G.running && !G.paused) spawnSandboxWave();
});

// ---------------- 主循环 ----------------
requestAnimationFrame(frame);
cam.x = clamp(player.x - W / (2 * zoom), 0, Math.max(0, WORLD.w - W / zoom));
cam.y = clamp(player.y - H / (2 * zoom), 0, Math.max(0, WORLD.h - H / zoom));
renderMenu();
})();
