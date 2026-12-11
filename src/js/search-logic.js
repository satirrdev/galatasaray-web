(function (global) {
  "use strict";

  function compareMods(a, b) {
    var ua = String((a && a.updatedAt) || "");
    var ub = String((b && b.updatedAt) || "");
    if (ua !== ub) return ub < ua ? -1 : 1;
    return String((a && a.title) || "").localeCompare(String((b && b.title) || ""));
  }

  function filterMods(mods, query) {
    var list = Array.isArray(mods) ? mods.slice() : [];
    var q = String(query || "").trim().toLowerCase();
    var filtered = list;
    if (q) {
      filtered = list.filter(function (mod) {
        return [mod.title, mod.developer, mod.category, mod.version].some(function (value) {
          return String(value || "").toLowerCase().indexOf(q) !== -1;
        });
      });
    }
    filtered.sort(compareMods);
    return filtered;
  }

  var api = { filterMods: filterMods };
  global.GALATASA_SEARCH = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
