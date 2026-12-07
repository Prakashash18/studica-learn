// Studica Sensor Lab: shared shell (YAML, 3D scene, scope, topic echo).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

export { THREE };
export const SIMS = [];
export function register(sim) { SIMS.push(sim); }

export const C = {
  bg: 0x0a1118, grid: 0x22323f, accent: 0x3ddc97, blue: 0x4fb3ff, warn: 0xffb547, bad: 0xff6b6b,
  pink: 0xff7ad9, yellow: 0xffe066, body: 0x2b3d4f, dark: 0x16202a, white: 0xe8eef4, pcb: 0x1d6b4a,
};
const css = { accent: '#3ddc97', blue: '#4fb3ff', warn: '#ffb547', bad: '#ff6b6b', pink: '#ff7ad9', yellow: '#ffe066', muted: '#93a4b5', line: '#22323f', text: '#e8eef4' };
export { css };

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rad = d => d * Math.PI / 180;
export const deg = r => r * 180 / Math.PI;
export function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
export const f = (v, n = 3) => (Number.isFinite(v) ? v.toFixed(n) : (v > 0 ? '.inf' : (v < 0 ? '-.inf' : '.nan')));

/* ============================== YAML ============================== */
function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === q) q = null; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i);
  }
  return s;
}
function scalar(v) {
  v = v.trim();
  if (v.startsWith('[')) {
    if (!v.endsWith(']')) return { __bad: 'list is missing its closing ]' };
    const inner = v.slice(1, -1).trim();
    return inner ? inner.split(',').map(x => scalar(x)) : [];
  }
  if ((v.startsWith('"') && v.endsWith('"') && v.length > 1) || (v.startsWith("'") && v.endsWith("'") && v.length > 1)) return v.slice(1, -1);
  if (v.startsWith('"') || v.startsWith("'")) return { __bad: 'string is missing its closing quote' };
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === 'true';
  if (/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(v)) return parseFloat(v);
  return v;
}
export function parseYaml(text) {
  const errors = [], root = {}, lineOf = {};
  const stack = [{ indent: -1, obj: root, path: '' }];
  text.split('\n').forEach((raw, i) => {
    const lead = raw.match(/^\s*/)[0];
    const noC = stripComment(raw);
    if (!noC.trim()) return;
    if (lead.includes('\t')) { errors.push({ line: i + 1, msg: 'tab used for indentation. YAML only accepts spaces' }); return; }
    const indent = noC.match(/^ */)[0].length, body = noC.trim();
    const m = body.match(/^([A-Za-z0-9_\-./]+)\s*:(?:\s+(.*))?$/);
    if (!m) {
      const hint = /^[A-Za-z0-9_\-./]+:\S/.test(body) ? ' (put a space after the colon)' : (body.includes(':') ? '' : ' (missing colon)');
      errors.push({ line: i + 1, msg: `expected "key: value" but found "${body}"${hint}` }); return;
    }
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent.childIndent === undefined) parent.childIndent = indent;
    else if (indent !== parent.childIndent) {
      errors.push({ line: i + 1, msg: `"${m[1]}" is indented ${indent} spaces but its neighbours use ${parent.childIndent}. Lines at the same level must line up` });
      return;
    }
    const path = parent.path ? parent.path + '.' + m[1] : m[1];
    lineOf[path] = i;
    if (m[2] === undefined || m[2].trim() === '') {
      const o = {}; parent.obj[m[1]] = o; stack.push({ indent, obj: o, path });
    } else {
      const val = scalar(m[2]);
      if (val && val.__bad) { errors.push({ line: i + 1, msg: `${m[1]}: ${val.__bad}` }); return; }
      parent.obj[m[1]] = val;
    }
  });
  return { data: root, errors, lineOf };
}
function fmtVal(v, wasQuoted) {
  if (Array.isArray(v)) return '[' + v.map(x => typeof x === 'string' ? `"${x}"` : x).join(', ') + ']';
  if (typeof v === 'string') return wasQuoted ? `"${v}"` : v;
  return String(v);
}
export function setYamlValue(text, lineOf, path, v) {
  const idx = lineOf[path]; if (idx === undefined) return null;
  const lines = text.split('\n'), raw = lines[idx];
  const code = stripComment(raw), comment = raw.slice(code.length);
  const m = code.match(/^(\s*[A-Za-z0-9_\-./]+\s*:\s*)(.*?)(\s*)$/); if (!m) return null;
  const wasQuoted = /^["']/.test(m[2]);
  lines[idx] = m[1] + fmtVal(v, wasQuoted || (typeof v === 'string' && !/^[A-Za-z0-9_\-./]+$/.test(v))) + (comment ? m[3] + comment : '');
  return lines.join('\n');
}
const dig = (o, path) => path.split('.').reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o);

