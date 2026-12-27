import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../client.js", import.meta.url), "utf8");
let definition;
const sandbox = {
  window: { __ModuleLoader__: { load(value) { definition = value; } } },
  performance: { now: () => 0 },
  setInterval,
  clearInterval
};
vm.runInNewContext(source, sandbox, { filename: "client.js" });
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
assert.equal(definition.id, packageJson.name);
const moduleExports = definition.factory((name) => {
  assert.equal(name, "react");
  return { createElement() {} };
});
assert.deepEqual([...moduleExports.inject], ["slots", "locale", "uiSession", "sessions", "configForms"]);
const internals = moduleExports.__dshTpsInternals;
const {
  MESSAGES,
  SETTINGS_STYLES,
  MAX_FINITE_TOKENS,
  DEFAULT_RECENT_TOKENS,
  estimateTextTokens,
  estimateDeltaTokens,
  averageTps,
  formatRate,
  formatTokenCount,
  parseAverageTokenInput,
  normalizeAverageTokens,
  averageTokensFromSnapshot,
  formatRange,
  selectAverageTps,
  averageTooltip,
  createLiveMeter,
  createMeterView,
  themeFooterSeat,
  placeMeter
} = internals;

function chunk(text, time = 0, type = "text-delta") {
  return {
    type: "transient",
    event: { type: "assistant/live-chunk", time, data: { chunk: { type, text } } }
  };
}

test("density estimator covers empty, ASCII, CJK, symbols, and astral characters", () => {
  assert.equal(estimateTextTokens(""), 0);
  assert.equal(estimateTextTokens(null), 0);
  assert.equal(estimateTextTokens(undefined), 0);
  assert.ok(Object.is(estimateTextTokens("hello"), 1.25));
  assert.equal(estimateTextTokens("\n\t"), 2);
  assert.equal(estimateTextTokens("你好"), 2);
  assert.equal(estimateTextTokens("A你"), 1.25);
  assert.equal(estimateTextTokens("😀"), 2);
  assert.equal(estimateTextTokens("𠀀"), 1);
  assert.equal(estimateTextTokens("é"), 0.5);
  assert.equal(estimateTextTokens("abc你好😀\n"), 5.75);
});

test("stream estimator only counts generated output channels", () => {
  assert.equal(estimateDeltaTokens({ type: "text-delta", text: "a" }), 0.25);
  assert.equal(estimateDeltaTokens({ type: "reasoning-delta", text: "想想" }), 2);
  assert.equal(estimateDeltaTokens({ type: "tool-call-delta", name: "a", argumentsDelta: "{}" }), 0.75);
  assert.equal(estimateDeltaTokens({ type: "tool-call-delta", argumentsDelta: "{}" }), 0.5);
  assert.equal(estimateDeltaTokens({ type: "usage", usage: { outputTokens: 5000 } }), 0);
  assert.equal(estimateDeltaTokens({ type: "block-end", text: "ignored" }), 0);
  assert.equal(estimateDeltaTokens({ type: "finish" }), 0);
  assert.equal(estimateDeltaTokens(null), 0);
  assert.equal(estimateDeltaTokens({ type: "text-delta", text: 42 }), 0);
});

test("average uses reported output tokens and decode duration, not total elapsed time", () => {
  assert.equal(averageTps({ decodeTokens: 240, decodeMs: 6000 }), 40);
  assert.equal(averageTps({ decodeTokens: 1, decodeMs: 3 }), 1000 / 3);
  for (const invalid of [undefined, null, {}, { decodeTokens: 0, decodeMs: 1000 }, { decodeTokens: 50, decodeMs: 0 }, { decodeTokens: NaN, decodeMs: 100 }, { decodeTokens: Infinity, decodeMs: 100 }]) {
    assert.equal(averageTps(invalid), null);
  }
  assert.equal(formatRate(null), "—");
  assert.equal(formatRate(undefined), "—");
  assert.equal(formatRate(Infinity), "—");
  assert.equal(formatRate(-1), "—");
  assert.equal(formatRate(0), "0.0");
  assert.equal(formatRate(42.345), "42.3");
});

function closeTo(actual, expected, epsilon = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `expected ${actual} to be within ${epsilon} of ${expected}`);
}

test("average token range parses whole numbers only within the finite cap", () => {
  assert.equal(MAX_FINITE_TOKENS, 1000000);
  assert.equal(DEFAULT_RECENT_TOKENS, 16000);
  for (const [input, expected] of [["1", 1], [" 16000 ", 16000], ["1000000", 1000000], ["00042", 42]]) {
    assert.equal(parseAverageTokenInput(input), expected);
  }
  for (const input of ["", "0", "00", "-1", "+1", "1.5", "1,000", "16000abc", "1000001", "999999999999999999999", "1e3", null, undefined, 16000]) {
    assert.equal(parseAverageTokenInput(input), null);
  }
  for (const [input, expected] of [[0, 0], [1, 1], [16000, 16000], [1000000, 1000000], [-1, 0], [1.5, 0], ["16000", 0], [null, 0], [1000001, 0]]) {
    assert.equal(normalizeAverageTokens(input), expected);
  }
  assert.equal(formatTokenCount(16000), "16,000");
  assert.equal(formatTokenCount(1000000), "1,000,000");
  assert.equal(formatTokenCount(NaN), "");
});

test("config snapshots degrade to the default all-token display until ready", () => {
  assert.equal(averageTokensFromSnapshot({ status: "ready", value: { averageTokens: 16000 } }), 16000);
  assert.equal(averageTokensFromSnapshot({ status: "ready", writable: false, value: { averageTokens: 250 } }), 250);
  for (const snapshot of [undefined, null, {}, { status: "loading" }, { status: "unavailable", value: { averageTokens: 99 } }, { status: "ready" }, { status: "ready", value: { averageTokens: 1.5 } }, { status: "ready", value: { averageTokens: -5 } }]) {
    assert.equal(averageTokensFromSnapshot(snapshot), 0);
  }
});

test("localized settings copy exists in both languages with every format placeholder supplied", () => {
  assert.deepEqual(Object.keys(MESSAGES.zh).sort(), Object.keys(MESSAGES.en).sort());
  for (const language of ["zh", "en"]) {
    for (const [key, value] of Object.entries(MESSAGES[language])) {
      assert.equal(typeof value, "string", `${language}.${key}`);
      assert.ok(value.trim().length > 0, `${language}.${key}`);
    }
    for (const key of ["settings.title", "settings.mode.all.label", "settings.mode.recent.label", "settings.amount.label", "settings.save", "nav.label"]) {
      assert.ok(MESSAGES[language][key], `${language}.${key}`);
    }
  }
  const t = (language) => (key) => MESSAGES[language][key];
  assert.equal(formatRange(t("zh"), 0), "全部 Token");
  assert.equal(formatRange(t("en"), 0), "All tokens");
  assert.equal(formatRange(t("zh"), 16000), "最近 16,000 个 Token");
  assert.equal(formatRange(t("en"), 1000000), "Last 1,000,000 tokens");
});

test("all-token mode keeps the native full-session average regardless of detail availability", () => {
  const stats = { decodeTokens: 300, decodeMs: 15000 };
  const detail = { responses: [[100, 1000], [100, 4000], [100, 10000]], decodeTokens: 300, decodeMs: 15000 };
  for (const limit of [null, undefined]) {
    const result = selectAverageTps(detail, stats, limit);
    assert.equal(result.mode, "all");
    assert.equal(result.tokens, 300);
    assert.equal(result.decodeMs, 15000);
    assert.equal(result.tps, 20);
  }
  const withoutDetail = selectAverageTps(undefined, stats, null);
  assert.equal(withoutDetail.mode, "all");
  assert.equal(withoutDetail.tps, 20);
  const statsOnly = selectAverageTps({ responses: null, decodeTokens: 300, decodeMs: 15000 }, stats, 150);
  assert.equal(statsOnly.mode, "fallback");
  assert.equal(statsOnly.tps, 20);
  for (const missing of [undefined, null, {}, { decodeTokens: 0, decodeMs: 100 }, { decodeTokens: 50, decodeMs: 0 }, { decodeTokens: NaN, decodeMs: 100 }, { decodeTokens: 50, decodeMs: Infinity }]) {
    const empty = selectAverageTps(undefined, missing, 100);
    assert.deepEqual({ ...empty }, { mode: "empty", tps: null, tokens: 0, decodeMs: 0 });
  }
});

