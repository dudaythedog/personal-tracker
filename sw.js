/* Finance Tracker service worker — offline app shell, no dependencies.

   The app's own files are served from the cache first, so it opens instantly and
   never waits on a slow connection. A newer version is fetched in the background:
   - when this file changes (bump VERSION on a deploy), the browser installs the new
     worker, which downloads everything into a fresh cache;
   - otherwise, a few seconds after the app is opened (and whenever the page asks with
     'check-update'), the files are downloaded again and swapped in together if any changed.
   Either way the open page is told ('update-ready') and shows a Reload banner; the new
   version is also simply there the next time the app is opened.

   The background check is started here rather than by the page on purpose: if a broken
   app.js ever gets deployed, the page cannot ask for anything, but opening the app still
   brings the fixed files in. */
'use strict';

// Bump this on every deploy that changes cached files.
var VERSION = 'v19';
var PREFIX = 'personal-tracker-';
var CACHE = PREFIX + VERSION;

var ROOT = new URL('./', self.location).href; // e.g. https://user.github.io/personal-tracker/
function abs(path) { return new URL(path, ROOT).href; }
var INDEX = abs('./index.html');
// The app cannot start without these; an update only goes ahead if all of them download.
var CORE = [INDEX, abs('./style.css'), abs('./app.js')];
// Nice to have offline; a failure here never blocks an update.
var EXTRA = [
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png'
].map(abs);
var SHELL = CORE.concat(EXTRA);
var CHECK_DELAY = 3000; // ms after the app is opened, so the check never competes with loading it

function isCore(url) { return CORE.indexOf(url) >= 0; }

// Download the whole shell. mode 'reload' skips the browser's HTTP cache (a new version must
// not be built from stale copies); 'no-cache' revalidates, which is cheap when nothing changed.
// Resolves to a list of [url, response]; rejects if a core file is missing.
function fetchShell(mode) {
  return Promise.all(SHELL.map(function (url) {
    return fetch(new Request(url, { cache: mode })).then(function (res) {
      if (!res || !res.ok) throw new Error(url + ' -> ' + (res ? res.status : 'no response'));
      return [url, res];
    }).catch(function (err) {
      if (isCore(url)) throw err;
      return null;
    });
  })).then(function (list) { return list.filter(Boolean); });
}
// Store a response marked "no-cache". Without it the page may reuse its own in-memory copy of
// style.css / app.js for up to ten minutes (the server's max-age) without asking this worker,
// and a reload right after an update would then mix the new index.html with old code.
function store(cache, url, res) {
  var headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-cache');
  headers.delete('Content-Encoding'); // the body we hold is already decoded
  headers.delete('Content-Length');
  return res.blob().then(function (body) {
    return cache.put(url, new Response(body, { status: res.status, statusText: res.statusText, headers: headers }));
  });
}
function storeAll(cache, list) {
  return Promise.all(list.map(function (pair) { return store(cache, pair[0], pair[1]); }));
}
function sameBytes(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  var x = new Uint8Array(a), y = new Uint8Array(b);
  for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
// Is `res` byte-for-byte what `cache` already holds for `url`? (A missing entry counts as different.)
function unchanged(cache, url, res) {
  return cache.match(url).then(function (old) {
    if (!old) return false;
    return Promise.all([old.arrayBuffer(), res.arrayBuffer()]).then(function (b) { return sameBytes(b[0], b[1]); });
  });
}
// Message this app's open pages (not other sites that share the origin).
function tellClients(msg) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    list.forEach(function (c) { if (c.url.indexOf(ROOT) === 0) c.postMessage(msg); });
  });
}

self.addEventListener('install', function (event) {
  // If a core file cannot be downloaded the install fails, and the previous worker
  // (with its complete cache) simply stays in charge until the next attempt.
  event.waitUntil(
    fetchShell('reload').then(function (list) {
      return caches.open(CACHE).then(function (cache) { return storeAll(cache, list); });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      // Only this app's old caches: other sites on the same origin keep theirs.
      var old = keys.filter(function (k) { return k.indexOf(PREFIX) === 0 && k !== CACHE; });
      // Did the app itself change compared with what the open page was loaded from?
      var changed = !old.length ? Promise.resolve(false) : Promise.all([caches.open(old[old.length - 1]), caches.open(CACHE)])
        .then(function (c) {
          return Promise.all(CORE.map(function (url) {
            return c[1].match(url).then(function (res) { return res ? unchanged(c[0], url, res) : true; });
          }));
        }).then(function (same) { return same.indexOf(false) >= 0; })
        .catch(function () { return false; });
      return changed.then(function (isNew) {
        return Promise.all(old.map(function (k) { return caches.delete(k); }))
          .then(function () { return self.clients.claim(); })
          .then(function () { if (isNew) return tellClients({ type: 'update-ready', version: VERSION }); });
      });
    })
  );
});

// Re-download the shell and swap it in only if something changed. All files are replaced
// together, so the cache never holds a mix of two versions. Resolves to true when updated.
var refreshing = null;
function refresh() {
  if (refreshing) return refreshing;
  refreshing = caches.open(CACHE).then(function (cache) {
    return fetchShell('no-cache').then(function (list) {
      return Promise.all(list.map(function (pair) { return unchanged(cache, pair[0], pair[1].clone()); }))
        .then(function (same) {
          if (same.indexOf(false) < 0) return false;
          return storeAll(cache, list).then(function () { return true; });
        });
    });
  });
  var done = function () { refreshing = null; };
  refreshing.then(done, done);
  return refreshing;
}
// The check that follows every launch. Quiet unless there is news; failures (offline) are ignored.
function refreshSoon() {
  return new Promise(function (resolve) { setTimeout(resolve, CHECK_DELAY); })
    .then(refresh)
    .then(function (updated) { if (updated) return tellClients({ type: 'update-ready', version: VERSION }); })
    .catch(function () {});
}

self.addEventListener('message', function (event) {
  var type = event.data && event.data.type, source = event.source;
  if (type === 'version') { if (source) source.postMessage({ type: 'version', version: VERSION }); return; }
  if (type !== 'check-update') return;
  event.waitUntil(
    refresh().then(function (updated) {
      if (updated) return tellClients({ type: 'update-ready', version: VERSION });
      if (source) source.postMessage({ type: 'up-to-date', version: VERSION });
    }).catch(function () {
      if (source) source.postMessage({ type: 'check-failed', version: VERSION });
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // never touch third parties
  var page = url.origin + url.pathname;
  if (page.indexOf(ROOT) !== 0) return;            // nor other sites on this origin

  // Opening the app (with or without index.html, any ?query) is always the cached shell.
  var launch = req.mode === 'navigate' && (page === ROOT || page === INDEX);
  var key = launch ? INDEX : page;

  if (SHELL.indexOf(key) >= 0) {
    // App files: cache first, network only if the cache has no copy yet.
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(key).then(function (cached) {
          if (cached) return cached;
          return fetch(req).then(function (res) {
            if (res && res.ok) store(cache, key, res.clone()).catch(function () {});
            return res;
          });
        });
      })
    );
    if (launch) event.waitUntil(refreshSoon());
    return;
  }

  // Anything else under the app's folder: network first, cached copy when offline.
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (cached) { return cached || Response.error(); });
    })
  );
});
