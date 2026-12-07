// Studica quick quiz: sensor basics + terminal commands, each with a small 3D model.
import { THREE, H, C, css, clamp, rad } from '../../sensors/js/core.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const $ = id => document.getElementById(id);
const frac = v => v - Math.floor(v);
// labels a bit larger than the Sensor Lab's, so they read on a phone
const L = (text, color, scale = 1) => H.label(text, color, scale * 1.5);
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ============================== 3D models ==============================
   Each model returns { cam:[x,y,z], target:[x,y,z], cap:'caption', step(t,dt) }.
   step() may return a readout string for the top-right box.                */
function tube(points, color, r = .025) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, r, 10, false), H.mat(color, { roughness: .4 }));
  m.userData.curve = curve; return m;
}
function wheel(r, w, spokes = 5) {
  const g = new THREE.Group();
  const tyre = H.cyl(r, w, 0x1b2228); tyre.rotation.x = Math.PI / 2; g.add(tyre);
  const hub = H.cyl(r * .72, w * 1.05, 0x3a4c5e); hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let i = 0; i < spokes; i++) { const s = H.box(r * 1.3, r * .14, w * 1.1, C.warn); s.rotation.z = i * Math.PI / spokes; g.add(s); }
  return g;
}
function folder(w, h, d, color) {
  const g = new THREE.Group();
  const b = H.box(w, h, d, color); b.position.y = h / 2; g.add(b);
  const tab = H.box(w * .4, h * .25, d, color); tab.position.set(-w * .3, h + h * .12, 0); g.add(tab);
  return g;
}
function terminalBox() {
  const g = new THREE.Group();
  g.add(H.box(.9, .62, .08, 0x0b1016));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.8, .5), new THREE.MeshBasicMaterial({ color: 0x05090d }));
  scr.position.z = .041; g.add(scr);
  const pr = L('$ _', css.accent, .9); pr.position.set(-.18, .1, .06); g.add(pr);
  const st = H.box(.12, .3, .12, 0x2b3d4f); st.position.y = -.45; g.add(st);
  g.userData.screen = scr; return g;
}

