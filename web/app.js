const METRO_COLORS = {
  Mumbai: "#2563eb",
  Delhi: "#ef4444",
  Bengaluru: "#16a34a",
  Hyderabad: "#f59e0b",
  Chennai: "#0d9488",
  Pune: "#84cc16",
  Kolkata: "#7c3aed",
  Ahmedabad: "#f97316",
};

const INCOME_LABELS = {
  Premium: "Premium (₹1,00,000+)",
  "Upper-Middle": "Upper-Middle (₹60k–99k)",
  Middle: "Middle (₹30k–59k)",
  "Lower-Middle": "Lower-Middle (₹15k–29k)",
  Value: "Value (<₹15,000)",
};

const FILTER_DEFS = [
  { key: "platforms", label: "Platform", row: "inventory" },
  { key: "media_types", label: "Media type", row: "inventory" },
  { key: "environments", label: "Environment", row: "inventory" },
  { key: "geography", label: "Geography", row: "inventory" },
  { key: "categories", label: "Content category", row: "inventory" },
  { key: "languages", label: "Language", row: "inventory" },
  { key: "price", label: "Floor / CPM (₹)", row: "inventory", type: "price" },
  { key: "affinities", label: "Affinity", row: "audience" },
  { key: "gender", label: "Gender", row: "audience", keys: ["Male", "Female", "Unknown"] },
  { key: "age", label: "Age", row: "audience", keys: ["18-24", "25-34", "35-44", "45-54", "55+"] },
  {
    key: "income",
    label: "Household income",
    row: "audience",
    keys: ["Premium", "Upper-Middle", "Middle", "Lower-Middle", "Value"],
  },
];

function emptyFilters() {
  return {
    platforms: [],
    media_types: [],
    environments: [],
    geography: [],
    categories: [],
    languages: [],
    affinities: [],
    gender: [],
    age: [],
    income: [],
    priceMode: "cpm_inr",
    minPrice: "",
    maxPrice: "",
  };
}

let allProperties = [];
let metros = [];
let draftFilters = emptyFilters();
let appliedFilters = emptyFilters();
let showFlagged = false;
let sortKey = "filtered_reach";
let sortDir = "desc";
let shortlist = new Set();
let openPropertyId = null;

function cloneFilters(f) {
  return JSON.parse(JSON.stringify(f));
}

function formatUsers(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 10e6 ? 1 : 2) + "M";
  if (n >= 1e3) return Math.round(n / 1e3) + "K";
  return String(n);
}

function formatImpressions(n) {
  if (n >= 1e7) return (n / 1e7).toFixed(2) + " Cr";
  if (n >= 1e5) return (n / 1e5).toFixed(1) + " L";
  return Math.round(n).toLocaleString("en-IN");
}

function getUniqueOptions(key) {
  const vals = new Set();
  allProperties.forEach((p) => {
    (p[key] || []).forEach((v) => vals.add(v));
  });
  return Array.from(vals).sort();
}

function sumShare(obj, selectedKeys) {
  if (!selectedKeys || selectedKeys.length === 0) return 100;
  return selectedKeys.reduce((acc, k) => acc + (obj[k] || 0), 0);
}

function computeFilteredReach(prop, filters) {
  let factor = 1;
  // Geography factor: if "Top 8 metros" selected (and not "National"), apply metro share
  if (filters.geography.includes("Top 8 metros") && !filters.geography.includes("National")) {
    factor *= prop.metro_share_pct / 100;
  }
  if (filters.gender.length > 0) {
    factor *= sumShare(prop.gender, filters.gender) / 100;
  }
  if (filters.age.length > 0) {
    factor *= sumShare(prop.age, filters.age) / 100;
  }
  if (filters.income.length > 0) {
    factor *= sumShare(prop.income, filters.income) / 100;
  }
  return Math.max(1000, Math.round(prop.monthly_users * factor));
}

