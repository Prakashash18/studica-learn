// The pretend terminal: a few Linux commands, colcon and ros2.
import { HOME, WS, disk, get, split, resolve, mkdirp, write, isDir, isFile, read, short, makePackage } from './files.js';
import { TYPES } from './ros.js';

export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const later = ms => new Promise(r => setTimeout(r, ms));
const names = (n, all) => Object.keys(n.c).filter(k => all || !k.startsWith('.')).sort();

function tokenize(s) {
  const out = []; let cur = '', q = null, any = false;
  for (const ch of s) {
    if (q) { if (ch === q) q = null; else cur += ch; }
    else if (ch === '"' || ch === "'") { q = ch; any = true; }
    else if (/\s/.test(ch)) { if (cur || any) out.push(cur); cur = ''; any = false; }
    else cur += ch;
  }
  if (q) return null;
  if (cur || any) out.push(cur);
  return out;
}
function splitAnd(s) { const out = ['']; let q = null; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '&' && s[i + 1] === '&') { out.push(''); i++; continue; } out[out.length - 1] += c; } return out; }

/** "{x: 3.5, linear: {x: 1.0}}" -> object. Throws a message for the student. */
export function parseFlow(s) {
  let i = 0; const ws = () => { while (/\s/.test(s[i] || '')) i++; };
  function val() {
    ws();
    if (s[i] === '{') {
      i++; const o = {};
      for (;;) {
        ws(); if (s[i] === '}') { i++; return o; }
        const m = /^["']?([A-Za-z_]\w*)["']?\s*:/.exec(s.slice(i)); if (!m) throw 'Expected something like {x: 3.65, y: 0.35}';
        i += m[0].length; if (s[i] !== ' ') throw `Put a space after "${m[1]}:"`;
        o[m[1]] = val(); ws();
        if (s[i] === ',') i++; else if (s[i] !== '}') throw 'A comma or a closing } is missing';
      }
    }
    const m = /^("[^"]*"|'[^']*'|[^,}]+)/.exec(s.slice(i)); if (!m) throw 'A value is missing';
    i += m[0].length; const v = m[0].trim();
    if (/^["']/.test(v)) return v.slice(1, -1);
    if (v === 'true' || v === 'false') return v === 'true';
    return v !== '' && !isNaN(v) ? +v : v;
  }
  const v = val(); ws(); if (i < s.length || typeof v !== 'object') throw 'Expected something like {x: 3.65, y: 0.35}'; return v;
}
function fill(def, given, path = '') {
  const o = JSON.parse(JSON.stringify(def));
  for (const k in given) {
    if (!Object.prototype.hasOwnProperty.call(def, k)) throw `This message has no field called "${path + k}". It has: ${Object.keys(def).join(', ')}`;
    if (typeof def[k] !== typeof given[k]) throw `"${path + k}" must be a ${typeof def[k] === 'object' ? 'group like {x: 0.3}' : typeof def[k]}`;
    o[k] = typeof def[k] === 'object' ? fill(def[k], given[k], k + '.') : given[k];
  }
  return o;
}
const num = v => typeof v === 'number' ? (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(4))) : typeof v === 'string' ? `'${v}'` : String(v);
const yaml = (o, pad = '') => Object.keys(o).map(k => typeof o[k] === 'object' ? `${pad}${k}:\n${yaml(o[k], pad + '  ')}` : `${pad}${k}: ${num(o[k])}`).join('\n');
const pyRepr = (type, o) => `${type.replace(/\//g, '.')}(${Object.keys(o).map(k => `${k}=${typeof o[k] === 'object' ? pyRepr('geometry_msgs/msg/Vector3', o[k]) : num(o[k])}`).join(', ')})`;

export function createShell({ ros, inst, print, emit, openEditor, onProc }) {
  const out = (t, s, c = '') => print(t, c ? `<span class="${c}">${esc(s)}</span>` : esc(s));
  const tip = (t, html) => print(t, `<span class="tip">💡 ${html}</span>`);
  const setProc = (t, p) => { t.proc = p; onProc(t); };
  const endProc = t => { const p = t.proc; t.proc = null; onProc(t); if (p && p.done) p.done(); };
  const waitProc = t => new Promise(r => { t.proc.done = r; });
  const C = {};
  const fail = (t, s) => { out(t, s, 'e'); return 1; };

  /* ---------- Linux ---------- */
  C.pwd = t => out(t, t.cwd);
  C.whoami = t => out(t, 'vmx');
  C.clear = t => { t.el.innerHTML = ''; };
  C.echo = (t, a) => out(t, a.join(' '));
  C.history = t => t.hist.forEach((h, i) => out(t, String(i + 1).padStart(4) + '  ' + h));
  C.cd = (t, a) => {
    if (a.length > 1) return fail(t, 'bash: cd: too many arguments');
    const p = resolve(a[0] || '~', t.cwd), n = get(p);
    if (!n) { fail(t, `bash: cd: ${a[0]}: No such file or directory`); tip(t, 'Use <code>ls</code> to see what is here, or start the path with <code>~/</code>.'); return 1; }
    if (n.t !== 'd') return fail(t, `bash: cd: ${a[0]}: Not a directory`);
    t.cwd = p;
  };
  C.ls = (t, a) => {
    const all = a.some(x => /^-\w*a/.test(x)), args = a.filter(x => !x.startsWith('-'));
    for (const p of args.length ? args : ['.']) {
      const n = get(resolve(p, t.cwd)); if (!n) return fail(t, `ls: cannot access '${p}': No such file or directory`);
      if (n.t === 'f') { out(t, p); continue; }
      const ks = names(n, all); if (ks.length) print(t, ks.map(k => n.c[k].t === 'd' ? `<span class="d">${esc(k)}</span>` : esc(k)).join('  '));
    }
  };
  C.tree = (t, a) => {
    const p = a[0] || '.', n = get(resolve(p, t.cwd)); if (!n || n.t !== 'd') return fail(t, p + ' [error opening dir]');
    const L = [`<span class="d">${esc(p)}</span>`];
    (function walk(d, pre) { const ks = names(d); ks.forEach((k, i) => { const last = i === ks.length - 1, dir = d.c[k].t === 'd'; L.push(pre + (last ? '└── ' : '├── ') + (dir ? `<span class="d">${esc(k)}</span>` : esc(k))); if (dir) walk(d.c[k], pre + (last ? '    ' : '│   ')); }); })(n, '');
    print(t, L.join('\n'));
  };
  C.cat = (t, a) => { if (!a.length) return fail(t, 'cat: which file?'); for (const p of a) { const n = get(resolve(p, t.cwd)); if (!n) return fail(t, `cat: ${p}: No such file or directory`); if (n.t === 'd') return fail(t, `cat: ${p}: Is a directory`); out(t, n.s.replace(/\n$/, '')); } };
  C.mkdir = (t, a) => {
    const deep = a.includes('-p'), args = a.filter(x => !x.startsWith('-')); if (!args.length) return fail(t, 'mkdir: missing operand');
    for (const p of args) { const abs = resolve(p, t.cwd); if (get(abs)) { if (deep && isDir(abs)) continue; return fail(t, `mkdir: cannot create directory '${p}': File exists`); } if (!deep && !isDir(split(abs)[0])) return fail(t, `mkdir: cannot create directory '${p}': No such file or directory`); if (!mkdirp(abs)) return fail(t, `mkdir: cannot create directory '${p}': Not a directory`); }
  };
  C.touch = (t, a) => { for (const p of a) { const abs = resolve(p, t.cwd); if (!get(abs) && !write(abs, '')) return fail(t, `touch: cannot touch '${p}': No such file or directory`); } };
  C.rm = (t, a) => {
    const rec = a.some(x => /^-\w*[rR]/.test(x)), args = a.filter(x => !x.startsWith('-')); if (!args.length) return fail(t, 'rm: missing operand');
    for (const p of args) {
      const abs = resolve(p, t.cwd), n = get(abs); if (!n) return fail(t, `rm: cannot remove '${p}': No such file or directory`);
      if (n.t === 'd' && !rec) return fail(t, `rm: cannot remove '${p}': Is a directory`);
      if ((WS + '/src').startsWith(abs)) return fail(t, '(simulator) this folder is protected');
      const [d, name] = split(abs); delete get(d).c[name];
      if (abs === WS + '/install') for (const k in inst) delete inst[k];
      if (t.cwd === abs || t.cwd.startsWith(abs + '/')) t.cwd = d;
    }
  };
  C.nano = (t, a) => {
    if (!a[0]) return fail(t, '(simulator) give a file name: nano FILE');
    const abs = resolve(a[0], t.cwd); if (isDir(abs)) return fail(t, `(nano) "${a[0]}" is a directory`);
    if (!isDir(split(abs)[0])) { fail(t, `[ Directory '${split(a[0])[0]}' does not exist ]`); if (t.cwd !== WS) tip(t, 'Are you in the right folder? Try <code>cd ~/studica_ws</code> first.'); return 1; }
    openEditor(abs);
  };
  C.source = C['.'] = (t, a) => {
    if (!a[0]) return fail(t, 'bash: source: filename argument required');
    const abs = resolve(a[0], t.cwd);
    if (!isFile(abs)) { fail(t, `bash: ${a[0]}: No such file or directory`); tip(t, isFile(WS + '/install/setup.bash') ? 'Go to the workspace first: <code>cd ~/studica_ws</code>' : 'The <code>install</code> folder appears after <code>colcon build</code>, in <code>~/studica_ws</code>.'); return 1; }
    if (/\/install\/(local_)?setup\.bash$/.test(abs) || abs === HOME + '/.bashrc') t.pkgs = Object.keys(inst);
  };
  C.help = t => out(t, `Commands you can use here:
  cd  ls  pwd  cat  tree  mkdir  touch  rm  nano  clear  history
  ros2 pkg create --build-type ament_python --node-name PROGRAM PACKAGE
  colcon build
  source install/setup.bash
  ros2 run PACKAGE PROGRAM
  ros2 topic list | echo | info | pub
  ros2 node list | info
  ros2 interface show TYPE
Keys: Tab finishes a word, up arrow repeats a command, Ctrl+C stops a program`);

  /* ---------- colcon ---------- */
  C.colcon = async (t, a) => {
    if (a[0] !== 'build') return fail(t, 'usage: colcon build');
    let only = null, sym = false;
    for (let i = 1; i < a.length; i++) {
      if (a[i] === '--symlink-install') sym = true;
      else if (a[i] === '--packages-select') { only = []; while (a[i + 1] && !a[i + 1].startsWith('-')) only.push(a[++i]); }
      else return fail(t, `colcon: error: unrecognized arguments: ${a[i]}`);
    }
    if (t.cwd !== WS) { fail(t, '(simulator) Stopped: this is not the workspace folder.'); tip(t, 'Always build from the workspace: <code>cd ~/studica_ws</code>. On a real robot, building here would make extra <code>build</code> and <code>install</code> folders in the wrong place.'); return 1; }
    const pkgs = [];
    (function find(abs, d) { const n = get(abs); if (!n || n.t !== 'd') return; if (isFile(abs + '/package.xml')) { const nm = (read(abs + '/package.xml').match(/<name>\s*(\w+)\s*<\/name>/) || [])[1]; if (nm) pkgs.push({ name: nm, dir: abs }); return; } if (d < 5) for (const k in n.c) if (!['build', 'install', 'log'].includes(k)) find(abs + '/' + k, d + 1); })(WS, 0);
    for (const o of only || []) if (!pkgs.some(p => p.name === o)) out(t, `WARNING: some selected packages are not in the workspace: ${o}`, 'w');
    const todo = only ? pkgs.filter(p => only.includes(p.name)) : pkgs;
    let halted = false, bad = [], t0 = performance.now(); setProc(t, { name: 'colcon', stop() { halted = true; out(t, '^C', 'm'); endProc(t); } });
    for (const p of todo) {
      out(t, 'Starting >>> ' + p.name);
      const src = read(p.dir + '/setup.py');
      const r = src === null ? { err: `error: ${short(p.dir)}/setup.py does not exist` } : await ros.evalSetup(src, p.dir + '/setup.py');
      if (halted) return 1;
      const exes = {}; let err = r.err, hint = '';
      if (err && src !== null) { const e = explain(err); err = e.text; hint = e.tip || 'Look at that line and the one above it. A comma, quote or bracket is often missing.'; }
      else if (!err) for (const s of r.info.scripts) {
        const m = /^\s*([\w-]+)\s*=\s*([\w.]+):(\w+)\s*$/.exec(s);
        if (!m) { err = `error in setup command: ('EntryPoint must be in the \\'name=module:attrs\\' format', "${s}")`; hint = 'Look at <code>console_scripts</code> in setup.py. Is there a comma at the end of every line except the last?'; break; }
        const file = p.dir + '/' + m[2].replace(/\./g, '/') + '.py';
        exes[m[1]] = { file, module: m[2], func: m[3], snap: read(file), sym };
      }
      if (err) { out(t, `--- stderr: ${p.name}\n${err}\n---`, 'e'); if (hint) tip(t, hint); out(t, `Failed   <<< ${p.name}`, 'e'); bad.push(p.name); continue; }
      inst[p.name] = exes;
      mkdirp(WS + '/build/' + p.name); mkdirp(`${WS}/install/${p.name}/lib/${p.name}`); mkdirp(WS + '/log');
      for (const x in exes) write(`${WS}/install/${p.name}/lib/${p.name}/${x}`, '#!/usr/bin/python3\n');
      write(WS + '/install/setup.bash', '# made by colcon\n'); write(WS + '/install/local_setup.bash', '# made by colcon\n');
      out(t, `Finished <<< ${p.name}`);
      await later(150); if (halted) return 1;
    }
    const good = todo.length - bad.length;
    out(t, `\nSummary: ${good} package${good === 1 ? '' : 's'} finished [${((performance.now() - t0) / 1000).toFixed(1)}s]` + (bad.length ? `\n  ${bad.length} package failed: ${bad.join(' ')}` : ''));
    if (!todo.length) tip(t, 'There is no package here yet. Create one inside <code>~/studica_ws/src</code>.');
    endProc(t); emit({ type: 'build', ok: !bad.length });
    return bad.length;
  };

  /* ---------- ros2 ---------- */
  C.ros2 = (t, a) => {
    const [sub, ...r] = a;
    if (sub === 'pkg') return pkg(t, r); if (sub === 'run') return run(t, r); if (sub === 'topic') return topic(t, r); if (sub === 'node') return node(t, r);
    if (sub === 'interface' && r[0] === 'show') { const d = TYPES[r[1]]; if (!d) return fail(t, `Unknown message type '${r[1] || ''}'. Try geometry_msgs/msg/Twist`); out(t, Object.keys(d).map(k => typeof d[k] === 'object' ? `Vector3 ${k}\n\tfloat64 x\n\tfloat64 y\n\tfloat64 z` : `${{ number: r[1].endsWith('Int32') ? 'int32' : 'float64', string: 'string', boolean: 'bool' }[typeof d[k]]} ${k}`).join('\n')); return; }
    return fail(t, `ros2: '${sub || ''}' is not available here. Try: pkg, run, topic, node`);
  };
  function pkg(t, a) {
    if (a[0] === 'list') return out(t, ['geometry_msgs', 'rclpy', 'std_msgs', ...t.pkgs].sort().join('\n'));
    if (a[0] === 'executables') { const p = inst[a[1]]; if (!p || !t.pkgs.includes(a[1])) return fail(t, `Package '${a[1] || ''}' not found`); return out(t, Object.keys(p).map(x => `${a[1]} ${x}`).join('\n')); }
    if (a[0] !== 'create') return fail(t, 'usage: ros2 pkg create | list | executables');
    let type = 'ament_cmake', name = null, nd = null, deps = [];
    for (let i = 1; i < a.length; i++) {
      if (a[i] === '--build-type') type = a[++i]; else if (a[i] === '--node-name') nd = a[++i];
      else if (a[i] === '--dependencies') while (a[i + 1] && !a[i + 1].startsWith('--')) deps.push(a[++i]);
      else if (a[i] === '--license') i++;
      else if (a[i].startsWith('-')) return fail(t, `ros2: error: unrecognized arguments: ${a[i]}`);
      else if (name) return fail(t, `ros2: error: unrecognized arguments: ${a[i]}`); else name = a[i];
    }
    if (!name) { fail(t, 'ros2 pkg create: error: the following arguments are required: package_name'); if (deps.length) tip(t, 'Put the package name <b>before</b> <code>--dependencies</code>.'); return 1; }
    if (type !== 'ament_python') { fail(t, `(simulator) build type '${type}' makes a C++ package.`); tip(t, 'For Python, add <code>--build-type ament_python</code>.'); return 1; }
    if (!/^[a-z][a-z0-9_]*$/.test(name) || (nd && !/^[a-z_]\w*$/i.test(nd))) return fail(t, `'${name}' is not a valid name: use small letters, numbers and _ only`);
    if (!isDir(WS + '/src') || t.cwd !== WS + '/src') { fail(t, '(simulator) Stopped: this is not the src folder.'); tip(t, 'Packages live in <code>src</code>: <code>cd ~/studica_ws/src</code>, then run this again.'); return 1; }
    const dir = t.cwd + '/' + name; if (get(dir)) return fail(t, `Aborted!\nThe directory already exists: ./${name}`);
    makePackage(dir, name, nd, deps);
    out(t, `going to create a new package\npackage name: ${name}\ndestination directory: ${t.cwd}\nbuild type: ament_python\ncreating folder ./${name}\ncreating ./${name}/package.xml\ncreating ./${name}/setup.py\ncreating ./${name}/${name}/__init__.py` + (nd ? `\ncreating ./${name}/${name}/${nd}.py` : ''));
  }

  function explain(trace) {
    // MicroPython's traceback -> the text Python 3 shows, with the student's line under it
    let tipText = null, last = null; const L = [];
    for (const l of trace.trim().split('\n')) {
      const f = /^\s*File "([^"]+)", line (\d+)(.*)$/.exec(l);
      if (f) { if (f[1] === '<stdin>') continue; last = { path: f[1], line: +f[2] }; const s = (read(f[1]) || '').split('\n')[f[2] - 1]; L.push(`  File "${f[1]}", line ${f[2]}${f[3]}`); if (s && s.trim()) L.push('    ' + s.trim()); }
      else L.push(l);
    }
    let e = L.pop() || '';
    if (/^(Syntax|Indentation)Error/.test(e) && L[0] && L[0].startsWith('Traceback')) L.shift();
    e = e.replace(/name '(.+)' isn't defined/, "name '$1' is not defined").replace(/can't import name (\w+)/, "cannot import name '$1'").replace(/no module named/, 'No module named').replace(/^(ImportError: No module)/, 'ModuleNotFoundError: No module').replace(/^KeyError: (\w+)$/, "KeyError: '$1'").replace(/unsupported types for (\w+):/, 'unsupported operand types ($1):');
    L.push(e); let m;
    if (/name '____'/.test(e)) tipText = 'There is still a blank to fill in: look for <code>____</code>.';
    else if ((m = /name '(\w+)' is not defined/.exec(e))) tipText = `Python does not know <code>${esc(m[1])}</code>. Check the spelling and capital letters, and check that it is imported at the top.`;
    else if (/must be of type 'float'/.test(e)) tipText = 'This number needs a decimal point. Write <code>1.0</code>, not <code>1</code>.';
    else if (/_default_callback_group/.test(e)) tipText = "<code>super().__init__('name')</code> is missing. It must come first in <code>__init__</code>.";
    else if (/^IndentationError/.test(e)) tipText = 'Check the spaces at the start of that line. It must line up with the lines around it.';
    else if (/^SyntaxError/.test(e)) tipText = 'Look at that line and the one above it. A colon, bracket or quote is often missing.';
    else if (/cannot import name|No module named/.test(e)) tipText = 'Check the spelling and capital letters in the <code>import</code> line.';
    else if ((m = /object has no attribute '(\w+)'/.exec(e))) tipText = `Check the spelling of <code>${esc(m[1])}</code>.`;
    if (last && isFile(last.path)) tipText = (tipText ? tipText + ' ' : '') + `<button class="lk" data-open="${esc(last.path)}" data-line="${last.line}">Open line ${last.line}</button>`;
    return { text: L.join('\n'), tip: tipText };
  }

  async function run(t, a) {
    const [p, x, ...rest] = a; if (!p || !x) return fail(t, 'usage: ros2 run PACKAGE PROGRAM');
    if (rest.length) return fail(t, `(simulator) extra words are not supported: ${rest.join(' ')}`);
    if (!t.pkgs.includes(p) || !inst[p]) { fail(t, `Package '${p}' not found`); tip(t, inst[p] ? 'It is built, but this terminal does not know yet: <code>source install/setup.bash</code>' : Object.keys(inst).length ? 'Check the spelling of the package name.' : 'Build it first: <code>colcon build</code>'); return 1; }
    const e = Object.prototype.hasOwnProperty.call(inst[p], x) ? inst[p][x] : null;
    if (!e) { fail(t, 'No executable found'); const l = Object.keys(inst[p]); tip(t, `This package has: ${l.map(n => `<code>${esc(n)}</code>`).join(' ') || 'no programs'}. A new program needs a line in <code>setup.py</code> and another <code>colcon build</code>.`); return 1; }
    const now = read(e.file), src = e.sym ? now : e.snap;
    if (src === null) { fail(t, `ModuleNotFoundError: No module named '${e.module}'`); tip(t, `<code>setup.py</code> points to <code>${esc(short(e.file))}</code>, but ${now === null ? 'that file does not exist' : 'you had not saved it before you built. Run <code>colcon build</code> again'}.`); return 1; }
    if (!e.sym && now !== e.snap) tip(t, 'You changed this file after the last build, so this runs the <b>old</b> version. Press Ctrl+C, then <code>colcon build</code>.');
    let off = null, warned = false;
    const nd = ros.start({ exe: x, src, path: e.file, module: e.module, func: e.func }, {
      print: s => out(t, s),
      log: o => out(t, `[${o.level}] [${(1700000000 + ros.world.t).toFixed(2)}] [${o.name}]: ${o.text}`, o.level === 'INFO' ? '' : o.level === 'WARN' ? 'w' : 'e'),
      exit: (err, why) => {
        if (off) off();
        if (err) { const ex = explain(err); out(t, ex.text, 'e'); out(t, '[ros2run]: Process exited with failure 1', 'e'); if (ex.tip) tip(t, ex.tip); }
        if (why === 'stuck') { out(t, '(simulator) Your program was stuck, so it was stopped.', 'e'); tip(t, 'It has a loop that never ends. A node must return to <code>rclpy.spin()</code>. To repeat something, use <code>self.create_timer()</code>.'); }
        if (why === 'load') out(t, 'Could not load the Python engine. Check your internet connection and reload the page.', 'e');
        endProc(t); emit({ type: 'exit', name: x, err: err || (why && why !== 'int') });
      },
    });
    const start = ros.world.t;
    off = ros.listen({ tick: now => {
      if (warned || !nd.ready || now - start < 1.2) return; warned = true;
      const others = ros.all().filter(o => o !== nd), T = ros.topics().map(q => q[0]).filter(q => !/rosout|parameter/.test(q));
      for (const [tp, ty] of nd.subs) { const s = others.flatMap(o => o.pubs).filter(q => q[0] === tp); if (!s.length) tip(t, `Nothing is sending on <code>${esc(tp)}</code> yet.` + (tp === '/goal' ? '' : ` Topics here: ${T.filter(q => q !== tp).map(q => `<code>${esc(q)}</code>`).join(' ')}`)); else if (!s.some(q => q[1] === ty)) tip(t, `<code>${esc(tp)}</code> carries <code>${esc(s[0][1])}</code>, but your node expects <code>${esc(ty)}</code>. The types must match.`); }
      for (const [tp, ty] of nd.pubs) { const s = others.flatMap(o => o.subs).filter(q => q[0] === tp); if (!s.length) tip(t, `Nothing is listening on <code>${esc(tp)}</code> yet.` + (tp === '/goal' ? ' Run <code>go_to_goal</code> in another terminal.' : ' Check the spelling. The robot listens on <code>/cmd_vel</code>.')); else if (!s.some(q => q[1] === ty)) tip(t, `<code>${esc(tp)}</code> needs <code>${esc(s[0][1])}</code>, but your node sends <code>${esc(ty)}</code>.`); }
      if (nd.pubs.some(q => q[0] === '/cmd_vel') && others.some(o => o.pubs.some(q => q[0] === '/cmd_vel'))) tip(t, '<b>Two programs are steering the robot at once.</b> Stop one of them with Ctrl+C.');
    } });
    setProc(t, { name: x, stop() { out(t, '^C', 'm'); nd.stop(); } });
    if (nd.dead) return endProc(t);
    await waitProc(t);
  }
  function node(t, a) {
    if (a[0] === 'list') { const seen = {}; for (const n of ros.all()) { out(t, '/' + n.name); if (seen[n.name]) out(t, 'WARNING: two nodes share this name', 'w'); seen[n.name] = 1; } return; }
    if (a[0] === 'info') { const n = ros.all().find(o => '/' + o.name === resolve(a[1] || '', '')); if (!n) return fail(t, `Unable to find node '${a[1] || ''}'`); const L = l => l.map(q => `    ${q[0]}: ${q[1]}`).join('\n'); return out(t, `/${n.name}\n  Subscribers:\n${L(n.subs)}\n  Publishers:\n${L(n.pubs)}`); }
    return fail(t, 'usage: ros2 node list | info NODE');
  }
  async function topic(t, a) {
    const [sub, ...r] = a, find = n => ros.topics().find(q => q[0] === n);
    if (sub === 'list') return out(t, ros.topics().map(q => q[0]).join('\n'));
    if (sub === 'info') { const q = find(r[0]); if (!q) return fail(t, `Unknown topic '${r[0] || ''}'`); const c = k => ros.all().filter(n => n[k].some(z => z[0] === q[0])).length; return out(t, `Type: ${q[1]}\nPublisher count: ${c('pubs')}\nSubscription count: ${c('subs')}`); }
    if (sub === 'echo') {
      const name = r.find(x => !x.startsWith('-')), once = r.includes('--once'), q = find(name);
      if (!name) return fail(t, 'usage: ros2 topic echo TOPIC');
      if (!q) { fail(t, `WARNING: topic [${name}] does not appear to be published yet\nCould not determine the type for the passed topic`); tip(t, 'See the topic names with <code>ros2 topic list</code>. They start with <code>/</code>.'); return 1; }
      let last = -9; const off = ros.listen({ msg: m => {
        if (m.topic !== name || ros.world.t - last < 0.5) return; last = ros.world.t;      // twice a second is enough to read
        out(t, yaml(m.data) + '\n---'); emit({ type: 'echo', topic: name }); if (once) t.proc.stop(true);
      } });
      setProc(t, { name: 'echo', stop(quiet) { off(); if (quiet !== true) out(t, '^C', 'm'); endProc(t); } });
      return waitProc(t);
    }
    if (sub === 'pub') {
      let once = false, rate = 1; const pos = [];
      for (let i = 0; i < r.length; i++) { if (r[i] === '--once' || r[i] === '-1') once = true; else if (r[i] === '-r' || r[i] === '--rate') rate = Math.max(0.1, Math.min(20, +r[++i] || 1)); else pos.push(r[i]); }
      const [name, type, body, ...extra] = pos;
      if (!name || !type) return fail(t, 'usage: ros2 topic pub --once TOPIC TYPE "{x: 1.0}"');
      if (!name.startsWith('/')) { fail(t, `(simulator) topic names start with /`); tip(t, `Did you mean <code>/${esc(name)}</code>?`); return 1; }
      if (!TYPES[type]) { fail(t, `The passed message type is invalid: ${type}`); tip(t, 'For a goal, use <code>geometry_msgs/msg/Point</code>.'); return 1; }
      if (extra.length) { fail(t, `ros2: error: unrecognized arguments: ${extra.join(' ')}`); tip(t, 'Put <b>"quotes"</b> around the whole message: <code>"{x: 3.65, y: 0.35}"</code>'); return 1; }
      const q = find(name); if (q && q[1] !== type) { fail(t, `Topic ${name} uses ${q[1]}, not ${type}`); return 1; }
      let data; try { data = fill(TYPES[type], body ? parseFlow(body) : {}); } catch (e) { fail(t, `Could not read the message: ${typeof e === 'string' ? e : 'check the brackets'}`); return 1; }
      let n = 0, next = 0; const send = () => { ros.publish(name, type, data); out(t, `publishing #${++n}: ${pyRepr(type, data)}`); };
      const heard = ros.all().some(o => o.subs.some(s => s[0] === name));
      if (once) { out(t, 'publisher: beginning loop'); send(); if (!heard) tip(t, `Nobody is listening on <code>${esc(name)}</code>. Is your program running in the other terminal?`); return; }
      out(t, 'publisher: beginning loop');
      const off = ros.listen({ pub: [name, type], tick: now => { if (now >= next) { next = now + 1 / rate; send(); } } });
      setProc(t, { name: 'pub', stop() { off(); out(t, '^C', 'm'); endProc(t); } });
      return waitProc(t);
    }
    return fail(t, 'usage: ros2 topic list | echo | info | pub');
  }

  /* ---------- typing help ---------- */
  function complete(t, line) {
    const parts = line.split(' '), last = parts.pop(), b = parts.filter(Boolean), T = () => ros.topics().map(q => q[0]);
    let opts = null, pre = '', frag = last;
    if (!b.length) opts = Object.keys(C).filter(c => c.length > 1);
    else if (b[0] === 'ros2') {
      const k = b.slice(1).join(' ');
      if (!k) opts = ['run', 'topic', 'node', 'pkg', 'interface'];
      else if (k === 'topic') opts = ['list', 'echo', 'pub', 'info']; else if (k === 'node') opts = ['list', 'info']; else if (k === 'pkg') opts = ['create', 'list', 'executables'];
      else if (k === 'run') opts = t.pkgs; else if (b[1] === 'run' && b.length === 3) opts = Object.keys(inst[b[2]] || {});
      else if (b[1] === 'topic') opts = last.startsWith('/') || b[2] !== 'pub' ? T() : [...Object.keys(TYPES), '--once']; else if (b[1] === 'pkg') opts = ['--build-type', '--node-name', '--dependencies', 'ament_python'];
      else if (b[1] === 'interface') opts = b.length === 2 ? ['show'] : Object.keys(TYPES); else opts = [];
    } else if (b[0] === 'colcon') opts = b.length === 1 ? ['build'] : ['--packages-select', '--symlink-install', ...Object.keys(inst)];
    if (!opts) { const s = last.lastIndexOf('/'); pre = last.slice(0, s + 1); frag = last.slice(s + 1); const n = get(resolve(pre || '.', t.cwd)); if (!n || n.t !== 'd') return line; opts = names(n, frag.startsWith('.')).map(k => k + (n.c[k].t === 'd' ? '/' : '')); }
    const hit = opts.filter(o => o.startsWith(frag)); if (!hit.length) return line;
    let c = hit[0]; for (const h of hit) while (!h.startsWith(c)) c = c.slice(0, -1);
    if (hit.length > 1 && c === frag) { out(t, hit.join('  '), 'm'); return line; }
    return [...parts, pre + c + (hit.length === 1 && !c.endsWith('/') ? ' ' : '')].join(' ');
  }
  const prompt = t => `<span class="pr">vmx@vmx</span>:<span class="pth">${esc(short(t.cwd))}</span>$ `;
  async function exec(t, line) {
    if (t.proc || t.busy) return;
    print(t, prompt(t) + esc(line));
    if (!line.trim()) return;
    if (t.hist[t.hist.length - 1] !== line) t.hist.push(line); t.hi = t.hist.length;
    t.busy = true;
    try {
      for (const part of splitAnd(line)) {
        const toks = tokenize(part.replace(/\$HOME/g, HOME));
        if (!toks) { out(t, 'bash: a closing quote is missing', 'e'); break; }
        const [cmd, ...args] = toks; if (!cmd) continue;
        if (args.some(x => x === '|' || x === '>' || x === '&')) { out(t, '(simulator) | > and & are not supported here', 'e'); break; }
        if (!Object.prototype.hasOwnProperty.call(C, cmd)) { out(t, `${cmd}: command not found`, 'e'); tip(t, C[cmd.toLowerCase()] ? `Linux cares about capital letters: use <code>${esc(cmd.toLowerCase())}</code>.` : 'Check the spelling, or type <code>help</code>.'); break; }
        let code;
        try { code = await C[cmd](t, args); }
        catch (e) { console.error(e); out(t, '(simulator) Sorry, that command went wrong here. You can keep typing.', 'e'); if (t.proc) endProc(t); code = 1; }
        emit({ type: 'cmd', line: part.trim().replace(/\s+/g, ' '), code: code || 0 });
        if (code) break;
      }
    } finally { t.busy = false; onProc(t); }   // whatever goes wrong, the terminal stays usable
  }
  return { exec, complete, prompt, tip };
}
