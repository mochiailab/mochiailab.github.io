// Mochi AI Lab: the round radar screen for Mochi Lab S3 (a bare ESP32-S3 whose Wi-Fi CSI senses
// movement; firmware D:\mochi_s3_lab, sealed "radar" topic: {s, th, p, pps, rssi, sens, cal, ok, a[52]}).
// A turning sweep paints red blips while something moves. Wi-Fi gives no position: the angle comes
// from WHICH group of sub-carriers wobbles most (so the same movement keeps roughly the same place),
// the distance from the centre from HOW much (stronger = nearer). Same drawing as the chip's own page.
//   const r = new MochiRadar(canvas); r.feed(radarJson);
// MochiRoomMap: the room seen from above. Mochi Lab also listens to the other Mochis (r.l: one
// "link" each, the Mochi -> S3 path, plus router -> S3), so the user places Mochi Lab, the router
// and each Mochi where they really stand, and a person shows up where the disturbed links point:
// every cell gets the disturbance of each link weighted by how close it is to that link's line
// (an ellipse around it, "radio tomography"), divided by how many links pass there (all of them
// meet at Mochi Lab, so a plain sum would always peak there); the strongest cell, smoothed, is the
// red dot. All links end at Mochi Lab, so the direction is better than the distance.
//   const m = new MochiRoomMap(canvas); m.feed(radarJson); m.estimate -> {x, y, d, s} or null
(function () {
class MochiRadar {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d');
    this.blips = []; this.prev = null; this.diff = new Float32Array(52); this.ang = 0; this.last = 0; this.r = null;
    this.onScreen = true;
    if ('IntersectionObserver' in window) new IntersectionObserver((es) => { this.onScreen = es[es.length - 1].isIntersecting; }).observe(canvas);
    const loop = (t) => { if (this.onScreen && !document.hidden && canvas.offsetParent) this.draw(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  feed(r) {
    this.r = r; this.at = Date.now();
    const a = r && r.a; if (!a || a.length !== 52) return;
    if (this.prev) for (let i = 0; i < 52; i++) this.diff[i] = this.diff[i] * 0.7 + Math.abs(a[i] - this.prev[i]) * 0.3;
    this.prev = a.slice();
  }
  get fresh() { return this.r && Date.now() - this.at < 4000; }
  target() {  // [angle, radius 0..1, strength 0..1] of the strongest wobble, or null
    const r = this.r; if (!this.fresh || r.pps < 5 || r.cal || !(r.th > 0)) return null;
    const e = this.map && this.map.estimate;  // a room map with links: its direction and distance
    if (e) return [Math.atan2(e.y, e.x), Math.max(0.12, Math.min(0.92, e.d / this.map.maxD())), e.s];
    const k = r.s / r.th; if (k < 0.85) return null;
    let best = -1, bi = 0;
    for (let i = 0; i < 52; i++) { const v = this.diff[(i + 51) % 52] + this.diff[i] * 2 + this.diff[(i + 1) % 52]; if (v > best) { best = v; bi = i; } }
    const s = Math.min(1, (k - 0.85) / 1.6);
    return [bi / 52 * Math.PI * 2 - Math.PI / 2, 0.88 - s * 0.62, s];
  }
  draw(now) {
    const g = this.g, W = this.cv.width, R = W / 2 - 4, TAU = Math.PI * 2;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0; this.last = now;
    const prev = this.ang; this.ang = (this.ang + dt * TAU / 2.6) % TAU;  // one turn in 2.6 s
    g.setTransform(1, 0, 0, 1, W / 2, W / 2);
    g.fillStyle = '#06110b'; g.fillRect(-W / 2, -W / 2, W, W);
    g.strokeStyle = '#1f5a38'; g.lineWidth = 2;
    for (const k of [0.25, 0.5, 0.75, 1]) { g.beginPath(); g.arc(0, 0, R * k, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R); g.stroke();
    for (let i = 0; i < 72; i++) { const a = i * Math.PI / 36, l = i % 6 ? 0.96 : 0.92; g.beginPath(); g.moveTo(Math.cos(a) * R * l, Math.sin(a) * R * l); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); }
    const live = this.fresh, red = live && this.r.p;
    if (live) {
      for (let i = 0; i < 40; i++) {
        const a1 = this.ang - i * 0.025;
        g.fillStyle = red ? `rgba(255,90,90,${0.28 * (1 - i / 40)})` : `rgba(90,230,120,${0.28 * (1 - i / 40)})`;
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a1 - 0.026, a1); g.closePath(); g.fill();
      }
      g.strokeStyle = red ? '#ff6a6a' : '#5ae678'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(this.ang) * R, Math.sin(this.ang) * R); g.stroke();
    }
    const tg = this.target();
    if (tg) {
      const [ta, tr, ts] = tg, swept = (this.ang - prev + TAU) % TAU;
      for (let j = 0; j < 2 + Math.round(ts * 4); j++) {
        const a = ta + (Math.random() - 0.5) * 0.35, rr = Math.max(0.08, Math.min(0.95, tr + (Math.random() - 0.5) * 0.12));
        if ((((a - prev) % TAU) + TAU) % TAU <= swept) this.blips.push({ a, r: rr, s: ts, t: now });
      }
    }
    this.blips = this.blips.filter((b) => now - b.t < 2600);
    for (const b of this.blips) {
      const life = 1 - (now - b.t) / 2600, x = Math.cos(b.a) * R * b.r, y = Math.sin(b.a) * R * b.r, sz = 11 + b.s * 13;
      const glow = g.createRadialGradient(x, y, 0, x, y, sz * 2.6);
      glow.addColorStop(0, `rgba(255,60,60,${0.9 * life})`); glow.addColorStop(0.4, `rgba(255,40,40,${0.35 * life})`); glow.addColorStop(1, 'rgba(255,0,0,0)');
      g.fillStyle = glow; g.beginPath(); g.arc(x, y, sz * 2.6, 0, 7); g.fill();
      const c = 120 + 100 * life | 0;
      g.fillStyle = `rgba(255,${c},${c},${life})`; g.beginPath(); g.arc(x, y, sz * 0.55, 0, 7); g.fill();
    }
    g.fillStyle = '#5ae678'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill();
    g.font = '600 18px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#5ae67899'; g.fillText('S3', 0, 26);
  }
}
window.MochiRadar = MochiRadar;

const KEY = 'mochiRoomMap';
const DEF_POS = { s3: [0.08, 0.5], r: [0.42, 0.06] }, PEER_POS = [[0.94, 0.5], [0.36, 0.72], [0.94, 0.92], [0.64, 0.5]];  // (along the walls, off the furniture labels; the user drags them to the real places)
// The user's room (their sketch, 2026-12-11): PC desk top-left, bed top-right, door bottom-left,
// wardrobe bottom-right. Index = Mochi Lab's learned zone (radar "z"); rect [x, y, w, h] in room fractions.
const ZONES = [
  { n: 'Bàn PC', e: '🖥️', r: [0.03, 0.03, 0.36, 0.42], c: [0.21, 0.24] },
  { n: 'Giường', e: '🛏️', r: [0.46, 0.03, 0.51, 0.40], c: [0.71, 0.23] },
  { n: 'Cửa', e: '🚪', r: [0.03, 0.70, 0.30, 0.27], c: [0.18, 0.84] },
  { n: 'Tủ quần áo', e: '👕', r: [0.40, 0.80, 0.55, 0.17], c: [0.67, 0.86] },
  { n: 'Giữa phòng', e: '⭕', r: [0.33, 0.47, 0.34, 0.24], c: [0.5, 0.59] },
];
class MochiRoomMap {
  constructor(canvas, opts = {}) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.opts = opts;
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
    this.w = saved.w || 5; this.h = saved.h || 4;   // metres
    this.pos = saved.pos || {}; this.names = saved.names || {};
    this.app = {}; this.appList = [];  // names from the app's Mochi list: by MAC (state.mac) and all of them
    this.r = null; this.at = 0; this.estimate = null; this.sm = null; this.heat = null; this.last = 0;
    this.GX = 40; this.GY = 32;
    this.drag = null;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', () => { this.drag = null; clearTimeout(this.lp); });
    canvas.addEventListener('dblclick', (e) => { const n = this.hit(e); if (n) this.rename(n); });
    const loop = (t) => { if (!document.hidden && canvas.offsetParent) this.draw(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  // The layout lives on Mochi Lab (state "rm", command room_map) so every phone shows the same map;
  // localStorage only keeps it for the next page load. opts.onChange sends a change made here.
  data() {
    const pos = {};
    for (const [k, v] of Object.entries(this.pos)) pos[k] = [Math.round(v[0] * 1000) / 1000, Math.round(v[1] * 1000) / 1000];
    return { w: this.w, h: this.h, pos, names: this.names };
  }
  keep() { try { localStorage.setItem(KEY, JSON.stringify({ w: this.w, h: this.h, pos: this.pos, names: this.names })); } catch (e) {} }
  save() { this.keep(); if (this.opts.onChange) this.opts.onChange(this.data()); }
  load(m) {  // a layout from Mochi Lab; false while the user is dragging here
    if (this.drag || !m || typeof m !== 'object') return false;
    this.w = Math.max(1.5, Math.min(20, +m.w || 5)); this.h = Math.max(1.5, Math.min(20, +m.h || 4));
    this.pos = m.pos && typeof m.pos === 'object' ? m.pos : {}; this.names = m.names && typeof m.names === 'object' ? m.names : {};
    this.def = {}; this.keep(); this.solve(); return true;
  }
  setSize(w, h) { this.w = Math.max(1.5, Math.min(20, +w || 5)); this.h = Math.max(1.5, Math.min(20, +h || 4)); this.save(); }
  maxD() { return Math.hypot(this.w, this.h) * 0.75; }
  get fresh() { return this.r && Date.now() - this.at < 4000; }
  feed(r) { this.r = r; this.at = Date.now(); this.solve(); }
  nodes() {  // [{id, name, kind}] Mochi Lab, the router and every link Mochi
    const out = [{ id: 's3', name: this.names.s3 || 'Mochi Lab', kind: 's3' }, { id: 'r', name: this.names.r || 'Router', kind: 'r' }];
    ((this.r && this.r.l) || []).forEach((l) => out.push({ id: l.m, name: this.names[l.m] || this.app[l.m] || 'Mochi …' + l.m.slice(2), kind: 'm', link: l }));
    return out;
  }
  p(id) {
    if (this.pos[id]) return this.pos[id];
    const i = ((this.r && this.r.l) || []).findIndex((l) => l.m === id);
    // defaults are not saved as "placed": a phone that never moved a Mochi must not share them
    const d = this.def || (this.def = {});
    return d[id] || (d[id] = (DEF_POS[id] || PEER_POS[Math.max(0, i) % PEER_POS.length]).slice());
  }
  // links = [ratio, A, B] with ratio = score / threshold (1 = at the threshold)
  links() {
    const r = this.r; if (!r || r.cal) return [];
    const out = [];
    if (r.pps >= 5 && r.th > 0) out.push({ k: r.s / r.th, a: this.p('r'), b: this.p('s3'), id: 'r' });
    (r.l || []).forEach((l) => { if (l.n >= 3 && l.th > 0) out.push({ k: l.s / l.th, a: this.p(l.m), b: this.p('s3'), id: l.m }); });
    return out;
  }
  solve() {
    const L = this.links(), W = this.w, H = this.h, GX = this.GX, GY = this.GY;
    const heat = this.heat || (this.heat = new Float32Array(GX * GY));
    let best = 0, bx = 0, by = 0, any = false;
    for (const l of L) l.w = Math.max(0, l.k - 0.9);
    for (const l of L) if (l.w > 0.15) any = true;
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const x = (i + 0.5) / GX * W, y = (j + 0.5) / GY * H;
      let v = 0, cov = 0;
      for (const l of L) {
        const ax = l.a[0] * W, ay = l.a[1] * H, bx2 = l.b[0] * W, by2 = l.b[1] * H, len = Math.hypot(ax - bx2, ay - by2);
        const ex = Math.hypot(x - ax, y - ay) + Math.hypot(x - bx2, y - by2) - len;  // extra path, m
        const t = len > 0 ? Math.max(0, Math.min(1, ((x - ax) * (bx2 - ax) + (y - ay) * (by2 - ay)) / (len * len))) : 0.5;
        const wt = Math.exp(-ex * ex / (2 * 0.35 * 0.35)) * (0.8 + 0.2 * Math.sin(Math.PI * t));  // (mid-link wins ties)
        v += l.w * wt; cov += wt;
      }
      v = v / (cov + 0.3);
      heat[j * GX + i] = heat[j * GX + i] * 0.5 + v * 0.5;
      if (heat[j * GX + i] > best) { best = heat[j * GX + i]; bx = x; by = y; }
    }
    this.hmax = best;
    if (!any || best < 0.12) { this.sm = this.sm && this.sm.t > Date.now() - 2500 ? this.sm : null; }
    else if (!this.sm) this.sm = { x: bx, y: by, t: Date.now() };
    else { this.sm.x += 0.35 * (bx - this.sm.x); this.sm.y += 0.35 * (by - this.sm.y); this.sm.t = Date.now(); }
    const s3 = this.p('s3');
    this.estimate = this.sm && this.fresh ? (() => {
      const dx = this.sm.x - s3[0] * W, dy = this.sm.y - s3[1] * H;
      return { x: dx, y: dy, d: Math.hypot(dx, dy), s: Math.min(1, best / 1.5) };
    })() : null;
    if (this.opts.onEstimate) this.opts.onEstimate(this.estimate, this);
  }
  // where something sits, for the text: "about 2.1 m from Mochi Lab, towards Loa Mochi"
  describe() {
    const r = this.r;
    if (r && r.zl && r.p) return r.z >= 0 ? 'Có người ở ' + ZONES[r.z].e + ' ' + ZONES[r.z].n : 'Có người, chưa rõ khu nào';
    const e = this.estimate; if (!e) return '';
    const s3 = this.p('s3'); let near = null, nd = 1e9;
    for (const n of this.nodes()) {
      if (n.id === 's3') continue;
      const q = this.p(n.id), d = Math.hypot(q[0] * this.w - (s3[0] * this.w + e.x), q[1] * this.h - (s3[1] * this.h + e.y));
      if (d < nd) { nd = d; near = n; }
    }
    return 'Cách Mochi Lab khoảng ' + e.d.toFixed(1) + ' m' + (near && nd < 1.6 ? ', gần ' + near.name : '');
  }
  frame() {  // room rectangle in canvas pixels, keeping the room's shape
    const CW = this.cv.width, CH = this.cv.height, m = 34 * this.u;
    const k = Math.min((CW - 2 * m) / this.w, (CH - 2 * m) / this.h);
    return { k, x0: (CW - this.w * k) / 2, y0: (CH - this.h * k) / 2 };
  }
  xy(id) { const f = this.frame(), q = this.p(id); return [f.x0 + q[0] * this.w * f.k, f.y0 + q[1] * this.h * f.k]; }
  evPos(e) { const b = this.cv.getBoundingClientRect(); return [(e.clientX - b.left) * this.cv.width / b.width, (e.clientY - b.top) * this.cv.height / b.height]; }
  hit(e) {
    const [x, y] = this.evPos(e);
    let best = null, bd = 40 * this.u;
    for (const n of this.nodes()) { const [nx, ny] = this.xy(n.id), d = Math.hypot(nx - x, ny - y); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  down(e) {
    const n = this.hit(e); if (!n) return;
    e.preventDefault(); this.cv.setPointerCapture(e.pointerId);
    this.drag = { id: n.id, moved: false, x: e.clientX, y: e.clientY };
    this.lp = setTimeout(() => { if (this.drag && !this.drag.moved) { this.drag = null; this.rename(n); } }, 650);
  }
  move(e) {
    if (!this.drag) return;
    if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > 6) { this.drag.moved = true; clearTimeout(this.lp); }
    if (!this.drag.moved) return;
    const f = this.frame(), [x, y] = this.evPos(e);
    this.pos[this.drag.id] = [Math.max(0, Math.min(1, (x - f.x0) / (this.w * f.k))), Math.max(0, Math.min(1, (y - f.y0) / (this.h * f.k)))];
  }
  up() { clearTimeout(this.lp); if (this.drag && this.drag.moved) { this.save(); this.solve(); } this.drag = null; }
  rename(n) {
    const opts = this.appList.filter((x) => x && x !== n.name);
    const v = prompt('Tên cho ' + n.name + (opts.length ? '\nGõ số để chọn tên trong app: ' + opts.map((x, i) => (i + 1) + ' ' + x).join(' · ') : '') + '\n(để trống = tên trong app)', n.name);
    if (v === null) return;
    const t = v.trim(), pick = /^\d+$/.test(t) ? opts[+t - 1] : null;
    if (pick || t) this.names[n.id] = (pick || t).slice(0, 24); else delete this.names[n.id];
    this.save();
  }
  zoneName(z) { return ZONES[z] ? ZONES[z].n : ''; }
  // drawing units: bigger icons and text when the canvas is shown small (phones)
  get u() { return Math.max(1, Math.min(2.2, this.cv.width / (this.cv.clientWidth || this.cv.width) * 0.75)); }
  draw(now) {
    const g = this.g, CW = this.cv.width, CH = this.cv.height, f = this.frame(), W = this.w, H = this.h, u = this.u;
    const dark = matchMedia('(prefers-color-scheme: dark)').matches || document.documentElement.dataset.theme === 'dark';
    const X = (fx) => f.x0 + fx * W * f.k, Y = (fy) => f.y0 + fy * H * f.k, RW = W * f.k, RH = H * f.k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, CW, CH);
    // floor (boards)
    g.fillStyle = dark ? '#1a1712' : '#fbf6ee'; g.beginPath(); g.roundRect(f.x0, f.y0, RW, RH, 10); g.fill();
    g.strokeStyle = dark ? 'rgba(255,255,255,0.035)' : 'rgba(120,90,50,0.06)'; g.lineWidth = 1;
    for (let x = f.x0 + 18; x < f.x0 + RW; x += 18) { g.beginPath(); g.moveTo(x, f.y0); g.lineTo(x, f.y0 + RH); g.stroke(); }
    const live = this.fresh, r = this.r, zl = (r && r.zl) || 0, zNow = live && r && r.p && r.z >= 0 ? r.z : -1;
    const learning = live && r && r.zi >= 0 ? r.zi : -1, pulse = 0.5 + 0.5 * Math.sin(now / 200);
    // furniture = the zones Mochi Lab learns (red: someone there now, blue: learning)
    ZONES.forEach((z, i) => {
      const [zx, zy, zw, zh] = z.r, x = X(zx), y = Y(zy), w = zw * RW, h = zh * RH, mid = i === 4;
      const hot = i === zNow, lrn = i === learning;
      g.fillStyle = hot ? `rgba(255,70,80,${0.28 + 0.22 * pulse})` : lrn ? `rgba(80,160,255,${0.2 + 0.2 * pulse})`
        : mid ? 'rgba(0,0,0,0)' : dark ? '#2a251d' : '#efe4d3';
      g.strokeStyle = hot ? '#ff4a5a' : lrn ? '#4aa0ff' : dark ? '#4a4032' : '#d6c4a8';
      g.lineWidth = hot || lrn ? 3 : 1.5; g.setLineDash(mid && !hot && !lrn ? [8, 7] : []);
      g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); g.stroke(); g.setLineDash([]);
      if (i === 1) {  // bed: blanket + two pillows by the wall
        g.fillStyle = hot ? 'rgba(255,90,100,0.3)' : dark ? '#33405a' : '#cfe0f5'; g.beginPath(); g.roundRect(x + 8, y + 8, w * 0.74, h - 16, 10); g.fill();
        g.fillStyle = dark ? '#3a3328' : '#fffaf2';
        g.beginPath(); g.roundRect(x + w * 0.85, y + 8, w * 0.11, h * 0.4, 8); g.fill();
        g.beginPath(); g.roundRect(x + w * 0.85, y + h * 0.52, w * 0.11, h * 0.4, 8); g.fill();
      }
      if (i === 0) {  // desk along the wall + chair
        g.fillStyle = dark ? '#3d3426' : '#dcc6a3'; g.beginPath(); g.roundRect(x + 6, y + 6, w - 12, h * 0.3, 8); g.fill();
        g.fillStyle = dark ? '#504535' : '#c9ae86'; g.beginPath(); g.arc(x + w / 2, y + h * 0.62, Math.min(w, h) * 0.13, 0, 7); g.fill();
      }
      if (i === 3) {  // wardrobe doors
        g.strokeStyle = dark ? '#5b4f3d' : '#c6ad88'; g.lineWidth = 2;
        for (let k = 1; k < 3; k++) { g.beginPath(); g.moveTo(x + w * k / 3, y + 4); g.lineTo(x + w * k / 3, y + h - 4); g.stroke(); }
      }
      g.fillStyle = hot ? '#ff3b4a' : dark ? '#e9dcc6' : '#5a4a33'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `${(mid ? 15 : 19) * u}px system-ui, sans-serif`; g.fillText(z.e, x + w / 2, y + h / 2 - 10 * u);
      g.font = `700 ${12.5 * u}px system-ui, sans-serif`;
      g.fillText(z.n + ((zl >> i) & 1 ? ' ✓' : ''), x + w / 2, y + h / 2 + 11 * u);
      g.textBaseline = 'alphabetic';
    });
    // walls, with the door opening (bottom-left) and its swing
    const T = 7, d0 = X(0.06), d1 = X(0.30);
    g.strokeStyle = dark ? '#c9b89c' : '#3d3226'; g.lineWidth = T; g.lineCap = 'square';
    g.beginPath(); g.moveTo(d0, f.y0 + RH); g.lineTo(f.x0, f.y0 + RH); g.lineTo(f.x0, f.y0); g.lineTo(f.x0 + RW, f.y0); g.lineTo(f.x0 + RW, f.y0 + RH); g.lineTo(d1, f.y0 + RH); g.stroke();
    g.lineCap = 'butt'; g.lineWidth = 2; g.setLineDash([5, 5]);
    g.beginPath(); g.arc(d0, f.y0 + RH, d1 - d0, -Math.PI / 2, 0); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(d0, f.y0 + RH); g.lineTo(d0, f.y0 + RH - (d1 - d0)); g.stroke();
    g.fillStyle = dark ? '#a89a82' : '#7a6a52'; g.font = `600 ${13 * u}px system-ui, sans-serif`; g.textAlign = 'center';
    g.fillText(W.toFixed(1).replace('.0', '') + ' m', CW / 2, f.y0 + RH + 24 * u);
    g.save(); g.translate(f.x0 - 16 * u, CH / 2); g.rotate(-Math.PI / 2); g.fillText(H.toFixed(1).replace('.0', '') + ' m', 0, 0); g.restore();
    // heat: only while no zone is learned (the learned zones are more reliable than the geometry)
    if (live && !zl && this.heat && this.hmax > 0.12) {
      const cw = RW / this.GX, ch = RH / this.GY;
      for (let j = 0; j < this.GY; j++) for (let i = 0; i < this.GX; i++) {
        const v = this.heat[j * this.GX + i] / Math.max(this.hmax, 1); if (v < 0.08) continue;
        g.fillStyle = `rgba(255,70,70,${Math.min(0.42, v * 0.42)})`;
        g.fillRect(f.x0 + i * cw, f.y0 + j * ch, cw + 0.5, ch + 0.5);
      }
    }
    // links
    for (const l of live ? this.links() : []) {
      const a = this.xy(l.id), b = this.xy('s3'), k = Math.max(0, Math.min(1, (l.k - 0.7) / 0.8));
      g.strokeStyle = `rgba(${90 + 165 * k | 0},${200 - 140 * k | 0},${110 - 40 * k | 0},${zl ? 0.45 : 0.9})`; g.lineWidth = 2 + k * 4;
      g.setLineDash(l.k >= 1 ? [] : [10, 8]);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    g.setLineDash([]);
    // the person
    const who = zl ? (zNow >= 0 ? [X(ZONES[zNow].c[0]), Y(ZONES[zNow].c[1])] : null) : live && this.sm ? [f.x0 + this.sm.x * f.k, f.y0 + this.sm.y * f.k] : null;
    if (who) {
      const [x, y] = who;
      const glow = g.createRadialGradient(x, y, 0, x, y, 46);
      glow.addColorStop(0, 'rgba(255,50,60,0.75)'); glow.addColorStop(1, 'rgba(255,50,60,0)');
      g.fillStyle = glow; g.beginPath(); g.arc(x, y, 46, 0, 7); g.fill();
      g.fillStyle = '#ff3b4a'; g.beginPath(); g.arc(x, y, 11 + pulse * 3, 0, 7); g.fill();
      g.font = `${24 * u}px system-ui, sans-serif`; g.fillText('🚶', x, y - 22 * u);
    }
    // devices
    for (const n of this.nodes()) {
      const [x, y] = this.xy(n.id), off = n.link && n.link.n < 3;
      g.fillStyle = n.kind === 's3' ? '#ff7eb6' : n.kind === 'r' ? '#6aa8ff' : '#ffc46b';
      g.globalAlpha = off ? 0.45 : 1;
      g.beginPath(); g.arc(x, y, 19 * u, 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
      g.font = `${20 * u}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n.kind === 's3' ? '📡' : n.kind === 'r' ? '🛜' : '🐣', x, y + 1);
      g.textBaseline = 'alphabetic'; g.font = `600 ${15 * u}px system-ui, sans-serif`; g.fillStyle = dark ? '#e6f3ea' : '#24372c';
      g.textAlign = x < CW * 0.2 ? 'left' : x > CW * 0.8 ? 'right' : 'center';  // keep names inside the canvas
      g.fillText(n.name + (off ? ' (ngủ)' : ''), x + (g.textAlign === 'left' ? -19 * u : g.textAlign === 'right' ? 19 * u : 0), y + 38 * u);
      g.textAlign = 'center';
      g.globalAlpha = 1;
    }
    if (!live) { g.fillStyle = dark ? '#9bb' : '#678'; g.font = `600 ${18 * u}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillText('Đang chờ sóng từ Mochi Lab…', CW / 2, Y(0.5)); }
  }
}
window.MochiRoomMap = MochiRoomMap;
window.MochiRoomZones = ZONES;
})();
