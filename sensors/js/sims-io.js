// Line, colour, switches, lights, battery, gamepad
import { register, THREE, H, C, css, clamp, rad, gauss, f } from './core.js';
import { hdr, isPin, wrap } from './util.js';

const erf = x => { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + .3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-a * a)); };
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = c => (c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4));
const enc = c => Math.round(255 * clamp(c <= .0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - .055, 0, 1));

/* ------------------------------------------------------------------ Cobra line sensor */
register({
  id: 'cobra', name: 'Cobra line sensor', icon: '〰️', group: 'Floor & colour', tagline: '4 reflectance sensors · I2C',
  what: 'Four little eyes in a row, looking down. Each one shines infrared light at the floor and measures how much bounces back. White floor reflects a lot, black tape reflects very little. Comparing the four readings tells you where the line is under the robot.',
  tryThis: [
    'Slide the line left and right. Only the channel directly above it changes much: that pattern is your steering signal.',
    'Park the line exactly between two sensors. Both read "half dark". Good line followers use these in-between values, not just on/off.',
    'Raise the <b>sensor height</b>. The readings blur together and the contrast fades. Mounting height matters as much as code.',
    'Make the line narrower than the gap between sensors, then put it between two of them. The robot can lose the line while sitting right on it.',
    'Change <code>vref</code> to 3.3. Same floor, but every voltage is rescaled. Any threshold in your code must match the vref you set.',
  ],
  scopeTitle: 'voltage on each channel',
  root: ['control_server', 'ros__parameters', 'cobra'], multi: true,
  yaml: wrap(`cobra:
  enabled: true
  sensors: ["cobra"]
  cobra:
    vref: 5.0   # reference voltage (V)`),
  knobs: [{ key: 'vref', type: 'num', min: .1, max: 5.5, step: .1, help: 'Use 5.0 or 3.3 to match how the sensor is powered.' }],
  world: [
    { k: 'off', label: 'Line position', min: -40, max: 40, step: .5, v: 6, unit: 'mm', help: 'Negative = line is to the robot\'s left.' },
    { k: 'lw', label: 'Line width', min: 4, max: 40, step: 1, v: 19, unit: 'mm' },
    { k: 'h', label: 'Sensor height above floor', min: 2, max: 40, step: 1, v: 6, unit: 'mm' },
    { k: 'inv', label: 'Floor', type: 'toggle', v: false, on: 'white line, black floor', off: 'black line, white floor' },
  ],
  camera: { pos: [.3, 1.5, 2.1], target: [0, .15, 0] },
  validate(ctx) {
    const v = ctx.p('vref');
    if (typeof v !== 'number' || v <= 0) return [['e', `vref: ${v} must be a positive number`, 'vref is the voltage that the highest reading stands for. It has to be a positive number.']];
    return (Math.abs(v - 5) > .01 && Math.abs(v - 3.3) > .01) ? [['w', `vref ${v} V is unusual. The sensor is normally powered from 5.0 V or 3.3 V`]] : [];
  },
  startMsg: ctx => `${ctx.name} -> vref: ${ctx.p('vref')}`,
  build(ctx) {
    const g = ctx.group, o = ctx.o;
    o.floor = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2), H.mat(0xcfd6dd)); o.floor.rotation.x = -Math.PI / 2; g.add(o.floor);
    o.line = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), H.mat(0x0b0e12)); o.line.rotation.x = -Math.PI / 2; o.line.position.y = .002; g.add(o.line);
    o.bar = new THREE.Group(); g.add(o.bar);
    const pcb = H.box(1.5, .05, .32, 0x7a1f1f); o.bar.add(pcb);
    o.eyes = [0, 1, 2, 3].map(i => {
      const x = (i - 1.5) * .3, e = H.box(.12, .08, .16, 0x10161c); e.position.set(x, -.06, 0); o.bar.add(e);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(.11, 1, 20, 1, true), H.glow(C.bad, .3)); o.bar.add(cone);
      const l = H.label('ch_' + i, css.muted, .7); l.position.set(x, .22, 0); o.bar.add(l);
      return { x, cone };
    });
    o.v = [0, 0, 0, 0];
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, vref = ctx.p('vref', 5), S = 1 / 40, hh = .1 + w.h * S;
    o.floor.material.color.setHex(w.inv ? 0x0b0e12 : 0xcfd6dd); o.line.material.color.setHex(w.inv ? 0xcfd6dd : 0x0b0e12);
    o.line.position.x = w.off * S; o.line.scale.x = w.lw * S; o.bar.position.y = hh;
    const sig = 1.5 + w.h * .45, contrast = clamp(1.05 - w.h / 55, .15, 1);
    o.eyes.forEach((e, i) => {
      const x = (i - 1.5) * 12, cov = .5 * (erf((x - (w.off - w.lw / 2)) / (sig * 1.414)) - erf((x - (w.off + w.lw / 2)) / (sig * 1.414)));
      const dark = w.inv ? 1 - cov : cov;
      o.v[i] = clamp(vref * (.5 + (dark - .5) * .84 * contrast) + gauss() * .012 * vref, 0, vref);
      e.cone.scale.set(1 + w.h * .09, hh - .1, 1 + w.h * .09); e.cone.position.set(e.x, -(hh - .1) / 2 - .1, 0);
      e.cone.material.opacity = .12 + .4 * (1 - o.v[i] / vref);
    });
    const mn = Math.min(...o.v), mx = Math.max(...o.v), wt = o.v.map(v => (w.inv ? mx - v : v - mn)), sum = wt.reduce((a, b) => a + b, 0);
    const est = sum > vref * .08 ? wt.reduce((a, v, i) => a + v * (i - 1.5) * 12, 0) / sum : NaN;
    ctx.readout(`${o.v.map((v, i) => `ch_${i} ${v.toFixed(2)} V`).join('\n')}`);
    ctx.scope.bars(o.v.map((v, i) => ({ name: 'ch_' + i, v, max: vref, color: css.accent, label: v.toFixed(2) + ' V' })),
      [Number.isNaN(est) ? 'no line found: all channels look the same' : `your code could estimate: line ${Math.abs(est).toFixed(1)} mm ${est < -.5 ? 'left' : est > .5 ? 'right' : 'centred'} (really ${w.off} mm)`, 'in this model dark = high voltage. Check which way yours goes with topic echo.']);
  },
  topics(ctx) {
    return { hz: 20, list: [0, 1, 2, 3].map(i => ({ name: `/${ctx.name}/ch_${i}`, type: 'std_msgs/msg/Float32', dir: 'pub', text: `data: ${ctx.o.v[i].toFixed(4)}` })) };
  },
});

