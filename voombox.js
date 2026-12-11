// Mochi AI Lab: the "Loa Voombox" card on the home page. One code (localStorage mochiLoaKey): the
// ESP32 bridge board's key (bt_wifi_bridge_a2dp, loa_remote.cc). The PC player (mochi_loa/mochi_loa.py)
// joins with the same code backwards (pcKey), so the card reaches both from the one code. Each speaks
// the sealed link of mochi-link.js:
//   state  {"sid","type":"speaker","nm","vol","mute","conn","mu","song","title"}
//   cmd    play {q: "yt:<topic>" (random among the first results) | "ytid:<video id>"}, stop, volume {v},
//          mute {v}, search {q}, pause / resume (state: vid, pos s, pz paused; older players have none) (answer on the "scene" leaf: {"q","res":[{"id","t","d"}]})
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
// like a music player: songs played (by video id) with a cursor, so ⏮ / ⏭ walk back and forth;
// list = the last search results (⏭ goes on down the list), else ⏭ = another song on the topic
let hist = [], cur = -1, list = [], posAt = 0;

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
// the board's Bluetooth switch (firmware with "bt" in its state); off: the Voombox is free for the PC
const btOff = (p) => ready(p) && !!p.st && p.st.bt === 0;

// the player picked, else the one that has the Voombox, else the board
function current() {
  if (src && P[src]) return src;
  return holds(P.pc) && !holds(P.esp) ? 'pc' : 'esp';
}

function drawSrc() {
  const c = current();
  document.querySelectorAll('#vbSrc button[data-s]').forEach((b) => {
    const p = P[b.dataset.s];
    b.classList.toggle('on', b.dataset.s === c);
    b.querySelector('i').className = !ready(p) ? 'off' : holds(p) ? 'ok' : 'idle';
    b.title = !ready(p) ? (p && p.heard ? 'Đang tắt' : 'Chưa thấy trả lời')
      : holds(p) ? 'Đang giữ Voombox' : btOff(p) ? 'Bluetooth của mạch đang tắt' : 'Bật, chưa nối Bluetooth với Voombox';
  });
  const e = P.esp, bt = $('vbBt');
  bt.hidden = !(ready(e) && e.st && 'bt' in e.st);
  if (!bt.hidden) {
    bt.textContent = btOff(e) ? '⚪ Bật Bluetooth mạch' : '🔵 Tắt Bluetooth mạch';
    bt.title = btOff(e) ? 'Mạch nối lại Voombox' : 'Mạch nhả Voombox để máy tính nối vào';
  }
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
    : c === 'esp' && btOff(p) ? 'Bluetooth của mạch đang tắt: bấm "Bật Bluetooth mạch" để loa nối lại'
    : c === 'pc' && holds(other) && 'bt' in other.st ? 'Voombox đang nối với mạch ESP32: bấm "Tắt Bluetooth mạch", rồi nối Voombox trong Bluetooth của máy tính'
    : holds(other) ? 'Voombox đang nối với ' + LOW[c === 'esp' ? 'pc' : 'esp'] + ': chuyển Bluetooth sang ' + LOW[c] + ' để nghe'
    : c === 'pc' && btOff(other) ? 'Loa đang rảnh: trên máy tính vào Bluetooth → Voombox-outdoor → Kết nối'
    : 'Voombox chưa nối Bluetooth với ' + LOW[c];
  document.querySelectorAll('.vbneed, #vbChips button').forEach((b) => { b.disabled = !ok; });
  const playing = !!(st && st.mu);
  const finding = !playing && asked && Date.now() - askedAt < 30000;
  const paused = !playing && !!(st && st.pz);
  $('vbNow').classList.toggle('playing', playing);
  $('vbTag').textContent = playing ? 'Đang phát' + (st.vid ? ' · ' + clock(pos(st)) : '') : paused ? 'Tạm dừng · ' + clock(st.pos || 0)
    : finding ? 'Đang tìm bài…' : 'Chưa phát';
  $('vbSong').textContent = playing || paused ? (st.title || st.song || 'Nhạc') : finding ? asked : 'Gõ chủ đề hoặc chọn bên dưới';
  $('vbPlay').textContent = playing ? '⏸' : '▶';
  $('vbPlay').title = playing ? (st.vid ? 'Tạm dừng' : 'Dừng') : paused ? 'Tiếp tục' : 'Phát';
  if (ok) {
    $('vbPrev').disabled = !(cur > 0 || (playing && st.vid && pos(st) > 8));
    $('vbNext').disabled = !(hist[cur + 1] || nextInList() || topic);
    $('vbPlay').disabled = !(playing || paused || topic);
  }
  if (st && typeof st.vol === 'number' && st.vol >= 0 && Date.now() - volAt > 3000) {
    $('vbVol').value = st.vol; $('vbVolV').textContent = st.vol + '%';
  }
  $('vbMute').classList.toggle('on', !!(st && st.mute));
}
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
// seconds into the song now: the player's pos plus the time since that state came
const pos = (st) => (st.pos || 0) + (st.mu ? Math.max(0, (Date.now() - posAt) / 1000) : 0);
setInterval(() => { const c = P[current()]; if (c && c.st && c.st.mu && c.st.vid) draw(); }, 1000);

