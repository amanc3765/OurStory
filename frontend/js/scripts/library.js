/**
 * Video Scripts Library View:
 * Hero stats, Era filter strip, Status pills, Series & Sort selectors,
 * Cards vs Compact List rendering, plus shared Copy / Export .md helpers.
 */

import {
  buildEraDot,
  DEFAULT_ACCENT,
  el,
  safeAccent,
  showToast,
} from "../shared/dom.js";
import { iconCopy, iconDownload, iconTrash } from "../shared/icons.js";
import {
  countWords,
  formatRuntime,
  getAllSeries,
  getFilteredScripts,
  getPeriodInfo,
  getStatusInfo,
  groupScriptsByPeriod,
  SCRIPT_PERIODS,
  SCRIPT_STATUSES,
  scriptsState,
} from "./state.js";

function buildFullMarkdown(script) {
  const epPrefix =
    script.episode_number !== null && script.episode_number !== undefined
      ? `Video ${script.episode_number}: `
      : "";
  const spanSuffix = script.date_span ? ` (${script.date_span})` : "";
  const heading = `### ${epPrefix}${script.title}${spanSuffix}`;
  const body = (script.content || "").trim();
  return body ? `${heading}\n\n${body}\n` : `${heading}\n`;
}

export async function copyScriptText(script) {
  try {
    await navigator.clipboard.writeText(buildFullMarkdown(script));
    showToast(`Copied "${script.title}" to clipboard.`, "success");
  } catch {
    showToast("Could not access clipboard.", "error");
  }
}

