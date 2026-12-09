(function () {
  "use strict";
  var F = window.TraderFlo;
  var KEY = "traderflo_alerts_v1";
  var timer = null;

  function load() {
    try {
      var rows = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(rows) ? rows : [];
    } catch (e) {
      return [];
    }
  }

  function save(rows) { localStorage.setItem(KEY, JSON.stringify(rows)); }

  function setStatus(message, isError) {
    var el = document.getElementById("al-status");
    el.hidden = !message;
    el.className = isError ? "alert" : "source-note";
    el.textContent = message || "";
  }

  function log(message) {
    var list = document.getElementById("al-log");
    var item = document.createElement("li");
    item.textContent = F.utcTime(Date.now()) + " — " + message;
    list.insertBefore(item, list.firstChild);
  }

  function coinLabel(id) {
    var list = window.TRADERFLO_COINS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].symbol + " · " + list[i].name;
    return id;
  }

  function render() {
    var rows = load();
    var body = document.getElementById("al-body");
    body.replaceChildren();
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      var name = document.createElement("td");
      name.textContent = row.label;
      var rule = document.createElement("td");
      rule.textContent = (row.direction === "above" ? "Above " : "Below ") + F.formatUsd(row.price);
      var last = document.createElement("td");
      last.className = "num";
      last.textContent = typeof row.lastPrice === "number" ? F.formatUsd(row.lastPrice) : "—";
      var state = document.createElement("td");
      state.textContent = row.triggeredAt ? "Triggered " + F.utcTime(row.triggeredAt) : "Watching";
      var actions = document.createElement("td");
      if (row.triggeredAt) {
        var rearm = document.createElement("button");
        rearm.type = "button";
        rearm.className = "linkish";
        rearm.textContent = "Rearm";
        rearm.addEventListener("click", function () {
          save(load().map(function (item) {
            if (item.id !== row.id) return item;
            item.triggeredAt = null;
            return item;
          }));
          render();
        });
        actions.appendChild(rearm);
        actions.appendChild(document.createTextNode(" "));
      }
      var del = document.createElement("button");
      del.type = "button";
      del.className = "linkish";
      del.textContent = "Delete";
      del.addEventListener("click", function () {
        save(load().filter(function (item) { return item.id !== row.id; }));
        render();
      });
      actions.appendChild(del);
      [name, rule, last, state, actions].forEach(function (td) { tr.appendChild(td); });
      body.appendChild(tr);
    });
    document.getElementById("al-empty").hidden = rows.length > 0;
    var gate = document.getElementById("al-gate");
    gate.hidden = F.allows("pro");
    document.getElementById("al-form").hidden = !F.allows("pro");
  }

  function notify(row, price) {
    var text = row.label + " is " + (row.direction === "above" ? "above " : "below ") + F.formatUsd(row.price) + ". Last price " + F.formatUsd(price) + ". This is an educational alert, not an order.";
    log(text);
    if (window.Notification && Notification.permission === "granted") {
      try { new Notification("TraderFlo price alert", { body: text, tag: row.id }); }
      catch (e) { /* notifications can fail even after permission */ }
    }
  }

  function check() {
    var rows = load().filter(function (row) { return !row.triggeredAt; });
    if (!rows.length || !F.allows("pro")) return;
    if (document.visibilityState === "hidden") return;
    var ids = [];
    rows.forEach(function (row) { if (ids.indexOf(row.coinId) === -1) ids.push(row.coinId); });
    var url = "https://api.coingecko.com/api/v3/simple/price?ids=" + ids.map(encodeURIComponent).join(",") + "&vs_currencies=usd";
    F.fetchJson(url).then(function (body) {
      if (!body || typeof body !== "object") throw new Error("CoinGecko did not return prices.");
      var all = load();
      var changed = false;
      all.forEach(function (row) {
        if (row.triggeredAt) return;
        var quote = body[row.coinId];
        if (!quote || typeof quote.usd !== "number") return;
        row.lastPrice = quote.usd;
        changed = true;
        var hit = row.direction === "above" ? quote.usd >= row.price : quote.usd <= row.price;
        if (hit) {
          row.triggeredAt = Date.now();
          notify(row, quote.usd);
        }
      });
      if (changed) save(all);
      render();
      setStatus("Last check " + F.utcTime(Date.now()) + " via CoinGecko. Alerts run only while this tab is open and visible. A triggered alert stays triggered until you rearm it.", false);
    }).catch(function (err) {
      setStatus(err.message || "The price check failed. No alert was fired.", true);
    });
  }

  function fillCoins() {
    var select = document.getElementById("al-coin");
    (window.TRADERFLO_COINS || []).forEach(function (coin) {
      var opt = document.createElement("option");
      opt.value = coin.id;
      opt.textContent = coin.symbol + " · " + coin.name;
      select.appendChild(opt);
    });
  }

  document.getElementById("al-form").addEventListener("submit", function (event) {
    event.preventDefault();
    if (!F.allows("pro")) return;
    var coinId = document.getElementById("al-coin").value;
    var direction = document.getElementById("al-dir").value;
    var price = Number(document.getElementById("al-price").value);
    if (!/^[a-z0-9-]{1,64}$/.test(coinId)) return setStatus("Pick a coin.", true);
    if (direction !== "above" && direction !== "below") return setStatus("Pick above or below.", true);
    if (!(price > 0)) return setStatus("The alert price has to be greater than zero.", true);
    var rows = load();
    if (rows.length >= 20) return setStatus("Twenty alerts is the cap, so the price check stays one request.", true);
    rows.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      coinId: coinId,
      label: coinLabel(coinId),
      direction: direction,
      price: price,
      created: Date.now(),
      triggeredAt: null,
      lastPrice: null
    });
    save(rows);
    document.getElementById("al-price").value = "";
    render();
    check();
  });

  document.getElementById("al-permission").addEventListener("click", function () {
    if (!window.Notification) {
      setStatus("This browser does not offer notifications. Triggered alerts still appear in the list on this page.", true);
      return;
    }
    Notification.requestPermission().then(function (result) {
      setStatus(result === "granted"
        ? "Browser notifications are on for this site. They fire only while this tab is open."
        : "Notifications were not allowed. Triggered alerts still appear in the list on this page.", result !== "granted");
    });
  });

  fillCoins();
  render();
  if (F.allows("pro")) {
    check();
    timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") check();
    });
  }
})();
