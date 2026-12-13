/**
 * Phone shell service worker — online-only.
 * Served at GET /phone-sw.js for leftover registrations from older builds.
 * Normal phone HTML does not register a caching SW; boot unregisters leftovers.
 */

export const PHONE_SHELL_SW_PATH = '/phone-sw.js';

/** Legacy cache name prefix — boot + no-op SW delete any matching entries. */
export const PHONE_SHELL_CACHE_NAME = 'mmg-phone-shell-online-only';

/**
 * Classic SW script (no imports). Intentionally does not cache shell HTML/assets.
 * On activate it deletes leftover mmg-phone-shell-* caches and unregisters itself.
 */
export const PHONE_SHELL_SW_SOURCE = `/* mmg phone shell service worker — online-only no-op */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key === '${PHONE_SHELL_CACHE_NAME}' || key.startsWith('mmg-phone-shell-'))
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.registration.unregister()).then(() => self.clients.claim()),
  );
});

// No fetch handler — network only. Do not precache.
self.addEventListener('message', () => {});
`;

/**
 * Inline boot snippet: never register a caching SW; drop leftovers from older builds.
 * Script id kept stable for HTML contract tests (`mmg-phone-sw-register`).
 */
export function phoneShellSwRegisterSnippet(): string {
  return `<script id="mmg-phone-sw-register">
(function(){
  if (!('serviceWorker' in navigator)) return;
  try { delete window.__mmgPhoneShellSw; } catch (e) {}
  var pending = [];
  try {
    if (navigator.serviceWorker.getRegistrations) {
      pending.push(navigator.serviceWorker.getRegistrations().then(function(regs){
        return Promise.all(regs.map(function(r){ return r.unregister(); }));
      }));
    }
  } catch (e) {}
  try {
    if (window.caches && caches.keys) {
      pending.push(caches.keys().then(function(keys){
        return Promise.all(keys.filter(function(k){
          return k === ${JSON.stringify(PHONE_SHELL_CACHE_NAME)} || k.indexOf('mmg-phone-shell-') === 0;
        }).map(function(k){ return caches.delete(k); }));
      }));
    }
  } catch (e) {}
  Promise.all(pending).catch(function(){});
})();
</script>`;
}