/* ============================== 3D helpers ============================== */
export const H = {
  mat(color, o = {}) { return new THREE.MeshStandardMaterial({ color, roughness: .6, metalness: .1, ...o }); },
  box(w, h, d, color, o) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), H.mat(color, o)); },
  cyl(r, h, color, o, seg = 32, r2) { return new THREE.Mesh(new THREE.CylinderGeometry(r2 ?? r, r, h, seg), H.mat(color, o)); },
  sphere(r, color, o) { return new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), H.mat(color, o)); },
  glow(color, opacity = .25) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }); },
  line(pts, color, o = {}) {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(...p)));
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: o.opacity ?? 1 }));
  },
  label(text, color = '#e8eef4', scale = 1) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    g.font = '700 44px Nunito, sans-serif';
    cv.width = Math.ceil(g.measureText(text).width) + 28; cv.height = 64;
    g.font = '700 44px Nunito, sans-serif'; g.fillStyle = 'rgba(10,17,24,.72)';
    g.beginPath(); g.roundRect(0, 0, cv.width, cv.height, 14); g.fill();
    g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 14, 34);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(cv.width / 64 * .16 * scale, .16 * scale, 1); sp.renderOrder = 10;
    return sp;
  },
  floor(size = 6, y = 0, div = 12) {
    const g = new THREE.Group();
    const grid = new THREE.GridHelper(size, div, C.grid, C.grid); grid.position.y = y + .001; g.add(grid);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0x0e1620, roughness: 1 }));
    p.rotation.x = -Math.PI / 2; p.position.y = y; g.add(p);
    return g;
  },
  // a small VMX-ish controller block, used for context in several scenes
  vmx(s = 1) {
    const g = new THREE.Group();
    const b = H.box(.9 * s, .22 * s, .6 * s, 0x20303f); g.add(b);
    const top = H.box(.8 * s, .02 * s, .5 * s, C.pcb); top.position.y = .12 * s; g.add(top);
    for (let i = 0; i < 6; i++) { const p = H.box(.07 * s, .05 * s, .07 * s, 0x111922); p.position.set((-.3 + i * .12) * s, .15 * s, .18 * s); g.add(p); }
    return g;
  },
  setLine(line, pts) {
    const a = line.geometry.attributes.position;
    for (let i = 0; i < pts.length; i++) a.setXYZ(i, pts[i][0], pts[i][1], pts[i][2]);
    a.needsUpdate = true; line.geometry.setDrawRange(0, pts.length);
  },
};

