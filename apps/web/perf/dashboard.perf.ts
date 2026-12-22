import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type Browser, type CDPSession, type Page } from "@playwright/test";
import { LOAD_PROFILE } from "../playwright.perf.config";

type PerfEntryCollector = {
  commitTimestamps: number[];
  longTasks: { startTime: number; duration: number }[];
  longFrames: { startTime: number; duration: number; blockingDuration: number }[];
  frameIntervals: number[];
  firstRowsTime: number | null;
  flush: () => void;
  startFrameSampling: () => void;
  stopFrameSampling: () => number[];
};

declare global {
  interface Window {
    __perf: PerfEntryCollector;
    __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown;
  }
}

type MetricValues = Record<string, number>;

type ScenarioOutcome =
  | { status: "completed"; runs: MetricValues[]; median: MetricValues }
  | { status: "did not complete"; reason: string; completedRuns: MetricValues[] };

type TraceEvent = { name: string; ph: string; args?: Record<string, unknown> };

const RUNS = Math.max(1, Number(process.env.PERF_RUNS ?? 5));
const LABEL = process.env.PERF_LABEL ?? "before";
const CPU_THROTTLE_RATE = Number(process.env.PERF_CPU_THROTTLE ?? 1);
const TRACE_DIR = process.env.PERF_TRACE_DIR;
const IS_HEADLESS = process.env.PERF_HEADLESS === "1";
const RESULTS_DIR = path.resolve(import.meta.dirname, "results");

const STREAM_WINDOW_MS = 10_000;
const SETTLE_AFTER_FIRST_DATA_MS = 2_000;
const SCROLL_DISTANCE_PX = 20_000;
const SCROLL_SPEED_PX_PER_SECOND = 2_000;
const LOAD_TIMEOUT_MS = 60_000;
const STREAM_TIMEOUT_MS = 90_000;
const SCROLL_TIMEOUT_MS = 150_000;
const CONTEXT_CLOSE_TIMEOUT_MS = 15_000;

const FRAME_TRACE_CATEGORIES = [
  "-*",
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "blink.user_timing",
].join(",");

