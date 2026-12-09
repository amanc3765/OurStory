/**
 * OurStory — Unified App Shell Entry Point
 * Coordinates the two primary workspaces (NoteMaker & Bytes),
 * hash routing (#notemaker, #bytes, #byte/<id>), and global keyboard shortcuts.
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
import { isSharedDialogOpen } from "./shared/modals.js";

const shellEls = {
  brandReset: document.getElementById("brand-reset"),
  tabNoteMakerBtn: document.getElementById("tab-notemaker-btn"),
  tabBytesBtn: document.getElementById("tab-bytes-btn"),
  nmHeaderActions: document.getElementById("nm-header-actions"),
  bytesHeaderActions: document.getElementById("bytes-header-actions"),
  noteMakerView: document.getElementById("notemaker-view"),
  bytesView: document.getElementById("bytes-view"),
};

let activeTab = "notemaker"; // "notemaker" | "bytes"

function setActiveTab(tab, updateHash = true) {
  activeTab = tab === "bytes" ? "bytes" : "notemaker";
  const isBytes = activeTab === "bytes";

  shellEls.noteMakerView.hidden = isBytes;
  shellEls.bytesView.hidden = !isBytes;
  shellEls.nmHeaderActions.hidden = isBytes;
  shellEls.bytesHeaderActions.hidden = !isBytes;

  shellEls.tabNoteMakerBtn.classList.toggle("is-active", !isBytes);
  shellEls.tabNoteMakerBtn.setAttribute("aria-selected", String(!isBytes));
  shellEls.tabBytesBtn.classList.toggle("is-active", isBytes);
  shellEls.tabBytesBtn.setAttribute("aria-selected", String(isBytes));

  if (isBytes) {
    closeNoteMakerOverlays();
    if (
      updateHash &&
      window.location.hash !== "#bytes" &&
      !window.location.hash.startsWith("#byte/")
    ) {
      history.pushState(null, "", "#bytes");
    }
  } else {
    closeBytesOverlays();
    if (updateHash && window.location.hash !== "#notemaker") {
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

  if (hash === "#bytes") {
    closeBytesOverlays();
    setActiveTab("bytes", false);
    return;
  }

  if (hash === "#notemaker") {
    setActiveTab("notemaker", false);
    return;
  }

  const savedTab = localStorage.getItem("ourstory_active_tab");
  setActiveTab(savedTab === "bytes" ? "bytes" : "notemaker", false);
}

function bindShellEvents() {
  shellEls.tabNoteMakerBtn.addEventListener("click", () =>
    setActiveTab("notemaker")
  );
  shellEls.tabBytesBtn.addEventListener("click", () => setActiveTab("bytes"));

  shellEls.brandReset.addEventListener("click", (e) => {
    e.preventDefault();
    if (activeTab === "bytes") {
      resetBytesFilters();
    } else {
      showExplorerHome(true);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.addEventListener("keydown", (e) => {
    if (isSharedDialogOpen()) return;

    if (activeTab === "bytes") {
      if (handleBytesKeydown(e)) return;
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
      } else {
        focusNoteMakerSearch();
      }
    }
  });

  window.addEventListener("hashchange", syncFromHash);
}

async function init() {
  bindShellEvents();
  await Promise.all([initNoteMakerModule(), initBytesModule()]);
  syncFromHash();
}

init();
