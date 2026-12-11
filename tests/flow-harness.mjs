// Runs a single-file game's real runtime script in Node: real three.js maths/geometry/materials,
// with the WebGL renderer, DOM, canvas-2D, audio and clock replaced by small stand-ins.
// It drives the actual state machine through pointer events and frames; it does not judge pixels.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function findThree() {
  const c = [process.env.THREE_MODULE, fileURLToPath(new URL('../node_modules/three/build/three.module.js', import.meta.url))];
  return c.find(p => p && existsSync(p)) || null;
}

function anything(special = {}) {            // absorbs any call / property (audio graph, 2D context)
  const store = Object.assign(function () {}, special);
  return new Proxy(store, {
    get(t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (!(k in t) || k === 'name' || k === 'length') t[k] = anything(); return t[k]; },
    set(t, k, v) { t[k] = v; return true; },
    apply() { return anything(); },
    construct() { return anything(); },
  });
}
const ctx2d = canvas => anything({
  canvas,
  measureText: s => ({ width: String(s).length * 10 }),
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  createRadialGradient: () => ({ addColorStop() {} }),
  createLinearGradient: () => ({ addColorStop() {} }),
});

class El {
  constructor(tag, id = '') {
    this.tagName = tag.toUpperCase(); this.id = id; this.style = {}; this.dataset = {}; this.children = []; this.hidden = false;
    this.textContent = ''; this.innerHTML = ''; this.className = ''; this.width = 300; this.height = 150; this._h = {}; this._cls = new Set();
    this.clientWidth = 390; this.clientHeight = 780; this.offsetWidth = 0;
    this.classList = { add: c => this._cls.add(c), remove: c => this._cls.delete(c), contains: c => this._cls.has(c) };
  }
  addEventListener(t, f) { (this._h[t] ??= []).push(f); }
  fire(type, ev = {}) { ev.type = type; ev.target = ev.target || this; ev.preventDefault ??= () => {}; for (const f of this._h[type] || []) f(ev); }
  tap() { if (!this.onclick) throw new Error('no click handler on #' + this.id); this.onclick({ target: this }); }
  setPointerCapture() {} getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  getContext() { return this._ctx ??= ctx2d(this); }
  toDataURL() { return 'data:image/png;base64,AAAA'; } toBlob(cb) { cb(new Blob(['x'])); }
  append(...c) { this.children.push(...c); } prepend(...c) { this.children.unshift(...c); }
  remove() {} select() {} click() {}
  querySelector(sel) { return this.children.find(c => c.tagName === sel.toUpperCase()) || null; }
}

