/* BizKarbar — দোকানের হিসাব, এক অ্যাপে।
 * Static app, no build step (POS pattern). Cloud: Supabase REST bk_*
 * tables + RLS (schema.sql). Demo mode (anon key placeholder): all
 * data in localStorage, same screens/rules, for checking only. */
(function () {
"use strict";
var C = window.BkCalc, A = window.BkAuth, CFG = window.APP_CONFIG || {};
var DEMO = !CFG.SUPABASE_ANON_KEY ||
  CFG.SUPABASE_ANON_KEY.indexOf("YOUR-") === 0;
var $ = function (s, r) { return (r || document).querySelector(s); };
function esc(s) { return String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;"); }
function uid() { return Date.now().toString(36) +
  Math.random().toString(36).slice(2, 9); }
function toast(msg) { var t = document.createElement("div");
  t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
  setTimeout(function () { t.remove(); }, 2600); }

/* ---------------- data layer ---------------- */
var TABLES = ["shops", "profiles", "products", "parties", "purchases",
  "sales", "orders", "expenses", "costs"];
var demoDB = null;
function loadDemo() {
  try { demoDB = JSON.parse(localStorage.getItem("bk_demo_v1")); }
  catch (e) { demoDB = null; }
  if (!demoDB) {
    demoDB = { users: [], rows: {} };
    TABLES.forEach(function (t) { demoDB.rows[t] = []; });
    seedDemo();
    saveDemo();
  }
  return demoDB;
}
function saveDemo() {
  localStorage.setItem("bk_demo_v1", JSON.stringify(demoDB));
}
function seedDemo() {
  var shop = { id: "shop-dream", name: "ড্রিম ইন্টেরিয়র",
    name_en: "Dream Interior", type: "board_interior", phone: "",
    address: "", active: true,
    modules: { stock: true, purchase: true, sales: true, orders: true,
      dues: true, expenses: true, reports: true, board: true } };
  demoDB.rows.shops.push(shop);
  var samples = [
    ["স্যাম্পল: পার্টিকেল বোর্ড 16mm", "বোর্ড", "Sample", "16mm", 2400, 3200],
    ["স্যাম্পল: MDF বোর্ড 18mm", "বোর্ড", "Sample", "18mm", 3100, 4100],
    ["স্যাম্পল: প্লাইউড 12mm", "বোর্ড", "Sample", "12mm", 2800, 3600],
    ["স্যাম্পল: PVC বোর্ড 8mm", "বোর্ড", "Sample", "8mm", 1500, 2100]];
  samples.forEach(function (s, i) {
    var pid = "prod-sample-" + (i + 1);
    demoDB.rows.products.push({ id: pid, shop_id: shop.id, name: s[0],
      category: s[1], brand: s[2], thickness: s[3], length_ft: 8,
      width_ft: 4, unit: "sheet", sale_price: s[5], opening_stock: 320,
      low_stock: 160, sample: true });
    demoDB.rows.costs.push({ id: "cost-" + pid, shop_id: shop.id,
      product_id: pid, purchase_price: s[4] });
  });
}
var DB = {
  list: function (table, shopId) {
    if (DEMO) {
      loadDemo();
      var rows = demoDB.rows[table] || [];
      if (shopId) rows = rows.filter(function (r) {
        return r.shop_id === shopId; });
      return Promise.resolve(JSON.parse(JSON.stringify(rows)));
    }
    var q = CFG.SUPABASE_URL + "/rest/v1/bk_" + table + "?select=*";
    if (shopId) q += "&shop_id=eq." + encodeURIComponent(shopId);
    return fetch(q, { headers: authHeaders() }).then(checkRes)
      .then(function (rows) {
        return (rows || []).map(function (r) {
          return r.data ? Object.assign({}, r.data,
            { id: r.id, shop_id: r.shop_id }) : r; }); });
  },
  upsert: function (table, row) {
    if (DEMO) {
      loadDemo();
      var rows = demoDB.rows[table];
      var i = rows.findIndex(function (r) { return r.id === row.id; });
      if (i >= 0) rows[i] = row; else rows.push(row);
      saveDemo(); return Promise.resolve(row);
    }
    return fetch(CFG.SUPABASE_URL + "/rest/v1/bk_" + table, {
      method: "POST",
      headers: Object.assign(authHeaders(),
        { "Prefer": "resolution=merge-duplicates,return=representation" }),
      body: JSON.stringify(
        (table === "shops" || table === "profiles") ? row :
        { id: row.id, shop_id: row.shop_id, data: row }) })
      .then(checkRes);
  },
  update: function (table, id, row) {
    if (DEMO) {
      loadDemo();
      var rows = demoDB.rows[table];
      var i = rows.findIndex(function (r) { return r.id === id; });
      if (i >= 0) rows[i] = Object.assign({}, rows[i], row);
      saveDemo(); return Promise.resolve(row);
    }
    return fetch(CFG.SUPABASE_URL + "/rest/v1/bk_" + table +
      "?id=eq." + encodeURIComponent(id), {
      method: "PATCH",
      headers: Object.assign(authHeaders(),
        { "Prefer": "return=representation" }),
      body: JSON.stringify(row) }).then(checkRes);
  },
  remove: function (table, id) {
    if (DEMO) {
      loadDemo();
      demoDB.rows[table] = demoDB.rows[table].filter(function (r) {
        return r.id !== id; });
      saveDemo(); return Promise.resolve();
    }
    return fetch(CFG.SUPABASE_URL + "/rest/v1/bk_" + table +
      "?id=eq." + encodeURIComponent(id),
      { method: "DELETE", headers: authHeaders() }).then(checkRes);
  }
};
function authHeaders() {
  return { "apikey": CFG.SUPABASE_ANON_KEY,
    "Authorization": "Bearer " + (S.session && S.session.access_token ||
      CFG.SUPABASE_ANON_KEY),
    "Content-Type": "application/json" };
}
function checkRes(r) {
  if (r.ok) return r.status === 204 ? null : r.json().catch(function () {
    return null; });
  return r.text().then(function (t) {
    throw new Error("সার্ভার এরর (" + r.status + ") " + t.slice(0, 160)); });
}

/* ---------------- state ---------------- */
var S = { session: null, profile: null, shops: [], shop: null,
  data: {}, costs: {}, view: "dashboard", partyTab: "customer",
  reportRange: "month" };
try { S.session = JSON.parse(localStorage.getItem("bk_session")); }
catch (e) { S.session = null; }

function saveSession() {
  if (S.session) localStorage.setItem("bk_session",
    JSON.stringify(S.session));
  else localStorage.removeItem("bk_session");
}
function role() { return A.access(S.profile); }
function shopId() { return S.shop && S.shop.id; }

/* ---------------- auth ---------------- */
function authCall(path, body) {
  return fetch(CFG.SUPABASE_URL + "/auth/v1/" + path, {
    method: "POST",
    headers: { "apikey": CFG.SUPABASE_ANON_KEY,
      "Content-Type": "application/json" },
    body: JSON.stringify(body) }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.msg || j.message ||
          j.error_description || "লগইন হয়নি");
        return j; });
    });
}
function signup(name, identRaw, password) {
  var ident = A.normalizeIdentifier(identRaw);
  if (!ident) return Promise.reject(new Error(
    "সঠিক মোবাইল নম্বর / ইউজারনেম / ইমেইল দিন"));
  if (DEMO) {
    loadDemo();
    if (demoDB.users.some(function (u) { return u.ident === ident.display; }))
      return Promise.reject(new Error("এই আইডি দিয়ে আগেই অ্যাকাউন্ট আছে"));
    var user = { id: uid(), name: name, ident: ident.display,
      password: password };
    demoDB.users.push(user);
    var prof = { id: user.id, name: name, ident: ident.display,
      role: ident.display === A.SUPER_MOBILE ? "super_admin" : "pending",
      shop_id: ident.display === A.SUPER_MOBILE ? null : "shop-dream",
      active: true };
    demoDB.rows.profiles.push(prof); saveDemo();
    S.session = { user: { id: user.id, email: ident.email } };
    saveSession(); return Promise.resolve();
  }
  return authCall("signup", { email: ident.email, password: password,
    data: { name: name, ident: ident.display } }).then(function (j) {
      S.session = j; saveSession();
      var uidv = j.user && j.user.id;
      return DB.upsert("profiles", { id: uidv, name: name,
        ident: ident.display, role: "pending", shop_id: null,
        active: true }).catch(function () { /* trigger may create it */ });
    });
}
function login(identRaw, password) {
  var ident = A.normalizeIdentifier(identRaw);
  if (!ident) return Promise.reject(new Error(
    "সঠিক মোবাইল নম্বর / ইউজারনেম / ইমেইল দিন"));
  if (DEMO) {
    loadDemo();
    var user = demoDB.users.find(function (u) {
      return u.ident === ident.display && u.password === password; });
    if (!user) return Promise.reject(new Error(
      "আইডি বা পাসওয়ার্ড ভুল"));
    S.session = { user: { id: user.id, email: ident.email } };
    saveSession(); return Promise.resolve();
  }
  return authCall("token?grant_type=password",
    { email: ident.email, password: password }).then(function (j) {
      S.session = j; saveSession(); });
}
function logout() { S.session = null; S.profile = null; S.shop = null;
  saveSession(); render(); }