test("recent-token average uses a newest-first suffix and prorates only the crossed response", () => {
  const stats = { decodeTokens: 300, decodeMs: 15000 };
  const detail = { responses: [[100, 1000], [100, 4000], [100, 10000]], decodeTokens: 300, decodeMs: 15000 };
  const newest = selectAverageTps(detail, stats, 100);
  assert.deepEqual({ ...newest }, { mode: "window", tps: 10, tokens: 100, decodeMs: 10000 });
  const crossed = selectAverageTps(detail, stats, 150);
  assert.deepEqual({ ...crossed }, { mode: "window", tps: 12.5, tokens: 150, decodeMs: 12000 });
  const two = selectAverageTps(detail, stats, 200);
  assert.equal(two.mode, "window");
  assert.equal(two.tokens, 200);
  assert.equal(two.decodeMs, 14000);
  closeTo(two.tps, 100 / 7);
  const deeper = selectAverageTps(detail, stats, 250);
  assert.equal(deeper.mode, "window");
  assert.equal(deeper.tokens, 250);
  assert.equal(deeper.decodeMs, 14500);
  closeTo(deeper.tps, 250 / 14.5);
  for (const covered of [300, 301, 1000000]) {
    const all = selectAverageTps(detail, stats, covered);
    assert.deepEqual({ ...all }, { mode: "all", tps: 20, tokens: 300, decodeMs: 15000 });
  }
  for (const invalid of [0, -1, 1.5, NaN, Infinity, "150"]) {
    const empty = selectAverageTps(detail, stats, invalid);
    assert.equal(empty.mode, "empty");
    assert.equal(empty.tps, null);
  }
});

test("incomplete, mismatched, or insufficient detail falls back to authoritative full totals", () => {
  const stats = { decodeTokens: 300, decodeMs: 15000 };
  const fallback = selectAverageTps(undefined, stats, 150);
  assert.deepEqual({ ...fallback }, { mode: "fallback", tps: 20, tokens: 300, decodeMs: 15000 });
  for (const detail of [
    { responses: [[100, 1000]], decodeTokens: 100, decodeMs: 1000 },
    { responses: [[100, 1000], [100, 4000], [100, 10000]], decodeTokens: 300, decodeMs: 14999 },
    { responses: [[100, 1000], [100, 4000], [100, 10000]], decodeTokens: 299, decodeMs: 15000 },
    { responses: [[100, 1000], ["bad", 4000], [100, 10000], [NaN, 1]], decodeTokens: 300, decodeMs: 15000 },
    { responses: [[100, 1000], [100, -1], [100, 10000]], decodeTokens: 300, decodeMs: 15000 }
  ]) {
    const result = selectAverageTps(detail, stats, 150);
    assert.equal(result.mode, "fallback");
    assert.equal(result.tps, 20);
    assert.equal(result.tokens, 300);
    assert.equal(result.decodeMs, 15000);
  }
  const withoutStats = selectAverageTps({ responses: [[100, 1000], [100, 4000]], decodeTokens: 200, decodeMs: 5000 }, undefined, 150);
  assert.equal(withoutStats.mode, "window");
  assert.equal(withoutStats.tokens, 150);
  assert.equal(withoutStats.decodeMs, 4500);
  closeTo(withoutStats.tps, 150 / 4.5);
  const onlyDetail = selectAverageTps({ responses: [[100, 1000]], decodeTokens: 100, decodeMs: 1000 }, {}, 150);
  assert.deepEqual({ ...onlyDetail }, { mode: "all", tps: 100, tokens: 100, decodeMs: 1000 });
  const zeroDuration = selectAverageTps({ responses: [[100, 0]], decodeTokens: 100, decodeMs: 0 }, {}, 50);
  assert.equal(zeroDuration.mode, "empty");
});

test("average tooltips name the active window, covered total, or temporary fallback", () => {
  const zh = (key) => MESSAGES.zh[key];
  const en = (key) => MESSAGES.en[key];
  const stats = { decodeTokens: 300, decodeMs: 15000 };
  const detail = { responses: [[100, 1000], [100, 4000], [100, 10000]], decodeTokens: 300, decodeMs: 15000 };
  assert.equal(averageTooltip(zh, selectAverageTps(detail, stats, null), null), MESSAGES.zh["tooltip.averageAll"]);
  assert.equal(averageTooltip(en, selectAverageTps(detail, stats, null), 0), MESSAGES.en["tooltip.averageAll"]);
  const windowed = averageTooltip(zh, selectAverageTps(detail, stats, 150), 150);
  assert.ok(windowed.includes("150") && windowed.includes("比例折算") && !windowed.includes("{"));
  const covered = averageTooltip(en, selectAverageTps(detail, stats, 400), 400);
  assert.ok(covered.includes("300") && covered.includes("400") && /all completed output/.test(covered) && !covered.includes("{"));
  const fallbackZh = averageTooltip(zh, selectAverageTps(undefined, stats, 150), 150);
  assert.ok(fallbackZh.includes("150") && fallbackZh.includes("暂时显示") && fallbackZh.includes("自动切换") && !fallbackZh.includes("{"));
  const largeSession = { decodeTokens: 1200000, decodeMs: 60000000 };
  const fallbackEn = averageTooltip(en, selectAverageTps(undefined, largeSession, 1000000), 1000000);
  assert.ok(fallbackEn.includes("1,000,000") && fallbackEn.includes("full-session cumulative") && !fallbackEn.includes("{"));
});

test("settings styles stay scoped and use native theme variables in light and dark themes", () => {
  assert.ok(SETTINGS_STYLES.includes(".dsh-tps-settings{"));
  assert.ok(SETTINGS_STYLES.includes("--dsw-alias-brand-primary"));
  assert.ok(SETTINGS_STYLES.includes("--dsw-alias-label-primary"));
  assert.ok(SETTINGS_STYLES.includes("--dsw-alias-bg-base"));
  assert.ok(SETTINGS_STYLES.includes(":focus-visible"));
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(SETTINGS_STYLES));
  assert.ok(!/\brgba?\(/i.test(SETTINGS_STYLES));
  assert.ok(!/!important/.test(SETTINGS_STYLES));
  assert.ok(!/dsh-claude|claude-theme/.test(SETTINGS_STYLES));
  for (const rule of SETTINGS_STYLES.split("\n")) {
    assert.ok(rule.startsWith(".dsh-tps-settings") || rule.startsWith("@media(max-width:520px){.dsh-tps-settings"), rule.slice(0, 90));
  }
});

test("package metadata declares the native settings dependency, config schema dependency, and both test files", () => {
  assert.equal(packageJson.version, "0.2.1");
  assert.equal(packageJson.dependencies["@deepseek-ai/schemastery"], "~3.20.1");
  assert.ok(packageJson.files.includes("index.js"));
  assert.ok(packageJson.files.includes("client.js"));
  assert.ok(packageJson.dsh.client.inject.includes("@deepseek-ai/dsh-client-ui-settings"));
  assert.equal(packageJson.scripts.test, "node --test test/host.test.mjs test/client.test.mjs");
});

test("appended output is normalized over at least one 200 ms observation window", () => {
  const meter = createLiveMeter();
  let now = 1000;
  const push = (text, type) => {
    meter.accept({ change: { kind: "append", entries: [chunk(text, 0, type)] } }, now);
  };
  push("hello");
  assert.deepEqual({ ...meter.sample(now) }, { tps: 6.25, active: true });
  now += 100;
  push("hello");
  assert.deepEqual({ ...meter.sample(now) }, { tps: 12.5, active: true });
  now += 100;
  assert.deepEqual({ ...meter.sample(now) }, { tps: 12.5, active: true });
});

