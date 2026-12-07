// 3D preview of the mini_nav program: same states, same parameters as nav.yaml.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .7, ...o });
const ROOM = { x0: -1.6, x1: 1.6, y0: -1.2, y1: 1.2 };
const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * Math.random()); };

export function mountNav(host, getParams, onState) {
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearColor(0x0a1118);
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, .05, 60);
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b1118, 1.5)); const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(2, 6, 3); scene.add(dl);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.4), M(0x0e1620)); floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const grid = new THREE.GridHelper(4, 16, 0x22323f, 0x1a2630); grid.position.y = .002; scene.add(grid);
  [[0, -1.225, 3.25, .05], [0, 1.225, 3.25, .05], [-1.625, 0, .05, 2.45], [1.625, 0, .05, 2.45]].forEach(([x, y, w, d]) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, .3, d), M(0x2b3d4f)); b.position.set(x, .15, -y); scene.add(b); });
  const bot = new THREE.Group(); scene.add(bot);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .08, 6), M(0x3b556e)); body.position.y = .08; bot.add(body);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(.06, .05, .1), M(0x4fb3ff)); nose.position.set(.17, .1, 0); bot.add(nose);
  [90, 210, 330].forEach(a => { const w = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .03, 16), M(0x10161c)); const r = a * Math.PI / 180; w.position.set(Math.cos(r) * .16, .045, -Math.sin(r) * .16); w.rotation.x = Math.PI / 2; w.rotation.z = r + Math.PI / 2; bot.add(w); });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(.13, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x3ddc97, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false }));
  cone.rotation.z = Math.PI / 2; bot.add(cone);
  const stopLine = new THREE.Mesh(new THREE.BoxGeometry(.012, .004, 2.4), new THREE.MeshBasicMaterial({ color: 0xffb547 })); scene.add(stopLine);
  const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3000 * 3), 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0xffe066 })); trail.frustumCulled = false; scene.add(trail);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .49;
  camera.position.set(-.4, 3.3, 3.1); controls.target.set(0, 0, .1);

  let S, running = false, raf = 0, last = 0;
  const sonar = () => { const dx = Math.cos(S.th), dy = Math.sin(S.th); let t = Infinity;
    if (dx > 1e-6) t = Math.min(t, (ROOM.x1 - S.x) / dx); if (dx < -1e-6) t = Math.min(t, (ROOM.x0 - S.x) / dx);
    if (dy > 1e-6) t = Math.min(t, (ROOM.y1 - S.y) / dy); if (dy < -1e-6) t = Math.min(t, (ROOM.y0 - S.y) / dy);
    const d = t - .16 + gauss() * .004; return d > 4 || d < .02 ? Infinity : d; };
  function reset() { S = { x: -1.2, y: -.75, th: 0, v: 0, w: 0, state: 'DRIVE', dist: null, turnStart: null, n: 0, acc: 0, log: ['state: DRIVE'], stop1: null, turnErr: null, stop2: null, t: 0 }; running = false; draw(); onState && onState(S, false); }
  // ---- the same logic as mini_nav.py tick() ----
  function tick(p) {
    const yaw = S.th * 180 / Math.PI; let v = 0, w = 0;
    if (S.dist === null) return [0, 0];
    if (S.state === 'DRIVE' || S.state === 'DRIVE2') {
      if (S.dist > p.stop_distance) v = p.speed;
      else { const nx = S.state === 'DRIVE' ? 'TURN' : 'DONE'; S.log.push(`wall at ${S.dist.toFixed(2)} m -> state: ${nx}`); S.state = nx; S.turnStart = yaw; S.mark = S.state; }
    } else if (S.state === 'TURN') {
      const d = yaw - S.turnStart, turned = Math.abs(((d + 180) % 360 + 360) % 360 - 180);
      if (turned < p.turn_angle) w = p.turn_speed; else { S.log.push(`turned ${turned.toFixed(0)} deg -> state: DRIVE2`); S.state = 'DRIVE2'; }
    }
    return [v, w];
  }
  function stepSim(dt) {
    const p = getParams(); S.t += dt; S.acc += dt;
    if (S.acc >= .05) { S.acc = 0; S.dist = sonar(); S.cmd = tick(p); }
    const [cv, cw] = S.cmd || [0, 0];
    S.v += (cv * 1.0 - S.v) * Math.min(1, dt / .18);            // 1.0 power is roughly 1 m/s here
    S.w += (cw * 3.5 - S.w) * Math.min(1, dt / .15);            // 1.0 power is roughly 200 deg/s here
    S.x += Math.cos(S.th) * S.v * dt; S.y += Math.sin(S.th) * S.v * dt; S.th += S.w * dt;
    const hit = S.x > ROOM.x1 - .16 || S.x < ROOM.x0 + .16 || S.y > ROOM.y1 - .16 || S.y < ROOM.y0 + .16;
    if (hit) { S.x = Math.max(ROOM.x0 + .16, Math.min(ROOM.x1 - .16, S.x)); S.y = Math.max(ROOM.y0 + .16, Math.min(ROOM.y1 - .16, S.y)); if (!S.crash) { S.crash = true; S.log.push('CRASH: hit the wall'); } }
    const still = Math.abs(S.v) < .005 && Math.abs(S.w) < .01;
    if (S.state !== 'DRIVE' && S.stop1 === null && Math.abs(S.v) < .005) S.stop1 = ROOM.x1 - S.x - .16;
    if (S.state === 'DONE' && still && S.stop2 === null) { S.stop2 = (S.th > 0 ? ROOM.y1 - S.y : S.y - ROOM.y0) - .16; S.turnErr = Math.abs(S.th) * 180 / Math.PI - p.turn_angle; running = false; S.log.push('finished'); }
    if (S.t > 40) running = false;
    if (S.n < 2999 && (S.n === 0 || S.t - (S.lastT || 0) > .05)) { trailGeo.attributes.position.setXYZ(S.n++, S.x, .012, -S.y); trailGeo.attributes.position.needsUpdate = true; trailGeo.setDrawRange(0, S.n); S.lastT = S.t; }
  }
  function draw() {
    bot.position.set(S.x, 0, -S.y); bot.rotation.y = S.th;
    const d = S.dist && Number.isFinite(S.dist) ? S.dist : 1.5; cone.scale.set(Math.max(.2, d), d, Math.max(.2, d)); cone.position.set(.16 + d / 2, .1, 0);
    stopLine.position.set(ROOM.x1 - getParams().stop_distance, .004, 0);
    if (!S.n) trailGeo.setDrawRange(0, 0);
  }
  let userMoved = false; controls.addEventListener('start', () => { userMoved = true; });
  const fit = () => { const r = host.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
    if (!userMoved) { const k = Math.max(1, 1.35 / camera.aspect); camera.position.set(-.4 * k, 3.3 * k, 3.1 * k); } };
  const ro = new ResizeObserver(fit); ro.observe(host); fit();
  function frame(now) { raf = requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (running) { stepSim(dt); onState && onState(S, running); }
    draw(); controls.update(); renderer.render(scene, camera); }
  reset(); raf = requestAnimationFrame(frame);
  return { run() { if (S.state === 'DONE' || S.t > 0) reset(); running = true; }, reset, get state() { return S; }, get running() { return running; },
    fast(seconds) { reset(); running = true; for (let i = 0; i < seconds * 100 && running; i++) stepSim(.01); return S; },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); } };
}
