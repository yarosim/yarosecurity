importScripts("indicators.js", "costs.js", "lab-engine.js");
self.onmessage = function (event) {
  try {
    var result = self.TraderFloLab.runLab(event.data || {});
    self.postMessage({ ok: true, result: result });
  } catch (err) {
    self.postMessage({ ok: false, error: err && err.message ? err.message : "lab failed" });
  }
};