test("rate rolls off over two seconds and becomes idle at zero", () => {
  const meter = createLiveMeter();
  let now = 5000;
  const push = (text) => meter.accept({ change: { kind: "append", entries: [chunk(text)] } }, now);
  push("abcdefgh"); // 2 estimated tokens
  now += 1000;
  assert.ok(Math.abs(meter.sample(now).tps - 2) < 1e-9);
  push("abcdefgh"); // another 2
  assert.ok(Math.abs(meter.sample(now).tps - 4) < 1e-9);
  now += 999;
  assert.ok(Math.abs(meter.sample(now).tps - 4 / 1.999) < 1e-9);
  now += 1;
  assert.ok(Math.abs(meter.sample(now).tps - 2) < 1e-9); // t=5000 sample expired
  now += 500;
  assert.equal(meter.sample(now).active, true);
  assert.ok(Math.abs(meter.sample(now).tps - 2 / 1.5) < 1e-9);
  now += 500;
  assert.deepEqual({ ...meter.sample(now) }, { tps: 0, active: false });
});

test("stream activity continues to report during a gap until samples expire", () => {
  const meter = createLiveMeter();
  let now = 0;
  meter.accept({ change: { kind: "append", entries: [chunk("abcdefgh")] } }, now);
  now = 1500;
  assert.ok(meter.sample(now).tps > 0);
  assert.equal(meter.sample(now).active, true);
  now = 2000;
  assert.deepEqual({ ...meter.sample(now) }, { tps: 0, active: false });
});

test("only transient live-chunk appends contribute to real-time calculation", () => {
  const meter = createLiveMeter();
  let now = 250;
  const entries = [
    { type: "durable", event: { type: "assistant/message", time: 0, data: { content: "x".repeat(10000) } } },
    { type: "transient", event: { type: "assistant/other", time: 0, data: { chunk: { type: "text-delta", text: "ignored" } } } },
    chunk("not yet", 0, "usage"),
    chunk("ok", 0, "reasoning-delta"),
    chunk("xyz", 0, "text-delta")
  ];
  for (const entry of entries) meter.accept({ change: { kind: "append", entries: [entry] } }, now);
  for (const kind of ["prepend", "settle-assistant"]) meter.accept({ change: { kind, entries: [chunk("x".repeat(100))] } }, now);
  const result = meter.sample(now);
  assert.equal(result.active, true);
  assert.ok(Math.abs(result.tps - 6.25) < 1e-9);
});

test("seed restores retained live chunks with relative timing and ignores stale ones", () => {
  const meter = createLiveMeter();
  const snapshot = {
    entries: [
      { type: "durable", event: { type: "assistant/message", time: 9000 } },
      chunk("abcdefgh", 900, "reasoning-delta"),
      chunk("x".repeat(4000), -600), // 2.1 s older than newest: excluded
      chunk("abcdefgh", 1300),
      chunk("abcdefgh", 1500),
      { type: "transient", event: { type: "assistant/live-chunk", time: 1700, data: { chunk: { type: "usage", text: "ignored".repeat(100) } } } }
    ]
  };
  meter.seed(snapshot, 5000);
  // Retained events spanned 600 ms ending at the newest chunk, anchored at replay time.
  const result = meter.sample(5000);
  assert.ok(Math.abs(result.tps - 10) < 1e-9, `got ${result.tps}`);
  assert.equal(meter.sample(6500).active, true);
  assert.ok(Math.abs(meter.sample(6500).tps - 4 / 1.7) < 1e-9, `got ${meter.sample(6500).tps}`);
  assert.deepEqual({ ...meter.sample(7000) }, { tps: 0, active: false });
});

test("replace rebuilds the window while non-live changes leave it intact", () => {
  const meter = createLiveMeter();
  let now = 100;
  meter.accept({ change: { kind: "append", entries: [chunk("a".repeat(40))] } }, now);
  assert.ok(meter.sample(now).tps > 0);
  meter.accept({ change: { kind: "prepend", entries: [chunk("z".repeat(400))] } }, now);
  assert.ok(meter.sample(now).tps > 0);
  now = 500;
  const replacement = [chunk("b".repeat(16), 100), chunk("c".repeat(8), 200)];
  meter.accept({
    entries: replacement,
    change: { kind: "replace", entries: replacement }
  }, now);
  // 6 estimated tokens spread 100 ms apart. The newest is anchored at now.
  assert.ok(Math.abs(meter.sample(now).tps - 30) < 1e-9, `got ${meter.sample(now).tps}`);
  now += 100;
  meter.accept({ entries: [], change: { kind: "replace", entries: [] } }, now);
  assert.deepEqual({ ...meter.sample(now) }, { tps: 0, active: false });
});

test("a large seeded history stays sorted when timestamps are not in display order", () => {
  const meter = createLiveMeter();
  const entries = [chunk("abcdefgh", 1800), chunk("abcdefgh", 1000), chunk("abcdefgh", 1400)];
  meter.seed({ entries }, 5000);
  const result = meter.sample(5000);
  assert.equal(result.active, true);
  assert.ok(Math.abs(result.tps - 7.5) < 1e-9, `got ${result.tps}`);
  assert.ok(Math.abs(meter.sample(6000).tps - 6 / 1.8) < 1e-9);
  assert.deepEqual({ ...meter.sample(7200) }, { tps: 0, active: false });
});

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.className = "";
    this.children = [];
    this.parentElement = null;
    this.style = {};
    this.attributes = {};
    this.textContent = "";
    this.isConnected = true;
  }

  get classList() {
    const self = this;
    return { contains: (name) => self.className.split(/\s+/).includes(name) };
  }

  get firstElementChild() { return this.children[0] ?? null; }

  get nextSibling() {
    if (!this.parentElement) return null;
    const siblings = this.parentElement.children;
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  append(...nodes) { for (const node of nodes) this.appendChild(node); }

  insertBefore(node, reference) {
    if (node.parentElement) node.parentElement.removeChild(node);
    const index = reference ? this.children.indexOf(reference) : -1;
    if (index < 0) this.children.push(node);
    else this.children.splice(index, 0, node);
    node.parentElement = this;
    return node;
  }

  appendChild(node) { return this.insertBefore(node, null); }

  removeChild(node) {
    const index = this.children.indexOf(node);
    if (index >= 0) this.children.splice(index, 1);
    node.parentElement = null;
    return node;
  }

  remove() { if (this.parentElement) this.parentElement.removeChild(this); }
}

function findAll(root, predicate, found = []) {
  for (const child of root.children) {
    if (predicate(child)) found.push(child);
    findAll(child, predicate, found);
  }
  return found;
}

function byClass(root, token) {
  return findAll(root, (node) => node.classList.contains(token));
}

function viewState(overrides = {}) {
  return {
    liveName: "实时",
    averageName: "平均",
    unit: " TPS",
    active: false,
    liveText: "0.0",
    averageText: "84.6",
    liveTooltip: "live definition",
    averageTooltip: "average definition",
    ariaLabel: "speed summary",
    ...overrides
  };
}

test("readout is a compact span group with live, divider, and average in that order", () => {
  const doc = { createElement: (tag) => new FakeElement(tag) };
  const { element: root } = createMeterView(doc);
  assert.equal(root.tagName, "SPAN");
  assert.equal(root.className, "dsh-tps-dock");
  assert.equal(root.getAttribute("data-dsh-tps"), "");
  assert.equal(root.getAttribute("data-dsh-tps-host"), "row");
  assert.equal(root.getAttribute("role"), "group");
  assert.equal(root.children.length, 1);
  const [readout] = root.children;
  assert.equal(readout.className, "dsh-tps-readout");
  assert.deepEqual(readout.children.map((child) => child.className), [
    "dsh-tps-metric dsh-tps-live",
    "dsh-tps-divider",
    "dsh-tps-metric dsh-tps-average"
  ]);
  assert.ok(readout.children.every((child) => child.tagName === "SPAN"));
  assert.equal(byClass(root, "dsh-tps-name")[0].textContent, "实时");
  assert.equal(byClass(root, "dsh-tps-name")[1].textContent, "平均");
  assert.equal(byClass(root, "dsh-tps-dot")[0].parentElement, readout.children[0]);
  assert.equal(readout.children[1].getAttribute("aria-hidden"), "true");
});

