import { AnnotationEditorType } from "../../vendor/pdfjs/build/pdf.min.mjs";
import { byId, narrow } from "./dom.js";
import { applyTone } from "./pdf-analysis.js";
import { saveSettings, clearPositions } from "./settings.js";

let noticeTimer;
export function notice(message) {
  const node = byId("notice");
  node.textContent = message;
  node.hidden = !message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => node.hidden = true, 3500);
}

export function showError(message) {
  byId("loading").hidden = false;
  byId("status").textContent = message;
  byId("unlock").hidden = true;
  byId("retry").hidden = false;
  byId("retry").onclick = () => location.reload();
}

export function setupColors(settings) {
  const mode = byId("mode");
  const strength = byId("strength");
  const backdrop = byId("backdrop");
  const resume = byId("resume");
  mode.value = settings.mode;
  strength.value = settings.strength;
  backdrop.value = settings.backdrop;
  resume.checked = settings.resume;
  function update() {
    document.body.dataset.backdrop = settings.backdrop;
    document.body.style.setProperty("--strength", settings.strength);
    strength.disabled = ["original", "dim"].includes(settings.mode);
    document.querySelector("output").textContent = strength.disabled ?
      "—" : Math.round(settings.strength * 100) + "%";
  }
  update();
  strength.oninput = () => {
    settings.strength = Number(strength.value);
    update();
  };
  strength.onchange = () => saveSettings(settings);
  mode.onchange = () => {
    settings.mode = mode.value;
    update();
    document.querySelectorAll("[data-paper]").forEach(node => applyTone(node, settings.mode));
    saveSettings(settings);
  };
  backdrop.onchange = () => {
    settings.backdrop = backdrop.value;
    update();
    saveSettings(settings);
  };
  resume.onchange = () => {
    settings.resume = resume.checked;
    saveSettings(settings);
  };
  byId("clear").onclick = async () => {
    resume.checked = false;
    resume.onchange();
    await clearPositions();
    byId("options").hidePopover();
    notice("Saved positions cleared. Resume is off.");
  };
}

function setupSearch(events, viewer) {
  const bar = byId("search");
  const query = byId("query");
  const matches = byId("matches");
  function find(previous, again = true) {
    events.dispatch("find", {
      source: bar, query: query.value, type: again ? "again" : "",
      highlightAll: true, caseSensitive: false, entireWord: false, findPrevious: previous,
    });
  }
  function update({ matchesCount }) {
    matches.textContent = query.value ? matchesCount.current + " / " + matchesCount.total : "";
  }
  events.on("updatefindmatchescount", update);
  events.on("updatefindcontrolstate", update);
  query.oninput = () => find(false, false);
  query.onkeydown = event => {
    if (event.key === "Enter") find(event.shiftKey);
  };
  byId("find").onclick = () => {
    bar.hidden = false;
    query.focus();
    query.select();
    if (query.value) find(false, false);
  };
  byId("close").onclick = () => {
    bar.hidden = true;
    events.dispatch("findbarclose", { source: bar });
    viewer.focus();
  };
  byId("prev").onclick = () => find(true);
  byId("next").onclick = () => find(false);
}

function setupEditor(viewer, events) {
  const editing = byId("editing");
  const select = byId("editor");
  function change(mode) {
    viewer.annotationEditorMode = { mode };
    viewer.focus();
  }
  select.onchange = () => change(AnnotationEditorType[select.value]);
  byId("annotate").onclick = () => {
    byId("options").hidePopover();
    if (viewer.annotationEditorMode === AnnotationEditorType.DISABLE) {
      notice("Editing is unavailable for this document.");
      return;
    }
    editing.hidden = false;
    select.onchange();
  };
  byId("done").onclick = () => {
    editing.hidden = true;
    change(AnnotationEditorType.NONE);
    notice("Download the PDF to keep your edits.");
  };
  events.on("switchannotationeditormode", ({ mode }) => change(mode));
  for (const name of ["undo", "redo"]) {
    byId(name).onclick = () => events.dispatch("editingaction", { source: editing, name });
  }
}

export function defaultZoom(container) {
  return container.clientWidth < 865 ? "page-width" : "1";
}

export function setupTools(viewer, events, showSidebar, automaticZoom) {
  setupEditor(viewer, events);
  setupSearch(events, viewer);
  const page = byId("page");
  const scale = byId("scale");
  const container = byId("container");
  const menu = byId("options");
  events.on("pagesinit", () => {
    byId("total").textContent = page.max = viewer.pagesCount;
  });
  events.on("pagechanging", ({ pageNumber }) => page.value = pageNumber);
  page.onchange = () => {
    if (page.value && page.validity.valid) viewer.currentPageNumber = Number(page.value);
    page.value = viewer.currentPageNumber;
  };
  page.onkeydown = event => {
    if (event.key === "Enter") page.blur();
  };
  byId("minus").onclick = () => {
    automaticZoom = false;
    viewer.decreaseScale();
  };
  byId("plus").onclick = () => {
    automaticZoom = false;
    viewer.increaseScale();
  };
  scale.onchange = () => {
    automaticZoom = false;
    viewer.currentScaleValue = scale.value;
  };
  events.on("scalechanging", ({ scale: value, presetValue }) => {
    scale.value = presetValue || String(value);
    if (!scale.value) {
      scale.options[0].textContent = Math.round(value * 100) + "%";
      scale.value = "custom";
    }
  });
  new ResizeObserver(() => {
    if (!viewer.pagesCount) return;
    const current = viewer.currentScaleValue;
    if (automaticZoom) {
      viewer.currentScaleValue = defaultZoom(container);
    } else if (["page-width", "page-fit"].includes(current)) {
      viewer.currentScaleValue = current;
    }
    viewer.update();
  }).observe(container);
  container.addEventListener("wheel", event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    automaticZoom = false;
    viewer.updateScale({
      scaleFactor: Math.exp(-Math.sign(event.deltaY) * .08),
      origin: [event.clientX, event.clientY], drawingDelay: 120,
    });
  }, { passive: false });

  byId("rotate").onclick = () => {
    menu.hidePopover();
    viewer.pagesRotation = (viewer.pagesRotation + 90) % 360;
  };
  const header = document.querySelector("header");
  let restoreSidebar = false;
  byId("focus").onclick = () => {
    menu.hidePopover();
    restoreSidebar = !byId("thumbnails").hidden;
    showSidebar(false);
    header.hidden = true;
    byId("exit").hidden = false;
    viewer.focus();
  };
  byId("exit").onclick = () => {
    header.hidden = false;
    byId("exit").hidden = true;
    showSidebar(restoreSidebar && !narrow.matches);
  };
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (menu.matches(":popover-open")) return;
      if (!byId("search").hidden) byId("close").click();
      else if (!byId("editing").hidden) byId("done").click();
      else if (header.hidden) byId("exit").click();
      else showSidebar(false);
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      const id = { f: "find", p: "print", s: "download", "-": "minus", "=": "plus", "+": "plus" }[key];
      if (id) {
        event.preventDefault();
        byId(id).click();
      }
    }
  });
}
