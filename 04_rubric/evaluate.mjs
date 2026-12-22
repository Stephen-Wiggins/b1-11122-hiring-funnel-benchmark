import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SOL_DIR = path.join(ROOT, "03_reference_solution");
const require = createRequire(path.join(SOL_DIR, "package.json"));
const { chromium } = require("playwright");
const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function sha256(fp) { return crypto.createHash("sha256").update(fs.readFileSync(fp)).digest("hex"); }
function lum(rgb) {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return 0;
  const c = [Number(m[1]), Number(m[2]), Number(m[3])].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function cr(a, b) {
  const l1 = lum(a), l2 = lum(b);
  return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
}
async function waitServer(url) {
  const st = Date.now();
  while (Date.now() - st < 15000) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Preview server timeout");
}

async function run() {
  const results = [];
  const rec = (id, ok, detail) => results.push({ id, status: ok ? "PASS" : "FAIL", detail });

  const aSha = sha256(path.join(ROOT, "02_assets/data/pipeline_stages.json"));
  const bSha = sha256(path.join(SOL_DIR, "src/data/pipeline_stages.json"));
  rec("Q-10", aSha === bSha, `parity=${aSha === bSha}`);

  let buildOk = false;
  try {
    execSync("npm run typecheck && npm run build", { cwd: SOL_DIR, stdio: "pipe" });
    buildOk = fs.existsSync(path.join(SOL_DIR, "dist/index.html"));
  } catch {}
  rec("Q-09", buildOk, `tscAndViteBuildExit0=${buildOk}`);

  const rawRows = JSON.parse(fs.readFileSync(path.join(ROOT, "02_assets/data/pipeline_stages.json"), "utf-8"));
  const proc = spawn("npm", ["run", "preview"], { cwd: SOL_DIR, stdio: "ignore", detached: true });
  const baseUrl = "http://127.0.0.1:4193";
  let browser;
  try {
    await waitServer(baseUrl);
    browser = await chromium.launch(fs.existsSync(MAC_CHROME) ? { executablePath: MAC_CHROME, headless: true } : { headless: true });
    const ssDir = path.join(ROOT, "docs/screenshots");
    fs.mkdirSync(ssDir, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const consoleErr = [], pageErr = [];
    page.on("console", (m) => { if (m.type() === "error") consoleErr.push(m.text()); });
    page.on("pageerror", (e) => pageErr.push(String(e)));

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="topbar"]');

    const hdrBg = await page.$eval('[data-testid="topbar"]', (el) => getComputedStyle(el).backgroundColor);
    rec("V-01", hdrBg === "rgb(39, 28, 25)", `headerBg=${hdrBg}`);

    const deskSW = await page.evaluate(() => document.documentElement.scrollWidth);
    rec("V-10", deskSW <= 1440, `scrollW=${deskSW}/1440`);

    const kTot = await page.textContent('[data-testid="kpi-total"]');
    const kPct = await page.textContent('[data-testid="kpi-alert-pct"]');
    const kDone = await page.textContent('[data-testid="kpi-done"]');
    rec("V-02", kTot === "120" && kPct === "60.0%" && kDone === "40", `KPI=${kTot}/${kPct}/${kDone}`);
    rec("Q-02", kTot === "120" && kPct === "60.0%" && kDone === "40", `${kTot}/${kDone}/${kPct}`);

    const renderedWeeks = await page.$$eval(".week-bar", (els) =>
      els.map((el) => ({ w: el.getAttribute("data-week"), n: Number(el.getAttribute("data-normal")), a: Number(el.getAttribute("data-alert")) }))
    );
    const expectedMap = {};
    for (const r of rawRows) {
      if (!expectedMap[r.weekBucket]) expectedMap[r.weekBucket] = { n: 0, a: 0 };
      if (r.daysInStage > 14) expectedMap[r.weekBucket].a++;
      else expectedMap[r.weekBucket].n++;
    }
    const allWeeksExact = renderedWeeks.length === 12 && renderedWeeks.every((w) => expectedMap[w.w]?.n === w.n && expectedMap[w.w]?.a === w.a);
    rec("V-03", allWeeksExact, `weeklyBars=${renderedWeeks.length}, allWeeksExact=${allWeeksExact}`);

    
    // V-04: Verify funnel widths strictly proportional to headcountSlots sum (no idx distortion!) & explicit zero stage handling under filter
    const funnelRows = await page.$$eval("[data-entity-item]", (els) => els.map((e) => ({
      st: e.getAttribute("data-entity-item"),
      slots: Number(e.getAttribute("data-slot-sum")),
      w: Number(e.getAttribute("data-funnel-width"))
    })));
    const expSums = Object.fromEntries(["Applied","Screen","Technical","Onsite","Offer"].map((st) => [st, rawRows.filter((r) => r.stage === st).reduce((s, r) => s + r.headcountSlots, 0)]));
    const maxS = Math.max(1, ...Object.values(expSums));
    const widthExact = funnelRows.length === 5 && funnelRows.every((f) => f.slots === expSums[f.st] && f.w === Math.round((expSums[f.st] / maxS) * 340));
    await page.click('[data-testid="range-7D"]');
    const f7Widths = await page.$$eval("[data-entity-item]", (els) => els.map((e) => ({
      st: e.getAttribute("data-entity-item"),
      slots: Number(e.getAttribute("data-slot-sum")),
      w: Number(e.getAttribute("data-funnel-width"))
    })));
    const equalZeroOk = f7Widths.every((f) => f.slots === 0 ? f.w === 0 : f.w > 0);
    await page.click('[data-testid="range-90D"]');
    rec("V-04", widthExact && equalZeroOk, `proportional=${widthExact}, wApplied=${funnelRows[0]?.w}, wOffer=${funnelRows[4]?.w}`);


    const donCnt = await page.locator(".donut-seg").count();
    rec("V-05", donCnt === 3, `donutSegs=${donCnt}`);
    const trdCnt = await page.locator(".trend-node").count();
    rec("V-06", trdCnt === 12, `trendNodes=${trdCnt}`);
    const pillVis = await page.locator('[data-testid="pill-badge"]').isVisible();
    rec("V-07", pillVis, `pill=${pillVis}`);

    const hdrSt = await page.$eval('[data-testid="topbar"]', (el) => ({ fg: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor }));
    const pillSt = await page.$eval('[data-testid="pill-badge"]', (el) => ({ fg: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor }));
    const hdrCR = cr(hdrSt.fg, hdrSt.bg), pillCR = cr(pillSt.fg, pillSt.bg);
    rec("V-12", hdrCR >= 4.5 && pillCR >= 4.5, `header=${hdrCR}:1, pill=${pillCR}:1`);

    await page.hover('.week-bar >> nth=0');
    const hvTxt = await page.textContent('[data-testid="hover-info"]');
    rec("F-07", Boolean(hvTxt && hvTxt.includes("W01:")), `hover=${hvTxt}`);
    await page.screenshot({ path: path.join(ssDir, "01_dashboard_overview.png"), fullPage: true });

    await page.click('[data-testid="range-7D"]');
    const k7 = await page.textContent('[data-testid="kpi-total"]');
    const w7 = await page.$$eval(".week-bar", (els) => els.map((e) => Number(e.getAttribute("data-normal")) + Number(e.getAttribute("data-alert"))));
    await page.click('[data-testid="range-30D"]');
    const k30 = await page.textContent('[data-testid="kpi-total"]');
    await page.click('[data-testid="range-90D"]');
    const k90 = await page.textContent('[data-testid="kpi-total"]');
    rec("F-01", k7 === "10" && w7.length === 1 && w7[0] === 10 && k30 === "40" && k90 === "120", `7D=${k7}/30D=${k30}/90D=${k90}`);
    rec("Q-03", k7 === "10" && k30 === "40", `7D=${k7}, 30D=${k30}`);

    await page.click('[data-testid="tier-Direct"]');
    const tierCnt = await page.textContent('[data-testid="kpi-total"]');
    rec("F-02", tierCnt === "40", `tier=Direct:${tierCnt}`);
    await page.click('[data-testid="tier-ALL"]');
    const allBack = await page.textContent('[data-testid="kpi-total"]');
    rec("F-03", allBack === "120", `resetTier=${allBack}`);

    await page.$eval('[data-testid="thresh-slider"]', (el, val) => {
      const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      s.call(el, String(val));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, 7);
    const pctLow = await page.textContent('[data-testid="kpi-alert-pct"]');
    await page.$eval('[data-testid="thresh-slider"]', (el, val) => {
      const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      s.call(el, String(val));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, 28);
    const pctHigh = await page.textContent('[data-testid="kpi-alert-pct"]');
    rec("F-13", pctLow === "80.0%" && pctHigh === "20.0%", `low=${pctLow}, high=${pctHigh}`);
    rec("Q-04", pctLow === "80.0%" && pctHigh === "20.0%", `low=${pctLow}, high=${pctHigh}`);

    await page.click('[data-testid="reset-btn"]');
    await page.click('[data-entity-item="Technical"]');
    const entTotal = await page.textContent('[data-testid="kpi-total"]');
    const otherOpacity = await page.$eval('[data-entity-item="Applied"]', (el) => getComputedStyle(el).opacity);
    rec("F-04", entTotal === "24", `entity=${entTotal}`);
    rec("V-08", otherOpacity === "0.4", `dimOpacity=${otherOpacity}`);
    await page.screenshot({ path: path.join(ssDir, "02_filtered_state.png"), fullPage: true });

    await page.click('[data-testid="tier-Direct"]');
    const bothCnt = await page.textContent('[data-testid="kpi-total"]');
    rec("F-05", bothCnt === "8", `both=${bothCnt}`);
    rec("Q-05", entTotal === "24", `entOnly=${entTotal}`);
    rec("Q-06", bothCnt === "8", `combined=${bothCnt}`);

    const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-testid="export-csv-btn"]')]);
    const buf = fs.readFileSync(await dl.path());
    const hasBom = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
    const lines = buf.slice(3).toString("utf-8").trim().split("\n");
    const header = lines[0];
    const dataLines = lines.slice(1);
    const expectedRows = rawRows
      .filter((r) => r.stage === "Technical" && r.source === "Direct")
      .sort((a, b) => a.id.localeCompare(b.id));
    const expectedHeader = "record_id,stage,source,daysInStage,rubricScore,headcountSlots,is_alert,age_days,week_bucket,review_status";
    const rowsExact = header === expectedHeader && dataLines.length === expectedRows.length && expectedRows.every((r, idx) => {
      const cols = dataLines[idx].split(",");
      const expAlert = r.daysInStage > 14 ? "STALLED" : "ON_TRACK";
      return cols.length === 10 && cols[0] === r.id && cols[1] === r.stage && cols[2] === r.source && cols[3] === String(r.daysInStage) && cols[4] === String(r.rubricScore) && cols[5] === String(r.headcountSlots) && cols[6] === expAlert && cols[7] === String(r.ageDays) && cols[8] === r.weekBucket && cols[9] === r.reviewStatus;
    });
    rec("F-14", hasBom && rowsExact, `bom=${hasBom}, rows=${dataLines.length}, exactMatch=${rowsExact}`);
    rec("Q-07", hasBom && rowsExact, `bom=${hasBom}, rows=${dataLines.length}, exactMatch=${rowsExact}`);

    await page.click('[data-testid="reset-btn"]');
    const cleared = await page.textContent('[data-testid="kpi-total"]');
    rec("F-06", cleared === "120", `cleared=${cleared}`);

    await page.click('[data-testid="tick-btn"]');
    const tickTxt = await page.textContent('[data-testid="tick-btn"]');
    rec("F-11", Boolean(tickTxt && tickTxt.includes("#1")), `tick=${tickTxt}`);
    await page.click('[data-testid="play-btn"]');
    const playTxt = await page.textContent('[data-testid="play-btn"]');
    rec("F-12", Boolean(playTxt && playTxt.includes("暂停")), `play=${playTxt}`);
    await page.click('[data-testid="play-btn"]');

    await page.click('tbody tr >> nth=0');
    await page.waitForSelector('[role="dialog"]');
    rec("F-08", await page.locator('[role="dialog"]').isVisible(), `dialog=true`);
    const curveNodes = await page.locator(".curve-circle").count();
    rec("V-09", curveNodes === 12, `curveCircles=${curveNodes}`);
    await page.click('[data-testid="mark-done-btn"]');
    await page.screenshot({ path: path.join(ssDir, "03_detail_drawer.png"), fullPage: true });
    const firstStatus = await page.textContent('tbody tr >> nth=0 >> td:nth-child(6)');
    rec("F-09", firstStatus === "Approved", `status=${firstStatus}`);

    await page.keyboard.press("Escape");
    const escOk = (await page.locator('[role="dialog"]').count()) === 0;
    await page.click('tbody tr >> nth=0');
    await page.click('[data-testid="drawer-close"]');
    const btnOk = (await page.locator('[role="dialog"]').count()) === 0;
    await page.click('tbody tr >> nth=0');
    await page.click('[data-testid="drawer-backdrop"]', { position: { x: 10, y: 10 } });
    const bgOk = (await page.locator('[role="dialog"]').count()) === 0;
    rec("F-10", escOk && btnOk && bgOk, `esc=${escOk},btn=${btnOk},bg=${bgOk}`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    const mobSW = await page.evaluate(() => document.documentElement.scrollWidth);
    rec("V-11", mobSW <= 390, `mobScrollW=${mobSW}/390`);
    rec("Q-08", deskSW <= 1440 && mobSW <= 390, `desk=${deskSW}, mob=${mobSW}`);
    await page.screenshot({ path: path.join(ssDir, "04_dashboard_mobile_390.png"), fullPage: true });

    rec("Q-01", consoleErr.length === 0 && pageErr.length === 0, `consoleErr=${consoleErr.length}, pageErr=${pageErr.length}`);

    const passed = results.filter((r) => r.status === "PASS").length;
    console.log(JSON.stringify({ benchmark: "B1-11122 TalentPrism ATS", total: results.length, passed, failed: results.length - passed, results }, null, 2));
    if (passed !== 36) process.exit(1);
  } finally {
    if (browser) await browser.close();
    try { process.kill(-proc.pid); } catch {}
  }
}
run().catch((e) => { console.error(e); process.exit(1); });