test("active and idle updates switch dot, approximation marker, values, and localized labels", () => {
  const doc = { createElement: (tag) => new FakeElement(tag) };
  const view = createMeterView(doc);
  const [dot] = byClass(view.element, "dsh-tps-dot");
  const [approx] = byClass(view.element, "dsh-tps-approx");
  const [live, average] = byClass(view.element, "dsh-tps-metric");

  view.update(viewState({
    liveName: "Live",
    averageName: "Avg",
    active: true,
    liveText: "113.4",
    liveTooltip: "live EN",
    averageTooltip: "avg EN",
    ariaLabel: "summary EN"
  }));
  assert.equal(live.className, "dsh-tps-metric dsh-tps-live is-active");
  assert.equal(average.className, "dsh-tps-metric dsh-tps-average");
  assert.equal(dot.className, "dsh-tps-dot is-active");
  assert.ok(dot.parentElement === live);
  assert.equal(approx.style.visibility, "visible");
  assert.equal(approx.getAttribute("aria-hidden"), "false");
  assert.deepEqual(byClass(view.element, "dsh-tps-name").map((node) => node.textContent), ["Live", "Avg"]);
  assert.deepEqual(byClass(view.element, "dsh-tps-unit").map((node) => node.textContent), [" TPS", " TPS"]);
  assert.deepEqual(byClass(view.element, "dsh-tps-value").map((node) => node.textContent), ["113.4", "84.6"]);
  assert.equal(live.title, "live EN");
  assert.equal(average.title, "avg EN");
  assert.equal(view.element.getAttribute("aria-label"), "summary EN");

  view.update(viewState({ liveText: "0.0", averageText: "—" }));
  assert.equal(live.className, "dsh-tps-metric dsh-tps-live");
  assert.equal(dot.className, "dsh-tps-dot");
  assert.equal(approx.style.visibility, "hidden");
  assert.equal(approx.getAttribute("aria-hidden"), "true");
  assert.deepEqual(byClass(view.element, "dsh-tps-value").map((node) => node.textContent), ["0.0", "—"]);
});

test("readout uses the native footer's spare space and moves when the theme seat changes", () => {
  const row = new FakeElement("div");
  const tools = new FakeElement("span");
  const trailing = new FakeElement("span");
  row.append(tools, trailing);
  const node = new FakeElement("span");

  assert.equal(placeMeter(node, row, trailing), true);
  assert.equal(node.parentElement, row);
  assert.equal(node.nextSibling, trailing);
  assert.equal(node.getAttribute("data-dsh-tps-host"), "row");
  assert.equal(placeMeter(node, row, trailing), true);
  assert.equal(row.children.filter((child) => child === node).length, 1);

  const themeSlot = new FakeElement("span");
  themeSlot.className = "dsh-claude-footer-slot";
  const seat = new FakeElement("span");
  seat.className = "dsh-claude-footer-seat";
  themeSlot.appendChild(seat);
  row.appendChild(themeSlot);
  assert.equal(themeFooterSeat(row), seat);

  assert.equal(placeMeter(node, row, trailing), true);
  assert.equal(node.parentElement, seat);
  assert.equal(node.getAttribute("data-dsh-tps-host"), "claude-seat");
  assert.equal(row.children.includes(node), false);
  assert.equal(placeMeter(node, row, trailing), true);
  assert.equal(seat.children.length, 1);

  themeSlot.remove();
  assert.equal(themeFooterSeat(row), null);
  assert.equal(placeMeter(node, row, trailing), true);
  assert.equal(node.parentElement, row);
  assert.equal(node.nextSibling, trailing);
  assert.equal(node.getAttribute("data-dsh-tps-host"), "row");

  trailing.isConnected = false;
  assert.equal(placeMeter(node, row, trailing), false);
});

function sameDeps(previous, next) {
  return Boolean(previous && next && previous.length === next.length && previous.every((value, index) => Object.is(value, next[index])));
}

function createReactHarness() {
  const hooks = [];
  let cursor = 0;
  let component = null;
  let currentProps = null;
  let latest = null;
  let dirty = false;
  let renderingLoop = false;
  let pendingEffects = [];

  const scheduleRender = function () {
    dirty = true;
    if (!renderingLoop) renderLoop();
  };

  function renderLoop() {
    if (renderingLoop) return;
    renderingLoop = true;
    try {
      while (dirty) {
        dirty = false;
        cursor = 0;
        pendingEffects = [];
        latest = component(currentProps);
        const effects = pendingEffects;
        pendingEffects = [];
        for (const item of effects) {
          if (typeof item.hook.cleanup === "function") item.hook.cleanup();
          const cleanup = item.effect();
          item.hook.cleanup = typeof cleanup === "function" ? cleanup : undefined;
        }
      }
    } finally {
      renderingLoop = false;
    }
  }

  const React = {
    createElement(type, props, ...children) {
      const flat = [];
      const add = function (child) {
        if (child === null || child === undefined || typeof child === "boolean") return;
        if (Array.isArray(child)) child.forEach(add);
        else flat.push(typeof child === "number" ? String(child) : child);
      };
      add(children);
      return { type, props: props || {}, children: flat };
    },
    useState(initial) {
      const index = cursor++;
      if (!hooks[index]) {
        const hook = { value: typeof initial === "function" ? initial() : initial };
        hook.setter = function (next) {
          const value = typeof next === "function" ? next(hook.value) : next;
          if (Object.is(value, hook.value)) return;
          hook.value = value;
          scheduleRender();
        };
        hooks[index] = hook;
      }
      return [hooks[index].value, hooks[index].setter];
    },
    useRef(initial) {
      const index = cursor++;
      if (!hooks[index]) hooks[index] = { current: initial };
      return hooks[index];
    },
    useCallback(callback, deps) {
      const index = cursor++;
      if (!hooks[index] || !sameDeps(hooks[index].deps, deps)) hooks[index] = { value: callback, deps };
      return hooks[index].value;
    },
    useMemo(factory, deps) {
      const index = cursor++;
      if (!hooks[index] || !sameDeps(hooks[index].deps, deps)) hooks[index] = { value: factory(), deps };
      return hooks[index].value;
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const hook = hooks[index] || {};
      hooks[index] = hook;
      if (!sameDeps(hook.deps, deps)) {
        hook.deps = deps;
        pendingEffects.push({ hook, effect });
      }
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const index = cursor++;
      const hook = hooks[index] || {};
      hooks[index] = hook;
      if (hook.subscribe !== subscribe) {
        if (typeof hook.unsubscribe === "function") hook.unsubscribe();
        hook.subscribe = subscribe;
        hook.unsubscribe = subscribe(scheduleRender);
      }
      return getSnapshot();
    }
  };

  return {
    React,
    render(type, props) {
      component = type;
      currentProps = props;
      dirty = true;
      renderLoop();
    },
    getView() {
      return latest;
    },
    unmount() {
      for (const hook of hooks) {
        if (typeof hook.unsubscribe === "function") hook.unsubscribe();
        if (typeof hook.cleanup === "function") hook.cleanup();
      }
      hooks.length = 0;
      latest = null;
    }
  };
}

function uiNodes(root, predicate, found = []) {
  if (!root || typeof root !== "object") return found;
  if (predicate(root)) found.push(root);
  for (const child of root.children || []) uiNodes(child, predicate, found);
  return found;
}

function uiText(node) {
  if (typeof node === "string") return node;
  if (!node || typeof node !== "object") return "";
  return (node.children || []).map(uiText).filter(Boolean).join(" ");
}

function uiByClass(root, token) {
  return uiNodes(root, (node) => typeof node.props.className === "string" && node.props.className.split(/\s+/).includes(token));
}

