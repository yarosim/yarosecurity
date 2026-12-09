(function () {
  "use strict";
  var F = window.TraderFlo;

  function num(id) {
    var el = document.getElementById(id);
    if (!el) return NaN;
    return Number(String(el.value).replace(/,/g, ""));
  }

  function show(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function error(id, message) {
    var el = document.getElementById(id);
    if (!el) return;
    if (message) {
      el.hidden = false;
      el.textContent = message;
    } else {
      el.hidden = true;
      el.textContent = "";
    }
  }

  function position(event) {
    event.preventDefault();
    var side = document.getElementById("pos-side").value;
    var equity = num("pos-equity");
    var riskPct = num("pos-risk");
    var entry = num("pos-entry");
    var stop = num("pos-stop");
    var targetRaw = document.getElementById("pos-target").value.trim();
    var target = targetRaw === "" ? null : Number(targetRaw);
    if (!(equity > 0)) return error("pos-error", "Account size has to be greater than zero.");
    if (!(riskPct > 0) || riskPct > 100) return error("pos-error", "Risk percent has to be greater than zero and at most 100.");
    if (!(entry > 0) || !(stop > 0)) return error("pos-error", "Entry and stop have to be greater than zero.");
    if (side === "long" && !(stop < entry)) return error("pos-error", "For a long, the stop has to be below the entry.");
    if (side === "short" && !(stop > entry)) return error("pos-error", "For a short, the stop has to be above the entry.");
    var riskPerUnit = Math.abs(entry - stop);
    if (!(riskPerUnit > 0)) return error("pos-error", "Entry and stop cannot be the same price.");
    var dollarRisk = equity * (riskPct / 100);
    var units = dollarRisk / riskPerUnit;
    var notional = units * entry;
    error("pos-error", "");
    show("pos-risk-unit", F.formatUsd(riskPerUnit));
    show("pos-dollar-risk", F.formatUsd(dollarRisk));
    show("pos-units", F.formatNum(units, 8));
    show("pos-notional", F.formatUsd(notional));
    show("pos-account-pct", F.formatPct((notional / equity) * 100, 2).replace("+", ""));
    var rr = document.getElementById("pos-rr-block");
    if (target == null || !isFinite(target)) {
      rr.hidden = true;
      return;
    }
    if (!(target > 0)) {
      error("pos-error", "Target, if you enter one, has to be greater than zero. Position size above still uses the stop.");
      rr.hidden = true;
      return;
    }
    var rewardPerUnit = side === "long" ? target - entry : entry - target;
    if (!(rewardPerUnit > 0)) {
      error("pos-error", "That target is on the wrong side of the entry, so there is no reward to measure. Position size above still uses the stop.");
      rr.hidden = true;
      return;
    }
    var multiple = rewardPerUnit / riskPerUnit;
    show("pos-reward-unit", F.formatUsd(rewardPerUnit));
    show("pos-multiple", F.formatNum(multiple, 2) + " R");
    show("pos-target-pnl", F.formatUsd(units * rewardPerUnit));
    show("pos-breakeven-win", F.formatPct(100 / (1 + multiple), 2).replace("+", ""));
    rr.hidden = false;
  }

  function pnl(event) {
    event.preventDefault();
    var side = document.getElementById("pnl-side").value;
    var entry = num("pnl-entry");
    var exit = num("pnl-exit");
    var qty = num("pnl-qty");
    var fees = document.getElementById("pnl-fees").value.trim() === "" ? 0 : num("pnl-fees");
    if (!(entry > 0) || !(exit > 0) || !(qty > 0)) return error("pnl-error", "Entry, exit, and quantity have to be greater than zero.");
    if (!isFinite(fees) || fees < 0) return error("pnl-error", "Fees cannot be negative.");
    var gross = side === "long" ? (exit - entry) * qty : (entry - exit) * qty;
    var net = gross - fees;
    var cost = entry * qty;
    error("pnl-error", "");
    show("pnl-gross", F.formatUsd(gross));
    show("pnl-net", F.formatUsd(net));
    show("pnl-return", F.formatPct((net / cost) * 100, 2));
    show("pnl-notional", F.formatUsd(cost));
    document.getElementById("pnl-result").hidden = false;
  }

  function compound(event) {
    event.preventDefault();
    var start = num("cmp-start");
    var rate = num("cmp-rate");
    var periods = Math.round(num("cmp-periods"));
    var add = document.getElementById("cmp-add").value.trim() === "" ? 0 : num("cmp-add");
    if (!(start > 0)) return error("cmp-error", "Starting amount has to be greater than zero.");
    if (!isFinite(rate) || rate <= -100) return error("cmp-error", "The per-period rate has to be greater than -100%.");
    if (!(periods >= 1) || periods > 240) return error("cmp-error", "Enter between 1 and 240 periods.");
    if (!isFinite(add) || add < 0) return error("cmp-error", "The added amount cannot be negative.");
    var r = rate / 100;
    var balance = start;
    var contributed = start;
    var body = document.getElementById("cmp-body");
    body.replaceChildren();
    for (var i = 1; i <= periods; i++) {
      balance = balance * (1 + r) + add;
      contributed += add;
      var tr = document.createElement("tr");
      var tdN = document.createElement("td");
      tdN.textContent = String(i);
      var tdB = document.createElement("td");
      tdB.className = "num";
      tdB.textContent = F.formatUsd(balance);
      tr.appendChild(tdN);
      tr.appendChild(tdB);
      body.appendChild(tr);
    }
    error("cmp-error", "");
    show("cmp-final", F.formatUsd(balance));
    show("cmp-contributed", F.formatUsd(contributed));
    show("cmp-growth", F.formatUsd(balance - contributed));
    document.getElementById("cmp-result").hidden = false;
  }

  document.getElementById("pos-form").addEventListener("submit", position);
  document.getElementById("pnl-form").addEventListener("submit", pnl);
  document.getElementById("cmp-form").addEventListener("submit", compound);
})();
