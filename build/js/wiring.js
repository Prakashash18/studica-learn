// 3D wiring bench: VMX, Titan, battery, motors, ultrasonic. Wires appear one step at a time.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .6, metalness: .1, ...o });
const box = (w, h, d, c, o) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c, o));
const cyl = (r, h, c, o) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), M(c, o));
function label(text, color = '#e8eef4', s = 1) {
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); g.font = '700 40px Nunito, sans-serif';
  cv.width = Math.ceil(g.measureText(text).width) + 24; cv.height = 56; g.font = '700 40px Nunito, sans-serif';
  g.fillStyle = 'rgba(10,17,24,.78)'; g.beginPath(); g.roundRect(0, 0, cv.width, cv.height, 12); g.fill();
  g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 12, 30);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set(cv.width / 56 * .3 * s, .3 * s, 1); sp.renderOrder = 20; return sp;
}

/* ---- pin positions (shared by the models and the wires) ---- */
const P = {};
// VMX headers along its left edge: 18 rows (8-11 FlexDIO, 12-21 High Current, 22-25 Analog), 3 pins per row
const rowZ = ch => -1.02 + (ch - 8) * .12 + (ch >= 12 ? .1 : 0) + (ch >= 22 ? .1 : 0);
for (let ch = 8; ch <= 25; ch++) { P[`s${ch}`] = [-1.42, .52, rowZ(ch)]; P[`p${ch}`] = [-1.27, .52, rowZ(ch)]; P[`g${ch}`] = [-1.12, .52, rowZ(ch)]; }
Object.assign(P, {
  vmxCanH: [1.62, .3, -.12], vmxCanL: [1.62, .3, .12],
  ttCanH: [2.88, .3, -.12], ttCanL: [2.88, .3, .12], ttPwrP: [5.52, .3, -.15], ttPwrN: [5.52, .3, .15],
  batP: [7.2, .55, -.15], batN: [7.2, .55, .15],
  usVcc: [-4.0, .42, -.27], usTrig: [-4.0, .42, -.09], usEcho: [-4.0, .42, .09], usGnd: [-4.0, .42, .27],
});
[0, 1, 2].forEach(i => { const x = 3.3 + i * .75; P[`m${i}a`] = [x - .1, .42, 1.12]; P[`m${i}b`] = [x + .1, .42, 1.12]; P[`e${i}`] = [x, .42, .8]; P[`mot${i}a`] = [x - .1, .55, 3.0]; P[`mot${i}b`] = [x + .1, .55, 3.0]; P[`mot${i}e`] = [x, .75, 3.0]; });

