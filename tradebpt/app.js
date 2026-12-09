(function () {
  "use strict";

  var PLAN_KEY = "traderflo_plan";

  function normalizePlan(value) {
    var v = String(value || "").toLowerCase();
    if (v === "pro" || v === "elite" || v === "free") return v;
    return "";
  }

  function storedPlan() {
    try {
      var v = normalizePlan(localStorage.getItem(PLAN_KEY));
      return v === "pro" || v === "elite" ? v : "free";
    } catch (e) {
      return "free";
    }
  }

  function setStoredPlan(next) {
    try {
      if (next === "free") localStorage.removeItem(PLAN_KEY);
      else localStorage.setItem(PLAN_KEY, next);
    } catch (e) { /* private mode */ }
  }

  function capturePlanFromUrl() {
    var params;
    try { params = new URLSearchParams(window.location.search); }
    catch (e) { return ""; }
    var incoming = normalizePlan(params.get("plan"));
    if (!incoming) return "";
    setStoredPlan(incoming);
    return incoming;
  }

  function plan() { return storedPlan(); }

  function rank(p) {
    if (p === "elite") return 2;
    if (p === "pro") return 1;
    return 0;
  }

  function allows(level) { return rank(plan()) >= rank(level); }

  function checkoutUrl(which) {
    var raw = which === "elite" ? window.ELITE_CHECKOUT_URL : window.PRO_CHECKOUT_URL;
    return typeof raw === "string" ? raw.trim() : "";
  }

  function applyCheckout() {
    var nodes = document.querySelectorAll("[data-checkout]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var which = el.getAttribute("data-checkout") === "elite" ? "elite" : "pro";
      var url = checkoutUrl(which);
      var label = el.getAttribute("data-checkout-label");
      if (url) {
        el.setAttribute("href", url);
        if (label) el.textContent = label;
      } else {
        var subject = which === "elite" ? "TraderFlo Elite" : "TraderFlo Pro";
        el.setAttribute("href", "mailto:pnsgloballlc@gmail.com?subject=" + encodeURIComponent(subject + " checkout"));
        el.textContent = "Coming soon";
      }
    }
  }

  function paintPlan() {
    var p = plan();
    var label = p === "elite" ? "Elite" : p === "pro" ? "Pro" : "Free";
    var pills = document.querySelectorAll("[data-plan-pill]");
    for (var i = 0; i < pills.length; i++) {
      pills[i].textContent = label;
      pills[i].setAttribute("data-level", p);
    }
  }

  function showWelcome(incoming) {
    if (incoming !== "pro" && incoming !== "elite") return;
    var name = incoming === "elite" ? "Elite" : "Pro";
    var extra = incoming === "elite"
      ? "Multi-strategy backtests and advanced analytics are included."
      : "The backtester, full journal, and price alerts are unlocked.";
    var bar = document.createElement("div");
    bar.className = "welcome";
    bar.id = "plan-welcome";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-live", "polite");
    var strong = document.createElement("strong");
    strong.textContent = "Welcome to TraderFlo " + name + ". ";
    bar.appendChild(strong);
    bar.appendChild(document.createTextNode(extra + " This unlock is stored in this browser only. It is not an account login."));
    var skip = document.querySelector(".skip");
    if (skip && skip.parentNode) skip.parentNode.insertBefore(bar, skip.nextSibling);
    else document.body.insertBefore(bar, document.body.firstChild);
  }

  function setupNav() {
    var btn = document.querySelector(".nav-toggle");
    var nav = document.getElementById("site-nav");
    if (!btn || !nav) return;
    btn.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function cleanupServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      for (var i = 0; i < regs.length; i++) regs[i].update();
    }).catch(function () {});
  }

  function fetchJson(url, options) {
    var opts = options || {};
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);
    var headers = { Accept: "application/json" };
    if (opts.headers) Object.keys(opts.headers).forEach(function (key) { headers[key] = opts.headers[key]; });
    return fetch(url, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body,
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      clearTimeout(timer);
      return res.text().then(function (text) {
        var body = null;
        if (text) {
          try { body = JSON.parse(text); } catch (e) { body = null; }
        }
        if (res.status === 429) {
          var limited = new Error("The data provider rate limit was reached. Wait a minute and try again.");
          limited.code = 429;
          throw limited;
        }
        if (!res.ok) {
          var failed = new Error("The data provider returned an error (" + res.status + ").");
          failed.code = res.status;
          throw failed;
        }
        return body;
      });
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.code) throw err;
      if (err && err.name === "AbortError") throw new Error("The data request timed out.");
      throw new Error("Could not reach the data provider. Check your connection and try again.");
    });
  }

  function formatUsd(n) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    var abs = Math.abs(n);
    var max = abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs >= 0.0001 ? 6 : 8;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: max
    }).format(n);
  }

  function formatPct(n, digits) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    var d = digits == null ? 2 : digits;
    var sign = n > 0 ? "+" : "";
    return sign + n.toFixed(d) + "%";
  }

  function formatNum(n, digits) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    return new Intl.NumberFormat("en-US", {
      maximumFractionDigits: digits == null ? 2 : digits
    }).format(n);
  }

  function utcTime(ms) {
    try {
      return new Date(ms).toLocaleTimeString("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit", second: "2-digit" }) + " UTC";
    } catch (e) {
      return new Date(ms).toISOString();
    }
  }

  var incoming = capturePlanFromUrl();
  paintPlan();
  applyCheckout();
  setupNav();
  showWelcome(incoming);
  cleanupServiceWorker();

  var reset = document.querySelector("[data-reset-plan]");
  if (reset) {
    reset.addEventListener("click", function () {
      setStoredPlan("free");
      var url = new URL(window.location.href);
      url.searchParams.delete("plan");
      window.location.assign(url.pathname + url.search + url.hash);
    });
  }

  window.TraderFlo = {
    plan: plan,
    allows: allows,
    setPlan: setStoredPlan,
    fetchJson: fetchJson,
    formatUsd: formatUsd,
    formatPct: formatPct,
    formatNum: formatNum,
    utcTime: utcTime,
    applyCheckout: function () { applyCheckout(); paintPlan(); }
  };
})();
