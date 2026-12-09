/**
 * Bytes application store, precomputed search index, filtering, sorting, and section grouping.
 * Reused and extended from Sutra.
 */

export const bytesState = {
  meta: { periods: [], subPeriods: [], subPeriodMeta: {}, themes: [] },
  bytes: [],
  period: "all",
  subPeriod: "all",
  theme: "all",
  sortMode: "era", // "era" | "theme" | "alpha-asc" | "alpha-desc"
  query: "",
  activeByteId: null,
  editorOpen: false,
  editingByteId: null,
  draftPeriod: "ancient",
  subPeriodsExpanded: false,
};

let periodLookup = new Map();
let searchIndex = new Map();

export function rebuildBytesIndexes() {
  periodLookup = new Map(
    (bytesState.meta?.periods || []).map((period) => [period.id, period])
  );

  searchIndex = new Map();
  for (const item of bytesState.bytes) {
    const periodLabel = getPeriodMeta(item.period).label;
    const haystack = [
      item.question,
      item.explanation,
      item.dateLabel,
      periodLabel,
      item.subPeriod,
      item.theme,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    searchIndex.set(item.id, haystack);
  }
}

export function initBytesStore(payload) {
  bytesState.meta = payload.meta || {
    periods: [],
    subPeriods: [],
    subPeriodMeta: {},
    themes: [],
  };
  bytesState.bytes = Array.isArray(payload.bytes) ? payload.bytes : [];
  rebuildBytesIndexes();
}

export function getPeriodMeta(periodId) {
  return (
    periodLookup.get(periodId) || {
      id: periodId,
      label: periodId,
      span: "",
      accent: "#D49A52",
      summary: "",
      groupBySubPeriod: false,
    }
  );
}

export function getSubPeriodMeta(subPeriodName) {
  return bytesState.meta?.subPeriodMeta?.[subPeriodName] || null;
}

export function getAllSubPeriods(periodFilter = "all") {
  const configured = bytesState.meta?.subPeriods || [];
  const source =
    periodFilter === "all"
      ? bytesState.bytes
      : bytesState.bytes.filter((b) => b.period === periodFilter);
  const present = new Set(source.map((b) => b.subPeriod).filter(Boolean));

  if (periodFilter === "all") {
    return [...new Set([...configured, ...present])];
  }

  const ordered = configured.filter((sp) => present.has(sp));
  const extras = [...present].filter((sp) => !configured.includes(sp));
  return [...ordered, ...extras];
}

export function getAllThemes() {
  const configured = bytesState.meta?.themes || [];
  const discovered = bytesState.bytes.map((b) => b.theme).filter(Boolean);
  return [...new Set([...configured, ...discovered])];
}

export function getFilteredBytes() {
  const q = bytesState.query.trim().toLowerCase();
  const filtered = bytesState.bytes.filter((item) => {
    if (bytesState.period !== "all" && item.period !== bytesState.period) return false;
    if (bytesState.subPeriod !== "all" && item.subPeriod !== bytesState.subPeriod) {
      return false;
    }
    if (bytesState.theme !== "all" && item.theme !== bytesState.theme) return false;
    if (!q) return true;
    return (searchIndex.get(item.id) || "").includes(q);
  });

  if (bytesState.sortMode === "alpha-asc") {
    return [...filtered].sort((a, b) => a.question.localeCompare(b.question));
  }
  if (bytesState.sortMode === "alpha-desc") {
    return [...filtered].sort((a, b) => b.question.localeCompare(a.question));
  }
  return filtered;
}

export function groupItemsByTheme(items) {
  const buckets = new Map();
  for (const item of items) {
    const key = item.theme || "Other";
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }

  const configured = bytesState.meta?.themes || [];
  const orderedKeys = [
    ...configured.filter((key) => buckets.has(key)),
    ...[...buckets.keys()].filter((key) => !configured.includes(key)),
  ];

  return orderedKeys.map((theme) => ({
    theme,
    items: buckets.get(theme),
  }));
}

function makeSection(kicker, title, span, accent, items, includeThemeSubgroups = true) {
  if (!includeThemeSubgroups) {
    return { kicker, title, span, accent, themeGroups: null, items };
  }
  const themeGroups = groupItemsByTheme(items);
  return {
    kicker,
    title,
    span,
    accent,
    themeGroups,
    items: themeGroups.flatMap((group) => group.items),
  };
}

function groupPeriodBySubPeriod(periodMeta, items) {
  const buckets = new Map();
  for (const item of items) {
    const key = item.subPeriod || "Other";
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }

  const configured = bytesState.meta?.subPeriods || [];
  const orderedKeys = [
    ...configured.filter((key) => buckets.has(key)),
    ...[...buckets.keys()].filter((key) => !configured.includes(key)),
  ];

  return orderedKeys.map((key) => {
    const info = getSubPeriodMeta(key);
    const kicker = info?.major
      ? `${periodMeta.label} \u00b7 Major Era`
      : periodMeta.label;
    return makeSection(
      kicker,
      key,
      info?.span || "",
      periodMeta.accent,
      buckets.get(key),
      true
    );
  });
}

export function buildGroupedSections(filtered) {
  if (bytesState.sortMode === "alpha-asc" || bytesState.sortMode === "alpha-desc") {
    return null;
  }

  if (bytesState.sortMode === "theme") {
    const themeGroups = groupItemsByTheme(filtered);
    return themeGroups.map(({ theme, items }) =>
      makeSection("Theme", theme, "", "#D49A52", items, false)
    );
  }

  // Chronological ("era") grouping (from Sutra)
  if (bytesState.period !== "all") {
    const periodMeta = getPeriodMeta(bytesState.period);
    if (periodMeta.groupBySubPeriod) {
      return groupPeriodBySubPeriod(periodMeta, filtered);
    }
    return [
      makeSection(
        "Period",
        periodMeta.label,
        periodMeta.span,
        periodMeta.accent,
        filtered,
        true
      ),
    ];
  }

  if (bytesState.subPeriod !== "all") {
    const first = filtered[0];
    const periodMeta = first
      ? getPeriodMeta(first.period)
      : getPeriodMeta("ancient");
    const info = getSubPeriodMeta(bytesState.subPeriod);
    return [
      makeSection(
        periodMeta.label,
        bytesState.subPeriod,
        info?.span || "",
        periodMeta.accent,
        filtered,
        true
      ),
    ];
  }

  const sections = [];
  for (const period of bytesState.meta.periods || []) {
    const pItems = filtered.filter((b) => b.period === period.id);
    if (pItems.length === 0) continue;

    if (period.groupBySubPeriod) {
      sections.push(...groupPeriodBySubPeriod(period, pItems));
    } else {
      sections.push(
        makeSection("Period", period.label, period.span, period.accent, pItems, true)
      );
    }
  }
  return sections;
}

export function getOrderedVisibleBytes() {
  const filtered = getFilteredBytes();
  const sections = buildGroupedSections(filtered);
  if (!sections) return filtered;
  return sections.flatMap((section) => section.items);
}

export function reconcileSubPeriod() {
  if (
    bytesState.subPeriod !== "all" &&
    !getAllSubPeriods(bytesState.period).includes(bytesState.subPeriod)
  ) {
    bytesState.subPeriod = "all";
  }
}

export function resetBytesFilterState() {
  bytesState.period = "all";
  bytesState.subPeriod = "all";
  bytesState.theme = "all";
  bytesState.query = "";
}
