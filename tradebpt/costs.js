/* Paper trading-cost and liquidity model. Simulated fills only.
   Defaults are documented assumptions, not measured live fills and not a track record.

   feePct 1.25: a 27 Nov 2026 r/algotradingcrypto post reported pump.fun paper
   round trips near 6% with about 1.25% fee each way plus slippage and tips:
   https://www.reddit.com/r/algotradingcrypto/comments/1y70i72/
   Meme terminals such as Axiom, Photon and GMGN are commonly described as
   charging about 1% per trade; 1.25% is the more conservative default.
   Reckon Trades documents a 1% platform fee plus pool fee
   (1.25% on the pump.fun curve, 0.30% after migration):
   https://reckontrades.com/guides/best-meme-coin-paper-trading-tools

   slipPct 0.50: residual spread / tip assumption after pool impact. User-editable.

   networkUsd 0: optional fixed network or priority fee per fill. Left at 0
   because a public write-up of new Solana pools treated network fees as
   negligible next to slippage:
   https://www.reddit.com/r/algotradingcrypto/comments/1y1o6t0/

   maxPoolPct 2: block a ticket larger than 2% of reported pool liquidity USD.
   Assumption so a paper ticket cannot pretend a thin pool absorbs size.

   Pool impact uses the constant-product approximation
   impact ≈ sizeUsd / (liquidityUsd / 2). That is an estimate from DexScreener
   or GeckoTerminal liquidity, not a live route quote. */