/* ---------------- load ---------------- */
function loadAll() {
  return DB.list("profiles").then(function (profiles) {
    var myId = S.session && S.session.user && S.session.user.id;
    S.profile = (profiles || []).find(function (p) {
      return p.id === myId; }) || null;
    S.allProfiles = profiles || [];
    if (!S.profile && myId && !DEMO) {
      /* Account created before profile existed: create it now.
         Trigger promotes Super Admin mobile automatically. */
      var em = S.session.user.email || "";
      var ident = A.identifierFromAuthEmail(em) || em;
      var meta = S.session.user.user_metadata || {};
      return DB.upsert("profiles", { id: myId,
        name: meta.name || ident, ident: meta.ident || ident,
        role: "pending", shop_id: null, active: true })
        .then(function () { return DB.list("profiles"); })
        .then(function (ps) {
          S.allProfiles = ps || [];
          S.profile = S.allProfiles.find(function (p) {
            return p.id === myId; }) || null;
          return DB.list("shops");
        });
    }
    return DB.list("shops");
  }).then(function (shops) {
    S.shops = shops || [];
    if (role() === "super_admin") {
      var saved = localStorage.getItem("bk_shop");
      S.shop = S.shops.find(function (s) { return s.id === saved; }) ||
        S.shops[0] || null;
    } else if (S.profile && S.profile.shop_id) {
      S.shop = S.shops.find(function (s) {
        return s.id === S.profile.shop_id; }) || null;
    }
    if (!S.shop) { S.data = {}; return null; }
    var tables = ["products", "parties", "purchases", "sales",
      "orders", "expenses"];
    return Promise.all(tables.map(function (t) {
      return DB.list(t, shopId()); })).then(function (res) {
        tables.forEach(function (t, i) { S.data[t] = res[i] || []; });
        if (A.canSeeProfit(S.profile)) {
          return DB.list("costs", shopId()).then(function (costs) {
            S.costs = {};
            (costs || []).forEach(function (c) {
              S.costs[c.product_id] = c; });
          }).catch(function () { S.costs = {}; });
        }
        S.costs = {};
      });
  });
}
function refresh(view) {
  return loadAll().then(function () {
    if (view) S.view = view;
    render();
  }).catch(function (e) { toast(e.message); render(); });
}

/* derived stock: opening + purchase - sale - order materials */
function productStock(p) {
  var s = C.n(p.opening_stock);
  (S.data.purchases || []).forEach(function (d) {
    (d.items || []).forEach(function (it) {
      if (it.product_id === p.id) s += C.toStockQty(p, it.qty, it.unit); });
  });
  (S.data.sales || []).forEach(function (d) {
    (d.items || []).forEach(function (it) {
      if (it.product_id === p.id) s -= C.toStockQty(p, it.qty, it.unit); });
  });
  (S.data.orders || []).forEach(function (o) {
    (o.materials || []).forEach(function (m) {
      if (m.product_id === p.id) s -= C.toStockQty(p, m.qty, m.unit); });
  });
  return C.r2(s);
}
function withStock(p) {
  return Object.assign({}, p, { stock: productStock(p) });
}
function partyDocs(party) {
  var entries = [];
  var isCust = party.kind === "customer";
  (isCust ? S.data.sales : S.data.purchases || []).forEach(function (d) {
    if (d.party_id !== party.id) return;
    var t = C.docTotals(d.items, d.discount, d.delivery, 0);
    entries.push({ date: d.date, label: (isCust ? "বিক্রি " : "কেনা ") +
      (d.no || ""), debit: t.total, credit: 0, doc: d });
    (d.payments || []).forEach(function (p) {
      entries.push({ date: p.date, label: "জমা (" +
        (p.method || "নগদ") + ")", debit: 0, credit: p.amount, doc: d });
    });
  });
  if (isCust) (S.data.orders || []).forEach(function (o) {
    if (o.party_id !== party.id) return;
    var t = C.orderTotals(o);
    entries.push({ date: o.date, label: "ইন্টেরিয়র অর্ডার " +
      (o.no || ""), debit: t.value, credit: 0, doc: o });
    if (C.n(o.advance)) entries.push({ date: o.date,
      label: "অগ্রিম জমা", debit: 0, credit: o.advance, doc: o });
    (o.payments || []).forEach(function (p) {
      entries.push({ date: p.date, label: "অর্ডার জমা (" +
        (p.method || "নগদ") + ")", debit: 0, credit: p.amount, doc: o });
    });
  });
  entries.sort(function (a, b) {
    return String(a.date).localeCompare(String(b.date)); });
  return entries;
}
function partyDue(party) {
  return C.partyBalance(party, partyDocs(party));
}

/* ---------------- render ---------------- */
var NAV = [
  ["dashboard", "ড্যাশবোর্ড"], ["products", "পণ্য ও স্টক", "stock"],
  ["purchases", "কেনা", "purchase"], ["sales", "বিক্রি", "sales"],
  ["orders", "ইন্টেরিয়র অর্ডার", "orders"],
  ["parties", "বাকি খাতা", "dues"], ["expenses", "খরচ", "expenses"],
  ["reports", "রিপোর্ট", "reports"], ["settings", "সেটিংস"]];
function render() {
  var app = $("#app");
  if (!S.session) { app.innerHTML = authView("login"); bindAuth(); return; }
  if (!S.profile) {
    app.innerHTML = authView("loading"); return;
  }
  if (role() === "pending" || role() === "inactive") {
    app.innerHTML = '<div class="auth"><div class="box">' +
      '<img src="logo.webp" alt="BizKarbar"><h1>Biz<span>Karbar</span></h1>' +
      '<p class="tag">' + (role() === "inactive" ?
        "আপনার অ্যাকাউন্ট বন্ধ করা হয়েছে। মালিকের সাথে যোগাযোগ করুন।" :
        "আপনার অ্যাকাউন্ট অনুমোদনের অপেক্ষায় আছে। মালিক অনুমোদন দিলে ঢুকতে পারবেন।") +
      '</p><button class="btn" onclick="Bk.logout()">লগ আউট</button>' +
      '</div></div>';
    return;
  }
  var nav = NAV.filter(function (n) {
    return !n[2] || A.moduleOn(S.shop, n[2]); }).map(function (n) {
      return '<button class="' + (S.view === n[0] ? "on" : "") +
        '" onclick="Bk.go(\'' + n[0] + '\')">' + n[1] + "</button>";
    }).join("");
  if (role() === "super_admin") nav +=
    '<button class="' + (S.view === "super" ? "on" : "") +
    '" onclick="Bk.go(\'super\')">সব দোকান (Super Admin)</button>';
  var views = { dashboard: dashboardView, products: productsView,
    purchases: function () { return docsView("purchases"); },
    sales: function () { return docsView("sales"); },
    orders: ordersView, parties: partiesView, expenses: expensesView,
    reports: reportsView, settings: settingsView, super: superView };
  app.innerHTML = '<div class="shell"><aside class="side">' +
    '<div class="brand"><img src="logo.webp" alt="">' +
    '<div><b>Biz<span>Karbar</span></b><small>' +
    esc(S.shop ? S.shop.name : "দোকান নেই") + "</small></div></div>" +
    '<nav class="nav">' + nav + "</nav>" +
    '<div class="who">' + esc(S.profile.name) + " (" +
    ({ super_admin: "Super Admin", owner: "মালিক",
       operator: "হিসাবরক্ষক" }[role()] || role()) + ")" +
    (DEMO ? "<br>ডেমো মোড (এই ব্রাউজারেই ডেটা)" : "") +
    '<br><button class="btn ghost sm" style="margin-top:8px" ' +
    'onclick="Bk.logout()">লগ আউট</button></div></aside>' +
    '<main class="main">' + (views[S.view] || dashboardView)() +
    "</main></div>";
}
function topbar(title, sub, actionHtml) {
  return '<div class="topbar"><div><h1>' + title + '</h1>' +
    (sub ? '<div class="sub">' + sub + "</div>" : "") + "</div>" +
    '<div class="row">' + (actionHtml || "") + "</div></div>";
}
function authView(mode) {
  if (mode === "loading") return '<div class="auth"><div class="box">' +
    '<img src="logo.webp"><h1>Biz<span>Karbar</span></h1>' +
    '<p class="tag">লোড হচ্ছে…</p></div></div>';
  var isLogin = mode === "login";
  return '<div class="auth"><div class="box">' +
    '<img src="logo.webp" alt="BizKarbar">' +
    "<h1>Biz<span>Karbar</span></h1>" +
    '<div class="tag">দোকানের হিসাব, এক অ্যাপে</div>' +
    '<form id="auth-form">' +
    (isLogin ? "" : '<div><label>আপনার নাম</label>' +
      '<input name="name" required></div>') +
    '<div><label>মোবাইল নম্বর / ইউজারনেম / ইমেইল</label>' +
    '<input name="ident" required autocomplete="username"></div>' +
    '<div><label>পাসওয়ার্ড</label><input name="password" type="password" ' +
    'required minlength="6" autocomplete="' +
    (isLogin ? "current-password" : "new-password") + '"></div>' +
    '<button class="btn gold">' + (isLogin ? "ঢুকুন" :
      "অ্যাকাউন্ট খুলুন") + "</button></form>" +
    '<p class="mut">' + (isLogin ?
      'অ্যাকাউন্ট নেই? <a href="#" id="auth-toggle">অ্যাকাউন্ট খুলুন</a>' :
      'অ্যাকাউন্ট আছে? <a href="#" id="auth-toggle">ঢুকুন</a>') +
    "</p>" + (DEMO ? '<p class="mut">ডেমো মোড: প্রথমে অ্যাকাউন্ট ' +
      "খুলুন। Super Admin মোবাইল " + A.SUPER_MOBILE + " দিয়ে খুললে " +
      "সরাসরি Super Admin হবেন।</p>" : "") + "</div></div>";
}
function bindAuth() {
  var mode = "login";
  function draw() {
    $("#app").innerHTML = authView(mode);
    $("#auth-toggle").onclick = function (e) {
      e.preventDefault();
      mode = mode === "login" ? "signup" : "login"; draw(); };
    $("#auth-form").onsubmit = function (e) {
      e.preventDefault();
      var f = new FormData(e.target);
      var p = mode === "login" ?
        login(f.get("ident"), f.get("password")) :
        signup(f.get("name"), f.get("ident"), f.get("password"));
      p.then(function () { return refresh("dashboard"); })
        .catch(function (err) { toast(err.message); });
    };
  }
  draw();
}

