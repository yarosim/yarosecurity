/* Campaign tagging. First-party, no cookies, nothing sent except in the forms and links you use.
   Reads utm_* from the page URL (letters, digits, hyphen and underscore only) and document.referrer,
   keeps both for this tab, then:
   - writes them into hidden fields named utm and source on every form
   - adds the same utm_* to Shopify product links
   - adds client_reference_id to Stripe payment links
   - reveals #sticky-cta after the reader has scrolled 40% of the page */
(function () {
  try {
    var tq = new URLSearchParams(window.location.search);
    if (tq.get("feedback") === "thanks" || tq.get("signup") === "thanks") {
      var tm = document.createElement("div");
      tm.id = "thanks-msg"; tm.setAttribute("role", "status"); tm.setAttribute("aria-live", "polite");
      tm.setAttribute("style", "background:#0e2438;border-bottom:1px solid #223052;color:#34d399;text-align:center;padding:12px 16px;font-weight:600");
      tm.textContent = "Thank you, we got your message.";
      document.body.insertBefore(tm, document.body.firstChild);
    }
  } catch (e) { /* no message */ }

  var OK = /^[A-Za-z0-9_-]{1,40}$/, KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"], tags = {};
  function clean(o) {
    var r = {};
    KEYS.forEach(function (k) { if (o && typeof o[k] === "string" && OK.test(o[k])) { r[k] = o[k]; } });
    return r;
  }
  function hostOf(url) {
    try { return new URL(url).hostname; } catch (e) { return ""; }
  }
  try {
    var q = new URLSearchParams(window.location.search), fresh = {};
    KEYS.forEach(function (k) { var v = q.get(k); if (v) { fresh[k] = v; } });
    fresh = clean(fresh);
    if (Object.keys(fresh).length) { tags = fresh; window.sessionStorage.setItem("yaro_utm", JSON.stringify(fresh)); }
    else { tags = clean(JSON.parse(window.sessionStorage.getItem("yaro_utm") || "{}")); }
  } catch (e) { tags = clean(tags); }

  var referrer = "";
  try {
    var current = (document.referrer || "").replace(/[\u0000-\u001f]/g, "").slice(0, 500);
    var saved = window.sessionStorage.getItem("yaro_ref") || "";
    var currentHost = hostOf(current);
    if (current && currentHost && currentHost !== window.location.hostname) {
      referrer = current;
      window.sessionStorage.setItem("yaro_ref", referrer);
    } else if (!saved && current) {
      referrer = current;
      window.sessionStorage.setItem("yaro_ref", referrer);
    } else {
      referrer = saved;
    }
  } catch (e) { referrer = ""; }

  var names = Object.keys(tags);
  var utmStr = KEYS.filter(function (k) { return tags[k]; }).map(function (k) { return k + "=" + tags[k]; }).join("&");
  var ref = [tags.utm_source, tags.utm_campaign, tags.utm_content].filter(Boolean).join("_").slice(0, 100);

  if (names.length) {
    var links = document.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var u;
      try { u = new URL(links[i].getAttribute("href"), window.location.href); } catch (e) { continue; }
      if (u.protocol !== "https:") { continue; }
      if (u.hostname === "buy.stripe.com") { u.searchParams.set("client_reference_id", ref); links[i].setAttribute("href", u.toString()); }
      else if (u.hostname === "vb3mfp-qd.myshopify.com") { names.forEach(function (k) { u.searchParams.set(k, tags[k]); }); links[i].setAttribute("href", u.toString()); }
    }
  }

  var utmFields = document.querySelectorAll('input[name="utm"], input[data-utm]');
  for (var j = 0; j < utmFields.length; j++) { if (utmStr) { utmFields[j].value = utmStr; } }
  var sourceFields = document.querySelectorAll('input[name="source"]');
  for (var s = 0; s < sourceFields.length; s++) {
    if (!referrer) { continue; }
    var base = sourceFields[s].getAttribute("data-source-base");
    if (base == null) {
      base = sourceFields[s].value || "";
      sourceFields[s].setAttribute("data-source-base", base);
    }
    sourceFields[s].value = base ? (base + " | " + referrer) : referrer;
  }

  var bar = document.getElementById("sticky-cta");
  if (bar) {
    var onScroll = function () {
      var doc = document.documentElement;
      var scrolled = doc.scrollTop || document.body.scrollTop || 0;
      var max = Math.max((doc.scrollHeight || 0) - (doc.clientHeight || 0), 1);
      if (scrolled / max >= 0.4) {
        bar.hidden = false;
        document.body.classList.add("has-sticky-cta");
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
})();
