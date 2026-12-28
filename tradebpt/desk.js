(function () {
  "use strict";

  var KEY = "traderflo_desk_v1";
  var F = window.TraderFlo;
  var ui = {
    rows: [],
    fresh: {},
    selected: null,
    candles: [],
    prints: [],
    chart: null,
    series: null,
    tf: "5",
    modules: {},
    sources: { scan: "", pairs: "", tape: "" },
    rugByMint: {},
    rejected: []
  };

  function defaultBot(id) {
    return {
      id: id,
      name: "Bot " + id,
      enabled: false,
      copy: 100,
      buyFee: 1.25,
      sl: 20,
      tp: 50,
      maxPosition: 250,
      minLiq: 8000,
      minMc: 10000,
      maxMc: 5000000,
      minVol: 2000,
      minAgeMin: 20,
      maxMcToLiq: 30,
      extreme: 150,
      maxSlip: 3
    };
  }

  var PRESETS = {
    Conservative: { copy: 50, buyFee: 1.25, sl: 10, tp: 20, maxPosition: 100, minLiq: 25000, minMc: 20000, maxMc: 2000000, minVol: 5000, minAgeMin: 60, maxMcToLiq: 15, extreme: 40, maxSlip: 1.5 },
    Balanced: { copy: 100, buyFee: 1.25, sl: 20, tp: 40, maxPosition: 200, minLiq: 8000, minMc: 10000, maxMc: 5000000, minVol: 2000, minAgeMin: 20, maxMcToLiq: 30, extreme: 150, maxSlip: 3 },
    Degen: { copy: 200, buyFee: 1.25, sl: 35, tp: 80, maxPosition: 400, minLiq: 1500, minMc: 1000, maxMc: 20000000, minVol: 200, minAgeMin: 2, maxMcToLiq: 80, extreme: 400, maxSlip: 8 }
  };

  function defaultState() {
    var now = Date.now();
    return {
      v: 1,
      started: now,
      startBalance: 1000,
      cash: 1000,
      positions: [],
      fills: [],
      equity: [{ t: now, equity: 1000 }],
      log: [],
      watched: [],
      blocked: [],
      bots: [defaultBot("A"), defaultBot("B"), defaultBot("C")],
      activeBot: "A"
    };
  }

  var state = load();

  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!saved || saved.v !== 1 || !Array.isArray(saved.bots)) return defaultState();
      saved.bots = ["A", "B", "C"].map(function (id, index) {
        return Object.assign(defaultBot(id), saved.bots[index] || {});
      });
      return saved;
    } catch (e) {
      return defaultState();
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode or quota */ }
  }

  function num(value) {
    if (value == null || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function money(n) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function compactUsd(n) {
    if (n == null || !isFinite(n)) return "—";
    var abs = Math.abs(n);
    var sign = n < 0 ? "-" : "";
    if (abs >= 1e9) return sign + "$" + (abs / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return sign + "$" + (abs / 1e6).toFixed(2) + "M";
    if (abs >= 1e3) return sign + "$" + (abs / 1e3).toFixed(1) + "K";
    return sign + "$" + abs.toFixed(2);
  }

  function formatPx(n) {
    if (n == null || !isFinite(n)) return "—";
    if (n >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
    if (n >= 1) return "$" + n.toFixed(2);
    if (n >= 0.01) return "$" + n.toFixed(4);
    return "$" + n.toPrecision(4);
  }

  function formatPct(n) {
    if (n == null || !isFinite(n)) return "—";
    return (n > 0 ? "+" : "") + n.toFixed(1) + "%";
  }

  function ageLabel(ms) {
    if (ms == null || !isFinite(ms)) return "—";
    var mins = Math.max(0, (Date.now() - ms) / 60000);
    if (mins < 60) return Math.round(mins) + "m";
    if (mins < 1440) return (mins / 60).toFixed(1) + "h";
    return (mins / 1440).toFixed(1) + "d";
  }

  function clock(ms) {
    try {
      return new Date(ms).toLocaleTimeString("en-US", { hour12: false, timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch (e) {
      return new Date(ms).toISOString().slice(11, 19);
    }
  }

  function elapsed() {
    var s = Math.max(0, Math.floor((Date.now() - state.started) / 1000));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
  }

  function activeBot() {
    for (var i = 0; i < state.bots.length; i++) if (state.bots[i].id === state.activeBot) return state.bots[i];
    return state.bots[0];
  }

  function allows(level) { return F && F.allows(level); }

  function botRunnable(bot) {
    if (!bot.enabled) return false;
    if (bot.id === "A") return allows("pro");
    return allows("elite");
  }

  function anyArmed() {
    return state.bots.some(botRunnable);
  }

  function log(message) {
    state.log.unshift({ t: Date.now(), message: message });
    if (state.log.length > 160) state.log.length = 160;
  }

  function setModule(id, mode, detail) {
    ui.modules[id] = { mode: mode, detail: detail || "" };
  }

  function readBotForm() {
    var bot = activeBot();
    function field(id, fallback) {
      var n = Number(document.getElementById(id).value);
      return isFinite(n) ? n : fallback;
    }
    bot.copy = Math.max(1, field("cfg-copy", bot.copy));
    bot.buyFee = Math.min(20, Math.max(0, field("cfg-fee", bot.buyFee)));
    if (window.TraderFloCosts) {
      var costs = window.TraderFloCosts.load();
      costs.feePct = bot.buyFee;
      costs.slipPct = Math.min(20, Math.max(0, field("cfg-base-slip", costs.slipPct)));
      costs.networkUsd = Math.min(1000, Math.max(0, field("cfg-network", costs.networkUsd)));
      costs.maxPoolPct = Math.min(50, Math.max(0.1, field("cfg-pool", costs.maxPoolPct)));
      window.TraderFloCosts.save(costs);
    }
    bot.sl = Math.min(95, Math.max(0.1, field("cfg-sl", bot.sl)));
    bot.tp = Math.min(500, Math.max(0.1, field("cfg-tp", bot.tp)));
    bot.maxPosition = Math.max(1, field("cfg-max", bot.maxPosition));
    bot.minLiq = Math.max(0, field("cfg-liq", bot.minLiq));
    bot.minMc = Math.max(0, field("cfg-minmc", bot.minMc));
    bot.maxMc = Math.max(bot.minMc, field("cfg-maxmc", bot.maxMc));
    bot.minVol = Math.max(0, field("cfg-vol", bot.minVol));
    bot.minAgeMin = Math.max(0, field("cfg-age", bot.minAgeMin));
    bot.maxMcToLiq = Math.max(1, field("cfg-ratio", bot.maxMcToLiq));
    bot.extreme = Math.max(1, field("cfg-extreme", bot.extreme));
    bot.maxSlip = Math.min(25, Math.max(0.1, field("cfg-slip", bot.maxSlip || 3)));
    save();
  }

  function applyPreset(name) {
    var preset = PRESETS[name];
    if (!preset) return;
    Object.assign(activeBot(), preset);
    save();
    fillBotForm();
    renderScanner();
    log(name + " paper preset applied to " + activeBot().name + ". Still simulated.");
  }

  function fillBotForm() {
    var bot = activeBot();
    var map = {
      "cfg-copy": bot.copy, "cfg-fee": bot.buyFee, "cfg-sl": bot.sl, "cfg-tp": bot.tp,
      "cfg-max": bot.maxPosition, "cfg-liq": bot.minLiq, "cfg-minmc": bot.minMc,
      "cfg-maxmc": bot.maxMc, "cfg-vol": bot.minVol, "cfg-age": bot.minAgeMin,
      "cfg-ratio": bot.maxMcToLiq, "cfg-extreme": bot.extreme, "cfg-slip": bot.maxSlip || 3
    };
    if (window.TraderFloCosts) {
      var costs = window.TraderFloCosts.load();
      map["cfg-fee"] = costs.feePct;
      map["cfg-base-slip"] = costs.slipPct;
      map["cfg-network"] = costs.networkUsd;
      map["cfg-pool"] = costs.maxPoolPct;
      bot.buyFee = costs.feePct;
    }
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = map[id];
    });
    document.querySelectorAll("[data-bot]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-bot") === bot.id ? "true" : "false");
    });
    var arm = document.getElementById("cfg-arm");
    arm.setAttribute("aria-pressed", bot.enabled ? "true" : "false");
    arm.textContent = bot.enabled ? "Bot armed" : "Arm paper bot";
    var note = document.getElementById("cfg-note");
    if (bot.id !== "A" && !allows("elite")) note.textContent = "Bots B and C run together only on Elite. Bot A is the Pro agent.";
    else if (!allows("pro")) note.textContent = "Arming the paper bot is a Pro feature. Manual buys on the chart stay on Free.";
    else note.textContent = "Armed bots paper-trade only while this tab is open. Stops pause when you disarm.";
  }

  function evaluate(row, bot) {
    var reasons = [];
    if (!(row.price > 0)) reasons.push("no live price");
    if (row.liq == null) reasons.push("no liquidity figure");
    else if (row.liq < bot.minLiq) reasons.push("liquidity under your minimum");
    if (row.mc == null) reasons.push("no market cap");
    else if (row.mc < bot.minMc || row.mc > bot.maxMc) reasons.push("market cap outside your range");
    var vol = row.vol == null ? null : row.vol;
    if (vol == null) reasons.push("no volume figure");
    else if (vol < bot.minVol) reasons.push("volume under your minimum");
    if (row.createdAt == null) reasons.push("pair age not reported");
    else if ((Date.now() - row.createdAt) / 60000 < bot.minAgeMin) reasons.push("younger than your minimum age");
    if (row.liq > 0 && row.mc != null && row.mc / row.liq > bot.maxMcToLiq) reasons.push("market cap is high versus reported liquidity");
    if (row.change5m != null && Math.abs(row.change5m) >= bot.extreme) reasons.push("5-minute move is outside your extreme band");
    return { ok: reasons.length === 0, reasons: reasons };
  }

  function equityNow() {
    var mtm = state.cash;
    state.positions.forEach(function (pos) {
      var px = ui.fresh[pos.pair] && ui.fresh[pos.pair].price;
      if (!(px > 0)) px = pos.last || pos.entry;
      mtm += pos.qty * px;
    });
    return mtm;
  }

  function rememberEquity() {
    var equity = equityNow();
    var last = state.equity[state.equity.length - 1];
    if (!last || Date.now() - last.t > 15000 || Math.abs(last.equity - equity) > 0.01) {
      state.equity.push({ t: Date.now(), equity: equity });
      if (state.equity.length > 240) state.equity.splice(0, state.equity.length - 240);
    }
    return equity;
  }

  function shortId(id) {
    return String(id).slice(-6);
  }

  function quoteFill(row, spend, side, bot) {
    if (!row || !(row.price > 0)) return { ok: false, reason: "Simulated fill rejected: no live price." };
    var liq = row.liq;
    var maxSlip = bot && bot.maxSlip != null ? bot.maxSlip : 3;
    if (!(liq > 0)) return { ok: false, reason: "Simulated fill rejected: pool liquidity was not reported, so slippage cannot be modeled." };
    var Costs = window.TraderFloCosts;
    var quoted = Costs ? Costs.quote({
      side: side,
      price: row.price,
      notional: spend,
      liquidityUsd: liq,
      maxSlipPct: maxSlip,
      costs: Costs.load()
    }) : null;
    if (quoted && !quoted.ok) return { ok: false, reason: quoted.reason, quote: quoted };
    var impact = quoted ? quoted.totalSlipPct / 100 : spend / (liq / 2);
    var hash = 0;
    var key = String(row.pairAddress || "");
    for (var i = 0; i < key.length; i++) hash = (hash + key.charCodeAt(i) * (i + 1)) % 23;
    if (impact > 0.01 && hash === 0) return { ok: false, reason: "Simulated fill failed: the modeled route did not clear. Paper only, nothing was sent on-chain." };
    var price = quoted ? quoted.fillPrice : (side === "sell" ? row.price * (1 - impact) : row.price * (1 + impact));
    if (!(price > 0)) return { ok: false, reason: "Simulated fill rejected: price after slippage is not usable." };
    return { ok: true, price: price, impact: impact, quote: quoted };
  }

  function paperBuy(row, usd, botId, manual, reason) {
    var why = String(reason || (manual ? "manual paper buy from the chart" : "")).trim();
    if (!why) throw new Error("no reason, no trade");
    var bot = state.bots.filter(function (b) { return b.id === botId; })[0] || activeBot();
    if (!row || !(row.price > 0)) throw new Error("No live price for that token.");
    if (state.positions.some(function (p) { return p.pair === row.pairAddress; })) throw new Error("That pair already has an open paper position.");
    var spend = Math.min(Number(usd) || 0, state.cash, bot.maxPosition);
    if (!(spend >= 1)) throw new Error("Paper size is below $1 or cash is too low.");
    var quote = quoteFill(row, spend, "buy", bot);
    if (!quote.ok) throw new Error(quote.reason);
    var costs = window.TraderFloCosts ? window.TraderFloCosts.load() : { feePct: bot.buyFee, networkUsd: 0 };
    var fee = spend * ((costs.feePct != null ? costs.feePct : bot.buyFee) / 100) + (Number(costs.networkUsd) || 0);
    var net = spend - fee;
    if (!(net > 0)) throw new Error("The fee uses the whole paper order.");
    var px = quote.price;
    var qty = net / px;
    state.cash -= spend;
    var grossCost = spend;
    var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    state.positions.push({
      id: id,
      pair: row.pairAddress,
      symbol: row.symbol,
      entry: px,
      last: row.price,
      qty: qty,
      cost: spend,
      liq: row.liq,
      mid: row.price,
      fee: fee,
      stop: px * (1 - bot.sl / 100),
      take: px * (1 + bot.tp / 100),
      opened: Date.now(),
      bot: manual ? "manual" : bot.id
    });
    state.fills.push({ id: id, t: Date.now(), side: "buy", symbol: row.symbol, usd: spend, price: px, pair: row.pairAddress, bot: manual ? "manual" : bot.id, pnl: null, impact: quote.impact, fee: fee, grossUsd: grossCost, networkUsd: Number(costs.networkUsd) || 0 });
    log(why + " Opened " + row.symbol + " for " + compactUsd(spend) + " at " + formatPx(px) + ".");
    rememberEquity();
    save();
  }

  function paperSell(pos, row, reason) {
    var price = row && row.price ? row.price : (typeof row === "number" ? row : 0);
    var book = row && row.price ? row : { price: price, liq: pos.liq, pairAddress: pos.pair };
    if (!(book.liq > 0) && pos.liq > 0) book.liq = pos.liq;
    if (!(book.price > 0)) throw new Error("No live price to close that paper position.");
    var bot = activeBot();
    var quote = quoteFill(book, pos.qty * book.price, "sell", bot);
    if (!quote.ok) throw new Error(quote.reason);
    var costs = window.TraderFloCosts ? window.TraderFloCosts.load() : { feePct: bot.buyFee, networkUsd: 0 };
    var gross = pos.qty * quote.price;
    var fee = gross * ((costs.feePct != null ? costs.feePct : bot.buyFee) / 100) + (Number(costs.networkUsd) || 0);
    var proceeds = gross - fee;
    var pnl = proceeds - pos.cost;
    var grossPnl = (pos.mid > 0 ? (pos.qty * book.price) : pos.qty * book.price) - (pos.mid > 0 ? pos.qty * pos.mid : pos.cost);
    state.cash += proceeds;
    state.positions = state.positions.filter(function (p) { return p.id !== pos.id; });
    state.fills.push({
      id: pos.id + "-x",
      t: Date.now(),
      side: "sell",
      symbol: pos.symbol,
      usd: proceeds,
      price: quote.price,
      pair: pos.pair,
      bot: pos.bot,
      pnl: pnl,
      grossPnl: grossPnl,
      costDrag: grossPnl - pnl,
      fee: fee,
      reason: reason || "close",
      impact: quote.impact
    });
    log("Simulated sell " + pos.symbol + " at " + formatPx(quote.price) + " (" + (reason || "close") + ") " + compactUsd(pnl) + ".");
    if (pnl < 0) state.realizedLossToday = (state.realizedLossToday || 0) + Math.abs(pnl);
    setModule("equity", "live", "curve updated");
    rememberEquity();
    save();
  }

  function findRow(pair) {
    for (var i = 0; i < ui.rows.length; i++) if (ui.rows[i].pairAddress === pair) return ui.rows[i];
    var fresh = ui.fresh[pair];
    return fresh ? { pairAddress: pair, price: fresh.price, symbol: fresh.symbol, liq: fresh.liq } : null;
  }

  function guardPositions() {
    if (!anyArmed()) {
      setModule("stop", "idle", "disarmed");
      setModule("tp", "idle", "disarmed");
      return;
    }
    var stops = 0;
    var takes = 0;
    state.positions.slice().forEach(function (pos) {
      var row = findRow(pos.pair);
      if (!row || !(row.price > 0)) return;
      pos.last = row.price;
      if (row.price <= pos.stop) { stops++; try { paperSell(pos, row, "stop"); } catch (err) { log(pos.symbol + " stop not filled: " + err.message); } }
      else if (row.price >= pos.take) { takes++; try { paperSell(pos, row, "take profit"); } catch (err) { log(pos.symbol + " take-profit not filled: " + err.message); } }
    });
    setModule("stop", stops ? "warn" : "live", stops ? stops + " stopped" : state.positions.length + " watched");
    setModule("tp", takes ? "live" : "live", takes ? takes + " taken" : "limits live");
  }

  function runBots() {
    var pipe = window.TraderFloPipeline;
    if (!pipe) return;
    if (!allows("pro")) {
      ["scanner", "rug", "sizer", "executor", "logger", "equity"].forEach(function (id) {
        setModule(id, "idle", "read-only");
      });
      return;
    }
    var armed = state.bots.filter(botRunnable);
    if (!armed.length) {
      setModule("executor", "idle", "disarmed");
      return;
    }
    var held = {};
    state.positions.forEach(function (pos) { held[pos.pair] = true; });
    var monthTrades = state.fills.filter(function (fill) { return Date.now() - fill.t < 30 * 86400000; }).length;
    armed.forEach(function (bot) {
      for (var i = 0; i < ui.rows.length; i++) {
        var row = ui.rows[i];
        if (!row.pairAddress || held[row.pairAddress] || state.blocked.indexOf(row.pairAddress) >= 0) continue;
        if (row.tokenAddress && !ui.rugByMint[row.tokenAddress]) lookupRug(row.tokenAddress);
        var book = {
          cash: state.cash,
          dayStartEquity: state.dayStartEquity || state.startBalance,
          realizedLossToday: state.realizedLossToday || 0,
          tradesThisMonth: monthTrades,
          log: []
        };
        var result = pipe.run(row, row.tokenAddress ? ui.rugByMint[row.tokenAddress] : null, book, {
          stopFraction: (bot.sl || 20) / 100,
          minLiquidity: bot.minLiq,
          top10MaxPct: bot.top10MaxPct == null ? 40 : bot.top10MaxPct,
          bandMin: (bot.bandMin == null ? 24 : bot.bandMin) / 100,
          bandMax: (bot.bandMax == null ? 37 : bot.bandMax) / 100,
          maxSlippage: Math.min((bot.maxSlip || 2) / 100, pipe.RISK_GATE.maxSlippage),
          volumeSpikePct: 8
        });
        book.log.forEach(function (entry) { log(entry.stage + ": " + entry.reason); });
        setModule("scanner", result.flagged === false ? "idle" : "live", result.flagged === false ? "no flag" : "flagged");
        setModule("logger", "live", "reason on every line");
        if (result.rejected) {
          setModule("rug", "warn", "rejected");
          if (!ui.rejected.some(function (item) { return item.symbol === row.symbol; })) ui.rejected.unshift({ symbol: row.symbol, reasons: result.reasons });
          if (ui.rejected.length > 12) ui.rejected.length = 12;
          continue;
        }
        if (result.sized) {
          setModule("sizer", "live", "uncapped " + compactUsd(result.sized.uncapped) + " / capped " + compactUsd(result.sized.capped));
          var note = document.getElementById("size-compare");
          if (note) note.textContent = "Uncapped " + compactUsd(result.sized.uncapped) + ". Capped " + compactUsd(result.sized.capped) + ".";
        }
        if (result.skipped) {
          setModule("executor", "warn", "slippage skip");
          continue;
        }
        if (result.open) {
          try {
            paperBuy(row, result.spend, bot.id, false, result.reason);
            held[row.pairAddress] = true;
            setModule("executor", "live", "opened");
            setModule("equity", "live", "waits for the close");
          } catch (err) {
            setModule("logger", "warn", err.message);
            log(err.message);
          }
          return;
        }
      }
    });
  }

  function normalizeDex(pair) {
    var base = pair.baseToken || {};
    var vol = pair.volume || {};
    var chg = pair.priceChange || {};
    var liq = pair.liquidity && num(pair.liquidity.usd);
    return {
      symbol: base.symbol || "?",
      name: base.name || base.symbol || "Token",
      tokenAddress: base.address || "",
      pairAddress: pair.pairAddress,
      chain: pair.chainId || "solana",
      dex: pair.dexId || "",
      price: num(pair.priceUsd),
      mc: num(pair.marketCap != null ? pair.marketCap : pair.fdv),
      liq: liq,
      vol: num(vol.h1 != null ? vol.h1 : vol.h24),
      vol24: num(vol.h24),
      change5m: num(chg.m5),
      change1h: num(chg.h1),
      createdAt: num(pair.pairCreatedAt),
      source: "DexScreener",
      migrated: false
    };
  }

  function normalizeGecko(pool) {
    var a = pool.attributes || {};
    var vol = a.volume_usd || {};
    var chg = a.price_change_percentage || {};
    var name = a.name || "Pool";
    var symbol = name.split("/")[0].trim() || name;
    var row = {
      symbol: symbol,
      name: name,
      tokenAddress: "",
      pairAddress: a.address,
      chain: "solana",
      dex: "new pool",
      price: num(a.base_token_price_usd),
      mc: num(a.market_cap_usd != null ? a.market_cap_usd : a.fdv_usd),
      liq: num(a.reserve_in_usd),
      vol: num(vol.h1 != null ? vol.h1 : vol.h24),
      vol24: num(vol.h24),
      change5m: num(chg.m5),
      change1h: num(chg.h1),
      createdAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
      source: "GeckoTerminal",
      migrated: false
    };
    if (!isFinite(row.createdAt)) row.createdAt = null;
    return row;
  }

  function markMigrated(row) {
    var dex = String(row.dex || "").toLowerCase();
    var addr = String(row.tokenAddress || "").toLowerCase();
    row.migrated = (dex === "raydium" || dex === "pumpswap" || dex === "meteora") && addr.endsWith("pump");
    return row;
  }

  function rememberPrices(rows) {
    rows.forEach(function (row) {
      if (row.pairAddress && row.price > 0) ui.fresh[row.pairAddress] = { price: row.price, symbol: row.symbol, liq: row.liq, at: Date.now() };
    });
    state.positions.forEach(function (pos) {
      if (ui.fresh[pos.pair]) pos.last = ui.fresh[pos.pair].price;
    });
  }

  function fetchJson(url) { return F.fetchJson(url); }

  var gtCooldownUntil = 0;
  var pollDelay = 45000;

  function noteRateLimit(err, label) {
    if (err && err.code === 429) {
      gtCooldownUntil = Date.now() + 90000;
      pollDelay = Math.min(120000, Math.round(pollDelay * 1.5));
      return label + " rate limit reached. Backing off.";
    }
    return (err && err.message) || (label + " failed.");
  }

  function loadScan() {
    return Promise.all([
      fetchJson("https://api.dexscreener.com/token-profiles/latest/v1").catch(function (err) { return { __err: err }; }),
      fetchJson("https://api.dexscreener.com/token-boosts/latest/v1").catch(function (err) { return { __err: err }; })
    ]).then(function (parts) {
      var addrs = [];
      function take(list) {
        (Array.isArray(list) ? list : []).forEach(function (item) {
          if (!item || String(item.chainId).toLowerCase() !== "solana" || !item.tokenAddress) return;
          if (addrs.indexOf(item.tokenAddress) < 0 && addrs.length < 20) addrs.push(item.tokenAddress);
        });
      }
      if (!parts[0].__err) take(parts[0]);
      if (!parts[1].__err) take(parts[1]);
      ui.boostNote = parts[1].__err ? noteRateLimit(parts[1].__err, "DexScreener boosts") : "";
      if (!addrs.length) throw new Error(parts[0].__err ? noteRateLimit(parts[0].__err, "DexScreener") : "DexScreener returned no Solana profiles or boosts.");
      return fetchJson("https://api.dexscreener.com/tokens/v1/solana/" + addrs.join(",")).then(function (pairs) {
        var arr = Array.isArray(pairs) ? pairs : [];
        var best = {};
        arr.forEach(function (pair) {
          if (!pair || !pair.pairAddress) return;
          var row = markMigrated(normalizeDex(pair));
          row.feed = "scan";
          var prev = best[row.tokenAddress || row.pairAddress];
          if (!prev || (row.liq || 0) > (prev.liq || 0)) best[row.tokenAddress || row.pairAddress] = row;
        });
        return Object.keys(best).map(function (key) { return best[key]; });
      });
    });
  }

  function loadGeckoList(kind) {
    if (Date.now() < gtCooldownUntil) return Promise.reject(new Error("GeckoTerminal is cooling down after a rate limit."));
    var path = kind === "trending" ? "trending_pools" : "new_pools";
    return fetchJson("https://api.geckoterminal.com/api/v2/networks/solana/" + path + "?page=1").then(function (body) {
      var data = body && Array.isArray(body.data) ? body.data : [];
      if (!data.length) throw new Error("GeckoTerminal returned no " + kind + " Solana pools.");
      return data.map(function (pool) {
        var row = normalizeGecko(pool);
        row.source = kind === "trending" ? "GeckoTerminal trending" : "GeckoTerminal";
        row.feed = kind === "trending" ? "scan" : "new";
        return row;
      }).filter(function (row) { return row.pairAddress; });
    }).catch(function (err) {
      throw new Error(noteRateLimit(err, "GeckoTerminal"));
    });
  }

  function loadMajors() {
    var url = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true";
    return fetchJson(url).then(function (body) {
      return [
        { symbol: "BTC", price: num(body.bitcoin && body.bitcoin.usd), change: num(body.bitcoin && body.bitcoin.usd_24h_change), source: "CoinGecko 24h" },
        { symbol: "ETH", price: num(body.ethereum && body.ethereum.usd), change: num(body.ethereum && body.ethereum.usd_24h_change), source: "CoinGecko 24h" },
        { symbol: "SOL", price: num(body.solana && body.solana.usd), change: num(body.solana && body.solana.usd_24h_change), source: "CoinGecko 24h" }
      ].filter(function (row) { return row.price > 0; });
    }).catch(function () {
      return fetchJson("https://api.kraken.com/0/public/Ticker?pair=XXBTZUSD,XETHZUSD,SOLUSD").then(function (body) {
        var result = body && body.result || {};
        function row(pair, symbol) {
          var t = result[pair];
          if (!t) return null;
          var price = num(t.c && t.c[0]);
          var open = num(t.o);
          if (!(price > 0)) return null;
          return { symbol: symbol, price: price, change: open > 0 ? ((price - open) / open) * 100 : null, source: "Kraken vs today's open" };
        }
        return [row("XXBTZUSD", "BTC"), row("XETHZUSD", "ETH"), row("SOLUSD", "SOL")].filter(Boolean);
      });
    });
  }

  function refreshOpenPrices() {
    var missing = state.positions.map(function (p) { return p.pair; }).filter(function (pair) { return pair && !ui.fresh[pair]; });
    if (!missing.length) return Promise.resolve();
    return fetchJson("https://api.dexscreener.com/latest/dex/pairs/solana/" + missing.slice(0, 20).join(",")).then(function (body) {
      var pairs = body && Array.isArray(body.pairs) ? body.pairs : [];
      rememberPrices(pairs.map(normalizeDex));
    }).catch(function () {});
  }

  function cycle() {
    setModule("scanner", "idle", "loading");
    var scanP = loadScan().then(function (rows) { return { ok: true, rows: rows }; }, function (err) { return { ok: false, error: err }; });
    var newP = loadGeckoList("new").then(function (rows) { return { ok: true, rows: rows }; }, function (err) { return { ok: false, error: err }; });
    var trendP = loadGeckoList("trending").then(function (rows) { return { ok: true, rows: rows }; }, function (err) { return { ok: false, error: err }; });
    var majP = loadMajors().then(function (rows) { return { ok: true, rows: rows }; }, function (err) { return { ok: false, error: err }; });
    return Promise.all([scanP, newP, trendP, majP]).then(function (parts) {
      var scan = parts[0];
      var fresh = parts[1];
      var trending = parts[2];
      var majors = parts[3];
      var combined = [];
      function addRows(rows) {
        (rows || []).forEach(function (row) {
          if (!combined.some(function (have) { return have.pairAddress === row.pairAddress; })) combined.push(row);
        });
      }
      if (scan.ok) addRows(scan.rows);
      if (trending.ok) addRows(trending.rows);
      if (fresh.ok) addRows(fresh.rows);
      ui.rows = combined;
      ui.newPools = fresh.ok ? fresh.rows : [];
      ui.majors = majors.ok ? majors.rows : [];
      ui.scanError = scan.ok ? (ui.boostNote || "") : ((scan.error && scan.error.message) || "DexScreener failed.");
      if (trending.ok === false && trending.error) ui.scanError = (ui.scanError ? ui.scanError + " " : "") + trending.error.message;
      ui.pairError = fresh.ok ? "" : (fresh.error && fresh.error.message) || "New-pool feed failed.";
      ui.majorError = majors.ok ? "" : (majors.error && majors.error.message) || "Major prices failed.";
      ui.ready = true;
      rememberPrices(combined);
      var flagged = 0;
      combined.forEach(function (row) { if (!evaluate(row, activeBot()).ok) flagged++; });
      setModule("scanner", scan.ok || fresh.ok ? "live" : "warn", (scan.ok ? scan.rows.length : 0) + " profiles");
      setModule("rug", "live", flagged + " flagged");
      return refreshOpenPrices();
    }).then(function () {
      guardPositions();
      runBots();
      rememberEquity();
      save();
      if (ui.selected) {
        var updated = findRow(ui.selected.pairAddress);
        if (updated) {
          ui.selected.price = updated.price || ui.selected.price;
          ui.selected.liq = updated.liq;
          ui.selected.mc = updated.mc;
          if (!ui.selected.tokenAddress) ui.selected.tokenAddress = updated.tokenAddress;
        }
      } else if (ui.rows.length) selectRow(ui.rows[0], false);
      render();
      var chartDue = !ui.chartAt || Date.now() - ui.chartAt > 60000;
      if (ui.selected && chartDue) {
        ui.chartAt = Date.now();
        return loadChart(false);
      }
    }).catch(function (err) {
      ui.ready = true;
      setModule("scanner", "warn", "error");
      log(err.message || "Desk refresh failed.");
      render();
    });
  }

  function selectRow(row, redrawChart) {
    ui.selected = row;
    render();
    if (row && row.tokenAddress) lookupRug(row.tokenAddress);
    else renderRug(null, "This row has no mint address, so RugCheck was not called.");
    if (redrawChart !== false) {
      ui.chartAt = Date.now();
      loadChart(true);
    }
  }

  function renderRug(data, message) {
    var note = document.getElementById("rug-note");
    if (!note) return;
    note.textContent = message || "Informational only. A RugCheck report is not a guarantee that a token is safe or unsafe.";
    function put(id, text) {
      var el = document.getElementById(id);
      if (el) el.textContent = text;
    }
    if (!data) {
      ["rug-score", "rug-mint", "rug-freeze", "rug-lp", "rug-top", "rug-holders", "rug-insiders"].forEach(function (id) { put(id, "—"); });
      var risks = document.getElementById("rug-risks");
      if (risks) risks.replaceChildren();
      return;
    }
    put("rug-score", (data.score_normalised != null ? data.score_normalised : data.score) + " / raw " + data.score);
    put("rug-mint", data.mintAuthority ? "present" : "none reported");
    put("rug-freeze", data.freezeAuthority ? "present" : "none reported");
    var lp = data.lpLockedPct;
    if (lp == null && data.markets) {
      data.markets.forEach(function (market) {
        var pct = market && market.lp && market.lp.lpLockedPct;
        if (pct != null) lp = pct;
      });
    }
    put("rug-lp", lp == null ? "not reported" : Number(lp).toFixed(1) + "%");
    var holders = Array.isArray(data.topHolders) ? data.topHolders : [];
    var top10 = holders.slice(0, 10).reduce(function (sum, holder) { return sum + (Number(holder.pct) || 0); }, 0);
    var insiders = holders.filter(function (holder) { return holder.insider; }).length;
    put("rug-top", holders.length ? top10.toFixed(1) + "% across top " + Math.min(10, holders.length) : "not in this report");
    put("rug-holders", data.totalHolders != null ? String(data.totalHolders) : "—");
    put("rug-insiders", (data.graphInsidersDetected || 0) + " graph · " + insiders + " flagged in the top-holder list");
    var list = document.getElementById("rug-risks");
    list.replaceChildren();
    (data.risks || []).slice(0, 8).forEach(function (risk) {
      var li = document.createElement("li");
      li.textContent = (risk.name || risk.level || "Risk") + (risk.description ? ": " + risk.description : "");
      list.appendChild(li);
    });
    if (!(data.risks || []).length) {
      var li = document.createElement("li");
      li.textContent = data.rugged ? "RugCheck marked this mint rugged." : "No risk rows in this report.";
      list.appendChild(li);
    }
  }

  function lookupRug(mint) {
    var key = "traderflo_rug_" + mint;
    try {
      var cached = JSON.parse(sessionStorage.getItem(key) || "null");
      if (cached && Date.now() - cached.at < 10 * 60 * 1000 && cached.data) {
        ui.rugByMint[mint] = cached.data;
        renderRug(cached.data, "Cached RugCheck report. Not a guarantee.");
        setModule("rug", "live", "cached " + (cached.data.score_normalised != null ? cached.data.score_normalised : ""));
        return;
      }
    } catch (e) { /* ignore */ }
    renderRug(null, "Loading one RugCheck report…");
    fetchJson("https://api.rugcheck.xyz/v1/tokens/" + encodeURIComponent(mint) + "/report").then(function (data) {
      ui.rugByMint[mint] = data;
      try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data: data })); } catch (e) { /* ignore */ }
      renderRug(data, "RugCheck public report for this mint. Informational, not a guarantee.");
      setModule("rug", data && data.rugged ? "warn" : "live", "score " + (data.score_normalised != null ? data.score_normalised : data.score));
      renderAgents();
    }).catch(function (err) {
      renderRug(null, err && err.code === 429 ? "RugCheck rate limit reached. Wait and select the token again." : (err.message || "RugCheck failed."));
      setModule("rug", "warn", "lookup failed");
      renderAgents();
    });
  }

  function loadChart(force) {
    var row = ui.selected;
    var box = document.getElementById("chart-meta");
    if (!row) return Promise.resolve();
    if (row.major) return loadMajorCandles(row.major);
    var agg = ui.tf === "1" ? 1 : ui.tf === "15" ? 15 : 5;
    var url = "https://api.geckoterminal.com/api/v2/networks/solana/pools/" + encodeURIComponent(row.pairAddress) + "/ohlcv/minute?aggregate=" + agg + "&limit=120&currency=usd";
    var tradesUrl = "https://api.geckoterminal.com/api/v2/networks/solana/pools/" + encodeURIComponent(row.pairAddress) + "/trades";
    box.textContent = "Loading " + row.symbol + " candles…";
    return fetchJson(url).then(function (body) {
      var list = body && body.data && body.data.attributes && body.data.attributes.ohlcv_list;
      if (!Array.isArray(list) || !list.length) throw new Error("No candles for this pool.");
      ui.candles = list.map(function (c) {
        return { time: Number(c[0]), open: Number(c[1]), high: Number(c[2]), low: Number(c[3]), close: Number(c[4]) };
      }).filter(function (c) { return c.time && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0; }).sort(function (a, b) { return a.time - b.time; });
      ui.chartSource = "GeckoTerminal " + agg + "m candles · " + row.symbol;
      return fetchJson(tradesUrl).then(function (trades) {
        ui.prints = (trades && trades.data || []).slice(0, 18).map(function (item) {
          var a = item.attributes || {};
          return {
            time: a.block_timestamp,
            side: a.kind || "",
            price: num(a.price_to_in_usd) || num(a.price_from_in_usd),
            size: num(a.volume_in_usd)
          };
        });
      }).catch(function () { ui.prints = []; });
    }).then(function () {
      drawChart();
      renderPrints();
      drawFlow();
    }).catch(function (err) {
      if (!ui.chartFallback && ui.newPools && ui.newPools[0] && (!row || row.pairAddress !== ui.newPools[0].pairAddress)) {
        ui.chartFallback = true;
        selectRow(ui.newPools[0]);
        return;
      }
      box.textContent = err.message || "Candles failed.";
      ui.prints = [];
      renderPrints();
    });
  }

  function loadMajorCandles(symbol) {
    var product = symbol === "ETH" ? "ETH-USD" : symbol === "SOL" ? "SOL-USD" : "BTC-USD";
    var gran = ui.tf === "1" ? 60 : ui.tf === "15" ? 900 : 300;
    var end = Math.floor(Date.now() / 1000);
    var start = end - gran * 180;
    var url = "https://api.exchange.coinbase.com/products/" + product + "/candles?granularity=" + gran + "&start=" + start + "&end=" + end;
    document.getElementById("chart-meta").textContent = "Loading " + product + "…";
    return fetchJson(url).then(function (body) {
      if (!Array.isArray(body)) throw new Error("Coinbase did not return candles.");
      ui.candles = body.map(function (c) {
        return { time: Number(c[0]), low: Number(c[1]), high: Number(c[2]), open: Number(c[3]), close: Number(c[4]) };
      }).filter(function (c) { return c.close > 0; }).sort(function (a, b) { return a.time - b.time; });
      ui.prints = [];
      ui.chartSource = "Coinbase " + product + " " + (gran / 60) + "m candles";
      ui.selected = { symbol: symbol, name: symbol, pairAddress: "major:" + symbol, price: ui.candles.length ? ui.candles[ui.candles.length - 1].close : null, major: symbol, chain: "major", source: "Coinbase" };
      drawChart();
      renderPrints();
      renderChartMeta();
    }).catch(function (err) {
      document.getElementById("chart-meta").textContent = err.message || "Major candles failed.";
    });
  }

  function drawChart() {
    var box = document.getElementById("chart-box");
    if (!window.LightweightCharts || !ui.candles.length) {
      document.getElementById("chart-meta").textContent = ui.candles.length ? "Chart library failed to load." : "No candles.";
      return;
    }
    if (!ui.chart) {
      ui.chart = LightweightCharts.createChart(box, {
        autoSize: true,
        layout: { background: { color: "#121218" }, textColor: "#9a9aa3", fontFamily: "JetBrains Mono, ui-monospace, monospace" },
        grid: { vertLines: { color: "#2a2a2a" }, horzLines: { color: "#2a2a2a" } },
        rightPriceScale: { borderColor: "#2a2a2a" },
        timeScale: { borderColor: "#2a2a2a", timeVisible: true, secondsVisible: false },
        crosshair: { mode: 0 }
      });
      ui.series = ui.chart.addCandlestickSeries({
        upColor: "#3dff8a",
        downColor: "#ff5d6c",
        borderUpColor: "#3dff8a",
        borderDownColor: "#ff5d6c",
        wickUpColor: "#3dff8a",
        wickDownColor: "#ff5d6c",
        priceFormat: { type: "price", precision: 8, minMove: 0.00000001 }
      });
    }
    var seen = {};
    var data = [];
    ui.candles.forEach(function (c) {
      if (seen[c.time]) return;
      seen[c.time] = true;
      data.push(c);
    });
    ui.series.setData(data);
    var markers = [];
    if (ui.selected && ui.selected.pairAddress) {
      state.fills.forEach(function (fill) {
        if (fill.pair !== ui.selected.pairAddress) return;
        var t = Math.floor(fill.t / 1000);
        var snapped = data[0] ? data[0].time : t;
        data.forEach(function (c) { if (c.time <= t) snapped = c.time; });
        markers.push({
          time: snapped,
          position: fill.side === "buy" ? "belowBar" : "aboveBar",
          color: fill.side === "buy" ? "#3dff8a" : "#ff5d6c",
          shape: fill.side === "buy" ? "arrowUp" : "arrowDown",
          text: (fill.side === "buy" ? "B " : "S ") + compactUsd(fill.usd)
        });
      });
    }
    ui.series.setMarkers(markers);
    renderChartMeta();
  }

  function renderChartMeta() {
    var row = ui.selected;
    var meta = document.getElementById("chart-meta");
    if (!row) { meta.textContent = "Select a token."; return; }
    meta.textContent = (row.chain === "major" ? row.symbol : row.symbol + " · Solana · " + (ui.tf || "5") + "m") + " · " + (ui.chartSource || row.source || "");
    document.getElementById("chart-price").textContent = formatPx(row.price);
    document.getElementById("chart-mc").textContent = compactUsd(row.mc);
    var ch = document.getElementById("chart-chg");
    ch.textContent = formatPct(row.change5m);
    ch.className = row.change5m > 0 ? "up" : row.change5m < 0 ? "down" : "";
    document.getElementById("chart-vol").textContent = compactUsd(row.vol);
    document.getElementById("chart-liq").textContent = compactUsd(row.liq);
    document.getElementById("chart-age").textContent = ageLabel(row.createdAt);
  }

  function renderPrints() {
    var body = document.getElementById("print-body");
    body.replaceChildren();
    if (!ui.prints.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 4;
      td.textContent = ui.selected && ui.selected.major ? "This major uses exchange candles. Pool prints are for Solana pairs." : "No recent pool prints from GeckoTerminal.";
      tr.appendChild(td);
      body.appendChild(tr);
      return;
    }
    ui.prints.forEach(function (print) {
      var tr = document.createElement("tr");
      var time = document.createElement("td");
      time.textContent = print.time ? clock(Date.parse(print.time)) : "—";
      var side = document.createElement("td");
      side.textContent = print.side || "—";
      side.className = print.side === "buy" ? "up" : print.side === "sell" ? "down" : "";
      var price = document.createElement("td");
      price.className = "num";
      price.textContent = formatPx(print.price);
      var size = document.createElement("td");
      size.className = "num";
      size.textContent = compactUsd(print.size);
      tr.append(time, side, price, size);
      body.appendChild(tr);
    });
  }

  function drawSpark() {
    var canvas = document.getElementById("equity-spark");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    var w = canvas.width = canvas.clientWidth * 2;
    var h = canvas.height = 180;
    ctx.clearRect(0, 0, w, h);
    var pts = state.equity;
    if (!pts.length) return;
    var min = pts[0].equity, max = pts[0].equity;
    pts.forEach(function (p) { if (p.equity < min) min = p.equity; if (p.equity > max) max = p.equity; });
    if (min === max) { min -= 1; max += 1; }
    ctx.beginPath();
    pts.forEach(function (p, i) {
      var x = (w - 8) * (pts.length === 1 ? 0 : i / (pts.length - 1)) + 4;
      var y = 8 + (h - 16) * (1 - (p.equity - min) / (max - min));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#f0b15a";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function drawBars() {
    var canvas = document.getElementById("pnl-bars");
    if (!canvas) return;
    var sells = state.fills.filter(function (f) { return f.side === "sell" && typeof f.pnl === "number"; }).slice(-24);
    var ctx = canvas.getContext("2d");
    var w = canvas.width = canvas.clientWidth * 2;
    var h = canvas.height = 180;
    ctx.clearRect(0, 0, w, h);
    document.getElementById("pnl-empty").hidden = sells.length > 0;
    if (!sells.length) return;
    var max = 1;
    sells.forEach(function (f) { max = Math.max(max, Math.abs(f.pnl)); });
    var gap = 4;
    var bw = Math.max(4, (w - gap * sells.length) / sells.length);
    sells.forEach(function (f, i) {
      var bh = Math.max(2, (Math.abs(f.pnl) / max) * (h / 2 - 8));
      ctx.fillStyle = f.pnl >= 0 ? "#3dff8a" : "#ff5d6c";
      var x = i * (bw + gap);
      if (f.pnl >= 0) ctx.fillRect(x, h / 2 - bh, bw, bh);
      else ctx.fillRect(x, h / 2, bw, bh);
    });
  }

  function drawFlow() {
    var canvas = document.getElementById("flow-bars");
    if (!canvas) return;
    var buckets = {};
    ui.prints.forEach(function (p) {
      if (!p.time || !(p.size > 0)) return;
      var key = p.time.slice(0, 16);
      if (!buckets[key]) buckets[key] = { buy: 0, sell: 0 };
      if (p.side === "sell") buckets[key].sell += p.size;
      else buckets[key].buy += p.size;
    });
    var keys = Object.keys(buckets).sort().slice(-16);
    var ctx = canvas.getContext("2d");
    var w = canvas.width = canvas.clientWidth * 2;
    var h = canvas.height = 180;
    ctx.clearRect(0, 0, w, h);
    document.getElementById("flow-empty").hidden = keys.length > 0;
    if (!keys.length) return;
    var max = 1;
    keys.forEach(function (k) { max = Math.max(max, buckets[k].buy, buckets[k].sell); });
    var bw = Math.max(6, (w / keys.length) - 6);
    keys.forEach(function (k, i) {
      var b = buckets[k];
      var x = i * (w / keys.length) + 2;
      ctx.fillStyle = "#3dff8a";
      ctx.fillRect(x, h / 2 - (b.buy / max) * (h / 2 - 6), bw / 2, (b.buy / max) * (h / 2 - 6));
      ctx.fillStyle = "#ff5d6c";
      ctx.fillRect(x + bw / 2, h / 2, bw / 2, (b.sell / max) * (h / 2 - 6));
    });
  }

  function tableRows(target, rows, columns) {
    var body = document.getElementById(target);
    body.replaceChildren();
    if (!rows.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = columns;
      td.className = "muted";
      td.textContent = "Nothing in this list.";
      tr.appendChild(td);
      body.appendChild(tr);
    }
    return body;
  }

  function renderScanner() {
    var mode = document.querySelector("[data-scan].on");
    var which = mode ? mode.getAttribute("data-scan") : "all";
    var rows = ui.rows.filter(function (row) { return row.feed !== "new"; });
    if (which === "watched") rows = rows.filter(function (row) { return state.watched.indexOf(row.pairAddress) >= 0; });
    if (which === "blocked") rows = rows.filter(function (row) { return state.blocked.indexOf(row.pairAddress) >= 0; });
    var body = document.getElementById("scan-body");
    body.replaceChildren();
    var summary = "DexScreener profiles/boosts and GeckoTerminal trending · " + rows.length + " pairs";
    document.getElementById("scan-note").textContent = ui.ready ? (ui.scanError ? summary + ". " + ui.scanError : summary) : "Loading prices…";
    if (!rows.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 6;
      td.textContent = ui.scanError || "No pairs in this tab.";
      tr.appendChild(td);
      body.appendChild(tr);
      return;
    }
    rows.forEach(function (row) {
      var check = evaluate(row, activeBot());
      var tr = document.createElement("tr");
      var token = document.createElement("td");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rowbtn";
      btn.textContent = row.symbol;
      btn.addEventListener("click", function () { selectRow(row); });
      token.appendChild(btn);
      var mc = document.createElement("td");
      mc.className = "num";
      mc.textContent = compactUsd(row.mc);
      var liq = document.createElement("td");
      liq.className = "num";
      liq.textContent = compactUsd(row.liq);
      var vol = document.createElement("td");
      vol.className = "num";
      vol.textContent = compactUsd(row.vol);
      var flag = document.createElement("td");
      flag.textContent = check.ok ? "pass" : "flag";
      flag.className = check.ok ? "up" : "down";
      flag.title = check.ok ? "Passes your current heuristic settings. Not a safety guarantee." : check.reasons.join("; ");
      var action = document.createElement("td");
      var watch = document.createElement("button");
      watch.type = "button";
      watch.className = "rowbtn";
      watch.textContent = state.watched.indexOf(row.pairAddress) >= 0 ? "Unwatch" : "Watch";
      watch.addEventListener("click", function () { toggleList("watched", row.pairAddress); });
      var block = document.createElement("button");
      block.type = "button";
      block.className = "rowbtn";
      block.textContent = state.blocked.indexOf(row.pairAddress) >= 0 ? "Unblock" : "Block";
      block.addEventListener("click", function () { toggleList("blocked", row.pairAddress); });
      action.append(watch, block);
      tr.append(token, mc, liq, vol, flag, action);
      ["Token", "MC", "Liq", "Vol", "Check", "Action"].forEach(function (label, index) { tr.children[index].setAttribute("data-label", label); });
      body.appendChild(tr);
    });
  }

  function toggleList(name, pair) {
    var list = state[name];
    var i = list.indexOf(pair);
    if (i >= 0) list.splice(i, 1);
    else list.push(pair);
    save();
    renderScanner();
  }

  function renderPairs() {
    var mode = document.querySelector("[data-pairs].on");
    var which = mode ? mode.getAttribute("data-pairs") : "new";
    var rows = which === "migrated"
      ? ui.rows.filter(function (row) { return row.migrated; })
      : (ui.newPools || []).slice();
    var body = document.getElementById("pair-body");
    body.replaceChildren();
    document.getElementById("pair-note").textContent = which === "migrated"
      ? "Venue hint only: mint ends in pump and DexScreener dex is Raydium, PumpSwap, or Meteora. Not proof of a migration."
      : (ui.pairError || "GeckoTerminal new Solana pools.");
    if (!rows.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 5;
      td.textContent = which === "migrated" ? "No pairs matched that venue hint." : (ui.pairError || "No new pools.");
      tr.appendChild(td);
      body.appendChild(tr);
      return;
    }
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      var token = document.createElement("td");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rowbtn";
      btn.textContent = row.symbol;
      btn.addEventListener("click", function () { selectRow(row); });
      token.appendChild(btn);
      var mc = document.createElement("td");
      mc.className = "num";
      mc.textContent = compactUsd(row.mc);
      var liq = document.createElement("td");
      liq.className = "num";
      liq.textContent = compactUsd(row.liq);
      var time = document.createElement("td");
      time.textContent = ageLabel(row.createdAt);
      var source = document.createElement("td");
      source.textContent = row.dex || row.source;
      tr.append(token, mc, liq, time, source);
      ["Token", "MC", "Liq", "Age", "Source"].forEach(function (label, index) { tr.children[index].setAttribute("data-label", label); });
      body.appendChild(tr);
    });
  }

  function renderFills() {
    var body = document.getElementById("fill-body");
    body.replaceChildren();
    var fills = state.fills.slice().reverse().slice(0, 30);
    document.getElementById("fill-empty").hidden = fills.length > 0;
    fills.forEach(function (fill) {
      var tr = document.createElement("tr");
      [clock(fill.t), fill.side.toUpperCase(), fill.symbol].forEach(function (value, idx) {
        var td = document.createElement("td");
        td.textContent = value;
        if (idx === 1) td.className = fill.side === "buy" ? "up" : "down";
        tr.appendChild(td);
      });
      var usd = document.createElement("td");
      usd.className = "num";
      usd.textContent = compactUsd(fill.usd);
      var id = document.createElement("td");
      id.textContent = shortId(fill.id);
      tr.append(usd, id);
      body.appendChild(tr);
    });
  }

  function renderPositions() {
    var body = document.getElementById("pos-body");
    if (!body) return;
    body.replaceChildren();
    if (!state.positions.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 5;
      td.textContent = "No open paper positions.";
      tr.appendChild(td);
      body.appendChild(tr);
      return;
    }
    state.positions.forEach(function (pos) {
      var px = (ui.fresh[pos.pair] && ui.fresh[pos.pair].price) || pos.last || pos.entry;
      var upnl = pos.qty * px - pos.cost;
      var tr = document.createElement("tr");
      var sym = document.createElement("td");
      sym.textContent = pos.symbol;
      var entry = document.createElement("td");
      entry.className = "num";
      entry.textContent = formatPx(pos.entry);
      var last = document.createElement("td");
      last.className = "num";
      last.textContent = formatPx(px);
      var pnl = document.createElement("td");
      pnl.className = "num " + (upnl >= 0 ? "up" : "down");
      pnl.textContent = compactUsd(upnl);
      var close = document.createElement("td");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rowbtn";
      btn.textContent = "Close";
      btn.addEventListener("click", function () {
        var live = findRow(pos.pair) || { price: pos.last || pos.entry, liq: pos.liq, pairAddress: pos.pair };
        try { paperSell(pos, live, "manual"); render(); loadChart(false); }
        catch (err) { document.getElementById("trade-msg").textContent = err.message; }
      });
      close.appendChild(btn);
      tr.append(sym, entry, last, pnl, close);
      body.appendChild(tr);
    });
  }

  function renderAgents() {
    var names = [
      ["scanner", "SCANNER"],
      ["rug", "RUG CHECK"],
      ["sizer", "SIZER"],
      ["executor", "EXECUTOR"],
      ["logger", "LOGGER"],
      ["equity", "EQUITY"]
    ];
    names.forEach(function (pair) {
      var mod = ui.modules[pair[0]] || { mode: "idle", detail: "waiting" };
      var tile = document.getElementById("mod-" + pair[0]);
      if (!tile) return;
      tile.querySelector("[data-detail]").textContent = mod.detail || "—";
      var dot = tile.querySelector(".dot");
      dot.className = "dot " + (mod.mode === "live" ? "live" : mod.mode === "warn" ? "warn" : "idle");
    });
    var latest = state.log[0];
    document.getElementById("log-line").textContent = latest ? clock(latest.t) + "  " + latest.message : "Log is empty. Manual buys and the paper bot write here.";
    var rejected = document.getElementById("rejected-list");
    if (rejected) {
      rejected.replaceChildren();
      ui.rejected.forEach(function (item) {
        var li = document.createElement("li");
        li.textContent = item.symbol + " rejected: " + item.reasons.join("; ");
        rejected.appendChild(li);
      });
    }
    var list = document.getElementById("log-list");
    list.replaceChildren();
    state.log.slice(0, 80).forEach(function (item) {
      var li = document.createElement("li");
      li.textContent = clock(item.t) + "  " + item.message;
      list.appendChild(li);
    });
  }

  function renderHeader() {
    var equity = equityNow();
    var pnl = equity - state.startBalance;
    document.getElementById("paper-equity").textContent = money(equity);
    document.getElementById("paper-cash").textContent = money(state.cash);
    var pnlEl = document.getElementById("paper-pnl");
    pnlEl.textContent = money(pnl);
    pnlEl.className = pnl > 0 ? "up" : pnl < 0 ? "down" : "";
    document.getElementById("session-timer").textContent = elapsed();
    document.getElementById("trade-count").textContent = String(state.fills.length);
    document.getElementById("open-count").textContent = String(state.positions.length);
    var closed = state.fills.filter(function (f) { return f.side === "sell" && typeof f.pnl === "number"; });
    var wins = closed.filter(function (f) { return f.pnl > 0; });
    var netClosed = closed.reduce(function (s, f) { return s + f.pnl; }, 0);
    var grossClosed = closed.reduce(function (s, f) { return s + (typeof f.grossPnl === "number" ? f.grossPnl : f.pnl); }, 0);
    var drag = closed.reduce(function (s, f) { return s + (typeof f.costDrag === "number" ? f.costDrag : 0); }, 0);
    document.getElementById("balance-sub").textContent = state.positions.length + " open · " + closed.length + " closed" + (closed.length ? " · " + wins.length + " wins · gross " + compactUsd(grossClosed) + " · net " + compactUsd(netClosed) + " · cost drag " + compactUsd(drag) : "");
    var tape = document.getElementById("ticker-track");
    var items = (ui.majors || []).map(function (m) {
      return m.symbol + " " + formatPx(m.price) + " " + formatPct(m.change);
    });
    ui.rows.slice(0, 8).forEach(function (row) {
      if (row.price > 0) items.push(row.symbol + " " + formatPx(row.price) + " " + formatPct(row.change5m));
    });
    if (!items.length) items = [ui.majorError || "Waiting for prices"];
    tape.replaceChildren();
    items.concat(items).forEach(function (text) {
      var span = document.createElement("span");
      var up = text.indexOf("+") > 0;
      var down = /-\d/.test(text);
      span.className = up ? "up" : down ? "down" : "";
      span.textContent = text;
      tape.appendChild(span);
    });
    var adv = document.getElementById("adv-stats");
    if (allows("elite")) {
      var losses = closed.filter(function (f) { return f.pnl < 0; });
      var gw = wins.reduce(function (s, f) { return s + f.pnl; }, 0);
      var gl = losses.reduce(function (s, f) { return s + f.pnl; }, 0);
      adv.hidden = false;
      adv.textContent = closed.length
        ? "Win rate " + ((wins.length / closed.length) * 100).toFixed(0) + "% · profit factor " + (losses.length ? (gw / Math.abs(gl)).toFixed(2) : "no losses") + " · bots " + botBreakdown()
        : "Elite stats appear after a closed paper trade.";
    } else adv.hidden = true;
  }

  function botBreakdown() {
    var map = {};
    state.fills.forEach(function (f) {
      if (f.side !== "sell" || typeof f.pnl !== "number") return;
      map[f.bot] = (map[f.bot] || 0) + f.pnl;
    });
    var parts = Object.keys(map).map(function (k) { return k + " " + compactUsd(map[k]); });
    return parts.length ? parts.join(" · ") : "no per-bot P&L yet";
  }

  function updateCostPreview() {
    var box = document.getElementById("cost-preview");
    var warn = document.getElementById("liq-warn");
    if (!box) return;
    if (!ui.selected || !(ui.selected.price > 0) || !window.TraderFloCosts) {
      box.textContent = "Select a pair to estimate simulated fill costs. Simulated, not financial advice.";
      if (warn) warn.hidden = true;
      return;
    }
    var usd = Number(document.getElementById("manual-usd").value);
    var preview = window.TraderFloCosts.quote({
      side: "buy",
      price: ui.selected.price,
      notional: usd,
      liquidityUsd: ui.selected.liq,
      maxSlipPct: activeBot().maxSlip,
      costs: window.TraderFloCosts.load()
    });
    box.textContent = window.TraderFloCosts.formatQuote(preview) + (preview.warnings.length ? " " + preview.warnings.join(" ") : "");
    if (warn) {
      if (!preview.ok) {
        warn.hidden = false;
        warn.textContent = preview.reason;
      } else if (preview.warnings.length) {
        warn.hidden = false;
        warn.textContent = preview.warnings.join(" ");
      } else {
        warn.hidden = true;
        warn.textContent = "";
      }
    }
  }

  function render() {
    renderHeader();
    renderAgents();
    renderScanner();
    renderPairs();
    renderFills();
    renderPositions();
    renderChartMeta();
    updateCostPreview();
    drawSpark();
    drawBars();
    drawFlow();
    fillBotForm();
  }

  function showTab(group, name) {
    document.querySelectorAll("[data-" + group + "]").forEach(function (btn) {
      var on = btn.getAttribute("data-" + group) === name;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll("[data-" + group + "-panel]").forEach(function (panel) {
      panel.hidden = panel.getAttribute("data-" + group + "-panel") !== name;
    });
  }

  var openTicket = null;

  function showTicket(ticket) {
    openTicket = ticket;
    var box = document.getElementById("ticket-box");
    if (!box) return;
    box.hidden = false;
    document.getElementById("ticket-status").textContent = ticket.status;
    var detail = ticket.symbol + " limit " + ticket.limit + " qty " + ticket.qty + ". Fee " + ticket.fee.toFixed(4) + ". Spend " + ticket.spend.toFixed(2) + " vs cap " + ticket.cap + ". " + (ticket.reason || "");
    if (window.TraderFloCosts && ui.selected) {
      var preview = window.TraderFloCosts.quote({
        side: "buy",
        price: ui.selected.price,
        notional: Number(ticket.spend) || Number(document.getElementById("manual-usd").value),
        liquidityUsd: ui.selected.liq,
        costs: window.TraderFloCosts.load()
      });
      detail += " Gross vs net: fee $" + preview.feeUsd.toFixed(4) + ", network $" + preview.networkUsd.toFixed(4) + ", est. impact " + (preview.impactPct == null ? "n/a" : preview.impactPct.toFixed(2) + "%") + ", break-even move " + (preview.breakEvenMovePct == null ? "n/a" : preview.breakEvenMovePct.toFixed(2) + "%") + ". Simulated, not financial advice.";
      ticket.grossPnl = 0;
      ticket.costDrag = preview.totalCostUsd;
      ticket.breakEvenMovePct = preview.breakEvenMovePct;
      ticket.impactPct = preview.impactPct;
    }
    document.getElementById("ticket-detail").textContent = detail;
    if (window.TraderFloStore) window.TraderFloStore.put("tickets", ticket).catch(function () {});
  }

  function proposeTicket() {
    var msg = document.getElementById("trade-msg");
    if (!ui.selected || !(ui.selected.price > 0)) {
      msg.textContent = "Select a pair with a live price.";
      return;
    }
    var usd = Number(document.getElementById("manual-usd").value);
    var px = ui.selected.price;
    var qty = usd / px;
    var ticket = window.TraderFloTickets.propose({
      symbol: ui.selected.symbol,
      side: "buy",
      limit: String(px),
      qty: String(qty),
      tick: px >= 1 ? "0.01" : "0.00000001",
      step: "0.0001",
      feeRate: (activeBot().buyFee || 0) / 100,
      cap: usd,
      minNotional: 1
    });
    showTicket(ticket);
    msg.textContent = ticket.status === "rejected" ? ticket.reason : "Ticket is waiting for a single approval. It expires 60 seconds after approval.";
  }

  function manualBuy() {
    var msg = document.getElementById("trade-msg");
    if (window.TraderFlo && window.TraderFlo.allows("pro")) {
      proposeTicket();
      return;
    }
    if (!ui.selected || ui.selected.major) {
      msg.textContent = "Select a Solana pair from the scanner or new-pool list.";
      return;
    }
    var usd = Number(document.getElementById("manual-usd").value);
    try {
      paperBuy(ui.selected, usd, activeBot().id, true);
      msg.textContent = "Simulated buy filled. Fee, slippage, network fee, and estimated pool impact are included. Nothing was sent on-chain.";
      render();
      drawChart();
    } catch (err) {
      msg.textContent = err.message;
    }
  }

  function manualClose() {
    var msg = document.getElementById("trade-msg");
    if (!ui.selected) { msg.textContent = "Select a pair first."; return; }
    var pos = state.positions.filter(function (p) { return p.pair === ui.selected.pairAddress; })[0];
    if (!pos) { msg.textContent = "No open paper position in the selected pair."; return; }
    var book = findRow(pos.pair) || ui.selected;
    try {
      paperSell(pos, book, "manual");
      msg.textContent = "Simulated close filled at a slippage-adjusted price.";
      render();
      drawChart();
    } catch (err) {
      msg.textContent = err.message;
    }
  }

  function exportFills() {
    var msg = document.getElementById("trade-msg");
    function cell(value) {
      var s = value == null ? "" : String(value);
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    var lines = ["time_utc,side,symbol,usd,price,pnl,bot,id"];
    state.fills.forEach(function (fill) {
      lines.push([new Date(fill.t).toISOString(), fill.side, fill.symbol, fill.usd, fill.price, fill.pnl, fill.bot, fill.id].map(cell).join(","));
    });
    var blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "traderflo-paper-fills.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  document.querySelectorAll("[data-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      showTab("tab", btn.getAttribute("data-tab"));
    });
  });
  document.querySelectorAll("[data-balance]").forEach(function (btn) {
    btn.addEventListener("click", function () { showTab("balance", btn.getAttribute("data-balance")); });
  });
  document.querySelectorAll("[data-scan]").forEach(function (btn) {
    btn.addEventListener("click", function () { showTab("scan", btn.getAttribute("data-scan")); renderScanner(); });
  });
  document.querySelectorAll("[data-pairs]").forEach(function (btn) {
    btn.addEventListener("click", function () { showTab("pairs", btn.getAttribute("data-pairs")); renderPairs(); });
  });
  document.querySelectorAll("[data-side]").forEach(function (btn) {
    btn.addEventListener("click", function () { showTab("side", btn.getAttribute("data-side")); });
  });
  document.querySelectorAll("[data-bot]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (btn.getAttribute("data-bot") !== "A" && !allows("elite")) {
        document.getElementById("cfg-note").textContent = "Multiple bot configs are an Elite feature.";
        return;
      }
      readBotForm();
      state.activeBot = btn.getAttribute("data-bot");
      save();
      fillBotForm();
    });
  });
  document.getElementById("cfg-arm").addEventListener("click", function () {
    readBotForm();
    var bot = activeBot();
    if (bot.id !== "A" && !allows("elite")) return;
    if (!allows("pro")) {
      document.getElementById("cfg-note").textContent = "Arming the paper bot is a Pro feature. You can still place manual paper trades.";
      return;
    }
    bot.enabled = !bot.enabled;
    log(bot.name + (bot.enabled ? " armed." : " disarmed. Automatic stops are paused."));
    save();
    fillBotForm();
    renderAgents();
  });
  document.getElementById("rules-form").addEventListener("change", function () { readBotForm(); renderScanner(); });
  document.getElementById("paper-buy").addEventListener("click", manualBuy);
  var usdInput = document.getElementById("manual-usd");
  if (usdInput) usdInput.addEventListener("input", updateCostPreview);
  var approveBtn = document.getElementById("ticket-approve");
  if (approveBtn) approveBtn.addEventListener("click", function () {
    if (!openTicket) return;
    var result = window.TraderFloTickets.approve(openTicket, Date.now());
    document.getElementById("trade-msg").textContent = result.ok ? "Approved once. Submit the simulated fill before it expires." : result.error;
    if (openTicket) showTicket(openTicket);
  });
  var submitBtn = document.getElementById("ticket-submit");
  if (submitBtn) submitBtn.addEventListener("click", function () {
    if (!openTicket) return;
    var before = state.cash;
    var result = window.TraderFloTickets.submit(openTicket, { price: ui.selected && ui.selected.price, liq: ui.selected && ui.selected.liq }, Date.now());
    if (result.ok && (openTicket.status === "filled" || openTicket.status === "partially filled")) {
      var spent = Number(openTicket.filledQty) * Number(openTicket.fillPrice);
      try {
        paperBuy(ui.selected, spent, activeBot().id, false, "approved ticket " + openTicket.id);
        openTicket.expectedDelta = -(spent + Number(openTicket.fee || 0));
        openTicket.actualDelta = state.cash - before;
        openTicket.pnl = openTicket.actualDelta;
      } catch (err) {
        openTicket.status = "unresolved";
        document.getElementById("trade-msg").textContent = err.message + " Not retried.";
      }
    } else if (!result.ok) {
      document.getElementById("trade-msg").textContent = result.error || openTicket.status;
    }
    showTicket(openTicket);
    render();
  });
  var cancelBtn = document.getElementById("ticket-cancel");
  if (cancelBtn) cancelBtn.addEventListener("click", function () {
    if (!openTicket) return;
    window.TraderFloTickets.cancel(openTicket);
    showTicket(openTicket);
  });
  document.getElementById("paper-sell").addEventListener("click", manualClose);
  document.getElementById("export-fills").addEventListener("click", exportFills);
  var exportLog = document.getElementById("export-log");
  if (exportLog) exportLog.addEventListener("click", function () {
    var lines = ["time,stage,reason"].concat(state.log.map(function (item) {
      return new Date(item.t).toISOString() + "," + JSON.stringify(item.message);
    }));
    var blob = new Blob([lines.join("\n")], { type: "text/csv" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "traderflo-pipeline-log.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
  document.getElementById("reset-paper").addEventListener("click", function () {
    if (!window.confirm("Reset this browser's paper session? Open paper positions and the log on this device will be cleared.")) return;
    var bankroll = Number(document.getElementById("cfg-bankroll").value);
    var bots = state.bots;
    var active = state.activeBot;
    state = defaultState();
    state.bots = bots.map(function (bot) { bot.enabled = false; return bot; });
    state.activeBot = active;
    if (bankroll > 0) { state.startBalance = bankroll; state.cash = bankroll; state.equity = [{ t: Date.now(), equity: bankroll }]; }
    log("Paper session reset.");
    save();
    render();
    drawChart();
  });
  document.querySelectorAll("[data-tf]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      ui.tf = btn.getAttribute("data-tf");
      document.querySelectorAll("[data-tf]").forEach(function (el) { el.setAttribute("aria-pressed", el === btn ? "true" : "false"); });
      loadChart(true);
    });
  });
  document.getElementById("major-btc").addEventListener("click", function () { loadMajorCandles("BTC"); connectBook("BTC-USD"); });
  document.getElementById("major-eth").addEventListener("click", function () { loadMajorCandles("ETH"); connectBook("ETH-USD"); });
  document.getElementById("major-sol").addEventListener("click", function () { loadMajorCandles("SOL"); connectBook("SOL-USD"); });
  document.querySelectorAll("[data-preset]").forEach(function (btn) {
    btn.addEventListener("click", function () { applyPreset(btn.getAttribute("data-preset")); });
  });
  document.getElementById("desk-refresh").addEventListener("click", function () { cycle(); });
  document.getElementById("pnl-share").addEventListener("click", shareCard);
  document.getElementById("onboard-skip").addEventListener("click", function () { finishIntro(); });
  document.getElementById("onboard-done").addEventListener("click", function () { finishIntro(); });
  document.getElementById("onboard-next").addEventListener("click", function () { stepIntro(1); });
  document.getElementById("onboard-back").addEventListener("click", function () { stepIntro(-1); });
  document.getElementById("onboard-balance").addEventListener("click", function () {
    var input = document.getElementById("onboard-bank");
    document.getElementById("cfg-bankroll").value = input.value;
    applyBankroll(Number(input.value));
    stepIntro(1);
  });
  document.getElementById("onboard-buy").addEventListener("click", function () {
    document.getElementById("manual-usd").value = document.getElementById("onboard-size").value || "50";
    manualBuy();
    var msg = document.getElementById("trade-msg").textContent || "";
    document.getElementById("onboard-result").textContent = msg;
    if (msg.indexOf("Simulated buy filled") === 0) stepIntro(1);
  });
  document.addEventListener("keydown", function (event) {
    if (event.target && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    if (event.key === "b" || event.key === "B") manualBuy();
    if (event.key === "s" || event.key === "S") manualClose();
    if (event.key === "r" || event.key === "R") cycle();
    if (event.key === "1") document.getElementById("manual-usd").value = "25";
    if (event.key === "2") document.getElementById("manual-usd").value = "50";
    if (event.key === "3") document.getElementById("manual-usd").value = "100";
    if (event.key === "?") document.getElementById("shortcut-help").hidden = !document.getElementById("shortcut-help").hidden;
  });

  document.getElementById("cfg-bankroll").value = state.startBalance;
  setModule("scanner", "idle", "starting");
  setModule("rug", "idle", "heuristic");
  setModule("sniper", "idle", "disarmed");
  setModule("executor", "idle", "manual only");
  setModule("stop", "idle", "disarmed");
  setModule("tp", "idle", "disarmed");
  function applyBankroll(amount) {
    if (!(amount > 0) || state.positions.length || state.fills.length) return;
    state.startBalance = amount;
    state.cash = amount;
    state.equity = [{ t: Date.now(), equity: amount }];
    save();
    renderHeader();
  }

  function finishIntro() {
    try { localStorage.setItem("traderflo_intro_v1", "done"); } catch (e) { /* ignore */ }
    document.getElementById("onboard").hidden = true;
  }

  var introStep = 0;
  function stepIntro(delta) {
    introStep = Math.max(0, Math.min(3, introStep + delta));
    document.querySelectorAll("[data-intro]").forEach(function (panel) {
      panel.hidden = Number(panel.getAttribute("data-intro")) !== introStep;
    });
  }

  function shareCard() {
    var canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 520;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#101014";
    ctx.fillRect(0, 0, 900, 520);
    ctx.strokeStyle = "#f0b15a";
    ctx.strokeRect(16, 16, 868, 488);
    ctx.fillStyle = "#f0b15a";
    ctx.font = "700 28px JetBrains Mono, monospace";
    ctx.fillText("TraderFlo paper desk", 40, 70);
    ctx.fillStyle = "#f3f3f5";
    ctx.font = "500 54px JetBrains Mono, monospace";
    ctx.fillText(document.getElementById("paper-equity").textContent || "", 40, 160);
    ctx.font = "400 22px JetBrains Mono, monospace";
    ctx.fillStyle = "#9a9aa3";
    ctx.fillText("Paper P&L " + (document.getElementById("paper-pnl").textContent || "—"), 40, 210);
    ctx.fillText("Fills " + state.fills.length + " · open " + state.positions.length, 40, 246);
    var pts = state.equity;
    if (pts.length) {
      var min = pts[0].equity;
      var max = min;
      pts.forEach(function (p) { if (p.equity < min) min = p.equity; if (p.equity > max) max = p.equity; });
      if (min === max) { min -= 1; max += 1; }
      ctx.beginPath();
      pts.forEach(function (p, i) {
        var x = 40 + (820 * (pts.length === 1 ? 0 : i / (pts.length - 1)));
        var y = 460 - ((p.equity - min) / (max - min)) * 160;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#f0b15a";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(240,177,90,0.9)";
    ctx.font = "700 26px JetBrains Mono, monospace";
    ctx.fillText("Paper trading — simulated", 40, 500);
    var a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "traderflo-paper-pnl.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  document.querySelectorAll(".panel .body").forEach(function (el) { el.tabIndex = 0; });
  var bookSocket = null;
  function connectBook(product) {
    var note = document.getElementById("book-note");
    if (!note) return;
    if (bookSocket) {
      try { bookSocket.close(); } catch (e) { /* ignore */ }
    }
    note.textContent = "Connecting to the Coinbase public feed for " + product + ".";
    try {
      bookSocket = new WebSocket("wss://ws-feed.exchange.coinbase.com");
    } catch (err) {
      note.textContent = "The public book feed is unavailable in this browser.";
      return;
    }
    bookSocket.onerror = function () { note.textContent = "The Coinbase public feed did not connect."; };
    bookSocket.onopen = function () {
      bookSocket.send(JSON.stringify({ type: "subscribe", product_ids: [product], channels: ["ticker", "matches"] }));
    };
    bookSocket.onmessage = function (event) {
      var msg;
      try { msg = JSON.parse(event.data); } catch (e) { return; }
      if (msg.type === "ticker") {
        var bid = document.getElementById("book-bid");
        var ask = document.getElementById("book-ask");
        if (bid) bid.textContent = msg.best_bid || "—";
        if (ask) ask.textContent = msg.best_ask || "—";
        note.textContent = "Live top of book for " + product + ".";
      }
      if (msg.type === "match" || msg.type === "last_match") {
        var list = document.getElementById("book-trades");
        if (!list) return;
        var li = document.createElement("li");
        li.textContent = (msg.side || "") + " " + (msg.size || "") + " @ " + (msg.price || "");
        list.insertBefore(li, list.firstChild);
        while (list.children.length > 8) list.removeChild(list.lastChild);
      }
    };
  }

  render();
  if (localStorage.getItem("traderflo_intro_v1") !== "done") document.getElementById("onboard").hidden = false;
  cycle();
  setInterval(function () { document.getElementById("session-timer").textContent = elapsed(); }, 1000);
  function schedule() {
    setTimeout(function () {
      if (document.visibilityState === "visible") cycle();
      schedule();
    }, pollDelay);
  }
  schedule();
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") cycle();
  });
})();