function bench() {
  const g = new THREE.Group();
  const grid = new THREE.GridHelper(24, 48, 0x22323f, 0x1a2630); g.add(grid);
  /* VMX */
  const vmx = box(3.2, .5, 2.9, 0x20303f); vmx.position.set(0, .25, .15); g.add(vmx);
  const top = box(2.2, .04, 2.4, 0x1d6b4a); top.position.set(.4, .52, .15); g.add(top);
  const lv = label('VMX', '#3ddc97', 1.2); lv.position.set(.4, 1.25, .15); g.add(lv);
  for (let ch = 8; ch <= 25; ch++) {
    const grp = ch < 12 ? 0x4fb3ff : ch < 22 ? 0xffb547 : 0xff7ad9;
    const base = box(.5, .08, .1, 0x10161c); base.position.set(-1.27, .46, rowZ(ch)); g.add(base);
    ['s', 'p', 'g'].forEach((k, j) => { const pin = cyl(.022, .14, [grp, 0xff5a5a, 0x5c6b7a][j], { metalness: .7 }); pin.position.set(...P[k + ch]); g.add(pin); });
  }
  [['S', -1.42, '#e8eef4'], ['+', -1.27, '#ff5a5a'], ['−', -1.12, '#93a4b5']].forEach(([t, x, c]) => { const l = label(t, c, .6); l.position.set(x, .78, -1.2); g.add(l); });
  [['FlexDIO 8–11', 9.5, '#4fb3ff'], ['High Current 12–21', 16.5, '#ffb547'], ['Analog 22–25', 23.5, '#ff7ad9']].forEach(([t, ch, c]) => { const l = label(t, c, .7); l.position.set(-2.5, .6, rowZ(ch)); g.add(l); });
  for (let k = 0; k < 4; k++) { const j = box(.34, .14, .2, 0xe8eef4); j.position.set(-.5 + k * .5, .57, -1.2); g.add(j); }
  const lj = label('FlexDIO 0–7 (encoder plugs)', '#93a4b5', .6); lj.position.set(.3, .9, -1.55); g.add(lj);
  const can = box(.16, .26, .5, 0x2ee66b); can.position.set(1.62, .3, 0); g.add(can);
  /* Titan */
  const tt = box(2.6, .4, 2.2, 0x2a2f36); tt.position.set(4.2, .2, 0); g.add(tt);
  const fin = box(2.2, .06, 1.2, 0xff8a3d); fin.position.set(4.2, .43, -.3); g.add(fin);
  const lt = label('Titan', '#ff8a3d', 1.2); lt.position.set(4.2, 1.25, -.3); g.add(lt);
  const tcan = box(.16, .26, .5, 0x2ee66b); tcan.position.set(2.88, .3, 0); g.add(tcan);
  const tpw = box(.16, .3, .6, 0xffe066); tpw.position.set(5.52, .3, 0); g.add(tpw);
  [0, 1, 2, 3].forEach(i => { const x = 3.3 + i * .75; const t = box(.42, .16, .18, 0x10161c); t.position.set(x, .42, 1.12); g.add(t); const e = box(.3, .12, .16, 0xe8eef4); e.position.set(x, .42, .8); g.add(e); const l = label('M' + i, '#e8eef4', .6); l.position.set(x, .42, 1.5); g.add(l); });
  /* battery */
  const bat = box(1.8, .9, 1.2, 0x1f7a4d); bat.position.set(8.1, .45, 0); g.add(bat);
  const lb = label('12 V battery', '#3ddc97', .9); lb.position.set(8.1, 1.35, 0); g.add(lb);
  /* motors + wheels */
  [0, 1, 2].forEach(i => { const x = 3.3 + i * .75; const m = cyl(.25, 1.1, 0x8c98a4, { metalness: .7, roughness: .35 }); m.rotation.x = Math.PI / 2; m.position.set(x, .45, 3.6); g.add(m);
    const w = cyl(.45, .22, 0x10161c); w.rotation.x = Math.PI / 2; w.position.set(x, .45, 4.3); g.add(w); const l = label('motor ' + i, '#93a4b5', .6); l.position.set(x, 1.15, 3.9); g.add(l); });
  /* ultrasonic */
  const us = box(.12, .7, 1.1, 0x1f5fbf); us.position.set(-4.1, .75, 0); g.add(us);
  [-.27, .27].forEach(z => { const c = cyl(.2, .22, 0xc9d3dc, { metalness: .7 }); c.rotation.z = Math.PI / 2; c.position.set(-4.27, .85, z); g.add(c); });
  [['usVcc', 'VCC', '#ff5a5a'], ['usTrig', 'TRIG', '#ffe066'], ['usEcho', 'ECHO', '#4fb3ff'], ['usGnd', 'GND', '#93a4b5']].forEach(([k, t, c], i) => { const pin = cyl(.025, .18, 0xc9d3dc, { metalness: .8 }); pin.position.set(...P[k]); g.add(pin); const l = label(t, c, .5); l.position.set(-4.75, .25 + (i % 2) * .22, P[k][2]); g.add(l); });
  const lu = label('Ultrasonic', '#4fb3ff', .9); lu.position.set(-4.2, 1.55, 0); g.add(lu);
  return g;
}

export const SETS = {
  titan: { cam: [4.4, 6.2, 7.4], target: [4.4, .2, 1.2], wires: [
    { a: 'vmxCanH', b: 'ttCanH', c: 0xffe066, t: 'CAN H → CAN H', d: 'Yellow wire. VMX CAN "H" to Titan CAN "H". H must meet H.' },
    { a: 'vmxCanL', b: 'ttCanL', c: 0x2ee66b, t: 'CAN L → CAN L', d: 'Green wire. VMX CAN "L" to Titan CAN "L". If H and L are swapped the Titan never answers.' },
    { a: 'mot0a', b: 'm0a', c: 0xff5a5a, t: 'Motor 0 power (+)', d: 'Motor 0 red lead into the Titan M0 terminal.', also: [['mot0b', 'm0b', 0x5c6b7a]] },
    { a: 'mot0e', b: 'e0', c: 0xe8eef4, t: 'Motor 0 encoder', d: 'The encoder plug from motor 0 goes in the encoder socket next to M0. Motor and encoder must use the same number.' },
    { a: 'mot1a', b: 'm1a', c: 0xff5a5a, t: 'Motors 1 and 2', d: 'Repeat for motor 1 → M1 and motor 2 → M2, power and encoder.', also: [['mot1b', 'm1b', 0x5c6b7a], ['mot1e', 'e1', 0xe8eef4], ['mot2a', 'm2a', 0xff5a5a], ['mot2b', 'm2b', 0x5c6b7a], ['mot2e', 'e2', 0xe8eef4]] },
    { a: 'batP', b: 'ttPwrP', c: 0xff5a5a, t: 'Battery, last', d: 'Connect the battery to the Titan power input last, with the switch OFF. Red to +, black to −.', also: [['batN', 'ttPwrN', 0x5c6b7a]] },
  ] },
  sonar: { cam: [-2.9, 3.6, 3.6], target: [-2.6, .5, -.6], wires: [
    { a: 'usGnd', b: 'g8', c: 0x93a4b5, t: 'GND → row 8, "−" pin', d: 'Ground first. Sensor GND to the ground pin of FlexDIO row 8.' },
    { a: 'usVcc', b: 'p8', c: 0xff5a5a, t: 'VCC → row 8, "+" pin', d: 'Power. The sensor needs 5 V, from the power pin of row 8.' },
    { a: 'usTrig', b: 's8', c: 0xffe066, t: 'TRIG → row 8, "S" pin', d: 'Trigger goes to the signal pin of channel 8. This is "ping: 8" in the YAML.' },
    { a: 'usEcho', b: 's9', c: 0x4fb3ff, t: 'ECHO → row 9, "S" pin', d: 'Echo goes to the signal pin of channel 9, the next row. This is "echo: 9" in the YAML.' },
  ] },
};

