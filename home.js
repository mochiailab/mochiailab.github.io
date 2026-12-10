// Mochi AI Lab: the home page. With the key saved on this browser it connects to Mochi (the
// sealed link, mochi-link.js), mirrors its screen live (mochi-screen.js, "scene" topic), shows
// the pet's mood and needs, and runs the quick actions. Without a key it shows how to pair.
(function () {
const $ = (id) => document.getElementById(id);
const ML = window.MochiLink;
const MOODS = [['🙂', 'Mochi đang ổn'], ['🥺', 'Mochi đang đói'], ['😪', 'Mochi mệt rồi'],
  ['💬', 'Mochi cần tâm sự'], ['😢', 'Mochi đang buồn'], ['🤩', 'Mochi vui lắm']];
let link = null, state = null, online = null, askedScene = false, sceneAt = 0;

function toast(t) {
  const el = $('toast'); el.textContent = t; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2000);
}
const h = new Date().getHours();
$('greet').textContent = h < 11 ? '☀️ Chào buổi sáng' : h < 14 ? '🍱 Chào buổi trưa' : h < 18 ? '🌤️ Chào buổi chiều' : '🌙 Chào buổi tối';

const scr = new MochiScreen($('live'));
const radar = window.MochiRadar ? new window.MochiRadar($('radarScope')) : null;
const room = window.MochiRoomMap ? new window.MochiRoomMap($('roomMap'), { onChange: (m) => roomPush(m) }) : null;
// the room map's layout is kept on Mochi Lab (state.rm): every phone shows the same map
let roomGot = '', roomTimer = 0;
function roomPush(m) {  // a change made on this phone (drag, rename, room size) becomes the shared map
  clearTimeout(roomTimer);
  roomTimer = setTimeout(() => { roomTimer = 0; if (state && state.lab) send('room_map', { m }); }, 500);
}
function roomSync(st) {  // Mochi Lab's map wins once a Mochi has been placed on it (an empty one would wipe this phone's)
  if (!room || roomTimer || !st.rm) return;
  const placed = Object.keys(st.rm.pos || {}).length > 0 || Object.keys(st.rm.names || {}).length > 0;
  const j = JSON.stringify(st.rm);
  if (placed && j !== roomGot && room.load(st.rm)) { roomGot = j; $('roomW').value = room.w; $('roomH').value = room.h; }
}
if (radar && room) radar.map = room;  // the round radar points where the room map puts the person

// ---------- phone-style touch screen for a Mochi without a screen of its own (state.hl, phone.js) ----------
const touch = window.MochiPhone ? window.MochiPhone.create({ box: $('touch'), screen: $('touch').parentElement, canvas: $('live'),
  send: (cmd, extra) => send(cmd, extra), toast }) : { update() {}, scene() {} };

function render() {
  const p = state && state.pet;
  if (p && p.on === 1) {
    const [e, txt] = MOODS[p.m] || MOODS[0];
    $('moodE').textContent = e; $('moodT').textContent = txt;
    const a = p.ate;
    $('moodS').textContent = a < 0 ? '' : 'Ăn lần cuối: ' + (a < 1 ? 'vừa xong' : a < 60 ? a + ' phút trước' : Math.floor(a / 60) + ' tiếng trước');
    [['f', 'sF'], ['j', 'sJ'], ['t', 'sT'], ['e', 'sE']].forEach(([k, id]) => {
      $(id).querySelector('i').style.width = p[k] + '%'; $(id).querySelector('b').textContent = p[k] + '%';
    });
  } else if (state) { $('moodE').textContent = '💤'; $('moodT').textContent = 'Đang tắt nuôi Mochi'; $('moodS').textContent = 'Bật lại ở trang Tính năng'; }
  const lab = !!(state && state.lab);  // Mochi Lab S3: a bare ESP32-S3 (virtual Mochi + Wi-Fi radar)
  document.body.classList.toggle('lab', lab);
  $('radarCard').hidden = !lab;
  if (lab) { alarmView(state); roomSync(state); }
  if (state) {
    $('qCall').classList.toggle('on', (state.call || 0) > 0);
    $('qTsnd').classList.toggle('on', state.tsnd !== 0);
    if (window.MochiTheme) window.MochiTheme.body(state.color);
  }
  const mood = p && p.on === 1 ? (MOODS[p.m] || MOODS[0])[0] : '';
  if (window.MochiSite) window.MochiSite.status(online, mood);
  $('who').textContent = 'Mochi của bạn · ' + (online === true ? 'đang trực tuyến' : online === false ? 'đang tắt' : 'đang kết nối…');
  document.querySelectorAll('.q[data-cmd], .needlink, .mchips button').forEach((b) => { b.disabled = !(link && link.ready && online); });
  music.state(state);
  renderLive();
}

// The mirror's tag: "TRỰC TIẾP" only while Mochi is online AND its screen keeps arriving (Mochi
// re-sends it at least every 60 s). The broker keeps the last screen after Mochi goes off, so a
// screen alone is not proof that Mochi is on.
function renderLive() {
  const tag = $('liveTag'), box = tag.parentElement;
  const fresh = sceneAt && Date.now() - sceneAt < 90000;
  const live = online === true && fresh;
  const off = online === false || (online === true && sceneAt && !fresh);
  tag.textContent = live ? 'TRỰC TIẾP' : off ? 'NGOẠI TUYẾN' : sceneAt ? 'ĐANG KẾT NỐI' : 'Mô phỏng';
  tag.classList.toggle('on', live);
  tag.classList.toggle('off', !!off);
  box.classList.toggle('offline', !!off);
}
setInterval(renderLive, 5000);

function connect(key) {
  link = new ML.Link(key, (leaf, payload) => {
    if (leaf === 'status') online = payload === 'online';
    else if (leaf === 'state') {
      try { state = JSON.parse(payload); scr.setState(state); touch.update(state); } catch (e) {}
      if (!askedScene && link.ready) { askedScene = true; link.send('cmd', JSON.stringify({ cmd: 'scene' })); }  // the screen, now
    } else if (leaf === 'radar') {
      try { const r = JSON.parse(payload); if (room) room.feed(r); if (radar) radar.feed(r); radarText(r); } catch (e) {}
    } else if (leaf === 'scene') {
      try { const sc = JSON.parse(payload); scr.setScene(sc); touch.scene(sc); music.scene(sc); sceneAt = Date.now(); } catch (e) {}
    }
    render();
  }, (st) => { if (st !== 'ready') { online = null; render(); } });
  link.open();
}

// ---------- Mochi Lab's radar: it sends only for 90 s after a page asks, so ask while it is shown ----------
function radarText(r) {
  const st = $('radarState'), sub = $('radarSub');
  if (r.pps < 5) { st.textContent = 'Chưa có sóng router'; st.className = 'rstate'; sub.textContent = 'Mochi Lab cần ở trong Wi-Fi nhà.'; return; }
  if (r.cal) { st.textContent = `Đang học phòng trống… ${r.cal}s`; st.className = 'rstate'; }
  else { st.textContent = r.p ? 'Có người cử động' : 'Phòng yên'; st.className = 'rstate' + (r.p ? ' p' : ''); }
  const nl = (r.l || []).length, nOn = (r.l || []).filter((l) => l.n >= 3).length;
  sub.textContent = `${r.pps} gói/giây · mức ${r.s.toFixed(2)} / ngưỡng ${r.th.toFixed(2)}${r.ok ? '' : ' · chưa hiệu chỉnh'}` +
    (nl ? ` · nghe ${nOn}/${nl} Mochi khác` : '');
  const where = room && !r.cal ? room.describe() : '';
  $('radarWhere').textContent = where ? '📍 ' + where : '';
  zoneButtons(r);
  if (r.zl !== alarmZl) { alarmZl = r.zl || 0; alarmView(); }
}
// "Học từng khu": one button per place of the room map; ✓ = learned, blue = learning now
function zoneButtons(r) {
  const Z = window.MochiRoomZones || [], box = $('zLearn');
  if (!box.children.length) {
    box.innerHTML = Z.map((z, i) => `<button data-z="${i}">${z.e} ${z.n}</button>`).join('');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const z = Z[+b.dataset.z];
      if (send('zone_learn', { v: +b.dataset.z })) toast('Đi lại nhẹ nhàng trong khu ' + z.n + ' 15 giây');
    });
  }
  [...box.children].forEach((b, i) => {
    const lrn = r && r.zi === i;
    b.classList.toggle('ok', !!(r && (r.zl >> i) & 1)); b.classList.toggle('lrn', !!lrn);
    b.textContent = Z[i].e + ' ' + Z[i].n + (lrn ? ' … ' + r.zt + 's' : r && (r.zl >> i) & 1 ? ' ✓' : '');
  });
}
zoneButtons(null);
$('zForget').addEventListener('click', () => {
  if (confirm('Xoá mọi khu Mochi Lab đã học?') && send('zone_learn', { v: -1 })) toast('Đã xoá, học lại từng khu nhé');
});
// alarm switch: state "al" (armed), "am" (zones that set it off, bit z; 0 = whole room),
// "ah" (Mochi Hub set for Telegram); zone chips need the zone learned ("zl" from the radar)
let alarmSt = null, alarmZl = 0;
function alarmView(st) {
  if (st) alarmSt = st;
  st = alarmSt;
  const on = !!(st && st.al), mask = (st && st.am) || 0, row = $('alarmOn').closest('.alarmrow'), Z = window.MochiRoomZones || [];
  $('alarmOn').checked = on; row.classList.toggle('on', on);
  const where = mask ? Z.filter((z, i) => (mask >> i) & 1).map((z) => z.n).join(', ') : 'cả phòng';
  $('alarmSub').textContent = st && st.ah === 0 ? 'Chưa nối Mochi Hub (cài qua cáp USB)' :
    on ? 'Đang bật (' + where + '): có người là nhắn Telegram' : 'Có người vào ' + where + ' thì Mochi Hub nhắn Telegram';
  const box = $('alarmZones');
  if (!box.children.length) {
    box.innerHTML = '<button data-m="all">🏠 Cả phòng</button>' + Z.map((z, i) => `<button data-z="${i}">${z.e} ${z.n}</button>`).join('');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      let m = (alarmSt && alarmSt.am) || 0;
      m = b.dataset.m === 'all' ? 0 : m ^ (1 << +b.dataset.z);
      if (send('alarm', { v: alarmSt && alarmSt.al ? 1 : 0, m })) {
        alarmSt = Object.assign({}, alarmSt, { am: m }); alarmView();
        toast(m ? 'Báo động khi có người ở: ' + Z.filter((z, i) => (m >> i) & 1).map((z) => z.n).join(', ') : 'Báo động cả phòng');
      }
    });
  }
  [...box.children].forEach((b) => {
    if (b.dataset.m === 'all') { b.classList.toggle('on', !mask); return; }
    const i = +b.dataset.z, learned = (alarmZl >> i) & 1;
    b.disabled = !learned; b.title = learned ? '' : 'Học khu này trước (bên dưới bản đồ)';
    b.classList.toggle('on', !!((mask >> i) & 1));
  });
}
$('alarmOn').addEventListener('change', () => {
  const on = $('alarmOn').checked, m = (alarmSt && alarmSt.am) || 0;
  if (send('alarm', { v: on ? 1 : 0, m })) toast(on ? '🚨 Báo động bật sau 60 giây, ra khỏi phòng nhé' : 'Đã tắt báo động');
  else $('alarmOn').checked = !on;
});

