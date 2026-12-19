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
assert.deepEqual([...moduleExports.inject], ["slots", "locale", "uiSession", "sessions"]);
const {
  estimateTextTokens,
  estimateDeltaTokens,
  averageTps,
  formatRate,
  createLiveMeter,
  createMeterView,
  themeFooterSeat,
  placeMeter
} = moduleExports.__dshTpsInternals;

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
