// Mochi AI Lab: the round radar screen for Mochi Lab S3 (a bare ESP32-S3 whose Wi-Fi CSI senses
// movement; firmware D:\mochi_s3_lab, sealed "radar" topic: {s, th, p, pps, rssi, sens, cal, ok, a[52]}).
// A turning sweep paints red blips while something moves. Wi-Fi gives no position: the angle comes
// from WHICH group of sub-carriers wobbles most (so the same movement keeps roughly the same place),
// the distance from the centre from HOW much (stronger = nearer). Same drawing as the chip's own page.
//   const r = new MochiRadar(canvas); r.feed(radarJson);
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
})();
