// Mochi AI Lab: the "Loa Voombox" card on the home page. One code (localStorage mochiLoaKey): the
// ESP32 bridge board's key (bt_wifi_bridge_a2dp, loa_remote.cc). The PC player (mochi_loa/mochi_loa.py)
// joins with the same code backwards (pcKey), so the card reaches both from the one code. Each speaks
// the sealed link of mochi-link.js:
//   state  {"sid","type":"speaker","nm","vol","mute","conn","mu","song","title"}
//   cmd    play {q: "yt:<topic>" (random among the first results) | "ytid:<video id>"}, stop, volume {v},
//          mute {v}, search {q} (answer on the "scene" leaf: {"q","res":[{"id","t","d"}]})
//   hello  plain: asks the player for its state now (the broker does not keep it reliably)
// "Phát từ" picks the player that gets the commands (localStorage mochiLoaSrc); the Voombox's
// Bluetooth has to be connected to that player for it to be heard.
(function () {
const $ = (id) => document.getElementById(id);
const ML = window.MochiLink;
const KEY = 'mochiLoaKey', SRC = 'mochiLoaSrc';
const IDEAS = ['Nhạc lofi thư giãn', 'Nhạc piano nhẹ nhàng', 'Nhạc Trịnh', 'Nhạc trẻ hay nhất', 'Nhạc không lời ngủ ngon'];
const NAMES = { esp: 'Mạch ESP32', pc: 'Máy tính' };
const LOW = { esp: 'mạch ESP32', pc: 'máy tính' };
if (!ML || !$('vbCard')) return;
const P = {};  // esp / pc -> {link, online, st, heard, brokerAt}
let src = null, volAt = 0, askedAt = 0, asked = '', topic = '', searching = '';

const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
function toast(t) {
  const el = $('toast'); if (!el) return;
  el.textContent = t; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2000);
}
const pcKey = (k) => k.split('').reverse().join('');
const ready = (p) => !!(p && p.link && p.link.ready && p.online);
const holds = (p) => ready(p) && !!(p.st && p.st.conn);

// the player picked, else the one that has the Voombox, else the board
function current() {
  if (src && P[src]) return src;
  return holds(P.pc) && !holds(P.esp) ? 'pc' : 'esp';
}

function drawSrc() {
  const c = current();
  document.querySelectorAll('#vbSrc button').forEach((b) => {
    const p = P[b.dataset.s];
    b.classList.toggle('on', b.dataset.s === c);
    b.querySelector('i').className = !ready(p) ? 'off' : holds(p) ? 'ok' : 'idle';
    b.title = !ready(p) ? (p && p.heard ? 'Đang tắt' : 'Chưa thấy trả lời')
      : holds(p) ? 'Đang giữ Voombox' : 'Bật, chưa nối Bluetooth với Voombox';
  });
}

function draw() {
  if (!P.esp) return;
  drawSrc();
  const c = current(), p = P[c], st = p.st, ok = ready(p);
  const silent = p.link.connected && !p.heard && Date.now() - p.brokerAt > 15000;
  const other = P[c === 'esp' ? 'pc' : 'esp'];
  $('vbSub').textContent = p.online === false ? NAMES[c] + ' đang tắt'
    : silent ? (c === 'esp' ? 'Không thấy mạch ESP32: có thể mã gõ sai, hoặc mạch đang tắt' : 'Không thấy máy tính: chương trình loa đang tắt')
    : !p.link.connected ? 'Đang kết nối máy chủ…'
    : !ok ? 'Đang chờ ' + LOW[c] + ' trả lời…'
    : st && st.conn ? 'Voombox đang nối với ' + LOW[c]
    : holds(other) ? 'Voombox đang nối với ' + LOW[c === 'esp' ? 'pc' : 'esp'] + ': chuyển Bluetooth sang ' + LOW[c] + ' để nghe'
    : 'Voombox chưa nối Bluetooth với ' + LOW[c];
  document.querySelectorAll('.vbneed, #vbChips button').forEach((b) => { b.disabled = !ok; });
  const playing = !!(st && st.mu);
  const finding = !playing && asked && Date.now() - askedAt < 30000;
  $('vbNow').classList.toggle('playing', playing);
  $('vbTag').textContent = playing ? 'Đang phát' : finding ? 'Đang tìm bài…' : 'Chưa phát';
  $('vbSong').textContent = playing ? (st.title || st.song || 'Nhạc') : finding ? asked : 'Gõ chủ đề hoặc chọn bên dưới';
  if (st && typeof st.vol === 'number' && st.vol >= 0 && Date.now() - volAt > 3000) {
    $('vbVol').value = st.vol; $('vbVolV').textContent = st.vol + '%';
  }
  $('vbMute').classList.toggle('on', !!(st && st.mute));
  $('vbNext').hidden = !(playing && topic);
}

function chips() {
  $('vbChips').innerHTML = '';
  IDEAS.forEach((t) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = t;
    b.addEventListener('click', () => play(t));
    $('vbChips').appendChild(b);
  });
}