function matchesFilters(prop, filters) {
  if (!showFlagged && prop.status === "flagged") return false;

  const listKeys = ["platforms", "media_types", "environments", "geography", "categories", "languages", "affinities"];
  for (const k of listKeys) {
    const sel = filters[k];
    if (sel.length > 0 && !sel.some((v) => prop[k].includes(v))) {
      return false;
    }
  }

  const priceVal = prop[filters.priceMode];
  if (filters.minPrice !== "" && priceVal < Number(filters.minPrice)) return false;
  if (filters.maxPrice !== "" && priceVal > Number(filters.maxPrice)) return false;

  // Audience filters combine with OR inside a field; ensure matched share > 0
  if (filters.gender.length > 0 && sumShare(prop.gender, filters.gender) <= 0) return false;
  if (filters.age.length > 0 && sumShare(prop.age, filters.age) <= 0) return false;
  if (filters.income.length > 0 && sumShare(prop.income, filters.income) <= 0) return false;

  return true;
}

function getNumericMetric(prop, key, filters) {
  if (key === "filtered_reach") return computeFilteredReach(prop, filters);
  if (key === "female_pct") return prop.gender.Female;
  if (key === "age_25_34") return prop.age["25-34"];
  if (key === "affluent_pct") return prop.income.Premium + prop.income["Upper-Middle"];
  return prop[key];
}

function countActiveFilters(f) {
  let c = 0;
  FILTER_DEFS.forEach((def) => {
    if (def.type === "price") {
      if (f.minPrice !== "" || f.maxPrice !== "") c += 1;
    } else if (f[def.key].length > 0) {
      c += 1;
    }
  });
  return c;
}

function buildFilterDropdowns() {
  const invContainer = document.getElementById("inventoryFilters");
  const audContainer = document.getElementById("audienceFilters");
  invContainer.innerHTML = "";
  audContainer.innerHTML = "";

  FILTER_DEFS.forEach((def) => {
    const wrapper = document.createElement("div");
    wrapper.className = "filter-dd";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dd-trigger";
    btn.dataset.filterKey = def.key;

    const menu = document.createElement("div");
    menu.className = "dd-menu hidden";

    if (def.type === "price") {
      menu.innerHTML = `
        <div class="dd-price-box">
          <label>Price field
            <select id="priceModeSelect">
              <option value="cpm_inr">Indicative CPM (₹)</option>
              <option value="floor_cpm_inr">Floor CPM (₹)</option>
            </select>
          </label>
          <div class="dd-price-row">
            <label>Min ₹ <input id="minPriceInput" type="number" min="0" placeholder="0" /></label>
            <label>Max ₹ <input id="maxPriceInput" type="number" min="0" placeholder="250" /></label>
          </div>
        </div>
      `;
    } else {
      const options = def.keys || getUniqueOptions(def.key);
      options.forEach((opt) => {
        const lbl = document.createElement("label");
        lbl.className = "dd-option";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = opt;
        cb.dataset.filterKey = def.key;
        cb.addEventListener("change", () => {
          if (cb.checked) {
            if (!draftFilters[def.key].includes(opt)) draftFilters[def.key].push(opt);
          } else {
            draftFilters[def.key] = draftFilters[def.key].filter((x) => x !== opt);
          }
          refreshFilterUI();
        });
        lbl.appendChild(cb);
        lbl.appendChild(document.createTextNode(opt));
        menu.appendChild(lbl);
      });
    }

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasOpen = !menu.classList.contains("hidden");
      document.querySelectorAll(".dd-menu").forEach((m) => m.classList.add("hidden"));
      if (!wasOpen) menu.classList.remove("hidden");
    });

    menu.addEventListener("click", (e) => e.stopPropagation());

    wrapper.appendChild(btn);
    wrapper.appendChild(menu);
    (def.row === "inventory" ? invContainer : audContainer).appendChild(wrapper);
  });

  document.getElementById("priceModeSelect").addEventListener("change", (e) => {
    draftFilters.priceMode = e.target.value;
    refreshFilterUI();
  });
  document.getElementById("minPriceInput").addEventListener("input", (e) => {
    draftFilters.minPrice = e.target.value;
    refreshFilterUI();
  });
  document.getElementById("maxPriceInput").addEventListener("input", (e) => {
    draftFilters.maxPrice = e.target.value;
    refreshFilterUI();
  });

  document.addEventListener("click", () => {
    document.querySelectorAll(".dd-menu").forEach((m) => m.classList.add("hidden"));
  });
}

