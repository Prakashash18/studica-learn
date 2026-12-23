// 3D view of the court and robot. It only draws: world.js decides what happens.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { ROOM, R, START } from './world.js';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b; };
const cyl = (r, h, m, x = 0, y = 0, z = 0, seg = 32) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); c.position.set(x, y, z); c.castShadow = c.receiveShadow = true; return c; };
const M = {
  floor: mat(0x8b949b, { roughness: 0.9 }), panel: mat(0xffffff, { roughness: 0.55 }), clear: mat(0xffffff, { transparent: true, opacity: 0.22, depthWrite: false }), edge: mat(0xc9a873), tape: mat(0x15181b), pad: mat(0x2f7fc4), wood: mat(0xb58a5a),
  red: mat(0xd32f2f), green: mat(0x2e9e4f), bin: mat(0xf2b705), white: mat(0xffffff), blue: mat(0x2563eb), alu: mat(0x9aa3aa, { metalness: 0.7, roughness: 0.4 }), deck: mat(0x5a6670), black: mat(0x1b1f23, { roughness: 0.6 }), glass: mat(0x0b2233, { roughness: 0.15 }),
};

function label(text, h = 0.11, color = '#12202c', bg = 'rgba(255,255,255,.92)') {
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = '800 52px Nunito,Arial,sans-serif'; g.font = font;
  c.width = Math.max(64, Math.ceil(g.measureText(text).width) + 24); c.height = 64;
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, 64); }
  g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, 35);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(h * c.width / 64, h), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}

// A three-wheel omni robot like the ones built from the Studica kit
function buildRobot() {
  const g = new THREE.Group(), plate = (r, h, y) => { const p = cyl(r, h, y > 0.1 ? M.black : M.deck, 0, y, 0, 6); p.rotation.y = Math.PI / 6; return p; };
  g.add(plate(0.15, 0.008, 0.06), plate(0.12, 0.006, 0.17));
  for (const a of [60, 180, 300]) {                                           // wheels at 120 degrees
    const r = a * Math.PI / 180, w = new THREE.Group(); w.position.set(Math.cos(r) * 0.125, 0.05, -Math.sin(r) * 0.125); w.rotation.y = r;
    const tyre = cyl(0.05, 0.026, M.black); tyre.rotation.z = Math.PI / 2; const hub = cyl(0.03, 0.03, M.alu); hub.rotation.z = Math.PI / 2; w.add(tyre, hub);
    for (let i = 0; i < 10; i++) { const q = i / 10 * Math.PI * 2, ro = cyl(0.008, 0.022, M.alu, 0, Math.sin(q) * 0.047, Math.cos(q) * 0.047, 8); ro.rotation.x = -q + Math.PI / 2; ro.rotation.z = 0; w.add(ro); }
    g.add(w, box(0.02, 0.11, 0.02, M.alu, Math.cos(r + 1.05) * 0.1, 0.115, -Math.sin(r + 1.05) * 0.1));
  }
  g.add(box(0.1, 0.035, 0.1, mat(0x1f6fb2), -0.02, 0.085, 0));                 // controller
  g.add(box(0.03, 0.002, 0.03, new THREE.MeshBasicMaterial({ color: 0x3ddc97 }), -0.02, 0.104, 0));
  g.add(cyl(0.036, 0.03, M.black, -0.03, 0.19, 0), cyl(0.034, 0.012, M.glass, -0.03, 0.211, 0));   // lidar
  g.add(box(0.02, 0.03, 0.09, M.black, 0.1, 0.19, 0));                         // camera bar at the front
  for (const z of [-0.025, 0.025]) { const l = cyl(0.009, 0.006, M.glass, 0.112, 0.19, z); l.rotation.z = Math.PI / 2; g.add(l); }
  for (const z of [-0.014, 0.014]) { const u = cyl(0.009, 0.014, M.alu, 0.135, 0.08, z); u.rotation.z = Math.PI / 2; g.add(u); }   // ultrasonic sensor
  const arrow = new THREE.Shape([[0.05, 0], [-0.02, 0.03], [-0.02, -0.03]].map(p => new THREE.Vector2(...p)));
  const nose = new THREE.Mesh(new THREE.ShapeGeometry(arrow), new THREE.MeshBasicMaterial({ color: 0x3ddc97 })); nose.rotation.x = -Math.PI / 2; nose.position.set(0.05, 0.1745, 0); g.add(nose);
  g.userData.nose = nose;
  return g;
}

