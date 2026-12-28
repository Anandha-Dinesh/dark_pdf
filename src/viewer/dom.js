export const byId = id => document.getElementById(id);
export const narrow = matchMedia("(max-width: 760px)");

export function sourceUrl() {
  try {
    const url = new URL(new URLSearchParams(location.search).get("file"));
    return ["http:", "https:", "file:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

export function filenameFor(url) {
  let name = url.pathname.split("/").pop() || "Document";
  try { name = decodeURIComponent(name); } catch { /* Keep malformed escapes. */ }
  name = name.replace(/[\\/:*?"<>|]/g, "_");
  return /\.pdf$/i.test(name) ? name : name + ".pdf";
}
