// The court, the robot and the floor plan. Metres and radians, x to the right, y up.
// Sizes follow the hospital court in Studica's WorldSkills Asia 2022 test project: a 4 m x 2 m court
// (4038 x 2038 mm outside), 19 mm panels, 400 mm walls, 600 mm wide spaces, a 650 mm cleaning pad,
// a 650 mm dispensary shelf and 19 mm black tape. Where each room goes is our own, simpler, layout.
export const ROOM = { w: 4, h: 2, wall: 0.019, tall: 0.4 };
export const R = 0.16;                       // robot radius
export const START = { x: 0.35, y: 0.35, th: 0 };
const MAX_V = 0.6, MAX_W = 2.0, TIMEOUT = 0.5;

const C1 = 0.667, C2 = 1.333, C3 = 2, C4 = 2.667, C5 = 3.333, LOW = 0.667, HIGH = 1.333;
// walls: [x1, y1, x2, y2]   things: [kind, x, y, width, depth] from the lower left corner
// stations: [name, x, y]   tape: lines on the floor, the robot can drive over them
export const MAPS = {
  practice: {
    name: 'Practice court',
    walls: [[C1, 1, C5, 1], [C1, 0.68, C1, 1.32], [C3, 0.68, C3, 1.32], [C5, 0.68, C5, 1.32]],
    things: [['red', 1.2, 0.93, 0.06, 0.06], ['green', 1.4, 0.93, 0.06, 0.06], ['red', 2.54, 1.01, 0.06, 0.06], ['green', 2.74, 1.01, 0.06, 0.06]],
    stations: [['HOME', 0.35, 0.35], ['A', 3.65, 0.35], ['B', 3.65, 1.65], ['C', 0.35, 1.65]],
    tape: [[0.35, 0.35, 3.65, 0.35], [3.65, 0.35, 3.65, 1.65], [3.65, 1.65, 0.35, 1.65], [0.35, 1.65, 0.35, 0.35]],
  },
  hospital: {
    name: 'Hospital court',
    walls: [
      [C1, 0, C1, LOW], [C2, 0, C2, LOW], [C3, 0, C3, HIGH], [C4, 0, C4, LOW],       // lower rooms, and the wall that blocks the corridor
      [C1, HIGH, C1, 2], [C2, HIGH, C2, 2], [C4, HIGH, C4, 2], [C5, HIGH, C5, 2],    // upper rooms
      [C5, 0, 4, LOW],                                                               // angled corner wall
    ],
    things: [['shelf', 0.01, 1.89, 0.65, 0.11], ['bin', 2.2, 0.01, 0.26, 0.16],
      ['red', 0.86, 1.93, 0.06, 0.06], ['green', 1.08, 1.93, 0.06, 0.06], ['red', 0.86, 0.01, 0.06, 0.06], ['green', 1.08, 0.01, 0.06, 0.06],
      ['red', 1.53, 0.01, 0.06, 0.06], ['green', 1.75, 0.01, 0.06, 0.06], ['red', 2.86, 1.93, 0.06, 0.06], ['green', 3.08, 1.93, 0.06, 0.06],
      ['red', 3.53, 1.93, 0.06, 0.06], ['green', 3.75, 1.93, 0.06, 0.06]],
    stations: [['HOME', 0.35, 0.35], ['DISPENSARY', 0.35, 1.6], ['ROOM 4', 3, 1.65]],
    labels: [['ROOM 1', 1, 1.65], ['ROOM 2', 1, 0.35], ['ROOM 3', 1.667, 0.35], ['HAZMAT', 2.333, 0.35], ['ROOM 5', 3.667, 1.65]],
    tape: [[0.35, 0.35, 0.35, 1.6], [0.35, 1, 1.667, 1], [1.667, 1, 1.667, 1.65], [1.667, 1.65, 2.333, 1.65], [2.333, 1.65, 2.333, 1], [2.333, 1, 3.667, 1]],
    carry: ['DISPENSARY', 'ROOM 4'],
  },
};

