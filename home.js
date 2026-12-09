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

// ---------- 4" touch screen for a Mochi without a screen of its own (state.hl) ----------
// The live mirror sits on the top half; below it, pages to swipe (finger, or drag with the mouse):
// chat, sound, look, features. Every control sends a command Mochi already knows.
const touch = (() => {
  const BODY_COLORS = ['#fac8d4', '#baecd4', '#fce6ac', '#d6c6f6', '#eeeeee', '#000000'];  // MochiDisplay kBodies
  const BODY_NAMES = ['Hồng', 'Bạc hà', 'Vàng kem', 'Tím', 'Trắng', 'Đen'];
  const FACE_NAMES = ['Mochi ôm giờ', 'Bầu trời', 'Thẻ thông minh', 'Xiên dango', 'Lịch âm', 'Đêm sao',
    'Mochi trèo số', 'Trà sữa', 'Theo mùa', 'Thời tiết'];  // clock_style order (mochi-panel.js)
  const FEATURES = [  // [emoji, label, cmd, extra, toast]; cmd null = link, '' = coming later
    ['🍡', 'Cho ăn', 'feed', { v: 0 }, 'Mochi đang ăn bánh 😋'],
    ['🍓', 'Trái cây', 'feed', { v: 1 }, 'Mochi đang ăn trái cây 😋'],
    ['💗', 'Thả tim', 'pet', null, 'Đã thả tim 💗'],
    ['⏰', 'Xem giờ', 'clock_show', null, 'Mochi hiện giờ 8 giây'],
    ['🍅', 'Pomodoro', 'pomo', { v: 1 }, 'Pomodoro: tập trung 25 phút 🍅'],
    ['😴', 'Ngủ', 'sleep', null, 'Mochi đi ngủ 😴'],
    ['☀️', 'Thức dậy', 'wake', null, 'Đã đánh thức Mochi'],
    ['✉️', 'Nhắn chữ', null, 'tinh-nang.html#chu'],
    ['🎵', 'Nguồn nhạc', '', null, 'Chọn nhạc từ máy tính / điện thoại: sắp có'],
    ['⚙️', 'Cài đặt', null, 'cai-dat.html'],
  ];
  const box = $('touch'), screen = box && box.parentElement;
  let built = false, on = false, dragging = null;

  function build() {
    const btn = (cls, e, t, i) => `<button class="tbtn ${cls}" data-i="${i}"><span>${e}</span>${t}</button>`;
    box.innerHTML = `<div class="tpages" id="tpages">
      <section class="tpage"><h4>Trò chuyện</h4><div class="tgrid two">
        <button class="tbtn talk" data-cmd="talk"><span>🎙️</span>Nói chuyện</button>
        <button class="tbtn stop" data-cmd="abort"><span>✋</span>Ngắt lời</button></div></section>
      <section class="tpage"><h4>Âm thanh &amp; ánh sáng</h4>
        <label class="tslider"><span>🔊</span><input type="range" id="tVol" min="0" max="100" aria-label="Âm lượng loa"><b id="tVolV">–</b></label>
        <label class="tslider"><span>💡</span><input type="range" id="tBright" min="10" max="100" aria-label="Độ sáng"><b id="tBrightV">–</b></label>
        <small style="color:#8f87a0">Kéo thanh để chỉnh, Mochi đổi theo ngay.</small></section>
      <section class="tpage"><h4>Màu Mochi</h4><div class="tswatch" id="tColors">${BODY_COLORS.map((c, i) =>
        `<button data-v="${i}" style="background:${c}" aria-label="${BODY_NAMES[i]}" title="${BODY_NAMES[i]}"></button>`).join('')}</div>
        <h4>Kiểu đồng hồ</h4><div class="tchips" id="tFaces">${FACE_NAMES.map((n, i) => `<button data-v="${i}">${n}</button>`).join('')}</div></section>
      <section class="tpage"><div class="tgrid" style="grid-template-columns:repeat(5,1fr)">${FEATURES.map((f, i) => btn('', f[0], f[1], i)).join('')}</div></section>
    </div><div class="tdots" id="tDots">${'<i></i>'.repeat(4)}</div>`;
    const pages = $('tpages'), dots = [...$('tDots').children];
    const pageW = () => pages.clientWidth || 1;
    const cur = () => Math.round(pages.scrollLeft / pageW());
    const showDots = () => dots.forEach((d, i) => d.classList.toggle('on', i === cur()));
    pages.addEventListener('scroll', showDots, { passive: true });
    dots.forEach((d, i) => d.addEventListener('click', () => pages.scrollTo({ left: i * pageW(), behavior: 'smooth' })));
    showDots();

    // the mouse cannot swipe a scroll box: drag it by hand, then snap to the nearest page
    let down = null, moved = false;
    pages.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.target.closest('input')) return;
      down = { x: e.clientX, left: pages.scrollLeft }; moved = false;
      pages.style.scrollSnapType = 'none';
    });
    window.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      if (Math.abs(dx) > 6) moved = true;
      pages.scrollLeft = down.left - dx;
    });
    window.addEventListener('pointerup', () => {
      if (!down) return;
      down = null; pages.style.scrollSnapType = '';
      pages.scrollTo({ left: cur() * pageW(), behavior: 'smooth' });
    });
    pages.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);

    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.cmd === 'talk') { if (send('talk')) toast('Mochi đang nghe, nói đi 🎙️ (chạm lần nữa để dừng)'); }
      else if (b.dataset.cmd === 'abort') { if (send('abort')) toast('Đã ngắt lời Mochi ✋'); }
      else if (b.parentElement.id === 'tColors') { if (send('color', { v: +b.dataset.v })) toast('Màu Mochi: ' + BODY_NAMES[+b.dataset.v]); }
      else if (b.parentElement.id === 'tFaces') { if (send('clock_style', { v: +b.dataset.v })) toast('Kiểu đồng hồ: ' + FACE_NAMES[+b.dataset.v] + ' (hiện thử 8 giây)'); }
      else if (b.dataset.i != null) {
        const [, , cmd, extra, msg] = FEATURES[+b.dataset.i];
        if (cmd === null) location.href = extra;
        else if (cmd === '') toast(msg);
        else if (send(cmd, extra || undefined)) toast(msg);
      }
    });
    slider('tVol', 'tVolV', 'volume', (v) => 'Âm lượng ' + v + '%');
    slider('tBright', 'tBrightV', 'bright', (v) => 'Độ sáng ' + v + '%');
    built = true;
  }

  // drag: the value follows the finger, Mochi gets it at most every 250 ms and on release
  function slider(id, valId, cmd, label) {
    const el = $(id), val = $(valId);
    let last = 0, timer = null;
    const push = () => { last = Date.now(); send(cmd, { v: +el.value }); };
    el.addEventListener('pointerdown', () => { dragging = id; });
    el.addEventListener('input', () => {
      val.textContent = el.value + '%';
      clearTimeout(timer);
      if (Date.now() - last > 250) push(); else timer = setTimeout(push, 250);
    });
    el.addEventListener('change', () => { clearTimeout(timer); push(); dragging = null; toast(label(el.value)); });
  }

  function update(st) {
    if (!box) return;
    const want = !!(st && st.hl);
    if (want && !built) build();
    if (want !== on) { on = want; box.hidden = !on; screen.classList.toggle('hl', on); }
    if (!on) return;
    const set = (id, valId, v) => {
      if (typeof v !== 'number' || dragging === id) return;
      $(id).value = v; $(valId).textContent = v + '%';
    };
    set('tVol', 'tVolV', st.volume);
    set('tBright', 'tBrightV', st.bright);
    [...$('tColors').children].forEach((b, i) => b.classList.toggle('on', i === (st.color || 0)));
    [...$('tFaces').children].forEach((b, i) => b.classList.toggle('on', i === (st.cstyle != null ? st.cstyle : -1)));
  }

  // a tap on Mochi's face pets it (like the touch pad on Mochi with a screen)
  $('live').addEventListener('click', () => { if (on && send('pet')) toast('Mochi được vuốt ve 💗'); });
  return { update };
})();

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
  if (state) {
    $('qCall').classList.toggle('on', (state.call || 0) > 0);
    $('qTsnd').classList.toggle('on', state.tsnd !== 0);
    if (window.MochiTheme) window.MochiTheme.body(state.color);
  }
  const mood = p && p.on === 1 ? (MOODS[p.m] || MOODS[0])[0] : '';
  if (window.MochiSite) window.MochiSite.status(online, mood);
  $('who').textContent = 'Mochi của bạn · ' + (online === true ? 'đang trực tuyến' : online === false ? 'đang tắt' : 'đang kết nối…');
  document.querySelectorAll('.q[data-cmd]').forEach((b) => { b.disabled = !(link && link.ready && online); });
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
    } else if (leaf === 'scene') {
      try { scr.setScene(JSON.parse(payload)); sceneAt = Date.now(); } catch (e) {}
    }
    render();
  }, (st) => { if (st !== 'ready') { online = null; render(); } });
  link.open();
}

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
  for (const m of all) {
    if (m.k === active) {  // share the page's link: read its messages through a second listener
      m.link = link;
      const orig = link.onMessage;
      link.onMessage = (leaf, payload) => {
        orig(leaf, payload);
        if (leaf === 'status') m.online = payload === 'online';
        else if (leaf === 'state') { try { m.state = JSON.parse(payload); } catch (e) {} }
        draw();
      };
      continue;
    }
    m.link = new ML.Link(m.k, (leaf, payload) => {
      if (leaf === 'status') m.online = payload === 'online';
      else if (leaf === 'state') { try { m.state = JSON.parse(payload); } catch (e) {} }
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