function refreshFilterUI() {
  document.getElementById("activeFilterCount").textContent = countActiveFilters(appliedFilters);
  const pending = JSON.stringify(draftFilters) !== JSON.stringify(appliedFilters);
  document.getElementById("pendingNotice").classList.toggle("hidden", !pending);

  document.getElementById("priceModeSelect").value = draftFilters.priceMode;
  document.getElementById("minPriceInput").value = draftFilters.minPrice;
  document.getElementById("maxPriceInput").value = draftFilters.maxPrice;

  document.querySelectorAll("input[type='checkbox'][data-filter-key]").forEach((cb) => {
    cb.checked = draftFilters[cb.dataset.filterKey].includes(cb.value);
  });

  FILTER_DEFS.forEach((def) => {
    const btn = document.querySelector(`.dd-trigger[data-filter-key="${def.key}"]`);
    if (!btn) return;
    if (def.type === "price") {
      const modeLabel = draftFilters.priceMode === "floor_cpm_inr" ? "Floor" : "CPM";
      const hasMin = draftFilters.minPrice !== "";
      const hasMax = draftFilters.maxPrice !== "";
      if (hasMin || hasMax) {
        const range = hasMin && hasMax
          ? `₹${draftFilters.minPrice}–₹${draftFilters.maxPrice}`
          : hasMax ? `≤ ₹${draftFilters.maxPrice}` : `≥ ₹${draftFilters.minPrice}`;
        btn.textContent = `✓ ${modeLabel}: ${range} ▾`;
        btn.classList.add("has-value");
      } else {
        btn.textContent = `${def.label} ▾`;
        btn.classList.remove("has-value");
      }
    } else {
      const sel = draftFilters[def.key];
      if (sel.length > 0) {
        const labelVal = sel.length <= 2 ? sel.join(", ") : `${sel.length} selected`;
        btn.textContent = `✓ ${def.label}: ${labelVal} ▾`;
        btn.classList.add("has-value");
      } else {
        btn.textContent = `${def.label} ▾`;
        btn.classList.remove("has-value");
      }
    }
  });
}

function renderMetroLegend() {
  const box = document.getElementById("metroLegendItems");
  box.innerHTML = metros
    .map(
      (m) => `<span class="legend-item"><span class="dot" style="background:${METRO_COLORS[m]}"></span>${m}</span>`
    )
    .join("");
}

function renderSummaryAndEstimator(visible) {
  const avgCpm = visible.length
    ? Math.round(visible.reduce((a, p) => a + p.cpm_inr, 0) / visible.length)
    : 0;
  const combinedReach = visible.reduce((a, p) => a + computeFilteredReach(p, appliedFilters), 0);

  document.getElementById("summaryText").textContent =
    `${visible.length} ${visible.length === 1 ? "property matches" : "properties match"} · Avg CPM ₹${avgCpm} · Combined reach ${formatUsers(combinedReach)} (may overlap)`;

  const shortlistedRows = visible.filter((p) => shortlist.has(p.id));
  const pool = shortlistedRows.length > 0 ? shortlistedRows : visible;
  document.getElementById("shortlistBadge").textContent =
    shortlistedRows.length > 0 ? `Shortlist (${shortlistedRows.length})` : `All matches (${visible.length})`;

  const budget = Math.max(0, Number(document.getElementById("budgetInput").value || 0));
  const poolAvgCpm = pool.length ? pool.reduce((a, p) => a + p.cpm_inr, 0) / pool.length : 0;
  const estImp = poolAvgCpm > 0 ? (budget / poolAvgCpm) * 1000 : 0;
  document.getElementById("estImpressions").textContent = formatImpressions(estImp);
  document.getElementById("estAvgCpm").textContent = `₹${Math.round(poolAvgCpm)}`;
}

