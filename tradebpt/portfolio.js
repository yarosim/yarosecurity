/* Paper weights across surviving equity curves. Fee drag is the cost of leaving cash. */
(function (root) {
  "use strict";

  function returnsOf(equity) {
    var out = [];
    for (var i = 1; i < equity.length; i++) {
      out.push(equity[i - 1] > 0 ? equity[i] / equity[i - 1] - 1 : 0);
    }
    return out;
  }

  function variance(xs) {
    if (!xs.length) return 0;
    var m = xs.reduce(function (s, v) { return s + v; }, 0) / xs.length;
    return xs.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / xs.length;
  }

  function covariance(a, b) {
    var n = Math.min(a.length, b.length);
    if (!n) return 0;
    var ma = 0;
    var mb = 0;
    for (var i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n;
    mb /= n;
    var acc = 0;
    for (var j = 0; j < n; j++) acc += (a[j] - ma) * (b[j] - mb);
    return acc / n;
  }

  function solve(matrix, vector) {
    var n = vector.length;
    var a = matrix.map(function (row, i) { return row.concat([vector[i]]); });
    for (var col = 0; col < n; col++) {
      var pivot = col;
      for (var r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
      var tmp = a[col];
      a[col] = a[pivot];
      a[pivot] = tmp;
      var div = a[col][col];
      if (Math.abs(div) < 1e-12) return null;
      for (var c = col; c <= n; c++) a[col][c] /= div;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === col) continue;
        var factor = a[r2][col];
        for (var c2 = col; c2 <= n; c2++) a[r2][c2] -= factor * a[col][c2];
      }
    }
    return a.map(function (row) { return row[n]; });
  }

  function normalize(weights) {
    var sum = weights.reduce(function (s, w) { return s + w; }, 0);
    if (!(sum > 0)) return weights.map(function () { return 1 / weights.length; });
    return weights.map(function (w) { return Math.max(0, w) / sum; });
  }

  function allocate(curves, method, feeRate) {
    var n = curves.length;
    if (n < 2) return { ok: false, reason: "The allocator needs two surviving equity curves." };
    var rets = curves.map(returnsOf);
    var weights;
    if (method === "inverse-vol") {
      weights = normalize(rets.map(function (row) {
        var sd = Math.sqrt(variance(row));
        return sd > 0 ? 1 / sd : 0;
      }));
    } else if (method === "min-variance") {
      var sigma = rets.map(function (a, i) {
        return rets.map(function (b) { return covariance(a, b); });
      });
      for (var i = 0; i < n; i++) sigma[i][i] += 1e-8;
      var raw = solve(sigma, rets.map(function () { return 1; }));
      weights = raw ? normalize(raw.map(function (w) { return Math.max(0, w); })) : normalize(rets.map(function () { return 1; }));
    } else {
      weights = rets.map(function () { return 1 / n; });
    }
    var turnover = weights.reduce(function (s, w) { return s + Math.abs(w); }, 0);
    var drag = turnover * (feeRate == null ? 0.001 : feeRate);
    var length = Math.min.apply(null, curves.map(function (c) { return c.length; }));
    var equity = [];
    for (var t = 0; t < length; t++) {
      var level = 0;
      for (var k = 0; k < n; k++) level += weights[k] * curves[k][t];
      equity.push(t === 0 ? level * (1 - drag) : level * (equity[0] / (curves.reduce(function (s, c, i) { return s + weights[i] * c[0]; }, 0) || 1)));
    }
    if (equity.length) {
      var base = 0;
      for (var q = 0; q < n; q++) base += weights[q] * curves[q][0];
      equity = curves[0].slice(0, length).map(function (_, t) {
        var level = 0;
        for (var k = 0; k < n; k++) level += weights[k] * (curves[k][t] / (curves[k][0] || 1));
        return (1 - drag) * level;
      });
    }
    return { ok: true, weights: weights, feeDrag: drag, turnover: turnover, equity: equity };
  }

  root.TraderFloPortfolio = { allocate: allocate };
})(typeof window !== "undefined" ? window : globalThis);
