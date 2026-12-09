/* In-tab UTC rollover. Nothing runs after the tab closes. */
(function () {
  "use strict";
  var seen = new Date().toISOString().slice(0, 10);
  setInterval(function () {
    var day = new Date().toISOString().slice(0, 10);
    if (day === seen) return;
    seen = day;
    if (!window.TraderFloStore) return;
    window.TraderFloStore.put("snapshots", {
      id: "utc-" + day,
      at: Date.now(),
      note: "UTC day rolled while this tab was open"
    }).catch(function () {});
  }, 30000);
})();
