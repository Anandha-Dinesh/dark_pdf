import { getDocument, GlobalWorkerOptions } from "../../vendor/pdfjs/build/pdf.min.mjs";
import { byId } from "./dom.js";

const base = chrome.runtime.getURL("vendor/pdfjs/");
GlobalWorkerOptions.workerSrc = base + "build/pdf.worker.min.mjs";

export function loadPdf(url) {
  const task = getDocument({
    url: url.href,
    withCredentials: true,
    docBaseUrl: url.protocol === "file:" ? undefined : url.href,
    isEvalSupported: false,
    cMapUrl: base + "cmaps/",
    cMapPacked: true,
    standardFontDataUrl: base + "standard_fonts/",
    wasmUrl: base + "wasm/",
    iccUrl: base + "iccs/",
  });
  const form = byId("unlock");
  task.onPassword = (submit, reason) => {
    byId("status").textContent = reason === 2 ? "Incorrect password. Try again." : "This PDF is password protected.";
    form.hidden = false;
    byId("password").focus();
    form.onsubmit = event => {
      event.preventDefault();
      form.hidden = true;
      byId("status").textContent = "Opening PDF…";
      submit(byId("password").value);
      form.reset();
    };
  };
  task.onProgress = ({ loaded, total }) => {
    if (total > loaded && form.hidden) {
      byId("status").textContent = "Opening PDF… " + Math.round(100 * loaded / total) + "%";
    }
  };
  return task.promise;
}