export function exportScriptAsMarkdown(script) {
  const epPad =
    script.episode_number !== null && script.episode_number !== undefined
      ? `ep-${String(script.episode_number).padStart(2, "0")}-`
      : "";
  const slug = script.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  const fileName = `${epPad}${slug || "video-script"}.md`;

  const blob = new Blob([buildFullMarkdown(script)], {
    type: "text/markdown;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${fileName}`, "success");
}

function formatUpdatedDate(rawDate) {
  if (!rawDate) return "";
  const iso = rawDate.includes("T") ? rawDate : `${rawDate.replace(" ", "T")}Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function buildStatusBadge(statusId) {
  const info = getStatusInfo(statusId);
  return el(
    "span",
    `script-status-badge script-status-badge--${info.id}`,
    info.label
  );
}

export function renderScriptsStats(els) {
  const total = scriptsState.scripts.length;
  const readyOrDone = scriptsState.scripts.filter((s) =>
    ["ready", "filmed", "published"].includes(s.status)
  ).length;
  const totalWords = scriptsState.scripts.reduce(
    (sum, s) => sum + countWords(s.content),
    0
  );

  const stats = [
    { value: total, label: "Scripts" },
    { value: readyOrDone, label: "Ready+" },
    { value: totalWords.toLocaleString("en-IN"), label: "Words" },
    { value: formatRuntime(totalWords), label: "Spoken" },
  ];

  els.heroStats.replaceChildren(
    ...stats.map(({ value, label }) => {
      const wrap = el("div", "stat-item");
      wrap.append(el("span", "stat-value", value), el("span", "stat-label", label));
      return wrap;
    })
  );
  els.tabCount.textContent = String(total);
}

function buildPeriodButton({ id, label, count, span, accent, active }) {
  const btn = el("button", `period-btn${active ? " is-active" : ""}`);
  btn.type = "button";
  btn.dataset.scriptPeriod = id;
  btn.style.setProperty("--period-accent", safeAccent(accent));

  const top = el("span", "period-top");
  top.append(el("span", "period-name", label), el("span", "period-count", count));
  btn.append(top, el("span", "period-span", span));
  return btn;
}

export function renderScriptsPeriodFilters(els) {
  const counts = new Map();
  for (const s of scriptsState.scripts) {
    counts.set(s.period, (counts.get(s.period) || 0) + 1);
  }

  const buttons = [
    buildPeriodButton({
      id: "all",
      label: "All Periods",
      count: scriptsState.scripts.length,
      span: "All 4 historical parts",
      accent: DEFAULT_ACCENT,
      active: scriptsState.period === "all",
    }),
    ...SCRIPT_PERIODS.map((p) =>
      buildPeriodButton({
        id: p.id,
        label: p.label,
        count: counts.get(p.id) || 0,
        span: p.span,
        accent: p.accent,
        active: scriptsState.period === p.id,
      })
    ),
  ];

  els.periodFilters.replaceChildren(...buttons);

  if (scriptsState.period === "all") {
    els.periodSummary.textContent =
      "Grouped chronologically across Ancient, Medieval, Modern, and Post-Modern India";
  } else {
    const info = getPeriodInfo(scriptsState.period);
    els.periodSummary.textContent = info.summary || info.span;
  }
}

export function renderScriptsStatusAndSeries(els) {
  const counts = new Map();
  for (const s of scriptsState.scripts) {
    counts.set(s.status, (counts.get(s.status) || 0) + 1);
  }

  const allBtn = el(
    "button",
    `filter-pill${scriptsState.status === "all" ? " is-active" : ""}`,
    "All Statuses"
  );
  allBtn.type = "button";
  allBtn.dataset.scriptStatus = "all";

  const statusBtns = SCRIPT_STATUSES.map((st) => {
    const btn = el(
      "button",
      `filter-pill${scriptsState.status === st.id ? " is-active" : ""}`
    );
    btn.type = "button";
    btn.dataset.scriptStatus = st.id;
    btn.append(
      el("span", "", st.label),
      el("span", "filter-pill-count", counts.get(st.id) || 0)
    );
    return btn;
  });
  els.statusFilters.replaceChildren(allBtn, ...statusBtns);

  // Sync Series dropdown
  const allSeries = getAllSeries();
  if (scriptsState.series !== "all" && !allSeries.includes(scriptsState.series)) {
    scriptsState.series = "all";
  }
  const opts = [el("option", "", "All Series")];
  opts[0].value = "all";
  for (const name of allSeries) {
    const opt = el("option", "", name);
    opt.value = name;
    opts.push(opt);
  }
  els.seriesSelect.replaceChildren(...opts);
  els.seriesSelect.value = scriptsState.series;

  els.layoutCardsBtn.classList.toggle("is-active", scriptsState.layoutMode === "cards");
  els.layoutListBtn.classList.toggle("is-active", scriptsState.layoutMode === "list");
}

function renderStatusBar(els, filteredCount) {
  const total = scriptsState.scripts.length;
  els.resultsCount.textContent =
    total === 0
      ? "No video scripts created yet"
      : filteredCount === total
        ? `Showing all ${total} ${total === 1 ? "video script" : "video scripts"}`
        : `Showing ${filteredCount} of ${total} video scripts`;

  const chips = [];
  if (scriptsState.period !== "all") {
    chips.push({
      kind: "period",
      label: `Era: ${getPeriodInfo(scriptsState.period).label}`,
    });
  }
  if (scriptsState.status !== "all") {
    chips.push({
      kind: "status",
      label: `Status: ${getStatusInfo(scriptsState.status).label}`,
    });
  }
  if (scriptsState.series !== "all") {
    chips.push({ kind: "series", label: `Series: ${scriptsState.series}` });
  }
  if (scriptsState.query.trim()) {
    chips.push({ kind: "query", label: `Search: "${scriptsState.query.trim()}"` });
  }

  els.activeChips.replaceChildren(
    ...chips.map((chip) => {
      const span = el("span", "active-chip");
      const btn = el("button", "", "\u00d7");
      btn.type = "button";
      btn.dataset.removeScriptFilter = chip.kind;
      btn.setAttribute("aria-label", `Remove ${chip.label}`);
      span.append(el("span", "", chip.label), btn);
      return span;
    })
  );
  els.clearFiltersBtn.hidden = chips.length === 0;
}

function buildQuickActions(script) {
  const wrap = el("div", "script-card-actions");

  const copyBtn = el("button", "btn btn-ghost btn-icon btn-sm");
  copyBtn.type = "button";
  copyBtn.dataset.copyScript = String(script.id);
  copyBtn.title = "Copy script text";
  copyBtn.setAttribute("aria-label", `Copy script ${script.title}`);
  copyBtn.append(iconCopy(13));

  const expBtn = el("button", "btn btn-ghost btn-icon btn-sm");
  expBtn.type = "button";
  expBtn.dataset.exportScript = String(script.id);
  expBtn.title = "Export Markdown (.md)";
  expBtn.setAttribute("aria-label", `Export script ${script.title}`);
  expBtn.append(iconDownload(13));

  const delBtn = el("button", "btn btn-danger btn-icon btn-sm");
  delBtn.type = "button";
  delBtn.dataset.deleteScript = String(script.id);
  delBtn.title = "Delete script";
  delBtn.setAttribute("aria-label", `Delete script ${script.title}`);
  delBtn.append(iconTrash(13));

  wrap.append(copyBtn, expBtn, delBtn);
  return wrap;
}

function buildScriptCard(script) {
  const periodInfo = getPeriodInfo(script.period);
  const words = countWords(script.content);

  const card = el("article", "script-card");
  card.dataset.openScript = String(script.id);
  card.style.setProperty("--era-color", safeAccent(periodInfo.accent));
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `Open video script: ${script.title}`);

  const top = el("div", "script-card-top");
  const badges = el("div", "script-card-badges");
  if (script.episode_number !== null && script.episode_number !== undefined) {
    badges.append(
      el("span", "script-ep-badge", `EP ${String(script.episode_number).padStart(2, "0")}`)
    );
  }
  const eraSpan = el("span", "script-era-pill");
  eraSpan.style.setProperty("--era-color", safeAccent(periodInfo.accent));
  eraSpan.append(buildEraDot(), el("span", "", periodInfo.label));
  badges.append(eraSpan);

  top.append(badges, buildStatusBadge(script.status));

  const title = el("h2", "script-card-title", script.title);

  const subParts = [script.series, script.date_span].filter(Boolean);
  const sub = el("p", "script-card-sub", subParts.join(" \u00b7 ") || "Standalone Video");

  const previewText =
    script.summary ||
    (script.content || "").replace(/[*#>_`]/g, "").trim().slice(0, 200) ||
    "Empty draft — click to start writing this episode script.";
  const summary = el("p", "script-card-summary", previewText);

  const footer = el("div", "script-card-footer");
  const metrics = el(
    "span",
    "script-metrics",
    `${words.toLocaleString("en-IN")} words \u00b7 ${formatRuntime(words)}`
  );
  footer.append(metrics, buildQuickActions(script));

  card.append(top, title, sub, summary, footer);
  return card;
}