function renderEmptyState() {
  const container = document.getElementById("loosenSuggestions");
  container.innerHTML = "";
  const suggestions = [];

  FILTER_DEFS.forEach((def) => {
    const test = cloneFilters(appliedFilters);
    if (def.type === "price") {
      if (test.minPrice === "" && test.maxPrice === "") return;
      test.minPrice = "";
      test.maxPrice = "";
    } else {
      if (test[def.key].length === 0) return;
      test[def.key] = [];
    }
    const count = allProperties.filter((p) => matchesFilters(p, test)).length;
    if (count > 0) {
      suggestions.push({ key: def.key, label: def.label, count });
    }
  });

  if (!showFlagged) {
    const flaggedWithFilter = allProperties.filter((p) => {
      if (p.status !== "flagged") return false;
      const old = showFlagged;
      showFlagged = true;
      const ok = matchesFilters(p, appliedFilters);
      showFlagged = old;
      return ok;
    }).length;
    if (flaggedWithFilter > 0) {
      suggestions.push({ key: "flagged", label: "Show flagged apps", count: flaggedWithFilter });
    }
  }

  if (suggestions.length === 0) {
    const btn = document.createElement("button");
    btn.className = "btn btn-primary";
    btn.textContent = "Reset all filters";
    btn.onclick = clearAll;
    container.appendChild(btn);
    return;
  }

  suggestions.forEach((s) => {
    const btn = document.createElement("button");
    btn.className = "btn btn-secondary";
    btn.textContent = `Clear "${s.label}" -> ${s.count} match`;
    btn.onclick = () => {
      if (s.key === "flagged") {
        showFlagged = true;
        document.getElementById("toggleFlaggedBtn").classList.add("active");
      } else if (s.key === "price") {
        appliedFilters.minPrice = "";
        appliedFilters.maxPrice = "";
        draftFilters = cloneFilters(appliedFilters);
      } else {
        appliedFilters[s.key] = [];
        draftFilters = cloneFilters(appliedFilters);
      }
      refreshFilterUI();
      render();
    };
    container.appendChild(btn);
  });
}

function render() {
  const matched = allProperties.filter((p) => matchesFilters(p, appliedFilters));
  matched.sort((a, b) => {
    const va = getNumericMetric(a, sortKey, appliedFilters);
    const vb = getNumericMetric(b, sortKey, appliedFilters);
    return sortDir === "asc" ? va - vb : vb - va;
  });

  renderSummaryAndEstimator(matched);

  const tbody = document.getElementById("tableBody");
  const emptyBox = document.getElementById("emptyState");
  tbody.innerHTML = "";

  if (matched.length === 0) {
    emptyBox.classList.remove("hidden");
    renderEmptyState();
  } else {
    emptyBox.classList.add("hidden");
  }

  matched.forEach((p) => {
    const tr = document.createElement("tr");
    if (p.status === "flagged") tr.className = "is-flagged";

    const fReach = computeFilteredReach(p, appliedFilters);
    const pctOfTotal = ((fReach / p.monthly_users) * 100).toFixed(1);
    const conf = p.provenance.audience.confidence;
    const subParts = [];
    if (p.merge_note) subParts.push("Merged rows");
    else subParts.push("Audience est.");
    subParts.push(conf);

    const metroSegments = metros
      .map(
        (m) =>
          `<span style="width:${p.metro_weights[m]}%;background:${METRO_COLORS[m]}" title="${m}: ${p.metro_weights[m]}%"></span>`
      )
      .join("");

    const langText =
      p.languages.length > 2 ? `${p.languages[0]} +${p.languages.length - 1}` : p.languages.join(", ");

    tr.innerHTML = `
      <td class="col-check"><input type="checkbox" class="row-check" ${shortlist.has(p.id) ? "checked" : ""} /></td>
      <td>
        <div class="prop-name">
          ${p.property_name}
          ${p.merge_note ? '<span class="badge badge-merged">Merged</span>' : ""}
          ${p.cpm_outlier_note ? '<span class="badge badge-warn">Outlier</span>' : ""}
          ${p.status === "flagged" ? '<span class="badge badge-flag">Flagged</span>' : ""}
        </div>
        <div class="prop-sub">${subParts.join(" · ")}</div>
      </td>
      <td>${p.environments.join(", ")}</td>
      <td>${p.media_types.join(", ")}</td>
      <td class="reach-cell">
        <div class="reach-nums">
          <strong>${formatUsers(fReach)}</strong>
          <span>${pctOfTotal}% of ${formatUsers(p.monthly_users)}</span>
        </div>
        <div class="stacked-bar">${metroSegments}</div>
      </td>
      <td class="num">₹${p.cpm_inr}</td>
      <td class="num">₹${p.floor_cpm_inr}</td>
      <td class="num">${p.gender.Female}%</td>
      <td class="num">${p.age["25-34"]}%</td>
      <td>${langText}</td>
    `;

    const cb = tr.querySelector(".row-check");
    cb.addEventListener("click", (e) => {
      e.stopPropagation();
      if (cb.checked) shortlist.add(p.id);
      else shortlist.delete(p.id);
      renderSummaryAndEstimator(matched);
    });

    tr.addEventListener("click", () => openDrawer(p));
    tbody.appendChild(tr);
  });

  document.getElementById("footerCount").textContent =
    `${matched.length} ${matched.length === 1 ? "property" : "properties"} shown`;
  document.getElementById("selectAllCheckbox").checked =
    matched.length > 0 && matched.every((p) => shortlist.has(p.id));
  document.getElementById("sortSelect").value = `${sortKey}:${sortDir}`;

  if (openPropertyId) {
    const found = allProperties.find((x) => x.id === openPropertyId);
    if (found) openDrawer(found);
  }
}