/* ---------------- dashboard ---------------- */
function dashboardView() {
  var today = C.todayISO();
  var sales = S.data.sales || [], orders = S.data.orders || [];
  var todaySales = sales.filter(function (d) { return d.date === today; });
  var todayTotal = todaySales.reduce(function (a, d) {
    return a + C.docTotals(d.items, d.discount, d.delivery, 0).total; }, 0);
  var todayPaid = 0;
  sales.concat(orders).forEach(function (d) {
    (d.payments || []).forEach(function (p) {
      if (p.date === today) todayPaid += C.n(p.amount); });
    if (d.date === today && C.n(d.advance)) todayPaid += C.n(d.advance);
  });
  var custDue = 0, suppDue = 0, overdue = [];
  (S.data.parties || []).forEach(function (p) {
    var due = partyDue(p);
    if (p.kind === "customer") custDue += due; else suppDue += due;
  });
  sales.forEach(function (d) {
    var paid = (d.payments || []).reduce(function (a, p) {
      return a + C.n(p.amount); }, 0);
    var due = C.docTotals(d.items, d.discount, d.delivery, paid).due;
    if (C.isOverdue(d.due_date, due, today))
      overdue.push({ label: "বিক্রি " + (d.no || "") + " — " +
        esc(d.party_name || ""), due: due, date: d.due_date });
  });
  orders.forEach(function (o) {
    var t = C.orderTotals(o);
    if (C.isOverdue(o.due_date, t.due, today))
      overdue.push({ label: "অর্ডার " + (o.no || "") + " — " +
        esc(o.party_name || ""), due: t.due, date: o.due_date });
  });
  var low = (S.data.products || []).map(withStock)
    .filter(C.isLowStock);
  var running = orders.filter(function (o) {
    return o.status !== "handover" && o.status !== "cancelled"; });
  var tiles = [
    ["আজকের বিক্রি", C.fmtTk(todayTotal), ""],
    ["আজকের জমা", C.fmtTk(todayPaid), "ok"],
    ["কাস্টমার বাকি", C.fmtTk(custDue), custDue > 0 ? "warn" : ""],
    ["সাপ্লায়ার বাকি", C.fmtTk(suppDue), suppDue > 0 ? "warn" : ""],
    ["চলমান অর্ডার", running.length + "টি", ""],
    ["কম স্টক", low.length + "টি পণ্য", low.length ? "bad" : "ok"]
  ].map(function (t) {
    return '<div class="tile ' + t[2] + '"><div class="t">' + t[0] +
      '</div><div class="v">' + t[1] + "</div></div>"; }).join("");
  var html = topbar("ড্যাশবোর্ড", esc(S.shop ? S.shop.name : "") +
    " • " + C.fmtDate(today),
    '<button class="btn gold" onclick="Bk.docForm(\'sales\')">' +
    "+ নতুন বিক্রি</button>");
  html += '<div class="tiles">' + tiles + "</div>";
  if (overdue.length) html += '<div class="card"><h2>মেয়াদ পেরোনো বাকি</h2>' +
    "<table><tr><th>বিবরণ</th><th>শেষ তারিখ</th>" +
    '<th class="num">বাকি</th></tr>' + overdue.map(function (o) {
      return "<tr><td>" + o.label + "</td><td>" + C.fmtDate(o.date) +
        '</td><td class="num bad">' + C.fmtTk(o.due) + "</td></tr>";
    }).join("") + "</table></div>";
  if (low.length) html += '<div class="card"><h2>কম স্টক সতর্কতা</h2>' +
    "<table><tr><th>পণ্য</th><th>স্টক</th></tr>" + low.map(function (p) {
      return "<tr><td>" + esc(p.name) + "</td><td>" +
        C.stockDisplay(p).text + "</td></tr>"; }).join("") +
    "</table></div>";
  html += '<div class="card"><h2>আজকের বিক্রি</h2>' +
    (todaySales.length ? docTable(todaySales, "sales") :
      '<p class="mut">আজ এখনো বিক্রি নেই।</p>') + "</div>";
  return html;
}

/* ---------------- products ---------------- */
var UNITS = [["sheet", "শিট (sheet)"], ["sft", "sft"], ["piece", "পিস"],
  ["kg", "কেজি"], ["litre", "লিটার"], ["bag", "বস্তা"],
  ["carton", "কার্টন"]];
function unitLabel(u) {
  var f = UNITS.find(function (x) { return x[0] === u; });
  return f ? f[1] : u;
}
function productsView() {
  var rows = (S.data.products || []).map(withStock);
  var html = topbar("পণ্য ও স্টক", rows.length + "টি পণ্য",
    '<button class="btn gold" onclick="Bk.productForm()">+ পণ্য যোগ</button>');
  html += '<div class="card"><input id="prod-search" ' +
    'placeholder="পণ্য খুঁজুন…" oninput="Bk.filterTable(this,\'prod-table\')">' +
    '<div style="overflow:auto"><table id="prod-table"><tr><th>পণ্য</th>' +
    "<th>ক্যাটাগরি / ব্র্যান্ড</th><th>সাইজ</th><th>স্টক</th>" +
    '<th class="num">বিক্রির দাম</th>' +
    (A.canSeeProfit(S.profile) ? '<th class="num">কেনার দাম</th>' : "") +
    "<th></th></tr>" + rows.map(function (p) {
      var cost = S.costs[p.id];
      return "<tr><td><b>" + esc(p.name) + "</b>" +
        (p.sample ? ' <span class="pill warn">স্যাম্পল</span>' : "") +
        "</td><td>" + esc(p.category || "") +
        (p.brand ? " / " + esc(p.brand) : "") +
        (p.thickness ? "<br><span class='mut'>" + esc(p.thickness) +
          "</span>" : "") + "</td><td>" +
        ((p.unit === "sheet" || p.unit === "sft") ?
          (p.length_ft || 8) + "×" + (p.width_ft || 4) + " ft (" +
          C.sheetSft(p) + " sft)" : unitLabel(p.unit)) + "</td><td>" +
        (C.isLowStock(p) ? '<span class="bad">' : "") +
        C.stockDisplay(p).text + (C.isLowStock(p) ? "</span>" : "") +
        '</td><td class="num">' + C.fmtTk(p.sale_price) + "</td>" +
        (A.canSeeProfit(S.profile) ? '<td class="num">' +
          (cost ? C.fmtTk(cost.purchase_price) : "—") + "</td>" : "") +
        '<td class="row"><button class="btn ghost sm" ' +
        'onclick="Bk.productForm(\'' + p.id + '\')">এডিট</button>' +
        (A.canDelete(S.profile) ? '<button class="btn danger sm" ' +
          'onclick="Bk.del(\'products\',\'' + p.id + '\')">মুছুন</button>' :
          "") + "</td></tr>";
    }).join("") + "</table></div></div>";
  return html;
}
function productForm(id) {
  var p = (S.data.products || []).find(function (x) {
    return x.id === id; }) || {};
  var cost = S.costs[p.id] || {};
  modal((id ? "পণ্য এডিট" : "নতুন পণ্য"),
    '<form id="m-form"><div class="grid">' +
    fld("পণ্যের নাম *", "name", p.name, "text", true) +
    fld("ক্যাটাগরি", "category", p.category) +
    fld("ব্র্যান্ড", "brand", p.brand) +
    fld("পুরুত্ব (thickness)", "thickness", p.thickness) +
    '<div><label>একক (unit)</label><select name="unit">' +
    UNITS.map(function (u) {
      return '<option value="' + u[0] + '"' +
        (p.unit === u[0] ? " selected" : "") + ">" + u[1] + "</option>";
    }).join("") + "</select></div>" +
    fld("লম্বা (ft)", "length_ft", p.length_ft || 8, "number") +
    fld("চওড়া (ft)", "width_ft", p.width_ft || 4, "number") +
    fld("বিক্রির দাম (প্রতি একক)", "sale_price", p.sale_price, "number") +
    (A.canSeeProfit(S.profile) ?
      fld("কেনার দাম (শুধু মালিক দেখবেন)", "purchase_price",
        cost.purchase_price, "number") : "") +
    fld("শুরুর স্টক (sft/একক)", "opening_stock", p.opening_stock,
      "number") +
    fld("কম স্টক সতর্কতা (এর নিচে)", "low_stock", p.low_stock, "number") +
    '</div><p class="mut">বোর্ডের স্টক sft-এ হিসাব হয়; ' +
    "8×4 ft = 32 sft। শিটে বিক্রি করলে sft কেটে যাবে।</p>" +
    saveBtns() + "</form>",
    function (f) {
      var row = { id: p.id || uid(), shop_id: shopId(),
        name: f.get("name"), category: f.get("category"),
        brand: f.get("brand"), thickness: f.get("thickness"),
        unit: f.get("unit"), length_ft: C.n(f.get("length_ft")) || 8,
        width_ft: C.n(f.get("width_ft")) || 4,
        sale_price: C.n(f.get("sale_price")),
        opening_stock: C.n(f.get("opening_stock")),
        low_stock: C.n(f.get("low_stock")), sample: !!p.sample };
      return DB.upsert("products", row).then(function () {
        if (A.canSeeProfit(S.profile) && f.get("purchase_price") !== null)
          return DB.upsert("costs", { id: "cost-" + row.id,
            shop_id: shopId(), product_id: row.id,
            purchase_price: C.n(f.get("purchase_price")) });
      });
    });
}