function send(cmd, extra) {
  const c = current(), p = P[c];
  if (!ready(p)) { toast(NAMES[c] + ' chưa sẵn sàng'); return false; }
  return p.link.send('cmd', JSON.stringify(Object.assign({ cmd }, extra || {})));
}
// a topic: the server picks one of the first results at random (another one each time)
function play(q) {
  q = (q || '').trim();
  if (!q) { toast('Gõ chủ đề trước đã'); return; }
  if (!send('play', { q: 'yt:' + q })) return;
  asked = q; askedAt = Date.now(); topic = q;
  $('vbQ').value = ''; $('vbRes').hidden = true; toast('Đang tìm: ' + q + ' 🎵'); draw();
}
// one video from the list
function playVideo(id, title) {
  if (!send('play', { q: 'ytid:' + id })) return;
  asked = title; askedAt = Date.now();
  toast('Phát: ' + title); draw();
}
// several videos for a topic: the player asks the music server and answers on the "scene" leaf
function search(q) {
  q = (q || '').trim();
  if (!q) { toast('Gõ chủ đề trước đã'); return; }
  const c = current();
  if (!send('search', { q })) return;
  searching = q; topic = q;
  const box = $('vbRes'); box.hidden = false;
  box.innerHTML = '<div class="vbhint">Đang tìm "' + q.replace(/[<&"]/g, '') + '"…' +
    (c === 'esp' && P.esp.st && P.esp.st.mu ? ' (mạch ESP32 dừng bài đang phát để tìm)' : '') + '</div>';
  clearTimeout(search.t);
  search.t = setTimeout(() => { if (searching) { box.innerHTML = '<div class="vbhint">Không nhận được kết quả, thử lại nhé.</div>'; searching = ''; } }, 45000);
}
const mmss = (d) => d >= 3600 ? Math.floor(d / 3600) + ' giờ ' + Math.round(d % 3600 / 60) + ' ph' : Math.round(d / 60) + ' phút';
function results(r) {
  searching = ''; clearTimeout(search.t);
  const box = $('vbRes'); box.hidden = false; box.innerHTML = '';
  if (!r.res.length) { box.innerHTML = '<div class="vbhint">Không thấy bài nào cho "' + String(r.q || '').replace(/[<&"]/g, '') + '".</div>'; return; }
  r.res.forEach((v) => {
    if (!/^[A-Za-z0-9_-]{11}$/.test(v.id || '')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'vbneed';
    const t = document.createElement('span'); t.textContent = '▶ ' + (v.t || v.id);
    const d = document.createElement('small'); d.textContent = v.d ? mmss(v.d) : '';
    b.append(t, d);
    b.addEventListener('click', () => playVideo(v.id, v.t || ''));
    box.appendChild(b);
  });
}

function open1(name, key) {
  const p = { link: null, online: null, st: null, heard: false, brokerAt: 0 };
  p.link = new ML.Link(key, (leaf, payload) => {
    p.heard = true;
    if (leaf === 'status') p.online = payload === 'online';
    else if (leaf === 'state') { try { p.st = JSON.parse(payload); p.online = true; } catch (e) {} }
    else if (leaf === 'scene' && P[current()] === p) { try { const r = JSON.parse(payload); if (Array.isArray(r.res)) results(r); } catch (e) {} }
    draw();
  }, (state) => {
    if (state === 'ready') p.brokerAt = Date.now();
    if (state === 'ready' && p.link.mq) p.link.mq.publish(p.link.k.base + 'hello', '1');  // the state, now
    else if (state !== 'ready') p.online = null;
    draw();
  });
  P[name] = p;
  p.link.open();
}
function connect(key) {
  open1('esp', key);
  open1('pc', pcKey(key));
  show(true); draw();
}
function closeAll() { Object.keys(P).forEach((n) => { P[n].link.close(); delete P[n]; }); }
function show(main) { $('vbSetup').hidden = main; $('vbMain').hidden = !main; }

$('vbSave').addEventListener('click', () => {
  const k = ML.normKey($('vbKey').value);
  if (!ML.KEY_RE.test(k)) { toast('Mã gồm 12 chữ và số'); return; }
  $('vbKey').value = ''; set(KEY, k); closeAll(); connect(k);
});
$('vbForget').addEventListener('click', () => {
  if (!confirm('Bỏ mã Loa Voombox khỏi trình duyệt này?')) return;
  closeAll(); set(KEY, null); show(false);
});
document.querySelectorAll('#vbSrc button').forEach((b) => b.addEventListener('click', () => {
  src = b.dataset.s; set(SRC, src); draw();
}));
$('vbForm').addEventListener('submit', (e) => { e.preventDefault(); play($('vbQ').value); });
$('vbFind').addEventListener('click', () => search($('vbQ').value));
$('vbNext').addEventListener('click', () => { if (topic) play(topic); });
$('vbStop').addEventListener('click', () => { if (send('stop')) { asked = ''; toast('Đã dừng nhạc ⏹'); } });
const vol = $('vbVol');
vol.addEventListener('input', () => { $('vbVolV').textContent = vol.value + '%'; volAt = Date.now(); });
vol.addEventListener('change', () => { volAt = Date.now(); if (send('volume', { v: +vol.value })) toast('Âm lượng ' + vol.value + '%'); });
$('vbMute').addEventListener('click', () => {
  const on = !$('vbMute').classList.contains('on');
  if (send('mute', { v: on ? 1 : 0 })) { $('vbMute').classList.toggle('on', on); toast(on ? 'Đã tắt tiếng' : 'Đã bật tiếng'); }
});

// the card's earlier versions kept a list of keys (mochiLoaKeys): the board's key is the one to keep,
// the PC's own key no longer exists. Try each; the first that answers as the board wins.
function migrate(list) {
  const tries = list.filter((k) => ML.KEY_RE.test(k));
  set('mochiLoaKeys', null); set('mochiLoaPick', null);
  if (!tries.length) { show(false); return; }
  if (tries.length === 1) { set(KEY, tries[0]); connect(tries[0]); return; }
  show(false);
  $('vbSub').textContent = 'Đang tìm mạch ESP32…';
  const probes = tries.map((k) => {
    const l = new ML.Link(k, (leaf, payload) => {
      if (leaf !== 'state' || get(KEY, '')) return;
      try { if (!/máy tính/i.test(JSON.parse(payload).nm || '')) { set(KEY, k); probes.forEach((x) => x.close()); connect(k); } } catch (e) {}
    }, (state) => { if (state === 'ready' && l.mq) l.mq.publish(l.k.base + 'hello', '1'); });
    l.open();
    return l;
  });
  setTimeout(() => probes.forEach((x) => x.close()), 30000);
}

src = get(SRC, '') || null;
if (src && !NAMES[src]) src = null;
chips();
setInterval(draw, 5000);
const key = get(KEY, '');
let old = [];
try { old = JSON.parse(get('mochiLoaKeys', '[]')) || []; } catch (e) {}
if (ML.KEY_RE.test(key)) { set('mochiLoaKeys', null); connect(key); }
else if (old.length) migrate(old);
else show(false);
})();
