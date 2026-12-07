// Motion: Titan motor controller, Encoder, Duty-cycle encoder, Servo, IMU
import { register, THREE, H, C, css, clamp, rad, deg, gauss, f } from './core.js';
import { hdr, isPin, wrap } from './util.js';

const spokeWheel = (r, w, color) => {
  const g = new THREE.Group(), tyre = H.cyl(r, w, 0x10161c); tyre.rotation.x = Math.PI / 2; g.add(tyre);
  const hub = H.cyl(r * .72, w * 1.05, color); hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let i = 0; i < 3; i++) { const s = H.box(r * 1.5, r * .16, w * 1.1, 0x0e141a); s.rotation.z = i * Math.PI / 3; g.add(s); }
  const m = H.box(r * .3, r * .3, w * 1.15, C.yellow, { emissive: C.yellow, emissiveIntensity: .5 }); m.position.x = r * .62; g.add(m);
  return g;
};

/* ------------------------------------------------------------------ Titan */
register({
  id: 'titan', name: 'Titan motor', icon: '⚙️', group: 'Motion', tagline: 'CAN bus motor controller · 4 motors',
  what: 'The Titan is the muscle. The VMX sends it small messages over the <b>CAN bus</b> (two shared wires) saying "motor 0, 40% power", and the Titan switches battery power to the motor. It also reads the motor\'s encoder and sends back how far the wheel has turned.',
  tryThis: [
    'Push the <b>command</b> slider. You publish a number from -1.0 to 1.0 to <code>/titan0/m_0/cmd</code>; that is all a motor command is.',
    'Set a tiny command like 0.04 and add <b>load</b>. The motor hums but does not move: friction beats it. Real robots need a minimum power to start.',
    'Change <code>can_id</code> to 41. The Titan stops answering, because its own ID is still 42. This is the most common wiring-is-fine-but-nothing-moves bug.',
    'Change the <b>wheel diameter</b> without touching <code>dist_per_tick</code>. The encoder topic now lies about distance. Then fix <code>dist_per_tick</code> using the hint in the read-out.',
    'Flip <code>invert_motor</code>, then <code>invert_encoder</code>. On a real robot the left and right motors are mirror images, so one side needs inverting.',
    'Drop <code>motor_update_rate_hz</code> to 2 and move the slider quickly: the motor reacts in steps, late.',
  ],
  scopeTitle: 'command → speed → distance',
  root: ['control_server', 'ros__parameters', 'titan'], multi: true,
  yaml: wrap(`titan:
  enabled: true
  sensors: ["titan0"]
  titan0:
    can_id: 42                # CAN bus ID of the Titan controller
    motor_freq: 15600         # PWM frequency (Hz)
    encoder_rate_hz: 20       # how often encoder/rpm are published
    motor_update_rate_hz: 50  # how often speeds are sent to the Titan
    limit_switches: false     # true = publish /m_N/limit_fwd and /limit_rev
    m_0:
      encoder_mode: "quadrature"   # "quadrature" or "absolute"
      dist_per_tick: 0.0006830601  # metres per encoder tick
      invert_motor: false          # flip positive motor direction
      invert_encoder: false        # flip encoder count sign
      invert_rpm: false            # flip RPM sign`),
  knobs: [
    { key: 'can_id', type: 'int', min: 0, max: 63 }, { key: 'motor_freq', type: 'int', min: 20, max: 20000, step: 100, help: 'Low values make the motor buzz and jerk.' },
    { key: 'encoder_rate_hz', type: 'int', min: 1, max: 100 }, { key: 'motor_update_rate_hz', type: 'int', min: 1, max: 100 }, { key: 'limit_switches', type: 'bool' },
    { key: 'm_0.encoder_mode', label: 'm_0.encoder_mode', type: 'select', options: ['quadrature', 'absolute'] },
    { key: 'm_0.dist_per_tick', label: 'm_0.dist_per_tick', type: 'num', min: 0, step: .00001 },
    { key: 'm_0.invert_motor', label: 'm_0.invert_motor', type: 'bool' }, { key: 'm_0.invert_encoder', label: 'm_0.invert_encoder', type: 'bool' }, { key: 'm_0.invert_rpm', label: 'm_0.invert_rpm', type: 'bool' },
  ],
  world: [
    { k: 'cmd', label: 'Command you publish', min: -1, max: 1, step: .01, v: .4, fmt: v => v.toFixed(2), help: '-1.0 = full reverse, 0 = stop, 1.0 = full forward.' },
    { k: 'load', label: 'Load on the wheel', min: 0, max: 100, step: 1, v: 15, unit: '%' },
    { k: 'batt', label: 'Battery voltage', min: 9.5, max: 14, step: .1, v: 12.4, unit: 'V', fmt: v => v.toFixed(1) },
    { k: 'dia', label: 'Wheel diameter', min: 50, max: 150, step: 1, v: 100, unit: 'mm' },
    { k: 'tpr', label: 'Encoder ticks per wheel turn', min: 100, max: 2000, step: 4, v: 460 },
    { k: 'devid', label: 'ID set on the Titan itself', min: 40, max: 45, step: 1, v: 42, re: true },
    { type: 'button', label: 'reset_encoder', help: 'Service call: zero the encoder count.', on: ctx => { ctx.o.ticks = 0; ctx.o.true = 0; } },
  ],
  camera: { pos: [.4, 1.5, 3.1], target: [.2, .35, 0] },
  validate(ctx) {
    const out = [], id = ctx.p('can_id'), mode = ctx.p('m_0.encoder_mode', 'quadrature');
    if (!Number.isInteger(id)) out.push(['e', `can_id: ${id} is not a whole number`, 'can_id must be a whole number.']);
    else if (id !== ctx.w.devid) out.push(['e', `no response from Titan at CAN id ${id}`, `The YAML asks for CAN id ${id}, but the Titan on the bus is set to ${ctx.w.devid}. Messages go out and nobody answers.`]);
    if (typeof ctx.p('m_0') !== 'object') out.push(['w', 'no m_0: block. Motor 0 uses defaults (dist_per_tick 1.0 = raw counts)']);
    if (!['quadrature', 'absolute'].includes(mode)) out.push(['e', `m_0.encoder_mode: "${mode}" must be quadrature or absolute`, 'encoder_mode can only be "quadrature" or "absolute".']);
    if (ctx.p('motor_freq', 15600) < 1000) out.push(['w', `motor_freq ${ctx.p('motor_freq')} Hz is very low: audible whine and jerky torque`]);
    return out;
  },
  startMsg: ctx => `${ctx.name} -> can_id: ${ctx.p('can_id')}, motor_freq: ${ctx.p('motor_freq', 15600)} hz, encoder: ${ctx.p('encoder_rate_hz', 20)}Hz, resend: ${ctx.p('motor_update_rate_hz', 50)}Hz`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(8, 0, 16));
    const vmx = H.vmx(1); vmx.position.set(-1.5, .12, 0); g.add(vmx); const lv = H.label('VMX', css.muted, .9); lv.position.set(-1.5, .5, 0); g.add(lv);
    const ti = H.box(.7, .2, .5, 0x2a2f36); ti.position.set(-.25, .1, 0); g.add(ti);
    const fins = H.box(.6, .04, .4, 0xff8a3d); fins.position.set(-.25, .22, 0); g.add(fins);
    const lt = H.label('Titan', '#ff8a3d', .9); lt.position.set(-.25, .5, 0); g.add(lt);
    g.add(H.line([[-1.05, .14, .05], [-.6, .14, .05]], C.yellow)); g.add(H.line([[-1.05, .14, -.05], [-.6, .14, -.05]], C.accent));
    const lc = H.label('CAN bus', css.yellow, .7); lc.position.set(-.82, .34, 0); g.add(lc);
    o.pk = H.sphere(.035, C.yellow, { emissive: C.yellow, emissiveIntensity: 1 }); g.add(o.pk);
    o.pk2 = H.sphere(.03, C.blue, { emissive: C.blue, emissiveIntensity: 1 }); g.add(o.pk2);
    g.add(H.line([[.1, .12, 0], [.75, .5, 0]], C.bad));
    const mot = H.cyl(.14, .5, 0x8c98a4, { metalness: .7, roughness: .35 }); mot.rotation.x = Math.PI / 2; mot.position.set(1.1, .5, -.35); g.add(mot);
    const gb = H.cyl(.16, .2, 0x39485a); gb.rotation.x = Math.PI / 2; gb.position.set(1.1, .5, -.02); g.add(gb);
    o.wheel = spokeWheel(.5, .16, 0x3b556e); o.wheel.position.set(1.1, .5, .22); g.add(o.wheel);
    o.ang = 0; o.rpm = 0; o.ticks = 0; o.true = 0; o.held = 0; o.acc = 0; o.pub = { enc: 0, rpm: 0, ang: 0 }; o.pacc = 0; o.pkT = 0;
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, inv = ctx.p('m_0.invert_motor', false) ? -1 : 1, upd = clamp(ctx.p('motor_update_rate_hz', 50), 1, 200);
    o.acc += dt; if (o.acc >= 1 / upd) { o.acc = 0; o.held = w.cmd; o.pkT = 0; }
    o.pkT += dt; const k = clamp(o.pkT / Math.min(.25, 1 / upd), 0, 1);
    o.pk.position.set(-1.05 + .45 * k, .14, .05); o.pk.visible = k < 1;
    const stall = Math.abs(o.held) < .03 + w.load / 100 * .12;
    let target = stall ? 0 : o.held * inv * 100 * (w.batt / 12) * (1 - .55 * w.load / 100);
    const fq = ctx.p('motor_freq', 15600); if (fq < 600 && !stall) target *= 1 + .35 * clamp(60 / fq, 0, 1) * Math.sin(t * Math.min(fq, 40) * 6.283);
    o.rpm += (target - o.rpm) * clamp(dt / .22, 0, 1);
    const dAng = o.rpm / 60 * 2 * Math.PI * dt; o.ang += dAng; o.wheel.rotation.z = -o.ang;
    const ie = ctx.p('m_0.invert_encoder', false) ? -1 : 1;
    o.ticks += dAng / (2 * Math.PI) * w.tpr * ie; o.true += dAng * w.dia / 2000;
    const dpt = Number(ctx.p('m_0.dist_per_tick', 1)), mode = ctx.p('m_0.encoder_mode', 'quadrature');
    o.pacc += dt; const er = clamp(ctx.p('encoder_rate_hz', 20), 1, 200);
    if (o.pacc >= 1 / er) { o.pacc = 0; o.pub = { enc: Math.round(o.ticks) * dpt, rpm: (o.rpm + gauss() * .3) * (ctx.p('m_0.invert_rpm', false) ? -1 : 1), ang: ((deg(o.ang) % 360) + 360) % 360 }; o.pk2T = 0; }
    o.pk2T = (o.pk2T || 0) + dt; const k2 = clamp(o.pk2T / Math.min(.25, 1 / er), 0, 1); o.pk2.position.set(-.6 - .45 * k2, .14, -.05); o.pk2.visible = k2 < 1;
    const ideal = Math.PI * w.dia / 1000 / w.tpr, off = Math.abs(dpt - ideal) / ideal > .02;
    ctx.readout(mode === 'absolute' ? `angle  ${o.pub.ang.toFixed(1)}°\nrpm    ${o.rpm.toFixed(1)}`
      : `encoder says ${o.pub.enc.toFixed(3)} m\nreally moved ${o.true.toFixed(3)} m\n${off ? `mismatch! π×D÷ticks =\n${ideal.toFixed(7)}` : 'dist_per_tick matches ✓'}${stall && Math.abs(o.held) > 0 ? '\nstalled (too little power)' : ''}`);
    const em = Math.max(1, Math.abs(o.pub.enc) * 1.25);
    ctx.scope.roll(t, [
      { name: 'cmd', color: css.yellow, v: o.held, min: -1, max: 1, label: o.held.toFixed(2), digital: true },
      { name: 'rpm', color: css.accent, v: o.pub.rpm, min: -130, max: 130, label: o.pub.rpm.toFixed(1), digital: true },
      mode === 'absolute' ? { name: 'angle', color: css.blue, v: o.pub.ang, min: 0, max: 360, label: o.pub.ang.toFixed(0) + '°', digital: true }
        : { name: 'encoder', color: css.blue, v: o.pub.enc, min: -em, max: em, label: o.pub.enc.toFixed(3) + ' m', digital: true },
    ]);
  },
  topics(ctx) {
    const n = ctx.name, o = ctx.o, hz = clamp(ctx.p('encoder_rate_hz', 20), 1, 60), mode = ctx.p('m_0.encoder_mode', 'quadrature');
    const list = [{ name: `/${n}/m_0/cmd`, type: 'std_msgs/msg/Float64', dir: 'sub', hz: 10, cmd: `ros2 topic pub /${n}/m_0/cmd std_msgs/msg/Float64 "{data: ${ctx.w.cmd.toFixed(2)}}"`, note: 'duty cycle, -1.0 to 1.0', text: `publishing: std_msgs.msg.Float64(data=${ctx.w.cmd.toFixed(2)})` }];
    if (mode === 'absolute') list.push({ name: `/${n}/m_0/angle`, type: 'std_msgs/msg/Float64', dir: 'pub', note: 'absolute degrees, 0–360', text: `data: ${o.pub.ang.toFixed(3)}` });
    else list.push({ name: `/${n}/m_0/encoder`, type: 'std_msgs/msg/Float64', dir: 'pub', note: 'ticks × dist_per_tick', text: `data: ${o.pub.enc.toFixed(6)}` }, { name: `/${n}/m_0/rpm`, type: 'std_msgs/msg/Float64', dir: 'pub', text: `data: ${o.pub.rpm.toFixed(3)}` });
    if (ctx.p('limit_switches', false)) list.push({ name: `/${n}/m_0/limit_fwd`, type: 'std_msgs/msg/Bool', dir: 'pub', text: 'data: false' }, { name: `/${n}/m_0/limit_rev`, type: 'std_msgs/msg/Bool', dir: 'pub', text: 'data: false' });
    return { hz, list };
  },
});

