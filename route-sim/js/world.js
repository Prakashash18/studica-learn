// The room, the robot and the map drawing. Metres and radians, x to the right, y up.
export const ROOM = { w: 4, h: 3 };
export const R = 0.16;                       // robot radius
export const START = { x: 0.5, y: 0.5, th: 0 };
const MAX_V = 0.6, MAX_W = 2.0, TIMEOUT = 0.5;

export const MAPS = {
  room: {
    name: 'Room: one shelf',
    shelves: [[1.3, 1.2, 1.4, 0.6]],
    stations: [['HOME', 0.5, 0.5], ['A', 3.5, 0.5], ['B', 3.5, 2.5], ['C', 0.5, 2.5]],
  },
  store: {
    name: 'Room: store',
    shelves: [[1.15, 0, 0.3, 1.8], [2.55, 1.2, 0.3, 1.8]],
    stations: [['HOME', 0.5, 0.5], ['PICK UP', 2.0, 0.5], ['DROP OFF', 3.5, 2.5]],
  },
};

export function createWorld() {
  const w = {
    map: MAPS.room, x: 0, y: 0, th: 0, v: 0, w: 0, t: 0, goal: null, crashed: false,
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
      return this.map.shelves.some(([sx, sy, sw, sh]) => {
        const dx = x - Math.max(sx, Math.min(sx + sw, x)), dy = y - Math.max(sy, Math.min(sy + sh, y));
        return dx * dx + dy * dy < R * R;
      });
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
    get still() { return Math.abs(this.v) < 0.01 && Math.abs(this.w) < 0.02; },
    pose() { return { x: this.x, y: this.y, theta: this.th }; },
  };
  w.setMap('room');
  return w;
}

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
    if (!W) return;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#0a1118'; g.fillRect(X(0), Y(ROOM.h), ROOM.w * k, ROOM.h * k);
    g.lineWidth = 1; g.font = '700 11px "JetBrains Mono",monospace'; g.fillStyle = '#93a4b5'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= ROOM.w * 2; i++) { g.strokeStyle = i % 2 ? '#15212c' : '#22323f'; g.beginPath(); g.moveTo(X(i / 2), Y(0)); g.lineTo(X(i / 2), Y(ROOM.h)); g.stroke(); if (i % 2 === 0) g.fillText(i / 2, X(i / 2), Y(0) + 13); }
    for (let i = 0; i <= ROOM.h * 2; i++) { g.strokeStyle = i % 2 ? '#15212c' : '#22323f'; g.beginPath(); g.moveTo(X(0), Y(i / 2)); g.lineTo(X(ROOM.w), Y(i / 2)); g.stroke(); if (i % 2 === 0) g.fillText(i / 2, X(0) - 13, Y(i / 2)); }
    g.fillStyle = '#93a4b5'; g.fillText('x', X(ROOM.w - .25), Y(0) + 13); g.fillText('y', X(0) - 13, Y(ROOM.h - .25));
    g.strokeStyle = '#4a6076'; g.lineWidth = 3; g.strokeRect(X(0), Y(ROOM.h), ROOM.w * k, ROOM.h * k);
    for (const [x, y, w, h] of world.map.shelves) { g.fillStyle = '#5a4630'; g.fillRect(X(x), Y(y + h), w * k, h * k); g.strokeStyle = '#a8835a'; g.lineWidth = 2; g.strokeRect(X(x), Y(y + h), w * k, h * k); }
    for (const [n, x, y] of world.map.stations) {
      const been = n !== 'HOME' && world.visits.includes(n);
      g.beginPath(); g.arc(X(x), Y(y), .2 * k, 0, 7); g.fillStyle = been ? 'rgba(61,220,151,.28)' : 'rgba(79,179,255,.13)'; g.fill();
      g.strokeStyle = been ? '#3ddc97' : '#4fb3ff'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#e8eef4'; g.font = '800 12px Nunito,sans-serif'; g.fillText(n, X(x), Y(y + .3));
    }
    g.beginPath(); world.trail.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.lineTo(X(world.x), Y(world.y));
    g.strokeStyle = '#ffe066'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke();
    if (world.goal) { const { x, y } = world.goal, s = 7; g.strokeStyle = '#ffb547'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(x) - s, Y(y) - s); g.lineTo(X(x) + s, Y(y) + s); g.moveTo(X(x) + s, Y(y) - s); g.lineTo(X(x) - s, Y(y) + s); g.stroke(); }
    g.save(); g.translate(X(world.x), Y(world.y)); g.rotate(-world.th);
    g.fillStyle = world.crashed ? '#ff6b6b' : '#3ddc97'; g.beginPath(); g.arc(0, 0, R * k, 0, 7); g.fill();
    g.fillStyle = '#04120b'; g.beginPath(); g.moveTo(R * k * .75, 0); g.lineTo(-R * k * .35, -R * k * .5); g.lineTo(-R * k * .35, R * k * .5); g.fill(); g.restore();
    if (tap) { g.fillStyle = '#fff'; g.beginPath(); g.arc(X(tap.x), Y(tap.y), 3.5, 0, 7); g.fill(); g.font = '700 12px "JetBrains Mono",monospace'; g.textAlign = tap.x > 3 ? 'right' : 'left'; g.fillText(`(${tap.x.toFixed(1)}, ${tap.y.toFixed(1)})`, X(tap.x) + (tap.x > 3 ? -8 : 8), Y(tap.y) - 10); g.textAlign = 'center'; }
  }
  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect(), snap = v => Math.round(v * 10) / 10;
    const x = snap((e.clientX - r.left - PAD) / k), y = snap((H - PAD - (e.clientY - r.top)) / k);
    tap = x >= 0 && y >= 0 && x <= ROOM.w && y <= ROOM.h ? { x, y } : null; draw(); onPoint && onPoint(tap);
  });
  new ResizeObserver(fit).observe(canvas.parentElement); document.fonts && document.fonts.ready.then(draw);
  return { draw, clearTap() { tap = null; } };
}