function installPerfCollectors() {
  const perf: PerfEntryCollector = {
    commitTimestamps: [],
    longTasks: [],
    longFrames: [],
    frameIntervals: [],
    firstRowsTime: null,
    flush: () => {},
    startFrameSampling: () => {},
    stopFrameSampling: () => [],
  };
  window.__perf = perf;

  const renderers = new Map<number, unknown>();
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers,
    inject(renderer: unknown) {
      const rendererId = renderers.size + 1;
      renderers.set(rendererId, renderer);
      return rendererId;
    },
    onCommitFiberRoot() {
      perf.commitTimestamps.push(performance.now());
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
  };

  const recordEntry = (entry: PerformanceEntry) => {
    if (entry.entryType === "longtask") {
      perf.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
    } else {
      const { blockingDuration } = entry as PerformanceEntry & { blockingDuration: number };
      perf.longFrames.push({
        startTime: entry.startTime,
        duration: entry.duration,
        blockingDuration,
      });
    }
  };
  const observers = ["longtask", "long-animation-frame"]
    .filter((type) => PerformanceObserver.supportedEntryTypes.includes(type))
    .map((type) => {
      const observer = new PerformanceObserver((list) => list.getEntries().forEach(recordEntry));
      observer.observe({ type, buffered: true });
      return observer;
    });
  perf.flush = () => {
    for (const observer of observers) observer.takeRecords().forEach(recordEntry);
  };

  const rowsObserver = new MutationObserver(() => {
    if (!document.querySelector('section[aria-label="Quotes table"] tbody tr')) return;
    rowsObserver.disconnect();
    requestAnimationFrame(() => {
      perf.firstRowsTime = performance.now();
    });
  });
  rowsObserver.observe(document, { childList: true, subtree: true });

  let isSampling = false;
  let previousTimestamp = 0;
  const sampleFrame = (timestamp: number) => {
    if (previousTimestamp) perf.frameIntervals.push(timestamp - previousTimestamp);
    previousTimestamp = timestamp;
    if (isSampling) requestAnimationFrame(sampleFrame);
  };
  perf.startFrameSampling = () => {
    perf.frameIntervals.length = 0;
    previousTimestamp = 0;
    isSampling = true;
    requestAnimationFrame(sampleFrame);
  };
  perf.stopFrameSampling = () => {
    isSampling = false;
    return perf.frameIntervals.slice();
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const lower = sorted[middle - 1] ?? 0;
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 0 ? (lower + upper) / 2 : upper;
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function medianOfRuns(runs: MetricValues[]): MetricValues {
  const metricNames = Object.keys(runs[0] ?? {});
  return Object.fromEntries(
    metricNames.map((metricName) => [
      metricName,
      roundTo(median(runs.map((run) => run[metricName] ?? 0)), 3),
    ]),
  );
}

function withTimeout<Value>(promise: Promise<Value>, timeoutMs: number): Promise<Value> {
  promise.catch(() => {});
  return new Promise<Value>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timed out after ${timeoutMs / 1000} s`)),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function openPerfPage(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(installPerfCollectors);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable", { timeDomain: "timeTicks" });
  if (CPU_THROTTLE_RATE > 1) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE_RATE });
  }
  return { context, page, cdp };
}

async function waitForFirstData(page: Page): Promise<{ firstDataMs: number; firstRowsMs: number }> {
  await page.goto("/", { waitUntil: "commit" });
  const firstDataMs = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const [existingMark] = performance.getEntriesByName("dashboard:first-data");
        if (existingMark) {
          resolve(existingMark.startTime);
          return;
        }
        new PerformanceObserver((list, observer) => {
          const mark = list.getEntriesByName("dashboard:first-data")[0];
          if (mark) {
            observer.disconnect();
            resolve(mark.startTime);
          }
        }).observe({ type: "mark", buffered: true });
      }),
  );
  await page.waitForFunction(() => window.__perf.firstRowsTime !== null, null, {
    timeout: 0,
    polling: "raf",
  });
  const firstRowsMs = await page.evaluate(() => window.__perf.firstRowsTime ?? 0);
  return { firstDataMs, firstRowsMs };
}

async function readRendererMetrics(cdp: CDPSession): Promise<MetricValues> {
  const { metrics } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(metrics.map((metric) => [metric.name, metric.value]));
}

async function readWindowSummary(page: Page, windowStartTime: number, windowEndTime: number) {
  return page.evaluate(
    ({ startTime, endTime }) => {
      window.__perf.flush();
      const { commitTimestamps, longTasks, longFrames } = window.__perf;
      const isInWindow = (time: number) => time >= startTime && time < endTime;
      const tasksInWindow = longTasks.filter((task) => isInWindow(task.startTime));
      const framesInWindow = longFrames.filter((frame) => isInWindow(frame.startTime));
      return {
        reactCommits: commitTimestamps.filter(isInWindow).length,
        longAnimationFrameCount: framesInWindow.length,
        longAnimationFrameBlockingMs: framesInWindow.reduce(
          (sum, frame) => sum + frame.blockingDuration,
          0,
        ),
        longTaskCount: tasksInWindow.length,
        longTaskBlockingMs: tasksInWindow.reduce(
          (sum, task) => sum + Math.max(0, task.duration - 50),
          0,
        ),
      };
    },
    { startTime: windowStartTime, endTime: windowEndTime },
  );
}

async function measureLoad(browser: Browser): Promise<MetricValues> {
  const { context, page } = await openPerfPage(browser);
  try {
    return await waitForFirstData(page);
  } finally {
    await closeContext(context);
  }
}

async function measureStream(browser: Browser): Promise<MetricValues> {
  const { context, page, cdp } = await openPerfPage(browser);
  try {
    await waitForFirstData(page);
    await page.waitForTimeout(SETTLE_AFTER_FIRST_DATA_MS);
    const windowStartTime = await page.evaluate(() => performance.now());
    const metricsBefore = await readRendererMetrics(cdp);
    await page.waitForTimeout(STREAM_WINDOW_MS);
    const metricsAfter = await readRendererMetrics(cdp);
    const summary = await readWindowSummary(
      page,
      windowStartTime,
      windowStartTime + STREAM_WINDOW_MS,
    );
    return {
      ...summary,
      scriptSeconds: (metricsAfter.ScriptDuration ?? 0) - (metricsBefore.ScriptDuration ?? 0),
      taskSeconds: (metricsAfter.TaskDuration ?? 0) - (metricsBefore.TaskDuration ?? 0),
    };
  } finally {
    await closeContext(context);
  }
}

async function recordTrace(
  cdp: CDPSession,
  runScenario: () => Promise<void>,
): Promise<TraceEvent[]> {
  const traceEvents: TraceEvent[] = [];
  const handleTraceData = (payload: { value: Record<string, unknown>[] }) =>
    traceEvents.push(...(payload.value as TraceEvent[]));
  cdp.on("Tracing.dataCollected", handleTraceData);
  await cdp.send("Tracing.start", {
    categories: FRAME_TRACE_CATEGORIES,
    transferMode: "ReportEvents",
  });
  try {
    await runScenario();
  } finally {
    const tracingComplete = new Promise<void>((resolve) =>
      cdp.once("Tracing.tracingComplete", () => resolve()),
    );
    await cdp.send("Tracing.end");
    await tracingComplete;
    cdp.off("Tracing.dataCollected", handleTraceData);
  }
  return traceEvents;
}

type FrameReport = { state?: string; affects_smoothness?: boolean };

function summarizeFrameStates(frameStates: string[]) {
  const droppedFrames = frameStates.filter((state) => state === "STATE_DROPPED").length;
  const partialFrames = frameStates.filter((state) => state === "STATE_PRESENTED_PARTIAL").length;
  return {
    frames: frameStates.length,
    droppedFrames,
    partialFrames,
    droppedOrPartialPercent: frameStates.length
      ? (100 * (droppedFrames + partialFrames)) / frameStates.length
      : 0,
  };
}

function summarizeFrames(traceEvents: TraceEvent[]) {
  const frameReports = traceEvents
    .filter((event) => event.name === "PipelineReporter" && event.ph === "b")
    .map(
      (event) => (event.args?.frame_reporter ?? event.args?.chrome_frame_reporter) as FrameReport,
    )
    .filter((report) => report?.state && report.state !== "STATE_NO_UPDATE_DESIRED");
  const smoothFrames = summarizeFrameStates(
    frameReports.filter((report) => report.affects_smoothness).map((report) => report.state ?? ""),
  );
  const allFrames = summarizeFrameStates(frameReports.map((report) => report.state ?? ""));
  return {
    smoothTraceFrames: smoothFrames.frames,
    smoothDroppedFrames: smoothFrames.droppedFrames,
    smoothPartialFrames: smoothFrames.partialFrames,
    smoothDroppedOrPartialPercent: smoothFrames.droppedOrPartialPercent,
    allTraceFrames: allFrames.frames,
    allDroppedOrPartialPercent: allFrames.droppedOrPartialPercent,
  };
}

async function scrollQuotesTable(page: Page, cdp: CDPSession): Promise<void> {
  const scrollContainer = page
    .getByRole("region", { name: "Quotes table" })
    .locator("div:has(> table)");
  await scrollContainer.scrollIntoViewIfNeeded();
  const tableBox = await scrollContainer.boundingBox();
  if (!tableBox) throw new Error("quotes table is not visible");
  const readScrollTop = () => scrollContainer.evaluate((element) => element.scrollTop);
  const scrollTopBefore = await readScrollTop();
  const viewportHeight = page.viewportSize()?.height ?? 720;
  const visibleTop = Math.max(tableBox.y, 0);
  const visibleBottom = Math.min(tableBox.y + tableBox.height, viewportHeight);
  const x = tableBox.x + tableBox.width / 2;
  const y = (visibleTop + visibleBottom) / 2;
  try {
    await cdp.send("Input.synthesizeScrollGesture", {
      x,
      y,
      yDistance: -SCROLL_DISTANCE_PX,
      speed: SCROLL_SPEED_PX_PER_SECOND,
      gestureSourceType: "mouse",
    });
  } catch {
    await page.mouse.move(x, y);
    const stepCount = SCROLL_DISTANCE_PX / 200;
    for (let step = 0; step < stepCount; step++) {
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(16);
    }
  }
  const scrolledPx = (await readScrollTop()) - scrollTopBefore;
  if (scrolledPx < SCROLL_DISTANCE_PX / 2) {
    throw new Error(
      `quotes table scrolled ${scrolledPx} px, expected at least ${SCROLL_DISTANCE_PX / 2} px`,
    );
  }
}

async function measureScroll(
  browser: Browser,
  displayFrameIntervalMs: number,
  shouldSaveTrace: boolean,
): Promise<MetricValues> {
  const { context, page, cdp } = await openPerfPage(browser);
  try {
    await waitForFirstData(page);
    await page.waitForTimeout(SETTLE_AFTER_FIRST_DATA_MS);
    const windowStartTime = await page.evaluate(() => {
      window.__perf.startFrameSampling();
      return performance.now();
    });
    const scrollStartedAt = Date.now();
    const traceEvents = await recordTrace(cdp, () => scrollQuotesTable(page, cdp));
    const scrollSeconds = (Date.now() - scrollStartedAt) / 1000;
    const { windowEndTime, frameIntervals } = await page.evaluate(() => ({
      windowEndTime: performance.now(),
      frameIntervals: window.__perf.stopFrameSampling(),
    }));
    const summary = await readWindowSummary(page, windowStartTime, windowEndTime);

    if (shouldSaveTrace && TRACE_DIR) {
      mkdirSync(TRACE_DIR, { recursive: true });
      writeFileSync(
        path.join(TRACE_DIR, `scroll-trace-${LABEL}.json`),
        JSON.stringify({ traceEvents }),
      );
    }

    await cdp.send("HeapProfiler.collectGarbage");
    const metricsAfterGc = await readRendererMetrics(cdp);
    const missedFrameIntervals = frameIntervals.filter(
      (interval) => interval > 1.5 * displayFrameIntervalMs,
    ).length;
    return {
      ...summarizeFrames(traceEvents),
      rafFps: frameIntervals.length / scrollSeconds,
      rafMedianIntervalMs: median(frameIntervals),
      rafMissedFrames: missedFrameIntervals,
      ...summary,
      jsHeapUsedMb: (metricsAfterGc.JSHeapUsedSize ?? 0) / 1024 / 1024,
      domNodes: metricsAfterGc.Nodes ?? 0,
    };
  } finally {
    await closeContext(context);
  }
}

async function closeContext(context: { close: () => Promise<void> }) {
  await withTimeout(context.close(), CONTEXT_CLOSE_TIMEOUT_MS).catch(() => {});
}

async function runScenario(
  scenarioName: string,
  timeoutMs: number,
  measureRun: (runIndex: number) => Promise<MetricValues>,
): Promise<ScenarioOutcome> {
  const completedRuns: MetricValues[] = [];
  for (let runIndex = -1; runIndex < RUNS; runIndex++) {
    const label = runIndex < 0 ? "warmup" : `run ${runIndex + 1}/${RUNS}`;
    try {
      const run = await withTimeout(measureRun(runIndex), timeoutMs);
      console.log(`[perf] ${scenarioName} ${label} done`);
      if (runIndex >= 0) completedRuns.push(run);
    } catch (error) {
      const reason = `${label}: ${error instanceof Error ? error.message : String(error)}`;
      console.log(`[perf] ${scenarioName} did not complete (${reason})`);
      return { status: "did not complete", reason, completedRuns };
    }
  }
  return { status: "completed", runs: completedRuns, median: medianOfRuns(completedRuns) };
}

async function measureDisplayFrameIntervalMs(browser: Browser): Promise<number> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto("about:blank");
    const intervals = await page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const frameIntervals: number[] = [];
          let previousTimestamp = 0;
          const sampleFrame = (timestamp: number) => {
            if (previousTimestamp) frameIntervals.push(timestamp - previousTimestamp);
            previousTimestamp = timestamp;
            if (frameIntervals.length < 120) requestAnimationFrame(sampleFrame);
            else resolve(frameIntervals);
          };
          requestAnimationFrame(sampleFrame);
        }),
    );
    return median(intervals);
  } finally {
    await closeContext(context);
  }
}

function describeEnvironment(
  browserVersion: string,
  displayFrameIntervalMs: number,
): Record<string, unknown> {
  return {
    timestamp: new Date().toISOString(),
    os: `${os.type()} ${os.release()} (${os.platform()} ${os.arch()})`,
    cpuModel: os.cpus()[0]?.model ?? "unknown",
    cpuCores: os.cpus().length,
    totalMemoryGb: roundTo(os.totalmem() / 1024 ** 3, 1),
    chromeVersion: browserVersion,
    displayRefreshRateHz: roundTo(1000 / displayFrameIntervalMs, 1),
    mode: IS_HEADLESS ? "headless" : "headed",
    cpuThrottleRate: CPU_THROTTLE_RATE,
    loadProfile: LOAD_PROFILE,
    runsPerScenario: RUNS,
    warmupRuns: 1,
  };
}

const METRIC_ROWS: { scenario: string; metric: string; title: string }[] = [
  { scenario: "load", metric: "firstDataMs", title: "Time to first data (snapshot arrival), ms" },
  { scenario: "load", metric: "firstRowsMs", title: "Time to first table rows rendered, ms" },
  { scenario: "stream", metric: "reactCommits", title: "React commits per 10 s of stream" },
  { scenario: "stream", metric: "longAnimationFrameCount", title: "LoAF count per 10 s" },
  {
    scenario: "stream",
    metric: "longAnimationFrameBlockingMs",
    title: "LoAF blocking, ms per 10 s",
  },
  { scenario: "stream", metric: "longTaskCount", title: "Long tasks per 10 s" },
  {
    scenario: "stream",
    metric: "longTaskBlockingMs",
    title: "Long task blocking time, ms per 10 s",
  },
  { scenario: "stream", metric: "scriptSeconds", title: "Script time per 10 s, s" },
  { scenario: "stream", metric: "taskSeconds", title: "Task time per 10 s, s" },
  {
    scenario: "scroll",
    metric: "smoothDroppedOrPartialPercent",
    title: "Dropped + partial frames (smoothness-affecting), %",
  },
  {
    scenario: "scroll",
    metric: "smoothTraceFrames",
    title: "Smoothness-affecting frames in trace",
  },
  {
    scenario: "scroll",
    metric: "allDroppedOrPartialPercent",
    title: "Dropped + partial frames (all frames), %",
  },
  { scenario: "scroll", metric: "rafFps", title: "Scroll FPS (rAF)" },
  {
    scenario: "scroll",
    metric: "rafMissedFrames",
    title: "rAF intervals above 1.5x display interval",
  },
  {
    scenario: "scroll",
    metric: "longAnimationFrameBlockingMs",
    title: "LoAF blocking during scroll, ms",
  },
  {
    scenario: "scroll",
    metric: "longTaskBlockingMs",
    title: "Long task blocking during scroll, ms",
  },
  { scenario: "scroll", metric: "jsHeapUsedMb", title: "JS heap after scroll and GC, MB" },
  { scenario: "scroll", metric: "domNodes", title: "DOM nodes after scroll" },
];

function formatMarkdownTable(label: string, scenarios: Record<string, ScenarioOutcome>): string {
  const lines = [`| Metric (${label}) | Median | Raw runs |`, "| --- | --- | --- |"];
  for (const { scenario, metric, title } of METRIC_ROWS) {
    const outcome = scenarios[scenario];
    if (!outcome) continue;
    if (outcome.status === "did not complete") {
      lines.push(`| ${title} | did not complete | ${outcome.reason} |`);
      continue;
    }
    const rawRuns = outcome.runs.map((run) => roundTo(run[metric] ?? 0, 2)).join(", ");
    lines.push(`| ${title} | ${roundTo(outcome.median[metric] ?? 0, 2)} | ${rawRuns} |`);
  }
  return lines.join("\n");
}

test("collect dashboard performance baseline", async ({ browser }) => {
  const displayFrameIntervalMs = await measureDisplayFrameIntervalMs(browser);
  let hasSavedTrace = false;

  const scenarios: Record<string, ScenarioOutcome> = {};
  scenarios.load = await runScenario("load", LOAD_TIMEOUT_MS, () => measureLoad(browser));
  scenarios.stream = await runScenario("stream", STREAM_TIMEOUT_MS, () => measureStream(browser));
  scenarios.scroll = await runScenario("scroll", SCROLL_TIMEOUT_MS, () => {
    const shouldSaveTrace = !hasSavedTrace;
    hasSavedTrace = true;
    return measureScroll(browser, displayFrameIntervalMs, shouldSaveTrace);
  });

  const results = {
    label: LABEL,
    environment: describeEnvironment(browser.version(), displayFrameIntervalMs),
    scenarios,
  };
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(path.join(RESULTS_DIR, `${LABEL}.json`), `${JSON.stringify(results, null, 2)}\n`);
  console.log(formatMarkdownTable(LABEL, scenarios));
});
