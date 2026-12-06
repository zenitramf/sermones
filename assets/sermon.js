/* Shared script for every sermon page and the index. Edit here; pages link to this file. */
(function () {
  var root = document.documentElement;
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  /* ----- offline: cache pages, styles and fonts once they have been opened ----- */
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    var swUrl = new URL('../sw.js', document.currentScript ? document.currentScript.src : location.href);
    navigator.serviceWorker.register(swUrl.href).catch(function () {});
  }

  var savedTheme = store.get('sermon-theme');
  if (savedTheme) root.setAttribute('data-theme', savedTheme);

  /* The index page has no pulpit tools. */
  if (!document.getElementById('bar')) return;

  /* ----- font size ----- */
  var size = parseInt(store.get('sermon-size'), 10) || 20;
  function applySize() { root.style.setProperty('--size', size + 'px'); store.set('sermon-size', size); }
  applySize();
  document.getElementById('smaller').onclick = function () { size = Math.max(15, size - 2); applySize(); };
  document.getElementById('bigger').onclick = function () { size = Math.min(34, size + 2); applySize(); };

  /* ----- theme ----- */
  var themeBtn = document.getElementById('themeBtn');
  function isDark() {
    var t = root.getAttribute('data-theme');
    if (t) return t === 'dark';
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function labelTheme() { themeBtn.textContent = isDark() ? 'Modo claro' : 'Modo oscuro'; }
  labelTheme();
  themeBtn.onclick = function () {
    var next = isDark() ? 'light' : 'dark';
    root.setAttribute('data-theme', next); store.set('sermon-theme', next); labelTheme();
  };

  /* ----- timer ----- */
  var timerBtn = document.getElementById('timer');
  var started = null, elapsed = 0, tick = null;
  function fmt(ms) {
    var s = Math.floor(ms / 1000), m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }
  function render() { timerBtn.textContent = fmt(elapsed + (started ? Date.now() - started : 0)); }
  function startTimer() { started = Date.now(); tick = setInterval(render, 500); timerBtn.classList.add('running'); render(); wake(); }
  function pauseTimer() { elapsed += Date.now() - started; started = null; clearInterval(tick); timerBtn.classList.remove('running'); render(); sleep(); }
  timerBtn.onclick = function () { if (started) pauseTimer(); else startTimer(); };
  /* Reset goes back to 0:00 and keeps running if it was running. */
  document.getElementById('resetTimer').onclick = function () {
    elapsed = 0; if (started) started = Date.now(); render();
  };

  /* ----- keep the screen on while the timer runs ----- */
  /* The Wake Lock API where the browser grants it; otherwise a tiny silent video playing in a loop,
     which also keeps phones from dimming. The video can only start from a tap, so every tap retries. */
  var lock = null, asking = false, useVideo = false, video = null;
  function awakeWanted() { return started !== null && document.visibilityState === 'visible'; }
  function playVideo() {
    if (!video) {
      video = document.createElement('video');
      video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
      video.muted = true; video.loop = true;
      video.src = 'data:video/mp4;base64,';
    }
    video.play().catch(function () {});
  }
  function wake() {
    if (!awakeWanted() || lock || asking) return;
    if (useVideo || !('wakeLock' in navigator)) { useVideo = true; playVideo(); return; }
    asking = true;
    navigator.wakeLock.request('screen').then(function (l) {
      asking = false; lock = l;
      l.addEventListener('release', function () { if (lock === l) lock = null; wake(); });
      if (!awakeWanted()) sleep();
    }, function () { asking = false; useVideo = true; playVideo(); });
  }
  function sleep() {
    if (lock) { var l = lock; lock = null; l.release().catch(function () {}); }
    if (video) video.pause();
  }
  document.addEventListener('click', wake, { passive: true });
  document.addEventListener('touchend', wake, { passive: true });
  document.addEventListener('visibilitychange', wake);

  startTimer();   /* the clock starts as soon as the page opens */

  /* ----- section sheet ----- */
  var sheet = document.getElementById('sheet');
  var menuBtn = document.getElementById('menuBtn');
  function openSheet() { sheet.hidden = false; markHere(); var h = sheet.querySelector('a.here') || sheet.querySelector('a'); h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'center' }); }
  function closeSheet() { sheet.hidden = true; menuBtn.focus({ preventScroll: true }); }
  menuBtn.onclick = openSheet;
  document.getElementById('closeSheet').onclick = closeSheet;
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
  sheet.querySelectorAll('#toc a').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      var t = document.querySelector(a.getAttribute('href'));
      sheet.hidden = true;
      if (t) {
        var y = t.getBoundingClientRect().top + window.scrollY - document.getElementById('bar').offsetHeight - 6;
        window.scrollTo({ top: y });
      }
    });
  });

  /* ----- current section + progress ----- */
  var sections = Array.prototype.slice.call(document.querySelectorAll('main section'));
  var nowLabel = document.getElementById('nowLabel');
  var prog = document.getElementById('prog');
  var current = null;
  function currentSection() {
    var line = document.getElementById('bar').offsetHeight + 40, c = null;
    sections.forEach(function (s) { if (s.getBoundingClientRect().top <= line) c = s; });
    return c;
  }
  function markHere() {
    sheet.querySelectorAll('#toc a').forEach(function (a) {
      a.classList.toggle('here', current && a.getAttribute('href') === '#' + current.id);
    });
  }
  function onScroll() {
    current = currentSection();
    nowLabel.textContent = current ? current.getAttribute('data-label') : 'Secciones';
    var max = document.documentElement.scrollHeight - window.innerHeight;
    prog.style.width = (max > 0 ? Math.min(100, window.scrollY / max * 100) : 0) + '%';
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* ----- "where I left off": tap a line to mark it (one marker; tap it again to clear) ----- */
  var main = document.querySelector('main');
  var gotoMark = document.getElementById('gotoMark');
  var markable = Array.prototype.slice.call(main.querySelectorAll('section p, section li'));
  var markKey = 'sermon-mark:' + location.pathname;
  var marked = null;
  function snippet(el) { return el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40); }
  function setMark(el) {
    if (marked) marked.classList.remove('mark');
    marked = el;
    if (el) { el.classList.add('mark'); store.set(markKey, JSON.stringify({ i: markable.indexOf(el), t: snippet(el) })); }
    else { try { localStorage.removeItem(markKey); } catch (e) {} }
    if (gotoMark) gotoMark.hidden = !el;
  }
  main.addEventListener('click', function (e) {
    if (e.target.closest('a, button')) return;
    if (window.getSelection && String(window.getSelection())) return;   /* selecting text, not marking */
    var el = e.target.closest('section p, section li');
    if (!el || markable.indexOf(el) < 0) return;
    setMark(el === marked ? null : el);
  });
  try {
    var saved = JSON.parse(store.get(markKey) || 'null');
    var el = saved && markable[saved.i];
    if (el && snippet(el) === saved.t) setMark(el); else if (saved) setMark(null);   /* page changed since: drop it */
  } catch (e) { setMark(null); }
  if (gotoMark) gotoMark.onclick = function () {
    sheet.hidden = true;
    if (marked) window.scrollTo({ top: marked.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.3 });
  };
})();
