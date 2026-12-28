import { AnnotationMode } from "../../vendor/pdfjs/build/pdf.min.mjs";
import { byId } from "./dom.js";
import { notice } from "./ui.js";

export function setupOutput(pdf, viewer, filename) {
  byId("download").onclick = async () => {
    try {
      const bytes = pdf.annotationStorage.size ? await pdf.saveDocument() : await pdf.getData();
      const link = document.createElement("a");
      link.download = filename;
      link.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      notice("Download failed. Try Open original.");
    }
  };

  // Render the original document without screen filters, including filled forms.
  const print = byId("print");
  const target = byId("printPages");
  print.onclick = async () => {
    byId("options").hidePopover();
    print.disabled = true;
    const canvas = document.createElement("canvas");
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        notice("Preparing print " + i + " / " + pdf.numPages);
        const page = await pdf.getPage(i);
        const rotation = (page.rotate + viewer.pagesRotation) % 360;
        const size = page.getViewport({ scale: 1, rotation });
        const scale = Math.min(2, Math.sqrt(8000000 / (size.width * size.height)));
        const viewport = page.getViewport({ scale, rotation });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({
          canvasContext: canvas.getContext("2d"), viewport,
          intent: "print", annotationMode: AnnotationMode.ENABLE_STORAGE,
        }).promise;
        const blob = await new Promise(resolve => canvas.toBlob(resolve));
        const image = new Image();
        image.src = URL.createObjectURL(blob);
        target.append(image);
        await image.decode();
      }
      notice("");
      window.print();
    } catch {
      notice("Print preparation failed. Try Open original.");
    } finally {
      for (const image of target.children) URL.revokeObjectURL(image.src);
      target.replaceChildren();
      print.disabled = false;
    }
  };
}