/* ---------------- modal helpers ---------------- */
function fld(label, name, val, type, req) {
  return "<div><label>" + label + '</label><input name="' + name +
    '" type="' + (type || "text") + '" value="' + esc(val == null ? "" : val) +
    '"' + (type === "number" ? ' step="any" min="0"' : "") +
    (req ? " required" : "") + "></div>";
}
function saveBtns() {
  return '<div class="row" style="margin-top:14px">' +
    '<button class="btn gold">সেভ করুন</button>' +
    '<button type="button" class="btn ghost" ' +
    'onclick="Bk.closeModal()">বাতিল</button></div>';
}
function modal(title, bodyHtml, onSubmit) {
  closeModal();
  var bg = document.createElement("div");
  bg.className = "modal-bg"; bg.id = "modal-bg";
  bg.innerHTML = '<div class="modal"><h2>' + title + "</h2>" +
    bodyHtml + "</div>";
  document.body.appendChild(bg);
  bg.onclick = function (e) { if (e.target === bg) closeModal(); };
  var form = $("#m-form", bg);
  if (form && onSubmit) form.onsubmit = function (e) {
    e.preventDefault();
    var btn = form.querySelector("button.btn");
    if (btn) btn.disabled = true;
    Promise.resolve(onSubmit(new FormData(form))).then(function () {
      closeModal(); toast("সেভ হয়েছে"); return refresh();
    }).catch(function (err) {
      toast(err.message); if (btn) btn.disabled = false; });
  };
}
function closeModal() {
  var m = $("#modal-bg"); if (m) m.remove();
}
function delRow(table, id) {
  if (!A.canDelete(S.profile)) { toast("মোছার অনুমতি নেই"); return; }
  if (!confirm("সত্যিই মুছে ফেলবেন?")) return;
  DB.remove(table, id).then(function () {
    toast("মোছা হয়েছে"); return refresh();
  }).catch(function (e) { toast(e.message); });
}

/* ---------------- sales / purchase docs ---------------- */
function docPaid(d) {
  return (d.payments || []).reduce(function (a, p) {
    return a + C.n(p.amount); }, 0);
}
function docTable(docs, kind) {
  if (!docs.length) return '<p class="mut">কোনো এন্ট্রি নেই।</p>';
  return '<div style="overflow:auto"><table><tr><th>তারিখ</th><th>নম্বর</th>' +
    "<th>" + (kind === "sales" ? "কাস্টমার" : "সাপ্লায়ার") + "</th>" +
    '<th class="num">মোট</th><th class="num">জমা</th>' +
    '<th class="num">বাকি</th><th></th></tr>' +
    docs.slice().sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date)); })
    .map(function (d) {
      var t = C.docTotals(d.items, d.discount, d.delivery, docPaid(d));
      var overdue = C.isOverdue(d.due_date, t.due, C.todayISO());
      return "<tr><td>" + C.fmtDate(d.date) + "</td><td>" +
        esc(d.no || "") + "</td><td>" + esc(d.party_name || "নগদ") +
        '</td><td class="num">' + C.fmtTk(t.total) +
        '</td><td class="num">' + C.fmtTk(t.paid) +
        '</td><td class="num' + (overdue ? " bad" : "") + '">' +
        C.fmtTk(t.due) + (overdue ? " (মেয়াদ শেষ)" : "") +
        '</td><td class="row">' +
        '<button class="btn ghost sm" onclick="Bk.docForm(\'' + kind +
        "','" + d.id + '\')">দেখুন/এডিট</button>' +
        (kind === "sales" ? '<button class="btn ghost sm" ' +
          'onclick="Bk.printInvoice(\'' + d.id + '\')">ইনভয়েস</button>' :
          "") +
        (t.due > 0 ? '<button class="btn gold sm" ' +
          'onclick="Bk.payForm(\'' + kind + "','" + d.id +
          '\')">জমা নিন</button>' : "") +
        (A.canDelete(S.profile) ? '<button class="btn danger sm" ' +
          'onclick="Bk.del(\'' + kind + "','" + d.id +
          '\')">মুছুন</button>' : "") + "</td></tr>";
    }).join("") + "</table></div>";
}
function docsView(kind) {
  var isSales = kind === "sales";
  var docs = S.data[kind] || [];
  var total = docs.reduce(function (a, d) {
    return a + C.docTotals(d.items, d.discount, d.delivery, 0).total; }, 0);
  return topbar(isSales ? "বিক্রি" : "কেনা",
    docs.length + "টি এন্ট্রি • মোট " + C.fmtTk(total),
    '<button class="btn gold" onclick="Bk.docForm(\'' + kind + '\')">+ ' +
    (isSales ? "নতুন বিক্রি" : "নতুন কেনা") + "</button>") +
    '<div class="card">' + docTable(docs, kind) + "</div>";
}
function itemRowsHtml(items, kind) {
  var prods = S.data.products || [];
  function row(it) {
    it = it || {};
    return '<tr class="item-row"><td><select name="i_product">' +
      '<option value="">— পণ্য বাছুন —</option>' + prods.map(function (p) {
        return '<option value="' + p.id + '"' +
          (it.product_id === p.id ? " selected" : "") + ">" +
          esc(p.name) + "</option>"; }).join("") +
      '</select><input name="i_name" placeholder="বা নাম লিখুন" value="' +
      esc(it.name || "") + '" style="margin-top:4px"></td>' +
      '<td><input name="i_qty" type="number" step="any" min="0" value="' +
      esc(it.qty == null ? 1 : it.qty) + '"></td>' +
      '<td><select name="i_unit">' + UNITS.map(function (u) {
        return '<option value="' + u[0] + '"' +
          (it.unit === u[0] ? " selected" : "") + ">" + u[1] +
          "</option>"; }).join("") + "</select></td>" +
      '<td><input name="i_rate" type="number" step="any" min="0" value="' +
      esc(it.rate == null ? "" : it.rate) + '"></td>' +
      '<td><button type="button" class="btn danger sm" ' +
      'onclick="this.closest(\'tr\').remove()">×</button></td></tr>';
  }
  return '<div style="overflow:auto"><table><tr><th>পণ্য</th><th>পরিমাণ</th>' +
    "<th>একক</th><th>দর (৳)</th><th></th></tr>" +
    '<tbody id="items-body">' +
    (items && items.length ? items.map(row).join("") : row()) +
    '</tbody></table></div><button type="button" class="btn ghost sm" ' +
    'id="add-item">+ আরেকটি পণ্য</button>';
}
function readItems(form) {
  var items = [];
  form.querySelectorAll(".item-row").forEach(function (tr) {
    var pid = tr.querySelector("[name=i_product]").value;
    var prod = (S.data.products || []).find(function (p) {
      return p.id === pid; });
    var name = tr.querySelector("[name=i_name]").value ||
      (prod ? prod.name : "");
    var qty = C.n(tr.querySelector("[name=i_qty]").value);
    var rate = C.n(tr.querySelector("[name=i_rate]").value);
    if (!name && !pid) return;
    items.push({ product_id: pid || null, name: name, qty: qty,
      unit: tr.querySelector("[name=i_unit]").value, rate: rate });
  });
  return items;
}
function docForm(kind, id) {
  var isSales = kind === "sales";
  var d = (S.data[kind] || []).find(function (x) {
    return x.id === id; }) || {};
  var parties = (S.data.parties || []).filter(function (p) {
    return p.kind === (isSales ? "customer" : "supplier"); });
  var no = d.no || ((isSales ? "INV-" : "PUR-") +
    C.todayISO().replace(/-/g, "") + "-" +
    String((S.data[kind] || []).length + 1).padStart(3, "0"));
  modal((id ? "এডিট: " : "নতুন ") + (isSales ? "বিক্রি" : "কেনা"),
    '<form id="m-form"><div class="grid">' +
    fld("তারিখ", "date", d.date || C.todayISO(), "date", true) +
    fld("নম্বর", "no", no) +
    '<div><label>' + (isSales ? "কাস্টমার" : "সাপ্লায়ার") +
    '</label><select name="party_id"><option value="">নগদ / নাম ছাড়া</option>' +
    parties.map(function (p) {
      return '<option value="' + p.id + '"' +
        (d.party_id === p.id ? " selected" : "") + ">" + esc(p.name) +
        "</option>"; }).join("") + "</select></div>" +
    fld("নাম (তালিকায় না থাকলে)", "party_name", d.party_name) +
    "</div>" + itemRowsHtml(d.items, kind) +
    '<div class="grid" style="margin-top:10px">' +
    fld("ছাড় (discount) ৳", "discount", d.discount, "number") +
    fld("ডেলিভারি চার্জ ৳", "delivery", d.delivery, "number") +
    (id ? "" : fld("এখন জমা ৳", "paid_now", "", "number")) +
    fld("বাকি শোধের শেষ তারিখ", "due_date", d.due_date, "date") +
    fld("নোট", "note", d.note) + "</div>" +
    '<p class="mut" id="doc-total"></p>' + saveBtns() + "</form>",
    function (f) {
      var party = parties.find(function (p) {
        return p.id === f.get("party_id"); });
      var payments = d.payments || [];
      if (!id && C.n(f.get("paid_now")) > 0)
        payments = [{ date: f.get("date"),
          amount: C.n(f.get("paid_now")), method: "নগদ" }];
      var row = { id: d.id || uid(), shop_id: shopId(),
        date: f.get("date"), no: f.get("no"),
        party_id: f.get("party_id") || null,
        party_name: party ? party.name : f.get("party_name"),
        items: readItems($("#m-form")),
        discount: C.n(f.get("discount")),
        delivery: C.n(f.get("delivery")),
        due_date: f.get("due_date") || null, note: f.get("note"),
        payments: payments };
      if (!row.items.length) throw new Error("কমপক্ষে একটি পণ্য দিন");
      return DB.upsert(kind, row);
    });
  var addBtn = $("#add-item");
  if (addBtn) addBtn.onclick = function () {
    var tmp = document.createElement("tbody");
    tmp.innerHTML = itemRowsHtml([{}], kind)
      .match(/<tbody[^>]*>([\s\S]*)<\/tbody>/)[1];
    $("#items-body").appendChild(tmp.firstElementChild);
  };
}
function payForm(kind, id) {
  var isOrder = kind === "orders";
  var d = (S.data[kind] || []).find(function (x) {
    return x.id === id; });
  if (!d) return;
  var due = isOrder ? C.orderTotals(d).due :
    C.docTotals(d.items, d.discount, d.delivery, docPaid(d)).due;
  modal("জমা নিন — বাকি " + C.fmtTk(due),
    '<form id="m-form"><div class="grid">' +
    fld("তারিখ", "date", C.todayISO(), "date", true) +
    fld("জমার পরিমাণ ৳", "amount", due, "number") +
    '<div><label>মাধ্যম</label><select name="method">' +
    ["নগদ", "ব্যাংক", "বিকাশ", "নগদ (Nagad)", "অন্যান্য"].map(function (m) {
      return "<option>" + m + "</option>"; }).join("") +
    "</select></div></div>" + saveBtns() + "</form>",
    function (f) {
      d.payments = (d.payments || []).concat([{ date: f.get("date"),
        amount: C.n(f.get("amount")), method: f.get("method") }]);
      return DB.upsert(kind, d);
    });
}
function printInvoice(id) {
  var d = (S.data.sales || []).find(function (x) { return x.id === id; });
  if (!d) return;
  var t = C.docTotals(d.items, d.discount, d.delivery, docPaid(d));
  $("#print-area").innerHTML = '<div class="invoice">' +
    '<div class="head"><div><h1>' + esc(S.shop.name) + "</h1>" +
    '<div>' + esc(S.shop.address || "") + " " +
    esc(S.shop.phone || "") + '</div></div><div style="text-align:right">' +
    "<b>ইনভয়েস</b><br>" + esc(d.no || "") + "<br>" +
    C.fmtDate(d.date) + "</div></div>" +
    "<p>কাস্টমার: <b>" + esc(d.party_name || "নগদ") + "</b></p>" +
    "<table><tr><th>পণ্য</th><th>পরিমাণ</th>" +
    '<th class="num">দর</th><th class="num">মোট</th></tr>' +
    (d.items || []).map(function (it) {
      return "<tr><td>" + esc(it.name) + "</td><td>" + it.qty + " " +
        unitLabel(it.unit) + '</td><td class="num">' + C.fmtTk(it.rate) +
        '</td><td class="num">' + C.fmtTk(C.n(it.qty) * C.n(it.rate)) +
        "</td></tr>"; }).join("") + "</table>" +
    '<table style="margin-top:10px">' +
    '<tr><td>সাবটোটাল</td><td class="num">' + C.fmtTk(t.subtotal) +
    '</td></tr><tr><td>ছাড়</td><td class="num">-' + C.fmtTk(t.discount) +
    '</td></tr><tr><td>ডেলিভারি</td><td class="num">' +
    C.fmtTk(t.delivery) + '</td></tr><tr><td><b>সর্বমোট</b></td>' +
    '<td class="num"><b>' + C.fmtTk(t.total) + "</b></td></tr>" +
    '<tr><td>জমা</td><td class="num">' + C.fmtTk(t.paid) +
    '</td></tr><tr><td><b>বাকি</b></td><td class="num"><b>' +
    C.fmtTk(t.due) + "</b></td></tr></table>" +
    '<p style="margin-top:28px">স্বাক্ষর: __________________</p>' +
    '<p class="mut">BizKarbar দিয়ে তৈরি</p></div>';
  window.print();
}

