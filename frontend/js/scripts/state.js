/**
 * Video Scripts store, metadata constants, filtering, sorting, and runtime calculations.
 */

export const WORDS_PER_MINUTE = 140;

export const SCRIPT_PERIODS = [
  {
    id: "ancient",
    part: "Part 01",
    label: "Ancient",
    span: "~3300 BCE – 600 CE",
    accent: "#D49A52",
    summary: "Indus Valley, Vedic Age, Mauryan & Gupta video scripts.",
  },
  {
    id: "medieval",
    part: "Part 02",
    label: "Medieval",
    span: "600 – 1750 CE",
    accent: "#C86442",
    summary: "Delhi Sultanate, Mughals, regional kingdoms & Bhakti scripts.",
  },
  {
    id: "modern",
    part: "Part 03",
    label: "Modern",
    span: "1750 – 1947",
    accent: "#7EA394",
    summary: "Colonial India, reform movements & freedom struggle scripts.",
  },
  {
    id: "post-modern",
    part: "Part 04",
    label: "Post-Modern",
    span: "1947 – Present",
    accent: "#B38A9E",
    summary: "Post-Independence India, Constitution, wars, reforms & modern era scripts.",
  },
];

export const SCRIPT_STATUSES = [
  { id: "idea", label: "Idea" },
  { id: "outline", label: "Outline" },
  { id: "draft", label: "Draft" },
  { id: "ready", label: "Ready" },
  { id: "filmed", label: "Filmed" },
  { id: "published", label: "Published" },
];

export const scriptsState = {
  scripts: [],
  period: "all",
  status: "all",
  series: "all",
  sortMode: "episode", // "episode" | "updated" | "title-asc" | "words-desc"
  layoutMode: "cards", // "cards" | "list"
  editorMode: "split", // "write" | "split" | "preview"
  query: "",
  activeScriptId: null,
  isDirty: false,
};

export function getPeriodInfo(periodId) {
  return SCRIPT_PERIODS.find((p) => p.id === periodId) || SCRIPT_PERIODS[0];
}

export function getStatusInfo(statusId) {
  return (
    SCRIPT_STATUSES.find((s) => s.id === statusId) || {
      id: "draft",
      label: "Draft",
    }
  );
}

export function countWords(text) {
  if (!text || typeof text !== "string") return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatRuntime(words) {
  if (!words || words <= 0) return "0 min";
  const mins = Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  if (mins < 60) return `~${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `~${hrs}h ${rem}m` : `~${hrs}h`;
}

export function getAllSeries() {
  const names = new Set();
  for (const s of scriptsState.scripts) {
    if (s.series && s.series.trim()) names.add(s.series.trim());
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function getFilteredScripts() {
  const q = scriptsState.query.trim().toLowerCase();
  const filtered = scriptsState.scripts.filter((script) => {
    if (scriptsState.period !== "all" && script.period !== scriptsState.period) {
      return false;
    }
    if (scriptsState.status !== "all" && script.status !== scriptsState.status) {
      return false;
    }
    if (scriptsState.series !== "all" && (script.series || "") !== scriptsState.series) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      script.title,
      script.series,
      script.date_span,
      script.summary,
      script.content,
      getPeriodInfo(script.period).label,
      getStatusInfo(script.status).label,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  const sorted = [...filtered];
  if (scriptsState.sortMode === "episode") {
    sorted.sort((a, b) => {
      const aNull = a.episode_number === null || a.episode_number === undefined;
      const bNull = b.episode_number === null || b.episode_number === undefined;
      if (aNull !== bNull) return aNull ? 1 : -1;
      if (!aNull && a.episode_number !== b.episode_number) {
        return a.episode_number - b.episode_number;
      }
      return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
    });
  } else if (scriptsState.sortMode === "updated") {
    sorted.sort((a, b) =>
      String(b.updated_at || "").localeCompare(String(a.updated_at || ""))
    );
  } else if (scriptsState.sortMode === "title-asc") {
    sorted.sort((a, b) => a.title.localeCompare(b.title));
  } else if (scriptsState.sortMode === "words-desc") {
    sorted.sort((a, b) => countWords(b.content) - countWords(a.content));
  }
  return sorted;
}

export function getNextEpisodeNumber(period, series) {
  const matching = scriptsState.scripts.filter((s) => {
    if (series) return (s.series || "").toLowerCase() === series.toLowerCase();
    if (period && period !== "all") return s.period === period;
    return true;
  });
  let maxEp = 0;
  for (const s of matching) {
    if (typeof s.episode_number === "number" && s.episode_number > maxEp) {
      maxEp = s.episode_number;
    }
  }
  return maxEp + 1;
}

export function groupScriptsByPeriod(filtered) {
  const periods =
    scriptsState.period === "all"
      ? SCRIPT_PERIODS
      : SCRIPT_PERIODS.filter((p) => p.id === scriptsState.period);

  const hasNarrowingFilter =
    scriptsState.status !== "all" ||
    scriptsState.series !== "all" ||
    Boolean(scriptsState.query.trim());

  const groups = [];
  for (const period of periods) {
    const items = filtered.filter((s) => s.period === period.id);
    if (hasNarrowingFilter && items.length === 0) continue;
    groups.push({ period, items });
  }
  return groups;
}

export function resetScriptsFilterState() {
  scriptsState.period = "all";
  scriptsState.status = "all";
  scriptsState.series = "all";
  scriptsState.query = "";
}