export async function boot(page, { lang = 'zh-CN', storage = {} } = {}) {
  const threePath = findThree();
  if (!threePath) return null;
  const REAL = await import(pathToFileURL(threePath).href);
  const html = readFileSync(new URL(page, import.meta.url), 'utf8');
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/await import\(u\)/, 'await __importThree(u)');

  // --- DOM built from the page's own markup, so a selector that matches nothing throws ---
  const byId = new Map(), i18nEls = [], body = html.slice(html.indexOf('<body'), html.indexOf('<script type="module">'));
  for (const m of body.matchAll(/<(\w+)\b([^>]*)>/g)) {
    const id = (m[2].match(/\bid="([^"]+)"/) || [])[1], key = (m[2].match(/data-i18n="([^"]+)"/) || [])[1];
    if (!id && !key) continue;
    const el = new El(m[1], id); if (key) { el.dataset.i18n = key; i18nEls.push(el); }
    if (/\shidden\b/.test(m[2])) el.hidden = true;
    for (const c of ((m[2].match(/class="([^"]+)"/) || [])[1] || '').split(/\s+/).filter(Boolean)) el._cls.add(c);
    if (id) { byId.set(id, el); const kids = body.slice(m.index).match(/^<[^>]+>((?:<i><\/i>)+)/); if (kids) el._kids = kids[1].match(/<i>/g).map(() => new El('i')); }
  }
  const winH = {}, docH = {};
  const document = {
    documentElement: new El('html'), body: new El('body'),
    querySelector(sel) { const el = byId.get(sel.replace(/^#/, '')); if (!sel.startsWith('#') || !el) throw new Error('selector matches nothing: ' + sel); return el; },
    querySelectorAll(sel) {
      if (sel === '[data-i18n]') return i18nEls;
      const m = sel.match(/^#(\w+) (\w+)$/); if (m && byId.get(m[1])?._kids) return byId.get(m[1])._kids;
      throw new Error('selector matches nothing: ' + sel);
    },
    createElement: tag => new El(tag), addEventListener(t, f) { (docH[t] ??= []).push(f); }, execCommand() {},
  };

  // --- clock, frames, timers ---
  let now = 1000, raf = [], timers = [], tid = 0;
  const errors = [];
  const env = {
    window: { devicePixelRatio: 2, AudioContext: function () { return anything({ currentTime: 0, sampleRate: 8000, state: 'running', createBuffer: () => ({ getChannelData: () => new Float32Array(16) }) }); } },
    document,
    navigator: { languages: [lang], language: lang, vibrate() {}, clipboard: { writeText: async () => {} } },
    localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
    location: { search: '', protocol: 'http:', host: 'play.test', pathname: '/' + page.split('/').slice(-2, -1)[0] + '/', href: 'http://play.test/' },
    performance: { now: () => now },
    requestAnimationFrame: f => { raf.push(f); return raf.length; },
    matchMedia: () => ({ matches: false }),
    addEventListener(t, f) { (winH[t] ??= []).push(f); },
    setTimeout: (f, ms = 0) => { timers.push({ id: ++tid, at: now + ms, f }); return tid; },
    clearTimeout: id => { timers = timers.filter(t => t.id !== id); },
  };

  // --- three.js: everything real except the two classes that need a GPU ---
  const stats = { frames: 0, clipped: 0, caps: 0, meshes: 0, problems: [] };
  class FakeRenderer {
    constructor(o) { this.domElement = o.canvas; this.calls = []; }
    setPixelRatio() {} setSize(w, h) { this.size = [w, h]; } clearStencil() { stats.stencilClears = (stats.stencilClears || 0) + 1; }
    render(scene, camera) {
      scene.updateMatrixWorld(); if (!camera.parent) camera.updateMatrixWorld();
      stats.frames++; stats.clipped = stats.caps = stats.meshes = 0; stats.lastCamera = camera;
      const finite = v => Number.isFinite(v);
      if (!camera.matrixWorld.elements.every(finite)) stats.problems.push('camera matrix NaN');
      scene.traverseVisible(o => {
        if (!o.isMesh && !o.isPoints) return;
        stats.meshes++;
        const pos = o.geometry?.attributes?.position;
        if (!pos || !pos.count) stats.problems.push('drawable without vertices');
        else for (let i = 0; i < Math.min(pos.array.length, 3000); i++) if (!finite(pos.array[i])) { stats.problems.push('NaN vertex'); break; }
        if (!o.matrixWorld.elements.every(finite)) stats.problems.push('NaN transform');
        const m = o.material;
        if (!m || !m.isMaterial) stats.problems.push('drawable without material');
        for (const p of m?.clippingPlanes || []) { stats.clipped++; if (![p.normal.x, p.normal.y, p.normal.z, p.constant].every(finite) || Math.abs(p.normal.length() - 1) > 1e-3) stats.problems.push('bad clipping plane'); }
        if (m?.stencilFunc === REAL.NotEqualStencilFunc) stats.caps++;
        if (o.isMesh) o.onAfterRender(this, scene, camera, o.geometry, m, null);
      });
    }
  }
  class FakePMREM { fromScene() { return { texture: new REAL.Texture() }; } dispose() {} }
  const T = Object.assign({}, REAL, { WebGLRenderer: FakeRenderer, PMREMGenerator: FakePMREM });
  env.__importThree = async () => T;

  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  await new AsyncFunction(...Object.keys(env), script)(...Object.values(env));

  const flush = () => new Promise(r => setImmediate(r));
  async function step(ms) {                                  // advance the clock in 60 fps frames
    const end = now + ms;
    while (now < end) {
      now += 1000 / 60;
      const due = timers.filter(t => t.at <= now); timers = timers.filter(t => t.at > now);
      for (const t of due) t.f();
      await flush();
      const q = raf; raf = []; for (const f of q) f(now);
      await flush();
    }
  }
  const $ = id => document.querySelector('#' + id);
  const ptr = (el, type, x, y, id = 1) => el.fire(type, { pointerId: id, clientX: x, clientY: y });
  return { $, step, ptr, stats, storage, document, win: (t, ev) => (winH[t] || []).forEach(f => f(ev)), errors, THREE: REAL };
}
