// The pretend ROS network: topics, running nodes (one worker each) and the simulation clock.
export const TYPES = {
  'geometry_msgs/msg/Vector3': { x: 0, y: 0, z: 0 },
  'geometry_msgs/msg/Point': { x: 0, y: 0, z: 0 },
  'geometry_msgs/msg/Pose2D': { x: 0, y: 0, theta: 0 },
  'geometry_msgs/msg/Twist': { linear: { x: 0, y: 0, z: 0 }, angular: { x: 0, y: 0, z: 0 } },
  'std_msgs/msg/String': { data: '' }, 'std_msgs/msg/Bool': { data: false },
  'std_msgs/msg/Int32': { data: 0 }, 'std_msgs/msg/Float64': { data: 0 },
};
const POSE = 'geometry_msgs/msg/Pose2D', TWIST = 'geometry_msgs/msg/Twist', STEP = 0.05;
const later = ms => new Promise(r => setTimeout(r, ms));

export function createRos(world, hooks) {
  const nodes = [], robot = { name: 'robot', pubs: [['/pose', POSE]], subs: [['/cmd_vel', TWIST]] };
  let queue = [], listeners = new Set(), speed = 1, seq = 0;

  const ros = {
    nodes, world,
    set speed(v) { speed = v; }, get speed() { return speed; },
    all() { return [robot, ...nodes.filter(n => n.name)]; },
    topics() {
      const m = new Map([['/parameter_events', 'rcl_interfaces/msg/ParameterEvent'], ['/rosout', 'rcl_interfaces/msg/Log']]);
      for (const n of ros.all()) for (const [t, ty] of [...n.pubs, ...n.subs]) if (!m.has(t)) m.set(t, ty);
      for (const l of listeners) if (l.pub && !m.has(l.pub[0])) m.set(l.pub[0], l.pub[1]);
      return [...m].sort((a, b) => a[0].localeCompare(b[0]));
    },
    publish(topic, type, data) { queue.push({ topic, type, data }); },
    /** l.msg(m) for every message, l.tick(t) for every step */
    listen(l) { listeners.add(l); return () => listeners.delete(l); },
    evalSetup(src, path) {
      return new Promise(res => {
        const w = new Worker(new URL('./node-worker.js', import.meta.url), { type: 'module' });
        const done = r => { clearTimeout(tm); w.terminate(); res(r); };
        const tm = setTimeout(() => done({ err: 'setup.py took too long to run' }), 20000);
        w.onmessage = e => { if (e.data.type === 'setup') done(e.data); };
        w.onerror = () => done({ err: 'Could not load the Python engine. Check your internet connection and reload the page.' });
        w.postMessage({ type: 'setup', src, path });
      });
    },
    /** Start a program. on: {print, log, exit(err, reason)} */
    start(spec, on) {
      const n = { id: ++seq, exe: spec.exe, name: null, pubs: [], subs: [], ready: false, dead: false, at: world.t };
      n.w = new Worker(new URL('./node-worker.js', import.meta.url), { type: 'module' });
      let wait = null, tm = null;
      const finish = (err, reason) => {
        if (n.dead) return; n.dead = true; clearTimeout(tm); n.w.terminate();
        const i = nodes.indexOf(n); if (i >= 0) nodes.splice(i, 1);
        if (wait) { wait(); wait = null; }
        on.exit(err, reason); hooks.change();
      };
      const guard = (ms, reason) => { clearTimeout(tm); tm = setTimeout(() => finish('', reason), ms); };
      const take = m => {
        for (const o of m.out) {
          if (o.k === 'pub') { if (n.ready || n.name) ros.publish(o.topic, o.type, o.data); }
          else if (o.k === 'adv') n.pubs.push([o.topic, o.type]);
          else if (o.k === 'sub') n.subs.push([o.topic, o.type]);
          else if (o.k === 'node') n.name = o.name;
          else if (o.k === 'log') on.log(o);
          else on.print(o.text);
        }
        if (m.exited) finish(m.exited.err);
      };
      n.w.onmessage = ({ data: m }) => {
        if (n.dead) return; clearTimeout(tm);
        if (m.type === 'loaded') { guard(4000, 'stuck'); return n.w.postMessage({ type: 'go', t: world.t }); }
        take(m);
        if (m.type === 'started' && !n.dead) { n.ready = true; hooks.change(); }
        if (m.type === 'stepped' && wait) { const f = wait; wait = null; f(); }
      };
      n.w.onerror = () => finish('', 'load');
      guard(30000, 'load');
      n.send = msg => new Promise(res => { if (n.dead) return res(); wait = res; guard(4000, 'stuck'); n.w.postMessage(msg); });
      n.stop = () => { n.asked = true; if (!n.ready) finish('', 'int'); };
      n.kill = () => finish('', 'int');
      n.w.postMessage({ type: 'start', ...spec });
      nodes.push(n);
      return n;
    },
  };

  // One step at a time: move the robot, hand out messages, wait for every node to finish.
  async function step() {
    world.step(STEP);
    ros.publish('/pose', POSE, world.pose());
    const batch = queue; queue = [];
    for (const m of batch) {
      if (m.topic === '/cmd_vel' && m.type === TWIST) world.command(m.data);
      if (m.topic === '/goal' && m.type.endsWith('/Point')) world.goal = m.data;
      for (const l of listeners) l.msg && l.msg(m);
    }
    await Promise.all(nodes.filter(n => n.ready).map(n => n.asked ? n.send({ type: 'interrupt' }).then(() => { if (!n.dead) { n.asked = false; } })
      : n.send({ type: 'step', t: world.t, inbox: batch.filter(m => n.subs.some(s => s[0] === m.topic)) })));
    for (const l of listeners) l.tick && l.tick(world.t);
  }
  (async function loop() {
    let due = performance.now();
    for (;;) {
      await step(); hooks.frame();
      due += STEP * 1000 / speed; const now = performance.now();
      if (due < now - 200) due = now;
      await later(Math.max(0, due - now));
    }
  })();
  return ros;
}