/* ------------------------------------------------------------------ Quadrature encoder */
register({
  id: 'encoder', name: 'Encoder', icon: '🎡', group: 'Motion', tagline: 'quadrature · 2 digital inputs',
  what: 'A disc with slots spins past two light sensors, A and B. Each makes a square wave. Counting the edges tells you how far the shaft turned. The clever part: B is shifted a quarter step from A, so which one changes first tells you the <b>direction</b>.',
  tryThis: [
    'Spin forward, then reverse. Look at the two waves: forward, A rises before B. Reverse, B rises before A.',
    'Count the edges in one A cycle: A up, B up, A down, B down. That is why the count goes up by <b>4</b> per slot.',
    'Tick <b>A and B swapped</b>: same shaft, same speed, but the count runs backwards. A wiring mistake looks exactly like this.',
    'More <b>slots</b> = finer measurement, but faster pulses the controller has to keep up with.',
    'Press <b>power cycle</b>: the count goes back to 0 even though the shaft did not move. A quadrature encoder only knows changes, not where it is.',
  ],
  scopeTitle: 'channel A and channel B',
  root: ['control_server', 'ros__parameters', 'encoder'], multi: true,
  yaml: wrap(`encoder:
  enabled: true
  sensors: ["encoder"]
  encoder:
    port_a: 0   # VMX channel index for channel A
    port_b: 1   # VMX channel index for channel B
    topic: "encoder"`),
  knobs: [{ key: 'port_a', type: 'int', min: 0, max: 21 }, { key: 'port_b', type: 'int', min: 0, max: 21 }, { key: 'topic', type: 'text', help: 'Unlike most components, this one lets you pick the topic name.' }],
  world: [
    { k: 'rpm', label: 'Shaft speed', min: -60, max: 60, step: 1, v: 12, unit: 'rpm' },
    { k: 'n', label: 'Slots on the disc', min: 4, max: 36, step: 1, v: 12 },
    { k: 'swap', label: 'A and B wires swapped', type: 'toggle', v: false, on: 'SWAPPED', off: 'CORRECT' },
    { type: 'button', label: 'power cycle', help: 'Turn the robot off and on again.', on: ctx => { ctx.o.base = ctx.o.phase; } },
  ],
  camera: { pos: [1.4, 1.2, 2.6], target: [0, .7, 0] },
  validate(ctx) {
    const out = [], a = ctx.p('port_a'), b = ctx.p('port_b');
    if (!isPin(a)) out.push(['e', `port_a: ${a} is not a DIO channel (0–21)`, 'Channel A must be a digital channel, 0 to 21.']);
    if (!isPin(b)) out.push(['e', `port_b: ${b} is not a DIO channel (0–21)`, 'Channel B must be a digital channel, 0 to 21.']);
    if (isPin(a) && a === b) out.push(['e', 'port_a and port_b are the same channel', 'A and B are two separate signals, so they need two channels.']);
    if (!ctx.p('topic')) out.push(['e', 'topic is empty', 'Give the encoder a topic name.']);
    return out;
  },
  startMsg: ctx => `${ctx.name} -> port_a: ${ctx.p('port_a')}, port_b: ${ctx.p('port_b')}, topic: ${ctx.p('topic')}`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12));
    o.disc = new THREE.Group(); o.disc.position.set(0, .8, 0); g.add(o.disc);
    const shaft = H.cyl(.05, 1, 0x8c98a4, { metalness: .7 }); shaft.rotation.x = Math.PI / 2; shaft.position.set(0, .8, -.4); g.add(shaft);
    const mk = (z, col, name) => { const s = H.box(.12, .12, .12, 0x12181e); s.position.set(0, 0, z); const led = H.sphere(.045, col, { emissive: col, emissiveIntensity: 0 }); led.position.set(0, .1, z); const l = H.label(name, '#' + col.toString(16).padStart(6, '0'), .9); l.position.set(0, .3, z); const gg = new THREE.Group(); gg.add(s, led, l); g.add(gg); return { gg, led }; };
    o.A = mk(.18, C.accent, 'A'); o.B = mk(.18, C.blue, 'B');
    o.phase = 0; o.base = 0; o.n = 0; o.dir = 'forward';
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, N = w.n;
    if (o.n !== N) { // rebuild the slotted disc
      o.n = N; while (o.disc.children.length) { const c = o.disc.children.pop(); c.geometry?.dispose(); }
      const hub = H.cyl(.5, .04, 0x25364a); hub.rotation.x = Math.PI / 2; o.disc.add(hub);
      for (let i = 0; i < N; i++) { const a = (i + .25) / N * Math.PI * 2, tooth = H.box(.2, Math.PI * 1.3 / N * .5, .045, 0xc9d3dc); tooth.position.set(Math.cos(a) * .58, Math.sin(a) * .58, 0); tooth.rotation.z = a; o.disc.add(tooth); }
      const m = H.box(.3, .05, .05, C.yellow, { emissive: C.yellow, emissiveIntensity: .5 }); m.position.x = .25; o.disc.add(m);
      const pitch = Math.PI * 2 / N; // sensors sit a quarter of a slot apart, near the top of the disc
      const half = (Math.round(.45 / pitch) + .25) * pitch / 2; // whole slots + a quarter: same signal, easier to see
      o.A.gg.position.set(Math.cos(Math.PI / 2 + half) * .58, .8 + Math.sin(Math.PI / 2 + half) * .58, 0);
      o.B.gg.position.set(Math.cos(Math.PI / 2 - half) * .58, .8 + Math.sin(Math.PI / 2 - half) * .58, 0);
    }
    const cps = w.rpm / 60 * N; o.phase += cps * dt; o.disc.rotation.z = -o.phase / N * Math.PI * 2;
    const frac = x => x - Math.floor(x), sgn = w.swap ? -1 : 1;
    const a = p => (frac(p) < .5 ? 1 : 0), b = p => (frac(p - .25) < .5 ? 1 : 0);
    const A = w.swap ? b(o.phase) : a(o.phase), B = w.swap ? a(o.phase) : b(o.phase);
    o.A.led.material.emissiveIntensity = A ? 1.6 : 0; o.B.led.material.emissiveIntensity = B ? 1.6 : 0;
    o.count = Math.floor((o.phase - o.base) * 4) * sgn; if (w.rpm) o.dir = w.rpm * sgn > 0 ? 'forward' : 'reverse';
    ctx.readout(`count     ${o.count}\ndirection ${o.dir}\nturns     ${(o.count / (4 * N)).toFixed(2)}\npulses    ${Math.abs(cps).toFixed(1)} per s`);
    const span = clamp(3 / Math.max(Math.abs(cps), .5), .2, 4), ph = tt => o.phase - cps * (span - tt);
    ctx.scope.wave([
      { name: `A  ch${ctx.p('port_a')}`, color: css.accent, step: true, label: A ? 'HIGH' : 'LOW', fn: tt => (w.swap ? b(ph(tt)) : a(ph(tt))) },
      { name: `B  ch${ctx.p('port_b')}`, color: css.blue, step: true, label: B ? 'HIGH' : 'LOW', fn: tt => (w.swap ? a(ph(tt)) : b(ph(tt))) },
    ], span, s => (s === span ? 'now' : '-' + ((span - s) * 1000).toFixed(0) + ' ms'), [], 34);
    ctx.scope.notes([w.rpm === 0 ? 'stopped: no edges, no counts' : (o.dir === 'forward' ? 'A leads B → counting up' : 'B leads A → counting down'), `4 edges per slot × ${N} slots = ${4 * N} counts per turn`]);
  },
  topics(ctx) {
    return { hz: 20, list: [{ name: `/${ctx.p('topic', 'encoder')}`, type: 'studica_control/msg/EncoderMsg', dir: 'pub', text: `encoder_count: ${ctx.o.count || 0}\nencoder_direction: ${ctx.o.dir}` }] };
  },
});