/* ray casting used by the multi-zone / depth / lidar sims */
export function ray3(o, d, prims) {
  let best = Infinity, id = -1;
  prims.forEach((p, i) => {
    let t = Infinity;
    if (p.type === 'plane') { // n·x = k
      const dn = d[0] * p.n[0] + d[1] * p.n[1] + d[2] * p.n[2];
      if (Math.abs(dn) > 1e-6) { const tt = (p.k - (o[0] * p.n[0] + o[1] * p.n[1] + o[2] * p.n[2])) / dn; if (tt > 1e-4) t = tt; }
    } else if (p.type === 'sphere') {
      const oc = [o[0] - p.c[0], o[1] - p.c[1], o[2] - p.c[2]];
      const b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2], c = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - p.r * p.r, disc = b * b - c;
      if (disc >= 0) { const tt = -b - Math.sqrt(disc); if (tt > 1e-4) t = tt; }
    } else if (p.type === 'box') {
      let t0 = -Infinity, t1 = Infinity;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(d[a]) < 1e-9) { if (o[a] < p.min[a] || o[a] > p.max[a]) { t0 = Infinity; break; } continue; }
        let ta = (p.min[a] - o[a]) / d[a], tb = (p.max[a] - o[a]) / d[a]; if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (t0 <= t1 && t0 > 1e-4) t = t0;
    }
    if (t < best) { best = t; id = i; }
  });
  return { t: best, id };
}
export function ray2(ox, oy, a, segs, circles) {
  const dx = Math.cos(a), dy = Math.sin(a); let best = Infinity;
  for (const s of segs) {
    const ex = s[2] - s[0], ey = s[3] - s[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((s[0] - ox) * ey - (s[1] - oy) * ex) / den, u = ((s[0] - ox) * dy - (s[1] - oy) * dx) / den;
    if (t > 1e-4 && u >= 0 && u <= 1 && t < best) best = t;
  }
  for (const c of circles) {
    const fx = ox - c[0], fy = oy - c[1], b = fx * dx + fy * dy, cc = fx * fx + fy * fy - c[2] * c[2], disc = b * b - cc;
    if (disc >= 0) { const t = -b - Math.sqrt(disc); if (t > 1e-4 && t < best) best = t; }
  }
  return best;
}
export function turbo(t) { // compact warm→cool depth colour map, t in 0..1 (0 = near)
  t = clamp(t, 0, 1);
  const r = clamp(1.6 - 2.4 * t, 0, 1), g = clamp(1.2 - Math.abs(t - .45) * 2.6, 0, 1), b = clamp(2.4 * t - .7, 0, 1);
  return [r, g, b];
}

/* ============================== Scope ============================== */
class Scope {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.buf = []; this.key = ''; this.resize(); }
  resize() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(200, r.width); this.h = Math.max(120, r.height);
    this.cv.width = this.w * dpr; this.cv.height = this.h * dpr; this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  reset() { this.buf = []; }
  clear() { const g = this.g; g.fillStyle = '#070c11'; g.fillRect(0, 0, this.w, this.h); g.lineWidth = 1; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; }
  text(s, x, y, color = css.muted, font = '700 11px "JetBrains Mono", monospace', align = 'left') { const g = this.g; g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); g.textAlign = 'left'; }
  notes(lines) { lines.forEach((s, i) => this.text(s, this.w - 10, 16 + i * 15, i ? css.muted : css.yellow, undefined, 'right')); }
  // rolling strip chart: traces [{name,color,v,min,max,digital,label}]
  roll(t, traces, span = 6, foot = '') {
    this.buf.push({ t, v: traces.map(x => x.v) });
    while (this.buf.length && this.buf[0].t < t - span) this.buf.shift();
    this.clear(); const g = this.g, L = 96, R = 10, n = traces.length, lh = (this.h - 22) / n;
    traces.forEach((tr, k) => {
      const y0 = 6 + k * lh, hh = lh - 12;
      g.strokeStyle = css.line; g.strokeRect(L, y0, this.w - L - R, hh);
      if (tr.min < 0 && tr.max > 0) { const yz = y0 + hh * (tr.max / (tr.max - tr.min)); g.setLineDash([3, 4]); g.beginPath(); g.moveTo(L, yz); g.lineTo(this.w - R, yz); g.stroke(); g.setLineDash([]); }
      this.text(tr.name, 8, y0 + 13, tr.color, '700 11.5px "JetBrains Mono", monospace');
      if (tr.label !== undefined) this.text(tr.label, 8, y0 + 28, css.text);
      g.strokeStyle = tr.color; g.lineWidth = 2; g.beginPath();
      let prevY = null;
      this.buf.forEach((s, i) => {
        const x = L + (this.w - L - R) * (1 - (t - s.t) / span);
        const y = y0 + hh - hh * clamp((s.v[k] - tr.min) / (tr.max - tr.min), 0, 1);
        if (i === 0) g.moveTo(x, y); else { if (tr.digital && prevY !== null) g.lineTo(x, prevY); g.lineTo(x, y); }
        prevY = y;
      });
      g.stroke(); g.lineWidth = 1;
    });
    this.text(`last ${span} s  →  now`, this.w - R, this.h - 5, css.muted, undefined, 'right');
    if (foot) this.text(foot, 8, this.h - 5, css.yellow);
  }
  // timing diagram: lanes [{name,color,fn(t)->0..1,label}], span in seconds
  wave(lanes, span, fmt, marks = [], top = 0) {
    this.clear(); const g = this.g, L = 96, R = 10, n = lanes.length, lh = (this.h - 26 - top) / n, W = this.w - L - R;
    lanes.forEach((ln, k) => {
      const y0 = 8 + top + k * lh, hh = lh - 16;
      this.text(ln.name, 8, y0 + 13, ln.color, '700 11.5px "JetBrains Mono", monospace');
      if (ln.label) this.text(ln.label, 8, y0 + 28, css.text);
      g.strokeStyle = css.line; g.beginPath(); g.moveTo(L, y0 + hh); g.lineTo(L + W, y0 + hh); g.stroke();
      g.strokeStyle = ln.color; g.lineWidth = 2; g.beginPath();
      let py = null;
      for (let x = 0; x <= W; x++) {
        const y = y0 + hh - hh * clamp(ln.fn(span * x / W), 0, 1);
        if (x === 0) g.moveTo(L + x, y); else { if (ln.step && py !== null && py !== y) g.lineTo(L + x, py); g.lineTo(L + x, y); }
        py = y;
      }
      g.stroke(); g.lineWidth = 1;
    });
    g.setLineDash([4, 4]);
    marks.forEach((m, i) => { if (m.t < 0 || m.t > span) return; const x = L + W * m.t / span; g.strokeStyle = m.color || css.muted; g.beginPath(); g.moveTo(x, 6 + top); g.lineTo(x, this.h - 22); g.stroke(); g.font = '700 11px "JetBrains Mono", monospace'; const tw = g.measureText(m.label).width; this.text(m.label, clamp(x + 5, L, this.w - tw - 8), 20 + top + i * 15, m.color || css.muted); });
    g.setLineDash([]);
    for (let i = 0; i <= 4; i++) this.text(fmt(span * i / 4), L + W * i / 4, this.h - 6, css.muted, undefined, i === 4 ? 'right' : (i ? 'center' : 'left'));
  }
  // y = fn(x) curve with a marker
  curve(o) {
    this.clear(); const g = this.g, L = 46, R = 14, T = 12, B = 28, W = this.w - L - R, Hh = this.h - T - B;
    const X = x => L + W * (x - o.x0) / (o.x1 - o.x0), Y = y => T + Hh - Hh * clamp((y - o.y0) / (o.y1 - o.y0), 0, 1);
    g.strokeStyle = css.line; g.strokeRect(L, T, W, Hh);
    (o.bands || []).forEach(b => { g.fillStyle = b.color; g.fillRect(X(b.a), T, X(b.b) - X(b.a), Hh); this.text(b.label, X(b.a) + 4, T + 12, css.muted, '700 10px "JetBrains Mono", monospace'); });
    g.strokeStyle = o.color || css.accent; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= W; i++) { const x = o.x0 + (o.x1 - o.x0) * i / W, y = Y(o.fn(x)); i ? g.lineTo(L + i, y) : g.moveTo(L + i, y); }
    g.stroke(); g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      this.text((o.x0 + (o.x1 - o.x0) * i / 4).toFixed(o.xd ?? 1), L + W * i / 4, this.h - 12, css.muted, undefined, 'center');
      this.text((o.y0 + (o.y1 - o.y0) * i / 4).toFixed(o.yd ?? 1), L - 5, T + Hh - Hh * i / 4 + 4, css.muted, undefined, 'right');
    }
    this.text(o.xl, L + W, this.h - 1, css.muted, undefined, 'right'); this.text(o.yl, L + 6, T + Hh - 6, css.muted);
    (o.marks || []).forEach(m => {
      const x = X(clamp(m.x, o.x0, o.x1)), y = Y(m.y);
      g.setLineDash([3, 4]); g.strokeStyle = m.color; g.beginPath(); g.moveTo(x, T + Hh); g.lineTo(x, y); g.lineTo(L, y); g.stroke(); g.setLineDash([]);
      g.fillStyle = m.color; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
      if (m.label) this.text(m.label, clamp(x + 8, L, this.w - 150), clamp(y - 8, T + 12, T + Hh), m.color);
    });
    if (o.notes) this.notes(o.notes);
  }
  bars(items, notes) {
    this.clear(); const g = this.g, L = 14, R = 14, T = notes ? 40 : 14, B = 26, n = items.length, bw = (this.w - L - R) / n;
    items.forEach((it, i) => {
      const hh = (this.h - T - B) * clamp((it.v - (it.min || 0)) / (it.max - (it.min || 0)), 0, 1), x = L + i * bw + bw * .18;
      g.fillStyle = '#121c26'; g.fillRect(x, T, bw * .64, this.h - T - B);
      g.fillStyle = it.color; g.fillRect(x, this.h - B - hh, bw * .64, hh);
      this.text(it.name, x + bw * .32, this.h - 9, css.muted, undefined, 'center');
      this.text(it.label, x + bw * .32, Math.max(T + 12, this.h - B - hh - 5), css.text, undefined, 'center');
    });
    if (notes) notes.forEach((s, i) => this.text(s, 14, 16 + i * 15, i ? css.muted : css.yellow));
  }
  // heat-map grid; cell(r,c) -> {rgb:[r,g,b], label}
  grid(rows, cols, cell, notes) {
    this.clear(); const g = this.g, size = Math.min((this.h - 16) / rows, (this.w * .55) / cols), x0 = 12, y0 = (this.h - size * rows) / 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const k = cell(r, c); g.fillStyle = `rgb(${k.rgb.map(v => Math.round(v * 255)).join(',')})`;
      g.fillRect(x0 + c * size, y0 + r * size, size - 1, size - 1);
      if (k.label && size > 26) this.text(k.label, x0 + c * size + size / 2, y0 + r * size + size / 2 + 4, '#05090d', `700 ${size > 40 ? 11 : 9}px "JetBrains Mono", monospace`, 'center');
    }
    if (notes) notes.forEach((s, i) => this.text(s, x0 + cols * size + 14, 22 + i * 16, i ? css.muted : css.yellow));
  }
}