/* ------------------------------------------------------------------ Colore colour sensor */
const REFXY = { red: [.64, .33], blue: [.15, .06], yellow: [.45, .48] };
register({
  id: 'colore', name: 'Colore colour sensor', icon: '🎨', group: 'Floor & colour', tagline: 'RGB colour · CAN or USB',
  what: 'Lights up a surface with its own white LED and measures how much red, green and blue comes back. It can also compare the reading with colours you have taught it and tell you the name of the closest one.',
  tryThis: [
    'Pick different surface colours and watch <code>r g b</code> in the topic. Note the sensor reports 0.0 to 1.0, not 0 to 255.',
    'Turn <code>brightness</code> up to 100 with the sensor close. Everything washes out towards white and the match becomes <code>unknown</code>.',
    'Turn brightness down to 5 and move the sensor far away. The reading is dark and jittery. There is a sweet spot.',
    'Pick an orange surface. Is it "red" or "yellow"? Tighten <code>match_threshold</code> to 0.03 and it becomes <code>unknown</code>: a strict threshold avoids wrong guesses.',
    'Remove <code>"match"</code> from <code>publish_outputs</code> and the <code>color_match</code> topic is no longer published.',
  ],
  scopeTitle: 'what the sensor measured',
  root: ['control_server', 'ros__parameters', 'colore'], multi: true,
  yaml: wrap(`colore:
  enabled: true
  sensors: ["color0"]
  color0:
    transport: can            # can | usb
    can_id: 0                 # CAN only
    serial_port: /dev/ttyACM0 # USB only
    publish_rate_hz: 10       # readings per second (max useful 20)
    publish_outputs: ["info", "match"]
    brightness: 50            # white LED 0-100
    match_threshold: 0.08     # how close counts as a match
    match_references: ["red", "blue", "yellow"]
    match_red_xy:    [0.64, 0.33]
    match_blue_xy:   [0.15, 0.06]
    match_yellow_xy: [0.45, 0.48]`),
  knobs: [
    { key: 'brightness', type: 'int', min: 0, max: 100 }, { key: 'publish_rate_hz', type: 'int', min: 1, max: 20 },
    { key: 'match_threshold', type: 'num', min: .005, max: .3, step: .005 }, { key: 'publish_outputs', type: 'list', help: 'Comma separated: info, match.' },
    { key: 'transport', type: 'select', options: ['can', 'usb'] },
  ],
  world: [
    { k: 'col', label: 'Surface colour', type: 'color', v: '#f01d14' },
    { k: 'd', label: 'Sensor distance', min: 5, max: 60, step: 1, v: 20, unit: 'mm' },
  ],
  camera: { pos: [1.3, 1.5, 1.9], target: [0, .3, 0] },
  validate(ctx) {
    const out = [], tr = ctx.p('transport', 'can'), b = ctx.p('brightness', 50);
    if (tr !== 'can' && tr !== 'usb') out.push(['e', `transport: "${tr}" must be can or usb`, 'transport can only be "can" or "usb".']);
    if (typeof b !== 'number' || b < 0 || b > 100) out.push(['e', `brightness: ${b} must be 0–100`, 'brightness is a percentage, 0 to 100.']);
    (ctx.p('match_references', []) || []).forEach?.(n => { if (!Array.isArray(ctx.p(`match_${n}_xy`))) out.push(['w', `match_references lists "${n}" but there is no match_${n}_xy. Teach it with learn_color first`]); });
    if (ctx.p('publish_rate_hz', 10) > 20) out.push(['w', 'publish_rate_hz above 20 gives no extra readings']);
    return out;
  },
  startMsg: ctx => `${ctx.name} via ${ctx.p('transport', 'can') === 'usb' ? ctx.p('serial_port') : 'CAN id ' + ctx.p('can_id')} @ ${ctx.p('publish_rate_hz', 10)} Hz`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12));
    o.tile = H.box(1.6, .04, 1.6, 0xffffff); o.tile.position.y = .02; g.add(o.tile);
    o.sen = new THREE.Group(); g.add(o.sen); o.sen.add(H.box(.4, .12, .4, 0x12181e));
    const led = H.cyl(.05, .03, 0xffffff, { emissive: 0xffffff, emissiveIntensity: 1 }); led.position.y = -.07; o.sen.add(led); o.led = led;
    o.cone = new THREE.Mesh(new THREE.ConeGeometry(.5, 1, 28, 1, true), H.glow(0xffffff, .2)); g.add(o.cone);
    o.m = { rgb: [0, 0, 0], xy: [0, 0], Y: 0, label: 'unknown', conf: 0 }; o.acc = 1;
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, p = (k, d) => ctx.p(k, d), hgt = .15 + w.d / 60 * .9, br = clamp(p('brightness', 50), 0, 100);
    o.tile.material.color.set(w.col); o.sen.position.y = hgt; o.led.material.emissiveIntensity = br / 50;
    o.cone.scale.set(.3 + w.d / 60, hgt - .1, .3 + w.d / 60); o.cone.position.y = (hgt - .1) / 2 + .04; o.cone.material.opacity = .04 + br / 100 * .3;
    o.acc += dt;
    if (o.acc >= 1 / clamp(p('publish_rate_hz', 10), 1, 20)) {
      o.acc = 0;
      const gain = br / 50 * Math.pow(20 / w.d, 2), noise = .004 + .012 / Math.sqrt(Math.max(gain, .02));
      const raw = hexRgb(w.col).map(lin).map(c => c * gain + .01 + gauss() * noise * .5), rgb = raw.map(c => clamp(c, 0, 1));
      const X = .4124 * rgb[0] + .3576 * rgb[1] + .1805 * rgb[2], Y = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2], Z = .0193 * rgb[0] + .1192 * rgb[1] + .9505 * rgb[2], s = X + Y + Z || 1;
      const xy = [X / s, Y / s], th = p('match_threshold', .05); let best = 'unknown', bd = Infinity;
      (p('match_references', []) || []).forEach?.(n => { const r = p(`match_${n}_xy`); if (!Array.isArray(r)) return; const dd = Math.hypot(xy[0] - r[0], xy[1] - r[1]); if (dd < bd) { bd = dd; best = n; } });
      const ok = bd <= th; o.m = { rgb, xy, Y, label: ok ? best : 'unknown', conf: ok ? clamp(1 - bd / th, 0, 1) : 0, near: best, bd, sat: raw.some(c => c > 1), dim: Math.max(...rgb) < .08 };
    }
    const m = o.m, hex = '#' + m.rgb.map(c => enc(c).toString(16).padStart(2, '0')).join('');
    m.hex = hex;
    ctx.readout(`match  ${m.label}\nhex    ${hex}\n${m.sat ? 'washed out: too bright' : m.dim ? 'too dark: weak signal' : 'exposure ok'}`);
    const sc = ctx.scope, g = sc.g; sc.clear();
    g.fillStyle = w.col; g.fillRect(12, 26, 70, 70); g.fillStyle = hex; g.fillRect(92, 26, 70, 70);
    sc.text('real', 12, 18, css.muted); sc.text('measured', 92, 18, css.muted);
    ['r', 'g', 'b'].forEach((n, i) => { const y = 116 + i * 26; g.fillStyle = '#121c26'; g.fillRect(34, y, 128, 14); g.fillStyle = [css.bad, css.accent, css.blue][i]; g.fillRect(34, y, 128 * m.rgb[i], 14); sc.text(n, 14, y + 11, css.text); sc.text(m.rgb[i].toFixed(2), 168, y + 11, css.muted); });
    // chromaticity map: where the reading sits compared with the taught colours
    const x0 = Math.max(230, sc.w * .42), S = Math.min(sc.h - 44, sc.w - x0 - 20), y0 = 14, PX = v => x0 + v / .8 * S, PY = v => y0 + S - v / .8 * S;
    g.strokeStyle = css.line; g.strokeRect(x0, y0, S, S); sc.text('colour map (x, y)', x0, y0 + S + 14, css.muted);
    (ctx.p('match_references', []) || []).forEach?.(n => { const r = ctx.p(`match_${n}_xy`); if (!Array.isArray(r)) return; g.strokeStyle = n === m.label ? css.accent : css.muted; g.beginPath(); g.arc(PX(r[0]), PY(r[1]), ctx.p('match_threshold', .05) / .8 * S, 0, 7); g.stroke(); sc.text(n, PX(r[0]) + 6, PY(r[1]) - 6, n === m.label ? css.accent : css.muted); });
    g.fillStyle = css.yellow; g.beginPath(); g.arc(PX(m.xy[0]), PY(m.xy[1]), 5, 0, 7); g.fill();
    sc.text(m.label === 'unknown' ? `outside every circle → unknown` : `inside "${m.label}" → ${(m.conf * 100).toFixed(0)}% sure`, x0, y0 + S + 28, css.yellow);
  },
  topics(ctx) {
    const m = ctx.o.m, n = ctx.name, outs = ctx.p('publish_outputs', []) || [], hz = clamp(ctx.p('publish_rate_hz', 10), 1, 20);
    const list = [{ name: `/${n}/color`, type: 'std_msgs/msg/ColorRGBA', dir: 'pub', note: 'always published, values 0.0–1.0', text: `r: ${m.rgb[0].toFixed(4)}\ng: ${m.rgb[1].toFixed(4)}\nb: ${m.rgb[2].toFixed(4)}\na: 1.0` }];
    if (outs.includes?.('info')) list.push({ name: `/${n}/color_info`, type: 'studica_control/msg/ColoreColorMsg', dir: 'pub', text: `seq: ${Math.floor(ctx.t * hz) % 65536}\nr: ${enc(m.rgb[0])}\ng: ${enc(m.rgb[1])}\nb: ${enc(m.rgb[2])}\nhex: '${m.hex || ''}'\nx: ${m.xy[0].toFixed(4)}\ny: ${m.xy[1].toFixed(4)}\nz: ${m.Y.toFixed(4)}` });
    if (outs.includes?.('match')) list.push({ name: `/${n}/color_match`, type: 'studica_control/msg/ColoreMatch', dir: 'pub', text: `label: ${m.label}\nconfidence: ${m.conf.toFixed(3)}\nx: ${m.xy[0].toFixed(4)}\ny: ${m.xy[1].toFixed(4)}` });
    return { hz, list };
  },
});