/* ------------------------------------------------------------------ Duty-cycle (absolute) encoder */
register({
  id: 'duty_cycle', name: 'Absolute encoder', icon: '🧭', group: 'Motion', tagline: 'duty-cycle encoder · 1 wire',
  what: 'An absolute encoder knows its angle the moment it powers on, like a compass rather than a step counter. It reports the angle as a pulse whose <b>width</b> is the message: pulse high for 25% of the time means 90°, 50% means 180°.',
  tryThis: [
    'Turn the shaft slowly by hand and watch the pulse get wider. The pulse never speeds up or slows down, it only changes width.',
    'Go past 360°. <code>absolute_angle</code> wraps back to 0, <code>rollover_count</code> goes up by one, and <code>total_rotation</code> keeps climbing.',
    'Press <b>power cycle</b>. The angle is still right (compare with the Encoder page, where the count is lost). Only the rollover count resets.',
    'Set <code>port: 9</code>. Duty-cycle inputs only exist on even channels 0, 2, 4, 6, 8, 10.',
  ],
  scopeTitle: 'the PWM signal from the encoder',
  root: ['control_server', 'ros__parameters', 'duty_cycle'], multi: true,
  yaml: wrap(`duty_cycle:
  enabled: true
  sensors: ["arm_angle"]
  arm_angle:
    port: 8       # VMX channel index (0, 2, 4, 6, 8 or 10)
    topic: "duty_cycle_encoder"`),
  knobs: [{ key: 'port', type: 'int', min: 0, max: 21, help: 'Only 0, 2, 4, 6, 8, 10 can measure duty cycle.' }, { key: 'topic', type: 'text' }],
  world: [
    { k: 'hand', label: 'Turn the shaft by hand', min: 0, max: 360, step: 1, v: 90, unit: '°' },
    { k: 'rpm', label: 'Or spin it', min: -30, max: 30, step: 1, v: 0, unit: 'rpm' },
    { type: 'button', label: 'power cycle', help: 'Turn the robot off and on again.', on: ctx => { ctx.o.roll0 = Math.floor(ctx.o.total / 360); } },
  ],
  camera: { pos: [1.2, 1.3, 2.7], target: [0, .8, 0] },
  validate(ctx) {
    const p = ctx.p('port');
    if (![0, 2, 4, 6, 8, 10].includes(p)) return [['e', `port: ${p} cannot read duty cycle (use 0, 2, 4, 6, 8 or 10)`, 'Only the even channels 0 to 10 have the timer needed to measure pulse width.']];
    return ctx.p('topic') ? [] : [['e', 'topic is empty', 'Give the encoder a topic name.']];
  },
  startMsg: ctx => `${ctx.name} -> port: ${ctx.p('port')}, topic: ${ctx.p('topic')}`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12));
    const body = H.cyl(.42, .3, 0x25364a); body.rotation.x = Math.PI / 2; body.position.set(0, .8, -.2); g.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.72, .015, 8, 64), H.mat(0x41607c)); ring.position.set(0, .8, 0); g.add(ring);
    [0, 90, 180, 270].forEach(d => { const l = H.label(d + '°', css.muted, .8); l.position.set(Math.sin(rad(d)) * .92, .8 + Math.cos(rad(d)) * .92, 0); g.add(l); });
    o.rot = new THREE.Group(); o.rot.position.set(0, .8, 0); g.add(o.rot);
    const shaft = H.cyl(.07, .5, 0xc9d3dc, { metalness: .8, roughness: .3 }); shaft.rotation.x = Math.PI / 2; shaft.position.z = .1; o.rot.add(shaft);
    const ptr = H.box(.06, .66, .04, C.yellow, { emissive: C.yellow, emissiveIntensity: .5 }); ptr.position.set(0, .33, .3); o.rot.add(ptr);
    const mN = H.box(.08, .1, .06, C.bad); mN.position.set(0, .05, -.02); o.rot.add(mN); const mS = H.box(.08, .1, .06, C.blue); mS.position.set(0, -.05, -.02); o.rot.add(mS);
    o.spin = 0; o.total = 90; o.roll0 = 0;
  },
  step(ctx, dt) {
    const { w, o } = ctx; o.spin += w.rpm * 6 * dt; o.total = w.hand + o.spin;
    const ang = ((o.total % 360) + 360) % 360, duty = ang / 360; o.ang = ang; o.rollover = Math.floor(o.total / 360) - o.roll0;
    o.rot.rotation.z = -rad(ang);
    ctx.readout(`angle    ${ang.toFixed(1)}°\nduty     ${(duty * 100).toFixed(1)} %\nrollover ${o.rollover}`);
    const T = 1 / 975.6, hi = duty * T;
    ctx.scope.wave([{ name: `PWM  ch${ctx.p('port')}`, color: css.accent, step: true, label: `${(hi * 1e6).toFixed(0)} µs high`, fn: tt => ((tt % T) < Math.max(hi, T * .004) ? 1 : 0) }],
      T * 3, s => (s * 1000).toFixed(2) + ' ms', [{ t: hi, label: `${(duty * 100).toFixed(0)}% of the cycle = ${ang.toFixed(0)}°`, color: css.yellow }, { t: T, label: 'one cycle', color: css.muted }]);
  },
  topics(ctx) {
    const o = ctx.o;
    return { hz: 20, list: [{ name: `/${ctx.p('topic', 'duty_cycle_encoder')}`, type: 'studica_control/msg/DutyCycleEncoderMsg', dir: 'pub', text: `absolute_angle: ${(o.ang || 0).toFixed(3)}\nrollover_count: ${o.rollover || 0}\ntotal_rotation: ${((o.rollover || 0) * 360 + (o.ang || 0)).toFixed(3)}` }] };
  },
});