/* ============================== App ============================== */
const $ = id => document.getElementById(id);
let renderer, scene, camera, controls, scope, cur = null, ctx = null, tPrev = 0, echoAcc = 0, selTopic = 0, hzCount = 0, hzT = 0;
const saved = {}; // per-sim yaml + world, kept while the page is open

function initScene() {
  const host = $('view');
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(C.bg);
  host.prepend(renderer.domElement);
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(C.bg, 9, 22);
  camera = new THREE.PerspectiveCamera(45, 1, .01, 100);
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b1118, 1.5));
  const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(3, 6, 4); scene.add(d);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = .1; controls.maxPolarAngle = Math.PI * .495;
  const fit = () => { const r = host.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); scope.resize(); };
  new ResizeObserver(fit).observe(host); window.addEventListener('resize', fit);
  fit();
}

function buildNav() {
  const nav = $('nav'); let grp = '';
  SIMS.forEach(s => {
    if (s.group !== grp) { grp = s.group; const d = document.createElement('div'); d.className = 'grp'; d.textContent = grp; nav.append(d); }
    const b = document.createElement('button'); b.dataset.id = s.id;
    b.innerHTML = `<i>${s.icon}</i>${s.name}${s.external ? '<small>ext</small>' : ''}`;
    b.onclick = () => { location.hash = s.id; };
    nav.append(b);
  });
}

