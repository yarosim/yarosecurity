/* Walk-forward lab. Signals at the close of bar i fill at the close of bar i+1. */
(function (root) {
  "use strict";
  var I = root.TraderFloIndicators;
  if (!I && typeof require === "function") {
    var vm = require("vm");
    var fs = require("fs");
    var path = require("path");
    var ctx = {};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "indicators.js"), "utf8"), ctx);
    I = ctx.TraderFloIndicators;
  }

  function donchianSignals(bars, entryN, exitN, volMult) {
    var channel = I.donchian(bars, entryN);
    var exitCh = I.donchian(bars, exitN);
    var vols = bars.map(function (b) { return b.v || 0; });
    var volSma = I.sma(vols, entryN);
    var signals = new Array(bars.length).fill(0);
    var pos = 0;
    for (var i = 0; i < bars.length; i++) {
      if (pos === 1 && exitCh.lower[i] != null && bars[i].c < exitCh.lower[i]) pos = 0;
      else if (pos === 0 && channel.upper[i] != null && bars[i].c > channel.upper[i]) {
        var hot = volSma[i] == null || (bars[i].v || 0) > volSma[i] * volMult;
        if (hot) pos = 1;
      }
      signals[i] = pos;
    }
    return signals;
  }

  function fadeSignals(bars, atrPeriod, spikeK) {
    var atr = I.atr(bars, atrPeriod);
    var signals = new Array(bars.length).fill(0);
    var pos = 0;
    for (var i = 1; i < bars.length; i++) {
      var spike = atr[i] > 0 && (bars[i].c - bars[i - 1].c) > spikeK * atr[i];
      if (pos === 1 && spike) pos = 0;
      else if (pos === 0 && !spike && atr[i] != null) pos = 1;
      signals[i] = pos;
    }
    return signals;
  }

  function fundingSignals(bars, funding, cutoff) {
    if (!funding || !funding.length) return null;
    var limit = cutoff == null ? 0 : cutoff;
    var signals = new Array(bars.length).fill(0);
    var fi = 0;
    var rate = null;
    for (var i = 0; i < bars.length; i++) {
      while (fi < funding.length && funding[fi].t <= bars[i].t) {
        rate = funding[fi].rate;
        fi++;
      }
      signals[i] = rate != null && rate < limit ? 1 : 0;
    }
    return signals;
  }

  function simulate(bars, signals, feeRate, slip) {
    var cash = 1;
    var shares = 0;
    var inPos = false;
    var entry = null;
    var trades = [];
    var equity = new Array(bars.length);
    var held = 0;
    for (var i = 0; i < bars.length; i++) {
      if (i > 0 && signals) {
        var want = signals[i - 1] === 1;
        var px = bars[i].c;
        if (want && !inPos && px > 0) {
          var buyPx = px * (1 + slip);
          var fee = cash * feeRate;
          shares = (cash - fee) / buyPx;
          entry = { i: i, spend: cash };
          cash = 0;
          inPos = true;
        } else if (!want && inPos) {
          var sellPx = px * (1 - slip);
          var gross = shares * sellPx;
          var exitFee = gross * feeRate;
          cash = gross - exitFee;
          trades.push({ entry: entry.i, exit: i, ret: entry.spend > 0 ? cash / entry.spend - 1 : 0 });
          shares = 0;
          inPos = false;
        }
      }
      if (inPos) held++;
      equity[i] = cash + shares * bars[i].c;
    }
    return { equity: equity, trades: trades, exposure: bars.length ? held / bars.length : 0 };
  }

  function weekKey(t) {
    return Math.floor(t / (7 * 86400000));
  }

  function crashWeeks(bars) {
    var buckets = {};
    bars.forEach(function (bar, i) {
      var key = weekKey(bar.t);
      if (!buckets[key]) buckets[key] = { key: key, first: i, last: i, start: bar.c };
      buckets[key].last = i;
      buckets[key].end = bar.c;
    });
    return Object.keys(buckets).map(function (k) { return buckets[k]; }).filter(function (w) {
      return w.end != null && w.start > 0 && w.last > w.first;
    }).map(function (w) {
      w.ret = w.end / w.start - 1;
      return w;
    }).sort(function (a, b) { return a.ret - b.ret; });
  }

  function withoutWeeks(bars, weeks) {
    var drop = {};
    weeks.forEach(function (w) { drop[w.key] = true; });
    return bars.filter(function (bar) { return !drop[weekKey(bar.t)]; });
  }

  function onlyWeeks(bars, weeks) {
    var keep = {};
    weeks.forEach(function (w) { keep[w.key] = true; });
    return bars.filter(function (bar) { return keep[weekKey(bar.t)]; });
  }

  function riskBreach(perMonth) {
    if (perMonth > 120) return "more than 120 round trips per 30 days";
    return "";
  }

  function tradesPerMonth(trades, bars) {
    if (!bars.length) return 0;
    var span = (bars[bars.length - 1].t - bars[0].t) / 86400000;
    var months = Math.max(span / 30.4375, 1 / 30.4375);
    return trades.length / months;
  }

  function oosSlice(bars) {
    var cut = Math.floor(bars.length * 0.7);
    if (cut < 30 || bars.length - cut < 15) return { train: bars, test: bars.slice(Math.max(0, bars.length - 20)) };
    return { train: bars.slice(0, cut), test: bars.slice(cut) };
  }

  function signalsFor(family, bars, rule, funding) {
    if (family === "donchian") return donchianSignals(bars, rule.entryN, rule.exitN, rule.volMult);
    if (family === "fade") return fadeSignals(bars, rule.atrPeriod, rule.spikeK);
    if (family === "funding") return fundingSignals(bars, funding, rule.cutoff);
    return null;
  }

  function evaluate(family, bars, rule, funding, feeRate, slip) {
    var signals = signalsFor(family, bars, rule, funding);
    if (!signals) return { unavailable: true, reason: "funding history is not available for this run" };
    var split = oosSlice(bars);
    var testSignals = signalsFor(family, split.test, rule, funding);
    var sim = simulate(split.test, testSignals, feeRate, slip);
    var full = simulate(bars, signals, feeRate, slip);
    var perMonth = tradesPerMonth(full.trades, bars);
    var last = sim.equity[sim.equity.length - 1];
    var oosReturn = last == null ? 0 : last - 1;
    var peak = sim.equity[0] || 1;
    var maxDd = 0;
    sim.equity.forEach(function (v) {
      if (v > peak) peak = v;
      if (peak > 0) maxDd = Math.max(maxDd, (peak - v) / peak);
    });
    var killed = null;
    if (perMonth > 120) killed = riskBreach(perMonth);
    sim.equity.forEach(function (v, i) {
      if (i === 0) return;
      var prev = sim.equity[i - 1];
      if (prev > 0 && v / prev - 1 < -0.04) killed = killed || "an out-of-sample day lost more than the 4% gate";
    });
    return { oosReturn: oosReturn, maxDd: maxDd, tradesPerMonth: perMonth, equity: full.equity, trades: full.trades, exposure: full.exposure, killed: killed, sim: full };
  }

  function runFamily(family, bars, funding, feeRate, slip) {
    if (family === "funding" && (!funding || !funding.length)) {
      return { family: family, unavailable: true, rounds: [{ round: 1, decision: "killed", reason: "funding history unavailable from the public source", rule: {} }], graduated: false };
    }
    var rules = family === "fade"
      ? [{ atrPeriod: 14, spikeK: 2 }, { atrPeriod: 14, spikeK: 2.5 }, { atrPeriod: 14, spikeK: 3 }]
      : family === "funding"
        ? [{ cutoff: 0 }, { cutoff: -0.00001 }, { cutoff: -0.00005 }]
        : [{ entryN: 20, exitN: 10, volMult: 1 }, { entryN: 15, exitN: 10, volMult: 1 }, { entryN: 15, exitN: 10, volMult: 1.5 }];
    var rounds = [];
    var best = null;
    var bestScore = -Infinity;
    var graduated = true;
    for (var r = 0; r < rules.length; r++) {
      var rule = Object.assign({}, best ? best.rule : {}, rules[r]);
      if (r > 0) {
        var changed = Object.keys(rules[r]).filter(function (k) { return rules[r][k] !== rules[r - 1][k]; });
        if (changed.length !== 1) rule = Object.assign({}, rules[r - 1], rules[r]);
      }
      var result = evaluate(family, bars, rules[r], funding, feeRate, slip);
      var score = result.killed ? -Infinity : result.oosReturn;
      var decision = "killed";
      var reason = result.killed || "out-of-sample return did not improve";
      if (r === 0 && !result.killed) {
        decision = "kept";
        reason = "baseline kept for later rounds";
        best = { rule: rules[r], result: result };
        bestScore = score;
      } else if (!result.killed && score > bestScore) {
        decision = "kept";
        reason = "out-of-sample return improved to " + (result.oosReturn * 100).toFixed(2) + "%";
        best = { rule: rules[r], result: result };
        bestScore = score;
      }
      if (decision === "killed") graduated = false;
      rounds.push({ round: r + 1, family: family, rule: rules[r], decision: decision, reason: reason, oosReturn: result.oosReturn, maxDd: result.maxDd, tradesPerMonth: result.tradesPerMonth });
      if (decision === "killed") break;
    }
    var kept = rounds.filter(function (row) { return row.decision === "kept"; }).length;
    return {
      family: family,
      rounds: rounds,
      graduated: graduated && kept >= 3,
      survivor: best,
      equity: best ? best.result.equity : null,
      trades: best ? best.result.trades : []
    };
  }

  function stress(family, bars, rule, weeks, feeRate, slip, funding) {
    var slice = onlyWeeks(bars, weeks);
    if (slice.length < 5) return { available: false, reason: "not enough bars in the worst weeks" };
    var signals = signalsFor(family, slice, rule, funding);
    var sim = simulate(slice, signals, feeRate, slip);
    var last = sim.equity[sim.equity.length - 1];
    return { available: true, bars: slice.length, ret: last - 1, trades: sim.trades.length };
  }

  function runLab(input) {
    var bars = input.bars || [];
    var weeks = crashWeeks(bars).slice(0, 2);
    var usable = withoutWeeks(bars, weeks);
    if (usable.length < 40) usable = bars.slice();
    var families = input.families || ["donchian"];
    var fee = input.feeRate == null ? 0.001 : input.feeRate;
    var slip = input.slip == null ? 0.0005 : input.slip;
    var reports = families.map(function (family) {
      return runFamily(family, usable, input.funding, fee, slip);
    });
    var stresses = [];
    if (input.stress) {
      reports.forEach(function (report) {
        if (!report.survivor) {
          stresses.push({ family: report.family, available: false, reason: "no surviving rule" });
          return;
        }
        var row = stress(report.family, bars, report.survivor.rule, weeks, fee, slip, input.funding);
        row.family = report.family;
        stresses.push(row);
      });
    }
    return { reports: reports, crashWeeks: weeks.map(function (w) { return { ret: w.ret }; }), stresses: stresses };
  }

  root.TraderFloLab = {
    riskBreach: riskBreach,
    donchianSignals: donchianSignals,
    fadeSignals: fadeSignals,
    fundingSignals: fundingSignals,
    simulate: simulate,
    crashWeeks: crashWeeks,
    runLab: runLab
  };
})(typeof window !== "undefined" ? window : globalThis);