/* ------------------------------------------------------------------ DIO */
register({
  id: 'dio', name: 'Digital I/O', icon: '🔘', group: 'Switches & lights', tagline: 'one pin · input or output',
  what: 'The simplest signal there is: a pin that is either HIGH or LOW. As an <b>input</b> it reads a button or limit switch. As an <b>output</b> it switches something on or off. Input pins have a built-in pull-up, so an unpressed button reads HIGH and pressing it pulls the pin LOW.',
  tryThis: [
    'Hold the button. The pin goes <b>LOW</b>, and the topic says <code>data: false</code>. Pressed = false surprises everyone the first time.',
    'Use <b>quick tap</b> a few times. The node only checks the pin 10 times a second, so short taps are often missed. Compare "taps" with "seen".',
    'Now set <code>interrupt_edge: "falling"</code> and tap again. Every tap is caught, because the pin itself raises the alarm.',
    'Switch on the <b>bouncy switch</b>. One press now reports several times. Set <code>debounce_ms: 20</code> to clean it up.',
    'Change <code>type</code> to <code>output</code>. The pin now listens to <code>/cmd</code> and drives the LED.',
  ],
  scopeTitle: 'the pin, and what the topic reported',
  root: ['control_server', 'ros__parameters', 'dio'], multi: true,
  yaml: wrap(`dio:
  enabled: true
  sensors: ["start_btn"]
  start_btn:
    pin: 15
    type: "input"            # "input" or "output"
    interrupt_edge: "none"   # "none", "rising", or "falling"
    debounce_ms: 0           # ignore repeats within this many ms`),
  knobs: [{ key: 'pin', type: 'int', min: 0, max: 21 }, { key: 'type', type: 'select', options: ['input', 'output'] }, { key: 'interrupt_edge', type: 'select', options: ['none', 'rising', 'falling'] }, { key: 'debounce_ms', type: 'int', min: 0, max: 200 }],
  world: [
    { k: 'press', label: 'Button (hold it)', type: 'toggle', momentary: true, v: false, on: 'PRESSED', off: 'released' },
    { type: 'button', label: 'quick tap (30 ms)', help: 'Faster than the 10 Hz poll.', on: ctx => { ctx.o.tapT = .03; } },
    { k: 'bounce', label: 'Bouncy switch', type: 'toggle', v: false, help: 'Cheap contacts chatter for a few ms.' },
    { k: 'out', label: 'Output command', type: 'toggle', v: false, on: 'true', off: 'false', help: 'Only used when type is "output".' },
    { type: 'button', label: 'reset counters', help: '', on: ctx => { ctx.o.taps = 0; ctx.o.seen = 0; } },
  ],
  camera: { pos: [1.4, 1.5, 2.1], target: [0, .35, 0] },
  validate(ctx) {
    const out = [], p = ctx.p('pin'), ty = ctx.p('type'), e = ctx.p('interrupt_edge', 'none');
    if (!isPin(p)) out.push(['e', `pin: ${p} is not a DIO channel (0–21)`, 'Digital pins are channels 0 to 21.']);
    if (ty !== 'input' && ty !== 'output') out.push(['e', `type: "${ty}" must be input or output`, 'type can only be "input" or "output".']);
    if (!['none', 'rising', 'falling'].includes(e)) out.push(['e', `interrupt_edge: "${e}" must be none, rising or falling`, 'interrupt_edge can only be "none", "rising" or "falling".']);
    else if (e !== 'none' && ty === 'output') out.push(['w', 'interrupt_edge is ignored for outputs']);
    return out;
  },
  startMsg: ctx => `${ctx.name} -> pin: ${ctx.p('pin')}, type: ${ctx.p('type')}, interrupt_edge: ${ctx.p('interrupt_edge', 'none')}, debounce: ${ctx.p('debounce_ms', 0)} ms`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12));
    const v = H.vmx(1); v.position.set(-1, .12, 0); g.add(v);
    o.sw = new THREE.Group(); o.sw.position.set(.6, 0, 0); g.add(o.sw);
    const sb = H.box(.5, .25, .5, 0x25364a); sb.position.y = .125; o.sw.add(sb);
    o.cap = H.cyl(.16, .16, C.bad); o.sw.add(o.cap);
    o.ledG = new THREE.Group(); o.ledG.position.set(.6, 0, 0); g.add(o.ledG);
    const lp = H.cyl(.05, .3, 0x8c98a4); lp.position.y = .15; o.ledG.add(lp);
    o.led = H.sphere(.16, C.accent, { emissive: C.accent, emissiveIntensity: 0 }); o.led.position.y = .42; o.ledG.add(o.led);
    o.wire = H.line([[-.55, .2, 0], [.35, .2, 0]], 0x93a4b5); g.add(o.wire);
    o.tag = null; o.level = 1; o.pub = true; o.acc = 0; o.taps = 0; o.seen = 0; o.tapT = 0; o.prev = 1; o.lastEvt = -9; o.events = 0; o.seenThis = true;
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, out = ctx.p('type') === 'output', edge = ctx.p('interrupt_edge', 'none'), db = ctx.p('debounce_ms', 0) / 1000;
    o.sw.visible = !out; o.ledG.visible = out;
    if (o.tapT > 0) o.tapT -= dt;
    const pressed = !out && (w.press || o.tapT > 0);
    o.level = out ? (w.out ? 1 : 0) : (pressed ? 0 : 1);
    o.cap.position.y = pressed ? .27 : .34; o.led.material.emissiveIntensity = o.level && out ? 2 : 0;
    o.wire.material.color.setHex(o.level ? C.accent : 0x4a5a6a);
    if (o.level !== o.prev) {
      if (!out && o.level === 0) { o.taps++; o.seenThis = false; }
      const kind = o.level ? 'rising' : 'falling';
      if (!out && edge === kind) { const n = (w.bounce && db < .005) ? 2 + Math.floor(Math.random() * 3) : 1; if (t - o.lastEvt >= db) { o.events += n; o.pub = !!o.level; o.lastEvt = t; if (!o.level && !o.seenThis) { o.seen++; o.seenThis = true; } o.flash = t; } }
      o.prev = o.level;
    }
    o.acc += dt; if (o.acc >= .1) { o.acc = 0; o.pub = !!o.level; if (!out && !o.level && !o.seenThis) { o.seen++; o.seenThis = true; } }
    ctx.readout(out ? `pin ${ctx.p('pin')}  ${o.level ? 'HIGH' : 'LOW'}\noutput ${o.level ? 'on' : 'off'}` : `pin ${ctx.p('pin')}  ${o.level ? 'HIGH' : 'LOW'}\ntaps made     ${o.taps}\nseen on topic ${o.seen}${edge !== 'none' ? `\ninterrupt msgs ${o.events}` : ''}`);
    ctx.scope.roll(t, [
      { name: `pin ${ctx.p('pin')}`, color: css.accent, v: o.level, min: -.15, max: 1.15, digital: true, label: o.level ? 'HIGH' : 'LOW' },
      { name: '/state', color: css.blue, v: o.pub ? 1 : 0, min: -.15, max: 1.15, digital: true, label: String(o.pub) },
    ], 5, out ? 'output: the pin follows /cmd' : (edge === 'none' ? 'polled every 100 ms: short taps slip through' : `interrupt on ${edge} edge: reported at once`));
  },
  topics(ctx) {
    const n = ctx.name, o = ctx.o, list = [{ name: `/${n}/state`, type: 'std_msgs/msg/Bool', dir: 'pub', note: 'true = pin HIGH. A pressed button (wired to GND) reads false.', text: `data: ${o.pub}` }];
    if (ctx.p('type') === 'output') list.unshift({ name: `/${n}/cmd`, type: 'std_msgs/msg/Bool', dir: 'sub', cmd: `ros2 topic pub --once /${n}/cmd std_msgs/msg/Bool "{data: ${!!ctx.w.out}}"`, text: `publishing: std_msgs.msg.Bool(data=${ctx.w.out ? 'True' : 'False'})` });
    return { hz: 10, list };
  },
});

