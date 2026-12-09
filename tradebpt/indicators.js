/* TA-Lib-equivalent indicators. Warmup slots are null. Population standard deviation for bands. */
(function (root) {
  "use strict";

  function sma(values, period) {
    var out = new Array(values.length).fill(null);
    if (period < 1) return out;
    var sum = 0;
    for (var i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= period) sum -= values[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function ema(values, period) {
    var out = new Array(values.length).fill(null);
    if (period < 1 || values.length < period) return out;
    var k = 2 / (period + 1);
    var seed = 0;
    for (var i = 0; i < period; i++) seed += values[i];
    var prev = seed / period;
    out[period - 1] = prev;
    for (var j = period; j < values.length; j++) {
      prev = values[j] * k + prev * (1 - k);
      out[j] = prev;
    }
    return out;
  }

  function rsi(values, period) {
    var out = new Array(values.length).fill(null);
    if (period < 1 || values.length <= period) return out;
    var gain = 0;
    var loss = 0;
    for (var i = 1; i <= period; i++) {
      var d = values[i] - values[i - 1];
      if (d >= 0) gain += d;
      else loss -= d;
    }
    var avgG = gain / period;
    var avgL = loss / period;
    function from(ag, al) {
      if (al === 0) return 100;
      var rs = ag / al;
      return 100 - 100 / (1 + rs);
    }
    out[period] = from(avgG, avgL);
    for (var j = period + 1; j < values.length; j++) {
      var diff = values[j] - values[j - 1];
      var g = diff > 0 ? diff : 0;
      var l = diff < 0 ? -diff : 0;
      avgG = (avgG * (period - 1) + g) / period;
      avgL = (avgL * (period - 1) + l) / period;
      out[j] = from(avgG, avgL);
    }
    return out;
  }

  function macd(values, fast, slow, signal) {
    var fastLine = ema(values, fast);
    var slowLine = ema(values, slow);
    var macdLine = values.map(function (_, i) {
      if (fastLine[i] == null || slowLine[i] == null) return null;
      return fastLine[i] - slowLine[i];
    });
    var compact = [];
    var index = [];
    macdLine.forEach(function (v, i) {
      if (v != null) { compact.push(v); index.push(i); }
    });
    var sigCompact = ema(compact, signal);
    var signalLine = new Array(values.length).fill(null);
    var hist = new Array(values.length).fill(null);
    sigCompact.forEach(function (v, k) {
      if (v == null) return;
      var i = index[k];
      signalLine[i] = v;
      hist[i] = macdLine[i] - v;
    });
    return { macd: macdLine, signal: signalLine, histogram: hist };
  }

  function trueRange(bars, i) {
    var hl = bars[i].h - bars[i].l;
    if (i === 0) return hl;
    var prev = bars[i - 1].c;
    return Math.max(hl, Math.abs(bars[i].h - prev), Math.abs(bars[i].l - prev));
  }

  function atr(bars, period) {
    var out = new Array(bars.length).fill(null);
    if (period < 1 || bars.length <= period) return out;
    var sum = 0;
    for (var i = 1; i <= period; i++) sum += trueRange(bars, i);
    var prev = sum / period;
    out[period] = prev;
    for (var j = period + 1; j < bars.length; j++) {
      prev = (prev * (period - 1) + trueRange(bars, j)) / period;
      out[j] = prev;
    }
    return out;
  }

  function stdev(values, start, period) {
    var mean = 0;
    for (var i = start; i < start + period; i++) mean += values[i];
    mean /= period;
    var acc = 0;
    for (var j = start; j < start + period; j++) {
      var d = values[j] - mean;
      acc += d * d;
    }
    return { mean: mean, sd: Math.sqrt(acc / period) };
  }

  function bollinger(values, period, mult) {
    var mid = new Array(values.length).fill(null);
    var upper = new Array(values.length).fill(null);
    var lower = new Array(values.length).fill(null);
    var m = mult == null ? 2 : mult;
    for (var i = period - 1; i < values.length; i++) {
      var s = stdev(values, i - period + 1, period);
      mid[i] = s.mean;
      upper[i] = s.mean + m * s.sd;
      lower[i] = s.mean - m * s.sd;
    }
    return { mid: mid, upper: upper, lower: lower };
  }

  function donchian(bars, period) {
    var upper = new Array(bars.length).fill(null);
    var lower = new Array(bars.length).fill(null);
    for (var i = period; i < bars.length; i++) {
      var hi = -Infinity;
      var lo = Infinity;
      for (var k = i - period; k < i; k++) {
        if (bars[k].h > hi) hi = bars[k].h;
        if (bars[k].l < lo) lo = bars[k].l;
      }
      upper[i] = hi;
      lower[i] = lo;
    }
    return { upper: upper, lower: lower };
  }

  root.TraderFloIndicators = {
    sma: sma, ema: ema, rsi: rsi, macd: macd, atr: atr, bollinger: bollinger, donchian: donchian
  };
})(typeof window !== "undefined" ? window : globalThis);
