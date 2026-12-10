/**
 * OurStory — Unified App Shell Entry Point
 * Coordinates the three primary workspaces (NoteMaker, Bytes, Scripts),
 * hash routing (#notemaker, #bytes, #byte/<id>, #scripts, #script/<id>),
 * and global keyboard shortcuts.
 */

import {
  closeBytesOverlays,
  focusBytesSearch,
  handleBytesKeydown,
  initBytesModule,
  openByteFromHash,
  resetBytesFilters,
} from "./bytes/index.js";
import {
  closeNoteMakerOverlays,
  focusNoteMakerSearch,
  handleNoteMakerKeydown,
  initNoteMakerModule,
  showExplorerHome,
} from "./notemaker/index.js";
import {
  focusScriptsSearch,
  handleScriptsKeydown,
  initScriptsModule,
  openScriptFromHash,
  showScriptsLibrary,
} from "./scripts/index.js";
import { isSharedDialogOpen } from "./shared/modals.js";

const shellEls = {
  brandReset: document.getElementById("brand-reset"),
  tabNoteMakerBtn: document.getElementById("tab-notemaker-btn"),
  tabBytesBtn: document.getElementById("tab-bytes-btn"),
  tabScriptsBtn: document.getElementById("tab-scripts-btn"),
  nmHeaderActions: document.getElementById("nm-header-actions"),
  bytesHeaderActions: document.getElementById("bytes-header-actions"),
  scriptsHeaderActions: document.getElementById("scripts-header-actions"),
  noteMakerView: document.getElementById("notemaker-view"),
  bytesView: document.getElementById("bytes-view"),
  scriptsView: document.getElementById("scripts-view"),
};

let activeTab = "notemaker"; // "notemaker" | "bytes" | "scripts"

function setActiveTab(tab, updateHash = true) {
  activeTab =
    tab === "bytes" ? "bytes" : tab === "scripts" ? "scripts" : "notemaker";

  const isNM = activeTab === "notemaker";
  const isBytes = activeTab === "bytes";
  const isScripts = activeTab === "scripts";

  shellEls.noteMakerView.hidden = !isNM;
  shellEls.bytesView.hidden = !isBytes;
  shellEls.scriptsView.hidden = !isScripts;

  shellEls.nmHeaderActions.hidden = !isNM;
  shellEls.bytesHeaderActions.hidden = !isBytes;
  shellEls.scriptsHeaderActions.hidden = !isScripts;

  shellEls.tabNoteMakerBtn.classList.toggle("is-active", isNM);
  shellEls.tabNoteMakerBtn.setAttribute("aria-selected", String(isNM));
  shellEls.tabBytesBtn.classList.toggle("is-active", isBytes);
  shellEls.tabBytesBtn.setAttribute("aria-selected", String(isBytes));
  shellEls.tabScriptsBtn.classList.toggle("is-active", isScripts);
  shellEls.tabScriptsBtn.setAttribute("aria-selected", String(isScripts));

  if (!isNM) closeNoteMakerOverlays();
  if (!isBytes) closeBytesOverlays();

  if (updateHash) {
    if (isBytes && window.location.hash !== "#bytes" && !window.location.hash.startsWith("#byte/")) {
      history.pushState(null, "", "#bytes");
    } else if (isScripts && window.location.hash !== "#scripts" && !window.location.hash.startsWith("#script/")) {
      history.pushState(null, "", "#scripts");
    } else if (isNM && window.location.hash !== "#notemaker") {
      history.pushState(null, "", "#notemaker");
    }
  }

  try {
    localStorage.setItem("ourstory_active_tab", activeTab);
  } catch {
    // Ignore storage restrictions
  }
}

function syncFromHash() {
  const hash = window.location.hash;

  const byteMatch = hash.match(/^#byte\/(.+)$/);
  if (byteMatch) {
    setActiveTab("bytes", false);
    try {
      openByteFromHash(decodeURIComponent(byteMatch[1]));
    } catch {
      closeBytesOverlays();
    }
    return;
  }

  const scriptMatch = hash.match(/^#script\/(\d+)$/);
  if (scriptMatch) {
    setActiveTab("scripts", false);
    openScriptFromHash(scriptMatch[1]);
    return;
  }

  if (hash === "#bytes") {
    closeBytesOverlays();
    setActiveTab("bytes", false);
    return;
  }

  if (hash === "#scripts") {
    setActiveTab("scripts", false);
    showScriptsLibrary(false);
    return;
  }

  if (hash === "#notemaker") {
    setActiveTab("notemaker", false);
    return;
  }

  const savedTab = localStorage.getItem("ourstory_active_tab");
  if (savedTab === "bytes" || savedTab === "scripts") {
    setActiveTab(savedTab, false);
  } else {
    setActiveTab("notemaker", false);
  }
}

function bindShellEvents() {
  shellEls.tabNoteMakerBtn.addEventListener("click", () =>
    setActiveTab("notemaker")
  );
  shellEls.tabBytesBtn.addEventListener("click", () => setActiveTab("bytes"));
  shellEls.tabScriptsBtn.addEventListener("click", () => setActiveTab("scripts"));

  shellEls.brandReset.addEventListener("click", (e) => {
    e.preventDefault();
    if (activeTab === "bytes") {
      resetBytesFilters();
    } else if (activeTab === "scripts") {
      showScriptsLibrary(true);
    } else {
      showExplorerHome(true);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.addEventListener("keydown", (e) => {
    if (isSharedDialogOpen()) return;

    if (activeTab === "bytes") {
      if (handleBytesKeydown(e)) return;
    } else if (activeTab === "scripts") {
      if (handleScriptsKeydown(e)) return;
    } else if (handleNoteMakerKeydown(e)) {
      return;
    }

    const activeEl = document.activeElement;
    const isTyping =
      activeEl instanceof HTMLInputElement ||
      activeEl instanceof HTMLTextAreaElement ||
      activeEl instanceof HTMLSelectElement ||
      (activeEl instanceof HTMLElement && activeEl.isContentEditable);

    if (e.key === "/" && !isTyping) {
      e.preventDefault();
      if (activeTab === "bytes") {
        focusBytesSearch();
      } else if (activeTab === "scripts") {
        focusScriptsSearch();
      } else {
        focusNoteMakerSearch();
      }
    }
  });

  window.addEventListener("hashchange", syncFromHash);
}

async function init() {
  bindShellEvents();
  await Promise.all([
    initNoteMakerModule(),
    initBytesModule(),
    initScriptsModule(),
  ]);
  syncFromHash();
}

init();
