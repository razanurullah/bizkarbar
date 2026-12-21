/* BizKarbar — হিসাবের chain (browser + node tests).
 * সব টাকার হিসাব এখানে এক জায়গায়, যাতে UI আর টেস্ট একই ফল দেয়। */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.BkCalc = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  function n(v) { var x = parseFloat(v); return isFinite(x) ? x : 0; }
  function r2(v) { return Math.round(n(v) * 100) / 100; }

  /* Board: default sheet 8x4 ft = 32 sft (changeable per product). */
  function sheetSft(p) {
    var l = n(p && p.length_ft) || 8, w = n(p && p.width_ft) || 4;
    return r2(l * w);
  }
  /* Convert a quantity in `unit` to the product's stock unit quantity.
   * Stock for board is kept in sft internally when unit=sft/sheet,
   * shown as sheets + sft. For other units stock is in that unit. */
  function toStockQty(product, qty, unit) {
    qty = n(qty);
    if (!product) return qty;
    if (product.unit === "sheet" || product.unit === "sft") {
      if (unit === "sheet") return r2(qty * sheetSft(product));
      if (unit === "sft") return r2(qty);
      return r2(qty); // piece treated as sft-count fallback
    }
    return r2(qty);
  }
  function stockDisplay(product) {
    var s = n(product && product.stock);
    if (product && (product.unit === "sheet" || product.unit === "sft")) {
      var per = sheetSft(product);
      var sheets = Math.floor(s / per);
      var rem = r2(s - sheets * per);
      return { sft: r2(s), sheets: sheets, remSft: rem,
        text: sheets + " শিট" + (rem ? " " + rem + " sft" : "") +
              " (" + r2(s) + " sft)" };
    }
    return { sft: null, sheets: null, remSft: null,
      text: r2(s) + " " + ((product && product.unit) || "piece") };
  }
  function isLowStock(product) {
    return n(product && product.stock) <= n(product && product.low_stock);
  }

  /* Sale/purchase line + document totals.
   * total = sum(qty*rate) - discount + delivery; due = total - paid. */
  function docTotals(items, discount, delivery, paid) {
    var sub = 0;
    (items || []).forEach(function (it) { sub += n(it.qty) * n(it.rate); });
    sub = r2(sub);
    var total = r2(sub - n(discount) + n(delivery));
    if (total < 0) total = 0;
    var due = r2(total - n(paid));
    return { subtotal: sub, discount: r2(discount), delivery: r2(delivery),
      total: total, paid: r2(paid), due: due < 0 ? 0 : due };
  }

  /* Interior/work order: items sft-rate or lump-sum.
   * value = sum(qty*rate); due = value - advance - collections. */
  function orderTotals(order) {
    var value = 0;
    ((order && order.items) || []).forEach(function (it) {
      value += n(it.qty) * n(it.rate);
    });
    value = r2(value);
    var collected = r2(order && order.advance);
    ((order && order.payments) || []).forEach(function (p) {
      collected = r2(collected + n(p.amount));
    });
    var cost = 0;
    ((order && order.costs) || []).forEach(function (c) {
      cost += n(c.amount);
    });
    ((order && order.materials) || []).forEach(function (m) {
      cost += n(m.qty) * n(m.cost_rate);
    });
    cost = r2(cost);
    return { value: value, collected: collected,
      due: Math.max(0, r2(value - collected)),
      cost: cost, profit: r2(value - cost) };
  }

  /* Party ledger: opening + debits - credits = balance (due). */
  function partyBalance(party, entries) {
    var bal = n(party && party.opening_due);
    (entries || []).forEach(function (e) {
      bal += n(e.debit) - n(e.credit);
    });
    return r2(bal);
  }

  function isOverdue(dueDateISO, due, todayISO) {
    return !!(dueDateISO && n(due) > 0 && dueDateISO < todayISO);
  }

  /* Dhaka business date YYYY-MM-DD. */
  function todayISO(now) {
    var d = now ? new Date(now) : new Date();
    var parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit",
      day: "2-digit" }).format(d);
    return parts; // en-CA gives YYYY-MM-DD
  }
  /* Display day-month-year: 22-12-2026 */
  function fmtDate(iso) {
    if (!iso) return "";
    var p = String(iso).slice(0, 10).split("-");
    return p.length === 3 ? p[2] + "-" + p[1] + "-" + p[0] : iso;
  }
  function fmtTk(v) {
    return "৳" + r2(v).toLocaleString("en-IN", {
      minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  return { n: n, r2: r2, sheetSft: sheetSft, toStockQty: toStockQty,
    stockDisplay: stockDisplay, isLowStock: isLowStock,
    docTotals: docTotals, orderTotals: orderTotals,
    partyBalance: partyBalance, isOverdue: isOverdue,
    todayISO: todayISO, fmtDate: fmtDate, fmtTk: fmtTk };
});