function allocateCounts(total, sharesObj, orderKeys) {
  const counts = {};
  let used = 0;
  let maxKey = orderKeys[0];
  orderKeys.forEach((k) => {
    if ((sharesObj[k] || 0) > (sharesObj[maxKey] || 0)) maxKey = k;
    const val = Math.round((total * (sharesObj[k] || 0)) / 100);
    counts[k] = val;
    used += val;
  });
  counts[maxKey] += total - used;
  return counts;
}

function renderSplitBars(containerId, total, sharesObj, keys, labelMap = null, colorMap = null) {
  const counts = allocateCounts(total, sharesObj, keys);
  document.getElementById(containerId).innerHTML = keys
    .map((k) => {
      const pct = sharesObj[k] || 0;
      const lbl = labelMap ? labelMap[k] : k;
      const color = colorMap ? colorMap[k] : "#2563eb";
      return `
        <div class="split-row">
          <span>${lbl}</span>
          <div class="split-bar-track">
            <div class="split-bar-fill" style="width:${pct}%;background:${color}"></div>
          </div>
          <span class="split-val">${formatUsers(counts[k])} · ${pct}%</span>
        </div>
      `;
    })
    .join("");
}

function openDrawer(p) {
  openPropertyId = p.id;
  const fReach = computeFilteredReach(p, appliedFilters);
  const metroTotal = Math.round((p.monthly_users * p.metro_share_pct) / 100);

  document.getElementById("drawerTitle").textContent = p.property_name;
  document.getElementById("drawerMeta").textContent =
    `${p.platforms.join(", ")} · ${p.environments.join(", ")} · ${p.media_types.join(", ")}`;

  const alerts = [];
  if (p.status === "flagged") {
    alerts.push(`<div class="alert-box alert-flag"><strong>Flagged:</strong> ${p.flag_reason}</div>`);
  }
  if (p.merge_note) {
    alerts.push(`<div class="alert-box alert-warn"><strong>Deduplicated:</strong> ${p.merge_note}</div>`);
  }
  if (p.cpm_outlier_note) {
    alerts.push(`<div class="alert-box alert-warn"><strong>Pricing note:</strong> ${p.cpm_outlier_note}</div>`);
  }
  document.getElementById("drawerAlerts").innerHTML = alerts.join("");

  document.getElementById("drawerFilteredReach").textContent = formatUsers(fReach);
  document.getElementById("drawerFilteredNote").textContent =
    `${((fReach / p.monthly_users) * 100).toFixed(1)}% of total India reach`;
  document.getElementById("drawerTotalReach").textContent = formatUsers(p.monthly_users);
  document.getElementById("drawerPricingNote").textContent =
    `CPM ₹${p.cpm_inr} · Floor ₹${p.floor_cpm_inr}`;

  document.getElementById("drawerMetroBadge").textContent =
    `${p.metro_share_pct}% in Top 8 metros · ${p.provenance.metro_reach.confidence}`;
  renderSplitBars("drawerMetroBars", metroTotal, p.metro_weights, metros, null, METRO_COLORS);

  document.getElementById("genderBaseNote").textContent = `(of ${formatUsers(fReach)})`;
  document.getElementById("drawerGenderBadge").textContent =
    `${p.provenance.audience.status} · ${p.provenance.audience.confidence}`;
  renderSplitBars("drawerGenderBars", fReach, p.gender, ["Male", "Female", "Unknown"]);

  document.getElementById("ageBaseNote").textContent = `(of ${formatUsers(fReach)})`;
  document.getElementById("drawerAgeBadge").textContent =
    `${p.provenance.audience.status} · ${p.provenance.audience.confidence}`;
  renderSplitBars("drawerAgeBars", fReach, p.age, ["18-24", "25-34", "35-44", "45-54", "55+"]);

  document.getElementById("drawerIncomeBadge").textContent =
    `${p.provenance.income.status} · ${p.provenance.income.confidence}`;
  renderSplitBars(
    "drawerIncomeBars",
    fReach,
    p.income,
    ["Premium", "Upper-Middle", "Middle", "Lower-Middle", "Value"],
    INCOME_LABELS
  );

  document.getElementById("drawerAffinities").innerHTML = p.affinities
    .map((a) => `<span class="tag-chip">${a}</span>`)
    .join("");

  document.getElementById("drawerGeoLang").textContent =
    `Categories: ${p.categories.join(", ")} | Geography: ${p.geography.join(", ")} | Languages (${p.languages.length}): ${p.languages.join(", ")}`;

  const methodEntries = [
    ["Platforms, Category & Affinities", { status: "Estimated", method: "Matched to official app store/site genre and audience profile", confidence: p.provenance.audience.confidence }],
    ["Languages", p.provenance.languages],
    ["Gender & Age", p.provenance.audience],
    ["Household Income", p.provenance.income],
    ["Metro Reach", p.provenance.metro_reach],
    ["Pricing & Floor", p.provenance.pricing],
  ];
  document.getElementById("drawerMethods").innerHTML = methodEntries
    .map(
      ([name, info]) =>
        `<li><strong>${name}:</strong> ${info.status} — ${info.method} (<strong>${info.confidence}</strong> confidence)</li>`
    )
    .join("");

  document.getElementById("drawerBackdrop").classList.remove("hidden");
  document.getElementById("detailDrawer").classList.remove("hidden");
}