const MODELS = {
  sonar({ dist }) {
    const g = this.g;
    g.add(H.floor(12, 0, 24));
    const s = new THREE.Group(); s.position.set(0, .3, 0);
    s.add(H.box(.03, .16, .36, 0x1f5fbf));
    [-.09, .09].forEach(z => { const c = H.cyl(.06, .08, 0xc9d3dc, { metalness: .7, roughness: .3 }); c.rotation.z = Math.PI / 2; c.position.set(.05, 0, z); s.add(c); });
    g.add(s);
    const l1 = L('sonar'); l1.position.set(0, .62, 0); g.add(l1);
    const wall = H.box(.08, .9, 1.2, C.warn); wall.position.set(dist, .45, 0); g.add(wall);
    const lw = L(dist + ' m', css.warn); lw.position.set(dist, 1.1, 0); g.add(lw);
    g.add(H.line([[4, .01, -.8], [4, .01, .8]], C.bad));
    const l4 = L('4 m limit', css.bad, .9); l4.position.set(4, .25, .9); g.add(l4);
    const wave = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 48), H.glow(C.accent, .9)); wave.rotation.y = Math.PI / 2; g.add(wave);
    const seen = dist <= 4, echo = 2 * dist / 343;
    return {
      cam: [-1.2, 2.3, 3.6], target: [Math.min(dist, 4.2) / 2 + .2, .3, 0],
      cap: seen ? 'Green ring = sound going out. Blue = the echo coming back.' : 'The sound fades before it reaches the wall, so no echo ever comes back.',
      step(t) {
        const ph = frac(t / 2), far = seen ? dist : 4.4, out = ph < .5;
        const x = out ? far * ph * 2 : far * (1 - (ph - .5) * 2);
        wave.visible = out || seen; wave.position.set(x, .3, 0);
        const rr = Math.max(.03, Math.tan(.13) * x); wave.scale.set(rr, rr, 1);
        wave.material.color.setHex(out ? C.accent : C.blue);
        wave.material.opacity = seen ? .9 : .9 * (1 - ph * 2);
        return seen ? `echo time  ${(echo * 1000).toFixed(2)} ms\n× 343 m/s ÷ 2\nrange      ${dist.toFixed(2)} m` : `echo time  none\nrange      inf`;
      },
    };
  },

  encoder() {
    const g = this.g, N = 12, R = .9;
    const disc = new THREE.Group(); g.add(disc);
    const body = H.cyl(R, .06, 0x6b7f93, { metalness: .5, roughness: .4 }); body.rotation.x = Math.PI / 2; disc.add(body);
    const holeMat = new THREE.MeshBasicMaterial({ color: 0x0a1118, side: THREE.DoubleSide });
    for (let i = 0; i < N; i++) {
      const seg = new THREE.Mesh(new THREE.RingGeometry(R * .7, R * .94, 6, 1, i / N * Math.PI * 2, Math.PI / N), holeMat);
      seg.position.z = .032; disc.add(seg);
      const back = seg.clone(); back.position.z = -.032; disc.add(back);
    }
    const shaft = H.cyl(.1, .9, 0xc9d3dc, { metalness: .8, roughness: .3 }); shaft.rotation.x = Math.PI / 2; shaft.position.z = -.4; g.add(shaft);
    const motor = H.cyl(.36, .7, 0x1b2a38); motor.rotation.x = Math.PI / 2; motor.position.z = -1.1; g.add(motor);
    // A on the left, B on the right: a whole number of slots apart plus a quarter slot, so B lags A by a quarter cycle
    const sens = [['A', Math.PI, C.accent, css.accent], ['B', -.25 * Math.PI * 2 / N, C.blue, css.blue]].map(([n, a, col, cc]) => {
      const fork = new THREE.Group(), r = R * .82;
      fork.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); fork.rotation.z = a - Math.PI / 2;
      [-.1, .1].forEach(z => { const p = H.box(.12, .26, .05, 0x22313f); p.position.set(0, .03, z); fork.add(p); });
      const bridge = H.box(.12, .06, .25, 0x22313f); bridge.position.y = .18; fork.add(bridge);
      const led = H.sphere(.045, col, { emissive: col, emissiveIntensity: 0 }); led.position.set(0, .05, .14); fork.add(led);
      g.add(fork);
      const lb = L(n, cc, 1.1); lb.position.set(Math.cos(a) * (R + .38), Math.sin(a) * (R + .38), .1); g.add(lb);
      return { led, n };
    });
    let p = 0, count = 0;
    return {
      cam: [.5, .6, 2.6], target: [0, .35, 0],
      cap: 'The disc spins forward, then backward. Watch which light, A or B, switches on first.',
      step(t, dt) {
        const fwd = frac(t / 8) < .5, v = (fwd ? 1 : -1) * 1.6;
        const old = p; p += v * dt; disc.rotation.z = -p * Math.PI * 2 / N;
        const A = frac(p) < .5, B = frac(p - .25) < .5;
        sens[0].led.material.emissiveIntensity = A ? 1.4 : 0; sens[0].led.material.color.setHex(A ? C.accent : 0x334);
        sens[1].led.material.emissiveIntensity = B ? 1.4 : 0; sens[1].led.material.color.setHex(B ? C.blue : 0x334);
        count += Math.floor(p * 4) - Math.floor(old * 4);
        return `A ${A ? '▮' : '▯'}   B ${B ? '▮' : '▯'}\n${fwd ? 'forward: A changes first' : 'reverse: B changes first'}\ncount ${count}`;
      },
    };
  },

  wheel() {
    const g = this.g, r = .13, K = 0.0006830601;
    const ruler = H.box(1.3, .02, .3, 0xd9c9a3); ruler.position.set(.5, .01, 0); g.add(ruler);
    for (let i = 0; i <= 10; i++) { const m = H.box(.006, .022, i % 5 ? .08 : .16, 0x222222); m.position.set(i / 10, .022, -.07); g.add(m); }
    ['0', '0.5 m', '1.0 m'].forEach((s, i) => { const l = L(s, css.text, .8); l.position.set(i * .5, .1, .25); g.add(l); });
    const wh = wheel(r, .06); wh.position.set(0, r + .02, 0); g.add(wh);
    return {
      cam: [.5, .9, 1.7], target: [.5, .1, 0],
      cap: 'Each tick is a tiny step of the wheel. Ticks × dist_per_tick = distance.',
      step(t) {
        const ph = frac(t / 6), x = clamp(ph / .7, 0, 1);
        wh.position.x = x; wh.rotation.z = -x / r;
        const ticks = Math.round(x / K);
        return `ticks       ${ticks}\n× ${K.toFixed(6)}\n= ${(ticks * K).toFixed(3)} m`;
      },
    };
  },

  arm() {
    const g = this.g;
    g.add(H.floor(6, 0, 12));
    const base = H.box(.5, .5, .5, 0x22313f); base.position.y = .25; g.add(base);
    const joint = new THREE.Group(); joint.position.set(0, .62, 0); g.add(joint);
    const enc = H.cyl(.16, .14, C.warn); enc.rotation.x = Math.PI / 2; enc.position.z = .3; joint.add(enc);
    const lbl = L('absolute encoder', css.warn, .8); lbl.position.set(0, -.05, .6); g.add(lbl);
    const link = H.box(1.3, .12, .12, 0x4f6478); link.position.x = .65; joint.add(link);
    const grip = H.box(.08, .25, .16, C.accent); grip.position.x = 1.32; joint.add(grip);
    const light = H.sphere(.05, C.accent, { emissive: C.accent, emissiveIntensity: 1 }); light.position.set(.2, .52, .26); g.add(light);
    return {
      cam: [.9, 1.4, 3.0], target: [.5, .7, 0],
      cap: 'The arm stops at 60°, the robot switches off and on again, then each encoder reports what it thinks.',
      step(t) {
        const ph = t % 7; let a, txt, on = true;
        if (ph < 2.5) { a = 15 + 45 * clamp(ph / 2, 0, 1); txt = `arm moving… ${a.toFixed(0)}°`; }
        else if (ph < 3.6) { a = 60; on = false; txt = '⏻ power off'; }
        else { a = 60; txt = 'power on:\nabsolute    60.0° ✓\nquadrature   0.0° ✗'; }
        joint.rotation.z = rad(a);
        light.material.emissiveIntensity = on ? 1 : 0; light.material.color.setHex(on ? C.accent : 0x333a40);
        return txt;
      },
    };
  },

  imu() {
    const g = this.g;
    g.add(H.floor(6, 0, 12));
    const bot = new THREE.Group(); g.add(bot);
    const chassis = H.cyl(.55, .14, 0x2b3d4f, {}, 3); chassis.position.y = .22; bot.add(chassis);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 6, w = wheel(.1, .06, 3); w.position.set(Math.cos(a) * .42, .12, Math.sin(a) * .42); w.rotation.y = -a; bot.add(w); }
    const v = H.vmx(.6); v.position.y = .38; bot.add(v);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(.08, .25, 16), H.mat(C.accent)); arrow.rotation.z = -Math.PI / 2; arrow.position.set(.72, .3, 0); bot.add(arrow);
    const ring = (axis, col, thick) => { const m = new THREE.Mesh(new THREE.TorusGeometry(.95, thick, 10, 64), H.mat(col, { transparent: true, opacity: thick > .02 ? 1 : .45 })); m.position.y = .4; if (axis === 'y') m.rotation.x = Math.PI / 2; if (axis === 'x') m.rotation.y = Math.PI / 2; g.add(m); return m; };
    ring('y', C.accent, .035); ring('x', C.pink, .012); ring('z', C.blue, .012);
    [['yaw (facing)', css.accent, [0, .5, 1.05]], ['pitch', css.pink, [0, 1.45, 0]], ['roll', css.blue, [1.05, 1.3, 0]]].forEach(([s, c, p]) => { const l = L(s, c, .85); l.position.set(...p); g.add(l); });
    let yaw = 0;
    return {
      cam: [2.2, 2.0, 2.6], target: [0, .35, 0],
      cap: 'Yaw is the turn around the up-down axis: the direction the robot faces.',
      step(t, dt) {
        yaw += 45 * dt; bot.rotation.y = rad(yaw);
        const shown = ((-yaw % 360) + 540) % 360 - 180;
        return `yaw    ${shown.toFixed(0).padStart(4)}°\npitch     0°\nroll      0°\n(wraps at ±180°)`;
      },
    };
  },

  titan() {
    const g = this.g;
    g.add(H.floor(8, 0, 16));
    const v = H.vmx(1); v.position.set(-1.5, .12, 0); g.add(v);
    const lv = L('VMX', css.text); lv.position.set(-1.5, .6, 0); g.add(lv);
    const ti = H.box(.6, .25, .45, 0x1d4f8a); ti.position.set(.2, .13, 0); g.add(ti);
    const lt = L('Titan · ID 42', css.blue); lt.position.set(.2, .6, 0); g.add(lt);
    const mot = H.cyl(.16, .5, 0x1b2a38); mot.rotation.x = Math.PI / 2; mot.position.set(1.4, .2, 0); g.add(mot);
    const wh = wheel(.28, .1); wh.position.set(1.4, .3, .35); g.add(wh);
    const can = [[-1.05, .1, .05], [-.6, .25, .1], [-.3, .25, .05], [-.1, .1, .05]];
    const w1 = tube(can, C.yellow, .02); g.add(w1);
    const w2 = tube(can.map(([x, y, z]) => [x, y - .04, z - .1]), C.accent, .02); g.add(w2);
    g.add(tube([[.5, .15, 0], [.9, .2, 0], [1.15, .2, 0]], C.bad, .02));
    const lc = L('CAN bus', css.yellow, .8); lc.position.set(-.6, .5, .3); g.add(lc);
    const pk = H.sphere(.06, C.bad, { emissive: C.bad, emissiveIntensity: .8 }); g.add(pk);
    return {
      cam: [-.2, 1.8, 3.0], target: [0, .2, 0],
      cap: 'The VMX sends each message to one CAN ID. Only the Titan with that ID answers.',
      step(t, dt) {
        const ok = frac(t / 10) >= .5, ph = frac(t / 1.2);
        const pos = w1.userData.curve.getPoint(Math.min(ph * 1.25, 1));
        pk.position.copy(pos); pk.position.y += .06;
        pk.visible = ok || ph < .85;
        const col = ok ? C.accent : C.bad; pk.material.color.setHex(col); pk.material.emissive.setHex(col);
        if (ok) wh.rotation.z -= 4 * dt;
        return ok ? 'YAML can_id: 42\nTitan answers ✓\nmotor spins' : 'YAML can_id: 41\nnobody is ID 41 ✗\nmotor stays still';
      },
    };
  },

  graph({ mode }) {
    const g = this.g;
    g.add(H.floor(10, 0, 20));
    const drv = H.box(1.0, .6, .7, 0x1d6b4a); drv.position.set(-1.6, .4, 0); g.add(drv);
    const ld = L('driver node', css.accent); ld.position.set(-1.6, .95, 0); g.add(ld);
    const term = terminalBox(); term.position.set(1.6, .75, 0); term.rotation.y = -.5; g.add(term);
    const lt = L('your terminal', css.yellow); lt.position.set(1.6, 1.3, 0); g.add(lt);
    const pipes = [], balls = [];
    const addPipe = (z, name, dir, col) => {
      const pts = [[-1.1, .4, z * .6], [0, .55, z], [1.15, .6, z * .5]];
      const p = tube(pts, 0x2b3d4f, .05); p.material.transparent = true; p.material.opacity = .55; g.add(p);
      const l = L(name, css.text, .75); l.position.set(0, .82, z); g.add(l);
      for (let i = 0; i < 3; i++) { const b = H.sphere(.06, col, { emissive: col, emissiveIntensity: .7 }); g.add(b); balls.push({ b, p, i, dir }); }
      pipes.push(p);
    };
    let wh = null, cap = '', loop = null;
    if (mode === 'list') {
      [[-.9, '/drive/m_0/cmd'], [-.3, '/drive/m_0/encoder'], [.3, '/front_sonar/range'], [.9, '/imu']].forEach(([z, n]) => addPipe(z, n, 1, C.blue));
      cap = 'Each tube is a topic. ros2 topic list prints the name of every tube.';
    } else if (mode === 'echo') {
      addPipe(0, '/front_sonar/range', 1, C.blue);
      cap = 'echo listens to one topic and prints each message as it arrives.';
    } else {
      addPipe(0, '/drive/m_0/cmd', -1, C.yellow);
      wh = wheel(.25, .1); wh.position.set(-1.6, .3, .5); g.add(wh);
      cap = mode === 'pub' ? 'pub sends messages into a topic. The driver passes them to the Titan, and the wheel turns.' : 'After Ctrl+C the terminal stops sending, but the driver keeps repeating the last speed.';
      if (mode === 'stuck') { loop = new THREE.Mesh(new THREE.TorusGeometry(.22, .03, 8, 32, Math.PI * 1.6), H.mat(C.warn)); loop.position.set(-1.6, 1.25, 0); g.add(loop); }
    }
    return {
      cam: [0, 2.4, 3.6], target: [0, .5, 0], cap,
      step(t, dt) {
        const stopped = mode === 'stuck' && frac(t / 8) > .4;
        balls.forEach(o => {
          let s = frac(t * .45 + o.i / 3); if (o.dir < 0) s = 1 - s;
          o.b.position.copy(o.p.userData.curve.getPoint(s));
          o.b.visible = !(stopped);
        });
        term.userData.screen.material.color.setHex(stopped ? 0x1a0505 : 0x05090d);
        if (wh) wh.rotation.z -= 4 * dt;
        if (loop) loop.rotation.z -= 3 * dt;
        if (mode === 'list') return '/drive/m_0/cmd\n/drive/m_0/encoder\n/front_sonar/range\n/imu';
        if (mode === 'echo') return `range: ${(0.45 + .05 * Math.sin(t * 2)).toFixed(3)}\n---`;
        if (mode === 'pub') return 'publishing:\ndata=0.3';
        return stopped ? '^C  (terminal stopped)\ndriver repeats: 0.3\n… 0.3 … 0.3 …' : 'publishing: data=0.3';
      },
    };
  },

  ws({ hi }) {
    const g = this.g;
    g.add(H.floor(8, 0, 16));
    const tray = H.box(3.4, .1, 1.6, 0x24384a); tray.position.y = .05; g.add(tray);
    const lt = L('~/studica_ws', css.text); lt.position.set(-1.25, .3, .95); g.add(lt);
    const names = [['src', 0x2e5c8a, -1.2], ['build', 0x5c4a2e, -.4], ['install', 0x2e6b4a, .4], ['log', 0x3a3a48, 1.2]];
    const F = {};
    names.forEach(([n, col, x]) => {
      const f = folder(.55, .4, .45, col); f.position.set(x, .1, 0); g.add(f); F[n] = f;
      const l = L(n + '/', css.text, .85); l.position.set(x, .8, 0); g.add(l);
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(.5, .02, 8, 48), H.glow(C.accent, .9)); halo.rotation.x = Math.PI / 2; g.add(halo);
    let cap, cubes = [];
    if (hi === 'root') {
      halo.scale.set(3.6, 1.8, 1); halo.position.set(0, .12, 0);
      const ok = L('✓ run colcon build here', css.accent); ok.position.set(0, 1.25, -.2); g.add(ok);
      const no = L('✗ not inside src/', css.bad, .8); no.position.set(-1.2, .3, -.55); g.add(no);
      for (let i = 0; i < 3; i++) { const c = H.box(.1, .1, .1, C.yellow); g.add(c); cubes.push({ c, i }); }
      cap = 'colcon build reads src/ and writes build/, install/ and log/ next to it, so you run it from the top folder.';
    } else {
      halo.position.set(.4, .12, 0);
      const s = L('source install/local_setup.bash', css.accent, .8); s.position.set(.4, 1.25, -.2); g.add(s);
      const term = terminalBox(); term.position.set(.4, .75, 1.6); term.scale.setScalar(.7); g.add(term);
      g.add(tube([[.4, .55, .3], [.4, .7, .9], [.4, .6, 1.4]], C.accent, .025));
      cap = 'Your new program is in install/. Sourcing it tells this terminal where to find it.';
    }
    return {
      cam: [0, 2.6, 3.4], target: [0, .3, 0], cap,
      step(t) {
        halo.material.opacity = .4 + .5 * (.5 + .5 * Math.sin(t * 4));
        cubes.forEach(o => {
          const s = frac(t * .35 + o.i / 3), x = -1.2 + s * 1.6;
          o.c.position.set(x, .75 + Math.sin(s * Math.PI) * .25, -.1); o.c.visible = s < .98;
        });
        return hi === 'root' ? 'src/ → build/ → install/' : '$ ros2 run auto_wander sonar_motor\n✓ found it';
      },
    };
  },
};

