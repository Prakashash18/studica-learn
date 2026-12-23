import { WS, PKG, disk, fresh, read, write, short, isFile, isDir } from './files.js';
import { createWorld, createMap, snapPoint, MAPS } from './world.js';
import { createRos } from './ros.js';
import { createShell, esc } from './shell.js';
import { LESSONS, CODE, starter, finished, file, blanks, prepare } from './lessons.js';

const $ = id => document.getElementById(id), KEY = 'route_sim_v2';
let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* private mode */ }
if (!saved || !saved.root) saved = { root: fresh(), inst: {}, li: 0, si: 0, done: [] };
disk.root = saved.root;
const inst = saved.inst; let { li, si } = saved; const done = new Set(saved.done);
li = Math.min(li, LESSONS.length - 1);
const store = () => { try { localStorage.setItem(KEY, JSON.stringify({ root: disk.root, inst, li, si, done: [...done] })); } catch (e) { /* full or private */ } };

/* ---------- robot and map ---------- */
const world = createWorld(), map = createMap($('map'), world, showPoint);
let view3 = null, view = 'map';
function showPoint(p) { $('pt').textContent = p ? `x ${p.x.toFixed(2)}  y ${p.y.toFixed(2)}` : ''; map.setTap(p); if (view3) view3.setTap(p); }
function setView(v) {
  view = view3 ? v : 'map'; $('v3').hidden = view === 'map'; $('map').hidden = view !== 'map';
  document.querySelectorAll('[data-v]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.v === view); b.hidden = !view3; });
  if (view3) view3.setMode(view); map.fit();
}
document.querySelector('.vw').onclick = e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); };
import('./court3d.js').then(m => { view3 = m.createCourt3d($('v3'), world, p => showPoint(p && snapPoint(p.x, p.y))); setView('3d'); })
  .catch(e => { console.warn('3D view is not available, using the map.', e); setView('map'); });
let frames = 0, wasCrashed = false;
const ros = createRos(world, { change: showNodes, frame });
function frame() {
  map.draw();
  if (frames++ % 5) return;
  $('pose').textContent = `x ${world.x.toFixed(2)}  y ${world.y.toFixed(2)}  theta ${world.th.toFixed(2)}`;
  if (world.crashed && !wasCrashed) shell.tip(tab(), '<b>Crash!</b> The robot hit something. Stop your program, then press <b>Robot to start</b>.');
  wasCrashed = world.crashed;
  $('state').textContent = world.crashed ? 'Crashed' : world.still ? 'Stopped' : 'Moving'; $('state').className = world.crashed ? 'crash' : '';
  event({ type: 'tick' });
}
const COL = { '/cmd_vel': '#ffb547', '/pose': '#3ddc97', '/goal': '#ffe066' };
const chips = l => [...new Set(l.map(q => q[0]))].map(t => `<span class="tp" style="--c:${COL[t] || '#cfe3f3'}">${esc(t)}</span>`).join('') || '–';
function showNodes() { $('nodes').innerHTML = ros.all().map(n => `<tr><td>${esc(n.name)}</td><td>${chips(n.pubs)}</td><td>${chips(n.subs)}</td></tr>`).join(''); }
$('home').onclick = () => { world.reset(); map.draw(); };
$('fast').onclick = () => { ros.speed = ros.speed === 1 ? 3 : 1; $('fast').textContent = 'Speed ×' + ros.speed; $('fast').setAttribute('aria-pressed', ros.speed > 1); };
function setRoom(id) { world.setMap(id); showPoint(null); if (view3) view3.rebuild(); map.draw(); $('room').textContent = MAPS[id].name; $('room').setAttribute('aria-label', 'Change court. Now: ' + MAPS[id].name); }
$('room').onclick = () => setRoom(world.mapId === 'practice' ? 'hospital' : 'practice');

