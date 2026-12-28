import { DEFAULT_SETTINGS, POSITION_PREFIX, STORAGE_KEY } from "./config.js";

export async function loadSettings() {
  const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    strength: Number.isFinite(stored?.strength)
      ? Math.max(0.65, Math.min(1, stored.strength)) : DEFAULT_SETTINGS.strength,
    mode: ["auto", "dark", "dim"].includes(stored?.mode) ? stored.mode : "auto",
  };
}

export function saveSettings(settings) {
  // Full brightness is an explicit choice for the current tab only.
  return chrome.storage.local.set({
    [STORAGE_KEY]: { ...settings, mode: settings.mode === "original" ? "auto" : settings.mode },
  });
}

export async function clearPositions() {
  const keys = Object.keys(await chrome.storage.local.get(null));
  await chrome.storage.local.remove(keys.filter(key => key.startsWith(POSITION_PREFIX)));
}

export async function setupPosition(pdf, viewer, events, settings, url) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[STORAGE_KEY]) {
      settings.resume = !!changes[STORAGE_KEY].newValue?.resume;
      document.getElementById("resume").checked = settings.resume;
    }
  });
  const key = POSITION_PREFIX + pdf.fingerprints[0];
  const saved = settings.resume && (await chrome.storage.local.get(key))[key];
  const params = new URLSearchParams(url.hash.slice(1));
  const page = Number(params.get("page") || saved?.page || 1);
  const zoom = params.get("zoom")?.split(",")[0];
  const view = params.get("view");
  const fit = view === "FitH" ? "page-width" : view === "Fit" ? "page-fit" : null;
  const scale = ["page-width", "page-fit"].includes(zoom) ? zoom :
    Number(zoom) > 0 ? Math.max(.1, Math.min(10, Number(zoom) / 100)) :
    fit || saved?.scale;

  let timer;
  function save() {
    clearTimeout(timer);
    if (!settings.resume || !viewer.pagesCount) return;
    chrome.storage.local.set({
      [key]: { page: viewer.currentPageNumber, scale: viewer.currentScaleValue },
    });
  }
  events.on("updateviewarea", () => {
    clearTimeout(timer);
    if (settings.resume) timer = setTimeout(save, 400);
  });
  window.addEventListener("pagehide", save);
  return {
    page: Number.isInteger(page) && page >= 1 && page <= pdf.numPages ? page : 1,
    scale,
  };
}
