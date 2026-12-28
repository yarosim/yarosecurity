/* Paper approval tickets. Prices are rounded with integer arithmetic. A ticket approves once. */
(function (root) {
  "use strict";

  function places(step) {
    var text = String(step);
    var dot = text.indexOf(".");
    return dot < 0 ? 0 : text.length - dot - 1;
  }

  function parseDec(value, scale) {
    var text = String(value).trim();
    var neg = text[0] === "-";
    if (neg) text = text.slice(1);
    var bits = text.split(".");
    var whole = bits[0] || "0";
    var frac = (bits[1] || "").replace(/\D/g, "");
    frac = frac.slice(0, scale).padEnd(scale, "0");
    var bi = BigInt(whole || "0") * (10n ** BigInt(scale)) + BigInt(frac || "0");
    return neg ? -bi : bi;
  }

  function formatDec(value, scale) {
    var neg = value < 0n;
    var bi = neg ? -value : value;
    var base = 10n ** BigInt(scale);
    var whole = bi / base;
    var frac = (bi % base).toString().padStart(scale, "0");
    var text = scale ? whole.toString() + "." + frac : whole.toString();
    return neg ? "-" + text : text;
  }

  function roundDown(value, step) {
    var scale = places(step);
    var v = parseDec(value, scale);
    var s = parseDec(step, scale);
    if (s <= 0n) throw new Error("tick must be positive");
    var units = v / s;
    return formatDec(units * s, scale);
  }

  function propose(intent) {
    var tick = intent.tick || "0.01";
    var step = intent.step || "0.0001";
    var price = roundDown(intent.limit, tick);
    var qty = roundDown(intent.qty, step);
    var px = Number(price);
    var q = Number(qty);
    var feeRate = Number(intent.feeRate || 0);
    var fee = px * q * feeRate;
    var spend = px * q + fee;
    var ticket = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      symbol: intent.symbol || "",
      side: intent.side || "buy",
      limit: price,
      qty: qty,
      tick: tick,
      step: step,
      feeRate: feeRate,
      fee: fee,
      spend: spend,
      cap: Number(intent.cap),
      minNotional: Number(intent.minNotional || 1),
      status: "waiting approval",
      approved: false,
      used: false,
      expiresAt: null,
      filledQty: "0",
      canceledQty: "0",
      cashBefore: null,
      cashAfter: null
    };
    if (!(q > 0) || !(px > 0)) ticket.status = "rejected";
    else if (px * q < ticket.minNotional) ticket.status = "rejected";
    else if (spend > ticket.cap) ticket.status = "rejected";
    ticket.reason = ticket.status === "rejected" ? "rounded size fails the minimum or the spend cap" : "rounded to the paper tick and step";
    return ticket;
  }

  function approve(ticket, now) {
    if (!ticket || ticket.status !== "waiting approval" || ticket.approved) return { ok: false, error: "approval is single use" };
    ticket.approved = true;
    ticket.approvedAt = now || Date.now();
    ticket.expiresAt = ticket.approvedAt + 60 * 1000;
    return { ok: true, ticket: ticket };
  }

  function submit(ticket, market, now) {
    var clock = now || Date.now();
    if (!ticket.approved) return { ok: false, error: "not approved" };
    if (ticket.used) return { ok: false, error: "retry refused" };
    if (ticket.expiresAt && clock > ticket.expiresAt) {
      ticket.status = "expired";
      return { ok: false, ticket: ticket };
    }
    ticket.used = true;
    ticket.status = "submitting";
    if (!market || !(Number(market.price) > 0)) {
      ticket.status = "unresolved";
      return { ok: false, ticket: ticket, error: "price missing; not retried" };
    }
    var limit = Number(ticket.limit);
    var mkt = Number(market.price);
    if (ticket.side === "buy" && mkt > limit) {
      ticket.status = "open";
      return { ok: true, ticket: ticket };
    }
    if (ticket.side === "sell" && mkt < limit) {
      ticket.status = "open";
      return { ok: true, ticket: ticket };
    }
    var qty = Number(ticket.qty);
    var liq = Number(market.liq);
    var notional = qty * mkt;
    var costs = (typeof root !== "undefined" && root.TraderFloCosts) ? root.TraderFloCosts.load() : { maxPoolPct: 2, slipPct: 0.5, feePct: 1.25, networkUsd: 0 };
    var maxShare = (costs.maxPoolPct || 2) / 100;
    var room = liq > 0 ? liq * maxShare : notional;
    if (liq > 0 && notional > room) {
      ticket.status = "rejected";
      ticket.reason = "ticket exceeds " + (costs.maxPoolPct || 2) + "% of estimated pool liquidity";
      return { ok: false, ticket: ticket, error: ticket.reason };
    }
    var fillQty = notional <= room ? qty : room / mkt;
    var filled = roundDown(String(fillQty), ticket.step);
    var filledN = Number(filled);
    if (!(filledN > 0)) {
      ticket.status = "rejected";
      ticket.reason = "nothing could be filled";
      return { ok: false, ticket: ticket };
    }
    var leftover = roundDown(String(Math.max(0, qty - filledN)), ticket.step);
    ticket.filledQty = filled;
    ticket.canceledQty = leftover;
    var impact = liq > 0 ? notional / (liq / 2) : 0;
    var slip = (Number(costs.slipPct) || 0) / 100 + impact;
    var fillPx = ticket.side === "sell" ? mkt * (1 - slip) : mkt * (1 + slip);
    ticket.fillPrice = String(fillPx);
    ticket.impactPct = impact * 100;
    ticket.slipPct = costs.slipPct;
    ticket.networkUsd = costs.networkUsd;
    ticket.status = Number(leftover) > 0 ? "partially filled" : "filled";
    return { ok: true, ticket: ticket };
  }

  function cancel(ticket) {
    if (!ticket || ticket.status === "filled" || ticket.status === "canceled") return { ok: false, error: "cannot cancel" };
    if (ticket.status === "partially filled" || ticket.status === "open" || ticket.status === "waiting approval") {
      if (ticket.status !== "partially filled") ticket.canceledQty = ticket.qty;
      ticket.status = "canceled";
      return { ok: true, ticket: ticket };
    }
    return { ok: false, error: "cannot cancel" };
  }

  root.TraderFloTickets = {
    roundDown: roundDown,
    propose: propose,
    approve: approve,
    submit: submit,
    cancel: cancel
  };
})(typeof window !== "undefined" ? window : globalThis);