/* ------------------------------------------------------------------ Light tower */
const LT = ['red', 'yellow', 'green', 'buzzer'];
register({
  id: 'light_tower', name: 'Light tower', icon: '🚦', group: 'Switches & lights', tagline: '3 lamps + buzzer · 5 digital outputs',
  what: 'A stack of red, yellow and green lamps with a buzzer: the robot\'s way of telling people what it is doing. Each lamp has its own output pin, plus one shared "continuous" pin that chooses between steady light and the tower\'s own built-in flashing.',
  tryThis: [
    'Choose a colour and switch between <b>solid</b>, <b>blink</b> and <b>blink_hw</b>. Watch the pins in the scope: who is doing the blinking?',
    'In <b>blink</b> mode the driver toggles the colour pin itself at <code>default_blink_hz</code>. Change it in the YAML.',
    'In <b>blink_hw</b> mode the colour pin stays HIGH and the <i>continuous</i> pin goes LOW: the tower flashes by itself at its own speed.',
    'Only one output is on at a time. Picking green switches red off automatically.',
    'Set <code>pin_red: -1</code> (not wired) and ask for red. The service still says OK, but nothing lights up.',
  ],
  scopeTitle: 'the five output pins',
  root: ['control_server', 'ros__parameters', 'light_tower'],
  yaml: wrap(`light_tower:
  enabled: true
  name: "light_tower"
  pin_continuous: 0   # HIGH = solid/on, LOW = hardware blink
  pin_red:        1
  pin_green:      2
  pin_yellow:     3
  pin_buzzer:     4
  default_blink_hz: 1.0`),
  knobs: [{ key: 'name', type: 'text' }, { key: 'pin_continuous', type: 'int', min: -1, max: 21 }, { key: 'pin_red', type: 'int', min: -1, max: 21 }, { key: 'pin_green', type: 'int', min: -1, max: 21 }, { key: 'pin_yellow', type: 'int', min: -1, max: 21 }, { key: 'pin_buzzer', type: 'int', min: -1, max: 21 }, { key: 'default_blink_hz', type: 'num', min: .2, max: 10, step: .1 }],
  world: [
    { k: 'color', label: 'Output', type: 'select', v: 'green', options: ['off', 'red', 'yellow', 'green', 'buzzer'] },
    { k: 'mode', label: 'Mode', type: 'select', v: 'solid', options: [['solid', 'solid'], ['blink', 'blink (driver toggles)'], ['blink_hw', 'blink_hw (tower flashes itself)'], ['hz', 'custom Hz']] },
    { k: 'hz', label: 'Custom blink rate', min: .5, max: 8, step: .5, v: 2.5, unit: 'Hz', help: 'Used when Mode is "custom Hz".' },
  ],
  camera: { pos: [1.5, 1.6, 2.3], target: [0, .8, 0] },
  validate(ctx) {
    const out = [], pins = ['continuous', 'red', 'green', 'yellow', 'buzzer'].map(n => [n, ctx.p('pin_' + n, -1)]);
    pins.forEach(([n, v]) => { if (!(Number.isInteger(v) && v >= -1 && v <= 21)) out.push(['e', `pin_${n}: ${v} must be -1 (unused) or 0–21`, 'Each pin is a digital channel 0 to 21, or -1 if that lamp is not wired.']); });
    const used = pins.filter(([, v]) => v >= 0).map(([, v]) => v); if (new Set(used).size !== used.length) out.push(['e', 'two outputs share the same pin', 'Every lamp needs its own pin. Two of them are set to the same channel.']);
    pins.filter(([, v]) => v === -1).forEach(([n]) => out.push(['w', `pin_${n} is -1: that output is not connected`]));
    return out;
  },
  startMsg: ctx => `light tower ready: continuous=${ctx.p('pin_continuous')} red=${ctx.p('pin_red')} green=${ctx.p('pin_green')} yellow=${ctx.p('pin_yellow')} buzzer=${ctx.p('pin_buzzer')} default_blink_hz=${Number(ctx.p('default_blink_hz', 1)).toFixed(1)}`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12));
    const base = H.cyl(.3, .12, 0x12181e); base.position.y = .06; g.add(base);
    const pole = H.cyl(.05, .5, 0x8c98a4, { metalness: .7 }); pole.position.y = .37; g.add(pole);
    const cols = { green: 0x2ee66b, yellow: 0xffc928, red: 0xff3b30 }; o.lamp = {};
    ['green', 'yellow', 'red'].forEach((n, i) => { const m = H.cyl(.2, .26, cols[n], { emissive: cols[n], emissiveIntensity: 0, transparent: true, opacity: .9 }); m.position.y = .76 + i * .28; g.add(m); o.lamp[n] = m; });
    o.buz = H.cyl(.21, .12, 0x12181e); o.buz.position.y = 1.62; g.add(o.buz);
    o.ring = new THREE.Mesh(new THREE.TorusGeometry(.3, .015, 8, 40), H.glow(C.white, .8)); o.ring.rotation.x = Math.PI / 2; o.ring.position.y = 1.7; g.add(o.ring);
    o.state = ''; o.tChange = 0; o.pins = {};
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, col = w.color, dhz = Number(ctx.p('default_blink_hz', 1));
    const hz = col === 'off' || w.mode === 'solid' ? 0 : w.mode === 'blink' ? dhz : w.mode === 'blink_hw' ? -1 : w.hz;
    const state = col === 'off' ? 'off' : hz === 0 ? `${col}:solid` : hz < 0 ? `${col}:blink_hw` : `${col}:blink:${hz.toFixed(6)}`;
    if (state !== o.state) { o.state = state; o.tChange = t; }
    o.req = col === 'off' ? 'off' : w.mode === 'solid' ? col : w.mode === 'hz' ? `${col}:${w.hz}` : `${col}:${w.mode}`;
    const sw = hz > 0 ? (t * hz) % 1 < .5 : true, hw = hz < 0 ? (t * 2) % 1 < .5 : true, wired = n => ctx.p('pin_' + n, -1) >= 0;
    LT.forEach(n => { o.pins[n] = col === n && sw ? 1 : 0; }); o.pins.continuous = col !== 'off' && hz >= 0 ? 1 : 0;
    const contOk = hz < 0 || wired('continuous');
    ['green', 'yellow', 'red'].forEach(n => { const on = o.pins[n] && hw && wired(n) && contOk, m = o.lamp[n].material; m.emissiveIntensity = on ? 2.2 : 0; m.color.copy(m.emissive).multiplyScalar(on ? 1 : .22); });
    const bz = o.pins.buzzer && hw && wired('buzzer') && contOk; o.ring.visible = !!bz; if (bz) { const s = 1 + (t * 3 % 1) * 1.2; o.ring.scale.set(s, s, 1); o.ring.material.opacity = 1 - (t * 3 % 1); }
    ctx.readout(`state  ${state}${col !== 'off' && !wired(col) ? '\n(pin is -1: nothing happens)' : ''}`);
    ctx.scope.roll(t, ['continuous', 'red', 'yellow', 'green', 'buzzer'].map((n, i) => ({ name: n.slice(0, 10), color: [css.muted, css.bad, css.yellow, css.accent, css.blue][i], v: o.pins[n], min: -.2, max: 1.2, digital: true, label: 'pin ' + ctx.p('pin_' + n, -1) })), 5);
  },
  topics(ctx) {
    const n = ctx.p('name', 'light_tower'), o = ctx.o;
    return { hz: 1, list: [
      { name: `/${n}/state`, type: 'std_msgs/msg/String', dir: 'pub', hz: ctx.t - o.tChange < .4 ? 30 : 1, note: 'sent on every change, plus once a second as a heartbeat', text: `data: ${o.state}` },
      { name: `/${n}/set`, type: 'studica_control/srv/SetData', dir: 'srv', hz: 5, cmd: `ros2 service call /${n}/set studica_control/srv/SetData "{params: '${o.req}'}"`, text: `response:\nstudica_control.srv.SetData_Response(success=True, message='${o.state}')` }] };
  },
});