(function (root) {
  "use strict";

  var STORE_ID = "traderflo_costs_v1";
  var DEFAULTS = Object.freeze({
    feePct: 1.25,
    slipPct: 0.5,
    networkUsd: 0,
    maxPoolPct: 2
  });

  function clamp(n, min, max, fallback) {
    var v = Number(n);
    if (!isFinite(v)) return fallback;
    if (v < min) return min;
    if (v > max) return max;
    return v;
  }

  function normalize(input) {
    var src = input || {};
    return {
      feePct: clamp(src.feePct, 0, 20, DEFAULTS.feePct),
      slipPct: clamp(src.slipPct, 0, 20, DEFAULTS.slipPct),
      networkUsd: clamp(src.networkUsd, 0, 1000, DEFAULTS.networkUsd),
      maxPoolPct: clamp(src.maxPoolPct, 0.1, 50, DEFAULTS.maxPoolPct)
    };
  }

  function load() {
    try {
      if (typeof localStorage === "undefined") return normalize(DEFAULTS);
      var raw = localStorage.getItem(STORE_ID);
      if (!raw) return normalize(DEFAULTS);
      return normalize(JSON.parse(raw));
    } catch (e) {
      return normalize(DEFAULTS);
    }
  }

  function save(input) {
    var next = normalize(input);
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(STORE_ID, JSON.stringify(next));
    } catch (e) { /* private mode */ }
    return next;
  }

  function impactFraction(sizeUsd, liquidityUsd) {
    var size = Number(sizeUsd);
    var liq = Number(liquidityUsd);
    if (!(size > 0) || !(liq > 0)) return null;
    return size / (liq / 2);
  }

  function poolSharePct(sizeUsd, liquidityUsd) {
    var size = Number(sizeUsd);
    var liq = Number(liquidityUsd);
    if (!(size > 0) || !(liq > 0)) return null;
    return (size / liq) * 100;
  }

  function quote(input) {
    var costs = normalize(input && input.costs ? input.costs : load());
    var side = input && input.side === "sell" ? "sell" : "buy";
    var price = Number(input && input.price);
    var notional = Number(input && input.notional);
    var liq = input && input.liquidityUsd != null ? Number(input.liquidityUsd) : null;
    var maxSlipPct = input && input.maxSlipPct != null ? Number(input.maxSlipPct) : null;
    var feeRate = costs.feePct / 100;
    var slip = costs.slipPct / 100;
    var impact = liq > 0 ? impactFraction(notional, liq) : null;
    var share = liq > 0 ? poolSharePct(notional, liq) : null;
    var warnings = [];
    var blocked = false;
    var reason = "";

    if (!(price > 0) || !(notional > 0)) {
      return { ok: false, blocked: true, reason: "Simulated fill rejected: price or size is missing.", costs: costs };
    }

    if (liq > 0 && share > costs.maxPoolPct) {
      blocked = true;
      reason = "Simulated fill blocked: ticket is " + share.toFixed(2) + "% of estimated pool liquidity, above the " + costs.maxPoolPct + "% cap. Estimate only.";
    } else if (liq > 0 && share > costs.maxPoolPct * 0.5) {
      warnings.push("Ticket is " + share.toFixed(2) + "% of estimated pool liquidity. Impact is an estimate.");
    }

    if (!(liq > 0)) {
      warnings.push("Pool liquidity was not reported, so price impact is not estimated. User slippage still applies.");
    }

    var totalSlip = slip + (impact || 0);
    if (!blocked && maxSlipPct != null && isFinite(maxSlipPct) && totalSlip > maxSlipPct / 100) {
      blocked = true;
      reason = "Simulated fill rejected: estimated slippage plus impact " + (totalSlip * 100).toFixed(2) + "% is above the " + maxSlipPct + "% cap.";
    }

    var fillPrice = side === "sell" ? price * (1 - totalSlip) : price * (1 + totalSlip);
    if (!(fillPrice > 0)) {
      blocked = true;
      reason = "Simulated fill rejected: price after estimated slippage is not usable.";
    }

    var feeUsd = notional * feeRate;
    var networkUsd = costs.networkUsd;
    var totalCostUsd = feeUsd + networkUsd + notional * totalSlip;
    var breakEvenMovePct = breakEven({
      price: price,
      spend: notional,
      liquidityUsd: liq,
      costs: costs
    });

    return {
      ok: !blocked,
      blocked: blocked,
      reason: reason,
      warnings: warnings,
      side: side,
      midPrice: price,
      fillPrice: fillPrice,
      notional: notional,
      feeUsd: feeUsd,
      networkUsd: networkUsd,
      slipPct: costs.slipPct,
      impactPct: impact == null ? null : impact * 100,
      impactEstimate: impact != null,
      totalSlipPct: totalSlip * 100,
      poolSharePct: share,
      liquidityUsd: liq > 0 ? liq : null,
      totalCostUsd: totalCostUsd,
      breakEvenMovePct: breakEvenMovePct,
      costs: costs,
      label: "Simulated, not financial advice. Costs and pool impact are estimates."
    };
  }

  function breakEven(input) {
    var costs = normalize(input && input.costs ? input.costs : load());
    var price = Number(input && input.price);
    var spend = Number(input && input.spend);
    var liq = input && input.liquidityUsd != null ? Number(input.liquidityUsd) : null;
    if (!(price > 0) || !(spend > 0)) return null;
    var feeBuy = spend * (costs.feePct / 100) + costs.networkUsd;
    var buyImpact = liq > 0 ? impactFraction(spend, liq) : 0;
    var buySlip = costs.slipPct / 100 + (buyImpact || 0);
    var buyFill = price * (1 + buySlip);
    var qty = buyFill > 0 ? (spend - feeBuy) / buyFill : 0;
    if (!(qty > 0)) return null;
    var sellImpact = liq > 0 ? impactFraction(qty * price, liq) : 0;
    var slip = costs.slipPct / 100 + (sellImpact || 0);
    var denom = qty * (1 - slip) * (1 - costs.feePct / 100);
    if (!(denom > 0) || slip >= 1) return null;
    var exitMid = (spend + costs.networkUsd) / denom;
    return (exitMid / price - 1) * 100;
  }

  function roundTrip(input) {
    var costs = normalize(input && input.costs ? input.costs : load());
    var entry = Number(input && input.entryPrice);
    var exit = Number(input && input.exitPrice);
    var spend = Number(input && input.spend);
    var liq = input && input.liquidityUsd != null ? Number(input.liquidityUsd) : null;
    var buy = quote({ side: "buy", price: entry, notional: spend, liquidityUsd: liq, costs: costs });
    if (!buy.ok && buy.blocked && !(input && input.ignoreBlock)) {
      return { ok: false, reason: buy.reason, buy: buy };
    }
    var feeBuy = spend * (costs.feePct / 100) + costs.networkUsd;
    var qty = (spend - feeBuy) / buy.fillPrice;
    var sellNotional = qty * exit;
    var sell = quote({ side: "sell", price: exit, notional: sellNotional, liquidityUsd: liq, costs: costs });
    var grossProceeds = (spend / entry) * exit;
    var grossPnl = grossProceeds - spend;
    var sellGross = qty * sell.fillPrice;
    var feeSell = sellGross * (costs.feePct / 100) + costs.networkUsd;
    var proceeds = sellGross - feeSell;
    var netPnl = proceeds - spend;
    return {
      ok: true,
      qty: qty,
      buy: buy,
      sell: sell,
      grossPnl: grossPnl,
      netPnl: netPnl,
      costDrag: grossPnl - netPnl,
      proceeds: proceeds,
      breakEvenMovePct: breakEven({ price: entry, spend: spend, liquidityUsd: liq, costs: costs }),
      label: "Simulated, not financial advice."
    };
  }

  function formatQuote(q) {
    if (!q) return "";
    var bits = [
      "Gross mid " + q.midPrice,
      "fill " + (q.fillPrice != null ? q.fillPrice.toPrecision(6) : "—"),
      "fee " + q.feeUsd.toFixed(4),
      "network " + q.networkUsd.toFixed(4),
      "slip " + q.slipPct.toFixed(2) + "%"
    ];
    if (q.impactPct != null) bits.push("est. impact " + q.impactPct.toFixed(2) + "%");
    if (q.poolSharePct != null) bits.push("pool share " + q.poolSharePct.toFixed(2) + "%");
    if (q.breakEvenMovePct != null) bits.push("break-even move " + q.breakEvenMovePct.toFixed(2) + "%");
    bits.push("SIMULATED");
    return bits.join(" · ");
  }

  root.TraderFloCosts = {
    STORE_ID: STORE_ID,
    DEFAULTS: DEFAULTS,
    normalize: normalize,
    load: load,
    save: save,
    impactFraction: impactFraction,
    poolSharePct: poolSharePct,
    quote: quote,
    breakEven: breakEven,
    roundTrip: roundTrip,
    formatQuote: formatQuote
  };
})(typeof window !== "undefined" ? window : globalThis);