/* ---------------- interior / work orders ---------------- */
var ORDER_STAGES = [["quotation", "কোটেশন"], ["advance", "অগ্রিম পাওয়া"],
  ["measurement", "মাপ/ডিজাইন"], ["making", "তৈরি চলছে"],
  ["delivery", "ডেলিভারি/ফিটিং"], ["handover", "হস্তান্তর শেষ"],
  ["cancelled", "বাতিল"]];
function stageLabel(s) {
  var f = ORDER_STAGES.find(function (x) { return x[0] === s; });
  return f ? f[1] : s;
}
function ordersView() {
  var orders = S.data.orders || [];
  var html = topbar("ইন্টেরিয়র / কাজের অর্ডার", orders.length + "টি অর্ডার",
    '<button class="btn gold" onclick="Bk.orderForm()">+ নতুন অর্ডার</button>');
  html += '<div class="card">' + (orders.length ?
    '<div style="overflow:auto"><table><tr><th>তারিখ</th><th>নম্বর</th>' +
    "<th>কাস্টমার / কাজ</th><th>অবস্থা</th>" +
    '<th class="num">মোট মূল্য</th><th class="num">জমা</th>' +
    '<th class="num">বাকি</th>' +
    (A.canSeeProfit(S.profile) ? '<th class="num">লাভ</th>' : "") +
    "<th></th></tr>" + orders.slice().sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date)); })
    .map(function (o) {
      var t = C.orderTotals(o);
      return "<tr><td>" + C.fmtDate(o.date) + "</td><td>" +
        esc(o.no || "") + "</td><td><b>" + esc(o.party_name || "") +
        "</b><br><span class='mut'>" + esc(o.title || "") +
        '</span></td><td><span class="pill">' + stageLabel(o.status) +
        '</span></td><td class="num">' + C.fmtTk(t.value) +
        '</td><td class="num">' + C.fmtTk(t.collected) +
        '</td><td class="num">' + C.fmtTk(t.due) + "</td>" +
        (A.canSeeProfit(S.profile) ? '<td class="num">' +
          C.fmtTk(t.profit) + "</td>" : "") +
        '<td class="row"><button class="btn ghost sm" ' +
        'onclick="Bk.orderForm(\'' + o.id + '\')">দেখুন/এডিট</button>' +
        (t.due > 0 ? '<button class="btn gold sm" ' +
          'onclick="Bk.payForm(\'orders\',\'' + o.id +
          '\')">জমা নিন</button>' : "") +
        (A.canDelete(S.profile) ? '<button class="btn danger sm" ' +
          'onclick="Bk.del(\'orders\',\'' + o.id +
          '\')">মুছুন</button>' : "") + "</td></tr>";
    }).join("") + "</table></div>" :
    '<p class="mut">কোনো অর্ডার নেই।</p>') + "</div>";
  return html;
}
function orderForm(id) {
  var o = (S.data.orders || []).find(function (x) {
    return x.id === id; }) || {};
  var parties = (S.data.parties || []).filter(function (p) {
    return p.kind === "customer"; });
  var no = o.no || ("ORD-" + C.todayISO().replace(/-/g, "") + "-" +
    String((S.data.orders || []).length + 1).padStart(3, "0"));
  var matRows = (o.materials || []).map(function (m) {
    return matRowHtml(m); }).join("");
  var costRows = (o.costs || []).map(function (c) {
    return '<tr class="cost-row"><td><input name="c_label" value="' +
      esc(c.label || "") + '" placeholder="মিস্ত্রি/পরিবহন/অন্যান্য"></td>' +
      '<td><input name="c_amount" type="number" step="any" min="0" value="' +
      esc(c.amount == null ? "" : c.amount) + '"></td>' +
      '<td><button type="button" class="btn danger sm" ' +
      'onclick="this.closest(\'tr\').remove()">×</button></td></tr>';
  }).join("");
  modal((id ? "অর্ডার এডিট" : "নতুন ইন্টেরিয়র অর্ডার"),
    '<form id="m-form"><div class="grid">' +
    fld("তারিখ", "date", o.date || C.todayISO(), "date", true) +
    fld("নম্বর", "no", no) +
    '<div><label>কাস্টমার</label><select name="party_id">' +
    '<option value="">— বাছুন —</option>' + parties.map(function (p) {
      return '<option value="' + p.id + '"' +
        (o.party_id === p.id ? " selected" : "") + ">" + esc(p.name) +
        "</option>"; }).join("") + "</select></div>" +
    fld("কাস্টমারের নাম (তালিকায় না থাকলে)", "party_name", o.party_name) +
    fld("কাজের বিবরণ", "title", o.title) +
    '<div><label>অবস্থা</label><select name="status">' +
    ORDER_STAGES.map(function (s) {
      return '<option value="' + s[0] + '"' +
        (o.status === s[0] ? " selected" : "") + ">" + s[1] +
        "</option>"; }).join("") + "</select></div></div>" +
    "<h3>কোটেশনের আইটেম (sft দর বা এককালীন)</h3>" +
    itemRowsHtml(o.items, "orders") +
    '<div class="grid" style="margin-top:10px">' +
    fld("অগ্রিম জমা ৳", "advance", o.advance, "number") +
    fld("বাকি শোধের শেষ তারিখ", "due_date", o.due_date, "date") +
    fld("নোট", "note", o.note) + "</div>" +
    "<h3>নিজের স্টক থেকে মাল (স্টক কমবে)</h3>" +
    '<div style="overflow:auto"><table><tr><th>পণ্য</th><th>পরিমাণ</th>' +
    "<th>একক</th><th></th></tr><tbody id=\"mat-body\">" + matRows +
    '</tbody></table></div><button type="button" class="btn ghost sm" ' +
    'id="add-mat">+ মাল যোগ</button>' +
    "<h3>কাজের খরচ (মিস্ত্রি, পরিবহন ইত্যাদি)</h3>" +
    '<div style="overflow:auto"><table><tr><th>খরচের নাম</th>' +
    '<th>পরিমাণ ৳</th><th></th></tr><tbody id="cost-body">' + costRows +
    '</tbody></table></div><button type="button" class="btn ghost sm" ' +
    'id="add-cost">+ খরচ যোগ</button>' + saveBtns() + "</form>",
    function (f) {
      var party = parties.find(function (p) {
        return p.id === f.get("party_id"); });
      var materials = [];
      $("#m-form").querySelectorAll(".mat-row").forEach(function (tr) {
        var pid = tr.querySelector("[name=m_product]").value;
        if (!pid) return;
        var prod = (S.data.products || []).find(function (p) {
          return p.id === pid; });
        var qty = C.n(tr.querySelector("[name=m_qty]").value);
        var unit = tr.querySelector("[name=m_unit]").value;
        var costRate = 0;
        if (A.canSeeProfit(S.profile) && S.costs[pid]) {
          var per = (prod && (prod.unit === "sheet" ||
            prod.unit === "sft")) ? C.sheetSft(prod) : 1;
          costRate = unit === "sheet" ?
            C.n(S.costs[pid].purchase_price) :
            C.n(S.costs[pid].purchase_price) / per;
        }
        materials.push({ product_id: pid,
          name: prod ? prod.name : "", qty: qty, unit: unit,
          cost_rate: C.r2(costRate) });
      });
      var costs = [];
      $("#m-form").querySelectorAll(".cost-row").forEach(function (tr) {
        var label = tr.querySelector("[name=c_label]").value;
        var amount = C.n(tr.querySelector("[name=c_amount]").value);
        if (label || amount) costs.push({ label: label, amount: amount });
      });
      var row = { id: o.id || uid(), shop_id: shopId(),
        date: f.get("date"), no: f.get("no"),
        party_id: f.get("party_id") || null,
        party_name: party ? party.name : f.get("party_name"),
        title: f.get("title"), status: f.get("status"),
        items: readItems($("#m-form")),
        advance: C.n(f.get("advance")),
        due_date: f.get("due_date") || null, note: f.get("note"),
        materials: materials, costs: costs,
        payments: o.payments || [] };
      if (!row.items.length) throw new Error("কোটেশনের আইটেম দিন");
      return DB.upsert("orders", row);
    });
  var ai = $("#add-item");
  if (ai) ai.onclick = function () {
    var tmp = document.createElement("tbody");
    tmp.innerHTML = itemRowsHtml([{}], "orders")
      .match(/<tbody[^>]*>([\s\S]*)<\/tbody>/)[1];
    $("#items-body").appendChild(tmp.firstElementChild); };
  var am = $("#add-mat");
  if (am) am.onclick = function () {
    var tmp = document.createElement("tbody");
    tmp.innerHTML = matRowHtml({});
    $("#mat-body").appendChild(tmp.firstElementChild); };
  var ac = $("#add-cost");
  if (ac) ac.onclick = function () {
    var tmp = document.createElement("tbody");
    tmp.innerHTML = '<tr class="cost-row"><td><input name="c_label" ' +
      'placeholder="মিস্ত্রি/পরিবহন/অন্যান্য"></td><td><input ' +
      'name="c_amount" type="number" step="any" min="0"></td><td>' +
      '<button type="button" class="btn danger sm" ' +
      'onclick="this.closest(\'tr\').remove()">×</button></td></tr>';
    $("#cost-body").appendChild(tmp.firstElementChild); };
}
function matRowHtml(m) {
  var prods = S.data.products || [];
  return '<tr class="mat-row"><td><select name="m_product">' +
    '<option value="">— পণ্য বাছুন —</option>' + prods.map(function (p) {
      return '<option value="' + p.id + '"' +
        (m.product_id === p.id ? " selected" : "") + ">" + esc(p.name) +
        "</option>"; }).join("") + "</select></td>" +
    '<td><input name="m_qty" type="number" step="any" min="0" value="' +
    esc(m.qty == null ? 1 : m.qty) + '"></td>' +
    '<td><select name="m_unit">' + UNITS.map(function (u) {
      return '<option value="' + u[0] + '"' +
        (m.unit === u[0] ? " selected" : "") + ">" + u[1] +
        "</option>"; }).join("") + "</select></td>" +
    '<td><button type="button" class="btn danger sm" ' +
    'onclick="this.closest(\'tr\').remove()">×</button></td></tr>';
}

