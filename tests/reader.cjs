// Run with Node 22+ and a recent Chromium build. Uses a disposable browser profile.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { PDFDocument, rgb } = require("pdf-lib");
const { PNG } = require("pngjs");

async function fixture(count, form = false) {
  const pdf = await PDFDocument.create();
  for (let i = 1; i <= count; i++) {
    const page = pdf.addPage([612, 792]);
    const dark = i === 2;
    page.drawRectangle({
      x: 0, y: 0, width: 612, height: 792,
      color: dark ? rgb(.06, .08, .12) : rgb(1, 1, 1),
    });
    page.drawText("Night reading " + i, {
      x: 40, y: 670, size: 22, color: dark ? rgb(1, 1, 1) : rgb(0, 0, 0),
    });
    if (form && i === 1) {
      pdf.getForm().createTextField("notes").addToPage(page, { x: 40, y: 500 });
    }
  }
  return Buffer.from(await pdf.save());
}

function pixel(png, x, y) {
  const i = (Math.floor(y) * png.width + Math.floor(x)) * 4;
  return [...png.data.subarray(i, i + 3)];
}

async function run() {
  const sample = await fixture(3);
  const forms = await fixture(1, true);
  const long = await fixture(80);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "noir-test-"));
  const local = path.join(dir, "local.pdf");
  fs.writeFileSync(local, sample);
  const server = http.createServer((req, res) => {
    if (req.url === "/denied.pdf") {
      res.writeHead(403);
      res.end("Access denied");
      return;
    }
    if (req.url === "/favicon.ico") return res.writeHead(404).end();
    const data = req.url === "/forms.pdf" ? forms : req.url === "/large.pdf" ? long : sample;
    res.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": data.length, "Cache-Control": "no-store" });
    res.flushHeaders();
    setTimeout(() => res.end(data), req.url.startsWith("/slow.pdf") ? 650 : 0);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/";
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext("", {
      executablePath: process.env.CHROME_PATH,
      channel: process.env.CHROME_PATH ? undefined : "chromium",
      headless: true,
      args: ["--enable-unsafe-extension-debugging"],
      ignoreDefaultArgs: ["--disable-extensions"],
      viewport: { width: 1200, height: 800 },
    });
    const cdp = await ctx.browser().newBrowserCDPSession();
    const extension = await cdp.send("Extensions.loadUnpacked", { path: path.resolve(__dirname, "..") });
    const prefix = "chrome-extension://" + extension.id + "/viewer.html";
    if (!ctx.serviceWorkers().length) await ctx.waitForEvent("serviceworker");
    const page = ctx.pages()[0];
    page.setDefaultTimeout(8000);
    await ctx.serviceWorkers()[0].evaluate(() => chrome.runtime.getManifest().name);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    async function open(file, ready = true) {
      const url = file.startsWith("file:") ? file : base + file;
      await page.goto("data:text/html,<body style='background:%23101216'></body>");
      await page.goto(url, { waitUntil: "commit" }).catch(error => {
        if (!error.message.includes("ERR_ABORTED")) throw error;
      });
      await page.waitForFunction(([viewer, target]) =>
        location.href.startsWith(viewer) && new URLSearchParams(location.search).get("file") === target,
      [prefix, url]);
      if (ready) await rendered();
    }
    async function rendered() {
      await page.waitForSelector("#loading[hidden]", { state: "attached" });
      await page.waitForSelector(".page[data-tone] canvas");
    }
    const screenshot = async () => PNG.sync.read(await page.screenshot());
    const menu = async id => {
      await page.click("#more");
      await page.click("#" + id);
    };

    await open("slow.pdf#zoom=50", false);
    await page.waitForSelector("#loading");
    assert.ok(Math.max(...pixel(await screenshot(), 600, 270)) < 50);
    await rendered();
    await page.waitForSelector('#viewer .page[data-page-number="2"][data-tone="original"]');
    await page.waitForSelector("#thumbnails canvas");
    const paper = page.locator("#viewer .page").first();
    assert.ok(page.workers().some(worker => worker.url().endsWith("/build/pdf.worker.min.mjs")),
      "Expected a local PDF.js worker");
    const bounds = await paper.boundingBox();
    assert.equal(bounds.width, 408);
    const a = await screenshot();
    for (const [x, y] of [[310, 300], [690, bounds.y + bounds.height + 6], [89, 770], [690, 350], [690, 690]]) {
      assert.ok(Math.max(...pixel(a, x, y)) < 60, "Bright region at " + x + "," + y);
    }
    await page.fill("#strength", "1");
    const b = await screenshot();
    assert.deepEqual(pixel(a, 310, 300), pixel(b, 310, 300));
    assert.ok(pixel(b, 690, 350)[0] < pixel(a, 690, 350)[0]);
    await page.selectOption("#mode", "original");
    const c = await screenshot();
    assert.equal(pixel(c, 690, 350)[0], 255);
    assert.deepEqual(pixel(a, 310, 300), pixel(c, 310, 300));
    await page.selectOption("#mode", "dim");
    assert.ok(pixel(await screenshot(), 690, 350)[0] < 150);
    await page.selectOption("#mode", "auto");
    console.log("PASS  Loading, paper, gutters, gaps, sidebar, intensity, modes and dark slide");

    await page.click("#thumbnails button:nth-child(2)");
    await page.waitForFunction(() => document.querySelector("#page").value === "2");
    await page.click("#plus");
    assert.ok((await paper.boundingBox()).width > 408);
    await page.click("#minus");
    await menu("rotate");
    await page.waitForFunction(() => {
      const p = document.querySelector(".page");
      return p.offsetWidth > p.offsetHeight;
    });
    await menu("focus");
    assert.equal(await page.isVisible("header"), false);
    await page.keyboard.press("Escape");
    assert.equal(await page.isVisible("header"), true);
    await page.keyboard.press("Control+f");
    await page.fill("#query", "Night reading");
    await page.waitForFunction(() => document.querySelector("#matches").textContent.endsWith("/ 3"));
    await page.click("#next");
    await page.waitForSelector(".highlight.selected");
    await page.keyboard.press("Escape");
    assert.match(await page.locator(".textLayer").first().textContent(), /Night reading/);
    console.log("PASS  Thumbnails, zoom, rotation, focus, text layer and search");

    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
    assert.equal(download.suggestedFilename(), "slow.pdf");
    assert.equal(Buffer.compare(fs.readFileSync(await download.path()), sample), 0);
    // Capture the actual print DOM at the browser dialog boundary.
    await page.evaluate(() => {
      window.print = () => {
        window.printed = [...document.querySelectorAll("#printPages img")].map(i => i.naturalWidth);
      };
    });
    await page.keyboard.press("Control+p");
    await page.waitForFunction(() => window.printed?.length === 3);
    assert.ok(await page.evaluate(() => window.printed.every(width => width > 0)));
    const [original] = await Promise.all([ctx.waitForEvent("page"), page.click("#openOriginal")]);
    await original.waitForURL(base + "slow.pdf#zoom=50");
    await original.waitForTimeout(400);
    assert.equal(original.url(), base + "slow.pdf#zoom=50");
    await original.close();
    console.log("PASS  Download bytes, three print images and native original bypass");

    await open("book.pdf#page=2&zoom=75");
    assert.equal(await page.inputValue("#page"), "2");
    assert.equal(await page.inputValue("#strength"), "1");
    assert.equal(await page.inputValue("#scale"), "0.75");
    await menu("resume");
    await page.keyboard.press("Escape");
    await page.click("#thumbnails button:nth-child(3)");
    await page.waitForTimeout(650);
    await open("book.pdf");
    assert.equal(await page.inputValue("#page"), "3");
    assert.equal(await page.inputValue("#scale"), "0.75");
    await menu("clear");
    await open("document");
    assert.equal(await page.inputValue("#page"), "1");
    console.log("PASS  Deep links, saved settings, resume, clear and MIME-only PDF");

    await open("forms.pdf");
    const input = page.locator(".annotationLayer input").first();
    await input.fill("Test note");
    const [filled] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
    const saved = await PDFDocument.load(fs.readFileSync(await filled.path()));
    assert.equal(saved.getForm().getTextField("notes").getText(), "Test note");
    await menu("annotate");
    await page.waitForSelector(".annotationEditorLayer:not(.disabled)");
    await page.mouse.click(475, 315);
    await page.keyboard.type("Test annotation");
    await page.click("#done");
    const [annotated] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
    const edited = await PDFDocument.load(fs.readFileSync(await annotated.path()));
    assert.ok(edited.getPage(0).node.Annots().size() >= 2, "New annotation was not saved");
    console.log("PASS  Text annotation saved with form");
    await open("large.pdf");
    assert.equal(await page.textContent("#total"), "80");
    assert.ok(await page.locator("#viewer canvas").count() < 15);
    await page.fill("#page", "70");
    await page.press("#page", "Enter");
    await page.waitForSelector('.page[data-page-number="70"][data-tone] canvas');
    console.log("PASS  Filled form saved, lazy canvas rendering and page 70 jump");

    await page.setViewportSize({ width: 390, height: 750 });
    await open(pathToFileURL(local).href);
    assert.equal(await page.inputValue("#scale"), "page-width");
    assert.ok(await page.evaluate(() => {
      const c = document.querySelector("#container");
      return c.scrollWidth <= c.clientWidth && document.body.scrollWidth <= innerWidth;
    }));
    await open("denied.pdf", false);
    await page.waitForSelector("#retry");
    assert.ok(Math.max(...pixel(await screenshot(), 180, 260)) < 50);
    assert.deepEqual(errors, []);
    console.log("PASS  Local PDF, narrow fit, dark 403 error and no uncaught page errors");
  } finally {
    await ctx?.close();
    server.close();
    fs.unlinkSync(local);
    fs.rmdirSync(dir);
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
