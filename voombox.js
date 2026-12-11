// Mochi AI Lab: the "Loa Voombox" card on the home page. The Bluetooth speaker is played by whichever
// player holds it now: a PC running mochi_loa (mochi_loa/mochi_loa.py) or the ESP32 bridge board
// (bt_wifi_bridge_a2dp, loa_remote.cc). Each joins the broker like a Mochi with its own 12-letter key
// (localStorage mochiLoaKeys, a JSON array) and the same sealed link (mochi-link.js).
//   state  {"sid","type":"speaker","nm","vol","mute","conn","mu","song","title"}
//   cmd    play {q} (first YouTube video for the topic), stop, volume {v}, mute {v}
//   hello  plain: asks the player for its state now (the broker does not keep it reliably)
// Commands go to the player the Voombox is connected to; if none is, to the one picked last.
(function () {
const $ = (id) => document.getElementById(id);
const ML = window.MochiLink;
const KEYS = 'mochiLoaKeys', OLD_KEY = 'mochiLoaKey', PICK = 'mochiLoaPick';
const IDEAS = ['Nhạc lofi thư giãn', 'Nhạc piano nhẹ nhàng', 'Nhạc Trịnh', 'Nhạc trẻ hay nhất', 'Nhạc không lời ngủ ngon'];
if (!ML || !$('vbCard')) return;
const spk = [];  // {key, link, online, st}
let pick = 0, volAt = 0, askedAt = 0, asked = '';

const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
function toast(t) {
  const el = $('toast'); if (!el) return;
  el.textContent = t; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2000);
}
const ready = (s) => !!(s && s.link && s.link.ready && s.online);
const label = (s, i) => (s.st && s.st.nm) || 'Loa ' + (i + 1);
function saveKeys() { set(KEYS, JSON.stringify(spk.map((s) => s.key))); }

// the player that has the Voombox, else the one picked
function active() {
  const i = spk.findIndex((s) => ready(s) && s.st && s.st.conn);
  if (i >= 0) return i;
  return Math.min(pick, spk.length - 1);
}

function drawList() {
  const box = $('vbSpk'); box.innerHTML = '';
  if (spk.length < 2) return;
  const a = active();
  spk.forEach((s, i) => {
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'vbchip' + (i === a ? ' on' : '');
    const dot = !ready(s) ? 'off' : s.st && s.st.conn ? 'ok' : 'idle';
    const d = document.createElement('i'); d.className = dot; b.appendChild(d);
    b.appendChild(document.createTextNode(label(s, i)));
    b.title = !ready(s) ? 'Đang tắt' : s.st && s.st.conn ? 'Đang giữ Voombox' : 'Bật, chưa nối Voombox';
    b.addEventListener('click', () => { pick = i; set(PICK, String(i)); draw(); });
    box.appendChild(b);
  });
}

function draw() {
  if (!spk.length) return;
  drawList();
  const a = active(), s = spk[a], st = s.st, ok = ready(s);
  $('vbName').textContent = label(s, a);
  $('vbSub').textContent = s.online === false ? 'Đang tắt'
    : !ok ? 'Đang kết nối…'
    : st && st.conn ? 'Đang giữ loa Voombox' : 'Chưa nối Bluetooth với Voombox';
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
  const s = spk[active()];
  if (!ready(s)) { toast('Loa này đang tắt'); return false; }
  return s.link.send('cmd', JSON.stringify(Object.assign({ cmd }, extra || {})));
}
function play(q) {
  q = (q || '').trim();
  if (!q) { toast('Gõ chủ đề trước đã'); return; }
  if (!send('play', { q: 'yt:' + q })) return;
  asked = q; askedAt = Date.now();
  $('vbQ').value = ''; toast('Loa tìm: ' + q + ' 🎵'); draw();
}

function connect(key) {
  const s = { key, link: null, online: null, st: null };
  s.link = new ML.Link(key, (leaf, payload) => {
    if (leaf === 'status') s.online = payload === 'online';
    else if (leaf === 'state') { try { s.st = JSON.parse(payload); s.online = true; } catch (e) {} }
    draw();
  }, (state) => {
    if (state === 'ready' && s.link.mq) s.link.mq.publish(s.link.k.base + 'hello', '1');  // the state, now
    else if (state !== 'ready') s.online = null;
    draw();
  });
  spk.push(s);
  s.link.open();
}

function show(main) { $('vbSetup').hidden = main; $('vbMain').hidden = !main; $('vbCancel').hidden = !spk.length; }

$('vbSave').addEventListener('click', () => {
  const k = ML.normKey($('vbKey').value);
  if (!ML.KEY_RE.test(k)) { toast('Mã gồm 12 chữ và số'); return; }
  if (spk.some((s) => s.key === k)) { toast('Loa này đã có rồi'); return; }
  $('vbKey').value = ''; connect(k); saveKeys();
  pick = spk.length - 1; set(PICK, String(pick)); show(true); draw();
});
$('vbAdd').addEventListener('click', () => show(false));
$('vbCancel').addEventListener('click', () => show(true));
$('vbForget').addEventListener('click', () => {
  const i = active(), s = spk[i];
  if (!confirm('Bỏ "' + label(s, i) + '" khỏi trình duyệt này?')) return;
  s.link.close(); spk.splice(i, 1); saveKeys();
  pick = 0; set(PICK, '0');
  if (spk.length) draw(); else show(false);
});
$('vbForm').addEventListener('submit', (e) => { e.preventDefault(); play($('vbQ').value); });
$('vbStop').addEventListener('click', () => { if (send('stop')) { asked = ''; toast('Đã dừng nhạc ⏹'); } });
const vol = $('vbVol');
vol.addEventListener('input', () => { $('vbVolV').textContent = vol.value + '%'; volAt = Date.now(); });
vol.addEventListener('change', () => { volAt = Date.now(); if (send('volume', { v: +vol.value })) toast('Âm lượng Voombox ' + vol.value + '%'); });
$('vbMute').addEventListener('click', () => {
  const on = !$('vbMute').classList.contains('on');
  if (send('mute', { v: on ? 1 : 0 })) { $('vbMute').classList.toggle('on', on); toast(on ? 'Đã tắt tiếng Voombox' : 'Đã bật tiếng Voombox'); }
});

let keys = [];
try { keys = JSON.parse(get(KEYS, '[]')) || []; } catch (e) {}
const old = get(OLD_KEY, '');
if (ML.KEY_RE.test(old) && !keys.includes(old)) keys.unshift(old);
set(OLD_KEY, null);
keys.filter((k) => ML.KEY_RE.test(k)).forEach(connect);
saveKeys();
pick = Math.min(+get(PICK, '0') || 0, Math.max(0, spk.length - 1));
chips();
setInterval(draw, 5000);
show(spk.length > 0);
draw();
})();