function closeDrawer() {
  openPropertyId = null;
  document.getElementById("drawerBackdrop").classList.add("hidden");
  document.getElementById("detailDrawer").classList.add("hidden");
}

function clearAll() {
  draftFilters = emptyFilters();
  appliedFilters = emptyFilters();
  refreshFilterUI();
  render();
}

function parseBrief(text) {
  const t = text.toLowerCase();
  const next = emptyFilters();

  if (t.includes("video")) next.media_types.push("Video");
  if (t.includes("display") || t.includes("banner")) next.media_types.push("Display");
  if (t.includes("premium") || t.includes("ott") || t.includes("ctv")) {
    if (t.includes("ott") || t.includes("premium video")) next.environments.push("OTT");
    if (t.includes("ctv") || t.includes("tv") || t.includes("premium video")) next.environments.push("CTV");
    if (t.includes("app")) next.environments.push("App");
  }
  if (t.includes("web")) next.environments.push("Web/mWeb");
  if (t.includes("metro")) next.geography.push("Top 8 metros");
  if (t.includes("women") || t.includes("female")) next.gender.push("Female");
  if (t.includes("men") && !t.includes("women")) next.gender.push("Male");
  if (t.includes("25-34") || t.includes("25–34")) next.age.push("25-34");
  if (t.includes("18-24") || t.includes("18–24")) next.age.push("18-24");

  ["hindi", "english", "tamil", "telugu", "kannada", "malayalam", "bengali", "marathi", "gujarati", "punjabi", "odia"].forEach(
    (lang) => {
      if (t.includes(lang)) next.languages.push(lang[0].toUpperCase() + lang.slice(1));
    }
  );
  ["news", "sports", "cricket", "entertainment", "finance", "education", "kids", "music"].forEach((cat) => {
    if (t.includes(cat)) {
      const mapped = cat === "cricket" ? "Sports" : cat[0].toUpperCase() + cat.slice(1);
      if (!next.categories.includes(mapped)) next.categories.push(mapped);
    }
  });

  const cpmMatch = t.match(/(?:under|below|max|<=)\s*₹?\s*(\d+)/);
  if (cpmMatch) {
    next.priceMode = t.includes("floor") ? "floor_cpm_inr" : "cpm_inr";
    next.maxPrice = cpmMatch[1];
  }

  draftFilters = cloneFilters(next);
  appliedFilters = cloneFilters(next);
  refreshFilterUI();
  render();
}

