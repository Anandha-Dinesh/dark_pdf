import { byId, narrow } from "./dom.js";
import { preparePage } from "./pdf-analysis.js";

export function setupThumbnails(pdf, viewer, events, settings) {
  const nav = byId("thumbnails");
  const toggle = byId("sidebar");
  const buttons = [];
  const pending = new Set();
  let current, busy = false;

  // Render small previews sequentially and discard offscreen canvases.
  async function renderVisible() {
    if (busy) return;
    busy = true;
    while (pending.size) {
      const button = pending.values().next().value;
      pending.delete(button);
      const slot = button.firstElementChild;
      if (slot.firstChild || !button.visible) continue;
      try {
        const page = await pdf.getPage(button.number);
        const size = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(220 / size.width, 284 / size.height) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
        if (button.visible) {
          preparePage(canvas, canvas, settings.mode);
          slot.replaceChildren(canvas);
        }
      } catch (error) {
        console.warn("Cannot render preview for page", button.number, error);
      }
    }
    busy = false;
  }

  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      target.visible = isIntersecting && !nav.hidden;
      if (target.visible) pending.add(target);
      else {
        pending.delete(target);
        target.firstElementChild.replaceChildren();
      }
    }
    renderVisible();
  }, { root: nav, rootMargin: "250px" });

  function select(number) {
    current?.removeAttribute("aria-current");
    current = buttons[number - 1];
    current?.setAttribute("aria-current", "page");
    if (!nav.hidden) current?.scrollIntoView({ block: "nearest" });
  }
  function show(visible) {
    nav.hidden = !visible;
    toggle.setAttribute("aria-expanded", visible);
    if (visible) select(viewer.currentPageNumber);
  }
  function build() {
    const list = document.createDocumentFragment();
    for (let number = 1; number <= pdf.numPages; number++) {
      const button = document.createElement("button");
      const slot = document.createElement("span");
      slot.className = "preview";
      button.number = number;
      button.append(slot, "Page " + number);
      button.onclick = () => {
        viewer.currentPageNumber = number;
        if (narrow.matches) show(false);
        viewer.focus();
      };
      buttons.push(button);
      list.append(button);
      observer.observe(button);
    }
    nav.append(list);
  }
  toggle.onclick = () => {
    if (!buttons.length) build();
    show(nav.hidden);
  };
  narrow.addEventListener("change", () => show(false));
  events.on("pagechanging", ({ pageNumber }) => select(pageNumber));
  if (!narrow.matches && innerWidth >= 1100 && pdf.numPages > 1 && pdf.numPages < 500) {
    build();
    show(true);
  }
  return show;
}
