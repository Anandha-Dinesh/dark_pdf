import { AnnotationEditorType } from "../../vendor/pdfjs/build/pdf.min.mjs";
import {
  PDFViewer, PDFLinkService, PDFFindController, EventBus, LinkTarget, DownloadManager,
} from "../../vendor/pdfjs/web/pdf_viewer.mjs";
import { byId, filenameFor, sourceUrl } from "./dom.js";
import { loadSettings, setupPosition } from "./settings.js";
import { loadPdf } from "./pdf-loader.js";
import { preparePage } from "./pdf-analysis.js";
import { openOriginalPdfInSeparateTab } from "./original-pdf.js";
import { setupThumbnails } from "./thumbnails.js";
import { setupOutput } from "./output.js";
import { defaultZoom, setupColors, setupTools, showError, notice } from "./ui.js";

export async function start() {
  const url = sourceUrl();
  if (!url) {
    byId("openOriginal").disabled = true;
    showError("Open a PDF link to use NoirPDF.");
    return;
  }
  const filename = filenameFor(url);
  document.title = filename + " · NoirPDF";
  byId("filename").textContent = byId("filename").title = filename;
  byId("openOriginal").onclick = () => openOriginalPdfInSeparateTab(url.href)
    .catch(() => notice("Could not open the original PDF."));

  const settings = await loadSettings();
  setupColors(settings);
  const pdf = await loadPdf(url);
  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK });
  const findController = new PDFFindController({ eventBus, linkService });
  const container = byId("container");
  const viewer = new PDFViewer({
    container, viewer: byId("viewer"), eventBus, linkService, findController,
    annotationEditorMode: AnnotationEditorType.NONE,
    annotationEditorHighlightColors: "yellow=#FFE066,green=#92E6A7,blue=#8BD3FF",
    downloadManager: new DownloadManager(),
    imageResourcesPath: chrome.runtime.getURL("vendor/pdfjs/web/images/"),
  });
  linkService.setViewer(viewer);
  linkService.setDocument(pdf);
  const position = await setupPosition(pdf, viewer, eventBus, settings, url);
  const showSidebar = setupThumbnails(pdf, viewer, eventBus, settings);
  setupTools(viewer, eventBus, showSidebar, !position.scale);
  setupOutput(pdf, viewer, pdf.contentDispositionFilename || filename);
  eventBus.on("pagesinit", () => {
    viewer.currentScaleValue = position.scale || defaultZoom(container);
    if (position.page !== 1) viewer.currentPageNumber = position.page;
    const destination = new URLSearchParams(url.hash.slice(1)).get("nameddest");
    if (destination) linkService.goToDestination(destination);
  });
  eventBus.on("pagerendered", ({ source, error, isDetailView, cssTransform }) => {
    if (isDetailView || cssTransform) return;
    if (error || !source.canvas) {
      if (!byId("loading").hidden) showError("Unable to render this PDF. Try Open original.");
      else notice("Unable to render page " + source.id);
      return;
    }
    preparePage(source.div, source.canvas, settings.mode);
    if (!byId("loading").hidden) {
      byId("loading").hidden = true;
      if (document.activeElement === document.body) viewer.focus();
    }
  });
  viewer.setDocument(pdf);
  await viewer.pagesPromise;
}
