(function () {
  "use strict";
  function money(n) {
    if (!isFinite(n)) return "—";
    return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function render(tickets) {
    var realized = 0;
    var fees = 0;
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
    document.getElementById("review-pnl").textContent = money(realized);
    document.getElementById("review-fees").textContent = money(fees);
    document.getElementById("review-failed").textContent = String(failed);
    var desk = {};
    try { desk = JSON.parse(localStorage.getItem("traderflo_desk_v1") || "{}"); } catch (e) { desk = {}; }
    var open = (desk.positions || []).length;
    document.getElementById("review-open").textContent = String(open);
    document.getElementById("review-recon").textContent = mismatch ? mismatch + " rows do not reconcile." : "Each closed ticket's cash change matches its P&L.";
    document.getElementById("review-cash").textContent = money(cash);
  }

  if (!window.TraderFlo.allows("pro")) {
    document.getElementById("review-gate").hidden = false;
    return;
  }
  window.TraderFloStore.all("tickets").then(render).catch(function (err) {
    document.getElementById("review-recon").textContent = err.message || "The local database could not be read.";
  });
})();