// tabs: the round radar or the room map (remembered)
function radarView(v) {
  document.querySelectorAll('.rtabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  $('radarCard').classList.toggle('map', v === 'map');
  $('roomBox').hidden = v !== 'map';
  try { localStorage.setItem('mochiRadarView', v); } catch (e) {}
}
document.querySelectorAll('.rtabs button').forEach((b) => b.addEventListener('click', () => radarView(b.dataset.v)));
radarView(localStorage.getItem('mochiRadarView') === 'map' ? 'map' : 'scope');
if (room) {
  $('roomW').value = room.w; $('roomH').value = room.h;
  const size = () => room.setSize($('roomW').value, $('roomH').value);
  $('roomW').addEventListener('change', size); $('roomH').addEventListener('change', size);
}
$('radarScan').addEventListener('click', () => {
  if (send('radar_scan')) toast('Mochi Lab đang tìm các Mochi trong Wi-Fi nhà (Mochi đang ngủ Wi-Fi có thể mất 1-2 phút)');
});
setInterval(() => {
  if (state && state.lab && link && link.ready && !document.hidden) link.send('cmd', JSON.stringify({ cmd: 'radar' }));
}, 45000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state && state.lab && link && link.ready) link.send('cmd', JSON.stringify({ cmd: 'radar' }));
});
$('radarCal').addEventListener('click', () => {
  if (send('radar_cal')) toast('Ra khỏi phòng hoặc đứng yên: Mochi Lab học phòng trống 10 giây');
});

