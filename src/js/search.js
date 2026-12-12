(function () {
  "use strict";

  var MAX_RESULTS = 100;
  var form = document.getElementById("search-form");
  var input = document.getElementById("search-input");
  var resultsEl = document.getElementById("search-results");
  var statusEl = document.getElementById("search-status");
  if (!form || !input || !resultsEl || !statusEl) return;

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function clearResults() {
    while (resultsEl.firstChild) resultsEl.removeChild(resultsEl.firstChild);
  }

  function renderList(mods) {
    clearResults();
    mods.forEach(function (mod) {
      var li = document.createElement("li");
      li.className = "search-result";
      var link = document.createElement("a");
      link.href = "/games/" + mod.slug + "/";
      link.textContent = mod.title || mod.slug || "";
      li.appendChild(link);
      var meta = document.createElement("span");
      meta.className = "search-result__meta";
      meta.textContent = [mod.developer, mod.category, mod.version ? "Version " + mod.version : ""]
        .filter(Boolean)
        .join(" · ");
      li.appendChild(meta);
      resultsEl.appendChild(li);
    });
  }

  function applyQuery(query) {
    if (!window.GALATASA_SEARCH || typeof window.GALATASA_SEARCH.filterMods !== "function") {
      clearResults();
      setStatus("Search is unavailable because the search script did not load.");
      return;
    }
    if (!index.length) {
      clearResults();
      setStatus("The catalog is empty in this snapshot.");
      return;
    }
    var q = String(query || "").trim();
    if (!q) {
      clearResults();
      setStatus(index.length + (index.length === 1 ? " game in the catalog. " : " games in the catalog. ") + "Type a title, developer, category, or version.");
      return;
    }
    var hits = window.GALATASA_SEARCH.filterMods(index, q);
    if (!hits.length) {
      clearResults();
      setStatus('No games match "' + q + '". Try a title, developer, category, or version.');
      return;
    }
    var shown = hits.slice(0, MAX_RESULTS);
    renderList(shown);
    var status = hits.length + (hits.length === 1 ? " game found." : " games found.");
    if (hits.length > shown.length) {
      status += " Showing the first " + MAX_RESULTS + ". Refine the query to narrow it.";
    }
    setStatus(status);
  }

  var index = null;
  var block = document.getElementById("galatasa-search-index");
  setStatus("Loading game index...");
  try {
    if (!block) throw new Error("missing index");
    var raw = (block.textContent || "").trim();
    if (!raw) throw new Error("empty index");
    index = JSON.parse(raw);
    if (!Array.isArray(index)) throw new Error("index is not a list");
  } catch (err) {
    clearResults();
    setStatus("The game index could not be loaded. Reload the page and try again.");
    return;
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    applyQuery(input.value);
  });
  input.addEventListener("input", function () {
    applyQuery(input.value);
  });

  applyQuery("");
})();
