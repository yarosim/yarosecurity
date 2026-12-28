(function () {
  "use strict";
  var F = window.TraderFlo;
  var worker = new Worker("lab-worker.js");
  var last = null;

  function note(text, bad) {
    var el = document.getElementById("lab-note");
    el.textContent = text;
    el.className = bad ? "alert" : "source-note";
  }

  function families() {
    if (!F.allows("pro")) return ["donchian"];
    return ["donchian", "fade", "funding"];
  }

  function loadCandles() {
    var product = document.getElementById("lab-market").value;
    var end = Math.floor(Date.now() / 1000);
    var start = end - 86400 * 180;
    note("Loading daily candles…");
    return F.fetchJson("https://api.exchange.coinbase.com/products/" + product + "/candles?granularity=86400&start=" + start + "&end=" + end).then(function (rows) {
      if (!Array.isArray(rows)) throw new Error("Coinbase did not return candles.");
      return rows.map(function (row) {
        return { t: Number(row[0]) * 1000, l: Number(row[1]), h: Number(row[2]), o: Number(row[3]), c: Number(row[4]), v: Number(row[5]) };
      }).filter(function (bar) { return bar.c > 0; }).sort(function (a, b) { return a.t - b.t; });
    });
  }

  function loadFunding(bars) {
    if (!F.allows("pro")) return Promise.resolve([]);
    var coin = document.getElementById("lab-market").value.indexOf("ETH") === 0 ? "ETH" : "BTC";
    var start = bars.length ? bars[0].t : Date.now() - 86400000 * 180;
    return F.fetchJson("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ type: "fundingHistory", coin: coin, startTime: start })
    }).then(function (rows) {
      if (!Array.isArray(rows)) return [];
      return rows.map(function (row) { return { t: Number(row.time), rate: Number(row.fundingRate) }; }).filter(function (row) { return isFinite(row.rate); });
    }).catch(function () { return []; });
  }

  function render(result, source) {
    last = { result: result, source: source };
    var body = document.getElementById("lab-ledger");
    body.replaceChildren();
    result.reports.forEach(function (report) {
      if (report.unavailable) {
        var tr = document.createElement("tr");
        var td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = report.family + " unavailable: " + (report.rounds[0] && report.rounds[0].reason);
        tr.appendChild(td);
        body.appendChild(tr);
        return;
      }
      report.rounds.forEach(function (round) {
        var tr = document.createElement("tr");
        [report.family, String(round.round), round.decision, (round.oosReturn * 100).toFixed(2) + "%", round.reason].forEach(function (value) {
          var td = document.createElement("td");
          td.textContent = value;
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
    });
    var grad = document.getElementById("lab-graduate");
    var ok = result.reports.some(function (report) { return report.graduated; });
    grad.textContent = ok ? "A rule set survived 3 rounds. It can be watched on the paper desk. It is still simulated." : "Nothing graduated. A killed round stops that family.";
    var survivor = result.reports.filter(function (report) { return report.equity; })[0];
    var basic = document.getElementById("lab-basic");
    if (!survivor) {
      basic.textContent = "No equity curve.";
      return;
    }
    var tear = window.TraderFloTear.stats(survivor.equity, null, survivor.trades, survivor.survivor.result.exposure, null);
    var costs = window.TraderFloCosts ? window.TraderFloCosts.load() : { feePct: 1.25, slipPct: 0.5, networkUsd: 0 };
    var be = window.TraderFloCosts ? window.TraderFloCosts.breakEven({ price: 1, spend: 10000, costs: costs }) : null;
    basic.textContent = "Simulated net return " + window.TraderFloTear.pct(tear.totalReturn) + ". Gross return " + window.TraderFloTear.pct(survivor.grossReturn) + ". Cost drag " + ((survivor.costDrag || 0) * 100).toFixed(2) + "% of unit capital. Break-even move " + (be == null ? "—" : be.toFixed(2) + "%") + ". Max drawdown " + window.TraderFloTear.pct(tear.maxDrawdown) + ". Win rate " + window.TraderFloTear.pct(tear.winRate) + ". Simulated, not financial advice.";
    if (F.allows("elite") && result.stresses) {
      var stress = document.getElementById("lab-stress");
      stress.hidden = false;
      stress.textContent = result.stresses.map(function (row) {
        return row.family + ": " + (row.available ? "worst weeks " + (row.ret * 100).toFixed(2) + "% on " + row.bars + " bars" : row.reason);
      }).join(" ");
    }
    if (F.allows("elite") && result.reports.filter(function (r) { return r.equity; }).length >= 2) {
      var curves = result.reports.filter(function (r) { return r.equity; }).map(function (r) { return r.equity; });
      var alloc = window.TraderFloPortfolio.allocate(curves, document.getElementById("lab-method").value, 0.001);
      var box = document.getElementById("lab-alloc");
      box.hidden = !alloc.ok;
      if (alloc.ok) box.textContent = "Weights " + alloc.weights.map(function (w) { return (w * 100).toFixed(1) + "%"; }).join(", ") + ". Fee drag " + (alloc.feeDrag * 100).toFixed(2) + "% of paper capital for the initial deployment.";
    }
    document.getElementById("lab-export").hidden = !F.allows("elite");
  }

  worker.onmessage = function (event) {
    if (!event.data.ok) {
      note(event.data.error || "The lab failed.", true);
      return;
    }
    note(lastSource + ". Signals use only closed bars and fill on the next close. Simulated.");
    render(event.data.result, lastSource);
  };

  if (window.TraderFloCosts) {
    var saved = window.TraderFloCosts.load();
    document.getElementById("lab-fee").value = saved.feePct;
    document.getElementById("lab-slip").value = saved.slipPct;
    document.getElementById("lab-network").value = saved.networkUsd;
  }

  var lastSource = "";
  document.getElementById("lab-run").addEventListener("click", function () {
    document.getElementById("lab-run").disabled = true;
    loadCandles().then(function (bars) {
      lastSource = "Coinbase " + document.getElementById("lab-market").value + " daily candles (" + bars.length + ")";
      return loadFunding(bars).then(function (funding) {
        if (!funding.length) lastSource += ". Funding carry will be marked unavailable if the public history is empty.";
        var costs = window.TraderFloCosts ? window.TraderFloCosts.save({
          feePct: Number(document.getElementById("lab-fee").value),
          slipPct: Number(document.getElementById("lab-slip").value),
          networkUsd: Number(document.getElementById("lab-network").value),
          maxPoolPct: window.TraderFloCosts.load().maxPoolPct
        }) : { feePct: 1.25, slipPct: 0.5, networkUsd: 0 };
        worker.postMessage({
          bars: bars,
          funding: funding,
          families: families(),
          feeRate: costs.feePct / 100,
          slip: costs.slipPct / 100,
          networkUsd: costs.networkUsd,
          capital: 10000,
          stress: F.allows("elite")
        });
      });
    }).catch(function (err) {
      note(err.message || "Candles could not be loaded.", true);
    }).then(function () { document.getElementById("lab-run").disabled = false; });
  });

  document.getElementById("lab-export").addEventListener("click", function () {
    if (!F.allows("elite") || !last) return;
    var report = last.result.reports.filter(function (item) { return item.equity; })[0];
    if (!report) return;
    var tear = window.TraderFloTear.stats(report.equity, report.equity, report.trades, report.survivor.result.exposure, null);
    var html = window.TraderFloTear.toHtml(tear, []);
    var blob = new Blob([html], { type: "text/html" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "traderflo-tearsheet.html";
    document.body.appendChild(a);
    a.click();
    a.remove();
    var csv = new Blob([window.TraderFloTear.toCsv(tear, [])], { type: "text/csv" });
    var url2 = URL.createObjectURL(csv);
    var b = document.createElement("a");
    b.href = url2;
    b.download = "traderflo-tearsheet.csv";
    document.body.appendChild(b);
    b.click();
    b.remove();
  });

  if (!F.allows("pro")) document.getElementById("lab-tier").textContent = "Free runs one Donchian family and a basic tearsheet. Pro runs the full scout, judge, and risk loop.";
  else if (!F.allows("elite")) document.getElementById("lab-tier").textContent = "Pro runs every family through three survival rounds. Elite adds the crash-week stress and full export.";
  else document.getElementById("lab-tier").textContent = "Elite includes the crash-week stress suite, the allocator, and tearsheet export.";
})();