function disposeGroup(g) {
  g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); } });
  scene.remove(g);
}

function select(id) {
  const sim = SIMS.find(s => s.id === id) || SIMS[0];
  if (cur && ctx) { saved[cur.id] = { yaml: $('yaml').value, w: ctx.w }; disposeGroup(ctx.group); }
  cur = sim; selTopic = 0; scope.reset(); $('topicList').dataset.sig = '';
  document.querySelectorAll('#nav button').forEach(b => { b.classList.toggle('on', b.dataset.id === sim.id); if (b.dataset.id === sim.id) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  const keep = saved[sim.id];
  const w = keep ? keep.w : Object.fromEntries((sim.world || []).filter(c => c.k).map(c => [c.k, c.v]));
  ctx = {
    THREE, H, sim, w, o: {}, group: new THREE.Group(), scope, camera, controls, t: 0, dt: 0,
    data: {}, cfg: {}, inst: {}, name: '', running: false,
    p(key, def) { const v = dig(this.inst, key); return v === undefined ? def : v; },
    c(key, def) { const v = dig(this.cfg, key); return v === undefined ? def : v; },
    readout(s) { $('readout').textContent = s; },
  };
  scene.add(ctx.group);
  $('head').innerHTML = `<h2>${sim.icon} ${sim.name} <span class="tag ${sim.external ? 'ext' : ''}">${sim.tagline}</span></h2>
    <p>${sim.what}</p>`;
  $('tryList').innerHTML = sim.tryThis.map(x => `<li>${x}</li>`).join('');
  $('scopeT').textContent = sim.scopeTitle || '';
  $('yaml').value = keep ? keep.yaml : sim.yaml;
  $('yaml').style.height = Math.min(430, 26 + $('yaml').value.split('\n').length * 19.5) + 'px';
  $('readout').textContent = '';
  const cam = sim.camera || { pos: [2.2, 1.6, 2.6], target: [0, .3, 0] };
  camera.position.set(...cam.pos); controls.target.set(...cam.target); controls.update();
  sim.build(ctx);
  buildWorld(); buildKnobs(); applyYaml(false);
}

/* ---------- world controls ---------- */
function buildWorld() {
  const host = $('world'); host.innerHTML = ''; ctx.worldSync = [];
  const list = cur.world || [];
  const wrap = document.createElement('div'); if (list.filter(c => c.type !== 'pads').length > 3) wrap.className = 'two'; host.append(wrap);
  list.forEach(c => {
    const row = document.createElement('div'); row.className = 'ctl';
    const lab = document.createElement('label'); lab.textContent = c.label; row.append(lab);
    const type = c.type || 'range';
    if (type === 'range') {
      const val = document.createElement('span'); val.className = 'val';
      const inp = document.createElement('input'); inp.type = 'range'; inp.setAttribute('aria-label', c.label);
      const apply = () => {
        const d = c.dyn ? c.dyn(ctx) : c;
        inp.min = d.min; inp.max = d.max; inp.step = d.step ?? c.step ?? 1;
        ctx.w[c.k] = clamp(ctx.w[c.k], +inp.min, +inp.max); inp.value = ctx.w[c.k];
        if (d.label) lab.textContent = d.label;
        val.textContent = (c.fmt ? c.fmt(ctx.w[c.k], ctx) : ctx.w[c.k]) + (d.unit ?? c.unit ? ' ' + (d.unit ?? c.unit) : '');
      };
      inp.oninput = () => { ctx.w[c.k] = +inp.value; apply(); if (c.re) applyYaml(); };
      row.append(val, inp); ctx.worldSync.push(apply); apply();
    } else if (type === 'toggle') {
      const b = document.createElement('button'); b.className = 'tog'; b.setAttribute('aria-label', c.label);
      const apply = () => { b.classList.toggle('on', !!ctx.w[c.k]); b.textContent = ctx.w[c.k] ? (c.on || 'ON') : (c.off || 'OFF'); };
      if (c.momentary) {
        const set = v => { ctx.w[c.k] = v; apply(); };
        b.onpointerdown = e => { b.setPointerCapture(e.pointerId); set(true); }; b.onpointerup = b.onpointercancel = () => set(false);
        b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') set(true); }; b.onkeyup = () => set(false);
      } else b.onclick = () => { ctx.w[c.k] = !ctx.w[c.k]; apply(); };
      row.append(b); ctx.worldSync.push(apply); apply();
    } else if (type === 'select') {
      const s = document.createElement('select'); s.setAttribute('aria-label', c.label);
      c.options.forEach(o => { const [val, txt] = Array.isArray(o) ? o : [o, o]; const op = document.createElement('option'); op.value = val; op.textContent = txt; s.append(op); });
      s.value = ctx.w[c.k]; s.onchange = () => { ctx.w[c.k] = isNaN(+s.value) || s.value === '' ? s.value : +s.value; };
      row.append(s);
    } else if (type === 'color') {
      const i = document.createElement('input'); i.type = 'color'; i.value = ctx.w[c.k]; i.oninput = () => { ctx.w[c.k] = i.value; }; i.setAttribute('aria-label', c.label);
      row.append(i);
    } else if (type === 'button') {
      lab.textContent = c.help || ''; lab.style.cssText = 'font-weight:500;font-size:.8rem;color:var(--muted)';
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = c.label; b.onclick = () => c.on(ctx); row.append(b);
    } else if (type === 'pads') {
      lab.remove(); const box = document.createElement('div'); box.className = 'pads';
      c.pads.forEach(pd => {
        const fig = document.createElement('figure'), pad = document.createElement('div'), knob = document.createElement('i');
        pad.className = 'pad2'; pad.append(knob); fig.append(pad);
        const cap = document.createElement('figcaption'); cap.textContent = pd.label; fig.append(cap); box.append(fig);
        const set = (x, y) => { ctx.w[pd.kx] = x; ctx.w[pd.ky] = y; knob.style.transform = `translate(${x * 43}px,${-y * 43}px)`; };
        const move = e => { const r = pad.getBoundingClientRect(); let x = (e.clientX - r.left - 65) / 43, y = -(e.clientY - r.top - 65) / 43; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } set(x, y); };
        pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); move(e); pad.onpointermove = move; };
        pad.onpointerup = pad.onpointercancel = () => { pad.onpointermove = null; set(0, 0); };
      });
      row.append(box);
    }
    if (c.help && type !== 'button') { const h = document.createElement('div'); h.className = 'help'; h.textContent = c.help; row.append(h); }
    (type === 'pads' ? host : wrap).append(row);
  });
  if (!list.length) host.innerHTML = '<span style="color:var(--muted);font-size:.85rem">Nothing to move here. This one is all configuration.</span>';
}

