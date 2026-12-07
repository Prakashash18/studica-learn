// Distance & vision: Ultrasonic, Sharp IR, Parsec, Lidar, Depth camera
import { register, THREE, H, C, css, clamp, rad, deg, gauss, f, ray3, ray2, turbo } from './core.js';
import { hdr, isPin, wrap } from './util.js';

/* ------------------------------------------------------------------ Ultrasonic */
register({
  id: 'ultrasonic', name: 'Ultrasonic', icon: '📡', group: 'Distance', tagline: 'HC-SR04 sonar · 2 cm – 4 m',
  what: 'Sends a short burst of sound, then times how long the echo takes to come back. Half the round trip × the speed of sound = distance.',
  tryThis: [
    'Slide the <b>obstacle distance</b> and watch the ECHO pulse get longer. The driver only ever measures that pulse.',
    'Push the obstacle past <b>4 m</b> or closer than <b>2 cm</b>: the topic shows <code>.inf</code>, not a number. Your code must handle that.',
    'Swing the <b>bearing</b> past about 8°. The obstacle is still there, but it is outside the sound cone, so the robot is blind to it.',
    'Tilt the surface past ~25°: the sound bounces away like a ball off a slanted wall. No echo.',
    'Rename the instance to <code>rear_sonar</code> in the YAML and see the topic name change.',
  ],
  scopeTitle: 'TRIG and ECHO pins',
  root: ['control_server', 'ros__parameters', 'ultrasonic'], multi: true,
  yaml: wrap(`ultrasonic:
  enabled: true
  sensors: ["front_sonar"]
  front_sonar:
    ping: 8       # VMX DIO channel for trigger
    echo: 9       # VMX DIO channel for echo
    frame_id: "front_sonar_link"  # TF frame for the Range message`),
  knobs: [
    { key: 'ping', type: 'int', min: 0, max: 21, help: 'DIO channel wired to TRIG (0–21).' },
    { key: 'echo', type: 'int', min: 0, max: 21, help: 'DIO channel wired to ECHO (0–21).' },
    { key: 'frame_id', type: 'text', help: 'Where the sensor sits on the robot (used by TF / RViz).' },
  ],
  world: [
    { k: 'dist', label: 'Obstacle distance', min: 0.01, max: 5, step: .01, v: 1.2, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'bear', label: 'Bearing (off-centre)', min: -30, max: 30, step: 1, v: 0, unit: '°' },
    { k: 'tilt', label: 'Surface tilt', min: 0, max: 60, step: 1, v: 0, unit: '°' },
    { k: 'temp', label: 'Air temperature', min: 0, max: 45, step: 1, v: 28, unit: '°C', help: 'Sound travels faster in warm air; the driver assumes a fixed speed.' },
    { k: 'noise', label: 'Noise', min: 0, max: 30, step: 1, v: 3, unit: 'mm' },
  ],
  camera: { pos: [-1.6, 2.4, 3.4], target: [1.6, .2, 0] },
  validate(ctx) {
    const out = [], p = ctx.p('ping'), e = ctx.p('echo');
    if (!isPin(p)) out.push(['e', `ping: ${p} is not a DIO channel (0–21)`, 'TRIG has to be on a digital channel, 0 to 21.']);
    if (!isPin(e)) out.push(['e', `echo: ${e} is not a DIO channel (0–21)`, 'ECHO has to be on a digital channel, 0 to 21.']);
    if (isPin(p) && p === e) out.push(['e', 'ping and echo are the same channel', 'TRIG and ECHO are two different wires, so they need two different channels.']);
    if (!ctx.p('frame_id')) out.push(['w', 'frame_id is not set; RViz will not know where this sensor is']);
    return out;
  },
  startMsg: ctx => `Ultrasonic "${ctx.name}" on ping=${ctx.p('ping')} echo=${ctx.p('echo')}`,
  build(ctx) {
    const g = ctx.group, o = ctx.o;
    g.add(H.floor(12, 0, 24));
    const s = new THREE.Group(); s.position.set(0, .3, 0);
    const pcb = H.box(.03, .16, .36, 0x1f5fbf); s.add(pcb);
    [-.09, .09].forEach(z => { const c = H.cyl(.06, .08, 0xc9d3dc, { metalness: .7, roughness: .3 }); c.rotation.z = Math.PI / 2; c.position.set(.05, 0, z); s.add(c); const m = H.cyl(.045, .082, 0x10161c); m.rotation.z = Math.PI / 2; m.position.set(.052, 0, z); s.add(m); });
    g.add(s);
    const L = 4, cone = new THREE.Mesh(new THREE.ConeGeometry(Math.tan(.13) * L, L, 40, 1, true), H.glow(C.accent, .1));
    cone.rotation.z = Math.PI / 2; cone.position.set(L / 2, .3, 0); g.add(cone); o.cone = cone;
    o.ob = H.box(.06, .7, .9, C.warn); g.add(o.ob);
    o.wave = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 48), H.glow(C.accent, .9)); o.wave.rotation.y = Math.PI / 2; g.add(o.wave);
    o.l2 = H.label('2 cm'); o.l2.position.set(.02, .75, 0); g.add(o.l2);
    o.l4 = H.label('4 m limit', css.muted); o.l4.position.set(4, .9, 0); g.add(o.l4);
    const lim = H.line([[4, 0, -.7], [4, 0, .7]], C.bad); g.add(lim);
    o.read = 1.2; o.acc = 0;
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, a = rad(w.bear);
    o.ob.position.set(w.dist * Math.cos(a), .35, w.dist * Math.sin(a));
    o.ob.rotation.y = -a + rad(w.tilt);
    const c = 331.3 + .606 * w.temp, seen = Math.abs(w.bear) <= 7.5 && w.tilt <= 25;
    const echo = seen ? 2 * w.dist / c : Infinity;
    o.acc += dt;
    if (o.acc > .05) { o.acc = 0; let r = seen ? echo * 343 / 2 + gauss() * w.noise / 1000 : Infinity; if (r < .02 || r > 4) r = Infinity; o.read = r; }
    o.echo = echo;
    // animated ping (slowed down a lot so you can see it)
    const period = 1.6, ph = (t % period) / period, far = seen ? w.dist : 4.6;
    const out = ph < .5, x = out ? far * ph * 2 : (seen ? far * (1 - (ph - .5) * 2) : 4.6);
    o.wave.visible = out || seen; o.wave.position.set(x, .3, 0);
    const rr = Math.max(.02, Math.tan(.13) * x); o.wave.scale.set(rr, rr, 1);
    o.wave.material.color.setHex(out ? C.accent : C.blue); o.wave.material.opacity = out && !seen ? .9 * (1 - ph * 2) : .9;
    o.ob.material.color.setHex(Number.isFinite(o.read) ? C.accent : C.warn);
    ctx.readout(`range  ${f(o.read, 3)} m\necho   ${Number.isFinite(echo) ? (echo * 1000).toFixed(2) + ' ms' : 'none (timeout)'}\nsound  ${c.toFixed(0)} m/s`);
    const span = Number.isFinite(echo) ? clamp(echo * 1.5, .004, .04) : .04, e0 = span * .08;
    ctx.scope.wave([
      { name: `TRIG  ch${ctx.p('ping')}`, color: css.accent, step: true, label: '10 µs pulse', fn: tt => (tt > span * .02 && tt < span * .035 ? 1 : 0) },
      { name: `ECHO  ch${ctx.p('echo')}`, color: css.blue, step: true, label: Number.isFinite(echo) ? (echo * 1000).toFixed(2) + ' ms' : 'no echo', fn: tt => (tt > e0 && tt < e0 + (Number.isFinite(echo) ? echo : .038) ? 1 : 0) },
    ], span, s => (s * 1000).toFixed(1) + ' ms', Number.isFinite(echo) ? [{ t: e0 + echo, label: `÷2 × 343 = ${f(echo * 343 / 2, 3)} m`, color: css.yellow }] : [{ t: e0 + .038, label: 'gave up → inf', color: css.bad }]);
  },
  topics(ctx) {
    return { hz: 20, list: [{ name: `/${ctx.name}/range`, type: 'sensor_msgs/msg/Range', dir: 'pub',
      text: `${hdr(ctx, ctx.p('frame_id', ''))}\nradiation_type: 0\nfield_of_view: 0.26\nmin_range: 0.02\nmax_range: 4.0\nrange: ${f(ctx.o.read, 4)}` }] };
  },
});

