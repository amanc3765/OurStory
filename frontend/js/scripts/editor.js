/**
 * Dedicated Video Script Studio:
 * Write / Split / Preview modes, safe zero-innerHTML Markdown preview renderer,
 * live word & spoken duration metrics, beat insertion, save/duplicate/delete, and batch .md import.
 */

import { el, safeAccent, showToast } from "../shared/dom.js";
import { showConfirm } from "../shared/modals.js";
import {
  createScriptApi,
  deleteScriptApi,
  updateScriptApi,
} from "./api.js";
import { copyScriptText, exportScriptAsMarkdown } from "./library.js";
import {
  countWords,
  formatRuntime,
  getAllSeries,
  getNextEpisodeNumber,
  getPeriodInfo,
  scriptsState,
} from "./state.js";

const MAX_IMPORT_BYTES = 512 * 1024;
const ALLOWED_EXT_RE = /\.(?:md|markdown|txt)$/i;
const VIDEO_HEADER_RE = /^#{1,6}\s*Video\s+(\d+)\s*:\s*(.+?)(?:\s*\(([^)]+)\))?\s*$/i;
const BEAT_CUE_RE = /^\*\*([^*]{1,60}:?)\*\*$/;

/* --------------------------------------------------------------------------
   Safe Zero-innerHTML Markdown Renderer for Teleprompter / Reading Preview
   -------------------------------------------------------------------------- */
function appendInlineFormatted(parent, text) {
  const tokenRe = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.append(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parent.append(el("strong", "", token.slice(2, -2)));
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parent.append(el("em", "", token.slice(1, -1)));
    }
    lastIndex = tokenRe.lastIndex;
  }
  if (lastIndex < text.length) {
    parent.append(document.createTextNode(text.slice(lastIndex)));
  }
}

export function renderSafeMarkdownPreview(container, rawContent) {
  const text = (rawContent || "").replace(/\r\n/g, "\n").trim();
  if (!text) {
    container.replaceChildren(
      el(
        "p",
        "script-preview-empty",
        "Start writing in the editor to preview your spoken script here."
      )
    );
    return;
  }

  const lines = text.split("\n");
  const nodes = [];
  let listEl = null;
  let paraBuf = [];

  const flushPara = () => {
    if (paraBuf.length === 0) return;
    const p = el("p", "script-preview-p");
    appendInlineFormatted(p, paraBuf.join(" "));
    nodes.push(p);
    paraBuf = [];
  };

  const flushList = () => {
    if (listEl) {
      nodes.push(listEl);
      listEl = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushPara();
      flushList();
      continue;
    }

    if (/^---+$/.test(line)) {
      flushPara();
      flushList();
      nodes.push(el("hr", "script-preview-hr"));
      continue;
    }

    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      flushPara();
      flushList();
      const lvl = hMatch[1].length;
      const tag = lvl === 1 ? "h1" : lvl === 2 ? "h2" : "h3";
      nodes.push(el(tag, `script-preview-h${lvl}`, hMatch[2].trim()));
      continue;
    }

    const cueMatch = line.match(BEAT_CUE_RE);
    if (cueMatch) {
      flushPara();
      flushList();
      nodes.push(
        el("div", "script-preview-section-cue", cueMatch[1].replace(/:$/, ""))
      );
      continue;
    }

    const listMatch = line.match(/^[-*]\s+(.+)$/);
    if (listMatch) {
      flushPara();
      if (!listEl) listEl = el("ul", "script-preview-list");
      const li = document.createElement("li");
      appendInlineFormatted(li, listMatch[1]);
      listEl.append(li);
      continue;
    }

    const quoteMatch = line.match(/^>\s*(.+)$/);
    if (quoteMatch) {
      flushPara();
      flushList();
      const bq = el("blockquote", "script-preview-quote");
      appendInlineFormatted(bq, quoteMatch[1]);
      nodes.push(bq);
      continue;
    }

    flushList();
    paraBuf.push(line);
  }

  flushPara();
  flushList();
  container.replaceChildren(...nodes);
}

/* --------------------------------------------------------------------------
   Studio State Helpers
   -------------------------------------------------------------------------- */
function syncSaveBadge(els) {
  if (scriptsState.isDirty) {
    els.saveStatus.textContent = "Unsaved";
    els.saveStatus.classList.add("is-dirty");
    els.saveStatus.classList.remove("is-saved");
  } else {
    els.saveStatus.textContent = "Saved";
    els.saveStatus.classList.remove("is-dirty");
    els.saveStatus.classList.add("is-saved");
  }
}

