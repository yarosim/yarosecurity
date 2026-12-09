/* Node check: node tradebpt/indicators.test.js */
var fs = require("fs");
var vm = require("vm");
var ctx = {};
vm.runInNewContext(fs.readFileSync(__dirname + "/indicators.js", "utf8"), ctx);
var I = ctx.TraderFloIndicators;
var failed = 0;
function eq(name, actual, expected, tol) {
  var ok = tol == null ? actual === expected : Math.abs(actual - expected) <= tol;
  if (!ok) { failed++; console.error("FAIL", name, actual, "expected", expected); }
}
var s = I.sma([1, 2, 3, 4, 5], 3);
eq("sma2", s[2], 2);
eq("sma4", s[4], 4);
eq("sma0", s[0], null);
var e = I.ema([1, 2, 3, 4, 5], 3);
eq("ema seed", e[2], 2);
eq("ema3", e[3], 3);
eq("ema4", e[4], 4);
var r = I.rsi([10, 11, 12, 11, 10], 2);
eq("rsi first", r[2], 100);
eq("rsi next", r[3], 50, 1e-9);
eq("rsi last", r[4], 25, 1e-9);
var bars = [{ h: 10, l: 9, c: 9.5 }, { h: 11, l: 9, c: 10 }, { h: 12, l: 10, c: 11 }, { h: 11, l: 10, c: 10.5 }];
var a = I.atr(bars, 2);
eq("atr", a[2], 2, 1e-9);
var bb = I.bollinger([1, 3, 5], 2, 2);
eq("bb mid", bb.mid[1], 2);
eq("bb up", bb.upper[1], 4, 1e-9);
var don = I.donchian([{ h: 1, l: 0.5 }, { h: 3, l: 1 }, { h: 2, l: 1.5 }, { h: 5, l: 2 }], 2);
eq("don high", don.upper[2], 3);
eq("don excludes today", don.upper[3], 3);
var m = I.macd([1, 2, 3, 4, 5, 6, 7, 8], 3, 5, 2);
eq("macd lag", m.macd[3], null);
if (m.macd[7] == null || m.signal[7] == null) { failed++; console.error("FAIL macd ready"); }
if (failed) process.exit(1);
console.log("indicators ok");