function createFakeForm(initial = {}) {
  let snapshot = { status: "ready", writable: true, value: { averageTokens: 0 }, revision: 1, ...initial };
  const listeners = new Set();
  const setCalls = [];
  const behavior = { kind: "accept" };
  let pending = null;
  const emit = function () {
    for (const listener of [...listeners]) listener();
  };
  const update = function (fields) {
    snapshot = { ...snapshot, value: { ...snapshot.value, ...fields }, revision: snapshot.revision + 1 };
    emit();
  };
  return {
    behavior,
    setCalls,
    get pending() { return pending; },
    get listenerCount() { return listeners.size; },
    getSnapshot() { return snapshot; },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async set(field, value) {
      setCalls.push([field, value]);
      if (behavior.kind === "throw") throw new Error("offline");
      if (behavior.kind === "reject") return false;
      if (behavior.kind === "defer") {
        return new Promise((resolve, reject) => {
          pending = { field, value, resolve, reject };
        });
      }
      update({ [field]: value });
      return true;
    },
    commitPending(accepted = true) {
      if (!pending) throw new Error("no pending write");
      const write = pending;
      pending = null;
      if (accepted) update({ [write.field]: write.value });
      write.resolve(accepted);
    },
    external(next) {
      snapshot = next;
      emit();
    }
  };
}

const injectedStyles = [];
sandbox.document = {
  head: {
    appendChild(node) {
      injectedStyles.push(node);
      return node;
    }
  },
  createElement(tag) {
    return {
      tag,
      textContent: "",
      attributes: {},
      setAttribute(name, value) { this.attributes[name] = value; },
      remove() {
        const index = injectedStyles.indexOf(this);
        if (index >= 0) injectedStyles.splice(index, 1);
      }
    };
  }
};

function mountSettings(form, language = "zh") {
  const harness = createReactHarness();
  const ui = definition.factory((name) => {
    assert.equal(name, "react");
    return harness.React;
  });
  const translate = (key) => MESSAGES[language][key];
  harness.render(ui.__dshTpsInternals.TpsSettings, { form, boundT: translate });
  return {
    harness,
    view() { return harness.getView(); },
    text() { return uiText(harness.getView()); },
    submit() {
      const formNode = uiNodes(harness.getView(), (node) => node.type === "form")[0];
      return formNode.props.onSubmit({ preventDefault() {} });
    }
  };
}

function radio(view, value) {
  return uiNodes(view, (node) => node.type === "input" && node.props.type === "radio" && node.props.value === value)[0];
}

function amountInput(view) {
  return uiNodes(view, (node) => node.type === "input" && node.props.type === "text")[0];
}

function saveButton(view) {
  return uiByClass(view, "dsh-tps-settings-save")[0];
}

test("settings page selects recent tokens, saves the native value, and returns to all tokens", async () => {
  const form = createFakeForm({ value: { averageTokens: 0 } });
  const mounted = mountSettings(form);
  let view = mounted.view();
  assert.equal(form.listenerCount, 1);
  assert.equal(injectedStyles.length, 1);
  assert.equal(injectedStyles[0].attributes["data-dsh-tps-settings-style"], "");
  assert.equal(injectedStyles[0].textContent, SETTINGS_STYLES);
  assert.equal(radio(view, "all").props.checked, true);
  assert.equal(radio(view, "recent").props.checked, false);
  assert.equal(amountInput(view), undefined);
  assert.equal(saveButton(view).props.disabled, true);
  assert.equal(saveButton(view).props.type, "submit");
  assert.ok(mounted.text().includes("平均 TPS 统计范围"));
  assert.ok(mounted.text().includes("当前生效：全部 Token"));

  radio(view, "recent").props.onChange();
  view = mounted.view();
  assert.equal(radio(view, "recent").props.checked, true);
  assert.equal(amountInput(view).props.value, "16000");
  assert.equal(amountInput(view).props.inputMode, "numeric");
  assert.equal(amountInput(view).props.disabled, false);
  assert.equal(saveButton(view).props.disabled, false);
  assert.ok(mounted.text().includes("有未保存的更改"));

  amountInput(view).props.onChange({ target: { value: "20000" } });
  view = mounted.view();
  assert.equal(amountInput(view).props.value, "20000");
  await mounted.submit();
  view = mounted.view();
  assert.deepEqual(form.setCalls, [["averageTokens", 20000]]);
  assert.deepEqual(form.getSnapshot().value, { averageTokens: 20000 });
  assert.equal(form.getSnapshot().revision, 2);
  assert.equal(amountInput(view).props.value, "20000");
  assert.equal(saveButton(view).props.disabled, true);
  assert.ok(mounted.text().includes("已保存并生效：最近 20,000 个 Token"));
  assert.equal(uiNodes(view, (node) => node.props.role === "alert").length, 0);

  radio(view, "all").props.onChange();
  view = mounted.view();
  assert.equal(radio(view, "all").props.checked, true);
  assert.equal(amountInput(view), undefined);
  assert.equal(saveButton(view).props.disabled, false);
  assert.ok(mounted.text().includes("有未保存的更改"));
  await mounted.submit();
  view = mounted.view();
  assert.deepEqual(form.setCalls, [["averageTokens", 20000], ["averageTokens", 0]]);
  assert.equal(form.getSnapshot().value.averageTokens, 0);
  assert.equal(saveButton(view).props.disabled, true);
  assert.ok(mounted.text().includes("已保存并生效：全部 Token"));

  mounted.harness.unmount();
  assert.equal(form.listenerCount, 0);
  assert.equal(injectedStyles.length, 0);
});

test("settings page validates the draft inline without writing and recovers after invalid edits", async () => {
  const form = createFakeForm({ value: { averageTokens: 0 } });
  const mounted = mountSettings(form);
  radio(mounted.view(), "recent").props.onChange();
  for (const invalid of ["", "0", "1.5", "1,000", "1000001", "-5"]) {
    amountInput(mounted.view()).props.onChange({ target: { value: invalid } });
    const view = mounted.view();
    const input = amountInput(view);
    assert.equal(input.props.value, invalid);
    assert.equal(input.props["aria-invalid"], "true");
    assert.equal(saveButton(view).props.disabled, true);
    assert.ok(input.props["aria-describedby"].includes("dsh-tps-settings-tokens-error"));
    assert.equal(uiByClass(view, "dsh-tps-settings-input-wrap")[0].props.className.includes("is-invalid"), true);
    const alerts = uiNodes(view, (node) => node.props.role === "alert");
    assert.equal(alerts.length, 1);
    assert.ok(uiText(alerts[0]).includes("1 到 1,000,000"));
    await mounted.submit();
    assert.equal(form.setCalls.length, 0);
    assert.equal(form.getSnapshot().value.averageTokens, 0);
  }
  amountInput(mounted.view()).props.onChange({ target: { value: " 250 " } });
  let view = mounted.view();
  assert.equal(amountInput(view).props["aria-invalid"], "false");
  assert.equal(saveButton(view).props.disabled, false);
  assert.equal(uiNodes(view, (node) => node.props.role === "alert").length, 0);
  await mounted.submit();
  view = mounted.view();
  assert.deepEqual(form.setCalls, [["averageTokens", 250]]);
  assert.equal(amountInput(view).props.value, "250");
  assert.ok(mounted.text().includes("最近 250 个 Token"));
  mounted.harness.unmount();
});