function send(cmd, extra) {
  if (!link || !link.ready) { toast('Chưa kết nối được Mochi'); return false; }
  return link.send('cmd', JSON.stringify(Object.assign({ cmd }, extra || {})));
}
document.querySelectorAll('.q').forEach((q) => q.addEventListener('click', () => {
  if (q.dataset.href) { location.href = q.dataset.href; return; }
  const extra = q.dataset.v ? { v: +q.dataset.v } : {};
  if (q.dataset.cmd && send(q.dataset.cmd, extra)) toast(q.dataset.t);
  else if (!q.dataset.cmd) toast(q.dataset.t);
}));
$('qCall').addEventListener('click', () => {
  const on = !$('qCall').classList.contains('on');
  if (send('call', { v: on ? 1500 : 0 })) { $('qCall').classList.toggle('on', on); toast(on ? 'Gọi "Mochi ơi!" là Mochi nghe luôn' : 'Đã tắt gọi để trò chuyện'); }
});
$('qTsnd').addEventListener('click', () => {
  const on = !$('qTsnd').classList.contains('on');
  if (send('tsnd', { v: on ? 1 : 0 })) { $('qTsnd').classList.toggle('on', on); toast(on ? 'Đã bật tiếng khi chạm' : 'Đã tắt tiếng khi chạm'); }
});