/* ------------------------------------------------------------------ Sharp IR */
const sharpV = cm => (cm >= 7 ? Math.pow(27.86 / cm, 1 / 1.15) : 3.32 * (.15 + .85 * cm / 7));
register({
  id: 'sharp', name: 'Sharp IR', icon: '🔦', group: 'Distance', tagline: 'GP2Y0A21 infrared · 10 – 80 cm',
  what: 'Shines an infrared spot and looks at where the reflection lands on a tiny sensor strip (triangulation). It outputs a voltage, not a distance: near = high voltage, far = low voltage, and the curve is not a straight line.',
  tryThis: [
    'Move the obstacle from 80 cm to 10 cm. The voltage climbs slowly at first, then quickly. That bend is why the driver needs a formula.',
    'Now go <b>closer than 7 cm</b>. The voltage drops again, so the sensor reports a distance that is too far. This is the classic Sharp trap.',
    'Switch the surface to black. Triangulation barely cares about colour; only the noise grows.',
    'Set <code>port: 8</code> in the YAML. Sharp needs an <b>analog</b> input (22–25), so the driver refuses.',
  ],
  scopeTitle: 'output voltage vs distance',
  root: ['control_server', 'ros__parameters', 'sharp'], multi: true,
  yaml: wrap(`sharp:
  enabled: true
  sensors: ["left_ir"]
  left_ir:
    port: 22      # VMX analog input channel (22-25)
    frame_id: "left_ir_link"  # TF frame for the Range message`),
  knobs: [{ key: 'port', type: 'int', min: 0, max: 25, help: 'Analog inputs are channels 22–25.' }, { key: 'frame_id', type: 'text' }],
  world: [
    { k: 'dist', label: 'Obstacle distance', min: 1, max: 150, step: 1, v: 30, unit: 'cm' },
    { k: 'surf', label: 'Surface', type: 'select', v: 'white', options: [['white', 'white paper'], ['grey', 'grey card'], ['black', 'matt black']] },
    { k: 'sun', label: 'Direct sunlight', type: 'toggle', v: false, help: 'Sunlight is full of infrared and swamps the sensor.' },
  ],
  camera: { pos: [-.25, .75, 1.05], target: [.28, .16, 0] },
  validate(ctx) {
    const p = ctx.p('port');
    if (!(Number.isInteger(p) && p >= 22 && p <= 25)) return [['e', `port: ${p} is not an analog input (22–25)`, 'The Sharp sensor outputs a voltage, so it must go to an analog channel: 22, 23, 24 or 25.']];
    return [];
  },
  startMsg: ctx => `Sharp "${ctx.name}" on analog port ${ctx.p('port')}`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 30));
    const s = new THREE.Group(); s.position.set(0, .2, 0);
    s.add(H.box(.08, .1, .3, 0x12181e));
    const em = H.cyl(.03, .03, 0x7a1f3d, { emissive: 0xff2266, emissiveIntensity: .8 }); em.rotation.z = Math.PI / 2; em.position.set(.05, 0, -.09); s.add(em);
    const lens = H.cyl(.04, .03, 0x24384a, { metalness: .5 }); lens.rotation.z = Math.PI / 2; lens.position.set(.05, 0, .08); s.add(lens);
    g.add(s);
    o.psd = H.box(.01, .03, .16, 0x39485a); o.psd.position.set(-.09, .2, .08); g.add(o.psd);
    o.spot = H.sphere(.018, C.yellow, { emissive: C.yellow, emissiveIntensity: 1 }); g.add(o.spot);
    o.wall = H.box(.03, .5, .7, C.white); g.add(o.wall);
    o.beam = H.line([[0, 0, 0], [0, 0, 0]], C.pink); g.add(o.beam);
    o.back = H.line([[0, 0, 0], [0, 0, 0], [0, 0, 0]], C.yellow, { opacity: .8 }); g.add(o.back);
    o.dot = H.sphere(.02, C.pink, { emissive: C.pink, emissiveIntensity: 1 }); g.add(o.dot);
    const l = H.label('sensor strip (PSD)', css.muted, .3); l.position.set(-.09, .3, .08); g.add(l);
    o.read = Infinity; o.v = 0; o.acc = 0;
  },
  step(ctx, dt) {
    const { w, o } = ctx, d = w.dist / 100;
    o.wall.position.set(d + .015, .25, 0);
    o.wall.material.color.setHex(w.surf === 'white' ? 0xe8eef4 : w.surf === 'grey' ? 0x7d8894 : 0x1c2228);
    const hit = [d, .2, -.09 + Math.min(.09, d * .06)];
    H.setLine(o.beam, [[.05, .2, -.09], hit]);
    // reflected ray passes through the lens and lands on the strip: nearer object → spot further along
    const off = clamp(.012 / Math.max(d, .02), 0, .075), land = [-.09, .2, .08 + off];
    H.setLine(o.back, [hit, [.05, .2, .08], land]);
    o.spot.position.set(...land); o.dot.position.set(...hit);
    o.acc += dt;
    if (o.acc > .05) {
      o.acc = 0;
      const n = (w.surf === 'black' ? .05 : w.surf === 'grey' ? .02 : .01) * (w.sun ? 8 : 1);
      o.v = clamp(sharpV(w.dist) + gauss() * n, .05, 5);
      let r = 27.86 * Math.pow(o.v, -1.15) / 100; if (r < .1 || r > .8) r = Infinity; o.read = r;
    }
    const raw = Math.round(o.v / 5 * 4095), think = 27.86 * Math.pow(o.v, -1.15);
    ctx.readout(`voltage ${o.v.toFixed(2)} V\nADC raw ${raw}\nrange   ${f(o.read, 3)} m`);
    ctx.scope.curve({ fn: sharpV, x0: 0, x1: 150, y0: 0, y1: 3.6, xl: 'true distance (cm)', yl: 'volts', xd: 0, color: css.accent,
      bands: [{ a: 0, b: 10, color: 'rgba(255,107,107,.10)', label: 'too close' }, { a: 80, b: 150, color: 'rgba(255,181,71,.07)', label: 'too far → inf' }],
      marks: [{ x: w.dist, y: o.v, color: css.yellow, label: `real ${w.dist} cm → ${o.v.toFixed(2)} V` }],
      notes: [`driver computes ${think.toFixed(0)} cm`, Math.abs(think - w.dist) > 4 ? 'wrong! (see the curve)' : 'matches'] });
  },
  topics(ctx) {
    return { hz: 20, list: [{ name: `/${ctx.name}/range`, type: 'sensor_msgs/msg/Range', dir: 'pub',
      text: `${hdr(ctx, ctx.p('frame_id', ''))}\nradiation_type: 1\nfield_of_view: 0.26\nmin_range: 0.1\nmax_range: 0.8\nrange: ${f(ctx.o.read, 4)}` }] };
  },
});

