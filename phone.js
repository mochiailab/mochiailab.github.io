// Mochi AI Lab: the phone-style touch screen for a Mochi without a screen of its own (state.hl).
// A portrait phone with a home screen and four apps: Mochi, Nhạc (music), Nhà (Home Assistant) and
// Cài đặt (settings). Every Mochi control sends a command Mochi already knows; Home Assistant is
// reached straight from this browser over its WebSocket API with a token kept only in this browser.
//
// Bluetooth (Settings app) talks to the Bluetooth bridge through Mochi. The bridge firmware that
// answers is not out yet; the page is ready for this protocol:
//   state.bt = { on: 0|1, dev: { n: name, m: "aa:bb:..", c: 0|1 connected }, scan: [{ n, m, r: rssi }], busy: 0|1 }
//   cmd bt { op: "on" | "off" | "scan" | "connect" | "disconnect", m?: mac }
(function () {
const BODY_COLORS = ['#fac8d4', '#baecd4', '#fce6ac', '#d6c6f6', '#eeeeee', '#000000'];  // MochiDisplay kBodies
const BODY_NAMES = ['Hồng', 'Bạc hà', 'Vàng kem', 'Tím', 'Trắng', 'Đen'];
const FACE_NAMES = ['Mochi ôm giờ', 'Bầu trời', 'Thẻ thông minh', 'Xiên dango', 'Lịch âm', 'Đêm sao',
  'Mochi trèo số', 'Trà sữa', 'Theo mùa', 'Thời tiết'];  // clock_style order (mochi-panel.js)
const MUSIC_IDEAS = ['Nhạc lofi thư giãn', 'Nhạc piano nhẹ nhàng', 'Nhạc thiếu nhi', 'Nhạc Trịnh', 'Nhạc trẻ hay nhất', 'Nhạc không lời ngủ ngon'];
const HA_DOMAINS = {  // domain: [tab name, icon on, icon off, toggles?]
  light: ['Đèn', '💡', '💡', true], switch: ['Công tắc', '🔌', '🔌', true], fan: ['Quạt', '🌀', '🌀', true],
  cover: ['Rèm', '🪟', '🪟', true], input_boolean: ['Công tắc', '🔘', '🔘', true], climate: ['Điều hòa', '❄️', '❄️', false],
  media_player: ['Loa, TV', '📺', '📺', true], scene: ['Cảnh', '🎬', '🎬', false], script: ['Cảnh', '📜', '📜', false],
};
const DEMO = [  // Nhà app sample devices, shown until Home Assistant is set up
  ['light.phong_khach', 'Đèn phòng khách', 'on', { brightness: 200 }], ['light.phong_ngu', 'Đèn phòng ngủ', 'off'],
  ['light.bep', 'Đèn bếp', 'on', { brightness: 255 }], ['fan.quat_tran', 'Quạt trần', 'off'],
  ['switch.binh_nong_lanh', 'Bình nóng lạnh', 'off'], ['switch.o_cam_tivi', 'Ổ cắm TV', 'on'],
  ['cover.rem_phong_khach', 'Rèm phòng khách', 'open'], ['climate.dieu_hoa', 'Điều hòa phòng ngủ', 'cool', { temperature: 26 }],
  ['scene.di_ngu', 'Đi ngủ', 'scening'], ['scene.ve_nha', 'Về nhà', 'scening'],
].map(([id, name, st, attr]) => ({ entity_id: id, state: st, attributes: Object.assign({ friendly_name: name }, attr || {}) }));

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};

function create({ box, screen, canvas, send, toast }) {
  let built = false, on = false, st = null, scene = null, view = 'home', sub = null, dragging = null;
  let canvasHome = null;  // where the canvas lives when the phone is off
  const $ = (sel) => box.querySelector(sel);
  const $$ = (sel) => [...box.querySelectorAll(sel)];

  // ---------- frame: status bar, views, home bar ----------
  function build() {
    box.innerHTML = `<div class="phone" id="phone"><i class="pwall"></i>
      <div class="pstatus"><b id="pTime">--:--</b><span class="pnotch"></span><span id="pIcons"><i class="pdot" id="pDot"></i>📶 <span id="pVolIc">🔊</span></span></div>
      <div class="pviews">
        <div class="pview home on" data-view="home">
          <div class="pwidget"><div class="pface" id="pFaceHome"></div><div class="pwtext"><b id="pWho">Mochi</b><small id="pMood">Chạm vào mặt để vuốt ve</small></div></div>
          <div class="papps">
            ${icon('mochi', '🐱', 'Mochi', 'g1')}${icon('music', '🎵', 'Nhạc', 'g2')}${icon('home', '🏠', 'Nhà', 'g3')}${icon('settings', '⚙️', 'Cài đặt', 'g4')}
            ${icon('act:clock_show', '⏰', 'Xem giờ', 'g5')}${icon('act:pomo', '🍅', 'Pomodoro', 'g6')}${icon('link:tinh-nang.html#chu', '✉️', 'Nhắn chữ', 'g7')}${icon('link:giao-dien.html', '🎨', 'Giao diện', 'g8')}
          </div>
          <div class="pdock">${icon('mochi', '🐱', '', 'g1')}${icon('music', '🎵', '', 'g2')}${icon('home', '🏠', '', 'g3')}${icon('settings', '⚙️', '', 'g4')}</div>
        </div>
        <div class="pview" data-view="mochi">${head('Mochi')}<div class="pbody">
          <div class="pface big" id="pFaceApp"></div>
          <div class="prow two"><button class="pbig talk" data-cmd="talk"><span>🎙️</span>Nói chuyện</button><button class="pbig stop" data-cmd="abort"><span>✋</span>Ngắt lời</button></div>
          <div class="pcard">${slider('vol', '🔊', 0, 100, 'Âm lượng loa')}${slider('bright', '💡', 10, 100, 'Độ sáng')}</div>
          <div class="pcard"><h5>Chăm Mochi</h5><div class="pgrid">
            ${act('feed', '🍡', 'Cho ăn', 0)}${act('feed', '🍓', 'Trái cây', 1)}${act('feed', '🥛', 'Uống sữa', 2)}${act('pet', '💗', 'Thả tim')}
            ${act('sleep', '😴', 'Ngủ')}${act('wake', '☀️', 'Thức dậy')}${act('clock_show', '⏰', 'Xem giờ')}${act('pomo', '🍅', 'Pomodoro', 1)}</div></div>
          <div class="pcard"><h5>Màu Mochi</h5><div class="pswatch" id="pColors">${BODY_COLORS.map((c, i) =>
            `<button data-v="${i}" style="background:${c}" aria-label="${BODY_NAMES[i]}" title="${BODY_NAMES[i]}"></button>`).join('')}</div>
            <h5>Kiểu đồng hồ</h5><div class="pchips" id="pFaces">${FACE_NAMES.map((n, i) => `<button data-v="${i}">${n}</button>`).join('')}</div></div>
        </div></div>
        <div class="pview" data-view="music">${head('Nhạc')}<div class="pbody">
          <div class="pnow" id="pNow"><div class="pdisc">🎵</div><div><small id="pNowTag">Chưa phát</small><b id="pNowSong">Chọn một bài bên dưới</b></div></div>
          <div class="prow"><button class="pbtn" id="pStop">⏹ Dừng nhạc</button></div>
          <form class="psearch" id="pMusicForm"><input id="pMusicQ" placeholder="Tên bài hát, ca sĩ…" maxlength="80" autocomplete="off"><button class="pbtn pri">▶ Phát</button></form>
          <div class="pcard"><h5>Gợi ý</h5><div class="pchips wrap" id="pIdeas">${MUSIC_IDEAS.map((m) => `<button>${esc(m)}</button>`).join('')}</div></div>
          <div class="pcard"><h5>Nghe gần đây</h5><div class="plist" id="pRecent"></div></div>
          <div class="pcard">${slider('vol2', '🔊', 0, 100, 'Âm lượng loa')}</div>
          <p class="pnote">Mochi lấy nhạc từ máy chủ nhạc trong nhà. Đặt địa chỉ ở <a href="#" data-go="settings:music">Cài đặt › Nhạc</a>, hoặc bảo Mochi "mở nhạc…".</p>
        </div></div>
        <div class="pview" data-view="home2">${head('Nhà')}<div class="pbody">
          <div class="phabar"><span id="pHaState">Chưa kết nối</span><button class="pbtn sm" id="pHaRetry">↻</button></div>
          <div class="pchips" id="pHaTabs"></div>
          <div class="ptiles" id="pHaTiles"></div>
          <div class="pcard pempty" id="pHaSetup"><b>🏠 Nối với Home Assistant</b><p>Nhập địa chỉ và mã truy cập Home Assistant trong Cài đặt để bật tắt đèn, quạt, ổ cắm… ngay tại đây.</p>
            <div class="prow"><button class="pbtn pri" data-go="settings:ha">Mở cài đặt</button><button class="pbtn" id="pHaDemo">Xem thử</button></div></div>
        </div></div>
        <div class="pview" data-view="settings">${head('Cài đặt')}<div class="pbody" id="pSet"></div></div>
      </div>
      <div class="phomebar" id="pHomeBar" title="Về màn hình chính"><i></i></div>
    </div>`;

    canvasHome = { parent: canvas.parentElement, next: canvas.nextSibling };
    $('#pFaceHome').appendChild(canvas);
    box.addEventListener('click', onClick);
    wireSlider('vol', 'volume', (v) => 'Âm lượng ' + v + '%');
    wireSlider('vol2', 'volume', (v) => 'Âm lượng ' + v + '%');
    wireSlider('bright', 'bright', (v) => 'Độ sáng ' + v + '%');
    $('#pMusicForm').addEventListener('submit', (e) => { e.preventDefault(); play($('#pMusicQ').value.trim()); });
    $('#pStop').addEventListener('click', () => { if (send('play', { q: '' })) { toast('Đã dừng nhạc'); setNow('', false); } });
    $('#pIdeas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) play(b.textContent); });
    $('#pHaRetry').addEventListener('click', () => ha.connect(true));
    $('#pHaDemo').addEventListener('click', () => { ha.demo(); });
    // swipe up on the home bar (or tap it) goes home, like a phone
    let y0 = null;
    const bar = $('#pHomeBar');
    bar.addEventListener('pointerdown', (e) => { y0 = e.clientY; });
    bar.addEventListener('pointerup', (e) => { if (y0 != null && y0 - e.clientY >= -4) go('home'); y0 = null; });
    canvas.addEventListener('click', () => { if (on && send('pet')) toast('Mochi được vuốt ve 💗'); });
    renderRecent();
    renderSettings();
    tick(); setInterval(tick, 15000);
    built = true;
  }
  const icon = (app, e, t, g) => `<button class="papp ${g}" data-app="${app}"><span>${e}</span>${t ? `<small>${t}</small>` : ''}</button>`;
  const head = (t) => `<div class="phead"><button class="pback" data-back aria-label="Quay lại">‹</button><b>${t}</b><span></span></div>`;
  const act = (cmd, e, t, v) => `<button class="pact" data-act="${cmd}"${v != null ? ` data-v="${v}"` : ''}><span>${e}</span>${t}</button>`;
  const slider = (id, e, min, max, label) => `<label class="pslider"><span>${e}</span><input type="range" id="p_${id}" min="${min}" max="${max}" aria-label="${label}"><b id="p_${id}V">–</b></label>`;

  function tick() {
    const d = new Date();
    $('#pTime').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const tag = document.getElementById('liveTag');
    $('#pDot').className = 'pdot' + (tag && tag.classList.contains('on') ? ' on' : tag && tag.classList.contains('off') ? ' off' : '');
  }

  // ---------- navigation ----------
  function go(name, subpage) {
    const target = name === 'home' ? 'home' : name === 'homeassist' ? 'home2' : name;
    view = target;
    $$('.pview').forEach((v) => v.classList.toggle('on', v.dataset.view === target));
    $(target === 'mochi' ? '#pFaceApp' : '#pFaceHome').appendChild(canvas);  // one live mirror, moved to where it shows
    if (target === 'settings') { sub = subpage || null; renderSettings(); }
    if (target === 'home2') ha.open();
    const body = $(`.pview[data-view="${target}"] .pbody`);
    if (body) body.scrollTop = 0;
  }

  function onClick(e) {
    const b = e.target.closest('button, a[data-go]');
    if (!b || !box.contains(b)) return;
    if (b.dataset.go) { e.preventDefault(); const [n, s] = b.dataset.go.split(':'); go(n, s); return; }
    if (b.hasAttribute('data-back')) { if (view === 'settings' && sub) { sub = null; renderSettings(); } else go('home'); return; }
    const app = b.dataset.app;
    if (app) {
      if (app.startsWith('act:')) { const c = app.slice(4); if (send(c, c === 'pomo' ? { v: 1 } : undefined)) toast(c === 'pomo' ? 'Pomodoro: tập trung 25 phút 🍅' : 'Mochi hiện giờ 8 giây'); }
      else if (app.startsWith('link:')) location.href = app.slice(5);
      else go(app === 'home' ? 'homeassist' : app);
      return;
    }
    if (b.dataset.cmd === 'talk') { if (send('talk')) toast('Mochi đang nghe, nói đi 🎙️ (chạm lần nữa để dừng)'); return; }
    if (b.dataset.cmd === 'abort') { if (send('abort')) toast('Đã ngắt lời Mochi ✋'); return; }
    if (b.dataset.act) {
      const msgs = { feed: ['Mochi đang ăn bánh 😋', 'Mochi đang ăn trái cây 😋', 'Mochi đang uống sữa 😋'], pet: 'Đã thả tim 💗', sleep: 'Mochi đi ngủ 😴',
        wake: 'Đã đánh thức Mochi', clock_show: 'Mochi hiện giờ 8 giây', pomo: 'Pomodoro: tập trung 25 phút 🍅' };
      const v = b.dataset.v != null ? +b.dataset.v : null;
      if (send(b.dataset.act, v != null ? { v } : undefined)) { const m = msgs[b.dataset.act]; toast(Array.isArray(m) ? m[v] : m); }
      return;
    }
    if (b.parentElement.id === 'pColors') { if (send('color', { v: +b.dataset.v })) toast('Màu Mochi: ' + BODY_NAMES[+b.dataset.v]); return; }
    if (b.parentElement.id === 'pFaces') { if (send('clock_style', { v: +b.dataset.v })) toast('Kiểu đồng hồ: ' + FACE_NAMES[+b.dataset.v] + ' (hiện thử 8 giây)'); return; }
    if (b.dataset.song) { play(b.dataset.song); return; }
    if (b.dataset.ha) { ha.tap(b.dataset.ha); return; }
    if (b.dataset.tab != null) { ha.tab(b.dataset.tab); return; }
    if (b.dataset.set) { sub = b.dataset.set; renderSettings(); return; }
    if (b.dataset.bt) { bt(b.dataset.bt, b.dataset.m); return; }
  }

  // the iOS-style track fills up to the value (phone.css reads --v)
  const paint = (el) => el.style.setProperty('--v', ((el.value - el.min) / (el.max - el.min)) * 100 + '%');

  // drag: the value follows the finger, Mochi gets it at most every 250 ms and on release
  function wireSlider(id, cmd, label) {
    const el = $('#p_' + id), val = $('#p_' + id + 'V');
    let last = 0, timer = null;
    const push = () => { last = Date.now(); send(cmd, { v: +el.value }); };
    paint(el);
    el.addEventListener('pointerdown', () => { dragging = cmd; });
    el.addEventListener('input', () => {
      val.textContent = el.value + '%';
      paint(el);
      clearTimeout(timer);
      if (Date.now() - last > 250) push(); else timer = setTimeout(push, 250);
    });
    el.addEventListener('change', () => { clearTimeout(timer); push(); dragging = null; toast(label(el.value)); });
  }

  // ---------- music: Mochi's "play" command (q = song, u = music server) ----------
  function play(q) {
    if (!q) { toast('Nhập tên bài hát trước đã'); return; }
    const server = store.get('mochiMusicServer', '');
    if (!send('play', Object.assign({ q: 'yt:' + q }, server ? { u: server } : {}))) return;  // first YouTube video for the topic
    toast('Mochi tìm bài: ' + q + ' 🎵');
    setNow(q, true);
    const recent = [q].concat(store.get('mochiMusicRecent', []).filter((x) => x !== q)).slice(0, 8);
    store.set('mochiMusicRecent', recent);
    renderRecent();
    $('#pMusicQ').value = '';
  }
  let nowSong = '';
  function setNow(song, asked) {
    nowSong = song;
    $('#pNowSong').textContent = song || 'Chọn một bài bên dưới';
    $('#pNowTag').textContent = song ? (asked ? 'Đang tìm bài…' : 'Đang phát') : 'Chưa phát';
  }
  function renderRecent() {
    const r = store.get('mochiMusicRecent', []);
    $('#pRecent').innerHTML = r.length ? r.map((s) => `<button data-song="${esc(s)}"><span>🎶</span>${esc(s)}<i>▶</i></button>`).join('')
      : '<small class="pmuted">Chưa có bài nào</small>';
  }

  // ---------- Bluetooth (through Mochi to the bridge) ----------
  function bt(op, mac) {
    const b = st && st.bt;
    if (!b) { toast('Cầu Bluetooth chưa hỗ trợ, cần nạp bản cầu mới'); return; }
    if (op === 'connect' && !confirm('Kết nối loa với thiết bị này?')) return;
    if (send('bt', Object.assign({ op }, mac ? { m: mac } : {}))) {
      toast({ on: 'Đang bật Bluetooth…', off: 'Đã tắt Bluetooth', scan: 'Đang dò thiết bị…', connect: 'Đang kết nối…', disconnect: 'Đã ngắt kết nối' }[op] || '');
    }
  }

  // ---------- settings app ----------
  function renderSettings() {
    const el = $('#pSet'); if (!el) return;
    const title = box.querySelector('.pview[data-view="settings"] .phead b');
    const row = (k, e, t, v) => `<button class="prowbtn" data-set="${k}"><span class="pic ${k}">${e}</span>${t}<small>${v || ''}</small><i>›</i></button>`;
    const b = st && st.bt;
    if (!sub) {
      title.textContent = 'Cài đặt';
      const haUrl = store.get('mochiHaUrl', '');
      el.innerHTML = `<div class="pcard plain">
          ${row('bt', '🔵', 'Bluetooth', b ? (b.on ? (b.dev && b.dev.c ? esc(b.dev.n) : 'Bật') : 'Tắt') : 'Loa của Mochi')}
          ${row('ha', '🏠', 'Home Assistant', haUrl ? 'Đã đặt' : 'Chưa đặt')}
          ${row('music', '🎵', 'Nhạc', store.get('mochiMusicServer', '') ? 'Đã đặt' : 'Mặc định')}
          ${row('sound', '🔊', 'Âm thanh & màn hình', st && typeof st.volume === 'number' ? st.volume + '%' : '')}
        </div><div class="pcard plain">
          <a class="prowbtn" href="cai-dat.html"><span class="pic full">🛠️</span>Cài đặt đầy đủ<small>Wi-Fi, cập nhật</small><i>›</i></a>
          <a class="prowbtn" href="giao-dien.html"><span class="pic ui">🎨</span>Giao diện Mochi<small></small><i>›</i></a>
        </div>`;
      return;
    }
    if (sub === 'bt') {
      title.textContent = 'Bluetooth';
      const ready = !!b;
      const dev = b && b.dev;
      const list = (b && b.scan) || [];
      el.innerHTML = `<div class="pcard plain"><div class="prowbtn static"><span class="pic">🔵</span>Bluetooth
          <label class="pswitch"><input type="checkbox" id="pBtOn" ${!ready || b.on ? 'checked' : ''} ${ready ? '' : 'disabled'}><i></i></label></div></div>
        ${ready ? '' : `<div class="pcard pwarn">Cầu Bluetooth đang chạy bản cũ: loa vẫn nối với Mochi, nhưng chưa dò hay đổi thiết bị được.
          Lần tới cắm cầu ESP32 vào máy tính để nạp bản mới.</div>`}
        <h6>THIẾT BỊ CỦA TÔI</h6><div class="pcard plain">${dev ? `<div class="prowbtn static"><span class="pic">🔊</span>${esc(dev.n || dev.m)}
          <small>${dev.c ? 'Đã kết nối' : 'Chưa kết nối'}</small>${dev.c ? `<button class="pbtn sm" data-bt="disconnect">Ngắt</button>` : `<button class="pbtn sm pri" data-bt="connect" data-m="${esc(dev.m)}">Nối</button>`}</div>`
          : `<div class="prowbtn static"><span class="pic">🔊</span>Loa Bluetooth của Mochi<small>${ready ? 'Chưa có' : 'Đã kết nối'}</small></div>`}</div>
        <h6>THIẾT BỊ KHÁC ${b && b.busy ? '<span class="pspin"></span>' : ''}</h6><div class="pcard plain">
          ${list.length ? list.map((d) => `<button class="prowbtn" data-bt="connect" data-m="${esc(d.m)}"><span class="pic">${d.r > -60 ? '📶' : '📡'}</span>${esc(d.n || d.m)}<small>${esc(d.m)}</small><i>›</i></button>`).join('')
          : `<div class="prowbtn static pmuted">${ready ? 'Bấm "Dò thiết bị" để tìm' : 'Chưa dò được'}</div>`}</div>
        <button class="pbtn pri wide" data-bt="scan" ${ready ? '' : 'disabled'}>🔍 Dò thiết bị</button>
        <p class="pnote">Mỗi lần chỉ nối một thiết bị. Chọn thiết bị trong danh sách để tự kết nối.</p>`;
      const sw = el.querySelector('#pBtOn');
      if (sw) sw.addEventListener('change', () => bt(sw.checked ? 'on' : 'off'));
      return;
    }
    if (sub === 'ha') {
      title.textContent = 'Home Assistant';
      el.innerHTML = `<div class="pcard"><label class="pfield">Địa chỉ<input id="pHaUrl" placeholder="https://nha-cua-ban.duckdns.org:8123" value="${esc(store.get('mochiHaUrl', ''))}" autocomplete="off" spellcheck="false"></label>
          <label class="pfield">Mã truy cập dài hạn<input id="pHaTok" type="password" placeholder="${store.get('mochiHaToken', '') ? 'Đã lưu (để trống nếu giữ nguyên)' : 'eyJhbGciOi…'}" autocomplete="off"></label>
          <div class="prow"><button class="pbtn pri" id="pHaSave">Lưu &amp; kết nối</button><button class="pbtn" id="pHaForget">Xóa</button></div>
          <small id="pHaMsg" class="pmuted"></small></div>
        <p class="pnote">Lấy mã ở Home Assistant: ảnh đại diện › Bảo mật › Mã truy cập dài hạn › Tạo mã.
          Mã chỉ lưu trong trình duyệt này, trang nói chuyện thẳng với Home Assistant của bạn.
          Trang mochiailab dùng https nên Home Assistant cũng cần địa chỉ <b>https</b> (Nabu Casa, DuckDNS…).</p>`;
      el.querySelector('#pHaSave').addEventListener('click', () => {
        const url = el.querySelector('#pHaUrl').value.trim().replace(/\/+$/, '');
        const tok = el.querySelector('#pHaTok').value.trim();
        const bad = ha.checkUrl(url);
        if (bad) { el.querySelector('#pHaMsg').textContent = bad; return; }
        store.set('mochiHaUrl', url);
        if (tok) store.set('mochiHaToken', tok);
        if (!store.get('mochiHaToken', '')) { el.querySelector('#pHaMsg').textContent = 'Cần nhập mã truy cập'; return; }
        el.querySelector('#pHaMsg').textContent = 'Đang kết nối…';
        ha.connect(true, (msg) => { const m = el.querySelector('#pHaMsg'); if (m) m.textContent = msg; });
      });
      el.querySelector('#pHaForget').addEventListener('click', () => {
        localStorage.removeItem('mochiHaUrl'); localStorage.removeItem('mochiHaToken'); ha.close(); renderSettings(); toast('Đã xóa Home Assistant khỏi trình duyệt này');
      });
      return;
    }
    if (sub === 'music') {
      title.textContent = 'Nhạc';
      el.innerHTML = `<div class="pcard"><label class="pfield">Máy chủ nhạc trong nhà<input id="pMusicSrv" placeholder="http://192.168.1.10:8091" value="${esc(store.get('mochiMusicServer', ''))}" autocomplete="off" spellcheck="false"></label>
          <div class="prow"><button class="pbtn pri" id="pMusicSave">Lưu</button></div></div>
        <p class="pnote">Để trống thì Mochi dùng máy chủ nhạc đã nhớ sẵn. Địa chỉ được gửi kèm lần phát nhạc tiếp theo và Mochi ghi nhớ luôn.</p>`;
      el.querySelector('#pMusicSave').addEventListener('click', () => {
        const u = el.querySelector('#pMusicSrv').value.trim().replace(/\/+$/, '');
        if (u && !/^http:\/\/[^\s/]+(:\d+)?$/.test(u)) { toast('Địa chỉ dạng http://IP:cổng'); return; }
        store.set('mochiMusicServer', u); toast(u ? 'Đã lưu máy chủ nhạc' : 'Dùng máy chủ nhạc mặc định'); sub = null; renderSettings();
      });
      return;
    }
    if (sub === 'sound') {
      title.textContent = 'Âm thanh & màn hình';
      el.innerHTML = `<div class="pcard">${slider('vol3', '🔊', 0, 100, 'Âm lượng loa')}${slider('bright3', '💡', 10, 100, 'Độ sáng')}</div>
        <p class="pnote">Mochi không màn hình: độ sáng là đèn của Mochi trên trang này.</p>`;
      wireSlider('vol3', 'volume', (v) => 'Âm lượng ' + v + '%');
      wireSlider('bright3', 'bright', (v) => 'Độ sáng ' + v + '%');
      fill();
    }
  }

  // ---------- Home Assistant over its WebSocket API ----------
  const ha = (() => {
    let ws = null, ents = {}, tab = 'all', status = '', demoMode = false, nextId = 10, retry = 0, retryTimer = null, report = null;
    const url = () => store.get('mochiHaUrl', ''), token = () => store.get('mochiHaToken', '');
    function checkUrl(u) {
      if (!/^https?:\/\/[^\s/]+/.test(u)) return 'Địa chỉ dạng https://ten-mien:8123';
      if (location.protocol === 'https:' && u.startsWith('http:')) return 'Trình duyệt chặn địa chỉ http trên trang https: cần địa chỉ https của Home Assistant';
      return '';
    }
    function setStatus(s) { status = s; const el = $('#pHaState'); if (el) el.textContent = s; if (report) report(s); }
    function connect(force, onReport) {
      if (onReport) report = onReport;
      demoMode = false;
      if (!url() || !token()) { render(); return; }
      if (ws && !force) return;
      close();
      const bad = checkUrl(url());
      if (bad) { setStatus(bad); render(); return; }
      setStatus('Đang kết nối…');
      try { ws = new WebSocket(url().replace(/^http/, 'ws') + '/api/websocket'); } catch (e) { setStatus('Địa chỉ không hợp lệ'); return; }
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token() }));
        else if (m.type === 'auth_invalid') { setStatus('Mã truy cập sai hoặc đã hết hạn'); close(); }
        else if (m.type === 'auth_ok') {
          retry = 0; setStatus('Đã kết nối · ' + (m.ha_version ? 'HA ' + m.ha_version : 'Home Assistant'));
          ws.send(JSON.stringify({ id: 1, type: 'get_states' }));
          ws.send(JSON.stringify({ id: 2, type: 'subscribe_events', event_type: 'state_changed' }));
        } else if (m.type === 'result' && m.id === 1 && m.success) {
          ents = {}; (m.result || []).forEach((e) => { if (HA_DOMAINS[e.entity_id.split('.')[0]]) ents[e.entity_id] = e; }); render();
        } else if (m.type === 'result' && m.id >= 10 && !m.success) {
          toast('Home Assistant báo lỗi: ' + ((m.error && m.error.message) || 'không rõ'));
        } else if (m.type === 'event' && m.event && m.event.data) {
          const d = m.event.data;
          if (!HA_DOMAINS[d.entity_id.split('.')[0]]) return;
          if (d.new_state) ents[d.entity_id] = d.new_state; else delete ents[d.entity_id];
          render();
        }
      };
      ws.onerror = () => setStatus('Không tới được Home Assistant');
      ws.onclose = () => {
        ws = null;
        if (status.startsWith('Đã kết nối') || status === 'Đang kết nối…') setStatus('Mất kết nối, thử lại…');
        if (on && view === 'home2' && url() && token() && !status.startsWith('Mã truy cập')) {
          clearTimeout(retryTimer); retryTimer = setTimeout(() => connect(true), Math.min(30000, 2000 * 2 ** retry++));
        }
      };
    }
    function close() { clearTimeout(retryTimer); if (ws) { ws.onclose = null; ws.close(); ws = null; } }
    function open() { if (url() && token()) connect(false); else render(); }
    function demo() { close(); demoMode = true; ents = {}; DEMO.forEach((e) => { ents[e.entity_id] = JSON.parse(JSON.stringify(e)); }); setStatus('Xem thử · dữ liệu mẫu'); render(); }
    function isOn(e) { return ['on', 'open', 'playing', 'heat', 'cool', 'auto', 'heat_cool', 'dry', 'fan_only'].includes(e.state); }
    function tap(id) {
      const e = ents[id]; if (!e) return;
      const dom = id.split('.')[0];
      let service = 'toggle', domain = 'homeassistant';
      if (dom === 'scene' || dom === 'script') { domain = dom; service = 'turn_on'; }
      else if (dom === 'cover') { domain = 'cover'; service = 'toggle'; }
      else if (dom === 'climate') { domain = 'climate'; service = isOn(e) ? 'turn_off' : 'turn_on'; }
      else if (dom === 'media_player') { domain = 'media_player'; service = 'toggle'; }
      if (demoMode) {
        if (domain !== 'scene' && domain !== 'script') e.state = isOn(e) ? (dom === 'cover' ? 'closed' : 'off') : (dom === 'cover' ? 'open' : dom === 'climate' ? 'cool' : 'on');
        toast((domain === 'scene' ? 'Đã chạy cảnh ' : '') + e.attributes.friendly_name + ' (mẫu)'); render(); return;
      }
      if (!ws || ws.readyState !== 1) { toast('Chưa kết nối Home Assistant'); return; }
      ws.send(JSON.stringify({ id: nextId++, type: 'call_service', domain, service, service_data: { entity_id: id } }));
      if (domain === 'scene' || domain === 'script') toast('Đã chạy ' + (e.attributes.friendly_name || id));
    }
    function render() {
      if (!built) return;
      const list = Object.values(ents);
      const ready = demoMode || (url() && token());
      $('#pHaSetup').hidden = !!ready && (demoMode || list.length > 0 || !!ws);
      $('#pHaTabs').hidden = !list.length;
      $('#pHaRetry').hidden = demoMode || !url();
      if (!ready) $('#pHaState').textContent = 'Chưa kết nối';
      const tabs = [['all', 'Tất cả']];
      const seen = new Set();
      list.forEach((e) => { const t = HA_DOMAINS[e.entity_id.split('.')[0]][0]; if (!seen.has(t)) { seen.add(t); tabs.push([t, t]); } });
      if (!tabs.some(([k]) => k === tab)) tab = 'all';
      $('#pHaTabs').innerHTML = tabs.map(([k, t]) => `<button data-tab="${esc(k)}" class="${k === tab ? 'on' : ''}">${esc(t)}</button>`).join('');
      const shown = list.filter((e) => tab === 'all' || HA_DOMAINS[e.entity_id.split('.')[0]][0] === tab)
        .sort((a, b) => (a.attributes.friendly_name || a.entity_id).localeCompare(b.attributes.friendly_name || b.entity_id, 'vi'));
      $('#pHaTiles').innerHTML = shown.map((e) => {
        const dom = e.entity_id.split('.')[0], [, ic] = HA_DOMAINS[dom], o = isOn(e);
        const a = e.attributes || {};
        let info = { on: 'Bật', off: 'Tắt', open: 'Mở', closed: 'Đóng', unavailable: 'Mất kết nối', playing: 'Đang phát', paused: 'Tạm dừng', idle: 'Rảnh' }[e.state] || e.state;
        if (dom === 'light' && o && a.brightness) info = 'Bật · ' + Math.round(a.brightness / 2.55) + '%';
        if (dom === 'climate') info = (o ? 'Bật' : 'Tắt') + (a.temperature ? ' · ' + a.temperature + '°' : '');
        if (dom === 'scene' || dom === 'script') info = 'Chạm để chạy';
        return `<button class="ptile ${o ? 'on' : ''} ${e.state === 'unavailable' ? 'na' : ''}" data-ha="${esc(e.entity_id)}"><span>${ic}</span><b>${esc(a.friendly_name || e.entity_id)}</b><small>${esc(info)}</small></button>`;
      }).join('') || (ready && !demoMode && ws ? '<p class="pnote">Chưa thấy đèn, công tắc hay quạt nào.</p>' : '');
    }
    return { connect, close, open, demo, tap, render, checkUrl, tab: (t) => { tab = t; render(); } };
  })();

  // ---------- state from Mochi ----------
  function fill() {
    if (!st) return;
    const setRange = (id, cmd, v) => {
      const el = $('#p_' + id); if (!el || typeof v !== 'number' || dragging === cmd) return;
      el.value = v; $('#p_' + id + 'V').textContent = v + '%'; paint(el);
    };
    ['vol', 'vol2', 'vol3'].forEach((id) => setRange(id, 'volume', st.volume));
    ['bright', 'bright3'].forEach((id) => setRange(id, 'bright', st.bright));
    if (typeof st.volume === 'number') $('#pVolIc').textContent = st.volume === 0 ? '🔇' : st.volume < 40 ? '🔈' : '🔊';
    $$('#pColors button').forEach((b, i) => b.classList.toggle('on', i === (st.color || 0)));
    $$('#pFaces button').forEach((b, i) => b.classList.toggle('on', i === (st.cstyle != null ? st.cstyle : -1)));
    box.querySelector('.phone').style.setProperty('--wall', BODY_COLORS[st.color || 0]);
  }

  function update(state) {
    if (!box) return;
    st = state;
    const want = !!(st && st.hl);
    if (want && !built) build();
    if (want !== on) {
      on = want; box.hidden = !on; screen.classList.toggle('hl', on);
      if (!on && canvasHome) canvasHome.parent.insertBefore(canvas, canvasHome.next);  // back to the plain mirror
      else if (on) go(view === 'home' ? 'home' : view === 'home2' ? 'homeassist' : view);
    }
    if (!on) return;
    fill();
    const who = document.getElementById('who');
    $('#pWho').textContent = 'Mochi';
    $('#pMood').textContent = who ? who.textContent.replace(/^Mochi của bạn · /, '') : '';
    if (view === 'settings' && (!sub || sub === 'bt')) renderSettings();
  }

  function setScene(sc) {
    scene = sc;
    if (!built) return;
    const playing = !!(sc && sc.mu);
    $('#pNow').classList.toggle('playing', playing);
    if (playing) $('#pNowTag').textContent = 'Đang phát';
    else if (nowSong && $('#pNowTag').textContent === 'Đang phát') setNow('', false);
  }

  return { update, scene: setScene };
}

window.MochiPhone = { create };
})();
