/* Simulated performance summary. A null Sharpe means the return series had no variation. */
(function (root) {
  "use strict";

  function mean(xs) {
    if (!xs.length) return 0;
    return xs.reduce(function (s, v) { return s + v; }, 0) / xs.length;
  }

  function stats(equity, buyHold, trades, exposure, bars) {
    var rets = [];
    for (var i = 1; i < equity.length; i++) {
      if (equity[i - 1] > 0) rets.push(equity[i] / equity[i - 1] - 1);
    }
    var avg = mean(rets);
    var variance = mean(rets.map(function (r) { return (r - avg) * (r - avg); }));
    var sd = Math.sqrt(variance);
    var downside = rets.filter(function (r) { return r < 0; });
    var dAvg = 0;
    var dVar = mean(downside.map(function (r) { return r * r; }));
    var dsd = Math.sqrt(dVar);
    var days = Math.max((bars && bars.length > 1 ? (bars[bars.length - 1].t - bars[0].t) / 86400000 : equity.length), 1);
    var start = equity[0] || 1;
    var end = equity[equity.length - 1] || start;
    var bhEnd = buyHold && buyHold.length ? buyHold[buyHold.length - 1] : null;
    var peak = start;
    var maxDd = 0;
    var dd = equity.map(function (v) {
      if (v > peak) peak = v;
      var drop = peak > 0 ? (peak - v) / peak : 0;
      if (drop > maxDd) maxDd = drop;
      return drop;
    });
    var wins = (trades || []).filter(function (t) { return t.ret > 0; });
    var losses = (trades || []).filter(function (t) { return t.ret < 0; });
    var grossWin = wins.reduce(function (s, t) { return s + t.ret; }, 0);
    var grossLoss = losses.reduce(function (s, t) { return s + t.ret; }, 0);
    return {
      totalReturn: start > 0 ? end / start - 1 : 0,
      buyHoldReturn: bhEnd == null ? null : bhEnd / (buyHold[0] || 1) - 1,
      cagr: start > 0 && end > 0 ? Math.pow(end / start, 365 / days) - 1 : null,
      sharpe: sd === 0 ? null : (avg / sd) * Math.sqrt(365),
      sortino: dsd === 0 ? null : ((avg - dAvg) / dsd) * Math.sqrt(365),
      maxDrawdown: maxDd,
      winRate: trades && trades.length ? wins.length / trades.length : null,
      profitFactor: losses.length ? grossWin / Math.abs(grossLoss) : null,
      exposure: exposure == null ? null : exposure,
      drawdown: dd,
      equity: equity
    };
  }

  function monthly(bars, equity, buyHold) {
    var buckets = {};
    function bucket(series, i, key) {
      if (!buckets[key]) buckets[key] = {};
      if (buckets[key][series] == null) buckets[key][series] = { first: equity && series === "s" ? equity[i] : buyHold[i], last: null };
      var row = buckets[key][series];
      row.last = series === "s" ? equity[i] : buyHold[i];
    }
    for (var i = 0; i < (bars || []).length && i < equity.length; i++) {
      var key = new Date(bars[i].t).toISOString().slice(0, 7);
      bucket("s", i, key);
      if (buyHold) buckets[key].b = buckets[key].b || { first: buyHold[i], last: buyHold[i] };
      if (buyHold) buckets[key].b.last = buyHold[i];
    }
    return Object.keys(buckets).sort().map(function (key) {
      var s = buckets[key].s;
      var b = buckets[key].b;
      return {
        month: key,
        strategy: s && s.first ? s.last / s.first - 1 : null,
        buyHold: b && b.first ? b.last / b.first - 1 : null
      };
    });
  }

  function pct(n) {
    if (n == null || !isFinite(n)) return "not defined";
    return (n * 100).toFixed(2) + "%";
  }

  function toCsv(summary, months) {
    var lines = ["metric,value", "total_return," + summary.totalReturn, "cagr," + summary.cagr, "sharpe," + summary.sharpe, "sortino," + summary.sortino, "max_drawdown," + summary.maxDrawdown, "win_rate," + summary.winRate, "profit_factor," + summary.profitFactor, "exposure," + summary.exposure, "buy_and_hold," + summary.buyHoldReturn, "", "month,strategy,buy_and_hold"];
    (months || []).forEach(function (row) { lines.push(row.month + "," + row.strategy + "," + row.buyHold); });
    return lines.join("\n");
  }

  function toHtml(summary, months) {
    var rows = (months || []).map(function (row) {
      return "<tr><td>" + row.month + "</td><td>" + pct(row.strategy) + "</td><td>" + pct(row.buyHold) + "</td></tr>";
    }).join("");
    return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Simulated tearsheet</title></head><body><h1>Simulated tearsheet</h1><p>Paper results. Not a track record. Sharpe uses a 0% risk-free rate and a 365-day year. Bands use population standard deviation.</p><ul><li>Total return " + pct(summary.totalReturn) + "</li><li>CAGR " + pct(summary.cagr) + "</li><li>Sharpe " + (summary.sharpe == null ? "not defined" : summary.sharpe.toFixed(2)) + "</li><li>Sortino " + (summary.sortino == null ? "not defined" : summary.sortino.toFixed(2)) + "</li><li>Max drawdown " + pct(summary.maxDrawdown) + "</li><li>Win rate " + pct(summary.winRate) + "</li><li>Profit factor " + (summary.profitFactor == null ? "not defined" : summary.profitFactor.toFixed(2)) + "</li><li>Exposure " + pct(summary.exposure) + "</li><li>Buy and hold " + pct(summary.buyHoldReturn) + "</li></ul><table><tr><th>Month</th><th>Strategy</th><th>Buy and hold</th></tr>" + rows + "</table></body></html>";
  }

  root.TraderFloTear = { stats: stats, monthly: monthly, pct: pct, toCsv: toCsv, toHtml: toHtml };
})(typeof window !== "undefined" ? window : globalThis);