test("settings page preserves rejected drafts, reports transport failures, and locks while a save is pending", async () => {
  const form = createFakeForm({ value: { averageTokens: 0 } });
  const mounted = mountSettings(form, "en");
  radio(mounted.view(), "recent").props.onChange();
  amountInput(mounted.view()).props.onChange({ target: { value: "32000" } });

  form.behavior.kind = "reject";
  await mounted.submit();
  let view = mounted.view();
  assert.equal(form.getSnapshot().value.averageTokens, 0);
  assert.equal(amountInput(view).props.value, "32000");
  assert.equal(saveButton(view).props.disabled, false);
  assert.equal(uiNodes(view, (node) => node.props.role === "alert").length, 1);
  assert.ok(mounted.text().includes("DSH did not accept this change"));

  form.behavior.kind = "throw";
  await mounted.submit();
  view = mounted.view();
  assert.equal(amountInput(view).props.value, "32000");
  assert.ok(mounted.text().includes("Could not reach the DSH host"));

  form.behavior.kind = "defer";
  const writing = mounted.submit();
  await Promise.resolve();
  view = mounted.view();
  assert.equal(form.pending.value, 32000);
  assert.equal(saveButton(view).props.disabled, true);
  assert.ok(uiText(saveButton(view)).includes("Saving"));
  assert.equal(amountInput(view).props.disabled, true);
  assert.equal(radio(view, "all").props.disabled, true);
  assert.equal(uiNodes(view, (node) => node.props.role === "alert").length, 0);

  form.commitPending(true);
  await writing;
  view = mounted.view();
  assert.equal(form.getSnapshot().value.averageTokens, 32000);
  assert.equal(amountInput(view).props.value, "32000");
  assert.equal(amountInput(view).props.disabled, false);
  assert.equal(saveButton(view).props.disabled, true);
  assert.ok(mounted.text().includes("Saved and in effect: Last 32,000 tokens"));
  assert.equal(uiNodes(view, (node) => node.props.role === "alert").length, 0);
  mounted.harness.unmount();
});

test("settings page follows external native revisions and disables controls while unavailable", () => {
  const form = createFakeForm({ value: { averageTokens: 250 } });
  const mounted = mountSettings(form, "en");
  let view = mounted.view();
  assert.equal(radio(view, "recent").props.checked, true);
  assert.equal(amountInput(view).props.value, "250");
  assert.ok(mounted.text().includes("In effect: Last 250 tokens"));
  amountInput(view).props.onChange({ target: { value: "999" } });
  assert.equal(saveButton(mounted.view()).props.disabled, false);

  form.external({ status: "ready", writable: true, value: { averageTokens: 16000 }, revision: 7 });
  view = mounted.view();
  assert.equal(radio(view, "recent").props.checked, true);
  assert.equal(amountInput(view).props.value, "16000");
  assert.equal(saveButton(view).props.disabled, true);
  assert.ok(mounted.text().includes("In effect: Last 16,000 tokens"));

  form.external({ status: "ready", writable: false, value: { averageTokens: 16000 }, revision: 8 });
  view = mounted.view();
  assert.equal(radio(view, "recent").props.disabled, true);
  assert.equal(radio(view, "all").props.disabled, true);
  assert.equal(amountInput(view).props.disabled, true);
  assert.equal(saveButton(view).props.disabled, true);
  mounted.harness.unmount();

  const loadingForm = createFakeForm({ status: "loading", writable: false, value: { averageTokens: 0 } });
  const loading = mountSettings(loadingForm);
  view = loading.view();
  assert.equal(radio(view, "all").props.disabled, true);
  assert.equal(saveButton(view).props.disabled, true);
  assert.ok(loading.text().includes("正在读取原生配置"));
  loading.harness.unmount();

  const unavailableForm = createFakeForm({ status: "unavailable", writable: false, value: { averageTokens: 0 } });
  const unavailable = mountSettings(unavailableForm);
  view = unavailable.view();
  assert.equal(radio(view, "all").props.disabled, true);
  assert.equal(saveButton(view).props.disabled, true);
  assert.ok(unavailable.text().includes("当前无法读写原生配置"));
  unavailable.harness.unmount();
  assert.equal(injectedStyles.length, 0);
});

test("client apply registers the footer unchanged and falls back to the settings section through the toolbox registry", (t) => {
  const form = createFakeForm();
  const registered = [];
  const effects = [];
  const locale = { zh: "zh", en: "en" };
  const ctx = {
    configForms: { get(namespace) { assert.equal(namespace, "dsh-tps-footer"); return form; } },
    locale: {
      register(namespace, dictionaries) { assert.equal(namespace, "dsh-tps-footer"); assert.deepEqual(Object.keys(dictionaries), Object.keys(locale)); return () => {}; },
      bind(namespace) { assert.equal(namespace, "dsh-tps-footer"); return (key) => MESSAGES.zh[key]; }
    },
    effect(callback, label) { effects.push({ value: callback(), label }); },
    slots: {
      inject(name, callback) { callbacks.push(name); return callback(); },
      register(options, component) { registered.push({ options, component }); return () => {}; }
    }
  };
  const callbacks = [];
  t.after(() => {
    for (const effect of effects) if (typeof effect.value === "function") effect.value();
  });
  moduleExports.apply(ctx);
  assert.equal(effects.length, 2);
  assert.equal(effects[0].label, "dsh-tps-footer: dictionaries");
  assert.equal(effects[1].label, "dsh-tps-footer: toolbox panel");
  assert.equal(typeof effects[1].value, "function");
  assert.deepEqual(callbacks, ["conversation.input.right", "settings.section"]);
  assert.equal(registered.length, 2);
  assert.equal(registered[0].options.name, "conversation.input.right");
  assert.equal(registered[0].options.id, "dsh-tps-footer");
  assert.deepEqual({ ...registered[0].options }, { name: "conversation.input.right", id: "dsh-tps-footer", order: 10, locale: "dsh-tps-footer" });
  assert.equal(registered[1].options.name, "settings.section");
  assert.equal(registered[1].options.id, "dsh-tps-footer");
  assert.equal(registered[1].options.order, 66);
  assert.equal(registered[1].options.locale, "dsh-tps-footer");
  assert.equal(registered[1].options.label(), "TPS 底栏");
  assert.equal(typeof registered[1].component, "function");
  const registry = sandbox[TOOLBOX_REGISTRY_KEY];
  assert.equal(registry.version, 1);
  assert.equal(registry.hasHub(), false);
  assert.deepEqual(Array.from(registry.getSnapshot(), (entry) => entry.id), ["dsh-tps-footer"]);
});

const TOOLBOX_REGISTRY_KEY = "__dshWioaaToolboxV1";

function createTpsRuntime(language = "zh") {
  let definition;
  const styles = [];
  const runtimeSandbox = {
    window: { __ModuleLoader__: { load(value) { definition = value; } } },
    performance: { now: () => 0 },
    setInterval,
    clearInterval,
    console,
    document: {
      head: {
        appendChild(node) {
          styles.push(node);
          return node;
        }
      },
      createElement(tag) {
        return {
          tag,
          textContent: "",
          attributes: {},
          setAttribute(name, value) { this.attributes[name] = value; },
          remove() {
            const index = styles.indexOf(this);
            if (index >= 0) styles.splice(index, 1);
          }
        };
      }
    }
  };
  vm.runInNewContext(source, runtimeSandbox, { filename: "client.js" });
  const harness = createReactHarness();
  const client = definition.factory((name) => {
    assert.equal(name, "react");
    return harness.React;
  });
  return { sandbox: runtimeSandbox, styles, harness, client };
}

function createTpsContext(runtime, language = "zh") {
  const form = createFakeForm();
  const injections = [];
  const registered = [];
  const effects = [];
  const dictionaries = [];
  const slots = {
    inject(name, callback) {
      const injection = { name, active: true, disposed: 0 };
      injections.push(injection);
      const disposeRegistration = callback();
      let active = true;
      const disposeInjection = () => {
        if (!active) return;
        active = false;
        injection.active = false;
        injection.disposed += 1;
        if (typeof disposeRegistration === "function") disposeRegistration();
      };
      injection.dispose = disposeInjection;
      return disposeInjection;
    },
    register(options, component) {
      const record = { options, component, active: true, disposed: 0 };
      registered.push(record);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        record.active = false;
        record.disposed += 1;
      };
    }
  };
  const ctx = {
    configForms: { get(namespace) { assert.equal(namespace, "dsh-tps-footer"); return form; } },
    locale: {
      register(namespace, values) {
        assert.equal(namespace, "dsh-tps-footer");
        assert.deepEqual(Object.keys(values), ["zh", "en"]);
        const record = { namespace, values, active: true };
        dictionaries.push(record);
        return () => { record.active = false; };
      },
      bind(namespace) {
        assert.equal(namespace, "dsh-tps-footer");
        return (key) => MESSAGES[language][key];
      }
    },
    effect(callback, label) {
      const record = { label, value: callback(), disposed: false };
      effects.push(record);
      return () => {
        if (record.disposed) return;
        record.disposed = true;
        if (typeof record.value === "function") record.value();
      };
    },
    slots
  };
  const activeRegistered = (name) => registered.filter((record) => record.active && (!name || record.options.name === name));
  const activeInjections = (name) => injections.filter((injection) => injection.active && (!name || injection.name === name));
  const dispose = () => {
    for (const record of [...effects].reverse()) {
      if (record.disposed) continue;
      record.disposed = true;
      if (typeof record.value === "function") record.value();
    }
    for (const injection of injections) {
      if (injection.active) injection.dispose();
    }
  };
  return { ctx, form, injections, registered, effects, dictionaries, slots, activeRegistered, activeInjections, dispose };
}