// ---------- music: Mochi's "play" command ({q: song, "" = stop; u: music server}) ----------
// The song plays on the speaker (through the Wi-Fi bridge when there is one); the screen's music
// mode (scene.mu) says whether a song is playing. Recent songs and the server are shared with phone.js.
const music = (function () {
  const IDEAS = ['Nhạc lofi thư giãn', 'Nhạc piano nhẹ nhàng', 'Nhạc Trịnh', 'Nhạc trẻ hay nhất', 'Nhạc không lời ngủ ngon'];
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let song = '', askedAt = 0, playing = false, volAt = 0;
  function draw() {
    const finding = !playing && song && Date.now() - askedAt < 30000;
    $('mNow').classList.toggle('playing', playing);
    $('mTag').textContent = playing ? 'Đang phát' : finding ? 'Đang tìm bài…' : 'Chưa phát';
    $('mSong').textContent = playing ? (song || 'Nhạc trên Mochi') : finding ? song : 'Gõ tên bài hoặc chọn bài bên dưới';
  }
  function chips() {
    const recent = get('mochiMusicRecent', []).slice(0, 4);
    const list = recent.map((t) => [t, 1]).concat(IDEAS.filter((t) => !recent.includes(t)).map((t) => [t, 0])).slice(0, 8);
    $('mChips').innerHTML = '';
    list.forEach(([t, r]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (r) b.className = 'r';
      b.disabled = !(link && link.ready && online);
      b.addEventListener('click', () => play(t));
      $('mChips').appendChild(b);
    });
  }
  function play(q) {
    q = (q || '').trim();
    if (!q) { toast('Gõ tên bài hát trước đã'); return; }
    const server = get('mochiMusicServer', '');
    // "yt:": the music server plays the first YouTube video for the topic (like a YouTube search)
    if (!send('play', Object.assign({ q: 'yt:' + q }, server ? { u: server } : {}))) return;
    song = q; askedAt = Date.now(); playing = false;
    set('mochiMusicRecent', [q].concat(get('mochiMusicRecent', []).filter((x) => x !== q)).slice(0, 8));
    toast('Mochi tìm bài: ' + q + ' 🎵');
    $('mQ').value = ''; chips(); draw();
  }
  $('mForm').addEventListener('submit', (e) => { e.preventDefault(); play($('mQ').value); });
  $('mStop').addEventListener('click', () => {
    if (!send('play', { q: '' })) return;
    song = ''; askedAt = 0; playing = false; draw(); toast('Đã dừng nhạc ⏹');
  });
  const vol = $('mVol');
  vol.addEventListener('input', () => { $('mVolV').textContent = vol.value + '%'; volAt = Date.now(); });
  vol.addEventListener('change', () => { volAt = Date.now(); if (send('volume', { v: +vol.value })) toast('Âm lượng ' + vol.value + '%'); });
  setInterval(draw, 5000);
  chips(); draw();
  return {
    scene(sc) {
      const now = !!(sc && sc.mu);
      if (now === playing) return;
      playing = now;
      if (!now && Date.now() - askedAt > 30000) song = '';  // the song ended or was stopped on Mochi
      draw();
    },
    state(st) {
      if (!st || typeof st.volume !== 'number' || Date.now() - volAt < 3000) return;  // not while dragging
      vol.value = st.volume; $('mVolV').textContent = st.volume + '%';
    },
  };
})();