/* ---------------- parties / due book ---------------- */
function partiesView() {
  var kind = S.partyTab;
  var list = (S.data.parties || []).filter(function (p) {
    return p.kind === kind; });
  var totalDue = list.reduce(function (a, p) {
    return a + partyDue(p); }, 0);
  var html = topbar("বাকি খাতা", (kind === "customer" ? "কাস্টমার" :
    "সাপ্লায়ার") + " মোট বাকি " + C.fmtTk(totalDue),
    '<button class="btn gold" onclick="Bk.partyForm()">+ ' +
    (kind === "customer" ? "কাস্টমার" : "সাপ্লায়ার") + " যোগ</button>");
  html += '<div class="row" style="margin-bottom:12px">' +
    '<button class="btn ' + (kind === "customer" ? "gold" : "ghost") +
    '" onclick="Bk.partyTab(\'customer\')">কাস্টমার বাকি</button>' +
    '<button class="btn ' + (kind === "supplier" ? "gold" : "ghost") +
    '" onclick="Bk.partyTab(\'supplier\')">সাপ্লায়ার বাকি</button></div>';
  html += '<div class="card">' + (list.length ?
    '<div style="overflow:auto"><table><tr><th>নাম</th><th>মোবাইল</th>' +
    '<th class="num">বাকি</th><th></th></tr>' + list.map(function (p) {
      var due = partyDue(p);
      return "<tr><td><b>" + esc(p.name) + "</b>" +
        (p.address ? "<br><span class='mut'>" + esc(p.address) +
          "</span>" : "") + "</td><td>" + esc(p.phone || "") +
        '</td><td class="num' + (due > 0 ? " bad" : " ok") + '">' +
        C.fmtTk(due) + '</td><td class="row">' +
        '<button class="btn ghost sm" onclick="Bk.ledger(\'' + p.id +
        '\')">খাতা</button><button class="btn ghost sm" ' +
        'onclick="Bk.partyForm(\'' + p.id + '\')">এডিট</button>' +
        (A.canDelete(S.profile) ? '<button class="btn danger sm" ' +
          'onclick="Bk.del(\'parties\',\'' + p.id +
          '\')">মুছুন</button>' : "") + "</td></tr>";
    }).join("") + "</table></div>" :
    '<p class="mut">কেউ নেই।</p>') + "</div>";
  return html;
}
function partyForm(id) {
  var p = (S.data.parties || []).find(function (x) {
    return x.id === id; }) || {};
  modal((id ? "এডিট" : "নতুন") + " — " +
    (S.partyTab === "customer" ? "কাস্টমার" : "সাপ্লায়ার"),
    '<form id="m-form"><div class="grid">' +
    fld("নাম *", "name", p.name, "text", true) +
    fld("মোবাইল", "phone", p.phone) +
    fld("ঠিকানা", "address", p.address) +
    fld("আগের বাকি (opening) ৳", "opening_due", p.opening_due,
      "number") + "</div>" + saveBtns() + "</form>",
    function (f) {
      return DB.upsert("parties", { id: p.id || uid(),
        shop_id: shopId(), kind: p.kind || S.partyTab,
        name: f.get("name"), phone: f.get("phone"),
        address: f.get("address"),
        opening_due: C.n(f.get("opening_due")) });
    });
}
function ledger(id) {
  var p = (S.data.parties || []).find(function (x) {
    return x.id === id; });
  if (!p) return;
  var entries = partyDocs(p);
  var bal = C.n(p.opening_due);
  var rows = entries.map(function (e) {
    bal = C.r2(bal + C.n(e.debit) - C.n(e.credit));
    return "<tr><td>" + C.fmtDate(e.date) + "</td><td>" + esc(e.label) +
      '</td><td class="num">' + (e.debit ? C.fmtTk(e.debit) : "") +
      '</td><td class="num">' + (e.credit ? C.fmtTk(e.credit) : "") +
      '</td><td class="num"><b>' + C.fmtTk(bal) + "</b></td></tr>";
  }).join("");
  modal("খাতা — " + esc(p.name),
    '<p class="mut">আগের বাকি: ' + C.fmtTk(p.opening_due || 0) +
    " • বর্তমান বাকি: <b>" + C.fmtTk(partyDue(p)) + "</b></p>" +
    '<div style="overflow:auto"><table><tr><th>তারিখ</th><th>বিবরণ</th>' +
    '<th class="num">বাকি বাড়ল</th><th class="num">জমা</th>' +
    '<th class="num">ব্যালান্স</th></tr>' + rows + "</table></div>" +
    '<div class="row" style="margin-top:12px">' +
    '<button class="btn ghost" onclick="Bk.closeModal()">বন্ধ করুন</button>' +
    "</div>", null);
}