/* ---------- YAML knobs ---------- */
function basePath(scopeName) { const r = cur.root.join('.'); return scopeName === 'inst' && cur.multi && ctx.name ? r + '.' + ctx.name : r; }
function buildKnobs() {
  const host = $('knobs'); host.innerHTML = ''; ctx.knobSync = [];
  const list = [...(cur.noEnable ? [] : [{ key: 'enabled', label: 'enabled', type: 'bool', scope: 'comp' }]),
    ...(cur.multi ? [{ key: '__name', label: 'instance name', type: 'name', help: 'The name becomes the topic prefix.' }] : []), ...(cur.knobs || [])];
  const title = document.createElement('div'); title.style.cssText = 'font-size:.74rem;color:var(--muted);font-weight:800;margin-bottom:8px';
  title.textContent = 'QUICK EDIT (writes into the YAML above)'; host.append(title);
  list.forEach(k => {
    const row = document.createElement('div'); row.className = 'ctl';
    const lab = document.createElement('label'); lab.innerHTML = `<code>${k.label || k.key}</code>`; row.append(lab);
    const path = () => basePath(k.scope || 'inst') + '.' + k.key;
    const write = v => { const t = setYamlValue($('yaml').value, ctx.lineOf || {}, path(), v); if (t !== null) { $('yaml').value = t; applyYaml(true); } };
    let el;
    if (k.type === 'bool') {
      el = document.createElement('button'); el.className = 'tog';
      el.onclick = () => write(!el.classList.contains('on'));
      ctx.knobSync.push(() => { const v = dig(ctx.data, path()); el.disabled = v === undefined; el.classList.toggle('on', v === true); el.textContent = v === undefined ? 'not set' : String(v); });
    } else if (k.type === 'select') {
      el = document.createElement('select'); k.options.forEach(o => { const op = document.createElement('option'); op.value = o; op.textContent = o; el.append(op); });
      el.onchange = () => write(el.value);
      ctx.knobSync.push(() => { const v = dig(ctx.data, path()); el.disabled = v === undefined; if (v !== undefined) el.value = v; });
    } else if (k.type === 'name') {
      el = document.createElement('input'); el.type = 'text'; el.spellcheck = false;
      el.onchange = () => {
        const nn = el.value.trim().replace(/[^A-Za-z0-9_]/g, '_'); const old = ctx.name; if (!nn || !old || nn === old) { el.value = old; return; }
        const lines = $('yaml').value.split('\n'), r = cur.root.join('.');
        const li = ctx.lineOf[r + '.sensors'], bi = ctx.lineOf[r + '.' + old];
        if (li !== undefined) lines[li] = lines[li].replace(new RegExp(`(["'\\[\\s,])${old}(["'\\]\\s,])`), `$1${nn}$2`);
        if (bi !== undefined) lines[bi] = lines[bi].replace(new RegExp(`^(\\s*)${old}(\\s*:)`), `$1${nn}$2`);
        $('yaml').value = lines.join('\n'); applyYaml(true);
      };
      ctx.knobSync.push(() => { if (document.activeElement !== el) el.value = ctx.name || ''; el.disabled = !ctx.name; });
    } else if (k.type === 'list') {
      el = document.createElement('input'); el.type = 'text'; el.spellcheck = false;
      el.onchange = () => write(el.value.split(',').map(s => s.trim()).filter(Boolean));
      ctx.knobSync.push(() => { const v = dig(ctx.data, path()); el.disabled = v === undefined; if (document.activeElement !== el && Array.isArray(v)) el.value = v.join(', '); });
    } else {
      el = document.createElement('input'); el.type = k.type === 'text' ? 'text' : 'number';
      if (k.min !== undefined) el.min = k.min; if (k.max !== undefined) el.max = k.max; el.step = k.step ?? (k.type === 'int' ? 1 : 'any');
      el.oninput = () => { if (el.value === '') return; write(k.type === 'text' ? el.value : +el.value); };
      ctx.knobSync.push(() => { const v = dig(ctx.data, path()); el.disabled = v === undefined; if (document.activeElement !== el && v !== undefined) el.value = v; });
    }
    el.setAttribute('aria-label', k.label || k.key);
    row.append(el);
    if (k.help) { const h = document.createElement('div'); h.className = 'help'; h.textContent = k.help; row.append(h); }
    host.append(row);
  });
}