/* ------------------------------------------------------------------ Parsec */
register({
  id: 'parsec', name: 'Parsec', icon: '🟦', group: 'Distance', tagline: 'multi-zone ToF · 16 or 64 zones · 2 cm – 4 m',
  what: 'A time-of-flight sensor that measures distance with light, and does it for a whole grid of zones at once. Think of it as 16 or 64 tiny range sensors looking in slightly different directions: a very low-resolution depth picture.',
  tryThis: [
    'Move the ball left/right and up/down. Only some squares in the grid change: each zone looks in its own direction.',
    'Switch from <b>16 to 64 zones</b>. Same field of view, cut into smaller pieces, so small objects are easier to find.',
    'Shrink the ball until it slips between the rays of the 4×4 grid, then try 8×8.',
    '<code>min_range</code> is always published. Remove <code>"grid"</code> from <code>publish_outputs</code> and that topic disappears.',
    'Change <code>transport</code> to <code>usb</code>: now <code>serial_port</code> matters and <code>can_id</code> is ignored.',
  ],
  scopeTitle: 'zone distances (mm)',
  root: ['control_server', 'ros__parameters', 'parsec'], multi: true,
  yaml: wrap(`parsec:
  enabled: true
  sensors: ["parsec"]
  parsec:
    transport: can            # can | usb
    can_id: 5                 # CAN only - must match device CANID (0..63)
    serial_port: /dev/ttyACM0 # USB only
    frame_id: "parsec_link"
    publish_rate_hz: 15
    publish_outputs: ["zones", "grid", "pointcloud"]  # any of: zones, grid, pointcloud`),
  knobs: [
    { key: 'transport', type: 'select', options: ['can', 'usb'] },
    { key: 'can_id', type: 'int', min: 0, max: 63, help: 'Must match the ID set on the device.' },
    { key: 'publish_rate_hz', type: 'int', min: 1, max: 60, help: 'How many readings per second.' },
    { key: 'publish_outputs', type: 'list', help: 'Comma separated: zones, grid, pointcloud.' },
  ],
  world: [
    { k: 'zones', label: 'Zones (set on the device)', type: 'select', v: 16, options: [[16, '16 (4 × 4)'], [64, '64 (8 × 8)']] },
    { k: 'wall', label: 'Wall distance', min: .3, max: 4.6, step: .05, v: 2.5, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'od', label: 'Ball distance', min: .1, max: 3, step: .05, v: 1.2, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'oz', label: 'Ball left / right', min: -1, max: 1, step: .02, v: .1, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'oy', label: 'Ball up / down', min: -.5, max: .8, step: .02, v: 0, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'or', label: 'Ball size', min: .03, max: .5, step: .01, v: .22, unit: 'm', fmt: v => v.toFixed(2) },
  ],
  camera: { pos: [-1.9, 1.9, 2.6], target: [1.2, .5, 0] },
  validate(ctx) {
    const out = [], tr = ctx.p('transport', 'can'), id = ctx.p('can_id');
    if (tr !== 'can' && tr !== 'usb') out.push(['e', `transport: "${tr}" must be can or usb`, 'transport can only be "can" or "usb".']);
    if (tr === 'can' && !(Number.isInteger(id) && id >= 0 && id <= 63)) out.push(['e', `can_id: ${id} is outside 0–63`, 'CAN IDs for the Parsec go from 0 to 63.']);
    const bad = (ctx.p('publish_outputs', []) || []).filter?.(x => !['zones', 'grid', 'pointcloud'].includes(x)) || [];
    bad.forEach(b => out.push(['w', `publish_outputs: "${b}" is not a known output (zones, grid, pointcloud)`]));
    return out;
  },
  startMsg: ctx => `Parsec "${ctx.name}" via ${ctx.p('transport', 'can') === 'usb' ? ctx.p('serial_port') : 'CAN id ' + ctx.p('can_id')} @ ${ctx.p('publish_rate_hz', 15)} Hz`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(12, 0, 24));
    const s = H.box(.06, .16, .16, 0x25364a); s.position.set(0, .6, 0); g.add(s);
    const w = H.cyl(.03, .02, 0x7f39fb, { emissive: 0x7f39fb, emissiveIntensity: .7 }); w.rotation.z = Math.PI / 2; w.position.set(.04, .6, 0); g.add(w);
    const post = H.cyl(.015, .6, 0x39485a); post.position.set(0, .3, 0); g.add(post);
    o.wall = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3), new THREE.MeshStandardMaterial({ color: 0x2b3d4f, transparent: true, opacity: .55, side: THREE.DoubleSide })); o.wall.rotation.y = -Math.PI / 2; g.add(o.wall);
    o.ball = H.sphere(1, C.warn); g.add(o.ball);
    const N = 64, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    o.rays = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .55 })); o.rays.frustumCulled = false; g.add(o.rays);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    o.pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: .09, vertexColors: true })); o.pts.frustumCulled = false; g.add(o.pts);
    o.d = []; o.acc = 1;
  },
  step(ctx, dt) {
    const { w, o } = ctx, n = w.zones === 64 ? 8 : 4, fov = rad(45), S = [0, .6, 0];
    o.wall.position.set(w.wall, 1.5, 0); o.ball.position.set(w.od, .6 + w.oy, w.oz); o.ball.scale.setScalar(w.or);
    o.acc += dt; const rate = clamp(ctx.p('publish_rate_hz', 15), 1, 60);
    if (o.acc >= 1 / rate) {
      o.acc = 0;
      const prims = [{ type: 'plane', n: [1, 0, 0], k: w.wall }, { type: 'plane', n: [0, 1, 0], k: 0 }, { type: 'sphere', c: [w.od, .6 + w.oy, w.oz], r: w.or }];
      const P = o.rays.geometry.attributes.position, K = o.rays.geometry.attributes.color, PP = o.pts.geometry.attributes.position, PK = o.pts.geometry.attributes.color;
      o.d = [];
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const i = r * n + c, yaw = ((c + .5) / n - .5) * fov, pit = (.5 - (r + .5) / n) * fov;
        let d = [1, Math.tan(pit), Math.tan(yaw)]; const L = Math.hypot(...d); d = d.map(x => x / L);
        const h = ray3(S, d, prims), mm = h.t * 1000 + gauss() * 4, ok = mm >= 20 && mm <= 4000, tt = ok ? h.t : 4;
        o.d[i] = ok ? Math.round(mm) : -2;
        const col = ok ? turbo(h.t / 4) : [.25, .3, .35], e = [S[0] + d[0] * tt, S[1] + d[1] * tt, S[2] + d[2] * tt];
        P.setXYZ(i * 2, ...S); P.setXYZ(i * 2 + 1, ...e); K.setXYZ(i * 2, ...col); K.setXYZ(i * 2 + 1, ...col);
        PP.setXYZ(i, ...(ok ? e : [0, -9, 0])); PK.setXYZ(i, ...col);
      }
      o.rays.geometry.setDrawRange(0, n * n * 2); o.pts.geometry.setDrawRange(0, n * n);
      [P, K, PP, PK].forEach(a => { a.needsUpdate = true; });
    }
    const valid = o.d.filter(x => x > 0), mn = valid.length ? Math.min(...valid) : Infinity;
    o.min = mn / 1000; o.n = n;
    ctx.readout(`min_range ${f(o.min, 3)} m\nzones     ${n * n}`);
    ctx.scope.grid(n, n, (r, c) => { const v = o.d[r * n + c]; return { rgb: v > 0 ? turbo(v / 4000) : [.2, .25, .3], label: v > 0 ? String(v) : '×' }; },
      [`nearest zone: ${Number.isFinite(mn) ? mn + ' mm' : 'none'}`, `${n} × ${n} zones, ~45° view`, 'red = near, blue = far', '× = invalid (-2)', 'as seen from the sensor']);
  },
  topics(ctx) {
    const o = ctx.o, outs = ctx.p('publish_outputs', []) || [], fr = ctx.p('frame_id', 'parsec_link'), n = o.n || 4, hz = clamp(ctx.p('publish_rate_hz', 15), 1, 60);
    const list = [{ name: `/${ctx.name}/min_range`, type: 'sensor_msgs/msg/Range', dir: 'pub', text: `${hdr(ctx, fr)}\nradiation_type: 1\nmin_range: 0.02\nmax_range: 4.0\nrange: ${f(o.min, 4)}` }];
    if (outs.includes('zones')) list.push({ name: `/${ctx.name}/zones`, type: 'studica_control/msg/ParsecZoneMsg', dir: 'pub', text: `${hdr(ctx, fr)}\nseq: ${Math.floor(ctx.t * hz) % 256}\nzones: ${n * n}\nfdist:\n${Array.from({ length: n }, (_, r) => '  ' + (o.d || []).slice(r * n, r * n + n).map(v => '- ' + v).join('  ')).join('\n')}` });
    if (outs.includes('grid')) list.push({ name: `/${ctx.name}/grid`, type: 'sensor_msgs/msg/Image', dir: 'pub', note: 'raw pixels: view it in RViz, not with echo', text: `${hdr(ctx, fr)}\nheight: ${n}\nwidth: ${n}\nencoding: 16UC1\nis_bigendian: 0\nstep: ${n * 2}\ndata: [${(o.d || []).slice(0, 4).map(v => `${Math.max(v, 0) & 255}, ${Math.max(v, 0) >> 8}`).join(', ')}, '...']` });
    if (outs.includes('pointcloud')) list.push({ name: `/${ctx.name}/pointcloud`, type: 'sensor_msgs/msg/PointCloud2', dir: 'pub', note: '3D points: add it as a PointCloud2 display in RViz', text: `${hdr(ctx, fr)}\nheight: 1\nwidth: ${(o.d || []).filter(v => v > 0).length}\nfields: [x, y, z]\npoint_step: 12\nis_dense: false\ndata: '...'` });
    return { hz, list };
  },
});

