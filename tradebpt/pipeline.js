/* Six-stage paper bot. The scanner can only flag. Unknown rug data fails. */
(function (root) {
  "use strict";

  var RISK_GATE = Object.freeze({
    dailyLossFraction: 0.04,
    maxPositionFraction: 0.25,
    maxTradesPerMonth: 120,
    maxSlippage: 0.02
  });

  function scannerApi() {
    function flag(coin, settings) {
      var cfg = settings || {};
      if (!coin || !(Number(coin.price) > 0)) {
        return { flag: false, reason: "no live price, so nothing was flagged" };
      }
      var spikePct = cfg.volumeSpikePct == null ? 8 : Number(cfg.volumeSpikePct);
      var ageMs = coin.createdAt ? Date.now() - Number(coin.createdAt) : null;
      var isNew = ageMs != null && ageMs >= 0 && ageMs <= (cfg.newPairHours == null ? 24 : Number(cfg.newPairHours)) * 3600000;
      var spiked = coin.change5m != null && Math.abs(Number(coin.change5m)) >= spikePct;
      if (!isNew && !spiked) {
        return { flag: false, reason: "not a new pair and no volume spike" };
      }
      return {
        flag: true,
        reason: spiked ? "flagged for a volume spike" : "flagged as a new pair",
        coinId: coin.pairAddress || coin.symbol || ""
      };
    }
    return Object.freeze({ flag: flag });
  }

  var scanner = scannerApi();

  function hasKey(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function rugCheck(coin, report, settings) {
    var cfg = settings || {};
    var checks = [];
    function add(name, status, detail) {
      checks.push({ name: name, status: status, detail: detail });
    }
    var risks = report && Array.isArray(report.risks) ? report.risks : null;
    var sellTest = report && hasKey(report, "sellTest") ? report.sellTest : undefined;
    if (!report || (risks == null && sellTest === undefined)) {
      add("honeypot", "unknown", "no RugCheck risk list and no sell-test signal");
    } else {
      var text = (risks || []).map(function (risk) {
        return ((risk && risk.name) || "") + " " + ((risk && risk.description) || "");
      }).join(" ").toLowerCase();
      var flagged = /honeypot|cannot sell|can't sell|failed sell|sell fail/.test(text) || sellTest === false;
      if (flagged) add("honeypot", "fail", "honeypot or failed-sell signal");
      else add("honeypot", "pass", sellTest === true ? "sell test passed" : "no honeypot risk in the report");
    }
    var top = report && (report.top10Pct != null ? Number(report.top10Pct) : null);
    if (report && top == null && Array.isArray(report.topHolders)) {
      top = report.topHolders.slice(0, 10).reduce(function (sum, holder) {
        return sum + (Number(holder.pct) || 0);
      }, 0);
    }
    var topMax = cfg.top10MaxPct == null ? 40 : Number(cfg.top10MaxPct);
    if (top == null || !isFinite(top)) add("top10", "unknown", "top-10 holder percent was not in the report");
    else if (top > topMax) add("top10", "fail", "top-10 holders are " + top.toFixed(1) + "%");
    else add("top10", "pass", "top-10 holders are " + top.toFixed(1) + "%");
    if (!report || !hasKey(report, "mintAuthority")) add("mint", "unknown", "mint authority was not reported");
    else if (report.mintAuthority) add("mint", "fail", "mint authority is present");
    else add("mint", "pass", "mint authority is none");
    if (!report || !hasKey(report, "freezeAuthority")) add("freeze", "unknown", "freeze authority was not reported");
    else if (report.freezeAuthority) add("freeze", "fail", "freeze authority is present");
    else add("freeze", "pass", "freeze authority is none");
    var liq = coin && coin.liq != null ? Number(coin.liq) : null;
    var minLiq = cfg.minLiquidity == null ? 8000 : Number(cfg.minLiquidity);
    if (liq == null || !isFinite(liq)) add("liquidity", "unknown", "pool liquidity was not reported");
    else if (liq < minLiq) add("liquidity", "fail", "liquidity is below the minimum");
    else add("liquidity", "pass", "liquidity clears the minimum");
    var failed = checks.filter(function (item) { return item.status !== "pass"; });
    return {
      pass: failed.length === 0,
      checks: checks,
      reasons: failed.map(function (item) { return item.name + " " + item.status + ": " + item.detail; })
    };
  }

  function sizePosition(input) {
    var balance = Number(input.balance);
    var quality = Math.max(0, Math.min(1, Number(input.quality)));
    var bandMin = input.bandMin == null ? 0.24 : Number(input.bandMin);
    var bandMax = input.bandMax == null ? 0.37 : Number(input.bandMax);
    if (!(bandMax > bandMin)) bandMax = bandMin;
    var stop = Number(input.stopFraction);
    var dayStart = Number(input.dayStartEquity);
    var lost = Number(input.realizedLossToday) || 0;
    var uncapped = balance * (bandMin + (bandMax - bandMin) * quality);
    var caps = [];
    var maxPos = balance * RISK_GATE.maxPositionFraction;
    caps.push(maxPos);
    var budget = dayStart * RISK_GATE.dailyLossFraction - lost;
    if (!(budget > 0) || !(stop > 0)) caps.push(0);
    else caps.push(budget / stop);
    if ((Number(input.tradesThisMonth) || 0) >= RISK_GATE.maxTradesPerMonth) caps.push(0);
    var capped = Math.max(0, Math.min.apply(null, [uncapped].concat(caps)));
    return {
      uncapped: uncapped,
      capped: capped,
      bandMin: bandMin,
      bandMax: bandMax,
      reason: capped > 0
        ? "sized from setup quality, then capped by the locked risk gate"
        : "capped to zero by the locked risk gate"
    };
  }

  function slippageLimit(requested) {
    var value = requested == null ? RISK_GATE.maxSlippage : Number(requested);
    if (!isFinite(value) || value <= 0) value = RISK_GATE.maxSlippage;
    return Math.min(value, RISK_GATE.maxSlippage);
  }

  function previewFill(spend, liquidity, requestedMax) {
    var limit = slippageLimit(requestedMax);
    if (!(Number(liquidity) > 0) || !(Number(spend) > 0)) {
      return { skip: true, slippage: null, reason: "skipped: liquidity or size was missing, so slippage is unknown" };
    }
    /* Constant-product estimate: size / (liquidity/2). Labeled as an estimate. */
    var slippage = (Number(spend) / (Number(liquidity) / 2));
    if (slippage > limit) {
      return { skip: true, slippage: slippage, reason: "skipped: estimated pool impact " + (slippage * 100).toFixed(2) + "% is above " + (limit * 100).toFixed(2) + "%" };
    }
    return { skip: false, slippage: slippage, reason: "estimated pool impact " + (slippage * 100).toFixed(2) + "% is within the cap" };
  }

  function commit(log, entry) {
    if (!entry || typeof entry.reason !== "string" || !entry.reason.trim()) {
      return { ok: false, error: "no reason, no trade" };
    }
    var row = {
      t: entry.t || Date.now(),
      stage: entry.stage || "",
      action: entry.action || "",
      reason: entry.reason.trim(),
      symbol: entry.symbol || ""
    };
    log.push(row);
    return { ok: true, entry: row };
  }

  function closeAndMark(book, exit) {
    var logged = commit(book.log, { stage: "equity", action: "close", reason: exit && exit.reason, symbol: exit && exit.symbol });
    if (!logged.ok) return logged;
    var pnl = Number(exit.pnl);
    if (!isFinite(pnl)) return { ok: false, error: "no reason, no trade" };
    book.cash = Number(book.cash) + pnl;
    book.equityCurve = book.equityCurve || [];
    book.equityCurve.push({ t: Date.now(), equity: book.cash });
    return { ok: true, equity: book.cash, entry: logged.entry };
  }

  function run(coin, report, book, settings) {
    var log = book.log;
    var flagged = scanner.flag(coin, settings);
    var flagLog = commit(log, { stage: "scanner", action: flagged.flag ? "flag" : "pass", reason: flagged.reason, symbol: coin && coin.symbol });
    if (!flagLog.ok) return { ok: false, stage: "scanner", error: flagLog.error };
    if (!flagged.flag) return { ok: true, stage: "scanner", flagged: false };
    var rug = rugCheck(coin, report, settings);
    var rugReason = rug.pass ? "passed every rug check" : rug.reasons.join("; ");
    commit(log, { stage: "rug", action: rug.pass ? "pass" : "reject", reason: rugReason, symbol: coin && coin.symbol });
    if (!rug.pass) return { ok: true, stage: "rug", rejected: true, reasons: rug.reasons, checks: rug.checks };
    var sized = sizePosition({
      balance: book.cash,
      quality: coin.quality == null ? 0.5 : coin.quality,
      stopFraction: settings.stopFraction == null ? 0.2 : settings.stopFraction,
      dayStartEquity: book.dayStartEquity == null ? book.cash : book.dayStartEquity,
      realizedLossToday: book.realizedLossToday || 0,
      tradesThisMonth: book.tradesThisMonth || 0,
      bandMin: settings.bandMin,
      bandMax: settings.bandMax
    });
    commit(log, { stage: "sizer", action: "size", reason: sized.reason + "; uncapped " + sized.uncapped.toFixed(2) + " capped " + sized.capped.toFixed(2), symbol: coin && coin.symbol });
    if (!(sized.capped > 0)) return { ok: true, stage: "sizer", sized: sized, skipped: true };
    var preview = previewFill(sized.capped, coin.liq, settings.maxSlippage);
    commit(log, { stage: "executor", action: preview.skip ? "skip" : "open", reason: preview.reason, symbol: coin && coin.symbol });
    if (preview.skip) return { ok: true, stage: "executor", skipped: true, preview: preview, sized: sized };
    return { ok: true, stage: "executor", open: true, spend: sized.capped, sized: sized, preview: preview, reason: preview.reason };
  }

  root.TraderFloPipeline = {
    RISK_GATE: RISK_GATE,
    scanner: scanner,
    rugCheck: rugCheck,
    sizePosition: sizePosition,
    previewFill: previewFill,
    slippageLimit: slippageLimit,
    commit: commit,
    closeAndMark: closeAndMark,
    run: run
  };
})(typeof window !== "undefined" ? window : globalThis);