function updateLiveMetrics(els) {
  const words = countWords(els.contentInput.value);
  els.liveMetrics.textContent = `${words.toLocaleString("en-IN")} words \u00b7 ${formatRuntime(words)}`;
}

function syncSeriesDatalist(els) {
  const opts = getAllSeries().map((name) => {
    const opt = document.createElement("option");
    opt.value = name;
    return opt;
  });
  els.seriesDatalist.replaceChildren(...opts);
}

export function setEditorLayoutMode(els, mode) {
  scriptsState.editorMode = mode;
  els.modeWriteBtn.classList.toggle("is-active", mode === "write");
  els.modeSplitBtn.classList.toggle("is-active", mode === "split");
  els.modePreviewBtn.classList.toggle("is-active", mode === "preview");

  els.panes.classList.toggle("script-panes--split", mode === "split");
  els.writePane.hidden = mode === "preview";
  els.previewPane.hidden = mode === "write";
  els.editorToolbar.hidden = mode === "preview";

  if (mode !== "write") {
    renderSafeMarkdownPreview(els.previewBody, els.contentInput.value);
  }
}

export function getActiveScriptDraft(els) {
  const rawEp = els.episodeInput.value.trim();
  return {
    title: els.titleInput.value.trim() || "Untitled Video Script",
    episode_number: rawEp === "" ? null : Number(rawEp),
    period: els.periodSelect.value,
    series: els.seriesInput.value.trim(),
    status: els.statusSelect.value,
    date_span: els.datespanInput.value.trim(),
    summary: els.summaryInput.value.trim(),
    content: els.contentInput.value,
  };
}