/* ------------------------------------------------------------------ Servo */
const SERVO = { standard: { min: -150, max: 150, unit: '°', label: 'Target angle', pw: v => 1500 + v / 150 * 1000 }, continuous: { min: -100, max: 100, unit: '%', label: 'Speed', pw: v => 1500 + v / 100 * 500 }, linear: { min: 0, max: 100, unit: '%', label: 'Extension', pw: v => 1000 + v / 100 * 1000 } };
register({
  id: 'servo', name: 'Servo', icon: '🦾', group: 'Motion', tagline: 'standard · continuous · linear',
  what: 'A servo is a motor with its own little brain. You do not give it power, you give it a <b>target</b> as a pulse every 20 ms, and it gets there by itself. The same pulse means different things depending on the servo type, which is why <code>type</code> in the YAML matters.',
  tryThis: [
    'With <code>type: standard</code>, move the target. The pulse gets wider or narrower, and the arm goes to that angle and holds it.',
    'Jump from -150° to 150° in one go. The pulse changes instantly, but the arm needs time: <code>/servo/state</code> shows what you asked for, not where the arm really is.',
    'Change <code>type</code> to <code>continuous</code>. Now the same number is a <b>speed</b> and the arm never stops. You have lost position control.',
    'Change to <code>linear</code>: 0 to 100% of the stroke, in and out.',
    'Set <code>type: standard</code> but imagine a continuous servo is plugged in. Sending "90 degrees" would make it spin forever. Wrong type = wrong behaviour, with no error.',
  ],
  scopeTitle: 'PWM pulse sent to the servo',
  root: ['control_server', 'ros__parameters', 'servo'], multi: true,
  yaml: wrap(`servo:
  enabled: true
  sensors: ["servo"]
  servo:
    port: 14                # VMX PWM channel index
    type: "standard"        # "standard", "continuous", or "linear"`),
  knobs: [{ key: 'port', type: 'int', min: 0, max: 21 }, { key: 'type', type: 'select', options: ['standard', 'continuous', 'linear'] }],
  world: [{ k: 'cmd', label: 'Target', min: -150, max: 150, step: 1, v: 45, dyn: ctx => SERVO[ctx.p('type')] || SERVO.standard, help: 'The value you publish to the cmd topic.' }],
  camera: { pos: [1.3, 1.7, 2.3], target: [0, .55, 0] },
  validate(ctx) {
    const out = [], p = ctx.p('port'), ty = ctx.p('type');
    if (!isPin(p)) out.push(['e', `port: ${p} is not a PWM channel (0–21)`, 'Servos plug into a PWM channel, 0 to 21.']);
    if (!SERVO[ty]) out.push(['e', `type: "${ty}" must be standard, continuous or linear`, 'type can only be "standard", "continuous" or "linear".']);
    return out;
  },
  startMsg: ctx => `${ctx.name} -> port: ${ctx.p('port')}, type: ${ctx.p('type')}`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12));
    o.rotary = new THREE.Group(); g.add(o.rotary);
    const body = H.box(.8, .7, .4, 0x2b3d4f); body.position.set(-.2, .35, 0); o.rotary.add(body);
    const cap = H.cyl(.12, .1, 0xc9d3dc, { metalness: .7 }); cap.position.set(0, .75, 0); o.rotary.add(cap);
    o.horn = new THREE.Group(); o.horn.position.set(0, .82, 0); o.rotary.add(o.horn);
    const arm = H.box(.9, .05, .14, C.white); arm.position.x = .36; o.horn.add(arm);
    const tip = H.sphere(.07, C.yellow, { emissive: C.yellow, emissiveIntensity: .6 }); tip.position.set(.8, 0, 0); o.horn.add(tip);
    o.ghost = H.box(.9, .02, .04, C.accent, { transparent: true, opacity: .55 }); o.ghostG = new THREE.Group(); o.ghostG.position.set(0, .84, 0); o.ghost.position.x = .45; o.ghostG.add(o.ghost); o.rotary.add(o.ghostG);
    const arc = []; for (let a = -150; a <= 150; a += 5) arc.push([Math.cos(rad(a)) * .95, .8, -Math.sin(rad(a)) * .95]); o.arc = H.line(arc, 0x41607c); o.rotary.add(o.arc);
    [-150, 0, 150].forEach(a => { const l = H.label(a + '°', css.muted, .7); l.position.set(Math.cos(rad(a)) * 1.12, .85, -Math.sin(rad(a)) * 1.12); o.rotary.add(l); o['l' + a] = l; });
    o.lin = new THREE.Group(); g.add(o.lin);
    const lb = H.box(1.1, .22, .22, 0x2b3d4f); lb.position.set(-.3, .4, 0); o.lin.add(lb);
    o.rod = H.box(1, .09, .09, 0xc9d3dc, { metalness: .8 }); o.lin.add(o.rod);
    o.pos = 45; o.spin = 0;
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, ty = SERVO[ctx.p('type')] ? ctx.p('type') : 'standard', S = SERVO[ty], cmd = clamp(w.cmd, S.min, S.max);
    o.rotary.visible = ty !== 'linear'; o.lin.visible = ty === 'linear'; o.arc.visible = ty === 'standard'; o.ghostG.visible = ty === 'standard';
    [-150, 0, 150].forEach(a => { o['l' + a].visible = ty === 'standard'; });
    let actual;
    if (ty === 'standard') { const stepMax = 320 * dt; o.pos += clamp(cmd - o.pos, -stepMax, stepMax); o.horn.rotation.y = rad(o.pos); o.ghostG.rotation.y = rad(cmd); actual = `arm really at ${o.pos.toFixed(0)}°`; }
    else if (ty === 'continuous') { o.spin += cmd / 100 * 60 * 6 * dt; o.horn.rotation.y = rad(o.spin); actual = `spinning at ${(cmd * .6).toFixed(0)} rpm`; }
    else { if (o.pos > 100 || o.pos < 0) o.pos = clamp(o.pos, 0, 100); const sm = 60 * dt; o.pos += clamp(cmd - o.pos, -sm, sm); o.rod.position.set(.25 + o.pos / 100 * .5, .4, 0); actual = `rod at ${o.pos.toFixed(0)} % (${(o.pos / 2).toFixed(0)} mm)`; }
    const us = S.pw(cmd); o.cmd = cmd;
    ctx.readout(`${S.label.toLowerCase()} ${cmd}${S.unit}\npulse  ${us.toFixed(0)} µs\n${actual}`);
    ctx.scope.wave([{ name: `PWM  ch${ctx.p('port')}`, color: css.accent, step: true, label: `${us.toFixed(0)} µs`, fn: tt => ((tt % .02) < us / 1e6 ? 1 : 0) }],
      .045, s => (s * 1000).toFixed(0) + ' ms', [{ t: us / 1e6, label: `${us.toFixed(0)} µs wide = "${cmd}${S.unit}"`, color: css.yellow }, { t: .02, label: 'repeats every 20 ms', color: css.muted }]);
  },
  topics(ctx) {
    const n = ctx.name, c = ctx.o.cmd ?? 0;
    return { hz: 20, list: [
      { name: `/${n}/cmd`, type: 'std_msgs/msg/Float64', dir: 'sub', hz: 10, cmd: `ros2 topic pub --once /${n}/cmd std_msgs/msg/Float64 "{data: ${c.toFixed(1)}}"`, note: 'units depend on type: degrees, speed % or stroke %', text: `publishing: std_msgs.msg.Float64(data=${c.toFixed(1)})` },
      { name: `/${n}/state`, type: 'std_msgs/msg/Float64', dir: 'pub', note: 'last commanded value, not a measured position', text: `data: ${c.toFixed(1)}` }] };
  },
});

