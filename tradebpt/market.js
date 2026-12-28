(function () {
  "use strict";
  var F = window.TraderFlo;
  var WATCH_KEY = "traderflo_watch_v1";
  var CACHE_KEY = "traderflo_quotes_v1";
  var MIN_GAP_MS = 20000;
  var CACHE_MS = 15 * 60 * 1000;
  var lastFetch = 0;
  var inFlight = false;
  var coins = loadCoins();

  function loadCoins() {
    var base = window.TRADERFLO_COINS.slice();
    try {
      var extra = JSON.parse(localStorage.getItem(WATCH_KEY) || "[]");
      extra.forEach(function (id) {
        if (!/^[a-z0-9-]{1,64}$/.test(id)) return;
        if (base.some(function (c) { return c.id === id; })) return;
        base.push({ id: id, symbol: id.toUpperCase(), name: id, kraken: null, coinbase: null, tv: null });
      });
    } catch (e) { /* ignore */ }
    return base;
  }

  function saveExtra(id) {
    var known = {};
    window.TRADERFLO_COINS.forEach(function (c) { known[c.id] = true; });
    var extra = coins.map(function (c) { return c.id; }).filter(function (id) { return !known[id]; });
    if (extra.indexOf(id) === -1) extra.push(id);
    localStorage.setItem(WATCH_KEY, JSON.stringify(extra));
  }

  function removeExtra(id) {
    coins = coins.filter(function (c) { return c.id !== id; });
    var known = {};
    window.TRADERFLO_COINS.forEach(function (c) { known[c.id] = true; });
    var extra = coins.map(function (c) { return c.id; }).filter(function (cid) { return !known[cid]; });
    localStorage.setItem(WATCH_KEY, JSON.stringify(extra));
  }

  function setStatus(message, isError) {
    var el = document.getElementById("quote-status");
    if (!el) return;
    el.textContent = message;
    el.className = isError ? "alert" : "source-note";
    el.hidden = false;
  }

  function render(rows) {
    var body = document.getElementById("quote-body");
    if (!body) return;
    body.replaceChildren();
    if (!rows.length) {
      var empty = document.createElement("tr");
      var cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "No prices to show.";
      empty.appendChild(cell);
      body.appendChild(empty);
      return;
    }
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      var name = document.createElement("td");
      var strong = document.createElement("strong");
      strong.textContent = row.symbol;
      name.appendChild(strong);
      name.appendChild(document.createTextNode(" " + row.name));
      var price = document.createElement("td");
      price.className = "num";
      price.textContent = F.formatUsd(row.price);
      var change = document.createElement("td");
      change.className = "num " + (row.change > 0 ? "up" : row.change < 0 ? "down" : "");
      change.textContent = F.formatPct(row.change);
      if (typeof row.change === "number") {
        change.setAttribute("aria-label", (row.change > 0 ? "up " : row.change < 0 ? "down " : "") + F.formatPct(row.change));
      }
      var action = document.createElement("td");
      if (row.tv) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "linkish";
        btn.textContent = "Show chart";
        btn.addEventListener("click", function () { mountChart(row.tv); });
        action.appendChild(btn);
      } else if (!window.TRADERFLO_COINS.some(function (c) { return c.id === row.id; })) {
        var del = document.createElement("button");
        del.type = "button";
        del.className = "linkish";
        del.textContent = "Remove";
        del.addEventListener("click", function () {
          removeExtra(row.id);
          refresh(true);
        });
        action.appendChild(del);
      }
      tr.appendChild(name);
      tr.appendChild(price);
      tr.appendChild(change);
      tr.appendChild(action);
      body.appendChild(tr);
    });
  }

  function readCache() {
    try {
      var cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      if (!cached || !Array.isArray(cached.rows) || typeof cached.at !== "number") return null;
      if (Date.now() - cached.at > CACHE_MS) return null;
      return cached;
    } catch (e) {
      return null;
    }
  }

  function writeCache(payload) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch (e) { /* ignore */ }
  }

  function fromCoinGecko(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("CoinGecko did not return prices.");
    }
    var rows = [];
    coins.forEach(function (coin) {
      var quote = body[coin.id];
      if (!quote || typeof quote.usd !== "number") return;
      rows.push({
        id: coin.id,
        symbol: coin.symbol,
        name: coin.name,
        tv: coin.tv,
        price: quote.usd,
        change: typeof quote.usd_24h_change === "number" ? quote.usd_24h_change : null
      });
    });
    if (!rows.length) throw new Error("CoinGecko returned no prices for this list.");
    return rows;
  }

  function fromKraken(body) {
    var result = body && body.result;
    if (!result || (body.error && body.error.length)) {
      throw new Error("Kraken did not return tickers.");
    }
    var rows = [];
    coins.forEach(function (coin) {
      if (!coin.kraken || !result[coin.kraken]) return;
      var ticker = result[coin.kraken];
      var price = parseFloat(ticker.c && ticker.c[0]);
      var open = parseFloat(ticker.o);
      if (!isFinite(price) || price <= 0) return;
      var change = isFinite(open) && open > 0 ? ((price - open) / open) * 100 : null;
      rows.push({
        id: coin.id,
        symbol: coin.symbol,
        name: coin.name,
        tv: coin.tv,
        price: price,
        change: change
      });
    });
    if (!rows.length) throw new Error("Kraken returned no matching tickers.");
    return rows;
  }

  function coinGeckoUrl() {
    var ids = coins.map(function (c) { return encodeURIComponent(c.id); }).join(",");
    return "https://api.coingecko.com/api/v3/simple/price?ids=" + ids + "&vs_currencies=usd&include_24hr_change=true";
  }

  function krakenUrl() {
    var pairs = coins.map(function (c) { return c.kraken; }).filter(Boolean);
    return "https://api.kraken.com/0/public/Ticker?pair=" + pairs.join(",");
  }

  function refresh(force) {
    if (inFlight) return;
    var now = Date.now();
    if (!force && now - lastFetch < MIN_GAP_MS) {
      setStatus("Quotes were fetched a few seconds ago. Waiting before another request so the free data limit is not hit.", false);
      return;
    }
    inFlight = true;
    var table = document.getElementById("quote-table");
    if (table) table.setAttribute("aria-busy", "true");
    setStatus("Loading prices…", false);
    F.fetchJson(coinGeckoUrl()).then(function (body) {
      var rows = fromCoinGecko(body);
      var at = Date.now();
      lastFetch = at;
      writeCache({ at: at, source: "coingecko", rows: rows });
      render(rows);
      setStatus("Source: CoinGecko public prices, fetched " + F.utcTime(at) + ". The 24h column is CoinGecko's 24-hour change. Prices can lag.", false);
    }).catch(function (err) {
      return F.fetchJson(krakenUrl()).then(function (body) {
        var rows = fromKraken(body);
        var at = Date.now();
        lastFetch = at;
        writeCache({ at: at, source: "kraken", rows: rows });
        render(rows);
        var why = err && err.code === 429
          ? "CoinGecko's rate limit was reached."
          : "CoinGecko did not return prices (" + (err && err.message ? err.message : "request failed") + ").";
        setStatus(why + " Showing Kraken public last prices instead, fetched " + F.utcTime(at) + ". The change column is versus Kraken's today-open price, not a full 24-hour window. Coins Kraken does not list here are omitted.", true);
      }).catch(function (backupErr) {
        var cached = readCache();
        if (cached) {
          render(cached.rows);
          setStatus("Showing quotes saved in this tab from " + F.utcTime(cached.at) + " (" + (cached.source === "kraken" ? "Kraken" : "CoinGecko") + "). A new request failed: " + (err.message || "unknown error") + " Backup also failed: " + (backupErr.message || "unknown error"), true);
        } else {
          render([]);
          setStatus("No prices to show. " + (err.message || "The price request failed.") + " Backup quote source: " + (backupErr.message || "failed") + ".", true);
        }
      });
    }).then(function () {
      inFlight = false;
      if (table) table.removeAttribute("aria-busy");
    });
  }

  function mountTradingView(container, scriptName, config, height) {
    if (!container) return;
    container.replaceChildren();
    container.style.height = height || "";
    var wrap = document.createElement("div");
    wrap.className = "tradingview-widget-container";
    var widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    wrap.appendChild(widget);
    var script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/" + scriptName;
    script.async = true;
    script.appendChild(document.createTextNode(JSON.stringify(config)));
    wrap.appendChild(script);
    container.appendChild(wrap);
  }

  function mountChart(symbol) {
    var input = document.getElementById("tv-symbol");
    var select = document.getElementById("tv-preset");
    if (input) input.value = symbol;
    if (select) {
      var found = false;
      for (var i = 0; i < select.options.length; i++) {
        if (select.options[i].value === symbol) { select.selectedIndex = i; found = true; break; }
      }
      if (!found) select.selectedIndex = 0;
    }
    mountTradingView(document.getElementById("tv-chart"), "embed-widget-advanced-chart.js", {
      autosize: true,
      symbol: symbol,
      interval: "D",
      timezone: "Etc/UTC",
      theme: "dark",
      style: "1",
      locale: "en",
      allow_symbol_change: true,
      hide_top_toolbar: false,
      hide_legend: false,
      withdateranges: true,
      support_host: "https://www.tradingview.com"
    }, "100%");
    var note = document.getElementById("chart-symbol-note");
    if (note) note.textContent = "Chart symbol: " + symbol + ".";
  }

  function mountTape() {
    mountTradingView(document.getElementById("tv-tape"), "embed-widget-ticker-tape.js", {
      symbols: [
        { proName: "FOREXCOM:SPXUSD", title: "S&P 500" },
        { proName: "FOREXCOM:NSXUSD", title: "US 100" },
        { proName: "FX:EURUSD", title: "EUR/USD" },
        { proName: "FX:USDJPY", title: "USD/JPY" },
        { proName: "TVC:GOLD", title: "Gold" },
        { proName: "BITSTAMP:BTCUSD", title: "Bitcoin" },
        { proName: "BITSTAMP:ETHUSD", title: "Ethereum" },
        { proName: "AMEX:SPY", title: "SPY" }
      ],
      showSymbolLogo: true,
      colorTheme: "dark",
      isTransparent: true,
      displayMode: "adaptive",
      locale: "en"
    });
  }

  function mountOverview() {
    mountTradingView(document.getElementById("tv-overview"), "embed-widget-market-overview.js", {
      colorTheme: "dark",
      dateRange: "12M",
      showChart: true,
      locale: "en",
      isTransparent: true,
      showSymbolLogo: true,
      width: "100%",
      height: "460",
      plotLineColorGrowing: "rgba(62, 224, 176, 1)",
      plotLineColorFalling: "rgba(255, 154, 166, 1)",
      gridLineColor: "rgba(42, 59, 84, 0.7)",
      scaleFontColor: "rgba(180, 194, 212, 1)",
      belowLineFillColorGrowing: "rgba(62, 224, 176, 0.12)",
      belowLineFillColorFalling: "rgba(255, 154, 166, 0.12)",
      symbolActiveColor: "rgba(62, 224, 176, 0.12)",
      tabs: [
        { title: "Crypto", symbols: [
          { s: "BITSTAMP:BTCUSD", d: "Bitcoin" },
          { s: "BITSTAMP:ETHUSD", d: "Ethereum" },
          { s: "BINANCE:SOLUSDT", d: "Solana" },
          { s: "BINANCE:XRPUSDT", d: "XRP" }
        ]},
        { title: "Indices", symbols: [
          { s: "FOREXCOM:SPXUSD", d: "S&P 500" },
          { s: "FOREXCOM:NSXUSD", d: "US 100" },
          { s: "FOREXCOM:DJI", d: "Dow" }
        ]},
        { title: "Forex", symbols: [
          { s: "FX:EURUSD", d: "EUR/USD" },
          { s: "FX:GBPUSD", d: "GBP/USD" },
          { s: "FX:USDJPY", d: "USD/JPY" }
        ]},
        { title: "Stocks", symbols: [
          { s: "NASDAQ:AAPL", d: "Apple" },
          { s: "NASDAQ:NVDA", d: "NVIDIA" },
          { s: "NASDAQ:MSFT", d: "Microsoft" },
          { s: "AMEX:SPY", d: "SPY" }
        ]}
      ]
    }, "100%");
  }

  function fillPresets() {
    var select = document.getElementById("tv-preset");
    if (!select || !window.TRADERFLO_TV_PRESETS) return;
    window.TRADERFLO_TV_PRESETS.forEach(function (item) {
      var opt = document.createElement("option");
      opt.value = item.symbol;
      opt.textContent = item.label;
      select.appendChild(opt);
    });
  }

  var refreshBtn = document.getElementById("quote-refresh");
  if (refreshBtn) refreshBtn.addEventListener("click", function () { refresh(false); });

  var addForm = document.getElementById("add-coin");
  if (addForm) {
    addForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var input = document.getElementById("coin-id");
      var id = (input.value || "").trim().toLowerCase();
      var err = document.getElementById("add-coin-error");
      if (!/^[a-z0-9-]{1,64}$/.test(id)) {
        err.hidden = false;
        err.textContent = "Use a CoinGecko id: lowercase letters, numbers, and hyphens. Example: chainlink.";
        return;
      }
      if (coins.some(function (c) { return c.id === id; })) {
        err.hidden = false;
        err.textContent = "That coin is already on the list.";
        return;
      }
      if (coins.length >= 20) {
        err.hidden = false;
        err.textContent = "The watchlist holds 20 coins so the free price request stays small.";
        return;
      }
      err.hidden = true;
      coins.push({ id: id, symbol: id.toUpperCase(), name: id, kraken: null, coinbase: null, tv: null });
      saveExtra(id);
      input.value = "";
      lastFetch = 0;
      refresh(true);
    });
  }

  var chartForm = document.getElementById("chart-form");
  if (chartForm) {
    chartForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var raw = (document.getElementById("tv-symbol").value || "").trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9.:_-]{0,40}$/.test(raw)) {
        var note = document.getElementById("chart-symbol-note");
        note.textContent = "Use a TradingView symbol such as NASDAQ:AAPL or FX:EURUSD.";
        return;
      }
      mountChart(raw);
    });
    document.getElementById("tv-preset").addEventListener("change", function (event) {
      if (event.target.value) {
        document.getElementById("tv-symbol").value = event.target.value;
        mountChart(event.target.value);
      }
    });
  }

  fillPresets();
  function startWidgets() {
    mountTape();
    mountOverview();
    mountChart("BITSTAMP:BTCUSD");
  }
  var charts = document.getElementById("charts");
  if (charts && "IntersectionObserver" in window) {
    var seen = false;
    var io = new IntersectionObserver(function (entries) {
      if (seen) return;
      if (entries.some(function (entry) { return entry.isIntersecting; })) {
        seen = true;
        io.disconnect();
        startWidgets();
      }
    }, { rootMargin: "200px" });
    io.observe(charts);
  } else if (typeof requestIdleCallback === "function") {
    requestIdleCallback(startWidgets, { timeout: 1500 });
  } else {
    setTimeout(startWidgets, 1);
  }
  refresh(true);
  setInterval(function () {
    if (document.visibilityState === "visible") refresh(true);
  }, 90000);

  window.setTimeout(function () {
    ["tv-tape", "tv-chart", "tv-overview"].forEach(function (id) {
      var box = document.getElementById(id);
      if (box && !box.querySelector("iframe")) {
        var note = document.createElement("p");
        note.className = "source-note";
        note.textContent = "This TradingView widget has not loaded. A content blocker, or TradingView being unreachable, leaves the box empty. It does not change the crypto prices in the table.";
        box.appendChild(note);
      }
    });
  }, 12000);
})();