/* ---------- apply YAML ---------- */
function applyYaml() {
  const { data, errors, lineOf } = parseYaml($('yaml').value);
  ctx.data = data; ctx.lineOf = lineOf;
  const log = []; let fatal = null;
  errors.forEach(e => log.push(['e', `YAML line ${e.line}: ${e.msg}`]));
  if (errors.length) fatal = ['YAML has a mistake', 'The driver cannot read this file, so nothing would start. Fix the red line below the editor.'];
  let cfg = dig(data, cur.root.join('.'));
  if (!fatal && (cfg === undefined || typeof cfg !== 'object' || Array.isArray(cfg))) {
    const top = cur.root.slice(0, -1).join(' → ');
    fatal = [`No "${cur.root[cur.root.length - 1]}:" section found`, `It has to sit under ${top || 'the top level'}, indented, or the node never sees it.`];
    log.push(['e', `[${cur.node || 'control_server'}]: parameter block "${cur.root.join('.')}" not found`]); cfg = {};
  }
  ctx.cfg = cfg || {}; ctx.inst = ctx.cfg; ctx.name = cur.fixedName || '';
  if (!fatal && cur.multi) {
    const s = ctx.cfg.sensors;
    if (!Array.isArray(s) || !s.length) { fatal = ['sensors: list is empty or missing', 'Multi-instance components need a list of names, e.g. sensors: ["front"].']; log.push(['e', `[control_server]: ${cur.root.at(-1)}.sensors must be a non-empty list of names`]); }
    else {
      ctx.name = String(s[0]);
      if (s.length > 1) log.push(['m', `${s.length} instances listed. This lab shows the first one ("${ctx.name}"); each gets its own topics.`]);
      const blk = ctx.cfg[ctx.name];
      if (!blk || typeof blk !== 'object') { fatal = [`No settings block for "${ctx.name}"`, `"${ctx.name}" is in the sensors list, so there must be a "${ctx.name}:" block under it with the same spelling.`]; log.push(['e', `[control_server]: no parameters found for ${cur.root.at(-1)} instance "${ctx.name}"`]); }
      else ctx.inst = blk;
    }
  }
  if (!fatal && !cur.noEnable && ctx.cfg.enabled !== true) {
    fatal = ['enabled: false', 'Every component is off by default. The driver only starts the ones you switch on, so there is no node and no topic.'];
    log.push(['w', `[control_server]: ${cur.root.at(-1)} is disabled, skipping`]);
  }
  if (!fatal && cur.validate) {
    for (const [lvl, msg, why] of cur.validate(ctx)) { log.push([lvl, msg]); if (lvl === 'e' && !fatal) fatal = ['Configuration rejected', why || msg]; }
  }
  if (!fatal) log.unshift(['i', `[${cur.node || 'control_server'}]: ${cur.startMsg ? cur.startMsg(ctx) : cur.name + ' ready'}`]);
  ctx.running = !fatal;
  $('overlay').classList.toggle('show', !!fatal);
  if (fatal) { $('ovT').textContent = fatal[0]; $('ovP').textContent = fatal[1]; $('readout').textContent = ''; }
  $('log').innerHTML = log.map(([l, m]) => `<div class="${l}">${l === 'e' ? '[ERROR] ' : l === 'w' ? '[WARN] ' : l === 'i' ? '[INFO] ' : ''}${m.replace(/</g, '&lt;')}</div>`).join('');
  ctx.knobSync.forEach(fn => fn()); ctx.worldSync.forEach(fn => fn());
  if (cur.onConfig && ctx.running) cur.onConfig(ctx);
  renderTopics(false);
}

