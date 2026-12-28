# NoirPDF

NoirPDF is a Manifest V3 extension for reading PDFs in a dark room. It uses a local copy of Mozilla PDF.js. The toolbar, thumbnails panel, page gaps, scrollbars and loading screen stay dark independently of the page filter.

## Install or update

1. Open `chrome://extensions` and enable Developer mode.
2. Click **Load unpacked** and choose the directory containing `manifest.json` (here, `D:\noir_pdf`). If it is already loaded, click **Reload** on the NoirPDF card.
3. To read local files, enable **Allow access to file URLs** under Details.
4. Reopen a PDF. No runtime package installation or build step is required.

## Reading

- **Auto** samples each rendered page and its edges. It darkens light paper and leaves already-dark pages alone. **Dark** forces inversion. **Dim original** preserves the color relationships of charts and photos at lower brightness. **Original** restores page colors for the current tab. These settings do not recolor the source file.
- **Intensity** adjusts inversion on light pages. **More options → Surroundings** changes the background between Midnight, Charcoal and Black. Other than Original, the selected mode, strength and surroundings persist locally.
- Use the sidebar, page number, zoom controls, Fit width or Fit page. The default zoom fits narrow windows automatically. PDF links with `#page=2&zoom=75` or `#view=FitH` are supported.
- **More options** includes focus mode, rotation, annotation and print. Press Escape to return from focus mode. Use Ctrl+F for search, Ctrl+S for download, Ctrl+P for print, and Ctrl with + or - for zoom.
- Use **Annotate PDF** to add text, draw or highlight. Download a copy to keep edits and form values before closing the tab. **Open original** opens the source in a separate tab using the browser viewer.
- **Remember page and zoom** is optional and off initially. Positions are stored locally using the PDF fingerprint. **Clear saved positions** removes the records and turns off resume. Explicit page and zoom parameters take priority over saved values.

## How it works

The service worker intercepts likely PDF navigations and retains a response content-type fallback. The extension viewer requests the document with credentials and runs PDF.js with a packaged worker, fonts, CMaps, ICC data and image decoders. The extension needs WebAssembly for the bundled PDF.js decoders. The viewer does not enable PDF scripting. The PDF is never sent to a conversion service.

PDF.js schedules page canvases around the viewport. Previews render on demand as the thumbnail panel scrolls. The page background is dark before rendering, and the viewer reveals the canvas once its color mode is set. Text, links and form elements use separate PDF.js layers.

## Limits

- Page detection is approximate. Use Dim original or Original for mixed photos, charts or unusual backgrounds. The filter acts on a whole page.
- Browser UI outside the viewer, sites that require a special login or a one-use URL, and browser-managed downloads can behave differently. Try Open original if a source refuses a second request.
- Printing prepares a raster image for each page, which can use substantial memory on large PDFs. Use the extension print command or Ctrl+P. Open original for native print features, advanced editing or unsupported forms.

## Browser regression tests

The extension runs without Node. For tests use Node 22 or later and a recent Chrome or Chromium supporting `Extensions.loadUnpacked` over a debugging pipe. The test uses a disposable profile and synthetic local PDFs.

Install the test-only packages in a separate directory so they are outside the unpacked extension. Example in PowerShell, starting at the repository root

```powershell
$deps = Join-Path $env:TEMP "noir-test-deps"
npm.cmd install --prefix $deps playwright@1.62.1 pdf-lib@1.17.1 pngjs@7.0.0
$env:NODE_PATH = Join-Path $deps "node_modules"
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
node tests/reader.cjs
```

The suite samples actual screenshots, checks page and margin colors, exercises controls and downloads, and inspects edited PDFs. It intercepts the print dialog to inspect the prepared images. For manual review, test a delayed PDF, an already-dark slide, a scanned page and a password-protected file. Check transitions from a dark tab, resizing, Ctrl+P and an unavailable link.

## PDF.js bundle

`vendor/pdfjs` contains the unmodified runtime files from `pdfjs-dist@5.6.205` under the bundled Apache 2.0 license and resource licenses. When upgrading, replace the following files together from the same npm package, then rerun the browser suite.

- `LICENSE`, `build/pdf.min.mjs`, `build/pdf.worker.min.mjs`
- `web/pdf_viewer.mjs`, `web/pdf_viewer.css`, `web/images/`
- `cmaps/`, `iccs/`, `standard_fonts/`, `wasm/`