/* ------------------------------------------------------------------ Lidar (external driver) */
const ROOM = { segs: [[-2.5, -2, 2.5, -2], [2.5, -2, 2.5, 2], [2.5, 2, -2.5, 2], [-2.5, 2, -2.5, -2], [.9, .5, 1.7, .5], [1.7, .5, 1.7, 1.3], [1.7, 1.3, .9, 1.3], [.9, 1.3, .9, .5], [-2.5, -.6, -1.5, -.6]], pillar: [-1.2, 1.1, .25] };
register({
  id: 'lidar', name: 'Lidar', icon: '🌀', group: 'Vision', tagline: '2D laser scanner · runs its own ROS driver', external: true,
  what: 'A laser range finder on a spinning head. Every turn it measures hundreds of distances all around the robot and publishes them as one <code>LaserScan</code> message: the robot\'s floor-plan view of the room. It is not part of <code>studica_control</code>; it comes with its own driver package, so parameter names differ by model. The ones here are typical.',
  tryThis: [
    'Drive the robot around with the sliders. The <b>scan plot</b> below is what the robot believes the room looks like, always from its own point of view.',
    'Lower <code>samples_per_scan</code> to 60. Thin things like the pillar can fall between two beams.',
    'Set <code>angle_min: -90</code> and <code>angle_max: 90</code>: the robot now only sees in front. Anything behind is unknown.',
    'Reduce <code>range_max</code> to 2.0 and watch far walls turn into <code>.inf</code>.',
    'Move the person in front of the robot: everything behind them is in shadow. A lidar cannot see through things.',
  ],
  scopeTitle: 'what the robot sees (forward is up)',
  root: ['lidar_node', 'ros__parameters'], noEnable: true, node: 'lidar_node',
  yaml: `# Typical 2D lidar driver settings. Your model's package may use
# slightly different names. Check its own params file.
lidar_node:
  ros__parameters:
    frame_id: "laser_frame"
    topic: "scan"
    angle_min: -180.0        # degrees, right-hand limit of the sweep
    angle_max: 180.0         # degrees, left-hand limit of the sweep
    range_min: 0.12          # metres, closer than this is ignored
    range_max: 8.0           # metres, farther than this is ignored
    scan_frequency: 8.0      # turns per second (Hz)
    samples_per_scan: 360    # measurements in one full turn
`,
  knobs: [
    { key: 'angle_min', type: 'num', min: -180, max: 180, step: 5 }, { key: 'angle_max', type: 'num', min: -180, max: 180, step: 5 },
    { key: 'range_min', type: 'num', min: 0, max: 2, step: .01 }, { key: 'range_max', type: 'num', min: .5, max: 12, step: .5 },
    { key: 'scan_frequency', type: 'num', min: 1, max: 20, step: 1 }, { key: 'samples_per_scan', type: 'int', min: 12, max: 720, step: 12 },
    { key: 'topic', type: 'text' },
  ],
  world: [
    { k: 'rx', label: 'Robot x', min: -2.2, max: 2.2, step: .02, v: -.6, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'ry', label: 'Robot y', min: -1.7, max: 1.7, step: .02, v: -.9, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'th', label: 'Robot heading', min: -180, max: 180, step: 1, v: 35, unit: '°' },
    { k: 'px', label: 'Person position', min: -2.2, max: 2.2, step: .02, v: .6, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'noise', label: 'Noise', min: 0, max: 60, step: 1, v: 8, unit: 'mm' },
    { k: 'slow', label: 'Slow motion', type: 'toggle', v: true, help: 'Real lidars spin too fast to watch.' },
  ],
  camera: { pos: [-.3, 5.2, 4.4], target: [0, 0, .2] },
  validate(ctx) {
    const out = [], a0 = ctx.p('angle_min'), a1 = ctx.p('angle_max'), r0 = ctx.p('range_min'), r1 = ctx.p('range_max'), n = ctx.p('samples_per_scan'), fq = ctx.p('scan_frequency');
    for (const [k, v] of [['angle_min', a0], ['angle_max', a1], ['range_min', r0], ['range_max', r1], ['samples_per_scan', n], ['scan_frequency', fq]]) if (typeof v !== 'number') out.push(['e', `${k} must be a number (got ${v})`, `${k} is missing or not a number.`]);
    if (out.length) return out;
    if (a0 >= a1) out.push(['e', 'angle_min must be smaller than angle_max', 'The sweep goes from angle_min up to angle_max, so angle_min has to be the smaller one.']);
    if (r0 >= r1) out.push(['e', 'range_min must be smaller than range_max', 'range_min has to be smaller than range_max.']);
    if (n < 4 || n > 2000) out.push(['e', `samples_per_scan: ${n} is not realistic`, 'Use somewhere between 12 and 720 samples per turn.']);
    if (fq <= 0 || fq > 30) out.push(['e', `scan_frequency: ${fq} Hz is outside what the motor can do`, 'Small lidars spin at roughly 5–15 turns per second.']);
    return out;
  },
  startMsg: ctx => `lidar publishing /${ctx.p('topic', 'scan')} at ${ctx.p('scan_frequency')} Hz`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(8, 0, 16));
    ROOM.segs.forEach((s, i) => { const len = Math.hypot(s[2] - s[0], s[3] - s[1]), b = H.box(len, i < 4 ? .5 : .4, .05, i < 4 ? 0x2b3d4f : 0x41607c); b.position.set((s[0] + s[2]) / 2, i < 4 ? .25 : .2, -(s[1] + s[3]) / 2); b.rotation.y = Math.atan2(s[3] - s[1], s[2] - s[0]); g.add(b); });
    const top = H.box(.8, .4, .8, 0x41607c); top.position.set(1.3, .2, -.9); g.add(top);
    const pl = H.cyl(ROOM.pillar[2], .5, 0x41607c); pl.position.set(ROOM.pillar[0], .25, -ROOM.pillar[1]); g.add(pl);
    o.person = H.cyl(.16, .9, C.warn); g.add(o.person);
    o.bot = new THREE.Group(); const base = H.cyl(.18, .1, 0x25364a, {}, 6); base.position.y = .07; o.bot.add(base);
    o.head = H.cyl(.06, .05, 0x10161c); o.head.position.y = .16; o.bot.add(o.head);
    const nose = H.box(.12, .03, .04, C.accent); nose.position.set(.14, .13, 0); o.bot.add(nose); g.add(o.bot);
    const M = 720, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(M * 3), 3));
    o.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: .09, vertexColors: true, depthTest: false })); o.pts.frustumCulled = false; o.pts.renderOrder = 5; g.add(o.pts);
    o.beam = H.line([[0, 0, 0], [0, 0, 0]], C.bad); o.beam.frustumCulled = false; g.add(o.beam);
    o.r = []; o.ph = 0; o.last = -1;
  },
  step(ctx, dt) {
    const { w, o } = ctx, p = k => ctx.p(k), n = Math.round(clamp(p('samples_per_scan'), 4, 720)), a0 = rad(p('angle_min')), a1 = rad(p('angle_max'));
    const rmin = p('range_min'), rmax = p('range_max'), fq = p('scan_frequency'), th = rad(w.th);
    o.bot.position.set(w.rx, 0, -w.ry); o.bot.rotation.y = th; o.person.position.set(w.px, .45, -.2);
    const circles = [ROOM.pillar, [w.px, .2, .16]], full = Math.PI * 2, per = full / n;
    const one = k => { const a = -Math.PI + k * per; let r = ray2(w.rx, w.ry, th + a, ROOM.segs, circles) + gauss() * w.noise / 1000; if (a < a0 - 1e-6 || a > a1 + 1e-6) r = NaN; else if (r < rmin || r > rmax) r = Infinity; o.r[k] = r; };
    if (o.r.length !== n) { o.r = []; for (let k = 0; k < n; k++) one(k); }
    o.ph += dt * fq * (w.slow ? .06 : 1); const cur = Math.floor((o.ph % 1) * n);
    let k = o.last; const steps = Math.min(n, ((cur - o.last + n) % n) + (dt * fq * (w.slow ? .06 : 1) >= 1 ? n : 0));
    for (let i = 0; i < steps; i++) { k = (k + 1) % n; one(k); } o.last = cur;
    const P = o.pts.geometry.attributes.position, K = o.pts.geometry.attributes.color;
    for (let i = 0; i < n; i++) {
      const a = th - Math.PI + i * per, r = o.r[i], ok = Number.isFinite(r), age = ((cur - i + n) % n) / n, b = .35 + .65 * (1 - age);
      P.setXYZ(i, ok ? w.rx + Math.cos(a) * r : 0, ok ? .16 : -9, ok ? -(w.ry + Math.sin(a) * r) : 0); K.setXYZ(i, .3 * b, 1 * b, .65 * b);
    }
    o.pts.geometry.setDrawRange(0, n); P.needsUpdate = K.needsUpdate = true;
    const ca = th - Math.PI + cur * per, cr = Number.isFinite(o.r[cur]) ? o.r[cur] : (Number.isNaN(o.r[cur]) ? 0 : rmax);
    H.setLine(o.beam, [[w.rx, .16, -w.ry], [w.rx + Math.cos(ca) * cr, .16, -(w.ry + Math.sin(ca) * cr)]]); o.head.rotation.y = ca;
    const inFov = o.r.filter(x => !Number.isNaN(x)), hits = inFov.filter(Number.isFinite);
    const fi = Math.round((0 + Math.PI) / per) % n; o.front = o.r[fi];
    ctx.readout(`ahead   ${f(o.front, 2)} m\nnearest ${hits.length ? Math.min(...hits).toFixed(2) : '.inf'} m\nbeams   ${inFov.length}`);
    // polar plot, robot frame, forward = up
    const sc = ctx.scope, g = sc.g; sc.clear(); const cx = sc.w * .36, cy = sc.h * .56, R = Math.min(sc.h * .5, sc.w * .32), view = Math.min(rmax, 5), px = R / view;
    g.fillStyle = 'rgba(79,179,255,.07)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, -Math.PI / 2 - a1, -Math.PI / 2 - a0); g.closePath(); g.fill();
    g.strokeStyle = css.line; for (let m = 1; m <= view; m++) { g.beginPath(); g.arc(cx, cy, m * px, 0, 7); g.stroke(); sc.text(m + ' m', cx + 3, cy - m * px + 11, css.muted, '700 9px "JetBrains Mono", monospace'); }
    g.fillStyle = css.accent; for (let i = 0; i < n; i++) { const r = o.r[i]; if (!Number.isFinite(r) || r > view) continue; const a = -Math.PI + i * per; g.fillRect(cx - Math.sin(a) * r * px - 1.5, cy - Math.cos(a) * r * px - 1.5, 3, 3); }
    g.fillStyle = css.yellow; g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx - 6, cy + 6); g.lineTo(cx + 6, cy + 6); g.closePath(); g.fill();
    const inc = (a1 - a0) / Math.max(1, inFov.length - 1);
    [`${inFov.length} beams over ${deg(a1 - a0).toFixed(0)}°`, `one every ${deg(inc).toFixed(2)}°`, `gap at 3 m: ${(Math.tan(inc) * 300).toFixed(1)} cm`, `${fq} scans per second`, 'blue wedge = field of view'].forEach((s, i) => sc.text(s, sc.w * .7, 24 + i * 17, i ? css.muted : css.yellow));
    o.inc = inc; o.count = inFov.length;
  },
  topics(ctx) {
    const o = ctx.o, p = k => ctx.p(k), r = (o.r || []).filter(x => !Number.isNaN(x));
    return { hz: clamp(p('scan_frequency'), 1, 30), list: [{ name: `/${ctx.p('topic', 'scan')}`, type: 'sensor_msgs/msg/LaserScan', dir: 'pub',
      text: `${hdr(ctx, p('frame_id'))}\nangle_min: ${f(rad(p('angle_min')), 4)}\nangle_max: ${f(rad(p('angle_max')), 4)}\nangle_increment: ${f(o.inc || 0, 5)}\ntime_increment: ${f(1 / p('scan_frequency') / Math.max(1, p('samples_per_scan')), 6)}\nscan_time: ${f(1 / p('scan_frequency'), 4)}\nrange_min: ${p('range_min')}\nrange_max: ${p('range_max')}\nranges: [${r.slice(0, 6).map(v => f(v, 3)).join(', ')}, '... ${Math.max(0, r.length - 6)} more']\nintensities: []` }] };
  },
});