/* ---------- topics ---------- */
function renderTopics(force) {
  const info = ctx.running ? cur.topics(ctx) : { hz: 1, list: [] };
  ctx.topicInfo = info;
  const host = $('topicList'), sig = info.list.map(t => t.name + t.dir).join('|');
  if (selTopic >= info.list.length) selTopic = 0;
  if (force || host.dataset.sig !== sig) {
    host.dataset.sig = sig; host.innerHTML = '';
    info.list.forEach((t, i) => {
      const b = document.createElement('button'); b.className = i === selTopic ? 'on' : '';
      b.innerHTML = `${t.name}<em>${t.dir === 'sub' ? '← you publish' : t.dir === 'srv' ? 'service' : 'published'}</em>`;
      b.onclick = () => { selTopic = i; renderTopics(true); }; host.append(b);
    });
  }
  const t = info.list[selTopic], echo = $('echo');
  if (!ctx.running) { echo.innerHTML = `<span class="pr">$</span> ros2 topic list\n/parameter_events\n/rosout\n<span class="m">No ${cur.name} topics. The node is not running (see the message on the 3D view).</span>`; $('hz').textContent = ''; return; }
  if (!t) { echo.textContent = ''; return; }
  const cmd = t.dir !== 'pub' ? (t.cmd || `ros2 topic pub ${t.name} ${t.type} "…"`) : `ros2 topic echo ${t.name}`;
  echo.innerHTML = `<span class="pr">$</span> ${cmd}\n<span class="m"># type: ${t.type}${t.note ? '\n# ' + t.note : ''}</span>\n${t.text.replace(/</g, '&lt;')}\n---`;
  hzCount++;
}

/* ---------- main loop ---------- */
function frame(ms) {
  requestAnimationFrame(frame);
  const t = ms / 1000, dt = clamp(t - tPrev, 0, .05); tPrev = t;
  if (ctx) {
    ctx.t += dt; ctx.dt = dt;
    if (ctx.running) {
      cur.step(ctx, dt, ctx.t);
      const hz = clamp((ctx.topicInfo && ctx.topicInfo.list[selTopic] && ctx.topicInfo.list[selTopic].hz) || (ctx.topicInfo && ctx.topicInfo.hz) || 10, .2, 60);
      echoAcc += dt;
      if (echoAcc >= 1 / hz) { echoAcc = 0; renderTopics(false); }
      if (t - hzT > 1) { $('hz').textContent = ctx.topicInfo.list.length ? `≈ ${hzCount} msg/s` : ''; hzCount = 0; hzT = t; }
    }
  }
  controls.update(); renderer.render(scene, camera);
}

export function start() {
  scope = new Scope($('scope'));
  initScene(); buildNav();
  let deb; $('yaml').addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => applyYaml(), 150); });
  $('yaml').addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const ta = e.target, s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); applyYaml(); } });
  $('resetYaml').onclick = () => { delete saved[cur.id]; const id = cur.id; disposeGroup(ctx.group); cur = null; ctx = null; select(id); };
  window.addEventListener('hashchange', () => select(location.hash.slice(1)));
  select(location.hash.slice(1));
  window.__lab = { SIMS, get ctx() { return ctx; } };
  requestAnimationFrame(frame);
}