test("TPS toolbox entry exposes localized labels and a live summary of the configured token range", () => {
  const expectations = [
    ["zh", "TPS 底栏", "平均 TPS：统计全部已完成输出的 Token", "平均 TPS：统计最近 16,000 个已完成输出 Token", "平均 TPS：统计最近 1,000,000 个已完成输出 Token"],
    ["en", "TPS footer", "Average TPS: all completed output tokens", "Average TPS: last 16,000 completed output tokens", "Average TPS: last 1,000,000 completed output tokens"]
  ];
  for (const [language, label, all, recent, maximum] of expectations) {
    const runtime = createTpsRuntime(language);
    const plugin = createTpsContext(runtime, language);
    runtime.client.apply(plugin.ctx);
    const registry = runtime.sandbox[TOOLBOX_REGISTRY_KEY];
    const [entry] = registry.getSnapshot();
    assert.equal(entry.id, "dsh-tps-footer");
    assert.equal(entry.order, 66);
    assert.equal(entry.label(), label);
    assert.equal(entry.description(), all);
    plugin.form.external({ status: "ready", writable: true, value: { averageTokens: 16000 }, revision: 2 });
    assert.equal(entry.description(), recent);
    plugin.form.external({ status: "ready", writable: true, value: { averageTokens: 1000000 }, revision: 3 });
    assert.equal(entry.description(), maximum);
    plugin.form.external({ status: "loading", writable: false, value: { averageTokens: 16000 }, revision: 4 });
    assert.equal(entry.description(), all);
    plugin.dispose();
    assert.equal(registry.getSnapshot().length, 0);
  }
});

test("no hub mounts the original standalone settings section beside the footer, and disposal cleans everything up", () => {
  const runtime = createTpsRuntime("zh");
  const plugin = createTpsContext(runtime);
  runtime.client.apply(plugin.ctx);
  const registry = runtime.sandbox[TOOLBOX_REGISTRY_KEY];
  assert.ok(registry);
  assert.equal(registry.version, 1);
  assert.equal(registry.hasHub(), false);
  assert.deepEqual(Array.from(registry.getSnapshot(), (entry) => entry.id), ["dsh-tps-footer"]);
  const descriptor = Object.getOwnPropertyDescriptor(runtime.sandbox, TOOLBOX_REGISTRY_KEY);
  assert.equal(descriptor.enumerable, false);
  assert.equal(descriptor.writable, false);
  assert.equal(descriptor.configurable, true);
  assert.deepEqual(plugin.effects.map((effect) => effect.label), ["dsh-tps-footer: dictionaries", "dsh-tps-footer: toolbox panel"]);
  assert.deepEqual(plugin.injections.map((injection) => injection.name), ["conversation.input.right", "settings.section"]);
  assert.ok(plugin.injections.every((injection) => injection.active && injection.disposed === 0));
  assert.deepEqual(plugin.registered.map((record) => record.options.name), ["conversation.input.right", "settings.section"]);

  const footer = plugin.activeRegistered("conversation.input.right")[0];
  assert.deepEqual({ ...footer.options }, { name: "conversation.input.right", id: "dsh-tps-footer", order: 10, locale: "dsh-tps-footer" });
  assert.equal(typeof footer.component, "function");
  const settings = plugin.activeRegistered("settings.section");
  assert.equal(settings.length, 1);
  assert.equal(plugin.activeInjections("settings.section").length, 1);
  assert.equal(settings[0].options.name, "settings.section");
  assert.equal(settings[0].options.id, "dsh-tps-footer");
  assert.equal(settings[0].options.order, 66);
  assert.equal(settings[0].options.locale, "dsh-tps-footer");
  assert.equal(settings[0].options.label(), "TPS 底栏");
  assert.equal(typeof settings[0].component, "function");
  const [entry] = registry.getSnapshot();
  assert.equal(entry.order, 66);
  assert.equal(typeof entry.standaloneDispose, "function");

  const element = settings[0].component({});
  assert.equal(element.type, runtime.client.__dshTpsInternals.TpsSettings);
  assert.equal(element.props.form, plugin.form);
  assert.equal(typeof element.props.boundT, "function");
  runtime.harness.render(element.type, element.props);
  let view = runtime.harness.getView();
  assert.ok(uiText(view).includes("平均 TPS 统计范围"));
  assert.ok(uiText(view).includes("当前生效：全部 Token"));
  assert.equal(radio(view, "all").props.checked, true);
  assert.equal(plugin.form.listenerCount, 1);
  assert.equal(runtime.styles.length, 1);
  runtime.harness.unmount();
  assert.equal(plugin.form.listenerCount, 0);
  assert.equal(runtime.styles.length, 0);

  plugin.dispose();
  assert.equal(registry.hasHub(), false);
  assert.equal(registry.getSnapshot().length, 0);
  assert.equal(plugin.activeRegistered().length, 0);
  assert.equal(plugin.activeInjections().length, 0);
  assert.ok(plugin.injections.every((injection) => injection.disposed === 1));
  assert.equal(settings[0].disposed, 1);
  assert.equal(footer.disposed, 1);
  const unregister = plugin.effects[1].value;
  unregister();
  assert.equal(settings[0].disposed, 1);
  const unregisterHub = registry.registerHub("late-hub");
  unregisterHub();
  assert.equal(plugin.registered.length, 2);
  assert.equal(plugin.injections.length, 2);
  assert.equal(plugin.activeRegistered().length, 0);
});

test("a hub already active before the tool registers suppresses the standalone settings section and reuses the registry", () => {
  const runtime = createTpsRuntime("zh");
  const warmup = createTpsContext(runtime);
  runtime.client.apply(warmup.ctx);
  const registry = runtime.sandbox[TOOLBOX_REGISTRY_KEY];
  warmup.dispose();
  assert.equal(registry.getSnapshot().length, 0);
  assert.equal(warmup.activeRegistered().length, 0);
  assert.equal(warmup.activeInjections().length, 0);

  const unregisterHub = registry.registerHub("aggregate-before");
  assert.equal(registry.hasHub(), true);
  const plugin = createTpsContext(runtime);
  runtime.client.apply(plugin.ctx);
  assert.equal(runtime.sandbox[TOOLBOX_REGISTRY_KEY], registry);
  assert.equal(registry.hasHub(), true);
  assert.deepEqual(plugin.injections.map((injection) => injection.name), ["conversation.input.right"]);
  assert.deepEqual(plugin.registered.map((record) => record.options.name), ["conversation.input.right"]);
  assert.equal(plugin.activeRegistered("conversation.input.right").length, 1);
  assert.equal(plugin.activeRegistered("settings.section").length, 0);
  assert.equal(plugin.activeInjections("settings.section").length, 0);
  assert.deepEqual(Array.from(registry.getSnapshot(), (entry) => entry.id), ["dsh-tps-footer"]);
  const [entry] = registry.getSnapshot();
  assert.equal(entry.standaloneDispose, null);

  const element = entry.render();
  assert.equal(element.type, runtime.client.__dshTpsInternals.TpsSettings);
  assert.equal(element.props.form, plugin.form);
  runtime.harness.render(element.type, element.props);
  assert.ok(uiText(runtime.harness.getView()).includes("平均 TPS 统计范围"));
  assert.ok(uiText(runtime.harness.getView()).includes("当前生效：全部 Token"));
  runtime.harness.unmount();
  assert.equal(runtime.styles.length, 0);

  plugin.dispose();
  assert.equal(registry.getSnapshot().length, 0);
  assert.equal(plugin.activeRegistered().length, 0);
  assert.equal(plugin.activeInjections().length, 0);
  assert.equal(plugin.injections.length, 1);
  assert.equal(plugin.registered.length, 1);
  unregisterHub();
  assert.equal(registry.hasHub(), false);
  assert.equal(plugin.activeRegistered("settings.section").length, 0);
  assert.equal(plugin.injections.length, 1);
  assert.equal(plugin.registered.length, 1);
});

