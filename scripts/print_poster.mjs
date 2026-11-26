// Export the printable poster (site/print/) to a vector PDF + a PNG preview with headless Chrome.
// Needs the site served locally first:  python3 -m http.server 8765 --directory site
// Usage: node scripts/print_poster.mjs [outDir]   → outDir/夜遊圍園_地圖_A2.pdf and _preview.png
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
const outDir = process.argv[2] || "print";
mkdirSync(outDir, { recursive: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-port=9337", "--user-data-dir=/tmp/tsw-print-prof", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 40; i++) { try { const t = (await (await fetch("http://127.0.0.1:9337/json")).json()).find((x) => x.type === "page"); if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); break; } } catch {} await sleep(250); }
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
try {
  // 594 mm ≈ 2245 CSS px
  await send("Emulation.setDeviceMetricsOverride", { width: 2245, height: 1588, deviceScaleFactor: 1, mobile: false });
  await send("Page.enable");
  await send("Page.navigate", { url: "http://localhost:8765/print/" });
  for (let i = 0; i < 120; i++) {
    const r = await send("Runtime.evaluate", { expression: "document.body && document.body.dataset.ready", returnByValue: true });
    if (r.result.result.value === "1") break;
    await sleep(250);
  }
  await sleep(800);
  const pdf = await send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  writeFileSync(`${outDir}/夜遊圍園_地圖_A2.pdf`, Buffer.from(pdf.result.data, "base64"));
  await send("Runtime.evaluate", { expression: "document.body.style.padding='0';document.body.style.background='#F4EADA'" });
  await send("Emulation.setDeviceMetricsOverride", { width: 2245, height: 1588, deviceScaleFactor: 2, mobile: false });
  await sleep(600);
  const png = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 2245, height: 1588, scale: 1 } });
  writeFileSync(`${outDir}/夜遊圍園_地圖_A2_preview.png`, Buffer.from(png.result.data, "base64"));
  console.log("wrote", outDir);
} finally { ws.close(); chrome.kill(); }
