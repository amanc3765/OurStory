/**
 * Rendering for Bytes hero stats, period timeline strip, sub-period/theme pills,
 * 3-pill builder, and active filter status bar. Reused from Sutra.
 */

import { buildEraDot, DEFAULT_ACCENT, el, safeAccent } from "../shared/dom.js";
import {
  bytesState,
  getAllSubPeriods,
  getAllThemes,
  getPeriodMeta,
} from "./state.js";

const SUBPERIOD_COLLAPSE_LIMIT = 10;

export function buildThreePills(item, periodMeta, variant) {
  const isCard = variant === "card";
  const base = isCard ? "tag-mini" : "filter-pill";
  const accent = safeAccent(periodMeta.accent);
  const pills = [];

  const periodPill = el("button", `${base} ${base}--period`);
  periodPill.type = "button";
  periodPill.style.setProperty("--era-color", accent);
  periodPill.dataset[isCard ? "cardPeriod" : "jumpPeriod"] = item.period;
  periodPill.title = `Filter by period: ${periodMeta.label}`;
  periodPill.append(buildEraDot(), el("span", "", periodMeta.label));
  pills.push(periodPill);

  if (item.subPeriod) {
    const subPill = el("button", `${base} ${base}--subperiod`, item.subPeriod);
    subPill.type = "button";
    subPill.dataset[isCard ? "cardSubperiod" : "jumpSubperiod"] = item.subPeriod;
    subPill.title = `Filter by sub-period: ${item.subPeriod}`;
    pills.push(subPill);
  }

  if (item.theme) {
    const themePill = el("button", `${base} ${base}--theme`, item.theme);
    themePill.type = "button";
    themePill.dataset[isCard ? "cardTheme" : "jumpTheme"] = item.theme;
    themePill.title = `Filter by theme: ${item.theme}`;
    pills.push(themePill);
  }

  return pills;
}

export function renderBytesStats(els) {
  const stats = [
    { value: bytesState.bytes.length, label: "Bytes" },
    { value: (bytesState.meta.periods || []).length, label: "Periods" },
    { value: getAllSubPeriods().length, label: "Sub-Periods" },
    { value: getAllThemes().length, label: "Themes" },
  ];

  const nodes = stats.map(({ value, label }) => {
    const wrap = el("div", "stat-item");
    wrap.append(el("span", "stat-value", value), el("span", "stat-label", label));
    return wrap;
  });
  els.heroStats.replaceChildren(...nodes);
  els.tabCount.textContent = String(bytesState.bytes.length);
}

function buildPeriodButton({ id, label, count, span, accent, active }) {
  const btn = el("button", `period-btn${active ? " is-active" : ""}`);
  btn.type = "button";
  btn.dataset.period = id;
  btn.style.setProperty("--period-accent", safeAccent(accent));

  const top = el("span", "period-top");
  top.append(el("span", "period-name", label), el("span", "period-count", count));
  btn.append(top, el("span", "period-span", span));
  return btn;
}

export function renderPeriodFilters(els) {
  const counts = new Map();
  for (const item of bytesState.bytes) {
    counts.set(item.period, (counts.get(item.period) || 0) + 1);
  }

  const buttons = [
    buildPeriodButton({
      id: "all",
      label: "All Periods",
      count: bytesState.bytes.length,
      span: "~3300 BCE – Present",
      accent: DEFAULT_ACCENT,
      active: bytesState.period === "all",
    }),
    ...(bytesState.meta.periods || []).map((period) =>
      buildPeriodButton({
        id: period.id,
        label: period.label,
        count: counts.get(period.id) || 0,
        span: period.span,
        accent: period.accent,
        active: bytesState.period === period.id,
      })
    ),
  ];

  els.periodFilters.replaceChildren(...buttons);

  if (bytesState.period === "all") {
    els.periodSummary.textContent = "Explore across all four arcs of Indian history";
  } else {
    const activePeriod = getPeriodMeta(bytesState.period);
    els.periodSummary.textContent = activePeriod.summary || activePeriod.span;
  }
}