export function mountWiring(host, setName, onStep) {
  const set = SETS[setName];
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearColor(0x0a1118);
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, .05, 100);
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b1118, 1.5)); const dl = new THREE.DirectionalLight(0xffffff, 1.5); dl.position.set(3, 8, 5); scene.add(dl);
  scene.add(bench());
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .49;
  camera.position.set(...set.cam); controls.target.set(...set.target);
  const mk = (a, b, c) => { const A = new THREE.Vector3(...P[a]), B = new THREE.Vector3(...P[b]), mid = A.clone().lerp(B, .5); mid.y += .5 + A.distanceTo(B) * .22;
    const curve = new THREE.CatmullRomCurve3([A, A.clone().setY(A.y + .25), mid, B.clone().setY(B.y + .25), B]);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, .035, 8), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0, roughness: .5 })); m.userData.n = m.geometry.index.count; scene.add(m); return { m, A, B }; };
  const wires = set.wires.map(w => ({ w, parts: [mk(w.a, w.b, w.c), ...(w.also || []).map(x => mk(...x))] }));
  const ring = c => { const r = new THREE.Mesh(new THREE.TorusGeometry(.11, .02, 8, 32), new THREE.MeshBasicMaterial({ color: c, depthTest: false })); r.rotation.x = Math.PI / 2; r.renderOrder = 15; scene.add(r); return r; };
  const rA = ring(0xffffff), rB = ring(0xffffff);
  let step = 0, t0 = performance.now(), raf = 0, tgt = controls.target.clone(), camGoal = camera.position.clone(), auto = true;
  const dir = new THREE.Vector3(...set.cam).sub(new THREE.Vector3(...set.target)), baseDist = dir.length(); dir.normalize();
  controls.addEventListener('start', () => { auto = false; });
  const frameOn = (centre, span) => { tgt = centre.clone(); const narrow = Math.max(1, 1.25 / camera.aspect); camGoal = centre.clone().addScaledVector(dir, Math.min(baseDist * 1.15, Math.max(3.2, span * 1.5 + 2.4)) * narrow); auto = true; };
  function setStep(k) { step = Math.max(0, Math.min(set.wires.length, k)); t0 = performance.now();
    const cur = wires[Math.min(step, wires.length - 1)].parts[0];
    if (step < wires.length) frameOn(cur.A.clone().lerp(cur.B, .5), cur.A.distanceTo(cur.B)); else frameOn(new THREE.Vector3(...set.target), baseDist);
    onStep && onStep(step); }
  const fit = () => { const r = host.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(fit); ro.observe(host); fit();
  function frame(now) {
    raf = requestAnimationFrame(frame); const el = (now - t0) / 1000;
    wires.forEach((wr, i) => wr.parts.forEach(p => {
      p.m.visible = i <= step && (i < step || step < wires.length) || step >= wires.length;
      const cur = i === step; p.m.geometry.setDrawRange(0, cur ? Math.floor(p.m.userData.n * Math.min(1, el / 1.1) / 3) * 3 : p.m.userData.n);
      p.m.material.emissiveIntensity = cur ? .5 + .4 * Math.sin(now / 180) : 0; p.m.material.opacity = 1;
    }));
    const c = step < wires.length ? wires[step].parts[0] : null; rA.visible = rB.visible = !!c;
    if (c) { rA.position.copy(c.A); rB.position.copy(c.B); const s = 1 + .35 * Math.sin(now / 200); rA.scale.setScalar(s); rB.scale.setScalar(s); }
    if (auto) { controls.target.lerp(tgt, .07); camera.position.lerp(camGoal, .07); } controls.update(); renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame); setStep(0);
  return { setStep, get step() { return step; }, count: set.wires.length, wires: set.wires,
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); scene.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); renderer.dispose(); renderer.domElement.remove(); } };
}
