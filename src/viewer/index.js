import { start } from "./app.js";
import { showError } from "./ui.js";

start().catch(error => {
  console.error("NoirPDF could not load this document.", error);
  const local = new URLSearchParams(location.search).get("file")?.startsWith("file:");
  showError(local
    ? "Could not open the local PDF. Check “Allow access to file URLs” in the extension settings."
    : "Unable to open this PDF. Check your connection or sign in, then try again.");
});