// palette commands that act on Mochi
if (window.MochiSite) window.MochiSite.addCommands([
  ['🍡', 'Cho Mochi ăn bánh', 'Mochi', () => send('feed', { v: 0 }) && toast('Mochi đang ăn bánh 😋')],
  ['🍓', 'Cho Mochi ăn trái cây', 'Mochi', () => send('feed', { v: 1 }) && toast('Mochi đang ăn trái cây 😋')],
  ['🥛', 'Cho Mochi uống sữa', 'Mochi', () => send('feed', { v: 2 }) && toast('Mochi đang uống sữa 😋')],
  ['💗', 'Thả tim cho Mochi', 'Mochi', () => send('pet') && toast('Đã thả tim 💗')],
  ['⏰', 'Xem giờ trên Mochi', 'Mochi', () => send('clock_show') && toast('Mochi hiện giờ 8 giây')],
  ['😴', 'Cho Mochi ngủ', 'Mochi', () => send('sleep') && toast('Mochi đi ngủ 😴')],
  ['☀️', 'Đánh thức Mochi', 'Mochi', () => send('wake') && toast('Đã đánh thức Mochi')],
  ['🍅', 'Bắt đầu Pomodoro', 'Mochi', () => send('pomo', { v: 1 }) && toast('Pomodoro: tập trung 25 phút 🍅')],
  ['✉️', 'Nhắn chữ lên Mochi', 'Mochi', () => { location.href = 'tinh-nang.html#chu'; }],
  ['⏰', 'Thêm lời nhắc hay báo thức', 'Mochi', () => { location.href = 'tinh-nang.html#alarmCard'; }],
]);

const key = ML.savedCode();
if (document.documentElement.dataset.key === '1' && ML.KEY_RE.test(key)) { connect(key); render(); allMochis(key); }  // (data-key: a key AND developer mode)
else showcase();