/* ------------------------------------------------------------------ Power */
const NIMH = [[14.06, 1], [12.9, .94], [12.5, .86], [12.2, .72], [12, .58], [11.85, .44], [11.65, .3], [11.2, .16], [10.9, .1], [10.3, .04], [10, 0]];
const pct = v => { if (v >= 14.06) return 1; if (v <= 10) return 0; for (let i = 1; i < NIMH.length; i++) { const [vh, ph] = NIMH[i - 1], [vl, pl] = NIMH[i]; if (v <= vh && v >= vl) return pl + (v - vl) / (vh - vl) * (ph - pl); } return 0; };
register({
  id: 'power', name: 'Battery monitor', icon: '🔋', group: 'Switches & lights', tagline: 'always on · no enable flag',
  what: 'The VMX measures the battery voltage and the driver turns it into a rough "percent left" using a table measured from the Studica 12 V NiMH pack. It is the only component that starts by itself: there is nothing to enable.',
  tryThis: [
    'Drag the voltage down from 13 V. The percentage does not fall evenly: it hangs around the middle, then drops off a cliff near 11 V. Look at the curve.',
    'Switch <b>motors running</b> on. The voltage sags and the percentage dips at once, then recovers when you stop. Do not trust a reading taken while driving hard.',
    'Go below 11 V: health changes to DEAD. Below 10 V the pack is being damaged and the robot starts to shut down.',
    'Set <code>battery_count: 2</code>. Capacity doubles, but the voltage and percentage do not change: two packs in parallel last longer at the same voltage.',
  ],
  scopeTitle: 'voltage → percentage table',
  root: ['control_server', 'ros__parameters', 'power'], noEnable: true,
  yaml: wrap(`power:
  battery_count: 1   # 1 = 3.0 Ah (default)  |  2 = 6.0 Ah (two packs in parallel)`),
  knobs: [{ key: 'battery_count', type: 'int', min: 1, max: 2 }],
  world: [
    { k: 'v', label: 'Battery voltage (at rest)', min: 9.5, max: 14.2, step: .05, v: 12.4, unit: 'V', fmt: v => v.toFixed(2) },
    { k: 'load', label: 'Motors running', type: 'toggle', v: false },
  ],
  camera: { pos: [1.5, 1.3, 2.3], target: [0, .3, 0] },
  validate(ctx) { const n = ctx.p('battery_count', 1); return n === 1 || n === 2 ? [] : [['w', `power.battery_count=${n} is invalid. Must be 1 or 2. Defaulting to 1.`]]; },
  startMsg: ctx => `power monitor ready: ${ctx.p('battery_count') === 2 ? 2 : 1} pack(s), ${(ctx.p('battery_count') === 2 ? 6 : 3).toFixed(1)} Ah`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(6, 0, 12)); o.packs = [];
    [0, 1].forEach(k => { const pk = new THREE.Group(); pk.position.set(0, .16, k ? -.55 : .1); const cells = [];
      for (let i = 0; i < 10; i++) { const c = H.cyl(.11, .7, 0x2a8f5f, { emissive: 0x2a8f5f, emissiveIntensity: .2 }); c.rotation.x = Math.PI / 2; c.position.set((i % 5 - 2) * .23, Math.floor(i / 5) * .22, 0); pk.add(c); cells.push(c); }
      g.add(pk); o.packs.push({ pk, cells }); });
    o.sag = 0;
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, n = ctx.p('battery_count') === 2 ? 2 : 1;
    o.sag += ((w.load ? .7 / n : 0) - o.sag) * clamp(dt / .3, 0, 1); const v = w.v - o.sag + gauss() * .01, p = pct(v);
    o.v = v; o.p = p; o.n = n; o.packs[1].pk.visible = n === 2;
    const col = v < 10 ? 0x55131a : v < 11 ? 0xff3b30 : p < .3 ? 0xffb547 : 0x2ee66b;
    o.packs.forEach(pk => pk.cells.forEach((c, i) => { const on = i < Math.ceil(p * 10); c.material.color.setHex(on ? col : 0x25303b); c.material.emissive.setHex(on ? col : 0); }));
    ctx.readout(`${v.toFixed(2)} V  →  ${(p * 100).toFixed(0)} %\nhealth ${v >= 11 ? 'GOOD' : 'DEAD'}${v < 10 ? '\nshutting down!' : ''}\nabout ${(3 * n * p).toFixed(1)} Ah left`);
    ctx.scope.curve({ fn: x => pct(x) * 100, x0: 9.5, x1: 14.2, y0: 0, y1: 100, xl: 'battery voltage (V)', yl: '% reported', xd: 1, yd: 0, color: css.accent,
      bands: [{ a: 9.5, b: 10, color: 'rgba(255,107,107,.18)', label: 'damage' }, { a: 10, b: 11, color: 'rgba(255,107,107,.08)', label: 'DEAD' }],
      marks: [{ x: v, y: p * 100, color: css.yellow, label: `${v.toFixed(2)} V = ${(p * 100).toFixed(0)}%` }] });
  },
  topics(ctx) {
    const o = ctx.o;
    return { hz: 2, list: [{ name: '/battery_state', type: 'sensor_msgs/msg/BatteryState', dir: 'pub', note: 'published twice a second',
      text: `${hdr(ctx, "''")}\nvoltage: ${(o.v || 0).toFixed(3)}\ncurrent: .nan\ncharge: .nan\ncapacity: .nan\ndesign_capacity: ${(3 * (o.n || 1)).toFixed(1)}\npercentage: ${(o.p || 0).toFixed(3)}\npower_supply_status: 2      # DISCHARGING\npower_supply_health: ${o.v >= 11 ? '1      # GOOD' : '3      # DEAD'}\npower_supply_technology: 1  # NIMH\npresent: true` }] };
  },
});

