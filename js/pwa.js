/* PWA glue: registers the service worker (http/https only), keeps the browser theme colour in step with the
   app's light/dark setting, and offers a non-destructive "Update" button when a new version is waiting. */
(function () {
  'use strict';
  var meta = document.querySelector('meta[name="theme-color"]');
  function syncTheme() { if (meta) meta.setAttribute('content', document.documentElement.dataset.theme === 'dark' ? '#0E131B' : '#1A5FE0'); }
  try { new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); syncTheme(); } catch (e) {}

  /* Service workers only exist on https:// (or localhost). Opening the file directly (file://) just runs as a normal page. */
  if (!/^https?:$/.test(location.protocol) || !('serviceWorker' in navigator)) return;

  var lastCheck = Date.now();
  function banner(reg) {
    if (document.getElementById('pwa-upd')) return;
    var d = document.createElement('div'); d.id = 'pwa-upd'; d.setAttribute('role', 'status');
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:60;max-width:696px;margin:0 auto;background:var(--sf,#fff);color:var(--ink,#14213D);border:1px solid var(--ln,#E4E8EF);border-radius:14px;box-shadow:0 4px 18px rgba(0,0,0,.25);padding:12px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:14px';
    var t = document.createElement('span'); t.style.cssText = 'flex:1 1 200px'; t.textContent = 'A new version of the app is ready. Your data stays on this device.';
    var go = document.createElement('button'); go.className = 'pri'; go.textContent = 'Update';
    var no = document.createElement('button'); no.textContent = 'Later';
    no.onclick = function () { d.remove(); };
    go.onclick = function () { apply(reg, d); };
    d.appendChild(t); d.appendChild(go); d.appendChild(no); document.body.appendChild(d);
  }
  async function apply(reg, d) {
    var pending = typeof ui !== 'undefined' && ui && ui.q && ui.q.some(function (i) { return i.st === 'done'; });
    if (pending && !confirm('You have an import preview that is not saved yet. Updating will discard it. Update anyway?')) return;
    try {   /* make sure every change is safely in the database before the page reloads */
      if (typeof persist === 'function') { var ok = await persist(true); if (ok === false && !confirm('Your latest changes could not be saved. Download a backup first. Update anyway?')) return; }
    } catch (e) {}
    var w = reg.waiting; if (!w) { location.reload(); return; }
    var done = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (done) return; done = true; location.reload(); });
    w.postMessage({ type: 'SKIP_WAITING' });
  }
  function watch(reg) {
    if (reg.waiting && navigator.serviceWorker.controller) banner(reg);
    reg.addEventListener('updatefound', function () {
      var n = reg.installing; if (!n) return;
      n.addEventListener('statechange', function () { if (n.state === 'installed' && navigator.serviceWorker.controller) banner(reg); });
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > 36e5) { lastCheck = Date.now(); reg.update().catch(function () {}); }
    });
  }
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js', { scope: './' }).then(watch).catch(function () { /* e.g. files missing: app keeps working online */ });
  });
})();