/* ---------------- expenses ---------------- */
function expensesView() {
  var list = (S.data.expenses || []).slice().sort(function (a, b) {
    return String(b.date).localeCompare(String(a.date)); });
  var month = C.todayISO().slice(0, 7);
  var monthTotal = list.filter(function (e) {
    return String(e.date).slice(0, 7) === month; })
    .reduce(function (a, e) { return a + C.n(e.amount); }, 0);
  return topbar("খরচ", "এই মাসে " + C.fmtTk(monthTotal),
    '<button class="btn gold" onclick="Bk.expenseForm()">+ খরচ যোগ</button>') +
    '<div class="card">' + (list.length ?
      "<table><tr><th>তারিখ</th><th>খাত</th><th>বিবরণ</th>" +
      '<th class="num">পরিমাণ</th><th></th></tr>' + list.map(function (e) {
        return "<tr><td>" + C.fmtDate(e.date) + "</td><td>" +
          esc(e.category || "") + "</td><td>" + esc(e.note || "") +
          '</td><td class="num">' + C.fmtTk(e.amount) +
          '</td><td class="row"><button class="btn ghost sm" ' +
          'onclick="Bk.expenseForm(\'' + e.id + '\')">এডিট</button>' +
          (A.canDelete(S.profile) ? '<button class="btn danger sm" ' +
            'onclick="Bk.del(\'expenses\',\'' + e.id +
            '\')">মুছুন</button>' : "") + "</td></tr>";
      }).join("") + "</table>" : '<p class="mut">খরচ নেই।</p>') + "</div>";
}
function expenseForm(id) {
  var e = (S.data.expenses || []).find(function (x) {
    return x.id === id; }) || {};
  modal(id ? "খরচ এডিট" : "নতুন খরচ",
    '<form id="m-form"><div class="grid">' +
    fld("তারিখ", "date", e.date || C.todayISO(), "date", true) +
    '<div><label>খাত</label><select name="category">' +
    ["দোকান ভাড়া", "বেতন", "বিদ্যুৎ/পানি", "পরিবহন", "মিস্ত্রি মজুরি",
     "চা-নাস্তা", "অন্যান্য"].map(function (c) {
      return "<option" + (e.category === c ? " selected" : "") + ">" +
        c + "</option>"; }).join("") + "</select></div>" +
    fld("পরিমাণ ৳", "amount", e.amount, "number") +
    fld("বিবরণ", "note", e.note) + "</div>" + saveBtns() + "</form>",
    function (f) {
      return DB.upsert("expenses", { id: e.id || uid(),
        shop_id: shopId(), date: f.get("date"),
        category: f.get("category"), amount: C.n(f.get("amount")),
        note: f.get("note") });
    });
}

/* ---------------- reports ---------------- */
function inRange(date) {
  var today = C.todayISO();
  if (S.reportRange === "today") return date === today;
  if (S.reportRange === "month")
    return String(date).slice(0, 7) === today.slice(0, 7);
  return true;
}
function reportsView() {
  var sales = (S.data.sales || []).filter(function (d) {
    return inRange(d.date); });
  var purchases = (S.data.purchases || []).filter(function (d) {
    return inRange(d.date); });
  var orders = (S.data.orders || []).filter(function (d) {
    return inRange(d.date); });
  var expenses = (S.data.expenses || []).filter(function (d) {
    return inRange(d.date); });
  function sumDocs(docs) {
    return docs.reduce(function (a, d) {
      return a + C.docTotals(d.items, d.discount, d.delivery, 0).total; },
      0);
  }
  var salesTotal = sumDocs(sales), purTotal = sumDocs(purchases);
  var orderValue = orders.reduce(function (a, o) {
    return a + C.orderTotals(o).value; }, 0);
  var expTotal = expenses.reduce(function (a, e) {
    return a + C.n(e.amount); }, 0);
  var custDue = 0, suppDue = 0;
  (S.data.parties || []).forEach(function (p) {
    if (p.kind === "customer") custDue += partyDue(p);
    else suppDue += partyDue(p);
  });
  var stockValue = 0, stockCost = 0;
  (S.data.products || []).forEach(function (p) {
    var st = productStock(p);
    var per = (p.unit === "sheet" || p.unit === "sft") ?
      C.sheetSft(p) : 1;
    stockValue += st / per * C.n(p.sale_price);
    if (S.costs[p.id])
      stockCost += st / per * C.n(S.costs[p.id].purchase_price);
  });
  var profitHtml = "";
  if (A.canSeeProfit(S.profile)) {
    var cogs = 0;
    sales.forEach(function (d) {
      (d.items || []).forEach(function (it) {
        var p = (S.data.products || []).find(function (x) {
          return x.id === it.product_id; });
        if (p && S.costs[p.id]) {
          var per = (p.unit === "sheet" || p.unit === "sft") ?
            C.sheetSft(p) : 1;
          var qtyStock = C.toStockQty(p, it.qty, it.unit);
          cogs += qtyStock / per * C.n(S.costs[p.id].purchase_price);
        }
      });
    });
    var orderProfit = orders.reduce(function (a, o) {
      return a + C.orderTotals(o).profit; }, 0);
    var gross = C.r2(salesTotal - cogs);
    var net = C.r2(gross + orderProfit - expTotal);
    profitHtml = '<div class="card"><h2>লাভের হিসাব (শুধু মালিক)</h2>' +
      "<table>" +
      repRow("বিক্রি", salesTotal) + repRow("পণ্যের কেনা খরচ (COGS)", -cogs) +
      repRow("বিক্রির লাভ", gross) +
      repRow("ইন্টেরিয়র অর্ডারের লাভ", orderProfit) +
      repRow("দোকানের খরচ", -expTotal) +
      '<tr><td><b>নিট লাভ</b></td><td class="num"><b>' +
      C.fmtTk(net) + "</b></td></tr></table></div>";
  }
  return topbar("রিপোর্ট", "",
    ["today:আজ", "month:এই মাস", "all:সব সময়"].map(function (r) {
      var p = r.split(":");
      return '<button class="btn ' +
        (S.reportRange === p[0] ? "gold" : "ghost") +
        '" onclick="Bk.reportRange(\'' + p[0] + '\')">' + p[1] +
        "</button>"; }).join("")) +
    '<div class="tiles">' +
    [["বিক্রি", salesTotal], ["কেনা", purTotal],
     ["অর্ডারের মূল্য", orderValue], ["খরচ", expTotal],
     ["কাস্টমার বাকি", custDue], ["সাপ্লায়ার বাকি", suppDue],
     ["স্টকের মূল্য (বিক্রির দামে)", C.r2(stockValue)]]
    .map(function (t) {
      return '<div class="tile"><div class="t">' + t[0] +
        '</div><div class="v">' + C.fmtTk(t[1]) + "</div></div>";
    }).join("") + "</div>" + profitHtml +
    '<div class="card"><h2>বিক্রির তালিকা</h2>' +
    docTable(sales, "sales") + "</div>" +
    '<div class="card"><h2>কেনার তালিকা</h2>' +
    docTable(purchases, "purchases") + "</div>";
}
function repRow(label, v) {
  return "<tr><td>" + label + '</td><td class="num">' +
    C.fmtTk(v) + "</td></tr>";
}