export function openScriptStudio(els, scriptId, updateHash = true) {
  const script = scriptsState.scripts.find((s) => s.id === scriptId);
  if (!script) return;

  scriptsState.activeScriptId = script.id;
  scriptsState.isDirty = false;

  const periodInfo = getPeriodInfo(script.period);
  els.studioBanner.style.setProperty("--era-color", safeAccent(periodInfo.accent));

  els.titleInput.value = script.title || "";
  els.episodeInput.value =
    script.episode_number !== null && script.episode_number !== undefined
      ? String(script.episode_number)
      : "";
  els.periodSelect.value = script.period || "ancient";
  els.seriesInput.value = script.series || "";
  els.statusSelect.value = script.status || "draft";
  els.datespanInput.value = script.date_span || "";
  els.summaryInput.value = script.summary || "";
  els.contentInput.value = script.content || "";

  syncSeriesDatalist(els);
  syncSaveBadge(els);
  updateLiveMetrics(els);
  setEditorLayoutMode(els, scriptsState.editorMode);

  els.libraryView.hidden = true;
  els.editorView.hidden = false;

  if (updateHash) {
    const targetHash = `#script/${script.id}`;
    if (window.location.hash !== targetHash) {
      history.pushState(null, "", targetHash);
    }
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export async function closeScriptStudio(els, onReturnToLibrary, updateHash = true) {
  if (scriptsState.activeScriptId === null) return true;
  if (scriptsState.isDirty) {
    const discard = await showConfirm({
      title: "Unsaved Changes",
      message: "You have unsaved edits in this script. Discard changes and return to the library?",
      okLabel: "Discard",
      danger: true,
    });
    if (!discard) return false;
  }

  scriptsState.activeScriptId = null;
  scriptsState.isDirty = false;
  els.editorView.hidden = true;
  els.libraryView.hidden = false;

  if (updateHash && window.location.hash.startsWith("#script/")) {
    history.pushState(null, "", "#scripts");
  }
  if (onReturnToLibrary) onReturnToLibrary();
  return true;
}

export async function saveActiveScript(els, onSaved) {
  if (scriptsState.activeScriptId === null) return;
  const draft = getActiveScriptDraft(els);
  if (!draft.title.trim()) {
    showToast("Please enter a title for your script.", "error");
    els.titleInput.focus();
    return;
  }

  els.saveBtn.disabled = true;
  try {
    const updated = await updateScriptApi(scriptsState.activeScriptId, draft);
    const idx = scriptsState.scripts.findIndex((s) => s.id === updated.id);
    if (idx !== -1) scriptsState.scripts[idx] = updated;
    scriptsState.isDirty = false;
    syncSaveBadge(els);
    syncSeriesDatalist(els);
    els.studioBanner.style.setProperty(
      "--era-color",
      safeAccent(getPeriodInfo(updated.period).accent)
    );
    showToast("Script saved.", "success");
    if (onSaved) onSaved();
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not save script.", "error");
  } finally {
    els.saveBtn.disabled = false;
  }
}

export async function createNewScriptAndOpen(els, onChanged, targetPeriod = null) {
  if (scriptsState.activeScriptId !== null) {
    const closed = await closeScriptStudio(els, null, false);
    if (!closed) return;
  }

  const period =
    targetPeriod ||
    (scriptsState.period !== "all" ? scriptsState.period : "ancient");
  const series = scriptsState.series !== "all" ? scriptsState.series : "";
  const nextEp = getNextEpisodeNumber(period, series);

  try {
    const created = await createScriptApi({
      title: `New ${getPeriodInfo(period).label} Episode ${nextEp}`,
      episode_number: nextEp,
      period,
      series,
      status: "idea",
      date_span: "",
      summary: "",
      content: "**Hook:**\n\n\n**Context:**\n\n\n**Story:**\n\n\n**Conclusion:**\n",
    });
    scriptsState.scripts.unshift(created);
    if (onChanged) onChanged();
    openScriptStudio(els, created.id, true);
    els.titleInput.focus();
    els.titleInput.select();
    showToast(`Created new ${getPeriodInfo(period).label} script.`, "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not create script.", "error");
  }
}

export async function duplicateActiveScript(els, onChanged) {
  if (scriptsState.activeScriptId === null) return;
  const draft = getActiveScriptDraft(els);
  const nextEp = getNextEpisodeNumber(draft.period, draft.series);
  try {
    const copy = await createScriptApi({
      ...draft,
      title: `${draft.title} (Copy)`,
      episode_number: nextEp,
      status: "draft",
    });
    scriptsState.scripts.unshift(copy);
    scriptsState.isDirty = false;
    if (onChanged) onChanged();
    openScriptStudio(els, copy.id, true);
    showToast("Duplicated script.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not duplicate script.", "error");
  }
}

export async function deleteScriptById(scriptId, els, onChanged) {
  const target = scriptsState.scripts.find((s) => s.id === scriptId);
  const ok = await showConfirm({
    title: "Delete Video Script",
    message: `Permanently delete "${target ? target.title : "this script"}"?`,
    okLabel: "Delete",
    danger: true,
  });
  if (!ok) return;

  try {
    await deleteScriptApi(scriptId);
    scriptsState.scripts = scriptsState.scripts.filter((s) => s.id !== scriptId);
    if (scriptsState.activeScriptId === scriptId) {
      scriptsState.activeScriptId = null;
      scriptsState.isDirty = false;
      els.editorView.hidden = true;
      els.libraryView.hidden = false;
      if (window.location.hash.startsWith("#script/")) {
        history.pushState(null, "", "#scripts");
      }
    }
    if (onChanged) onChanged();
    showToast("Script deleted.", "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Could not delete script.", "error");
  }
}

export async function importScriptFiles(fileList, els, onImported) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;

  const defaultPeriod = scriptsState.period !== "all" ? scriptsState.period : "ancient";
  const defaultSeries = scriptsState.series !== "all" ? scriptsState.series : "";
  let importedCount = 0;
  let lastCreatedId = null;

  for (const file of files) {
    if (!ALLOWED_EXT_RE.test(file.name)) {
      showToast(`Skipped "${file.name}" (only .md or .txt supported).`, "error");
      continue;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      showToast(`Skipped "${file.name}" (exceeds 512 KB limit).`, "error");
      continue;
    }

    const rawText = await file.text();
    const normalized = rawText.replace(/\r\n/g, "\n").trim();
    const lines = normalized.split("\n");

    let title = file.name.replace(ALLOWED_EXT_RE, "").replace(/[-_]+/g, " ").trim();
    let episodeNumber = null;
    let dateSpan = "";
    let body = normalized;

    const firstLine = (lines[0] || "").trim();
    const videoMatch = firstLine.match(VIDEO_HEADER_RE);
    if (videoMatch) {
      episodeNumber = Number(videoMatch[1]);
      title = videoMatch[2].trim();
      dateSpan = (videoMatch[3] || "").trim();
      body = lines.slice(1).join("\n").trim();
    } else if (/^#{1,3}\s+/.test(firstLine)) {
      title = firstLine.replace(/^#{1,3}\s+/, "").trim();
      body = lines.slice(1).join("\n").trim();
    }

    let summary = "";
    for (const ln of body.split("\n")) {
      const s = ln.trim();
      if (!s || s.startsWith("#") || BEAT_CUE_RE.test(s)) continue;
      summary = s.length > 220 ? `${s.slice(0, 220).trim()}...` : s;
      break;
    }

    try {
      const created = await createScriptApi({
        title: title || "Imported Video Script",
        episode_number: episodeNumber,
        period: defaultPeriod,
        series: defaultSeries,
        status: "draft",
        date_span: dateSpan,
        summary,
        content: body,
      });
      scriptsState.scripts.unshift(created);
      importedCount += 1;
      lastCreatedId = created.id;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Failed to import "${file.name}".`,
        "error"
      );
    }
  }

  if (importedCount > 0) {
    if (onImported) onImported();
    showToast(
      `Imported ${importedCount} ${importedCount === 1 ? "video script" : "video scripts"}.`,
      "success"
    );
    if (importedCount === 1 && lastCreatedId !== null) {
      openScriptStudio(els, lastCreatedId, true);
    }
  }
}

function insertBeatAtCursor(els, sectionName) {
  const ta = els.contentInput;
  const snippet = `\n\n**${sectionName}:**\n`;
  const start = ta.selectionStart ?? ta.value.length;
  const end = ta.selectionEnd ?? ta.value.length;
  const prefix = start === 0 ? `**${sectionName}:**\n` : snippet;
  ta.value = ta.value.slice(0, start) + prefix + ta.value.slice(end);
  const newPos = start + prefix.length;
  ta.focus();
  ta.setSelectionRange(newPos, newPos);
  scriptsState.isDirty = true;
  syncSaveBadge(els);
  updateLiveMetrics(els);
  if (scriptsState.editorMode !== "write") {
    renderSafeMarkdownPreview(els.previewBody, ta.value);
  }
}

export function bindScriptEditorEvents(els, callbacks) {
  const markDirty = () => {
    scriptsState.isDirty = true;
    syncSaveBadge(els);
  };

  [
    els.titleInput,
    els.episodeInput,
    els.seriesInput,
    els.statusSelect,
    els.datespanInput,
    els.summaryInput,
  ].forEach((input) => {
    input.addEventListener("input", markDirty);
    input.addEventListener("change", markDirty);
  });

  els.periodSelect.addEventListener("change", () => {
    markDirty();
    const info = getPeriodInfo(els.periodSelect.value);
    els.studioBanner.style.setProperty("--era-color", safeAccent(info.accent));
  });

  els.contentInput.addEventListener("input", () => {
    markDirty();
    updateLiveMetrics(els);
    if (scriptsState.editorMode !== "write") {
      renderSafeMarkdownPreview(els.previewBody, els.contentInput.value);
    }
  });

  els.modeWriteBtn.addEventListener("click", () => setEditorLayoutMode(els, "write"));
  els.modeSplitBtn.addEventListener("click", () => setEditorLayoutMode(els, "split"));
  els.modePreviewBtn.addEventListener("click", () =>
    setEditorLayoutMode(els, "preview")
  );

  els.sectionChips.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-insert-section]");
    if (!btn) return;
    insertBeatAtCursor(els, btn.dataset.insertSection);
  });

  els.backBtn.addEventListener("click", () =>
    closeScriptStudio(els, callbacks.onLibraryRefresh, true)
  );
  els.saveBtn.addEventListener("click", () =>
    saveActiveScript(els, callbacks.onLibraryRefresh)
  );
  els.copyBtn.addEventListener("click", () =>
    copyScriptText({ id: scriptsState.activeScriptId, ...getActiveScriptDraft(els) })
  );
  els.exportBtn.addEventListener("click", () =>
    exportScriptAsMarkdown({
      id: scriptsState.activeScriptId,
      ...getActiveScriptDraft(els),
    })
  );
  els.duplicateBtn.addEventListener("click", () =>
    duplicateActiveScript(els, callbacks.onLibraryRefresh)
  );
  els.deleteBtn.addEventListener("click", () => {
    if (scriptsState.activeScriptId !== null) {
      deleteScriptById(scriptsState.activeScriptId, els, callbacks.onLibraryRefresh);
    }
  });
}