/* ------------------------------------------------------------------ Gamepad */
register({
  id: 'gamepad', name: 'Gamepad', icon: '🎮', group: 'Switches & lights', tagline: 'joystick → cmd_vel',
  what: 'Turns joystick movement into the standard ROS drive command, <code>cmd_vel</code>: how fast to go forward (<code>linear.x</code>), sideways (<code>linear.y</code>) and how fast to turn (<code>angular.z</code>). A separate <code>joy</code> node reads the controller; this component only translates.',
  tryThis: [
    'Push the left stick up. <code>axes[1]</code> changes in <code>/joy</code>, and because <code>axis_linear_x: 1</code>, that becomes <code>linear.x</code>.',
    'Your three-wheel robot can slide sideways. Set <code>axis_linear_y: 0</code> and <code>axis_angular_z: 3</code>: left stick now drives in any direction, right stick turns.',
    'Nudge a stick very slightly. Nothing happens until you pass the <code>deadzone</code>. Set it to 0 and the robot creeps from stick wobble.',
    'Hold <b>turbo</b>. Speeds are multiplied by <code>turbo_multiplier</code>.',
    'Set every axis to -1: the driver warns that nothing is mapped and the robot never moves.',
  ],
  scopeTitle: 'cmd_vel',
  root: ['control_server', 'ros__parameters', 'gamepad'],
  yaml: wrap(`gamepad:
  enabled: true
  axis_linear_x: 1      # joystick axis for forward/back (-1 = unmapped)
  axis_linear_y: -1     # joystick axis for strafe      (-1 = unmapped)
  axis_angular_z: 0     # joystick axis for rotation    (-1 = unmapped)
  button_turbo: 5       # button index that activates turbo mode
  linear_scale: 1.0     # scale factor applied to linear axes
  angular_scale: 1.0    # scale factor applied to angular axis
  deadzone: 0.05        # axis values below this are treated as zero
  turbo_multiplier: 2.0 # speed multiplier when turbo button is held
  publish_rate: 50      # cmd_vel publish rate in Hz
  cmd_vel_topic: "cmd_vel"`),
  knobs: [
    { key: 'axis_linear_x', type: 'int', min: -1, max: 5 }, { key: 'axis_linear_y', type: 'int', min: -1, max: 5 }, { key: 'axis_angular_z', type: 'int', min: -1, max: 5 },
    { key: 'linear_scale', type: 'num', min: 0, max: 3, step: .1 }, { key: 'angular_scale', type: 'num', min: 0, max: 5, step: .1 }, { key: 'deadzone', type: 'num', min: 0, max: .9, step: .01 },
    { key: 'turbo_multiplier', type: 'num', min: 1, max: 5, step: .5 }, { key: 'publish_rate', type: 'int', min: 1, max: 100 }, { key: 'cmd_vel_topic', type: 'text' },
  ],
  world: [
    { type: 'pads', pads: [{ label: 'left stick  (axes 0, 1)', kx: 'lx', ky: 'ly' }, { label: 'right stick  (axes 3, 4)', kx: 'rx', ky: 'ry' }] },
    { k: 'turbo', label: 'Turbo button (hold)', type: 'toggle', momentary: true, v: false, on: 'HELD', off: 'released' },
    { type: 'button', label: 'put robot back', help: '', on: ctx => { ctx.o.pose = [0, 0, 0]; } },
  ],
  camera: { pos: [-2.2, 3, 2.6], target: [0, 0, 0] },
  validate(ctx) {
    const out = [], ax = ['axis_linear_x', 'axis_linear_y', 'axis_angular_z'].map(k => ctx.p(k, -1));
    if (ax.some(a => !Number.isInteger(a))) out.push(['e', 'axis indices must be whole numbers', 'Axis numbers are whole numbers (or -1 for "not used").']);
    else if (ax.every(a => a < 0)) out.push(['w', 'all axes are unmapped (-1). Set at least one axis in params.yaml or publish to /gamepad_axis_remap']);
    const dz = ctx.p('deadzone', .05); if (typeof dz !== 'number' || dz < 0 || dz >= 1) out.push(['e', `deadzone: ${dz} must be between 0 and 1`, 'deadzone is a fraction of stick travel, 0 to 1.']);
    return out;
  },
  startMsg: ctx => `gamepad controls: axis[${ctx.p('axis_linear_x', 1)}/${ctx.p('axis_linear_y', -1)}] = movement, axis[${ctx.p('axis_angular_z', 0)}] = rotation, button[${ctx.p('button_turbo', 5)}] = turbo`,
  build(ctx) {
    const g = ctx.group, o = ctx.o; g.add(H.floor(10, 0, 20));
    o.bot = new THREE.Group(); o.bot.scale.setScalar(1.5); g.add(o.bot);
    const body = H.cyl(.36, .12, 0x3b556e, {}, 6); body.position.y = .16; o.bot.add(body);
    const nose = H.box(.2, .06, .12, C.accent); nose.position.set(.36, .2, 0); o.bot.add(nose);
    [90, 210, 330].forEach(a => { const wh = H.cyl(.1, .07, 0x10161c); wh.position.set(Math.cos(rad(a)) * .36, .1, -Math.sin(rad(a)) * .36); wh.rotation.x = Math.PI / 2; wh.rotation.z = rad(a) + Math.PI / 2; o.bot.add(wh); });
    o.arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, .32, 0), .01, C.yellow, .12, .08); g.add(o.arrow);
    o.pose = [0, 0, 0]; o.tw = [0, 0, 0]; o.axes = [0, 0, 0, 0, 0, 0]; o.w = { lx: 0, ly: 0, rx: 0, ry: 0 }; o.acc = 0;
    Object.assign(ctx.w, { lx: 0, ly: 0, rx: 0, ry: 0 });
  },
  step(ctx, dt, t) {
    const { w, o } = ctx, p = (k, d) => Number(ctx.p(k, d));
    o.axes = [-(w.lx || 0), w.ly || 0, 0, -(w.rx || 0), w.ry || 0, 0];
    const dz = p('deadzone', .05), ax = i => { const v = i >= 0 && i < o.axes.length ? o.axes[i] : 0; return Math.abs(v) < dz ? 0 : v; }, tb = w.turbo ? p('turbo_multiplier', 2) : 1;
    o.acc += dt; if (o.acc >= 1 / clamp(p('publish_rate', 50), 1, 100)) { o.acc = 0; o.tw = [ax(p('axis_linear_x', 1)) * p('linear_scale', 1) * tb, ax(p('axis_linear_y', -1)) * p('linear_scale', 1) * tb, ax(p('axis_angular_z', 0)) * p('angular_scale', 1) * tb]; }
    const [vx, vy, wz] = o.tw, th = o.pose[2], k = .8;
    o.pose[0] = clamp(o.pose[0] + (vx * Math.cos(th) - vy * Math.sin(th)) * k * dt, -4.4, 4.4); o.pose[1] = clamp(o.pose[1] + (vx * Math.sin(th) + vy * Math.cos(th)) * k * dt, -4.4, 4.4); o.pose[2] += wz * 1.6 * dt;
    o.bot.position.set(o.pose[0], 0, -o.pose[1]); o.bot.rotation.y = o.pose[2];
    const sp = Math.hypot(vx, vy); o.arrow.visible = sp > .01; if (sp > .01) { const a = th + Math.atan2(vy, vx); o.arrow.position.set(o.pose[0], .32, -o.pose[1]); o.arrow.setDirection(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a))); o.arrow.setLength(.3 + sp * .5, .14, .09); }
    ctx.readout(`linear.x  ${vx.toFixed(2)}\nlinear.y  ${vy.toFixed(2)}\nangular.z ${wz.toFixed(2)}${w.turbo ? '\nTURBO' : ''}`);
    const m = Math.max(1, p('linear_scale', 1) * p('turbo_multiplier', 2)), ma = Math.max(1, p('angular_scale', 1) * p('turbo_multiplier', 2));
    ctx.scope.roll(t, [{ name: 'linear.x', color: css.accent, v: vx, min: -m, max: m, label: vx.toFixed(2) + ' fwd' }, { name: 'linear.y', color: css.blue, v: vy, min: -m, max: m, label: vy.toFixed(2) + ' left' }, { name: 'angular.z', color: css.yellow, v: wz, min: -ma, max: ma, label: wz.toFixed(2) + ' turn' }], 5);
  },
  topics(ctx) {
    const o = ctx.o, [vx, vy, wz] = o.tw, bt = [0, 0, 0, 0, 0, 0, 0, 0]; const tbn = ctx.p('button_turbo', 5); if (ctx.w.turbo && tbn >= 0 && tbn < 8) bt[tbn] = 1;
    return { hz: clamp(Number(ctx.p('publish_rate', 50)), 1, 30), list: [
      { name: `/${ctx.p('cmd_vel_topic', 'cmd_vel')}`, type: 'geometry_msgs/msg/Twist', dir: 'pub', note: 'this is what the drive code listens to', text: `linear:\n  x: ${f(vx, 3)}\n  y: ${f(vy, 3)}\n  z: 0.0\nangular:\n  x: 0.0\n  y: 0.0\n  z: ${f(wz, 3)}` },
      { name: '/joy', type: 'sensor_msgs/msg/Joy', dir: 'pub', hz: 20, note: 'from the joy node: raw sticks and buttons. Left = +1, up = +1.', text: `${hdr(ctx, 'joy')}\naxes: [${o.axes.map(a => a.toFixed(2)).join(', ')}]\nbuttons: [${bt.join(', ')}]` }] };
  },
});