/* ---------------- settings / users / super ---------------- */
function settingsView() {
  var shop = S.shop || {};
  var html = topbar("সেটিংস", esc(shop.name || ""));
  if (A.canManageUsers(S.profile)) {
    html += '<div class="card"><h2>দোকানের তথ্য</h2>' +
      '<form id="shop-form"><div class="grid">' +
      fld("দোকানের নাম", "name", shop.name) +
      fld("ইংরেজি নাম", "name_en", shop.name_en) +
      fld("মোবাইল", "phone", shop.phone) +
      fld("ঠিকানা", "address", shop.address) +
      '</div><div class="row" style="margin-top:12px">' +
      '<button class="btn gold">সেভ করুন</button></div></form></div>';
    html += usersCard();
  }
  html += '<div class="card"><h2>ব্যাকআপ</h2>' +
    '<p class="mut">সব ডেটা JSON ফাইলে ডাউনলোড করে রাখুন।</p>' +
    '<button class="btn" onclick="Bk.exportJson()">ব্যাকআপ ডাউনলোড (JSON)</button>' +
    "</div>";
  html += '<div class="card"><h2>আমার অ্যাকাউন্ট</h2><p>' +
    esc(S.profile.name) + " • " + esc(S.profile.ident || "") + " • " +
    ({ super_admin: "Super Admin", owner: "মালিক",
       operator: "হিসাবরক্ষক/অপারেটর" }[role()] || "") + "</p>" +
    '<button class="btn ghost" onclick="Bk.logout()">লগ আউট</button></div>';
  setTimeout(function () {
    var f = $("#shop-form");
    if (f) f.onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(f);
      var row = Object.assign({}, shop, { name: fd.get("name"),
        name_en: fd.get("name_en"), phone: fd.get("phone"),
        address: fd.get("address") });
      DB.upsert("shops", row).then(function () {
        toast("সেভ হয়েছে"); return refresh(); })
        .catch(function (err) { toast(err.message); });
    };
  }, 0);
  return html;
}
function usersCard() {
  var list = (S.allProfiles || []).filter(function (p) {
    return role() === "super_admin" || p.shop_id === shopId() ||
      p.role === "pending"; });
  return '<div class="card"><h2>ব্যবহারকারী ও অনুমোদন</h2>' +
    '<p class="mut">নতুন অ্যাকাউন্ট খুললে এখানে আসবে। মালিক বা ' +
    "হিসাবরক্ষক হিসেবে অনুমোদন দিন। হিসাবরক্ষক এন্ট্রি-এডিট পারবেন, " +
    "কিন্তু মুছতে বা লাভ দেখতে পারবেন না।</p>" +
    (list.length ? "<table><tr><th>নাম</th><th>আইডি</th><th>ভূমিকা</th>" +
      "<th></th></tr>" + list.map(function (p) {
        var label = { super_admin: "Super Admin", owner: "মালিক",
          operator: "হিসাবরক্ষক", pending: "অনুমোদনের অপেক্ষায়" }[p.role] ||
          p.role;
        var actions = "";
        if (p.id !== S.profile.id && p.role !== "super_admin") {
          actions =
            '<button class="btn ghost sm" onclick="Bk.setRole(\'' +
            p.id + '\',\'owner\')">মালিক করুন</button> ' +
            '<button class="btn ghost sm" onclick="Bk.setRole(\'' +
            p.id + '\',\'operator\')">হিসাবরক্ষক করুন</button> ' +
            '<button class="btn ghost sm" onclick="Bk.toggleActive(\'' +
            p.id + '\')">' + (p.active === false ? "চালু করুন" :
              "বন্ধ করুন") + "</button>";
        }
        return "<tr><td>" + esc(p.name) + "</td><td>" +
          esc(p.ident || "") + '</td><td><span class="pill' +
          (p.role === "pending" ? " warn" : "") + '">' + label +
          (p.active === false ? " (বন্ধ)" : "") + "</span></td><td>" +
          actions + "</td></tr>";
      }).join("") + "</table>" : '<p class="mut">কেউ নেই।</p>') + "</div>";
}
function superView() {
  if (role() !== "super_admin") return topbar("Super Admin", "") +
    '<div class="card">শুধু Super Admin-এর জন্য।</div>';
  var html = topbar("সব দোকান (Super Admin)",
    S.shops.length + "টি দোকান",
    '<button class="btn gold" onclick="Bk.shopForm()">+ নতুন দোকান</button>');
  html += '<div class="card">' + (S.shops.length ?
    "<table><tr><th>দোকান</th><th>ধরন</th><th>মডিউল</th><th></th></tr>" +
    S.shops.map(function (s) {
      var mods = Object.keys(s.modules || {}).filter(function (k) {
        return s.modules[k]; }).join(", ");
      return "<tr><td><b>" + esc(s.name) + "</b>" +
        (S.shop && S.shop.id === s.id ?
          ' <span class="pill ok">এখন খোলা</span>' : "") +
        "</td><td>" + esc(s.type || "") + "</td><td class='mut'>" +
        esc(mods) + '</td><td class="row">' +
        '<button class="btn gold sm" onclick="Bk.openShop(\'' + s.id +
        '\')">ঢুকুন</button><button class="btn ghost sm" ' +
        'onclick="Bk.shopForm(\'' + s.id + '\')">এডিট</button></td></tr>';
    }).join("") + "</table>" : '<p class="mut">দোকান নেই।</p>') + "</div>";
  html += usersCard();
  return html;
}
var SHOP_TYPES = [["board_interior", "বোর্ড + ইন্টেরিয়র"],
  ["general", "সাধারণ দোকান"], ["grocery", "মুদি দোকান"],
  ["hardware", "হার্ডওয়্যার"], ["clothing", "কাপড়ের দোকান"],
  ["pharmacy", "ফার্মেসি"], ["other", "অন্যান্য"]];
var MODULES = [["stock", "পণ্য ও স্টক"], ["purchase", "কেনা"],
  ["sales", "বিক্রি"], ["orders", "ইন্টেরিয়র/কাজের অর্ডার"],
  ["dues", "বাকি খাতা"], ["expenses", "খরচ"], ["reports", "রিপোর্ট"],
  ["board", "বোর্ড (sheet/sft)"]];
function shopForm(id) {
  var s = S.shops.find(function (x) { return x.id === id; }) || {};
  var mods = s.modules || {};
  modal(id ? "দোকান এডিট" : "নতুন দোকান",
    '<form id="m-form"><div class="grid">' +
    fld("দোকানের নাম *", "name", s.name, "text", true) +
    fld("ইংরেজি নাম", "name_en", s.name_en) +
    '<div><label>দোকানের ধরন</label><select name="type">' +
    SHOP_TYPES.map(function (t) {
      return '<option value="' + t[0] + '"' +
        (s.type === t[0] ? " selected" : "") + ">" + t[1] +
        "</option>"; }).join("") + "</select></div>" +
    fld("মোবাইল", "phone", s.phone) +
    fld("ঠিকানা", "address", s.address) + "</div>" +
    "<h3>মডিউল চালু/বন্ধ</h3>" + MODULES.map(function (m) {
      return '<label style="display:flex;gap:8px;align-items:center;' +
        'color:var(--ink);font-size:15px"><input type="checkbox" ' +
        'name="mod_' + m[0] + '" style="width:auto"' +
        (mods[m[0]] !== false ? " checked" : "") + "> " + m[1] +
        "</label>"; }).join("") + saveBtns() + "</form>",
    function (f) {
      var modules = {};
      MODULES.forEach(function (m) {
        modules[m[0]] = !!f.get("mod_" + m[0]); });
      return DB.upsert("shops", { id: s.id || uid(),
        name: f.get("name"), name_en: f.get("name_en"),
        type: f.get("type"), phone: f.get("phone"),
        address: f.get("address"), modules: modules,
        active: s.active !== false });
    });
}
function exportJson() {
  var payload = { app: "BizKarbar", exported_at: new Date().toISOString(),
    shop: S.shop, data: S.data };
  var blob = new Blob([JSON.stringify(payload, null, 2)],
    { type: "application/json" });
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bizkarbar-backup-" + C.todayISO() + ".json";
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------------- public actions + init ---------------- */
window.Bk = {
  go: function (v) { S.view = v; render(); window.scrollTo(0, 0); },
  logout: logout, closeModal: closeModal, del: delRow,
  productForm: productForm, docForm: docForm, payForm: payForm,
  printInvoice: printInvoice, orderForm: orderForm,
  partyForm: partyForm, ledger: ledger, expenseForm: expenseForm,
  shopForm: shopForm, exportJson: exportJson,
  partyTab: function (k) { S.partyTab = k; render(); },
  reportRange: function (r) { S.reportRange = r; render(); },
  filterTable: function (input, tableId) {
    var q = input.value.toLowerCase();
    document.querySelectorAll("#" + tableId + " tr").forEach(
      function (tr, i) {
        if (i === 0) return;
        tr.style.display = tr.textContent.toLowerCase()
          .indexOf(q) >= 0 ? "" : "none"; });
  },
  openShop: function (id) {
    localStorage.setItem("bk_shop", id);
    refresh("dashboard"); },
  setRole: function (profileId, newRole) {
    var p = (S.allProfiles || []).find(function (x) {
      return x.id === profileId; });
    if (!p) return;
    DB.update("profiles", profileId, { role: newRole,
      shop_id: p.shop_id || shopId(), active: true }).then(function () {
      toast("অনুমোদন হয়েছে"); return refresh(); })
      .catch(function (e) { toast(e.message); });
  },
  toggleActive: function (profileId) {
    var p = (S.allProfiles || []).find(function (x) {
      return x.id === profileId; });
    if (!p) return;
    DB.upsert("profiles", Object.assign({}, p,
      { active: p.active === false })).then(function () {
        return refresh(); })
      .catch(function (e) { toast(e.message); });
  }
};
if (S.session) refresh("dashboard"); else render();
setInterval(function () {
  if (S.session && S.profile && !$("#modal-bg")) loadAll().then(render)
    .catch(function () {});
}, 30000);
})();