/* ------------------------------------------------------------------ IMU */
register({
  id: 'imu', name: 'IMU', icon: '🧿', group: 'Motion', tagline: 'navX 9-axis · built into the VMX',
  what: 'The IMU is the robot\'s inner ear. It senses rotation (gyroscope), acceleration and gravity (accelerometer), and magnetic north (compass), and blends them into one answer: which way am I facing and how am I tilted? It lives inside the VMX, so there are no pins to choose.',
  tryThis: [
    'Set a <b>turn rate</b> and watch yaw climb, wrap from +180° to -180°, and keep going. Your code must expect that jump.',
    'Tilt with <b>pitch</b> and <b>roll</b>. In the topic, gravity (9.8) moves from the z axis into x and y. That is how the IMU knows it is tilted.',
    'Press <b>zero_yaw</b>. The robot did not move, but "forward" is now wherever it is pointing. Do this once at the start of a run.',
    'The topic gives orientation as a <b>quaternion</b> (x, y, z, w), not degrees. Compare it with the yaw/pitch/roll in the read-out.',
    'Rename <code>topic</code> to <code>imu/data</code> and check the topic list.',
  ],
  scopeTitle: 'yaw, pitch, roll (degrees)',
  root: ['control_server', 'ros__parameters', 'imu'],
  yaml: wrap(`imu:
  enabled: true
  name: "imu"
  topic: "imu"
  frame_id: "imu_link"  # TF frame to stamp on published messages`),
  knobs: [{ key: 'name', type: 'text', help: 'Used for the service name.' }, { key: 'topic', type: 'text' }, { key: 'frame_id', type: 'text' }],
  world: [
    { k: 'rate', label: 'Turn rate', min: -180, max: 180, step: 5, v: 20, unit: '°/s' },
    { k: 'pitch', label: 'Pitch (nose down +)', min: -45, max: 45, step: 1, v: 0, unit: '°' },
    { k: 'roll', label: 'Roll', min: -45, max: 45, step: 1, v: 0, unit: '°' },
    { type: 'button', label: 'zero_yaw', help: 'Service call: make the current heading 0°.', on: ctx => { ctx.o.zero = ctx.o.yawTrue; } },
  ],
  camera: { pos: [1.8, 1.9, 2.4], target: [0, .5, 0] },
  validate(ctx) { return ctx.p('topic') ? [] : [['e', 'topic is empty', 'Give the IMU a topic name.']]; },
  startMsg: () => 'imu component ready.',
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12));
    o.bot = new THREE.Group(); o.bot.position.y = .55; o.bot.rotation.order = 'YZX'; g.add(o.bot);
    const plate = H.box(1.3, .06, 1, 0x25364a); o.bot.add(plate); const v = H.vmx(.9); v.position.y = .15; o.bot.add(v);
    const nose = H.box(.18, .07, .3, C.accent); nose.position.set(.7, 0, 0); o.bot.add(nose);
    const ax = (dir, col, name) => { const a = new THREE.ArrowHelper(new THREE.Vector3(...dir), new THREE.Vector3(0, .3, 0), .8, col, .16, .09); o.bot.add(a); const l = H.label(name, '#' + col.toString(16).padStart(6, '0'), .8); l.position.set(dir[0] * .95, .3 + dir[1] * .95, dir[2] * .95); o.bot.add(l); };
    ax([1, 0, 0], C.bad, 'x'); ax([0, 0, -1], C.accent, 'y'); ax([0, 1, 0], C.blue, 'z');
    const north = H.label('start heading →', css.muted, .6); north.position.set(1.25, .04, 0); g.add(north);
    o.yawTrue = 0; o.zero = 0; o.m = {};
  },
  step(ctx, dt, t) {
    const { w, o } = ctx; o.yawTrue += w.rate * dt;
    let yaw = ((o.yawTrue - o.zero + 180) % 360 + 360) % 360 - 180; const p = rad(w.pitch), r = rad(w.roll), y = rad(yaw);
    o.bot.rotation.set(r, rad(o.yawTrue), -p);
    const cy = Math.cos(y / 2), sy = Math.sin(y / 2), cp = Math.cos(p / 2), sp = Math.sin(p / 2), cr = Math.cos(r / 2), sr = Math.sin(r / 2), G = 9.80665;
    o.m = { yaw, q: [sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy],
      w: [gauss() * .002, gauss() * .002, rad(w.rate) + gauss() * .002], a: [-G * Math.sin(p) + gauss() * .02, G * Math.sin(r) * Math.cos(p) + gauss() * .02, G * Math.cos(r) * Math.cos(p) + gauss() * .02] };
    ctx.readout(`yaw   ${yaw.toFixed(1)}°\npitch ${w.pitch.toFixed(1)}°\nroll  ${w.roll.toFixed(1)}°`);
    ctx.scope.roll(t, [{ name: 'yaw', color: css.yellow, v: yaw, min: -180, max: 180, label: yaw.toFixed(0) + '°' }, { name: 'pitch', color: css.accent, v: w.pitch, min: -45, max: 45, label: w.pitch + '°' }, { name: 'roll', color: css.blue, v: w.roll, min: -45, max: 45, label: w.roll + '°' }]);
  },
  topics(ctx) {
    const m = ctx.o.m, v = a => `\n  x: ${f(a[0], 5)}\n  y: ${f(a[1], 5)}\n  z: ${f(a[2], 5)}`;
    if (!m.q) return { hz: 20, list: [] };
    return { hz: 20, list: [{ name: `/${ctx.p('topic', 'imu')}`, type: 'sensor_msgs/msg/Imu', dir: 'pub', note: 'covariance[0] = -1 means "unknown"',
      text: `${hdr(ctx, ctx.p('frame_id', 'imu_link'))}\norientation:${v(m.q)}\n  w: ${f(m.q[3], 5)}\norientation_covariance: [-1.0, 0.0, '...']\nangular_velocity:${v(m.w)}\nlinear_acceleration:${v(m.a)}` }] };
  },
});