export function renderSubPeriodFilters(els) {
  const subPeriods = getAllSubPeriods(bytesState.period);
  const source =
    bytesState.period === "all"
      ? bytesState.bytes
      : bytesState.bytes.filter((b) => b.period === bytesState.period);

  const counts = new Map();
  for (const item of source) {
    if (item.subPeriod) {
      counts.set(item.subPeriod, (counts.get(item.subPeriod) || 0) + 1);
    }
  }

  const allBtn = el(
    "button",
    `filter-pill${bytesState.subPeriod === "all" ? " is-active" : ""}`,
    "All Sub-Periods"
  );
  allBtn.type = "button";
  allBtn.dataset.subperiod = "all";

  const subBtns = subPeriods.map((sub) => {
    const btn = el(
      "button",
      `filter-pill${bytesState.subPeriod === sub ? " is-active" : ""}`
    );
    btn.type = "button";
    btn.dataset.subperiod = sub;
    btn.append(el("span", "", sub), el("span", "filter-pill-count", counts.get(sub) || 0));
    return btn;
  });

  els.subPeriodFilters.replaceChildren(allBtn, ...subBtns);
  els.subPeriodFilters.classList.toggle("is-expanded", bytesState.subPeriodsExpanded);

  const hasOverflow = subPeriods.length > SUBPERIOD_COLLAPSE_LIMIT;
  els.toggleSubPeriodsBtn.hidden = !hasOverflow;
  els.toggleSubPeriodsBtn.textContent = bytesState.subPeriodsExpanded
    ? "Show fewer"
    : `Show all (${subPeriods.length})`;
  els.toggleSubPeriodsBtn.setAttribute(
    "aria-expanded",
    String(bytesState.subPeriodsExpanded)
  );
}

export function renderThemeFilters(els) {
  const themes = getAllThemes();
  const counts = new Map();
  for (const item of bytesState.bytes) {
    if (item.theme) {
      counts.set(item.theme, (counts.get(item.theme) || 0) + 1);
    }
  }

  const allBtn = el(
    "button",
    `filter-pill${bytesState.theme === "all" ? " is-active" : ""}`,
    "All Themes"
  );
  allBtn.type = "button";
  allBtn.dataset.theme = "all";

  const themeBtns = themes.map((theme) => {
    const btn = el(
      "button",
      `filter-pill${bytesState.theme === theme ? " is-active" : ""}`
    );
    btn.type = "button";
    btn.dataset.theme = theme;
    btn.append(
      el("span", "", theme),
      el("span", "filter-pill-count", counts.get(theme) || 0)
    );
    return btn;
  });

  els.themeFilters.replaceChildren(allBtn, ...themeBtns);
}

export function renderActiveStatus(els, filteredCount) {
  const total = bytesState.bytes.length;
  els.resultsCount.textContent =
    filteredCount === total
      ? `Showing all ${total} history bytes`
      : `Showing ${filteredCount} of ${total} history bytes`;

  const chips = [];
  if (bytesState.period !== "all") {
    chips.push({
      kind: "period",
      label: `Period: ${getPeriodMeta(bytesState.period).label}`,
    });
  }
  if (bytesState.subPeriod !== "all") {
    chips.push({ kind: "subPeriod", label: `Sub-Period: ${bytesState.subPeriod}` });
  }
  if (bytesState.theme !== "all") {
    chips.push({ kind: "theme", label: `Theme: ${bytesState.theme}` });
  }
  if (bytesState.query.trim()) {
    chips.push({ kind: "query", label: `Search: "${bytesState.query.trim()}"` });
  }

  const chipNodes = chips.map((chip) => {
    const span = el("span", "active-chip");
    const removeBtn = el("button", "", "\u00d7");
    removeBtn.type = "button";
    removeBtn.dataset.removeFilter = chip.kind;
    removeBtn.setAttribute("aria-label", `Remove ${chip.label}`);
    span.append(el("span", "", chip.label), removeBtn);
    return span;
  });

  els.activeChips.replaceChildren(...chipNodes);
  els.clearFiltersBtn.hidden = chips.length === 0;
}