/* ---------- terminals ---------- */
const tabs = []; let on = 0; const tab = () => tabs[on];
function print(t, html) { const d = document.createElement('div'); d.innerHTML = html; t.el.append(d); while (t.el.childNodes.length > 400) t.el.firstChild.remove(); t.el.scrollTop = t.el.scrollHeight; }
const shell = createShell({ ros, inst, print, emit: event, openEditor, onProc: () => { showTabs(); if (tab() && !tab().proc && !tab().busy && matchMedia('(pointer:fine)').matches && !path) $('inp').focus({ preventScroll: true }); store(); } });
function newTab() {
  const t = { cwd: tabs.length ? WS : '/home/vmx', pkgs: isFile(WS + '/install/setup.bash') ? Object.keys(inst) : [], hist: [], hi: 0, proc: null, el: document.createElement('div') };
  t.el.className = 'out'; $('tw').append(t.el); tabs.push(t); on = tabs.length - 1; showTabs();
  print(t, `<span class="m">Terminal ${tabs.length} is ready.${tabs.length === 1 ? ' Type help to see the commands.' : ''}</span>`); return t;
}
function showTabs() {
  $('tabs').innerHTML = tabs.map((t, i) => `<button role="tab" aria-selected="${i === on}" class="${i === on ? 'on' : ''} ${t.proc ? 'busy' : ''}" data-i="${i}">Terminal ${i + 1}</button>`).join('') + (tabs.length < 4 ? '<button data-i="+" aria-label="Open another terminal">+</button>' : '');
  tabs.forEach((t, i) => { t.el.style.display = i === on ? '' : 'none'; }); const p = tab() && tab().proc;
  $('inp').disabled = !!p; $('inp').placeholder = p ? 'Running. Press Ctrl+C to stop.' : 'Type a command'; $('cc').classList.toggle('hot', !!p);
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.i === '+') newTab(); else { on = +b.dataset.i; showTabs(); tab().el.scrollTop = 1e9; } if (!$('inp').disabled) $('inp').focus({ preventScroll: true }); };
$('form').onsubmit = e => { e.preventDefault(); const v = $('inp').value; if (tab().proc || tab().busy) return; $('inp').value = ''; shell.exec(tab(), v); };
const ctrlC = () => { const t = tab(); if (t.proc) t.proc.stop(); else { print(t, shell.prompt(t) + esc($('inp').value) + '^C'); $('inp').value = ''; } };
const hist = d => { const t = tab(); t.hi = Math.max(0, Math.min(t.hist.length, t.hi + d)); $('inp').value = t.hist[t.hi] || ''; };
const complete = () => { $('inp').value = shell.complete(tab(), $('inp').value); $('inp').focus(); };
$('cc').onclick = ctrlC; $('up').onclick = () => { if (!tab().proc) { hist(-1); $('inp').focus(); } }; $('tab').onclick = () => { if (!tab().proc) complete(); };
$('inp').onkeydown = e => { if (e.key === 'ArrowUp') { e.preventDefault(); hist(-1); } else if (e.key === 'ArrowDown') { e.preventDefault(); hist(1); } else if (e.key === 'Tab' && !e.shiftKey && $('inp').value) { e.preventDefault(); complete(); } };
document.addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 'c' && !path && !String(getSelection())) { const i = $('inp'); if (document.activeElement === i && i.selectionStart !== i.selectionEnd) return; e.preventDefault(); ctrlC(); } });
$('tw').onclick = e => { const b = e.target.closest('[data-open]'); if (b) return openEditor(b.dataset.open, +b.dataset.line); if (!String(getSelection()) && !$('inp').disabled) $('inp').focus({ preventScroll: true }); };