/* ------------------------------------------------------------------ Depth camera (external driver) */
register({
  id: 'depth', name: 'Depth camera', icon: '📷', group: 'Vision', tagline: 'RGB-D camera · runs its own ROS driver', external: true,
  what: 'A camera where every pixel stores a <b>distance</b> instead of a colour. From that one picture the driver can also build a 3D point cloud. Like the lidar, it is not part of <code>studica_control</code>; it uses the camera maker\'s ROS package, and the parameter names here are typical, not exact.',
  tryThis: [
    'Bring the ball closer than <code>min_depth</code>. It turns black: too close to measure. Depth cameras have a blind zone right in front.',
    'Raise the resolution and the fps and watch the <b>data rate</b>. This is why depth cameras can choke a Raspberry Pi or Wi-Fi.',
    'Narrow <code>horizontal_fov</code> to 40: you see less of the room, but each pixel covers less, so detail improves.',
    'Push the noise up. Depth error grows with distance, so the far wall goes fuzzy first.',
    'Set <code>enable_point_cloud: false</code>. The 3D dots disappear and so does the <code>points</code> topic.',
  ],
  scopeTitle: 'depth image (red = near, blue = far, black = no data)',
  root: ['camera', 'ros__parameters'], noEnable: true, node: 'camera',
  yaml: `# Typical depth-camera driver settings. Names vary by brand
# (Orbbec, RealSense...). Check your camera package's launch file.
camera:
  ros__parameters:
    camera_name: "camera"
    depth_width: 640           # pixels
    depth_height: 480          # pixels
    depth_fps: 30              # pictures per second
    min_depth: 0.3             # metres, closer reads as 0 (no data)
    max_depth: 4.0             # metres, farther reads as 0 (no data)
    horizontal_fov: 60.0       # degrees
    enable_point_cloud: true
`,
  knobs: [
    { key: 'depth_width', type: 'int', min: 160, max: 1280, step: 160 }, { key: 'depth_height', type: 'int', min: 120, max: 800, step: 120 },
    { key: 'depth_fps', type: 'int', min: 1, max: 60 }, { key: 'min_depth', type: 'num', min: 0, max: 2, step: .05 }, { key: 'max_depth', type: 'num', min: 1, max: 10, step: .5 },
    { key: 'horizontal_fov', type: 'num', min: 30, max: 110, step: 5 }, { key: 'enable_point_cloud', type: 'bool' },
  ],
  world: [
    { k: 'od', label: 'Ball distance', min: .1, max: 3.2, step: .05, v: 1.3, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'oz', label: 'Ball left / right', min: -1.2, max: 1.2, step: .02, v: -.3, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'or', label: 'Ball size', min: .05, max: .5, step: .01, v: .25, unit: 'm', fmt: v => v.toFixed(2) },
    { k: 'noise', label: 'Depth noise', min: 0, max: 10, step: .5, v: 2, help: 'Error grows with the square of the distance.' },
  ],
  camera: { pos: [-2.2, 2.2, 2.8], target: [1.5, .5, 0] },
  validate(ctx) {
    const out = [];
    for (const k of ['depth_width', 'depth_height', 'depth_fps', 'min_depth', 'max_depth', 'horizontal_fov']) if (typeof ctx.p(k) !== 'number' || ctx.p(k) <= 0) out.push(['e', `${k} must be a positive number`, `${k} is missing or not a positive number.`]);
    if (out.length) return out;
    if (ctx.p('min_depth') >= ctx.p('max_depth')) out.push(['e', 'min_depth must be smaller than max_depth', 'min_depth has to be smaller than max_depth.']);
    if (ctx.p('horizontal_fov') >= 170) out.push(['e', 'horizontal_fov is too wide for a normal lens', 'Keep the field of view under about 120°.']);
    const mb = ctx.p('depth_width') * ctx.p('depth_height') * 2 * ctx.p('depth_fps') / 1e6;
    if (mb > 40) out.push(['w', `depth stream is ${mb.toFixed(0)} MB/s uncompressed. Expect dropped frames on a Pi`]);
    return out;
  },
  startMsg: ctx => `depth stream ${ctx.p('depth_width')}x${ctx.p('depth_height')} @ ${ctx.p('depth_fps')} fps`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(10, 0, 20));
    const cam = H.box(.08, .08, .34, 0x12181e); cam.position.set(0, .6, 0); g.add(cam);
    [-.1, 0, .1].forEach((z, i) => { const l = H.cyl(.025, .02, i === 1 ? 0x7a1f3d : 0x24384a, i === 1 ? { emissive: 0xff2266, emissiveIntensity: .6 } : {}); l.rotation.z = Math.PI / 2; l.position.set(.045, .6, z); g.add(l); });
    const post = H.cyl(.015, .6, 0x39485a); post.position.set(0, .3, 0); g.add(post);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.6), new THREE.MeshStandardMaterial({ color: 0x2b3d4f, transparent: true, opacity: .35, side: THREE.DoubleSide })); wall.rotation.y = -Math.PI / 2; wall.position.set(3.5, 1.3, 0); g.add(wall);
    const box = new THREE.Mesh(new THREE.BoxGeometry(.6, .7, .6), new THREE.MeshStandardMaterial({ color: 0x41607c, transparent: true, opacity: .45 })); box.position.set(2.3, .35, .9); g.add(box);
    o.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: C.warn, transparent: true, opacity: .45 })); g.add(o.ball);
    o.COLS = 64; const M = 64 * 64, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(M * 3), 3));
    o.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: .035, vertexColors: true })); o.pts.frustumCulled = false; g.add(o.pts);
    o.fr = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 6), 3)), new THREE.LineBasicMaterial({ color: C.blue, transparent: true, opacity: .5 })); o.fr.frustumCulled = false; g.add(o.fr);
    o.img = null; o.acc = 1; o.depth = [];
  },
  step(ctx, dt) {
    const { w, o } = ctx, p = k => ctx.p(k), cols = o.COLS, rows = clamp(Math.round(cols * p('depth_height') / p('depth_width')), 8, 64);
    const hf = rad(clamp(p('horizontal_fov'), 10, 160)), tx = Math.tan(hf / 2), ty = tx * rows / cols, S = [0, .6, 0], mn = p('min_depth'), mx = p('max_depth');
    o.ball.position.set(w.od, .6, w.oz); o.ball.scale.setScalar(w.or);
    o.acc += dt;
    if (o.acc >= 1 / clamp(p('depth_fps'), 1, 60)) {
      o.acc = 0; o.rows = rows;
      const prims = [{ type: 'plane', n: [1, 0, 0], k: 3.5 }, { type: 'plane', n: [0, 1, 0], k: 0 }, { type: 'box', min: [2, 0, .6], max: [2.6, .7, 1.2] }, { type: 'sphere', c: [w.od, .6, w.oz], r: w.or }];
      const P = o.pts.geometry.attributes.position, K = o.pts.geometry.attributes.color, pc = p('enable_point_cloud') !== false; let n = 0;
      if (!o.img || o.img.width !== cols || o.img.height !== rows) o.img = new ImageData(cols, rows);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const d = [1, (.5 - (r + .5) / rows) * 2 * ty, ((c + .5) / cols - .5) * 2 * tx], L = Math.hypot(d[0], d[1], d[2]), h = ray3(S, d.map(x => x / L), prims), zt = h.t / L;
        let z = zt + gauss() * w.noise * .002 * zt * zt; const ok = z >= mn && z <= mx; if (!ok) z = 0;
        o.depth[r * cols + c] = z; const col = ok ? turbo((z - mn) / (mx - mn)) : [0, 0, 0], i4 = (r * cols + c) * 4;
        o.img.data[i4] = col[0] * 255; o.img.data[i4 + 1] = col[1] * 255; o.img.data[i4 + 2] = col[2] * 255; o.img.data[i4 + 3] = 255;
        if (ok && pc) { P.setXYZ(n, z, S[1] + d[1] * z, d[2] * z); K.setXYZ(n, ...col); n++; }
      }
      o.pts.geometry.setDrawRange(0, n); P.needsUpdate = K.needsUpdate = true; o.np = n;
      const F = o.fr.geometry.attributes.position, far = Math.min(mx, 3.5), cs = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [far, S[1] + a * ty * far, b * tx * far]);
      cs.forEach((cn, i) => { F.setXYZ(i * 4, ...S); F.setXYZ(i * 4 + 1, ...cn); F.setXYZ(i * 4 + 2, ...cn); F.setXYZ(i * 4 + 3, ...cs[(i + 1) % 4]); }); F.needsUpdate = true;
    }
    const centre = o.depth[Math.floor((o.rows || rows) / 2) * cols + cols / 2] || 0, mb = p('depth_width') * p('depth_height') * 2 * p('depth_fps') / 1e6;
    o.centre = centre;
    ctx.readout(`centre pixel ${centre ? centre.toFixed(2) + ' m' : 'no data'}\ndata rate    ${mb.toFixed(1)} MB/s`);
    const sc = ctx.scope, g = sc.g; sc.clear();
    if (o.img) {
      const tmp = o.tmp || (o.tmp = document.createElement('canvas')); tmp.width = cols; tmp.height = o.img.height; tmp.getContext('2d').putImageData(o.img, 0, 0);
      const hh = sc.h - 20, ww = Math.min(sc.w * .55, hh * cols / o.img.height), h2 = ww * o.img.height / cols; g.imageSmoothingEnabled = false; g.drawImage(tmp, 10, (sc.h - h2) / 2, ww, h2);
      g.strokeStyle = css.text; g.strokeRect(10 + ww / 2 - 5, sc.h / 2 - 5, 10, 10);
      [`${p('depth_width')} × ${p('depth_height')} @ ${p('depth_fps')} fps`, `= ${mb.toFixed(1)} MB every second`, `shown here at ${cols} × ${o.img.height}`, `usable: ${mn} m to ${mx} m`, `1 pixel at 2 m ≈ ${(2 * 2 * tx / p('depth_width') * 1000).toFixed(1)} mm wide`].forEach((s, i) => sc.text(s, ww + 26, 26 + i * 17, i ? css.muted : css.yellow));
    }
  },
  topics(ctx) {
    const o = ctx.o, p = k => ctx.p(k), n = p('camera_name') || 'camera', W = p('depth_width'), Hh = p('depth_height'), fx = W / 2 / Math.tan(rad(p('horizontal_fov')) / 2), fr = `${n}_depth_optical_frame`, hz = clamp(p('depth_fps'), 1, 60);
    const mm = Math.round((o.centre || 0) * 1000);
    const list = [
      { name: `/${n}/depth/image_raw`, type: 'sensor_msgs/msg/Image', dir: 'pub', note: 'each pixel is 2 bytes: distance in millimetres', text: `${hdr(ctx, fr)}\nheight: ${Hh}\nwidth: ${W}\nencoding: 16UC1\nis_bigendian: 0\nstep: ${W * 2}\ndata: ['...', ${mm & 255}, ${mm >> 8}, '...']   # centre pixel = ${mm} mm` },
      { name: `/${n}/depth/camera_info`, type: 'sensor_msgs/msg/CameraInfo', dir: 'pub', note: 'the lens maths: needed to turn pixels into 3D points', text: `${hdr(ctx, fr)}\nheight: ${Hh}\nwidth: ${W}\ndistortion_model: plumb_bob\nk: [${fx.toFixed(1)}, 0.0, ${(W / 2).toFixed(1)},\n    0.0, ${fx.toFixed(1)}, ${(Hh / 2).toFixed(1)},\n    0.0, 0.0, 1.0]` },
    ];
    if (p('enable_point_cloud') !== false) list.push({ name: `/${n}/depth/points`, type: 'sensor_msgs/msg/PointCloud2', dir: 'pub', note: 'add as a PointCloud2 display in RViz', text: `${hdr(ctx, fr)}\nheight: ${Hh}\nwidth: ${W}\nfields: [x, y, z]\npoint_step: 16\nrow_step: ${W * 16}\nis_dense: false\ndata: '...'` });
    return { hz, list };
  },
});