// ---------- several Mochis (mochi-link.js list): a tile each + commands to all at once ----------
// The active Mochi uses the page's link; every other one gets its own sealed link (one socket
// each, fine for a handful of Mochis). A tile tap makes that Mochi the active one.
function allMochis(active) {
  const list = ML.list();
  if (list.length < 2) return;
  $('allLabel').hidden = $('allCard').hidden = false;
  const all = list.map((m) => ({ k: m.k, n: m.n, online: null, state: null, link: null }));
  const draw = () => {
    $('allList').innerHTML = all.map((m, i) => {
      const p = m.state && m.state.pet;
      const e = m.online === false ? '💤' : p && p.on === 1 ? (MOODS[p.m] || MOODS[0])[0] : '🙂';
      const sub = m.online === true ? 'Trực tuyến' + (m.state && m.state.mfw ? ' · ' + m.state.mfw : '') : m.online === false ? 'Đang tắt' : 'Đang kết nối…';
      const name = m.n.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      return `<button class="mtile${m.k === active ? ' on' : ''}${m.online === true ? ' online' : ''}" data-i="${i}"><span class="e">${e}</span>` +
        `<div><b>${name}</b><small>${m.k === active ? 'Đang xem · ' : ''}${sub}</small></div><i></i></button>`;
    }).join('');
  };
  // the room map names each Mochi as in this list: by the MAC in its state (firmware 2026.12.11+)
  const appName = (m) => { if (room && m.state && m.state.mac) room.app[m.state.mac] = m.n; };
  if (room) room.appList = all.filter((m) => m.k !== active).map((m) => m.n);
  for (const m of all) {
    if (m.k === active) {  // share the page's link: read its messages through a second listener
      m.link = link;
      const orig = link.onMessage;
      link.onMessage = (leaf, payload) => {
        orig(leaf, payload);
        if (leaf === 'status') m.online = payload === 'online';
        else if (leaf === 'state') { try { m.state = JSON.parse(payload); appName(m); } catch (e) {} }
        draw();
      };
      continue;
    }
    m.link = new ML.Link(m.k, (leaf, payload) => {
      if (leaf === 'status') m.online = payload === 'online';
      else if (leaf === 'state') { try { m.state = JSON.parse(payload); appName(m); } catch (e) {} }
      else return;
      draw();
    }, (st) => {  // Mochi keeps "online" retained: none a few seconds after connecting = it is off
      if (st === 'ready') setTimeout(() => { if (m.online === null) { m.online = false; draw(); } }, 6000);
    });
    m.link.open();
  }
  draw();
  $('allList').addEventListener('click', (e) => {
    const b = e.target.closest('.mtile'); if (!b) return;
    const m = all[+b.dataset.i];
    if (m.k !== active && ML.use(m.k)) location.reload();
  });
  // send to every Mochi that is online and ready; returns how many got it
  const toAll = (leaf, text, only) => all.filter((m) => m.online === true && m.link && m.link.ready && (!only || only(m)))
    .filter((m) => m.link.send(leaf, text)).length;
  const report = (n, ok) => toast(n ? ok + ' (' + n + '/' + all.length + ' Mochi)' : 'Không có Mochi nào đang trực tuyến');
  document.querySelectorAll('[data-all]').forEach((b) => b.addEventListener('click', () => {
    const cmd = { cmd: b.dataset.all };
    if (b.dataset.v) cmd.v = +b.dataset.v;
    report(toAll('cmd', JSON.stringify(cmd)), b.dataset.t);
  }));
  const sendText = () => {
    const t = $('allMsg').value.trim().replace(/\s+/g, ' ');
    if (!t) { $('allMsg').focus(); return; }
    const n = toAll('text', JSON.stringify({ m: 'mochi', t, s: 15 }));
    report(n, 'Đã gửi');
    if (n) $('allMsg').value = '';
  };
  $('allSend').addEventListener('click', sendText);
  $('allMsg').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendText(); });
  // update only the Mochis older than the version the flasher serves for their board
  $('allUpd').addEventListener('click', async () => {
    const latest = {};
    for (const hw of ['c3', 's3']) {
      try { latest[hw] = (await (await fetch('manifest-' + hw + '.json', { cache: 'no-store' })).json()).version; } catch (e) {}
    }
    const older = (m) => { const v = latest[(m.state && m.state.hw) || 'c3']; return !!(v && m.state && m.state.updater && ML.cmpVersion(m.state.mfw, v) < 0); };  // (no updater: USB only)
    const want = all.filter((m) => m.online === true && older(m));
    if (!want.length) { toast('Các Mochi đang trực tuyến đều đã là bản mới nhất ✓'); return; }
    if (!confirm('Cập nhật ' + want.map((m) => m.n).join(', ') + ' lên bản mới qua Wi-Fi? Mỗi Mochi mất khoảng 1 phút.')) return;
    report(toAll('cmd', JSON.stringify({ cmd: 'update' }), older), 'Bắt đầu cập nhật');
  });
}

// No key on this browser: the page is a showcase (the .intro parts, see theme.js). The mirror plays
// a few scenes of what Mochi does, like the S3 page's preview.
function showcase() {
  if (window.MochiSite) window.MochiSite.status('nokey');
  const now = () => (Date.now() - new Date().getTimezoneOffset() * 60000) / 1000;  // local time, read as UTC
  scr.setState({ wx: { t: 27, c: 2, day: 1, mn: 23, mx: 31, h: 72 } });
  const SCENES = [
    () => ({ f: 0, b: 0, s: 0 }),
    () => ({ f: 1, b: 1, s: 2, sub: 'Chào bạn! Mình là Mochi nè.' }),
    () => ({ f: 0, b: 0, s: 0, ck: 7, cb: 0, now: now() }),
    () => ({ f: 2, b: 3, s: 0 }),
    () => ({ f: 0, b: 0, s: 0, ck: 9, cb: 0, now: now() }),
    () => ({ f: 9, b: 2, s: 0 }),
  ];
  let i = 0;
  const next = () => { if (!link) scr.setScene(SCENES[i++ % SCENES.length]()); };
  next(); setInterval(next, 4000);
}
})();
