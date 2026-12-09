/* Replaces the old traderflo-v1 worker, which cached a Vite bundle at
   root-absolute paths. This worker deletes every cache and unregisters. */
self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) { return caches.delete(key); }));
    }).then(function () {
      return self.registration.unregister();
    }).then(function () {
      return self.clients.matchAll({ type: "window" });
    }).then(function (clients) {
      clients.forEach(function (client) {
        if (typeof client.navigate === "function") client.navigate(client.url);
      });
    })
  );
});
