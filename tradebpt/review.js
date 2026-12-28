(function () {
  "use strict";
  function money(n) {
    if (!isFinite(n)) return "—";
    return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function deskFills() {
    try {
      var desk = JSON.parse(localStorage.getItem("traderflo_desk_v1") || "{}");
      return Array.isArray(desk.fills) ? desk.fills : [];
    } catch (e) {
      return [];
    }
  }

  function render(tickets) {
    var realized = 0;
    var gross = 0;
    var fees = 0;
    var drag = 0;
    var failed = 0;
    var body = document.getElementById("review-body");
    body.replaceChildren();
    var cash = 0;
    var mismatch = 0;
    tickets.forEach(function (ticket) {
      if (ticket.status === "rejected" || ticket.status === "expired" || ticket.status === "canceled" || ticket.status === "unresolved") failed++;
      fees += Number(ticket.fee) || 0;
      var pnl = Number(ticket.pnl);
      if (isFinite(pnl)) realized += pnl;
      if (isFinite(Number(ticket.grossPnl))) gross += Number(ticket.grossPnl);
      else if (isFinite(pnl)) gross += pnl;
      if (isFinite(Number(ticket.costDrag))) drag += Number(ticket.costDrag);
      if (ticket.expectedDelta != null && ticket.actualDelta != null) {
        if (Math.abs(Number(ticket.expectedDelta) - Number(ticket.actualDelta)) > 0.02) mismatch++;
        cash += Number(ticket.actualDelta);
      }
      var tr = document.createElement("tr");
      [ticket.symbol || "—", ticket.status, money(Number(ticket.fee) || 0), isFinite(pnl) ? money(pnl) : "—", ticket.reason || ""].forEach(function (value) {
        var td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    deskFills().forEach(function (fill) {
      if (fill.side !== "sell") return;
      var pnl = Number(fill.pnl);
      if (isFinite(pnl)) realized += pnl;
      if (isFinite(Number(fill.grossPnl))) gross += Number(fill.grossPnl);
      else if (isFinite(pnl)) gross += pnl;
      fees += Number(fill.fee) || 0;
      if (isFinite(Number(fill.costDrag))) drag += Number(fill.costDrag);
      var tr = document.createElement("tr");
      [fill.symbol || "—", "desk close", money(Number(fill.fee) || 0), isFinite(pnl) ? money(pnl) : "—", fill.reason || "simulated desk fill"].forEach(function (value) {
        var td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    document.getElementById("review-pnl").textContent = money(realized);
    var grossEl = document.getElementById("review-gross");
    var dragEl = document.getElementById("review-drag");
    var beEl = document.getElementById("review-be");
    if (grossEl) grossEl.textContent = money(gross);
    document.getElementById("review-fees").textContent = money(fees);
    if (dragEl) dragEl.textContent = money(drag || (gross - realized));
    if (beEl && window.TraderFloCosts) {
      var be = window.TraderFloCosts.breakEven({ price: 1, spend: 100, costs: window.TraderFloCosts.load() });
      beEl.textContent = be == null ? "—" : be.toFixed(2) + "%";
    }
    document.getElementById("review-failed").textContent = String(failed);
    var desk = {};
    try { desk = JSON.parse(localStorage.getItem("traderflo_desk_v1") || "{}"); } catch (e) { desk = {}; }
    var open = (desk.positions || []).length;
    document.getElementById("review-open").textContent = String(open);
    document.getElementById("review-recon").textContent = mismatch ? mismatch + " rows do not reconcile." : "Each closed ticket's cash change matches its P&L.";
    document.getElementById("review-cash").textContent = money(cash);
    var note = document.getElementById("review-cost-note");
    if (note && window.TraderFloCosts) {
      var c = window.TraderFloCosts.load();
      note.textContent = "Cost settings in this browser: fee " + c.feePct + "% per side, slippage " + c.slipPct + "% per side, network $" + c.networkUsd + " per fill, pool-share cap " + c.maxPoolPct + "%. Simulated, not financial advice.";
    }
  }

  if (!window.TraderFlo.allows("pro")) {
    document.getElementById("review-gate").hidden = false;
    var note = document.getElementById("review-cost-note");
    if (note && window.TraderFloCosts) {
      var c = window.TraderFloCosts.load();
      note.textContent = "Cost settings in this browser: fee " + c.feePct + "% per side, slippage " + c.slipPct + "% per side, network $" + c.networkUsd + " per fill. Simulated, not financial advice.";
    }
    return;
  }
  window.TraderFloStore.all("tickets").then(render).catch(function (err) {
    document.getElementById("review-recon").textContent = err.message || "The local database could not be read.";
  });
})();