export function createWorld() {
  const w = {
    map: MAPS.practice, x: 0, y: 0, th: 0, v: 0, w: 0, t: 0, goal: null, crashed: false,
    cmd: { v: 0, w: 0, at: -9 }, trail: [], visits: [], dist: 0,
    setMap(id) { this.map = MAPS[id]; this.mapId = id; this.reset(); },
    reset() {
      Object.assign(this, { x: START.x, y: START.y, th: START.th, v: 0, w: 0, crashed: false, trail: [[START.x, START.y]], visits: [], dist: 0, goal: null });
      this.cmd = { v: 0, w: 0, at: -9 };
    },
    command(tw) {
      const lim = (n, m) => Math.max(-m, Math.min(m, n || 0));
      this.cmd = { v: lim(tw.linear.x, MAX_V), w: lim(tw.angular.z, MAX_W), at: this.t };
    },
    blocked(x, y) {
      if (x < R || y < R || x > ROOM.w - R || y > ROOM.h - R) return true;
      const near = (px, py) => (x - px) ** 2 + (y - py) ** 2;
      return this.map.walls.some(([x1, y1, x2, y2]) => {
        const dx = x2 - x1, dy = y2 - y1, u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
        return near(x1 + u * dx, y1 + u * dy) < (R + ROOM.wall / 2) ** 2;
      }) || this.map.things.some(([, sx, sy, sw, sh]) => near(Math.max(sx, Math.min(sx + sw, x)), Math.max(sy, Math.min(sy + sh, y))) < R * R);
    },
    step(dt) {
      const n = 5, h = dt / n;
      for (let i = 0; i < n; i++) {
        this.t += h;
        const live = this.t - this.cmd.at < TIMEOUT, cv = live ? this.cmd.v : 0, cw = live ? this.cmd.w : 0;
        this.v += (cv - this.v) * Math.min(1, h / 0.1); this.w += (cw - this.w) * Math.min(1, h / 0.08);
        if (Math.abs(this.v) < 1e-4) this.v = 0; if (Math.abs(this.w) < 1e-4) this.w = 0;
        const nx = this.x + Math.cos(this.th) * this.v * h, ny = this.y + Math.sin(this.th) * this.v * h;
        if (this.blocked(nx, ny)) { if (Math.abs(this.v) > 0.02) this.crashed = true; this.v = 0; }
        else { this.dist += Math.hypot(nx - this.x, ny - this.y); this.x = nx; this.y = ny; }
        this.th += this.w * h; this.th = Math.atan2(Math.sin(this.th), Math.cos(this.th));
      }
      const last = this.trail[this.trail.length - 1];
      if (Math.hypot(this.x - last[0], this.y - last[1]) > 0.02) { this.trail.push([this.x, this.y]); if (this.trail.length > 4000) this.trail.shift(); }
      for (const [name, sx, sy] of this.map.stations)
        if (Math.hypot(this.x - sx, this.y - sy) < 0.2 && this.visits[this.visits.length - 1] !== name) this.visits.push(name);
    },
    /** Is the robot carrying the medicine? It is loaded at the first stop and left at the second. */
    get load() { const c = this.map.carry; if (!c) return 'none'; const i = this.visits.indexOf(c[0]); return i < 0 ? 'waiting' : this.visits.indexOf(c[1], i) < 0 ? 'on' : 'done'; },
    get still() { return Math.abs(this.v) < 0.01 && Math.abs(this.w) < 0.02; },
    pose() { return { x: this.x, y: this.y, theta: this.th }; },
  };
  w.setMap('practice');
  return w;
}

const THING = { shelf: '#8a6a45', bin: '#f2b705', red: '#d32f2f', green: '#2e9e4f' };
/** Nearest 5 cm, or null outside the court. */
export function snapPoint(x, y) { const s = v => Math.round(v * 20) / 20; x = s(x); y = s(y); return x >= 0 && y >= 0 && x <= ROOM.w && y <= ROOM.h ? { x, y } : null; }

