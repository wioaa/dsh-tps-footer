import z from "@deepseek-ai/schemastery";

export const name = "dsh-tps-footer";
export const inject = ["sessionProjections"];

export const MAX_FINITE_TOKENS = 1000000;
export const MAX_RESPONSE_RECORDS = 8192;
export const RESPONSES_PROJECTION_KEY = "dshTpsResponses";

export const Config = z.object({
  averageTokens: z.natural().max(MAX_FINITE_TOKENS).default(0).volatile()
});

function finiteNonnegative(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function invalidProjection(value) {
  throw new TypeError("dsh-tps-footer: invalid TPS response projection");
}

function validateView(view) {
  if (!view || typeof view !== "object" || Array.isArray(view)) invalidProjection(view);
  if (!Array.isArray(view.responses) || !finiteNonnegative(view.decodeTokens) || !finiteNonnegative(view.decodeMs)) {
    invalidProjection(view);
  }
  for (const response of view.responses) {
    if (!Array.isArray(response) || response.length !== 2) invalidProjection(response);
    if (!(typeof response[0] === "number" && Number.isFinite(response[0]) && response[0] > 0) || !finiteNonnegative(response[1])) {
      invalidProjection(response);
    }
  }
  return view;
}

const viewSchema = { parse: validateView };

const stateSchema = {
  parse(state) {
    if (!state || typeof state !== "object" || Array.isArray(state)) invalidProjection(state);
    validateView(state.view);
    if (!finiteNonnegative(state.retainedTokens)) invalidProjection(state);
    const open = state.open;
    if (open !== null) {
      if (!open || typeof open !== "object" || Array.isArray(open)) invalidProjection(open);
      if (!Number.isFinite(open.turn) || !Number.isFinite(open.step)) invalidProjection(open);
      if (open.firstTokenTime !== null && !Number.isFinite(open.firstTokenTime)) invalidProjection(open);
    }
    return state;
  }
};

function isTime(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function firstRawChunkTime(chunk) {
  if (!chunk || typeof chunk !== "object") return undefined;
  if (chunk.type === "text-delta" || chunk.type === "reasoning-delta") {
    return typeof chunk.text === "string" && chunk.text !== "" ? true : false;
  }
  if (chunk.type === "tool-call-delta") {
    return (typeof chunk.argumentsDelta === "string" && chunk.argumentsDelta !== "") || chunk.name !== undefined;
  }
  return false;
}

// Mirrors the installed runtime's first-token definition for both raw chunks and compressed runs.
export function firstTokenTime(stream) {
  if (!Array.isArray(stream)) return undefined;
  for (const record of stream) {
    if (!record || typeof record !== "object") continue;
    if (record.type === "chunk") {
      if (firstRawChunkTime(record.chunk) && isTime(record.time)) return record.time;
      continue;
    }
    if (record.type !== "text-chunks" && record.type !== "reasoning-chunks" && record.type !== "tool-call-chunks") continue;
    if (record.type === "tool-call-chunks" && record.name !== undefined) {
      if (isTime(record.time0)) return record.time0;
      continue;
    }
    const parts = record.type === "tool-call-chunks" ? record.args : record.texts;
    if (!Array.isArray(parts) || !isTime(record.time0)) continue;
    let time = record.time0;
    for (let index = 0; index < parts.length; index += 1) {
      if (index > 0) time += Array.isArray(record.dt) && isTime(record.dt[index - 1]) ? record.dt[index - 1] : NaN;
      if (!isTime(time)) break;
      if (typeof parts[index] === "string" && parts[index] !== "") return time;
    }
  }
  return undefined;
}

function outputTokens(usage) {
  if (!usage || typeof usage !== "object") return null;
  return finiteNonnegative(usage.outputTokens) ? usage.outputTokens : null;
}

// Keeps a bounded newest-first token tail plus totals matching the built-in sessionStats fold.
export function createTpsResponseProjection(options = {}) {
  const maxTokens = options.maxTokens === undefined ? MAX_FINITE_TOKENS : options.maxTokens;
  const maxRecords = options.maxRecords === undefined ? MAX_RESPONSE_RECORDS : options.maxRecords;
  if (!Number.isInteger(maxTokens) || maxTokens <= 0) throw new RangeError("maxTokens must be a positive integer");
  if (!Number.isInteger(maxRecords) || maxRecords <= 0) throw new RangeError("maxRecords must be a positive integer");

  return {
    key: RESPONSES_PROJECTION_KEY,
    stateVersion: 1,
    stateSchema,
    init() {
      return {
        view: { responses: [], decodeTokens: 0, decodeMs: 0 },
        retainedTokens: 0,
        open: null
      };
    },
    apply(state, event) {
      const data = event && event.data;
      if (!data || typeof data !== "object") return state;
      switch (event.type) {
        case "step/start":
          return {
            ...state,
            open: { turn: data.turn, step: data.step, firstTokenTime: null }
          };
        case "assistant/attempt": {
          const open = state.open;
          if (!open || open.turn !== data.turn || open.step !== data.step || open.firstTokenTime !== null) return state;
          const first = firstTokenTime(data.stream);
          if (first === undefined) return state;
          return { ...state, open: { ...open, firstTokenTime: first } };
        }
        case "assistant/message": {
          const open = state.open;
          if (!open || open.turn !== data.turn || open.step !== data.step) return state;
          const first = open.firstTokenTime === null ? firstTokenTime(data.stream) : open.firstTokenTime;
          if (first === undefined) return state.open === null ? state : { ...state, open: null };
          const tokens = outputTokens(data.usage);
          if (tokens === null) return state.open === null ? state : { ...state, open: null };
          const elapsed = Math.max(0, event.time - first);
          let responses = state.view.responses;
          let retained = state.retainedTokens;
          if (tokens > 0) {
            responses = responses.concat([[tokens, elapsed]]);
            retained += tokens;
            let start = 0;
            while (start < responses.length - 1 && retained - responses[start][0] >= maxTokens) {
              retained -= responses[start][0];
              start += 1;
            }
            while (responses.length - start > maxRecords) {
              retained -= responses[start][0];
              start += 1;
            }
            if (start > 0) responses = responses.slice(start);
          }
          if (tokens === 0 && elapsed === 0) return state.open === null ? state : { ...state, open: null };
          return {
            view: {
              responses,
              decodeTokens: state.view.decodeTokens + tokens,
              decodeMs: state.view.decodeMs + elapsed
            },
            retainedTokens: retained,
            open: null
          };
        }
        case "step/end":
          return state.open === null ? state : { ...state, open: null };
        default:
          return state;
      }
    },
    wire: {
      viewSchema,
      view(state) {
        return state.view;
      },
      summary: false
    }
  };
}

export async function apply(ctx) {
  ctx.inject(["settings"], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber));
  });
  await ctx.sessionProjections.register(createTpsResponseProjection());
}