/* ---------- editor ---------- */
let path = null, orig = '', mark = 0, armed = false; const ta = $('ta');
const lessonName = p => Object.keys(CODE).find(n => file(n) === p);
function paint() {
  const s = ta.value, n = s.split('\n').length;
  $('hl').innerHTML = esc(s).replace(/(#.*$)|(f?&quot;.*?&quot;|f?'[^'\n]*')|(____)|\b(import|from|class|def|if|elif|else|return|for|while|in|is|not|and|or|pass|try|except|finally|None|True|False)\b/gm, (m, c, q, b, k) => `<span class="${c ? 'c' : q ? 's' : b ? 'b' : 'k'}">${m}</span>`) + '\n';
  $('gut').innerHTML = Array.from({ length: n }, (_, i) => i + 1 === mark ? `<span class="err">${i + 1}</span>` : i + 1).join('\n');
  const b = blanks(s); if (!armed) $('em').textContent = b ? `${b} blank${b > 1 ? 's' : ''} to fill: ____` : mark ? `The error was on line ${mark}.` : '';
}
function openEditor(p, line = 0) {
  path = p; orig = read(p) || ''; ta.value = orig; mark = line; armed = false; $('ex').textContent = 'Close';
  $('en').textContent = short(p) + (isFile(p) ? '' : ' (new file)'); $('work').classList.add('editing');
  const n = lessonName(p); $('ins').hidden = !n || (orig.includes('rclpy')); paint();
  if (!orig && n) $('em').textContent = 'This file is empty. Tap "Insert starter code" to begin.';
  ta.focus({ preventScroll: true }); $('code').scrollTop = Math.max(0, (line - 6) * 21); $('code').scrollLeft = 0;
  if (line) { const at = orig.split('\n').slice(0, line).join('\n').length; ta.setSelectionRange(at, at); }
}
function closeEditor() { path = null; $('work').classList.remove('editing'); showTabs(); if (matchMedia('(pointer:fine)').matches && !$('inp').disabled) $('inp').focus({ preventScroll: true }); }
function saveFile() {
  const p = path, changed = ta.value !== orig; if (!write(p, ta.value)) { $('em').textContent = 'Could not save here.'; return; }
  print(tab(), `<span class="m">Saved ${esc(short(p))}</span>`); closeEditor(); store();
  const s = step(), ev = { type: 'save', path: p, changed }, why = s && s.why && s.why(ev);
  if (why) shell.tip(tab(), esc(why)); event(ev);
}
ta.oninput = () => { armed = false; $('ex').textContent = 'Close'; mark = 0; paint(); };
ta.onkeydown = e => {
  if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); paint(); }
  else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const l = ta.value.slice(0, ta.selectionStart).split('\n').pop(); ta.setRangeText('\n' + l.match(/^ */)[0] + (/:\s*(#.*)?$/.test(l) ? '    ' : ''), ta.selectionStart, ta.selectionEnd, 'end'); paint(); }
  else if ((e.ctrlKey || e.metaKey) && 'so'.includes(e.key.toLowerCase())) { e.preventDefault(); saveFile(); }
  else if (e.key === 'Escape') ta.blur();
};
$('sv').onclick = saveFile;
$('ex').onclick = () => { if (ta.value !== orig && !armed) { armed = true; $('ex').textContent = 'Close without saving'; $('em').textContent = 'You have changes that are not saved.'; return; } closeEditor(); };
$('ins').onclick = () => { ta.value = starter(lessonName(path)); $('ins').hidden = true; mark = 0; paint(); ta.focus({ preventScroll: true }); const i = ta.value.indexOf('____'); if (i >= 0) { ta.setSelectionRange(i, i + 4); $('code').scrollTop = Math.max(0, (ta.value.slice(0, i).split('\n').length - 6) * 21); } };

/* ---------- lessons ---------- */
const step = () => LESSONS[li].steps[si];
const S = {
  world, get tab() { return tab(); }, running: n => ros.nodes.some(x => x.exe === n && x.ready),
  built: n => !!(inst.route_nav && inst.route_nav[n]),
  upToDate: n => { const e = inst.route_nav && inst.route_nav[n]; return !!e && isFile(e.file) && (e.sym || e.snap === read(e.file)); },
  visited: (...want) => { let i = 0; for (const v of world.visits) if (v === want[i]) i++; return i === want.length; },
};
function event(ev) {
  const s = step(); if (!s || !tab() || !s.ok(ev, S)) return;
  si++; const L = LESSONS[li]; $('lesson').classList.remove('flash'); void $('lesson').offsetWidth; $('lesson').classList.add('flash');
  if (si >= L.steps.length) { done.add(li); print(tab(), `<span class="ok">Lesson ${li + 1} complete: ${L.name}</span>`); }
  showLesson(); enter();
}
function enter() { store(); const s = step(); if (!s) return; if (s.reset) { world.reset(); wasCrashed = false; } event({ type: 'enter' }); }
function showLesson() {
  const L = LESSONS[li], s = step();
  $('less').innerHTML = LESSONS.map((l, i) => `<button data-l="${i}" class="${done.has(i) ? 'ok' : ''} ${i === li ? 'now' : ''}" title="${l.name}" aria-label="Lesson ${i + 1}: ${l.name}${done.has(i) ? ', done' : ''}" ${i === li ? 'aria-current="step"' : ''}>${i + 1}</button>`).join('');
  $('lt').textContent = `${li + 1}. ${L.name}`; $('ls').textContent = s ? `Step ${si + 1} of ${L.steps.length}` : 'Done'; $('help').innerHTML = '';
  $('hint').hidden = !s; $('show').hidden = !s || !s.cmd; $('next').hidden = !!s || li === LESSONS.length - 1;
  $('txt').innerHTML = s ? s.txt : li < LESSONS.length - 1 ? 'Well done! That lesson is finished.' : '<b>You did it.</b> You made a package with two nodes that drive a robot along your own route. Try a new route, or switch the court and see if it still works.';
}
function openLesson(i) {
  if (path) closeEditor();
  for (const t of tabs) if (t.proc) t.proc.stop();
  li = i; si = 0; const r = prepare(i, inst); setRoom(LESSONS[i].map); showLesson();
  if (r.made || r.stale.length) print(tab(), '<span class="m">The files from the earlier lessons were added for you.</span>');
  // give the earlier programs a build, as if the student had done it
  if (r.made || r.stale.length) rebuild().then(enter); else enter();
}
async function rebuild() {
  const { names } = await import('./lessons.js').then(m => m.entries(read(PKG + '/setup.py')));
  const { mkdirp } = await import('./files.js'); mkdirp(WS + '/install');
  write(WS + '/install/setup.bash', '# made by colcon\n'); inst.route_nav = inst.route_nav || {};
  for (const n of names || []) inst.route_nav[n] = { file: file(n), module: 'route_nav.' + n, func: 'main', snap: read(file(n)), sym: false };
  for (const t of tabs) { t.pkgs = Object.keys(inst); if (!isDir(t.cwd) || t.cwd === '/home/vmx') t.cwd = WS; }
}
$('less').onclick = e => { const b = e.target.closest('button'); if (b) openLesson(+b.dataset.l); };
$('next').onclick = () => openLesson(li + 1);
$('hint').onclick = () => { $('help').innerHTML = step().hint; };
$('show').onclick = () => {
  const s = step(), isCode = s.edit && s.edit.endsWith('.py') && !s.edit.endsWith('setup.py');
  $('help').innerHTML = `<pre>${esc(s.cmd)}</pre><div class="row"><button class="btn" id="put">Put it in the terminal</button>${isCode ? '<button class="btn" id="fillin">Fill in the code for me</button>' : ''}</div>`;
  $('put').onclick = () => { if (path) return void ($('em').textContent = 'The file is already open here.'); if (tab().proc) return shell.tip(tab(), 'This terminal is busy. Use another one, or press Ctrl+C.'); $('inp').value = s.cmd; $('inp').focus(); };
  if (isCode) $('fillin').onclick = () => { const n = lessonName(s.edit); if (!isDir(s.edit.slice(0, s.edit.lastIndexOf('/')))) return; if (path !== s.edit) openEditor(s.edit); ta.value = s.answer ? s.answer() : finished(n); $('ins').hidden = true; mark = 0; paint(); $('em').textContent = 'Read it through, then save.'; };
};
let wipeArmed = false; $('wipe').onclick = () => { if (!wipeArmed) { wipeArmed = true; $('wipe').textContent = 'Tap again to delete everything'; return; } try { localStorage.removeItem(KEY); } catch (e) { /* nothing saved */ } location.reload(); };

newTab(); if (li > 0 || si > 2) tab().cwd = WS;
setRoom(LESSONS[li].map); showNodes(); showLesson(); enter();