function buildCompactTable(filtered) {
  const card = el("div", "scripts-table-card");
  const wrap = el("div", "nm-table-wrap");
  const table = el("table", "scripts-table");

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  ["Ep", "Title", "Series & Era", "Status", "Length", "Updated", "Actions"].forEach(
    (label, idx) => {
      const th = el("th", idx === 6 ? "nm-col-right" : "", label);
      headRow.append(th);
    }
  );
  thead.append(headRow);

  const tbody = document.createElement("tbody");
  for (const script of filtered) {
    const periodInfo = getPeriodInfo(script.period);
    const words = countWords(script.content);

    const tr = el("tr", "script-list-row");
    tr.dataset.openScript = String(script.id);

    const epTd = document.createElement("td");
    if (script.episode_number !== null && script.episode_number !== undefined) {
      epTd.append(
        el("span", "script-ep-badge", `EP ${String(script.episode_number).padStart(2, "0")}`)
      );
    } else {
      epTd.append(el("span", "script-metrics", "—"));
    }

    const titleTd = document.createElement("td");
    titleTd.append(el("span", "script-list-title", script.title));
    if (script.date_span) {
      titleTd.append(el("span", "script-list-datespan", script.date_span));
    }

    const metaTd = document.createElement("td");
    const eraPill = el("span", "script-era-pill");
    eraPill.style.setProperty("--era-color", safeAccent(periodInfo.accent));
    eraPill.append(
      buildEraDot(),
      el("span", "", script.series ? `${script.series} · ${periodInfo.label}` : periodInfo.label)
    );
    metaTd.append(eraPill);

    const statusTd = document.createElement("td");
    statusTd.append(buildStatusBadge(script.status));

    const lenTd = el(
      "td",
      "script-metrics",
      `${words.toLocaleString("en-IN")}w · ${formatRuntime(words)}`
    );

    const dateTd = el("td", "script-metrics", formatUpdatedDate(script.updated_at));

    const actTd = el("td", "nm-col-right");
    actTd.append(buildQuickActions(script));

    tr.append(epTd, titleTd, metaTd, statusTd, lenTd, dateTd, actTd);
    tbody.append(tr);
  }

  table.append(thead, tbody);
  wrap.append(table);
  card.append(wrap);
  return card;
}

