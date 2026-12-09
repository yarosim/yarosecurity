(function () {
  "use strict";
  var F = window.TraderFlo;
  var KEY = "traderflo_journal_v1";
  var editing = null;

  function load() {
    try {
      var rows = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(rows) ? rows : [];
    } catch (e) {
      return [];
    }
  }

  function save(rows) {
    localStorage.setItem(KEY, JSON.stringify(rows));
  }

  function pnlOf(row) {
    if (row.exit === "" || row.exit == null) return null;
    var gross = row.side === "short" ? (row.entry - row.exit) * row.qty : (row.exit - row.entry) * row.qty;
    return gross - (Number(row.fees) || 0);
  }

  function showError(message) {
    var el = document.getElementById("jn-error");
    el.hidden = !message;
    el.textContent = message || "";
  }

  function render() {
    var rows = load();
    var body = document.getElementById("jn-body");
    body.replaceChildren();
    var closedPnls = [];
    rows.forEach(function (row) {
      var pnl = pnlOf(row);
      if (pnl != null) closedPnls.push({ row: row, pnl: pnl });
      var tr = document.createElement("tr");
      function cell(value, label, className) {
        var td = document.createElement("td");
        td.textContent = value;
        td.setAttribute("data-label", label);
        if (className) td.className = className;
        return td;
      }
      tr.appendChild(cell(row.date, "Date"));
      tr.appendChild(cell(row.symbol, "Symbol"));
      tr.appendChild(cell(row.side, "Side"));
      tr.appendChild(cell(F.formatNum(row.entry, 8), "Entry", "num"));
      tr.appendChild(cell(row.exit === "" || row.exit == null ? "—" : F.formatNum(row.exit, 8), "Exit", "num"));
      tr.appendChild(cell(F.formatNum(row.qty, 8), "Qty", "num"));
      var pnlCell = cell(pnl == null ? "Open" : F.formatUsd(pnl), "P&L", "num " + (pnl > 0 ? "up" : pnl < 0 ? "down" : ""));
      tr.appendChild(pnlCell);
      tr.appendChild(cell(row.notes || "", "Notes"));
      var actions = document.createElement("td");
      actions.setAttribute("data-label", "Actions");
      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "linkish";
      edit.textContent = "Edit";
      edit.addEventListener("click", function () { startEdit(row); });
      var del = document.createElement("button");
      del.type = "button";
      del.className = "linkish";
      del.textContent = "Delete";
      del.addEventListener("click", function () {
        save(load().filter(function (item) { return item.id !== row.id; }));
        if (editing === row.id) resetForm();
        render();
      });
      actions.append(edit, document.createTextNode(" "), del);
      tr.appendChild(actions);
      body.appendChild(tr);
    });
    var pnls = closedPnls.map(function (item) { return item.pnl; });
    var net = pnls.reduce(function (sum, value) { return sum + value; }, 0);
    document.getElementById("jn-count").textContent = String(rows.length);
    document.getElementById("jn-closed").textContent = String(pnls.length);
    document.getElementById("jn-net").textContent = pnls.length ? F.formatUsd(net) : "—";
    document.getElementById("jn-limit").textContent = "The journal and CSV export stay in this browser on every tier, including Free. Clearing site data deletes them.";
    var wins = pnls.filter(function (v) { return v > 0; });
    var losses = pnls.filter(function (v) { return v < 0; });
    var grossWin = wins.reduce(function (s, v) { return s + v; }, 0);
    var grossLoss = losses.reduce(function (s, v) { return s + v; }, 0);
    var rs = closedPnls.filter(function (item) { return item.row.risk > 0; }).map(function (item) { return item.pnl / item.row.risk; });
    document.getElementById("jn-win").textContent = pnls.length ? ((wins.length / pnls.length) * 100).toFixed(1) + "%" : "—";
    document.getElementById("jn-pf").textContent = losses.length ? (grossWin / Math.abs(grossLoss)).toFixed(2) : (pnls.length ? "No losing trades" : "—");
    document.getElementById("jn-avgw").textContent = wins.length ? F.formatUsd(grossWin / wins.length) : "—";
    document.getElementById("jn-avgl").textContent = losses.length ? F.formatUsd(grossLoss / losses.length) : "—";
    document.getElementById("jn-avgr").textContent = rs.length ? (rs.reduce(function (s, v) { return s + v; }, 0) / rs.length).toFixed(2) + " R" : "—";
    document.getElementById("jn-expect").textContent = pnls.length ? F.formatUsd(net / pnls.length) : "—";
    var peak = 0;
    var equity = 0;
    var maxDd = 0;
    closedPnls.slice().sort(function (a, b) { return String(a.row.date).localeCompare(String(b.row.date)); }).forEach(function (item) {
      equity += item.pnl;
      if (equity > peak) peak = equity;
      var dd = peak - equity;
      if (dd > maxDd) maxDd = dd;
    });
    document.getElementById("jn-dd").textContent = pnls.length ? F.formatUsd(maxDd) : "—";
    drawCalendar(closedPnls);
    document.getElementById("jn-empty").hidden = rows.length > 0;
  }

  function drawCalendar(closedPnls) {
    var grid = document.getElementById("jn-cal");
    grid.replaceChildren();
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth();
    document.getElementById("jn-cal-label").textContent = now.toLocaleString("en-US", { month: "long", year: "numeric" });
    var totals = {};
    closedPnls.forEach(function (item) {
      if (!item.row.date || item.row.date.slice(0, 7) !== now.toISOString().slice(0, 7)) return;
      var day = Number(item.row.date.slice(8, 10));
      totals[day] = (totals[day] || 0) + item.pnl;
    });
    var first = new Date(year, month, 1).getDay();
    var days = new Date(year, month + 1, 0).getDate();
    for (var blank = 0; blank < first; blank++) {
      var pad = document.createElement("div");
      pad.className = "cal-day mute";
      grid.appendChild(pad);
    }
    for (var day = 1; day <= days; day++) {
      var cell = document.createElement("div");
      cell.className = "cal-day";
      var strong = document.createElement("strong");
      strong.textContent = String(day);
      cell.appendChild(strong);
      if (totals[day] != null) {
        var pnl = document.createElement("span");
        pnl.textContent = F.formatUsd(totals[day]);
        pnl.className = totals[day] >= 0 ? "up" : "down";
        cell.appendChild(pnl);
      }
      grid.appendChild(cell);
    }
  }

  function resetForm() {
    editing = null;
    document.getElementById("journal-form").reset();
    document.getElementById("jn-save").textContent = "Save trade";
  }

  function startEdit(row) {
    editing = row.id;
    document.getElementById("jn-date").value = row.date;
    document.getElementById("jn-symbol").value = row.symbol;
    document.getElementById("jn-side").value = row.side;
    document.getElementById("jn-entry").value = row.entry;
    document.getElementById("jn-exit").value = row.exit == null ? "" : row.exit;
    document.getElementById("jn-qty").value = row.qty;
    document.getElementById("jn-fees").value = row.fees;
    document.getElementById("jn-risk").value = row.risk || "";
    document.getElementById("jn-notes").value = row.notes || "";
    document.getElementById("jn-save").textContent = "Update trade";
    document.getElementById("jn-date").focus();
  }

  function onSubmit(event) {
    event.preventDefault();
    var date = document.getElementById("jn-date").value;
    var symbol = document.getElementById("jn-symbol").value.trim().slice(0, 32);
    var side = document.getElementById("jn-side").value;
    var entry = Number(document.getElementById("jn-entry").value);
    var exitRaw = document.getElementById("jn-exit").value.trim();
    var exit = exitRaw === "" ? "" : Number(exitRaw);
    var qty = Number(document.getElementById("jn-qty").value);
    var fees = document.getElementById("jn-fees").value.trim() === "" ? 0 : Number(document.getElementById("jn-fees").value);
    var riskRaw = document.getElementById("jn-risk").value.trim();
    var risk = riskRaw === "" ? 0 : Number(riskRaw);
    var notes = document.getElementById("jn-notes").value.slice(0, 500);
    if (!date) return showError("Enter the trade date.");
    if (!symbol) return showError("Enter a symbol.");
    if (side !== "long" && side !== "short") return showError("Pick long or short.");
    if (!(entry > 0) || !(qty > 0)) return showError("Entry and quantity have to be greater than zero.");
    if (exit !== "" && !(exit > 0)) return showError("Exit, if you enter one, has to be greater than zero. Leave it blank if the trade is still open.");
    if (!isFinite(fees) || fees < 0) return showError("Fees cannot be negative.");
    if (!isFinite(risk) || risk < 0) return showError("Planned risk, if you enter it, cannot be negative.");
    var rows = load();
    var row = { id: editing || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), date: date, symbol: symbol, side: side, entry: entry, exit: exit, qty: qty, fees: fees, risk: risk, notes: notes };
    if (editing) rows = rows.map(function (item) { return item.id === editing ? row : item; });
    else rows.push(row);
    save(rows);
    showError("");
    resetForm();
    render();
  }

  function csvCell(value) {
    var s = value == null ? "" : String(value);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsv() {
    var rows = load();
    var lines = ["date,symbol,side,entry,exit,quantity,fees,risk,pnl,notes"];
    rows.forEach(function (row) {
      var pnl = pnlOf(row);
      lines.push([row.date, row.symbol, row.side, row.entry, row.exit, row.qty, row.fees, row.risk || "", pnl == null ? "" : pnl, row.notes].map(csvCell).join(","));
    });
    download("traderflo-journal.csv", "\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8");
  }

  function backup() {
    var payload = {
      journal: load(),
      desk: JSON.parse(localStorage.getItem("traderflo_desk_v1") || "null"),
      alerts: JSON.parse(localStorage.getItem("traderflo_alerts_v1") || "[]"),
      watchlist: JSON.parse(localStorage.getItem("traderflo_watch_v1") || "[]")
    };
    download("traderflo-backup.json", JSON.stringify(payload, null, 2), "application/json");
  }

  function restore(file) {
    file.text().then(function (text) {
      var data = JSON.parse(text);
      if (!data || !Array.isArray(data.journal)) throw new Error("That file has no journal array.");
      localStorage.setItem(KEY, JSON.stringify(data.journal));
      if (data.desk) localStorage.setItem("traderflo_desk_v1", JSON.stringify(data.desk));
      if (Array.isArray(data.alerts)) localStorage.setItem("traderflo_alerts_v1", JSON.stringify(data.alerts));
      if (Array.isArray(data.watchlist)) localStorage.setItem("traderflo_watch_v1", JSON.stringify(data.watchlist));
      showError("");
      render();
      document.getElementById("jn-limit").textContent = "Backup restored in this browser. The plan unlock is not part of the file.";
    }).catch(function (err) {
      showError(err.message || "Could not read that backup.");
    });
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  document.getElementById("journal-form").addEventListener("submit", onSubmit);
  document.getElementById("jn-export").addEventListener("click", exportCsv);
  document.getElementById("jn-backup").addEventListener("click", backup);
  document.getElementById("jn-restore").addEventListener("change", function (event) {
    if (event.target.files[0]) restore(event.target.files[0]);
  });
  document.getElementById("jn-cancel").addEventListener("click", function () { showError(""); resetForm(); });
  render();
})();
