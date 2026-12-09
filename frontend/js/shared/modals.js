/**
 * Accessible shared modal dialogs (prompt, multiline prompt, confirm, alert, select).
 * Replaces native browser alert/confirm/prompt dialogs cleanly across all features.
 */

import { el } from "./dom.js";

let activeResolver = null;
let lastFocusedEl = null;

function getDialogEls() {
  return {
    backdrop: document.getElementById("shared-dialog-backdrop"),
    dialog: document.getElementById("shared-dialog"),
    title: document.getElementById("shared-dialog-title"),
    closeBtn: document.getElementById("shared-dialog-close"),
    message: document.getElementById("shared-dialog-message"),
    field1Wrap: document.getElementById("shared-dialog-field1-wrap"),
    label1: document.getElementById("shared-dialog-label1"),
    input1: document.getElementById("shared-dialog-input1"),
    textarea1: document.getElementById("shared-dialog-textarea1"),
    field2Wrap: document.getElementById("shared-dialog-field2-wrap"),
    label2: document.getElementById("shared-dialog-label2"),
    input2: document.getElementById("shared-dialog-input2"),
    selectWrap: document.getElementById("shared-dialog-select-wrap"),
    selectLabel: document.getElementById("shared-dialog-select-label"),
    select: document.getElementById("shared-dialog-select"),
    cancelBtn: document.getElementById("shared-dialog-cancel"),
    okBtn: document.getElementById("shared-dialog-ok"),
  };
}

export function isSharedDialogOpen() {
  return activeResolver !== null;
}

export function closeSharedDialog(result = null) {
  if (!activeResolver) return;
  const resolve = activeResolver;
  activeResolver = null;

  const d = getDialogEls();
  d.backdrop.hidden = true;
  document.body.classList.remove("modal-open");

  if (lastFocusedEl && lastFocusedEl.isConnected) {
    lastFocusedEl.focus();
  }
  lastFocusedEl = null;
  resolve(result);
}

function openDialog(config) {
  const d = getDialogEls();
  if (activeResolver) {
    closeSharedDialog(null);
  }

  if (document.activeElement instanceof HTMLElement) {
    lastFocusedEl = document.activeElement;
  }

  d.title.textContent = config.title || "";
  d.message.textContent = config.message || "";
  d.message.hidden = !config.message;

  d.field1Wrap.hidden = true;
  d.field2Wrap.hidden = true;
  d.selectWrap.hidden = true;
  d.input1.hidden = false;
  d.textarea1.hidden = true;
  d.cancelBtn.hidden = Boolean(config.hideCancel);
  d.okBtn.textContent = config.okLabel || "OK";
  d.okBtn.className = config.danger ? "btn btn-danger" : "btn btn-primary";

  if (config.mode === "prompt") {
    d.field1Wrap.hidden = false;
    d.label1.textContent = config.label1 || "Value";
    if (config.multiline) {
      d.input1.hidden = true;
      d.textarea1.hidden = false;
      d.textarea1.value = config.defaultValue || "";
      d.textarea1.placeholder = config.placeholder || "";
    } else {
      d.input1.hidden = false;
      d.textarea1.hidden = true;
      d.input1.value = config.defaultValue || "";
      d.input1.placeholder = config.placeholder || "";
    }

    if (config.label2) {
      d.field2Wrap.hidden = false;
      d.label2.textContent = config.label2;
      d.input2.value = config.defaultValue2 || "";
      d.input2.placeholder = config.placeholder2 || "";
    }
  } else if (config.mode === "select") {
    d.selectWrap.hidden = false;
    d.selectLabel.textContent = config.selectLabel || "Select";
    const opts = (config.options || []).map((opt) => {
      const node = el("option", "", opt.name);
      node.value = opt.id === null || opt.id === undefined ? "" : String(opt.id);
      if (node.value === (config.selectedValue ?? "")) {
        node.selected = true;
      }
      return node;
    });
    d.select.replaceChildren(...opts);
  }

  d.backdrop.hidden = false;
  document.body.classList.add("modal-open");

  return new Promise((resolve) => {
    activeResolver = resolve;

    const handleConfirm = () => {
      if (config.mode === "prompt") {
        const val1 = config.multiline ? d.textarea1.value : d.input1.value;
        if (config.label2) {
          closeSharedDialog({ val1, val2: d.input2.value });
        } else {
          closeSharedDialog(val1);
        }
      } else if (config.mode === "select") {
        closeSharedDialog(d.select.value);
      } else {
        closeSharedDialog(true);
      }
    };

    const handleCancel = () => {
      closeSharedDialog(config.mode === "confirm" ? false : null);
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleCancel();
      } else if (
        e.key === "Enter" &&
        (!config.multiline || e.metaKey || e.ctrlKey)
      ) {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLTextAreaElement
        ) {
          e.preventDefault();
          handleConfirm();
        }
      }
    };

    const onBackdropClick = (e) => {
      if (e.target === d.backdrop) {
        handleCancel();
      }
    };

    // Wrap closeSharedDialog cleanup for listeners
    const originalResolve = activeResolver;
    activeResolver = (val) => {
      d.okBtn.removeEventListener("click", handleConfirm);
      d.cancelBtn.removeEventListener("click", handleCancel);
      d.closeBtn.removeEventListener("click", handleCancel);
      d.backdrop.removeEventListener("click", onBackdropClick);
      d.dialog.removeEventListener("keydown", onKeyDown);
      originalResolve(val);
    };

    d.okBtn.addEventListener("click", handleConfirm);
    d.cancelBtn.addEventListener("click", handleCancel);
    d.closeBtn.addEventListener("click", handleCancel);
    d.backdrop.addEventListener("click", onBackdropClick);
    d.dialog.addEventListener("keydown", onKeyDown);

    window.setTimeout(() => {
      if (config.mode === "prompt") {
        (config.multiline ? d.textarea1 : d.input1).focus();
      } else if (config.mode === "select") {
        d.select.focus();
      } else {
        d.okBtn.focus();
      }
    }, 10);
  });
}

export function showPrompt({
  title,
  message = "",
  label = "Name",
  defaultValue = "",
  placeholder = "",
  multiline = false,
  label2 = "",
  defaultValue2 = "",
  placeholder2 = "",
  okLabel = "Save",
}) {
  return openDialog({
    mode: "prompt",
    title,
    message,
    label1: label,
    defaultValue,
    placeholder,
    multiline,
    label2,
    defaultValue2,
    placeholder2,
    okLabel,
  });
}

export function showConfirm({
  title,
  message,
  okLabel = "Confirm",
  danger = false,
}) {
  return openDialog({
    mode: "confirm",
    title,
    message,
    okLabel,
    danger,
  });
}

export function showAlert(title, message) {
  return openDialog({
    mode: "alert",
    title,
    message,
    okLabel: "OK",
    hideCancel: true,
  });
}

export function showSelectModal({
  title,
  message = "",
  label = "Destination",
  options = [],
  selectedValue = "",
  okLabel = "Move",
}) {
  return openDialog({
    mode: "select",
    title,
    message,
    selectLabel: label,
    options,
    selectedValue,
    okLabel,
  });
}
