'use strict';
// ---------------------------------------------------------------------------
// 可选加速：用 Rust/WASM 构建区块网格（opaque/trans 顶点缓冲）。
// 加载失败或校验不通过时自动回退到 mesher.js 的纯 JS 实现。
// 依赖全局：BLOCKS、SH_*、T()、FLOWER_IDS、ANIM_FRAMES（mesher.js）
// ---------------------------------------------------------------------------
window.MeshWasm = (function () {
  const PAD = 5832, TINTS_N = 1944, TABLE = 256 * 64, ANIMS = 1024;
  const VSTRIDE = 32;
  let ex = null, mem = null;
  let state = 'init'; // init | loading | ready | off
  let lastError = '';

  function view(ptr, len) { return new Uint8Array(mem.buffer, ptr, len); }

  function tintKind(t) {
    switch (t) {
      case 'grass': return 1;
      case 'foliage': return 2;
      case 'birch': return 3;
      case 'spruce': return 4;
      case 'water': return 5;
      default: return 0;
    }
  }
  function boxKind(id) {
    switch (id) {
      case 34: return 1;   // snow
      case 52: return 2;   // chest
      case 63: return 8;   // farmland
      case 68: return 5;   // ladder
      case 69: return 6;   // door
      case 112: return 7;  // trapdoor
      case 57: case 58: case 59: case 113: case 116: return 3; // slab
      case 60: case 61: case 62: case 114: case 115: return 4; // stairs
      default: return 0;
    }
  }

  // 方块元数据表：每 id 64 字节，布局与 Rust 端约定一致
  function buildTable() {
    const t = new Uint8Array(TABLE);
    const texFnIds = [];
    for (let id = 0; id < 256; id++) {
      const b = BLOCKS[id];
      if (!b) continue;
      const o = id * 64;
      t[o] = b.shape;
      t[o + 1] = b.render === 'translucent' ? 2 : (b.render === 'cutout' ? 1 : 0);
      t[o + 2] = b.opaque ? 1 : 0;
      let flags = 0;
      if (b.cullSame) flags |= 1;
      if (b.key === 'short_grass' || b.key === 'fern' || FLOWER_IDS.indexOf(id) >= 0) flags |= 2;
      t[o + 3] = flags;
      t[o + 4] = b.axis ? 1 : 0;
      t[o + 5] = tintKind(b.tint);

      // texFn 变体
      let variant = 0;
      const args = [0, 0, 0, 0, 0, 0, 0, 0];
      if (id === 2) {
        variant = 2; args[0] = T('grass_block_snow');
      } else if (id === 64) {
        variant = 3;
        for (let i = 0; i < 8; i++) args[i] = T('wheat_stage' + i);
      } else if (id === 69) {
        variant = 6; args[0] = T('oak_door_bottom'); args[1] = T('oak_door_top');
      } else if (id === 63) {
        variant = 5; args[0] = T('farmland'); args[1] = T('farmland_moist');
      } else if (b.texFront) {
        variant = 4; args[0] = b.texFront; args[1] = b.texFrontOn || 0;
      } else if (b.texFn) {
        variant = 1; // 原木 / 干草等轴向纹理
        texFnIds.push(id);
      }
      t[o + 6] = variant;
      t[o + 7] = boxKind(id);
      for (let f = 0; f < 6; f++) {
        const tx = b.tex[f] | 0, ov = b.overlay[f] | 0;
        t[o + 8 + f * 2] = tx & 255; t[o + 9 + f * 2] = tx >> 8;
        t[o + 20 + f * 2] = ov & 255; t[o + 21 + f * 2] = ov >> 8;
      }
      for (let i = 0; i < 8; i++) {
        const a = args[i] | 0;
        t[o + 32 + i * 2] = a & 255; t[o + 33 + i * 2] = a >> 8;
      }
    }
    if (texFnIds.length) console.info('[MeshWasm] texFn 轴向变体:', texFnIds.join(','));
    view(ex.mem_table(), TABLE).set(t);
  }

  async function load() {
    if (state !== 'init') return;
    state = 'loading';
    try {
      const url = new URL('js/opusmc_mesher.wasm', document.baseURI);
      const res = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      const inst = await WebAssembly.instantiate(buf, {});
      ex = inst.instance.exports;
      mem = ex.memory;
      buildTable();
      state = 'ready';
      console.info('[MeshWasm] Rust 网格构建已启用', (buf.byteLength / 1024).toFixed(1) + 'KB');
    } catch (e) {
      lastError = (e && e.message) || String(e);
      console.warn('[MeshWasm] 未启用，使用纯 JS:', lastError);
      state = 'off';
    }
  }

  function run(ids, metas, lights, tints, ox, oy, oz) {
    if (state !== 'ready') return null;
    view(ex.mem_ids(), PAD).set(ids);
    view(ex.mem_metas(), PAD).set(metas);
    view(ex.mem_lights(), PAD).set(lights);
    view(ex.mem_tints(), TINTS_N).set(tints);
    if (window.ANIM_FRAMES) view(ex.mem_anims(), ANIMS).set(ANIM_FRAMES);
    ex.set_origin(ox | 0, oy | 0, oz | 0);
    if (ex.mesh() !== 0) return null;
    const nO = ex.out_opq_len() | 0, nT = ex.out_tr_len() | 0, nS = ex.out_skip_len() | 0;
    const opaque = nO ? view(ex.out_opq_ptr(), nO).slice() : null;
    const trans = nT ? view(ex.out_tr_ptr(), nT).slice() : null;
    const skipped = [];
    if (nS) {
      const sv = view(ex.out_skip_ptr(), nS);
      for (let i = 0; i < nS; i += 4) skipped.push([sv[i], sv[i + 1], sv[i + 2], sv[i + 3]]);
    }
    return { opaque, trans, skipped };
  }

  function stats() {
    return { state, error: lastError, size: ex ? ex.memory.buffer.byteLength : 0 };
  }

  if (location.protocol !== 'file:') load();

  return { run, load, stats, VSTRIDE, get ready() { return state === 'ready'; } };
})();
