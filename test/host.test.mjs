import test from "node:test";
import assert from "node:assert/strict";
import {
  Config,
  MAX_FINITE_TOKENS,
  MAX_RESPONSE_RECORDS,
  RESPONSES_PROJECTION_KEY,
  firstTokenTime,
  createTpsResponseProjection,
  apply
} from "../index.js";

function rawChunk(time, chunk) {
  return { type: "chunk", time, chunk };
}

function stepStart(turn, step) {
  return { type: "step/start", time: 0, data: { turn, step } };
}

function attempt(turn, step, stream, time = 50) {
  return { type: "assistant/attempt", time, data: { turn, step, stream } };
}

function message(turn, step, time, outputTokens, stream = [], extra = {}) {
  const data = { turn, step, stream, ...extra };
  if (outputTokens !== undefined) data.usage = { outputTokens };
  return { type: "assistant/message", time, data };
}

function textChunk(time, text) {
  return rawChunk(time, { type: "text-delta", text });
}

function fold(events, options) {
  const projection = createTpsResponseProjection(options);
  let state = projection.init();
  for (const event of events) state = projection.apply(state, event);
  return { projection, state };
}

function completed(turn, step, tokens, decodeMs, start = 1000) {
  return [
    stepStart(turn, step),
    message(turn, step, start + decodeMs, tokens, [textChunk(start, "a")])
  ];
}

test("native config accepts a live whole-number range from all tokens to the finite maximum", () => {
  assert.equal(MAX_FINITE_TOKENS, 1000000);
  assert.equal(Config({}).averageTokens.get(), 0);
  for (const value of [0, 1, 16000, MAX_FINITE_TOKENS]) {
    assert.equal(Config({ averageTokens: value }).averageTokens.get(), value);
  }
  for (const value of [-1, 1.5, MAX_FINITE_TOKENS + 1, "100", "abc", true, {}, []]) {
    assert.throws(() => Config({ averageTokens: value }));
  }
  assert.equal(Config({ averageTokens: null }).averageTokens.get(), 0);
  const serialized = JSON.stringify(Config.toJSON());
  assert.match(serialized, /"averageTokens"/);
  assert.match(serialized, /"volatile":true/);
  assert.match(serialized, /"default":0/);
  assert.match(serialized, /"max":1000000/);
});

test("firstTokenTime handles raw chunks and compressed runs with native non-empty semantics", () => {
  assert.equal(firstTokenTime(undefined), undefined);
  assert.equal(firstTokenTime("not-an-array"), undefined);
  assert.equal(firstTokenTime([rawChunk(100, { type: "text-delta", text: "" })]), undefined);
  assert.equal(firstTokenTime([
    rawChunk(90, { type: "block-start" }),
    rawChunk(95, { type: "usage", text: "ignored" }),
    rawChunk(100, { type: "text-delta", text: "" }),
    rawChunk(110, { type: "reasoning-delta", text: " \n" })
  ]), 110);
  assert.equal(firstTokenTime([rawChunk(120, { type: "tool-call-delta", argumentsDelta: "", name: "read" })]), 120);
  assert.equal(firstTokenTime([rawChunk(130, { type: "tool-call-delta", argumentsDelta: "{}" })]), 130);
  assert.equal(firstTokenTime([rawChunk(Number.NaN, { type: "text-delta", text: "x" })]), undefined);
  assert.equal(firstTokenTime([
    { type: "text-chunks", time0: 500, texts: ["", "", "hi"], dt: [5, 7] }
  ]), 512);
  assert.equal(firstTokenTime([{ type: "reasoning-chunks", time0: 700, texts: ["", "thinking"], dt: [8] }]), 708);
  assert.equal(firstTokenTime([{ type: "tool-call-chunks", time0: 800, name: "grep", args: ["", "{}"], dt: [15] }]), 800);
  assert.equal(firstTokenTime([{ type: "tool-call-chunks", time0: 900, args: ["", "{}"], dt: [20] }]), 920);
  assert.equal(firstTokenTime([{ type: "text-chunks", time0: 100, texts: ["", 42], dt: [1] }]), undefined);
});

test("projection records a completed response's reported tokens and decode duration", () => {
  const { projection, state } = fold(completed(1, 1, 120, 3000));
  assert.equal(projection.key, RESPONSES_PROJECTION_KEY);
  assert.deepEqual(state.view, { responses: [[120, 3000]], decodeTokens: 120, decodeMs: 3000 });
  assert.equal(state.retainedTokens, 120);
  assert.equal(state.open, null);
  assert.equal(projection.wire.summary, false);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.equal(projection.stateSchema.parse(state), state);
  assert.equal(projection.wire.viewSchema.parse(state.view), state.view);
});

test("projection mirrors native step matching and reuses the earliest attempt first-token time", () => {
  const { state } = fold([
    stepStart(1, 1),
    attempt(1, 1, [rawChunk(900, { type: "reasoning-delta", text: "first" })]),
    attempt(1, 1, [rawChunk(1300, { type: "text-delta", text: "later" })]),
    message(1, 1, 1900, 160, [textChunk(1800, "answer")])
  ]);
  assert.deepEqual(state.view, { responses: [[160, 1000]], decodeTokens: 160, decodeMs: 1000 });
});