function buildPeriodSection({ period, items }) {
  const section = el("section", "script-period-section");
  section.style.setProperty("--era-color", safeAccent(period.accent));

  const header = el("div", "script-period-header");
  const headingWrap = el("div", "byte-section-heading");

  const kicker = el("span", "byte-section-kicker");
  kicker.append(buildEraDot(), el("span", "", `${period.part} \u00b7 Time Period`));
  headingWrap.append(kicker, el("h2", "byte-section-title", period.label));

  const right = el("div", "script-period-header-right");
  const totalWords = items.reduce((sum, s) => sum + countWords(s.content), 0);
  const countLabel = `${items.length} ${items.length === 1 ? "script" : "scripts"}`;
  const metaParts = [period.span, countLabel];
  if (totalWords > 0) metaParts.push(formatRuntime(totalWords));
  right.append(el("span", "byte-section-meta", metaParts.join(" \u00b7 ")));

  const addInPeriodBtn = el("button", "btn btn-soft btn-sm", `+ ${period.label} Script`);
  addInPeriodBtn.type = "button";
  addInPeriodBtn.dataset.addPeriodScript = period.id;
  right.append(addInPeriodBtn);

  header.append(headingWrap, right);
  section.append(header);

  if (items.length === 0) {
    const emptySlot = el("div", "script-period-empty");
    emptySlot.append(
      el("span", "", `No ${period.label} video scripts yet. ${period.summary}`)
    );
    section.append(emptySlot);
    return section;
  }

  if (scriptsState.layoutMode === "list") {
    section.append(buildCompactTable(items));
  } else {
    const grid = el("div", "scripts-grid");
    grid.append(...items.map(buildScriptCard));
    section.append(grid);
  }

  return section;
}

export function renderScriptsLibrary(els) {
  renderScriptsStats(els);
  renderScriptsPeriodFilters(els);
  renderScriptsStatusAndSeries(els);

  const filtered = getFilteredScripts();
  renderStatusBar(els, filtered.length);

  const groups = groupScriptsByPeriod(filtered);

  if (groups.length === 0) {
    els.listContainer.replaceChildren();
    els.emptyState.hidden = false;
    els.emptyTitle.textContent = "No matching scripts";
    els.emptyDesc.textContent =
      "Try clearing your period, status, series, or search filter.";
    els.emptyBtn.textContent = "Reset filters";
    els.emptyBtn.dataset.emptyMode = "reset";
    return;
  }

  els.emptyState.hidden = true;
  const wrap = el("div", "scripts-grouped-wrap");
  groups.forEach((group, idx) => {
    if (idx > 0) {
      wrap.append(el("hr", "byte-section-divider"));
    }
    wrap.append(buildPeriodSection(group));
  });
  els.listContainer.replaceChildren(wrap);
}