export function createMap(canvas, world, onPoint) {
  const g = canvas.getContext('2d'), PAD = 26;
  let k = 1, W = 0, H = 0, tap = null;
  const X = x => PAD + x * k, Y = y => H - PAD - y * k;
  function fit() {
    const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    W = r.width; k = (W - PAD - 10) / ROOM.w; H = ROOM.h * k + PAD + 10;
    canvas.style.height = H + 'px'; canvas.width = W * d; canvas.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); draw();
  }
  function draw() {
    if (!W || !canvas.offsetParent) return;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#b9bfc4'; g.fillRect(X(0), Y(ROOM.h), ROOM.w * k, ROOM.h * k);
    g.font = '700 11px "JetBrains Mono",monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = 'butt';
    for (let i = 0; i <= ROOM.w * 2; i++) { g.strokeStyle = i % 2 ? '#b0b7bc' : '#a3abb1'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(i / 2), Y(0)); g.lineTo(X(i / 2), Y(ROOM.h)); g.stroke(); if (i % 2 === 0) { g.fillStyle = '#93a4b5'; g.fillText(i / 2, X(i / 2), Y(0) + 14); } }
    for (let i = 0; i <= ROOM.h * 2; i++) { g.strokeStyle = i % 2 ? '#b0b7bc' : '#a3abb1'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), Y(i / 2)); g.lineTo(X(ROOM.w), Y(i / 2)); g.stroke(); if (i % 2 === 0) { g.fillStyle = '#93a4b5'; g.fillText(i / 2, X(0) - 14, Y(i / 2)); } }
    g.fillStyle = '#93a4b5'; g.fillText('x', X(ROOM.w - .25), Y(0) + 14); g.fillText('y', X(0) - 14, Y(ROOM.h - .25));
    g.strokeStyle = '#23292e'; g.lineWidth = Math.max(1.5, .019 * k); for (const [a, b, c, d] of world.map.tape) { g.beginPath(); g.moveTo(X(a), Y(b)); g.lineTo(X(c), Y(d)); g.stroke(); }
    g.fillStyle = '#2f7fc4'; g.beginPath(); g.arc(X(START.x), Y(START.y), .3 * k, 0, 7); g.fill();
    for (const [kind, x, y, w, h] of world.map.things) { g.fillStyle = THING[kind]; g.fillRect(X(x), Y(y + h), w * k, h * k); }
    for (const [n, x, y] of world.map.stations) {
      if (n === 'HOME') continue;
      g.beginPath(); g.arc(X(x), Y(y), .2 * k, 0, 7); g.fillStyle = world.visits.includes(n) ? 'rgba(20,150,90,.55)' : 'rgba(255,255,255,.5)'; g.fill(); g.strokeStyle = '#1c5f99'; g.lineWidth = 2; g.stroke();
    }
    g.strokeStyle = '#4a545c'; g.lineWidth = Math.max(5, .019 * k + 3); g.lineCap = 'square'; walls(); g.strokeStyle = '#fff'; g.lineWidth = Math.max(2.5, .019 * k); walls();
    g.beginPath(); world.trail.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.lineTo(X(world.x), Y(world.y));
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#d9480f'; g.lineWidth = 2.5; g.stroke();
    if (world.goal) { const { x, y } = world.goal, s = 7; g.strokeStyle = '#c2255c'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(x) - s, Y(y) - s); g.lineTo(X(x) + s, Y(y) + s); g.moveTo(X(x) + s, Y(y) - s); g.lineTo(X(x) - s, Y(y) + s); g.stroke(); }
    g.save(); g.translate(X(world.x), Y(world.y)); g.rotate(-world.th);
    g.fillStyle = world.crashed ? '#e03131' : '#1f2d3a'; g.beginPath(); g.arc(0, 0, R * k, 0, 7); g.fill();
    g.fillStyle = '#3ddc97'; g.beginPath(); g.moveTo(R * k * .75, 0); g.lineTo(-R * k * .35, -R * k * .5); g.lineTo(-R * k * .35, R * k * .5); g.fill(); g.restore();
    if (world.load === 'on') { g.fillStyle = '#fff'; g.fillRect(X(world.x) - 4, Y(world.y) - 4, 8, 8); }
    g.font = '800 11px Nunito,sans-serif'; g.fillStyle = '#12202c';
    for (const [n, x, y] of [...world.map.stations, ...(world.map.labels || [])]) g.fillText(n, X(x), Y(y - .245));
    if (tap) { g.fillStyle = '#c2255c'; g.beginPath(); g.arc(X(tap.x), Y(tap.y), 4, 0, 7); g.fill(); }
  }
  function walls() { const { w, h } = ROOM; g.beginPath(); for (const [a, b, c, d] of [[0, 0, w, 0], [w, 0, w, h], [w, h, 0, h], [0, h, 0, 0], ...world.map.walls]) { g.moveTo(X(a), Y(b)); g.lineTo(X(c), Y(d)); } g.stroke(); }
  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect(); tap = snapPoint((e.clientX - r.left - PAD) / k, (H - PAD - (e.clientY - r.top)) / k); draw(); onPoint(tap);
  });
  new ResizeObserver(fit).observe(canvas.parentElement); document.fonts && document.fonts.ready.then(draw);
  return { draw, fit, setTap(p) { tap = p; } };
}
