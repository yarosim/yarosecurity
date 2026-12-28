(function (root) {
  "use strict";

  function smaAt(values, period, index) {
    if (index < period - 1) return null;
    var sum = 0;
    for (var i = index - period + 1; i <= index; i++) sum += values[i];
    return sum / period;
  }

  function emaSeries(values, period) {
    var out = new Array(values.length).fill(null);
    if (values.length < period || period < 1) return out;
    var k = 2 / (period + 1);
    var sum = 0;
    for (var i = 0; i < period; i++) sum += values[i];
    var prev = sum / period;
    out[period - 1] = prev;
    for (var j = period; j < values.length; j++) {
      prev = values[j] * k + prev * (1 - k);
      out[j] = prev;
    }
    return out;
  }

  function rsiSeries(values, period) {
    var out = new Array(values.length).fill(null);
    if (values.length <= period || period < 1) return out;
    var gain = 0;
    var loss = 0;
    for (var i = 1; i <= period; i++) {
      var d = values[i] - values[i - 1];
      if (d >= 0) gain += d;
      else loss -= d;
    }
    var avgG = gain / period;
    var avgL = loss / period;
    function rsi(ag, al) {
      if (al === 0) return 100;
      var rs = ag / al;
      return 100 - (100 / (1 + rs));
    }
    out[period] = rsi(avgG, avgL);
    for (var j = period + 1; j < values.length; j++) {
      var diff = values[j] - values[j - 1];
      var g = diff > 0 ? diff : 0;
      var l = diff < 0 ? -diff : 0;
      avgG = (avgG * (period - 1) + g) / period;
      avgL = (avgL * (period - 1) + l) / period;
      out[j] = rsi(avgG, avgL);
    }
    return out;
  }

  function lineSignals(fastLine, slowLine) {
    var signals = new Array(fastLine.length).fill(0);
    var pos = 0;
    var first = -1;
    for (var i = 0; i < fastLine.length; i++) {
      if (fastLine[i] == null || slowLine[i] == null) {
        signals[i] = pos;
        continue;
      }
      if (first < 0) first = i;
      if (pos === 0 && fastLine[i] > slowLine[i]) pos = 1;
      else if (pos === 1 && fastLine[i] < slowLine[i]) pos = 0;
      signals[i] = pos;
    }
    return { signals: signals, first: first };
  }

  function buildSignals(closes, options) {
    var n = closes.length;
    if (options.strategy === "sma" || options.strategy === "ema") {
      if (!(options.fast >= 2) || !(options.slow >= 2)) throw new Error("Periods have to be integers of 2 or more.");
      if (options.fast >= options.slow) throw new Error("The fast period has to be shorter than the slow period.");
      var fastLine;
      var slowLine;
      if (options.strategy === "sma") {
        fastLine = [];
        slowLine = [];
        for (var i = 0; i < n; i++) {
          fastLine.push(smaAt(closes, options.fast, i));
          slowLine.push(smaAt(closes, options.slow, i));
        }
      } else {
        fastLine = emaSeries(closes, options.fast);
        slowLine = emaSeries(closes, options.slow);
      }
      return lineSignals(fastLine, slowLine);
    }
    if (options.strategy === "rsi") {
      if (!(options.rsiPeriod >= 2)) throw new Error("RSI period has to be 2 or more.");
      if (!(options.oversold < options.overbought)) throw new Error("The oversold level has to be below the overbought level.");
      var rsi = rsiSeries(closes, options.rsiPeriod);
      var signals = new Array(n).fill(0);
      var pos = 0;
      var first = -1;
      for (var r = 0; r < n; r++) {
        if (rsi[r] == null) {
          signals[r] = pos;
          continue;
        }
        if (first < 0) first = r;
        if (pos === 0 && rsi[r] <= options.oversold) pos = 1;
        else if (pos === 1 && rsi[r] >= options.overbought) pos = 0;
        signals[r] = pos;
      }
      return { signals: signals, first: first };
    }
    if (options.strategy === "donchian") {
      if (!(options.entryN >= 2) || !(options.exitN >= 2)) throw new Error("Channel lengths have to be 2 or more.");
      var signalsD = new Array(n).fill(0);
      var posD = 0;
      var firstD = -1;
      for (var d = 0; d < n; d++) {
        if (posD === 1 && d >= options.exitN) {
          var ll = Infinity;
          for (var a = d - options.exitN; a < d; a++) if (closes[a] < ll) ll = closes[a];
          if (closes[d] < ll) posD = 0;
        } else if (posD === 0 && d >= options.entryN) {
          var hh = -Infinity;
          for (var b = d - options.entryN; b < d; b++) if (closes[b] > hh) hh = closes[b];
          if (closes[d] > hh) posD = 1;
        }
        if (posD === 1 && firstD < 0) firstD = d;
        if (firstD < 0 && d >= options.entryN) firstD = d;
        signalsD[d] = posD;
      }
      return { signals: signalsD, first: firstD };
    }
    throw new Error("Unknown strategy.");
  }

  function maxDrawdown(equity, start) {
    var peak = equity[start];
    var maxDd = 0;
    for (var i = start; i < equity.length; i++) {
      if (equity[i] > peak) peak = equity[i];
      if (peak > 0) {
        var dd = (peak - equity[i]) / peak;
        if (dd > maxDd) maxDd = dd;
      }
    }
    return maxDd;
  }

  function runBacktest(series, options) {
    if (!series || series.length < 10) throw new Error("Need at least 10 prices.");
    var closes = series.map(function (p) { return p.close; });
    var dates = series.map(function (p) { return p.date; });
    var built = buildSignals(closes, options);
    if (built.first < 0) throw new Error("Not enough prices for these settings.");
    var start = built.first + 1;
    if (start >= closes.length) throw new Error("Not enough prices after the warmup to place a fill.");
    var capital = options.capital;
    var feeRate = options.feePct / 100;
    var slip = (Number(options.slipPct) || 0) / 100;
    var networkUsd = Number(options.networkUsd) || 0;
    var liquidityUsd = Number(options.liquidityUsd) || 0;
    var alloc = options.allocationPct / 100;
    if (!(capital > 0)) throw new Error("Starting capital has to be greater than zero.");
    if (!(options.feePct >= 0) || options.feePct > 20) throw new Error("Fee per fill has to be between 0 and 20 percent.");
    if (!(slip >= 0) || slip > 0.2) throw new Error("Slippage has to be between 0 and 20 percent.");
    if (!(networkUsd >= 0) || networkUsd > 1000) throw new Error("Network fee has to be between 0 and 1000 dollars.");
    if (!(options.allocationPct > 0) || options.allocationPct > 100) throw new Error("Allocation has to be greater than zero and at most 100 percent.");

    function fillSlip(notional) {
      var impact = liquidityUsd > 0 ? notional / (liquidityUsd / 2) : 0;
      return slip + impact;
    }

    var cash = capital;
    var shares = 0;
    var inPos = false;
    var entry = null;
    var trades = [];
    var equity = new Array(closes.length);
    var grossEquity = new Array(closes.length);
    var held = new Array(closes.length).fill(false);
    var signals = built.signals;
    var costDrag = 0;
    var grossCash = capital;
    var grossShares = 0;
    var grossInPos = false;
    var grossEntryBudget = 0;

    for (var i = 0; i < closes.length; i++) {
      if (i >= start) {
        var want = signals[i - 1] === 1;
        var price = closes[i];
        if (want && !inPos) {
          var budget = cash * alloc;
          var thisSlip = fillSlip(budget);
          var fee = budget * feeRate + networkUsd;
          var net = budget - fee;
          var entryPx = price * (1 + thisSlip);
          if (net > 0 && entryPx > 0) {
            shares = net / entryPx;
            cash -= budget;
            inPos = true;
            entry = { index: i, price: entryPx, budget: budget, mid: price };
            costDrag += fee + budget * thisSlip;
          }
          if (!grossInPos) {
            var gBudget = grossCash * alloc;
            if (gBudget > 0 && price > 0) {
              grossShares = gBudget / price;
              grossCash -= gBudget;
              grossInPos = true;
              grossEntryBudget = gBudget;
            }
          }
        } else if (!want && inPos) {
          var exitSlip = fillSlip(shares * price);
          var exitPx = price * (1 - exitSlip);
          var gross = shares * exitPx;
          var exitFee = gross * feeRate + networkUsd;
          var proceeds = gross - exitFee;
          cash += proceeds;
          var grossPnl = grossShares * price - grossEntryBudget;
          var netPnl = proceeds - entry.budget;
          costDrag += exitFee + (shares * price) * exitSlip;
          trades.push({
            entryDate: dates[entry.index],
            exitDate: dates[i],
            entryPrice: entry.price,
            exitPrice: exitPx,
            pnl: netPnl,
            grossPnl: grossPnl,
            costDrag: grossPnl - netPnl,
            ret: entry.budget > 0 ? netPnl / entry.budget : 0
          });
          shares = 0;
          inPos = false;
          entry = null;
          if (grossInPos) {
            grossCash += grossShares * price;
            grossShares = 0;
            grossInPos = false;
            grossEntryBudget = 0;
          }
        }
      }
      held[i] = inPos;
      equity[i] = cash + shares * closes[i];
      grossEquity[i] = grossCash + grossShares * closes[i];
    }

    var bh = new Array(closes.length);
    var bhShares = 0;
    var bhCash = capital;
    var bhSlip = fillSlip(capital);
    var bhEntry = closes[start] * (1 + bhSlip);
    if (bhEntry > 0) {
      var bhNet = capital - capital * feeRate - networkUsd;
      bhShares = bhNet / bhEntry;
      bhCash = 0;
    }
    for (var j = 0; j < closes.length; j++) {
      bh[j] = j < start ? capital : bhCash + bhShares * closes[j];
    }

    var wins = trades.filter(function (t) { return t.pnl > 0; });
    var losses = trades.filter(function (t) { return t.pnl < 0; });
    var grossWin = wins.reduce(function (s, t) { return s + t.pnl; }, 0);
    var grossLoss = losses.reduce(function (s, t) { return s + t.pnl; }, 0);
    var span = closes.length - start;
    var inMarket = 0;
    for (var h = start; h < held.length; h++) if (held[h]) inMarket++;
    var finalEquity = equity[equity.length - 1];
    var bhFinal = bh[bh.length - 1];
    var grossFinal = grossEquity[grossEquity.length - 1];
    var be = null;
    if (root.TraderFloCosts) {
      be = root.TraderFloCosts.breakEven({
        price: closes[start],
        spend: capital * alloc,
        liquidityUsd: liquidityUsd || null,
        costs: { feePct: options.feePct, slipPct: options.slipPct, networkUsd: networkUsd, maxPoolPct: 50 }
      });
    }

    return {
      trades: trades,
      equity: equity,
      grossEquity: grossEquity,
      buyHold: bh,
      open: inPos,
      start: start,
      stats: {
        tradeCount: trades.length,
        totalReturn: (finalEquity - capital) / capital,
        grossReturn: (grossFinal - capital) / capital,
        costDrag: costDrag,
        breakEvenMovePct: be,
        maxDrawdown: maxDrawdown(equity, start),
        buyHoldReturn: (bhFinal - capital) / capital,
        finalEquity: finalEquity,
        grossEquity: grossFinal,
        buyHoldEquity: bhFinal,
        winRate: trades.length ? wins.length / trades.length : null,
        profitFactor: losses.length ? grossWin / Math.abs(grossLoss) : null,
        avgWin: wins.length ? grossWin / wins.length : null,
        avgLoss: losses.length ? grossLoss / losses.length : null,
        exposure: span > 0 ? inMarket / span : 0,
        largestLoss: losses.length ? Math.min.apply(null, losses.map(function (t) { return t.pnl; })) : null,
        startDate: dates[start],
        endDate: dates[dates.length - 1],
        bars: span
      }
    };
  }

  function csvRows(text) {
    var rows = [];
    var row = [];
    var cell = "";
    var quote = false;
    var s = String(text).replace(/^\uFEFF/, "");
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (quote) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i++; }
          else quote = false;
        } else cell += ch;
      } else if (ch === '"') quote = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (ch !== "\r") cell += ch;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function parseDateCell(value) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    if (/^\d{4}\/\d{2}\/\d{2}/.test(raw)) return raw.slice(0, 10).replace(/\//g, "-");
    if (/^\d{10,13}$/.test(raw)) {
      var n = Number(raw);
      var ms = raw.length === 13 ? n : n * 1000;
      var dt = new Date(ms);
      if (!isFinite(dt.getTime())) return "";
      return dt.toISOString().slice(0, 10);
    }
    return "";
  }

  function normalizePoints(points) {
    var mapped = [];
    points.forEach(function (p) {
      if (!p || !isFinite(p.t) || !isFinite(p.close) || p.close <= 0) return;
      var date = new Date(p.t).toISOString().slice(0, 10);
      mapped.push({ date: date, close: p.close, t: Date.parse(date + "T00:00:00Z") });
    });
    mapped.sort(function (a, b) { return a.t - b.t; });
    var out = [];
    mapped.forEach(function (p) {
      if (out.length && out[out.length - 1].date === p.date) out[out.length - 1] = p;
      else out.push(p);
    });
    return out.map(function (p) { return { date: p.date, close: p.close }; });
  }

  function parseCsv(text) {
    var rows = csvRows(text).filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
    if (!rows.length) throw new Error("The CSV is empty.");
    if (rows.length > 10001) throw new Error("This file has more than 10,000 data rows.");
    var header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var dateIdx = -1;
    var closeIdx = -1;
    header.forEach(function (h, idx) {
      if (dateIdx < 0 && (h === "date" || h === "time" || h === "timestamp" || h === "datetime")) dateIdx = idx;
      if (closeIdx < 0 && (h === "close" || h === "adj close" || h === "adj_close" || h === "price")) closeIdx = idx;
    });
    if (dateIdx < 0 || closeIdx < 0) throw new Error("The CSV needs a header with date and close columns. Dates must be YYYY-MM-DD.");
    var points = [];
    var skipped = 0;
    for (var i = 1; i < rows.length; i++) {
      var date = parseDateCell(rows[i][dateIdx]);
      var close = Number(String(rows[i][closeIdx] || "").replace(/[$,]/g, ""));
      if (!date || !isFinite(close) || close <= 0) { skipped++; continue; }
      points.push({ t: Date.parse(date + "T00:00:00Z"), close: close });
    }
    var series = normalizePoints(points);
    if (series.length < 10) throw new Error("Need at least 10 rows with a YYYY-MM-DD date and a positive close.");
    return { series: series, skipped: skipped };
  }

  root.TraderFloBacktest = {
    runBacktest: runBacktest,
    parseCsv: parseCsv,
    normalizePoints: normalizePoints
  };

  if (typeof document === "undefined" || !document.getElementById("backtest-form")) return;

  var F = root.TraderFlo;
  var lastSeries = null;
  var lastSource = "";
  var lastResult = null;

  function showError(message) {
    var el = document.getElementById("bt-error");
    if (!message) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = message;
  }

  function readOptions(strategy) {
    return {
      strategy: strategy,
      fast: Math.round(Number(document.getElementById("bt-fast").value)),
      slow: Math.round(Number(document.getElementById("bt-slow").value)),
      rsiPeriod: Math.round(Number(document.getElementById("bt-rsi").value)),
      oversold: Number(document.getElementById("bt-os").value),
      overbought: Number(document.getElementById("bt-ob").value),
      entryN: Math.round(Number(document.getElementById("bt-entry").value)),
      exitN: Math.round(Number(document.getElementById("bt-exit").value)),
      capital: Number(document.getElementById("bt-capital").value),
      feePct: Number(document.getElementById("bt-fee").value),
      slipPct: Number(document.getElementById("bt-slip").value),
      networkUsd: Number(document.getElementById("bt-network") && document.getElementById("bt-network").value) || 0,
      liquidityUsd: Number(document.getElementById("bt-liq") && document.getElementById("bt-liq").value) || 0,
      allocationPct: Number(document.getElementById("bt-alloc").value)
    };
  }

  function selectedStrategy() {
    return document.getElementById("bt-strategy").value;
  }

  function strategyAllowed(name) {
    if (name === "sma") return F.allows("pro");
    return F.allows("elite");
  }

  function toggleFields() {
    var strategy = selectedStrategy();
    document.getElementById("fields-cross").hidden = !(strategy === "sma" || strategy === "ema");
    document.getElementById("fields-rsi").hidden = strategy !== "rsi";
    document.getElementById("fields-donchian").hidden = strategy !== "donchian";
    var note = document.getElementById("bt-tier-note");
    if (!F.allows("pro")) {
      note.hidden = false;
      note.textContent = "Running a backtest is a Pro feature. Elite adds the other three rules and the extra stats.";
    } else if (!F.allows("elite") && strategy !== "sma") {
      note.hidden = false;
      note.textContent = "EMA, RSI, and Donchian runs, plus the comparison, are Elite features. SMA crossover is included with Pro.";
    } else {
      note.hidden = true;
      note.textContent = "";
    }
  }

  function coinById(id) {
    var list = root.TRADERFLO_COINS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function loadCoinGecko(id, days) {
    var url = "https://api.coingecko.com/api/v3/coins/" + encodeURIComponent(id) + "/market_chart?vs_currency=usd&days=" + encodeURIComponent(days) + "&interval=daily";
    return F.fetchJson(url).then(function (body) {
      if (!body || !Array.isArray(body.prices)) throw new Error("CoinGecko did not return daily prices.");
      var series = root.TraderFloBacktest.normalizePoints(body.prices.map(function (p) {
        return { t: Number(p[0]), close: Number(p[1]) };
      }));
      if (series.length < 10) throw new Error("CoinGecko returned too few daily prices.");
      return { series: series, source: "CoinGecko daily prices for " + id + ", " + days + " days" };
    });
  }

  function loadCoinbase(product, days) {
    var end = Math.floor(Date.now() / 1000);
    var start = end - days * 86400;
    var chunks = [];
    for (var t = start; t < end; t += 280 * 86400) chunks.push([t, Math.min(end, t + 280 * 86400)]);
    var all = [];
    function next(i) {
      if (i >= chunks.length) {
        var series = root.TraderFloBacktest.normalizePoints(all);
        if (series.length < 10) throw new Error("Coinbase returned too few daily candles.");
        return { series: series, source: "Coinbase Exchange daily candles for " + product };
      }
      var url = "https://api.exchange.coinbase.com/products/" + encodeURIComponent(product) + "/candles?granularity=86400&start=" + chunks[i][0] + "&end=" + chunks[i][1];
      return F.fetchJson(url).then(function (body) {
        if (!Array.isArray(body)) throw new Error("Coinbase did not return candles.");
        body.forEach(function (c) { all.push({ t: Number(c[0]) * 1000, close: Number(c[4]) }); });
        return next(i + 1);
      });
    }
    return next(0);
  }

  function loadSelectedMarket() {
    var coin = coinById(document.getElementById("bt-coin").value);
    var days = document.getElementById("bt-days").value;
    if (!coin) return Promise.reject(new Error("Pick a coin or upload a CSV."));
    return loadCoinGecko(coin.id, days).catch(function (err) {
      if (!coin.coinbase) throw err;
      return loadCoinbase(coin.coinbase, Number(days)).then(function (pack) {
        var why = err && err.code === 429 ? "CoinGecko's rate limit was reached" : "CoinGecko did not return prices";
        pack.source = why + ", so these candles are from " + pack.source;
        pack.fallback = true;
        return pack;
      });
    });
  }

  function draw(result) {
    var canvas = document.getElementById("bt-canvas");
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.clientWidth || 640;
    var h = canvas.clientHeight || 280;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var start = result.start;
    var a = result.equity.slice(start);
    var b = result.buyHold.slice(start);
    var min = Infinity;
    var max = -Infinity;
    a.concat(b).forEach(function (v) {
      if (v < min) min = v;
      if (v > max) max = v;
    });
    if (!isFinite(min) || min === max) { min = min * 0.99; max = max * 1.01 || 1; }
    var pad = 16;
    function x(i) { return pad + (w - pad * 2) * (a.length <= 1 ? 0 : i / (a.length - 1)); }
    function y(v) { return pad + (h - pad * 2) * (1 - (v - min) / (max - min)); }
    function line(arr, color) {
      ctx.beginPath();
      arr.forEach(function (v, i) { if (i === 0) ctx.moveTo(x(i), y(v)); else ctx.lineTo(x(i), y(v)); });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    line(b, "#8ecbff");
    line(a, "#3ee0b0");
  }

  function stat(label, value) {
    var box = document.createElement("div");
    box.className = "stat";
    var span = document.createElement("span");
    span.textContent = label;
    var strong = document.createElement("b");
    strong.textContent = value;
    box.appendChild(span);
    box.appendChild(strong);
    return box;
  }

  function renderResult(result, source, options) {
    lastResult = result;
    var panel = document.getElementById("bt-results");
    panel.hidden = false;
    document.getElementById("bt-sim").hidden = false;
    var names = { sma: "SMA crossover", ema: "EMA crossover", rsi: "RSI reversion", donchian: "Donchian breakout" };
    document.getElementById("bt-setup").textContent = names[options.strategy] + " · " + source + " · " + result.stats.startDate + " to " + result.stats.endDate + " · starting " + F.formatUsd(options.capital) + " · fee " + options.feePct + "% , slippage " + (options.slipPct || 0) + "% and network " + F.formatUsd(options.networkUsd || 0) + " per fill · allocation " + options.allocationPct + "%. SIMULATED, not financial advice. A signal at one close is filled at the next close, worse by slippage and, when pool liquidity is entered, estimated impact size/(liquidity/2). Open positions are marked to the last close and are not counted as closed trades. Buy and hold enters on the first date a fill was possible, with the same costs, and is marked to the last close.";
    var stats = document.getElementById("bt-stats");
    stats.replaceChildren();
    var s = result.stats;
    stats.appendChild(stat("Closed trades", F.formatNum(s.tradeCount, 0)));
    stats.appendChild(stat("Simulated net return", F.formatPct(s.totalReturn * 100)));
    stats.appendChild(stat("Simulated gross return", F.formatPct((s.grossReturn || 0) * 100)));
    stats.appendChild(stat("Total cost drag", F.formatUsd(s.costDrag || 0)));
    stats.appendChild(stat("Break-even move", s.breakEvenMovePct == null ? "—" : F.formatPct(s.breakEvenMovePct, 2)));
    stats.appendChild(stat("Max drawdown", F.formatPct(-s.maxDrawdown * 100).replace("+", "")));
    stats.appendChild(stat("Buy and hold return", F.formatPct(s.buyHoldReturn * 100)));
    stats.appendChild(stat("Final equity", F.formatUsd(s.finalEquity)));
    stats.appendChild(stat("Buy and hold equity", F.formatUsd(s.buyHoldEquity)));
    var advanced = document.getElementById("bt-advanced");
    if (F.allows("elite")) {
      advanced.hidden = false;
      var extra = document.getElementById("bt-extra");
      extra.replaceChildren();
      extra.appendChild(stat("Win rate", s.winRate == null ? "—" : F.formatPct(s.winRate * 100, 1).replace("+", "")));
      extra.appendChild(stat("Profit factor", s.profitFactor == null ? (s.tradeCount ? "No losing trades" : "—") : F.formatNum(s.profitFactor, 2)));
      extra.appendChild(stat("Average win", s.avgWin == null ? "—" : F.formatUsd(s.avgWin)));
      extra.appendChild(stat("Average loss", s.avgLoss == null ? "—" : F.formatUsd(s.avgLoss)));
      extra.appendChild(stat("Largest losing trade", s.largestLoss == null ? "—" : F.formatUsd(s.largestLoss)));
      extra.appendChild(stat("Time in market", F.formatPct(s.exposure * 100, 1).replace("+", "")));
    } else {
      advanced.hidden = true;
    }
    var openNote = document.getElementById("bt-open");
    openNote.hidden = !result.open;
    draw(result);
    var body = document.getElementById("bt-trades");
    body.replaceChildren();
    var shown = result.trades.slice(-50);
    shown.forEach(function (t) {
      var tr = document.createElement("tr");
      [t.entryDate, t.exitDate].forEach(function (v) {
        var td = document.createElement("td");
        td.textContent = v;
        tr.appendChild(td);
      });
      [t.entryPrice, t.exitPrice].forEach(function (v) {
        var td = document.createElement("td");
        td.className = "num";
        td.textContent = F.formatUsd(v);
        tr.appendChild(td);
      });
      var pnl = document.createElement("td");
      pnl.className = "num " + (t.pnl > 0 ? "up" : t.pnl < 0 ? "down" : "");
      pnl.textContent = F.formatUsd(t.pnl);
      var ret = document.createElement("td");
      ret.className = "num " + (t.ret > 0 ? "up" : t.ret < 0 ? "down" : "");
      ret.textContent = F.formatPct(t.ret * 100);
      tr.appendChild(pnl);
      tr.appendChild(ret);
      body.appendChild(tr);
    });
    var cap = document.getElementById("bt-trade-cap");
    cap.textContent = result.trades.length > shown.length
      ? "Showing the latest " + shown.length + " of " + result.trades.length + " closed trades."
      : (result.trades.length ? "" : "The rule did not close a trade on this series.");
  }

  function renderCompare(rows) {
    var panel = document.getElementById("bt-compare");
    panel.hidden = false;
    var body = document.getElementById("bt-compare-body");
    body.replaceChildren();
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      var name = document.createElement("td");
      name.textContent = row.name;
      tr.appendChild(name);
      if (!row.ok) {
        var err = document.createElement("td");
        err.colSpan = 4;
        err.textContent = row.error;
        tr.appendChild(err);
      } else {
        [F.formatNum(row.stats.tradeCount, 0), F.formatPct(row.stats.totalReturn * 100), F.formatPct(-row.stats.maxDrawdown * 100).replace("+", ""), F.formatPct(row.stats.buyHoldReturn * 100)].forEach(function (text) {
          var td = document.createElement("td");
          td.className = "num";
          td.textContent = text;
          tr.appendChild(td);
        });
      }
      body.appendChild(tr);
    });
  }

  function ensureSeries() {
    var file = document.getElementById("bt-file").files[0];
    if (file) {
      return file.text().then(function (text) {
        var parsed = root.TraderFloBacktest.parseCsv(text);
        var source = "your CSV (" + parsed.series.length + " closes";
        if (parsed.skipped) source += ", " + parsed.skipped + " rows skipped";
        source += "). Uploaded prices are not checked against a market.";
        return { series: parsed.series, source: source };
      });
    }
    if (lastSeries && document.getElementById("bt-reuse").checked) {
      return Promise.resolve({ series: lastSeries, source: lastSource });
    }
    return loadSelectedMarket();
  }

  function runOne(event) {
    event.preventDefault();
    showError("");
    document.getElementById("bt-compare").hidden = true;
    if (!F.allows("pro")) {
      document.getElementById("bt-results").hidden = true;
      showError("The backtester is included with Pro and Elite. Free includes the watchlist, charts, and calculators.");
      return;
    }
    var strategy = selectedStrategy();
    if (!strategyAllowed(strategy)) {
      document.getElementById("bt-results").hidden = true;
      showError("That rule is an Elite feature. Pro runs the SMA crossover.");
      return;
    }
    var options = readOptions(strategy);
    var button = document.getElementById("bt-run");
    button.disabled = true;
    ensureSeries().then(function (pack) {
      lastSeries = pack.series;
      lastSource = pack.source;
      document.getElementById("bt-reuse").checked = true;
      var result = root.TraderFloBacktest.runBacktest(pack.series, options);
      renderResult(result, pack.source, options);
    }).catch(function (err) {
      document.getElementById("bt-results").hidden = true;
      showError(err && err.message ? err.message : "The backtest could not run.");
    }).then(function () { button.disabled = false; });
  }

  function runCompare(event) {
    event.preventDefault();
    showError("");
    if (!F.allows("elite")) {
      document.getElementById("bt-compare").hidden = true;
      showError("Comparing strategies is an Elite feature.");
      return;
    }
    var button = document.getElementById("bt-compare-btn");
    button.disabled = true;
    ensureSeries().then(function (pack) {
      lastSeries = pack.series;
      lastSource = pack.source;
      document.getElementById("bt-reuse").checked = true;
      var specs = [
        ["SMA crossover", "sma"],
        ["EMA crossover", "ema"],
        ["RSI reversion", "rsi"],
        ["Donchian breakout", "donchian"]
      ];
      var rows = specs.map(function (spec) {
        try {
          var result = root.TraderFloBacktest.runBacktest(pack.series, readOptions(spec[1]));
          return { name: spec[0], ok: true, stats: result.stats };
        } catch (err) {
          return { name: spec[0], ok: false, error: err.message };
        }
      });
      renderCompare(rows);
      var focus = selectedStrategy();
      if (strategyAllowed(focus)) {
        try { renderResult(root.TraderFloBacktest.runBacktest(pack.series, readOptions(focus)), pack.source, readOptions(focus)); }
        catch (err) { showError(err.message); }
      }
    }).catch(function (err) {
      showError(err && err.message ? err.message : "Prices could not be loaded.");
    }).then(function () { button.disabled = false; });
  }

  function fillCoins() {
    var select = document.getElementById("bt-coin");
    (root.TRADERFLO_COINS || []).forEach(function (coin) {
      var opt = document.createElement("option");
      opt.value = coin.id;
      opt.textContent = coin.name + " (" + coin.symbol + ")";
      select.appendChild(opt);
    });
  }

  fillCoins();
  toggleFields();
  if (root.TraderFloCosts) {
    var savedCosts = root.TraderFloCosts.load();
    var feeEl = document.getElementById("bt-fee");
    var slipEl = document.getElementById("bt-slip");
    var netEl = document.getElementById("bt-network");
    if (feeEl) feeEl.value = savedCosts.feePct;
    if (slipEl) slipEl.value = savedCosts.slipPct;
    if (netEl) netEl.value = savedCosts.networkUsd;
    document.getElementById("backtest-form").addEventListener("change", function () {
      root.TraderFloCosts.save({
        feePct: Number(document.getElementById("bt-fee").value),
        slipPct: Number(document.getElementById("bt-slip").value),
        networkUsd: Number(document.getElementById("bt-network") && document.getElementById("bt-network").value) || 0,
        maxPoolPct: savedCosts.maxPoolPct
      });
    });
  }
  document.getElementById("bt-strategy").addEventListener("change", toggleFields);
  document.getElementById("backtest-form").addEventListener("submit", runOne);
  document.getElementById("bt-compare-btn").addEventListener("click", runCompare);
  document.getElementById("bt-file").addEventListener("change", function () {
    document.getElementById("bt-reuse").checked = false;
    lastSeries = null;
  });
  window.addEventListener("resize", function () { if (lastResult) draw(lastResult); });
})(typeof window !== "undefined" ? window : globalThis);
