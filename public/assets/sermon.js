/* Shared script for every page: the list of sermons and the sermons. Edit here; pages link to this file. */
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

  var onSermon = document.body.classList.contains('sermon');

  /* ----- timer ----- */
  /* One timer for the whole site: it carries on from page to page and after a reload. It starts by itself when a
     sermon opens. One nobody has looked at for 10 minutes is from another time, so the next page starts at 0:00. */
  var TIMER = 'sermon-timer', FORGET = 10 * 60 * 1000;
  var timerBtn = document.getElementById('timer');
  var started = null, elapsed = 0, tick = null;
  function fmt(ms) {
    var s = Math.floor(ms / 1000), m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }
  function saveTimer() { store.set(TIMER, JSON.stringify({ started: started, elapsed: elapsed, seen: Date.now() })); }
  function readTimer() {
    try {
      var t = JSON.parse(store.get(TIMER) || 'null');
      return t && Date.now() - t.seen < FORGET ? t : null;
    } catch (e) { return null; }
  }
  function render() {
    timerBtn.textContent = fmt(elapsed + (started ? Math.max(0, Date.now() - started) : 0));
    timerBtn.classList.toggle('running', started !== null);
  }
  function setTimer(from, before) {
    started = from; elapsed = before;
    clearInterval(tick);
    if (started) tick = setInterval(function () { render(); if (document.visibilityState === 'visible') saveTimer(); }, 500);
    render();
    if (started) wake(); else sleep();
  }
  timerBtn.onclick = function () {
    if (started) setTimer(null, elapsed + Date.now() - started); else setTimer(Date.now(), elapsed);
    saveTimer();
  };
  /* Reset goes back to 0:00 and keeps running if it was running. */
  document.getElementById('resetTimer').onclick = function () { setTimer(started ? Date.now() : null, 0); saveTimer(); };
  /* The same timer in another tab. */
  window.addEventListener('storage', function (e) {
    if (e.key !== TIMER) return;
    var t = readTimer();
    if (t && (t.started !== started || t.elapsed !== elapsed)) setTimer(t.started, t.elapsed);
  });
  /* Back to a page the browser kept: the timer may have changed since. */
  window.addEventListener('pageshow', function (e) {
    var t = e.persisted && readTimer();
    if (t) setTimer(t.started, t.elapsed);
  });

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

  var saved = readTimer();
  if (saved && (saved.started || saved.elapsed)) setTimer(saved.started, saved.elapsed);
  else setTimer(onSermon ? Date.now() : null, 0);
  saveTimer();

  if (!onSermon) { sermonList(); return; }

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
  function labelTheme() { themeBtn.textContent = isDark() ? 'Light mode' : 'Dark mode'; }
  labelTheme();
  themeBtn.onclick = function () {
    var next = isDark() ? 'light' : 'dark';
    root.setAttribute('data-theme', next); store.set('sermon-theme', next); labelTheme();
  };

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
    nowLabel.textContent = current ? current.getAttribute('data-label') : 'Sections';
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
    var kept = JSON.parse(store.get(markKey) || 'null');
    var el = kept && markable[kept.i];
    if (el && snippet(el) === kept.t) setMark(el); else if (kept) setMark(null);   /* page changed since: drop it */
  } catch (e) { setMark(null); }
  if (gotoMark) gotoMark.onclick = function () {
    sheet.hidden = true;
    if (marked) window.scrollTo({ top: marked.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.3 });
  };

  /* ----- the list of sermons: next sermon, search, sorting ----- */
  function sermonList() {
    var table = document.getElementById('sermons');
    if (!table) return;
    var tbody = table.tBodies[0], rows = Array.prototype.slice.call(tbody.rows);

    /* The first sermon from today on. Without one, the button stays on the latest. */
    var now = new Date();
    var today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    var next = rows.filter(function (r) { return r.dataset.date >= today; })
      .sort(function (a, b) { return a.dataset.date < b.dataset.date ? -1 : 1; })[0];
    if (next) {
      var link = next.querySelector('a'), title = document.getElementById('nextTitle');
      document.getElementById('next').href = link.href;
      document.getElementById('nextLabel').textContent = 'Next sermon';
      title.textContent = link.textContent; title.lang = link.lang;
      document.getElementById('nextWhen').textContent = next.dataset.when;
    }

    /* Every word has to be there, in any order; accents and capitals don't matter. */
    var search = document.getElementById('search'), found = document.getElementById('found'), none = document.getElementById('none');
    function fold(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
    var texts = rows.map(function (r) { return fold(r.dataset.find); });
    function filter() {
      var words = fold(search.value).split(/\s+/).filter(Boolean), count = 0;
      rows.forEach(function (r, i) {
        r.hidden = !words.every(function (w) { return texts[i].indexOf(w) >= 0; });
        if (!r.hidden) count++;
      });
      found.textContent = (words.length ? count + ' of ' : '') + rows.length + (rows.length === 1 ? ' sermon' : ' sermons');
      none.hidden = count > 0; table.hidden = count === 0;
    }
    search.addEventListener('input', filter);
    filter();   /* the browser may bring back an earlier search */

    var heads = Array.prototype.slice.call(table.tHead.rows[0].cells);
    heads.forEach(function (th) {
      th.querySelector('button').onclick = function () {
        var key = th.dataset.key, was = th.getAttribute('aria-sort');
        var dir = was ? (was === 'ascending' ? 'descending' : 'ascending') : this.dataset.first;
        heads.forEach(function (h) { h.removeAttribute('aria-sort'); });
        th.setAttribute('aria-sort', dir);
        rows.slice().sort(function (a, b) {
          var x = a.dataset[key], y = b.dataset[key];
          if (!x !== !y) return x ? -1 : 1;   /* no passage: always last */
          var c = key === 'passage' ? x - y : x.localeCompare(y, undefined, { sensitivity: 'base', numeric: true });
          return (dir === 'ascending' ? c : -c) || (a.dataset.date < b.dataset.date ? 1 : -1);
        }).forEach(function (r) { tbody.appendChild(r); });
      };
    });
  }
})();
