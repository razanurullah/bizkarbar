/* BizKarbar — login identity + role rules (browser + node tests).
 * Login: mobile / username / email + password. Supabase Auth needs an
 * email, so mobile/username map to synthetic emails that never
 * receive mail (same pattern as POS app):
 *   01737845239 -> m8801737845239@users.bizkarbar.local
 *   owner1      -> u-owner1@users.bizkarbar.local
 * Roles ONLY: super_admin (Razanur), owner, operator, pending.
 * Operator: entry+edit everywhere, NO delete, NO profit, NO users.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.BkAuth = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var EMAIL_DOMAIN = "users.bizkarbar.local";
  var SUPER_MOBILE = "01737845239";

  function normalizeMobile(input) {
    var d = String(input || "").replace(/[\s\-()]/g, "").replace(/^\+/, "");
    var local = "";
    if (/^01\d{9}$/.test(d)) local = d;
    else if (/^8801\d{9}$/.test(d)) local = "0" + d.slice(3);
    if (!/^01[3-9]\d{8}$/.test(local)) return null;
    return { local: local, email: "m88" + local + "@" + EMAIL_DOMAIN };
  }
  function normalizeIdentifier(input) {
    var raw = String(input || "").trim();
    if (!raw) return null;
    if (raw.indexOf("@") !== -1) {
      var em = raw.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return null;
      if (em.slice(-(EMAIL_DOMAIN.length + 1)) === "@" + EMAIL_DOMAIN)
        return null;
      return { kind: "email", display: em, email: em };
    }
    var mob = normalizeMobile(raw);
    if (mob) return { kind: "mobile", display: mob.local, email: mob.email };
    var digits = raw.replace(/\D/g, "");
    if (/^[+\d][\d\s\-()]*$/.test(raw) && digits.length >= 10) return null;
    var user = raw.toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(user)) return null;
    if (!/[a-z]/.test(user)) return null; // username needs a letter
    if (/^\.|\.$|\.\./.test(user)) return null;
    return { kind: "username", display: user,
             email: "u-" + user + "@" + EMAIL_DOMAIN };
  }
  function identifierFromAuthEmail(email) {
    var em = String(email || "").trim().toLowerCase();
    var m = /^m88(01[3-9]\d{8})@users\.bizkarbar\.local$/.exec(em);
    if (m) return m[1];
    m = /^u-([a-z0-9._-]{3,30})@users\.bizkarbar\.local$/.exec(em);
    if (m) return m[1];
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ? em : null;
  }
  function access(profile) {
    if (!profile) return "missing";
    if (profile.active === false) return "inactive";
    if (["super_admin", "owner", "operator"].indexOf(profile.role) >= 0)
      return profile.role;
    return "pending";
  }
  function canDelete(profile) {
    var a = access(profile);
    return a === "super_admin" || a === "owner";
  }
  function canSeeProfit(profile) { return canDelete(profile); }
  function canManageUsers(profile) { return canDelete(profile); }
  function canWrite(profile) {
    var a = access(profile);
    return a === "super_admin" || a === "owner" || a === "operator";
  }
  /* Module visibility per shop toggles; profit/reports gated by role. */
  function moduleOn(shop, key) {
    if (!shop || !shop.modules) return true;
    return shop.modules[key] !== false;
  }
  return { EMAIL_DOMAIN: EMAIL_DOMAIN, SUPER_MOBILE: SUPER_MOBILE,
    normalizeMobile: normalizeMobile,
    normalizeIdentifier: normalizeIdentifier,
    identifierFromAuthEmail: identifierFromAuthEmail,
    access: access, canDelete: canDelete, canSeeProfit: canSeeProfit,
    canManageUsers: canManageUsers, canWrite: canWrite,
    moduleOn: moduleOn };
});