/* ============================== questions ============================== */
const lab = (id, txt) => `<br><a href="../sensors/#${id}">${txt || 'Try it in the Sensor Lab'} →</a>`;
const QS = [
  { set: 's', model: ['sonar', { dist: 1.5 }],
    q: 'How does the ultrasonic sensor work out how far away the wall is?',
    opts: ['It times how long a sound pulse takes to echo back, then halves it', 'It measures how bright the reflected light is', 'It counts how many echoes come back each second', 'It measures how big the wall looks'], a: 0,
    why: 'TRIG sends a short burst of sound. The ECHO pin stays high until the sound returns. The sound goes there <b>and back</b>, so: distance = time × 343 m/s ÷ 2.' + lab('ultrasonic') },
  { set: 's', model: ['sonar', { dist: 5 }],
    q: '<code>/front_sonar/range</code> shows <code>range: inf</code>. The wall is 5 m away. What is going on?',
    opts: ['The wall is past the 4 m limit, so no echo comes back', 'The sensor is broken', 'You forgot to run colcon build', 'The robot is facing the wrong way'], a: 0,
    why: 'This sonar works from 2 cm to 4 m. Outside that range the driver publishes <code>inf</code>, not a number. Your code must check for it before comparing distances.' + lab('ultrasonic') },
  { set: 's', model: ['encoder', {}],
    q: 'Why does a quadrature encoder have <b>two</b> channels, A and B?',
    opts: ['So it can tell which direction the shaft is turning', 'So it can spin twice as fast', 'One channel for each wheel', 'A backup in case one channel breaks'], a: 0,
    why: 'B is shifted a quarter step from A. Forward, A changes first. Reverse, B changes first. Counting every edge on both channels also gives 4 ticks per slot.' + lab('encoder') },
  { set: 's', model: ['wheel', {}],
    q: '<code>dist_per_tick</code> is 0.000683 m. The encoder counted 1464 ticks. How far did the wheel roll?',
    opts: ['About 1 m', 'About 1464 m', 'About 0.68 mm', 'About 10 cm'], a: 0,
    why: '1464 × 0.000683 ≈ 1.0 m. The Titan\'s <code>/drive/m_0/encoder</code> topic already does this sum for you and publishes metres. If you change the wheel size, you must change <code>dist_per_tick</code> too.' + lab('titan', 'Change the wheel size in the Titan sim') },
  { set: 's', model: ['arm', {}],
    q: 'The robot switches on with its arm raised at 60°. Which encoder reports 60° straight away?',
    opts: ['An absolute (duty-cycle) encoder', 'A quadrature encoder', 'Both of them', 'Neither: you need the IMU'], a: 0,
    why: 'A quadrature encoder only counts <b>changes</b>, so it starts from 0 every time it powers on. An absolute encoder reads the real angle. Robots with quadrature encoders on an arm do a homing move at startup.' + lab('duty_cycle') },
  { set: 's', model: ['imu', {}],
    q: 'Which IMU value tells you <b>which way the robot is facing</b>?',
    opts: ['Yaw', 'Pitch', 'Roll', 'Acceleration on z'], a: 0,
    why: 'Yaw is the turn around the up-down axis. It jumps from +180° to −180°, so your code must expect that. Press <code>zero_yaw</code> at the start of a run so "forward" is 0°.' + lab('imu') },
  { set: 's', model: ['titan', {}],
    q: 'The wiring is perfect, but the motor won\'t move. The YAML says <code>can_id: 41</code> and the Titan\'s ID is 42. What do you fix?',
    opts: ['Change can_id in the YAML to 42', 'Swap the CAN wires', 'Raise motor_freq', 'Publish a bigger speed, like 5.0'], a: 0,
    why: 'The VMX addresses every message to a CAN ID. No Titan has ID 41, so nobody answers. The YAML must match the device.' + lab('titan') },

  { set: 't', model: ['graph', { mode: 'list' }], type: 'text',
    q: 'Type the command that lists every topic on the robot.',
    accept: [/^ros2 topic list( -t| --show-types)?$/],
    hints: [[/^ros2 topics? list|^ros topic/, 'Close. It\'s <code>ros2</code>, then <code>topic</code> (singular), then <code>list</code>.'], [/echo/, '<code>echo</code> prints one topic\'s messages. You want the list of names.']],
    show: 'ros2 topic list',
    why: '<code>ros2 topic list</code> prints every topic name. Add <code>-t</code> to see each message type too.' },
  { set: 't', model: ['graph', { mode: 'echo' }],
    q: 'You want to watch live sonar readings scroll past. Which command?',
    opts: ['ros2 topic echo /front_sonar/range', 'ros2 topic list /front_sonar/range', 'ros2 run /front_sonar/range', 'cat /front_sonar/range'], a: 0, mono: true,
    why: '<code>echo</code> subscribes to one topic and prints every message. Stop it with Ctrl+C.' },
  { set: 't', model: ['graph', { mode: 'pub' }], type: 'text',
    q: 'Spin motor <code>m_0</code> of the Titan named <code>drive</code> at 30% power. Type the full <code>ros2 topic pub</code> command.',
    accept: [/^ros2 topic pub( --once| -1)? \/drive\/m_0\/cmd std_msgs\/(msg\/)?Float64 (["'])\{ ?data: ?0?\.30* ?\}\3( --once| -1| -r \d+)?$/],
    hints: [
      [/echo|list/, 'To <b>send</b> a message you need <code>pub</code>, not echo or list.'],
      [/data: ?(30|3)\b/, 'Motor commands go from −1.0 to 1.0. 30% is <code>0.3</code>.'],
      [/^(?!.*Float64)/, 'ROS needs the message type after the topic: <code>std_msgs/msg/Float64</code>.'],
      [/^(?!.*\/drive\/m_0\/cmd)/, 'Check the topic name: <code>/drive/m_0/cmd</code> (Titan name / motor / cmd).'],
      [/Float64 \{/, 'Put the message in quotes: <code>"{data: 0.3}"</code>, or the shell breaks it apart.'],
    ],
    show: 'ros2 topic pub /drive/m_0/cmd std_msgs/msg/Float64 "{data: 0.3}"',
    why: 'Pattern: <code>ros2 topic pub &lt;topic&gt; &lt;type&gt; "&lt;message&gt;"</code>. Keep the wheels off the ground when you test!' + lab('titan') },
  { set: 't', model: ['ws', { hi: 'root' }],
    q: 'Where should you run <code>colcon build</code>?',
    opts: ['In ~/studica_ws, the top of the workspace', 'Inside ~/studica_ws/src', 'Inside ~/studica_ws/install', 'Anywhere, it doesn\'t matter'], a: 0, mono: true,
    why: 'colcon looks for <code>src/</code> in the folder you are in, and creates <code>build/</code>, <code>install/</code> and <code>log/</code> next to it. Build inside <code>src/</code> and you get a mess of extra folders.' },
  { set: 't', model: ['ws', { hi: 'install' }],
    q: '<code>colcon build</code> finished, but <code>ros2 run auto_wander sonar_motor</code> says <b>Package \'auto_wander\' not found</b>. What did you forget?',
    opts: ['source install/local_setup.bash', 'Build again inside src/', 'Restart the robot', 'ros2 topic list'], a: 0, mono: true,
    why: 'Building puts your program in <code>install/</code>. <code>source</code> tells <b>this</b> terminal where to look. Every new terminal needs it.' },
  { set: 't', model: ['graph', { mode: 'stuck' }],
    q: 'You press Ctrl+C on <code>ros2 topic pub</code>, but the wheel keeps spinning. Why?',
    opts: ['The driver keeps repeating the last speed it got', 'Ctrl+C only works if you press it 5 times', 'The encoder is broken', 'You need to run colcon build'], a: 0,
    why: 'The driver resends the last command many times a second. Send <code>{data: 0.0}</code>, or stop the driver (Ctrl+C in its terminal) or switch off the robot.' },
];

const SETS = [
  { id: 's', icon: '📡', name: 'Sensor basics', sub: 'Sonar, encoders, IMU, Titan' },
  { id: 't', icon: '⌨️', name: 'Terminal commands', sub: 'topic list, echo, pub, build, source' },
  { id: 'all', icon: '🏁', name: 'Everything', sub: 'All questions, mixed' },
];

/* ============================== 3D shell ============================== */
let renderer, scene, camera, controls, group, model, tPrev = 0, tModel = 0, live = false;
function init3D() {
  const host = $('view');
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(C.bg);
  host.prepend(renderer.domElement);
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(C.bg, 9, 22);
  camera = new THREE.PerspectiveCamera(45, 1, .01, 100);
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b1118, 1.5));
  const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(3, 6, 4); scene.add(d);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = .1; controls.maxPolarAngle = Math.PI * .495; controls.minDistance = .8; controls.maxDistance = 9;
  const fit = () => { const r = host.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); if (model) placeCam(); };
  new ResizeObserver(fit).observe(host); fit();
  requestAnimationFrame(frame);
}
function dispose(g) { g.traverse(o => { o.geometry && o.geometry.dispose(); const m = o.material; if (m) { (Array.isArray(m) ? m : [m]).forEach(x => { x.map && x.map.dispose(); x.dispose(); }); } }); }
function showModel([name, opts]) {
  if (group) { scene.remove(group); dispose(group); }
  group = new THREE.Group(); scene.add(group);
  model = MODELS[name].call({ g: group }, opts || {});
  placeCam();
  $('cap').innerHTML = model.cap + ' <small>· drag to turn · pinch to zoom</small>';
  tModel = 0;
}
// pull the camera back on narrow (portrait) screens so the whole model fits
function placeCam() {
  const k = camera.aspect < 1.5 ? Math.pow(1.5 / camera.aspect, .8) : 1;
  const tg = new THREE.Vector3(...model.target), off = new THREE.Vector3(...model.cam).sub(tg).multiplyScalar(k);
  controls.target.copy(tg); camera.position.copy(tg).add(off); controls.update();
}
function frame(ms) {
  requestAnimationFrame(frame);
  const t = ms / 1000, dt = clamp(t - tPrev, 0, .05); tPrev = t;
  if (!live || !model) return;
  tModel += dt * (RM ? .5 : 1);
  const r = model.step(tModel, dt * (RM ? .5 : 1));
  if (typeof r === 'string') $('readout').textContent = r;
  controls.update(); renderer.render(scene, camera);
}

/* ============================== quiz flow ============================== */
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } },
};
let tries = 0, list = [], idx = 0, score = 0, missed = [], setId = 's', answered = false;
const norm = s => s.trim().replace(/^\$\s*/, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function renderHome() {
  const best = store.get('studica-quiz-best') || {};
  $('sets').innerHTML = SETS.map(s => {
    const n = s.id === 'all' ? QS.length : QS.filter(q => q.set === s.id).length;
    return `<button class="set" data-set="${s.id}"><i>${s.icon}</i><div><b>${s.name}</b><span>${s.sub} · ${n} questions</span></div><em>${best[s.id] != null ? 'best ' + best[s.id] + '/' + n : ''}</em></button>`;
  }).join('');
  show('home');
}
function show(id) { ['home', 'quiz', 'end'].forEach(s => $(s).classList.toggle('hidden', s !== id)); live = id === 'quiz'; window.scrollTo(0, 0); }

function start(set, only) {
  setId = set;
  list = only || (set === 'all' ? QS.slice() : QS.filter(q => q.set === set));
  idx = 0; score = 0; missed = [];
  if (!renderer) init3D();
  show('quiz'); renderQ();
}
function renderQ() {
  const q = list[idx]; answered = false; tries = 0;
  $('qNum').textContent = `${idx + 1} / ${list.length}`;
  $('qBar').style.width = (idx / list.length * 100) + '%';
  $('qScore').textContent = score + ' pts';
  $('qTag').textContent = q.set === 's' ? 'Sensor basics' : 'Terminal';
  $('qTag').className = 'tag' + (q.set === 't' ? ' t' : '');
  $('qText').innerHTML = q.q;
  $('qFb').innerHTML = ''; $('nextBtn').classList.add('hidden');
  showModel(q.model);
  if (q.type === 'text') {
    $('qBody').innerHTML = `<div class="typed"><span>$</span><input id="tIn" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Type the command" placeholder="type the command"></div>
      <div class="trow"><button class="btn pri" id="tCheck">Check</button><button class="btn" id="tShow">Show answer</button></div>`;
    const inp = $('tIn');
    $('tCheck').onclick = () => checkText(q, inp.value);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') checkText(q, inp.value); });
    $('tShow').onclick = () => revealText(q);
  } else {
    const order = shuffle(q.opts.map((t, i) => i));
    $('qBody').innerHTML = `<div class="opts">${order.map((i, k) => `<button class="opt" data-i="${i}"><b>${'ABCD'[k]}</b><span${q.mono ? ' class="mono" style="font-size:.88rem"' : ''}>${q.mono ? esc(q.opts[i]) : q.opts[i]}</span></button>`).join('')}</div>`;
    $('qBody').querySelectorAll('.opt').forEach(b => b.onclick = () => pick(q, +b.dataset.i));
  }
}
function finishQ(ok, html, scored = ok) {
  answered = true;
  if (scored) score++; else missed.push(list[idx]);
  $('qScore').textContent = score + ' pts';
  $('qFb').innerHTML = `<div class="fb${ok ? '' : ' no'}">${ok ? '✅ <b>Correct!</b> ' : '❌ <b>Not quite.</b> '}${html}</div>`;
  $('nextBtn').textContent = idx + 1 < list.length ? 'Next →' : 'See my score →';
  $('nextBtn').classList.remove('hidden'); $('nextBtn').focus({ preventScroll: true });
  $('qFb').scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' });
}
function pick(q, i) {
  if (answered) return;
  $('qBody').querySelectorAll('.opt').forEach(b => { b.disabled = true; const k = +b.dataset.i; if (k === q.a) b.classList.add('right'); else if (k === i) b.classList.add('wrong'); });
  finishQ(i === q.a, q.why);
}
function checkText(q, raw) {
  if (answered) return;
  const v = norm(raw); if (!v) return;
  if (q.accept.some(r => r.test(v))) { lockText(); finishQ(true, q.why + (tries ? '<br><small style="color:var(--muted)">No point this time, because it took more than one try.</small>' : ''), tries === 0); tries = 0; return; }
  tries++;
  const h = (q.hints || []).find(([r]) => r.test(v));
  $('qFb').innerHTML = `<div class="fb hint">🤔 ${h ? h[1] : 'Not quite. Check the spelling and spaces, then try again.'}<pre>$ ${esc(v)}</pre></div>`;
}
function revealText(q) {
  if (answered) return;
  lockText(); tries = 0;
  finishQ(false, `The answer:<pre>$ ${esc(q.show)}</pre>${q.why}`);
}
function lockText() { const i = $('tIn'); if (i) i.disabled = true; $('tCheck').disabled = true; $('tShow').disabled = true; }

$('nextBtn').onclick = () => { idx++; if (idx < list.length) renderQ(); else end(); };
function end() {
  show('end');
  const n = list.length, pct = score / n;
  $('eScore').textContent = `${score}/${n}`;
  $('eTitle').textContent = pct === 1 ? 'Perfect! 🎉' : pct >= .7 ? 'Nice work!' : 'Good start. Have another go.';
  $('eMsg').textContent = pct === 1 ? 'You know your sensors and commands. Try them for real in the terminal sim.' : 'Here are the right answers to the ones you missed. Retry them, or practise in the Sensor Lab and terminal sim.';
  const best = store.get('studica-quiz-best') || {};
  const fullSet = setId === 'all' ? QS.length : QS.filter(q => q.set === setId).length;
  if (n === fullSet && (best[setId] == null || score > best[setId])) { best[setId] = score; store.set('studica-quiz-best', best); }
  const m = $('eMiss');
  m.classList.toggle('hidden', !missed.length);
  m.innerHTML = missed.map(q => `<div><p class="mq">${q.q}</p>${q.type === 'text' ? `<code>${esc(q.show)}</code>` : (q.mono ? `<code>${esc(q.opts[q.a])}</code>` : '✅ ' + q.opts[q.a])}</div>`).join('');
  $('retryMiss').classList.toggle('hidden', !missed.length);
}
$('retryMiss').onclick = () => start(setId, missed.slice());
$('again').onclick = () => renderHome();
$('sets').addEventListener('click', e => { const b = e.target.closest('[data-set]'); if (b) start(b.dataset.set); });
renderHome();