test("a hub arriving after the tool removes the old standalone section and embeds the working settings panel", async () => {
  const runtime = createTpsRuntime("en");
  const plugin = createTpsContext(runtime, "en");
  runtime.client.apply(plugin.ctx);
  const registry = runtime.sandbox[TOOLBOX_REGISTRY_KEY];
  const [original] = plugin.activeRegistered("settings.section");
  assert.ok(original);
  assert.equal(original.disposed, 0);
  let notifications = 0;
  const unsubscribe = registry.subscribe(() => { notifications += 1; });
  const unregisterHub = registry.registerHub("aggregate-after");
  assert.equal(notifications, 1);
  assert.equal(registry.hasHub(), true);
  assert.equal(original.active, false);
  assert.equal(original.disposed, 1);
  assert.equal(plugin.activeRegistered("settings.section").length, 0);
  assert.equal(plugin.activeInjections("settings.section").length, 0);
  const [originalInjection] = plugin.injections.filter((injection) => injection.name === "settings.section");
  assert.equal(originalInjection.active, false);
  assert.equal(originalInjection.disposed, 1);
  assert.equal(plugin.activeRegistered("conversation.input.right").length, 1);
  assert.equal(plugin.activeInjections("conversation.input.right").length, 1);

  const [entry] = registry.getSnapshot();
  assert.equal(entry.id, "dsh-tps-footer");
  assert.equal(entry.standaloneDispose, null);
  const element = entry.render();
  assert.equal(element.type, runtime.client.__dshTpsInternals.TpsSettings);
  assert.deepEqual(Object.keys(element.props).sort(), ["boundT", "form"]);
  assert.equal(element.props.form, plugin.form);
  assert.equal(typeof element.props.boundT, "function");
  runtime.harness.render(element.type, element.props);
  let view = runtime.harness.getView();
  assert.ok(uiText(view).includes("Average TPS range"));
  assert.ok(uiText(view).includes("In effect: All tokens"));
  assert.equal(radio(view, "all").props.checked, true);
  assert.equal(plugin.form.listenerCount, 1);
  assert.equal(runtime.styles.length, 1);
  assert.equal(runtime.styles[0].attributes["data-dsh-tps-settings-style"], "");

  radio(view, "recent").props.onChange();
  view = runtime.harness.getView();
  assert.equal(radio(view, "recent").props.checked, true);
  assert.equal(amountInput(view).props.value, "16000");
  amountInput(view).props.onChange({ target: { value: "250" } });
  view = runtime.harness.getView();
  assert.equal(amountInput(view).props.value, "250");
  assert.equal(saveButton(view).props.disabled, false);
  assert.ok(uiText(view).includes("Unsaved changes"));
  await uiNodes(view, (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
  view = runtime.harness.getView();
  assert.deepEqual(plugin.form.setCalls, [["averageTokens", 250]]);
  assert.equal(plugin.form.getSnapshot().value.averageTokens, 250);
  assert.ok(uiText(view).includes("Saved and in effect: Last 250 tokens"));
  assert.equal(amountInput(view).props.value, "250");
  assert.equal(saveButton(view).props.disabled, true);
  assert.equal(uiNodes(view, (node) => node.props.role === "alert").length, 0);
  assert.equal(entry.description(), "Average TPS: last 250 completed output tokens");
  assert.equal(runtime.styles.length, 1);

  runtime.harness.unmount();
  assert.equal(plugin.form.listenerCount, 0);
  assert.equal(runtime.styles.length, 0);
  plugin.dispose();
  assert.equal(registry.getSnapshot().length, 0);
  assert.equal(plugin.activeRegistered().length, 0);
  assert.equal(plugin.activeInjections().length, 0);
  assert.equal(plugin.registered.length, 2);
  assert.equal(plugin.injections.length, 2);
  unregisterHub();
  unsubscribe();
  assert.equal(registry.hasHub(), false);
  assert.equal(plugin.activeRegistered("settings.section").length, 0);
});

test("removing the last hub restores exactly one fresh standalone settings section, and disposal removes it", () => {
  const runtime = createTpsRuntime("zh");
  const plugin = createTpsContext(runtime);
  runtime.client.apply(plugin.ctx);
  const registry = runtime.sandbox[TOOLBOX_REGISTRY_KEY];
  const [original] = plugin.activeRegistered("settings.section");
  assert.ok(original);
  let notifications = 0;
  const unsubscribe = registry.subscribe(() => { notifications += 1; });
  const unregisterHub = registry.registerHub("aggregate");
  assert.equal(notifications, 1);
  assert.equal(registry.hasHub(), true);
  assert.equal(original.active, false);
  assert.equal(original.disposed, 1);
  assert.equal(plugin.activeRegistered("settings.section").length, 0);
  assert.equal(plugin.injections.filter((injection) => injection.name === "settings.section").length, 1);

  unregisterHub();
  assert.equal(notifications, 2);
  assert.equal(registry.hasHub(), false);
  const restored = plugin.activeRegistered("settings.section");
  assert.equal(restored.length, 1);
  assert.notEqual(restored[0], original);
  assert.equal(restored[0].disposed, 0);
  assert.equal(plugin.activeInjections("settings.section").length, 1);
  assert.equal(plugin.injections.filter((injection) => injection.name === "settings.section").length, 2);
  assert.equal(plugin.activeRegistered("conversation.input.right").length, 1);
  assert.equal(restored[0].options.name, "settings.section");
  assert.equal(restored[0].options.id, "dsh-tps-footer");
  assert.equal(restored[0].options.order, 66);
  assert.equal(restored[0].options.locale, "dsh-tps-footer");
  assert.equal(restored[0].options.label(), "TPS 底栏");
  assert.equal(typeof restored[0].component, "function");
  assert.equal(typeof registry.getSnapshot()[0].standaloneDispose, "function");

  unregisterHub();
  assert.equal(notifications, 2);
  assert.equal(plugin.activeRegistered("settings.section").length, 1);
  assert.equal(plugin.registered.filter((record) => record.options.name === "settings.section").length, 2);
  assert.equal(plugin.injections.filter((injection) => injection.name === "settings.section").length, 2);

  const element = restored[0].component({});
  assert.equal(element.type, runtime.client.__dshTpsInternals.TpsSettings);
  runtime.harness.render(element.type, element.props);
  const view = runtime.harness.getView();
  assert.ok(uiText(view).includes("平均 TPS 统计范围"));
  assert.ok(uiText(view).includes("当前生效：全部 Token"));
  assert.equal(radio(view, "all").props.checked, true);
  assert.equal(plugin.form.listenerCount, 1);
  assert.equal(runtime.styles.length, 1);
  runtime.harness.unmount();
  assert.equal(plugin.form.listenerCount, 0);
  assert.equal(runtime.styles.length, 0);

  plugin.dispose();
  assert.equal(restored[0].active, false);
  assert.equal(restored[0].disposed, 1);
  assert.equal(plugin.activeRegistered().length, 0);
  assert.equal(plugin.activeInjections().length, 0);
  assert.equal(registry.getSnapshot().length, 0);
  assert.equal(plugin.registered.filter((record) => record.options.name === "settings.section").length, 2);
  assert.equal(plugin.injections.filter((injection) => injection.name === "settings.section").length, 2);
  unsubscribe();
  const lateHub = registry.registerHub("late-hub");
  lateHub();
  assert.equal(plugin.activeRegistered("settings.section").length, 0);
  assert.equal(plugin.injections.filter((injection) => injection.name === "settings.section").length, 2);
});
