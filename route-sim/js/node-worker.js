// One worker = one running ROS node. The student's Python runs here, in real (Micro)Python.
import { loadMicroPython } from '../vendor/micropython.mjs';

let out = [], exited = null, mp = null, prog = null;
const flush = type => { postMessage({ type, out, exited }); out = []; };
const host = {
  publish: (topic, type, json) => out.push({ k: 'pub', topic, type, data: JSON.parse(json) }),
  advertise: (topic, type) => out.push({ k: 'adv', topic, type }),
  subscribe: (topic, type) => out.push({ k: 'sub', topic, type }),
  node: name => out.push({ k: 'node', name }),
  log: (level, name, text) => out.push({ k: 'log', level, name, text }),
  exited: err => { exited = { err }; },
  setup_done: (err, json) => postMessage({ type: 'setup', err, info: JSON.parse(json) }),
};

// rclpy.spin() has to wait without freezing the browser, so inside main() it becomes a "yield".
// Line numbers stay the same, so error messages still point at the student's own line.
export function spinToYield(src) {
  let inMain = false;
  return src.split('\n').map(line => {
    if (/^\S/.test(line) && !line.startsWith('#')) inMain = /^def\s+\w+\s*\(/.test(line);
    return inMain ? line.replace(/^(\s+(?:try:\s*)?)rclpy\.spin(_once)?\(/, '$1yield rclpy._spin$2(') : line;
  }).join('\n');
}

onmessage = async ({ data: m }) => {
  if (m.type === 'start' || m.type === 'setup') {
    const [py, shim] = await Promise.all([
      loadMicroPython({ stdout: l => out.push({ k: 'print', text: l }), stderr: l => out.push({ k: 'print', text: l }), linebuffer: true }),
      fetch(new URL('./rclpy_shim.py', import.meta.url)).then(r => r.text()),
    ]);
    mp = py; mp.registerJsModule('_host', host); mp.runPython(shim);
    if (m.type === 'setup') return mp.globals.get('_setup')(m.src, m.path);
    prog = m; postMessage({ type: 'loaded' });
  } else if (m.type === 'go') {          // start on the simulator's clock, not at zero
    mp.globals.get('_start')(spinToYield(prog.src), prog.path, prog.module, prog.func, m.t);
    flush('started');
  } else if (m.type === 'step') {
    mp.globals.get('_step')(m.t, JSON.stringify(m.inbox)); flush('stepped');
  } else if (m.type === 'interrupt') {
    mp.globals.get('_interrupt')(); flush('stepped');
  }
};