function exportCsv() {
  const matched = allProperties.filter((p) => matchesFilters(p, appliedFilters));
  const shortlisted = matched.filter((p) => shortlist.has(p.id));
  const rows = shortlisted.length > 0 ? shortlisted : matched;

  const header = ["property_name", "status", "environments", "media_types", "languages", "cpm_inr", "floor_cpm_inr", "filtered_reach", "total_india_mau"];
  const lines = [header.join(",")];
  rows.forEach((p) => {
    lines.push(
      [
        `"${p.property_name}"`,
        p.status,
        `"${p.environments.join("; ")}"`,
        `"${p.media_types.join("; ")}"`,
        `"${p.languages.join("; ")}"`,
        p.cpm_inr,
        p.floor_cpm_inr,
        computeFilteredReach(p, appliedFilters),
        p.monthly_users,
      ].join(",")
    );
  });

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "spendoptix_shortlist.csv";
  a.click();
}

async function init() {
  let payload = window.INVENTORY_DATA;
  if (!payload) {
    const res = await fetch("data.json");
    payload = await res.json();
  }
  metros = payload.metros;
  allProperties = payload.properties;

  buildFilterDropdowns();
  renderMetroLegend();
  refreshFilterUI();
  render();

  document.getElementById("applyBtn").addEventListener("click", () => {
    appliedFilters = cloneFilters(draftFilters);
    refreshFilterUI();
    render();
  });

  document.getElementById("clearAllBtn").addEventListener("click", clearAll);

  document.getElementById("toggleFlaggedBtn").addEventListener("click", (e) => {
    showFlagged = !showFlagged;
    e.currentTarget.classList.toggle("active", showFlagged);
    e.currentTarget.textContent = showFlagged ? "Hide flagged (5)" : "Show flagged (5)";
    render();
  });

  document.getElementById("sortSelect").addEventListener("change", (e) => {
    const [k, d] = e.target.value.split(":");
    sortKey = k;
    sortDir = d;
    render();
  });

  document.querySelectorAll("th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const k = th.dataset.sort;
      if (sortKey === k) sortDir = sortDir === "desc" ? "asc" : "desc";
      else {
        sortKey = k;
        sortDir = k.includes("cpm") ? "asc" : "desc";
      }
      render();
    });
  });

  document.getElementById("selectAllCheckbox").addEventListener("change", (e) => {
    const matched = allProperties.filter((p) => matchesFilters(p, appliedFilters));
    if (e.target.checked) matched.forEach((p) => shortlist.add(p.id));
    else matched.forEach((p) => shortlist.delete(p.id));
    render();
  });

  document.getElementById("budgetInput").addEventListener("input", () => {
    const matched = allProperties.filter((p) => matchesFilters(p, appliedFilters));
    renderSummaryAndEstimator(matched);
  });

  document.getElementById("parseBriefBtn").addEventListener("click", () => {
    parseBrief(document.getElementById("briefInput").value);
  });

  document.getElementById("loadTestBriefBtn").addEventListener("click", () => {
    const testText = "Reach women 25-34 in metros, Hindi and English, on premium video, under ₹250 CPM";
    document.getElementById("briefInput").value = testText;
    parseBrief(testText);
  });

  document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);
  document.getElementById("closeDrawerBtn").addEventListener("click", closeDrawer);
  document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);
}

init();