test("attempts without output and out-of-step events never contribute or corrupt state", () => {
  const { state } = fold([
    stepStart(1, 1),
    attempt(1, 1, [rawChunk(600, { type: "text-delta", text: "retry-start" })]),
    message(2, 1, 1600, 400, [textChunk(1500, "wrong turn")]),
    message(1, 2, 1600, 400, [textChunk(1500, "wrong step")]),
    attempt(1, 1, [rawChunk(700, { type: "text-delta", text: "ignored-later" })]),
    message(1, 1, 2100, 200, [textChunk(2000, "final")]),
    message(1, 1, 2600, 300, [textChunk(2500, "duplicate")]),
    { type: "step/end", time: 2700, data: { turn: 1, step: 1 } }
  ]);
  assert.deepEqual(state.view, { responses: [[200, 1500]], decodeTokens: 200, decodeMs: 1500 });
});

test("missing or invalid usage and missing first-token times are not counted", () => {
  const { state } = fold([
    stepStart(1, 1),
    message(1, 1, 1100, undefined, [textChunk(1000, "no usage")]),
    message(1, 1, 1500, 500, [textChunk(1400, "duplicate after close")]),
    stepStart(1, 2),
    message(1, 2, 2100, 50, [rawChunk(1000, { type: "usage", outputTokens: 50 })]),
    stepStart(1, 3),
    message(1, 3, 2500, -5, [textChunk(2000, "negative")]),
    stepStart(1, 4),
    message(1, 4, 3100, 80, [textChunk(3000, "valid")])
  ]);
  assert.deepEqual(state.view, { responses: [[80, 100]], decodeTokens: 80, decodeMs: 100 });
});

test("interrupted messages count when usage exists, and zero-token responses add only decode time", () => {
  const withUsage = fold([
    stepStart(1, 1),
    message(1, 1, 1500, 75, [textChunk(1000, "partial")], { interrupted: true })
  ]).state;
  assert.deepEqual(withUsage.view, { responses: [[75, 500]], decodeTokens: 75, decodeMs: 500 });
  const zero = fold([
    ...completed(1, 1, 100, 1000),
    stepStart(1, 2),
    message(1, 2, 3200, 0, [textChunk(2000, "empty accounting")])
  ]).state;
  assert.deepEqual(zero.view, { responses: [[100, 1000]], decodeTokens: 100, decodeMs: 2200 });
  assert.equal(zero.retainedTokens, 100);
});

test("retention keeps the shortest suffix covering the finite-token ceiling plus full totals", () => {
  const { state } = fold([
    ...completed(1, 1, 100, 1000),
    ...completed(1, 2, 200, 1000),
    ...completed(1, 3, 400, 1000)
  ], { maxTokens: 500 });
  assert.deepEqual(state.view.responses, [[200, 1000], [400, 1000]]);
  assert.equal(state.retainedTokens, 600);
  assert.equal(state.view.decodeTokens, 700);
  assert.equal(state.view.decodeMs, 3000);
});

test("record cap bounds memory without changing cumulative totals or the newest records", () => {
  const { state } = fold([
    ...completed(1, 1, 100, 1000),
    ...completed(1, 2, 100, 1000),
    ...completed(1, 3, 100, 1000)
  ], { maxTokens: 1000000, maxRecords: 2 });
  assert.deepEqual(state.view.responses, [[100, 1000], [100, 1000]]);
  assert.equal(state.retainedTokens, 200);
  assert.equal(state.view.decodeTokens, 300);
  assert.equal(state.view.decodeMs, 3000);
  assert.equal(MAX_RESPONSE_RECORDS, 8192);
});

test("projection factories and restored-state validation reject malformed limits and states", () => {
  for (const options of [{ maxTokens: 0 }, { maxTokens: 1.5 }, { maxTokens: NaN }, { maxRecords: 0 }, { maxRecords: Infinity }]) {
    assert.throws(() => createTpsResponseProjection(options), RangeError);
  }
  const projection = createTpsResponseProjection();
  const good = projection.init();
  assert.equal(projection.stateSchema.parse(good), good);
  for (const state of [
    null,
    [],
    { ...good, retainedTokens: -1 },
    { ...good, open: { turn: "1", step: 1, firstTokenTime: null } },
    { ...good, view: { ...good.view, decodeTokens: NaN } },
    { ...good, view: { ...good.view, responses: [[0, 100]] } },
    { ...good, view: { ...good.view, responses: [[10, -1]] } },
    { ...good, view: { ...good.view, responses: [[10]] } }
  ]) {
    assert.throws(() => projection.stateSchema.parse(state), TypeError);
  }
  assert.throws(() => projection.wire.viewSchema.parse({ responses: [["10", 20]], decodeTokens: 10, decodeMs: 20 }), TypeError);
});

test("host apply registers the wire projection and makes its config a live native settings form", async () => {
  const registrations = [];
  const configured = [];
  let disposed = 0;
  const fiber = { id: "test-fiber" };
  const ctx = {
    fiber,
    sessionProjections: {
      async register(definition) {
        registrations.push(definition);
        return { dispose() {} };
      }
    },
    inject(names, callback) {
      assert.deepEqual([...names], ["settings"]);
      callback({
        effect(effect) { return effect(); },
        settings: {
          configure(presentation, owner) {
            configured.push({ presentation, owner });
            return () => { disposed += 1; };
          }
        }
      });
    }
  };
  await apply(ctx);
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].key, RESPONSES_PROJECTION_KEY);
  assert.deepEqual(configured, [{ presentation: { auto: false }, owner: fiber }]);
  assert.equal(disposed, 0);
});