// a new song in the player's state: the history follows it (as a browser's back / forward)
function track(st) {
  const v = st && (st.mu || st.pz) ? st.vid : '';
  if (!v) return;
  const t = st.title || st.song || '';
  if (hist[cur] && hist[cur].id === v) { hist[cur].t = t || hist[cur].t; return; }
  if (hist[cur - 1] && hist[cur - 1].id === v) { cur--; return; }
  if (hist[cur + 1] && hist[cur + 1].id === v) { cur++; return; }
  hist = hist.slice(Math.max(0, cur - 18), cur + 1).concat({ id: v, t });
  cur = hist.length - 1;
}
function nextInList() {
  const v = hist[cur] && hist[cur].id, i = list.findIndex((x) => x.id === v);
  return i >= 0 ? list[i + 1] : null;
}
function prev() {
  const c = P[current()], st = c && c.st;
  if (st && st.mu && st.vid && pos(st) > 8) { playVideo(st.vid, st.title || ''); return; }  // back to its start
  const h = hist[cur - 1];
  if (h) playVideo(h.id, h.t);
}
function next() {
  const h = hist[cur + 1] || nextInList();
  if (h) playVideo(h.id, h.t);
  else if (topic) play(topic);
}
function playPause() {
  const c = P[current()], st = c && c.st;
  if (st && st.mu) {
    if (st.vid) { if (send('pause')) toast('Tạm dừng ⏸'); }  // the player remembers where it was
    else if (send('stop')) { asked = ''; toast('Đã dừng nhạc'); }  // older player: no pause
  } else if (st && st.pz) { if (send('resume')) { asked = st.title || ''; askedAt = Date.now(); toast('Tiếp tục ▶'); } }
  else if (topic) play(topic);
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
  asked = q; askedAt = Date.now(); topic = q; list = [];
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
  list = r.res.filter((v) => /^[A-Za-z0-9_-]{11}$/.test(v.id || '')).map((v) => ({ id: v.id, t: v.t || '' }));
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
    else if (leaf === 'state') { try { p.st = JSON.parse(payload); p.online = true; if (P[current()] === p) { posAt = Date.now(); track(p.st); } } catch (e) {} }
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
document.querySelectorAll('#vbSrc button[data-s]').forEach((b) => b.addEventListener('click', () => {
  src = b.dataset.s; set(SRC, src); hist = []; cur = -1; draw();
}));
$('vbBt').addEventListener('click', () => {
  const e = P.esp;
  if (!ready(e)) { toast(NAMES.esp + ' chưa sẵn sàng'); return; }
  const on = btOff(e);
  if (!on && e.st.mu && !confirm('Mạch đang phát nhạc. Tắt Bluetooth sẽ dừng nhạc, tiếp tục?')) return;
  e.link.send('cmd', JSON.stringify({ cmd: 'bt', v: on ? 1 : 0 }));
  toast(on ? 'Đang bật Bluetooth mạch, loa sẽ tự nối lại' : 'Đã tắt Bluetooth mạch: loa rảnh cho máy tính');
});
$('vbForm').addEventListener('submit', (e) => { e.preventDefault(); play($('vbQ').value); });
$('vbFind').addEventListener('click', () => search($('vbQ').value));
$('vbPrev').addEventListener('click', prev);
$('vbPlay').addEventListener('click', playPause);
$('vbNext').addEventListener('click', next);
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
