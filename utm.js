/* Campaign tagging, no third-party code, no cookies, nothing sent anywhere except in the links you click.
   Reads utm_* from the page URL (letters, digits, - and _ only), keeps it for this tab, then:
   - adds the same utm_* to Shopify product links (Shopify's own reports show the source)
   - adds client_reference_id to Stripe payment links (shows on the Stripe payment)
   - fills the hidden "utm" field on the signup form */
(function () {
  try {
    var tq = new URLSearchParams(window.location.search), tm = document.getElementById("thanks-msg");
    if (tm && (tq.get("feedback") === "thanks" || tq.get("signup") === "thanks")) { tm.hidden = false; }
  } catch (e) { /* message stays hidden */ }
  var OK = /^[A-Za-z0-9_-]{1,40}$/, KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"], tags = {};
  function clean(o) { var r = {}; KEYS.forEach(function (k) { if (o && typeof o[k] === "string" && OK.test(o[k])) { r[k] = o[k]; } }); return r; }
  try {
    var q = new URLSearchParams(window.location.search), fresh = {};
    KEYS.forEach(function (k) { var v = q.get(k); if (v) { fresh[k] = v; } });
    fresh = clean(fresh);
    if (Object.keys(fresh).length) { tags = fresh; window.sessionStorage.setItem("yaro_utm", JSON.stringify(fresh)); }
    else { tags = clean(JSON.parse(window.sessionStorage.getItem("yaro_utm") || "{}")); }
  } catch (e) { tags = clean(tags); }
  var names = Object.keys(tags);
  if (!names.length) { return; }
  var ref = [tags.utm_source, tags.utm_campaign, tags.utm_content].filter(Boolean).join("_").slice(0, 100);
  var links = document.querySelectorAll("a[href]");
  for (var i = 0; i < links.length; i++) {
    var u;
    try { u = new URL(links[i].getAttribute("href"), window.location.href); } catch (e) { continue; }
    if (u.protocol !== "https:") { continue; }
    if (u.hostname === "buy.stripe.com") { u.searchParams.set("client_reference_id", ref); links[i].setAttribute("href", u.toString()); }
    else if (u.hostname === "vb3mfp-qd.myshopify.com") { names.forEach(function (k) { u.searchParams.set(k, tags[k]); }); links[i].setAttribute("href", u.toString()); }
  }
  var f = document.querySelectorAll("input[data-utm]");
  for (var j = 0; j < f.length; j++) { f[j].value = ref; }
})();
