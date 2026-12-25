/* Offline support for the pulpit. Pages: try the network first (so edits show up), fall back to the
   saved copy after 3 s or when offline. Styles, script, fonts, images: serve the saved copy right away
   and refresh it in the background. VERSION and SHELL are
   filled in when the site is built (src/pages/sw.js.ts); a new VERSION drops everything saved before.
   Saved copies must come from the server, not from the browser's own HTTP cache, which can still hold the
   old file: hence cache 'reload' (skip it) and 'no-cache' (ask the server whether it changed). */
var VERSION = '__VERSION__';
var CACHE = 'sermones-' + VERSION;
var SHELL = ['__SHELL__'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('sermones-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function save(req, res) {
  if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
  return res;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(agent|verse-copier|__exe\.dev)\//.test(url.pathname)) return; /* other services on this address */

  if (req.mode === 'navigate') {
    e.respondWith(new Promise(function (resolve) {
      var done = false;
      function finish(r) { if (!done && r) { done = true; resolve(r); } }
      function fromCache() { return caches.match(req, { ignoreSearch: true }); }
      var timer = setTimeout(function () { fromCache().then(finish); }, 3000);
      fetch(req).then(function (res) { clearTimeout(timer); finish(save(req, res)); })
        .catch(function () { clearTimeout(timer); fromCache().then(function (r) { finish(r || Response.error()); }); });
    }));
    return;
  }

  e.respondWith(caches.match(req).then(function (hit) {
    var fresh = fetch(req, { cache: 'no-cache' }).then(function (res) { return save(req, res); });
    if (hit) { fresh.catch(function () {}); return hit; }
    return fresh;
  }));
});