export function createCourt3d(host, world, onTap) {
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearColor(0x10181f);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; host.append(renderer.domElement);
  renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', '3D view of the court and robot');
  const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0xb8bec4, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.8, 4.5, 0.6); sun.target.position.set(2, 0, -1); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 8 }); sun.shadow.bias = -0.0006; scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), mat(0x26313b)); ground.rotation.x = -Math.PI / 2; ground.position.set(2, -0.02, -1); ground.receiveShadow = true; scene.add(ground);
  const robot = buildRobot(); scene.add(robot);
  const cube = box(0.065, 0.065, 0.065, M.white); scene.add(cube);
  const goal = new THREE.Mesh(new THREE.RingGeometry(0.04, 0.065, 32), new THREE.MeshBasicMaterial({ color: 0xc2255c })); goal.rotation.x = -Math.PI / 2; scene.add(goal);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff4d94 })); dot.visible = false; scene.add(dot);
  const TN = 4000, tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TN * 3), 3));
  const trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xe8590c })); trail.frustumCulled = false; scene.add(trail);

  let court = null, marks = [];
  function rebuild() {
    if (court) { scene.remove(court); court.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } }); }
    court = new THREE.Group(); marks = []; const { w, h, wall, tall } = ROOM, m = world.map;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.floor); f.rotation.x = -Math.PI / 2; f.position.set(w / 2, 0, -h / 2); f.receiveShadow = true; court.add(f);
    const panel = (x1, y1, x2, y2, m = M.panel) => {
      const p = new THREE.Group(), L = Math.hypot(x2 - x1, y2 - y1); p.position.set((x1 + x2) / 2, 0, -(y1 + y2) / 2); p.rotation.y = Math.atan2(y2 - y1, x2 - x1);
      const b = box(L + wall, tall, wall, m, 0, tall / 2, 0); b.castShadow = m === M.panel; p.add(b, box(L + wall, 0.003, wall, M.edge, 0, tall + 0.0015, 0)); court.add(p);
    };
    const o = wall / 2;
    panel(0, -o, w, -o, M.clear);                                             // the near wall is see-through, so it hides nothing
    [[w + o, 0, w + o, h], [0, h + o, w, h + o], [-o, 0, -o, h], ...m.walls].forEach(a => panel(...a));
    for (const [a, b, c, d] of m.tape) { const L = Math.hypot(c - a, d - b), t = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.019, 0.019), M.tape); t.rotation.set(-Math.PI / 2, 0, Math.atan2(d - b, c - a)); t.position.set((a + c) / 2, 0.0015, -(b + d) / 2); t.receiveShadow = true; court.add(t); }
    const pad = cyl(0.325, 0.003, M.pad, START.x, 0.0015, -START.y, 48); pad.castShadow = false; court.add(pad);
    for (const [kind, x, y, tw, d] of m.things) {
      const cx = x + tw / 2, cz = -(y + d / 2);
      if (kind === 'shelf') {
        for (const sy of [0.02, 0.15, 0.28]) { court.add(box(tw, 0.016, d, M.wood, cx, sy, cz)); for (let i = 0; i < 4; i++) court.add(box(0.065, 0.065, 0.065, (i + Math.round(sy * 10)) % 2 ? M.white : M.blue, x + 0.1 + i * 0.15, sy + 0.041, cz)); }
        court.add(box(0.016, 0.36, d, M.wood, x + 0.008, 0.18, cz), box(0.016, 0.36, d, M.wood, x + tw - 0.008, 0.18, cz));
      } else if (kind === 'bin') court.add(box(tw, 0.2, d, M.bin, cx, 0.1, cz), box(tw - 0.03, 0.004, d - 0.03, M.black, cx, 0.201, cz));
      else court.add(box(tw, 0.08, d, M[kind], cx, 0.04, cz));
    }
    const flat = (t, x, y, sz) => { const l = label(t, sz); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.004, -y); court.add(l); };
    for (const [n, x, y] of m.stations) {
      if (n !== 'HOME') { const r = new THREE.Mesh(new THREE.RingGeometry(0.185, 0.2, 48), new THREE.MeshBasicMaterial({ color: 0x1c5f99 })); r.rotation.x = -Math.PI / 2; r.position.set(x, 0.003, -y); court.add(r); marks.push([n, r]); }
      flat(n, x, y < 1 ? y + 0.24 : y - 0.25, 0.1);
    }
    for (const [n, x, y] of m.labels || []) flat(n, x, y < 1 ? y + 0.24 : y - 0.25, 0.1);
    const num = (t, x, z, y = -0.01) => { const l = label(String(t), 0.15, '#cfe3f3', ''); l.rotation.x = -Math.PI / 2; l.position.set(x, y, z); court.add(l); };
    for (let i = 0; i <= w; i++) num(i === w ? 'x ' + i : i, i, 0.12); for (let i = 1; i <= h; i++) num(i === h ? 'y ' + i : i, -0.15, -i, tall);
    scene.add(court); last = '';
  }

  const cam = new THREE.PerspectiveCamera(36, 1.6, 0.03, 30), eye = new THREE.PerspectiveCamera(75, 1.6, 0.02, 30), controls = new OrbitControls(cam, renderer.domElement);
  controls.enableDamping = false; controls.maxPolarAngle = 1.35; controls.minDistance = 1; controls.maxDistance = 8; controls.target.set(2, 0, -0.98); cam.position.set(2, 4.35, 1.4); controls.update();
  let mode = '3d', last = '', dirty = true, sx = world.x, sy = world.y, st = world.th; controls.addEventListener('change', () => { dirty = true; });
  const fit = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = eye.aspect = w / h; cam.updateProjectionMatrix(); eye.updateProjectionMatrix(); dirty = true; };
  new ResizeObserver(fit).observe(host);

  // a tap (not a drag) reads a point on the floor
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); let down = null;
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || mode !== '3d' || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect(), hit = new THREE.Vector3(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    onTap(ray.ray.intersectPlane(plane, hit) ? { x: hit.x, y: -hit.z } : null);
  });

  function frame() {
    requestAnimationFrame(frame); if (mode === 'map' || document.hidden) return;
    const far = Math.hypot(world.x - sx, world.y - sy) > 0.4, q = far ? 1 : 0.35;            // glide between simulation steps
    sx += (world.x - sx) * q; sy += (world.y - sy) * q; st += Math.atan2(Math.sin(world.th - st), Math.cos(world.th - st)) * q;
    const key = [sx.toFixed(4), sy.toFixed(4), st.toFixed(4), world.crashed, world.load, world.visits.length, world.trail.length, world.goal && world.goal.x + ',' + world.goal.y].join('|');
    if (key === last && !dirty) return; last = key; dirty = false;
    robot.position.set(sx, 0, -sy); robot.rotation.y = st; robot.userData.nose.material.color.set(world.crashed ? 0xff3b3b : 0x3ddc97);
    const p = world.trail, P = tg.attributes.position, n = Math.min(p.length, TN - 1); for (let i = 0; i < n; i++) P.setXYZ(i, p[i][0], 0.006, -p[i][1]); P.setXYZ(n, sx, 0.006, -sy); P.needsUpdate = true; tg.setDrawRange(0, n + 1);
    goal.visible = !!world.goal; if (world.goal) goal.position.set(world.goal.x, 0.007, -world.goal.y);
    for (const [name, r] of marks) r.material.color.set(world.visits.includes(name) ? 0x12a150 : 0x1c5f99);
    const load = world.load; cube.visible = load === 'on' || load === 'done';
    if (load === 'on') { cube.position.set(sx + Math.cos(st) * 0.06, 0.245, -(sy + Math.sin(st) * 0.06)); cube.rotation.y = st; }
    else if (load === 'done') { const t = world.map.things.filter(o => o[0] === 'red').sort((a, b) => dist(a) - dist(b))[0]; cube.position.set(t[1] + 0.03, 0.1125, -(t[2] + 0.03)); cube.rotation.y = 0; }
    let c = cam; if (mode === 'robot') { c = eye; eye.position.set(sx + Math.cos(st) * 0.125, 0.19, -(sy + Math.sin(st) * 0.125)); eye.lookAt(eye.position.x + Math.cos(st), 0.1, eye.position.z - Math.sin(st)); }
    renderer.render(scene, c);
  }
  const dist = o => { const s = world.map.stations.find(q => q[0] === world.map.carry[1]); return Math.hypot(o[1] - s[1], o[2] - s[2]); };
  rebuild(); fit(); frame();
  return { rebuild, setMode(m) { mode = m; controls.enabled = m === '3d'; dirty = true; }, setTap(p) { dot.visible = !!p; if (p) dot.position.set(p.x, 0.02, -p.y); dirty = true; } };
}
