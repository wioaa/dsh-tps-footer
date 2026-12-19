window.__ModuleLoader__.load({
  id: "dsh-tps-footer",
  factory: function factory(require) {
    "use strict";

    const React = require("react");
    const h = React.createElement;
    const NS = "dsh-tps-footer";
    const LIVE_WINDOW_MS = 2000;
    const MIN_OBSERVED_MS = 200;
    const SAMPLE_INTERVAL_MS = 100;
    const NOOP_SUBSCRIBE = function () { return function () {}; };

    const ZH = {
      "name.live": "实时",
      "name.average": "平均",
      "unit": " TPS",
      "tooltip.live": "近 2 秒的输出速度估算（tok/s）。统计思考、正文和工具参数的流式增量；非生成状态逐渐衰减为 0。服务端不提供逐 token 计数，因此实时值不是精确计数。",
      "tooltip.average": "当前会话已完成模型输出的平均速度（tok/s）：服务端报告的 output tokens ÷ 解码时长。解码时长从首个输出增量到响应完成，不含等待首 token 的时间；新响应完成后更新。",
      "aria.label": "模型输出速度：实时 TPS 为近 2 秒滑动窗口估算值，平均 TPS 按当前会话已完成输出统计。"
    };
    const EN = {
      "name.live": "Live",
      "name.average": "Avg",
      "unit": " TPS",
      "tooltip.live": "Estimated output rate over the last 2 seconds (tok/s), based on streamed reasoning, text, and tool-argument deltas. It decays to 0 when idle. Providers do not expose per-token counts, so this live value is approximate.",
      "tooltip.average": "Average output rate for completed model responses in this session (tok/s): provider-reported output tokens ÷ decode time. Decode time runs from the first output delta to response completion and excludes time to first token. Updates when a response settles.",
      "aria.label": "Model output speed: live TPS is estimated over a 2-second sliding window; average TPS covers completed output in this session."
    };

    const STYLES = [
      ".dsh-tps-dock{box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex:1 1 0;min-width:0;height:28px;margin:0;padding:0;color:var(--dsw-alias-label-primary,#e6e7e9);font-family:inherit;font-size:12px;font-weight:500;line-height:20px;font-variant-numeric:tabular-nums;font-feature-settings:'tnum' 1;white-space:nowrap;user-select:none;-webkit-user-select:none}",
      ".dsh-tps-dock[data-dsh-tps-host=row]{container-type:inline-size;container-name:dsh-tps}",
      ".dsh-tps-dock[data-dsh-tps-host=claude-seat]{flex:none;width:auto;height:auto;min-width:max-content}",
      ".dsh-tps-dock[data-dsh-tps-host=claude-seat]:first-child{margin-inline:auto}",
      ".dsh-tps-dock[data-dsh-tps-host=claude-seat]:not(:first-child){margin-inline-start:10px}",
      ".dsh-tps-readout{display:inline-flex;align-items:center;gap:9px;min-width:0;white-space:nowrap}",
      ".dsh-tps-metric{display:inline-flex;align-items:center;gap:4px;flex:none;cursor:default}",
      ".dsh-tps-label{color:var(--dsw-alias-label-secondary,#9ca3af);font-weight:500;letter-spacing:0}",
      ".dsh-tps-value{display:inline-block;min-width:4.4ch;color:var(--dsw-alias-label-primary,#f0f0f0);font-weight:600;font-variant-numeric:tabular-nums;font-feature-settings:'tnum' 1;text-align:right;letter-spacing:.01em}",
      ".dsh-tps-dot{display:inline-block;flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary,#8b93a1);opacity:.52;transition:background-color .18s ease,opacity .18s ease}",
      ".dsh-tps-dot.is-active{opacity:1;background:var(--dsw-alias-state-success-primary,#3fb950);animation:dsh-tps-pulse 1.6s ease-in-out infinite}",
      ".dsh-tps-approx{display:inline-block;width:.72em;color:var(--dsw-alias-label-secondary,#9ca3af);font-size:.9em;font-weight:500;text-align:center;opacity:.72}",
      ".dsh-tps-divider{display:inline-block;flex:none;width:1px;height:12px;background:var(--dsw-alias-border-l2,rgba(128,138,153,.28))}",
      "@keyframes dsh-tps-pulse{0%,100%{opacity:1}50%{opacity:.35}}",
      "body[data-dsh-claude-style] .dsh-tps-dock{color:var(--dsw-alias-label-primary,#f0f0f0);font-family:var(--dsw-font-family,inherit);font-size:calc(13px * var(--dsh-claude-interface-font-scale,1));font-weight:500;line-height:20px}",
      "body[data-dsh-claude-style] .dsh-tps-label{color:var(--dsw-alias-label-primary,#f0f0f0);font-weight:500;opacity:.68}",
      "body[data-dsh-claude-style] .dsh-tps-value{color:var(--dsw-alias-label-primary,#f0f0f0);font-weight:500}",
      "body[data-dsh-claude-style] .dsh-tps-approx{color:var(--dsw-alias-label-primary,#f0f0f0);opacity:.55}",
      "body[data-dsh-claude-style] .dsh-tps-dot.is-active{background:var(--dsw-alias-brand-primary,#d97757)}",
      "@container dsh-tps (max-width:190px){.dsh-tps-dock[data-dsh-tps-host=row] .dsh-tps-unit{display:none}.dsh-tps-dock[data-dsh-tps-host=row] .dsh-tps-readout{gap:8px}}",
      "@container dsh-tps (max-width:128px){.dsh-tps-dock[data-dsh-tps-host=row] .dsh-tps-name{display:none}.dsh-tps-dock[data-dsh-tps-host=row] .dsh-tps-readout{gap:6px}}",
      "@media(prefers-reduced-motion:reduce){.dsh-tps-dot.is-active{animation:none}}"
    ].join("\n");

    function isCjk(codePoint) {
      return codePoint >= 0x2E80 && codePoint <= 0xFFFF
        || codePoint >= 0x20000 && codePoint <= 0x3FFFF;
    }

    // Providers report usage only at completion. Estimate live density from text:
    // one unit per Latin character, two per other BMP symbol, four per CJK glyph.
    function estimateTextTokens(text) {
      if (typeof text !== "string" || text.length === 0) return 0;
      let units = 0;
      for (const character of text) {
        const codePoint = character.codePointAt(0);
        if (codePoint === 10 || codePoint === 9) units += 4;
        else if (codePoint <= 0x7E) units += 1;
        else if (isCjk(codePoint)) units += 4;
        else if (codePoint >= 0x10000) units += 8;
        else units += 2;
      }
      return units / 4;
    }

    function estimateDeltaTokens(chunk) {
      if (!chunk || typeof chunk !== "object") return 0;
      if (chunk.type === "text-delta" || chunk.type === "reasoning-delta") {
        return estimateTextTokens(chunk.text);
      }
      if (chunk.type === "tool-call-delta") {
        return estimateTextTokens(chunk.argumentsDelta) + estimateTextTokens(chunk.name);
      }
      return 0;
    }

    function averageTps(stats) {
      if (!stats || typeof stats !== "object") return null;
      const { decodeTokens, decodeMs } = stats;
      if (!Number.isFinite(decodeTokens) || !Number.isFinite(decodeMs)) return null;
      if (decodeTokens <= 0 || decodeMs <= 0) return null;
      return decodeTokens / (decodeMs / 1000);
    }

    function formatRate(value) {
      if (value === null || value === undefined || !Number.isFinite(value) || value < 0) return "—";
      return value.toFixed(1);
    }

    function liveEntry(entry) {
      if (!entry || entry.type !== "transient") return null;
      const event = entry.event;
      if (!event || event.type !== "assistant/live-chunk") return null;
      if (!event.data || typeof event.data !== "object") return null;
      if (!Number.isFinite(event.time)) return null;
      return event;
    }

    function createLiveMeter(windowMs, minObservedMs) {
      const spanMs = windowMs === undefined ? LIVE_WINDOW_MS : windowMs;
      const minimumMs = minObservedMs === undefined ? MIN_OBSERVED_MS : minObservedMs;
      let samples = [];

      function add(tokens, at) {
        if (!(tokens > 0) || !Number.isFinite(at)) return;
        samples.push({ tokens, at });
      }

      function prune(now) {
        const cutoff = now - spanMs;
        let expired = 0;
        while (expired < samples.length && samples[expired].at <= cutoff) expired += 1;
        if (expired > 0) samples.splice(0, expired);
      }

      function seed(snapshot, now) {
        samples = [];
        if (!snapshot || !Array.isArray(snapshot.entries)) return;
        const events = [];
        for (const entry of snapshot.entries) {
          const event = liveEntry(entry);
          if (event === null) continue;
          const tokens = estimateDeltaTokens(event.data.chunk);
          if (tokens > 0) events.push({ time: event.time, tokens });
        }
        if (events.length === 0) return;
        const newest = events.reduce(function (latest, event) {
          return Math.max(latest, event.time);
        }, -Infinity);
        for (const event of events) {
          const age = Math.max(0, newest - event.time);
          if (age < spanMs) add(event.tokens, now - age);
        }
        samples.sort(function (a, b) { return a.at - b.at; });
      }

      function accept(snapshot, now) {
        if (!snapshot || !snapshot.change) return;
        const change = snapshot.change;
        if (change.kind === "replace") {
          seed(snapshot, now);
          return;
        }
        if (change.kind !== "append" || !Array.isArray(change.entries)) return;
        for (const entry of change.entries) {
          const event = liveEntry(entry);
          if (event !== null) add(estimateDeltaTokens(event.data.chunk), now);
        }
      }

      function sample(now) {
        prune(now);
        if (samples.length === 0) return { tps: 0, active: false };
        let tokens = 0;
        for (const entry of samples) tokens += entry.tokens;
        if (!(tokens > 0)) return { tps: 0, active: false };
        const elapsed = now - samples[0].at;
        const observedMs = Math.max(minimumMs, Math.min(spanMs, elapsed));
        return { tps: tokens / (observedMs / 1000), active: true };
      }

      return { seed, accept, sample };
    }

    function readStats(face) {
      if (!face) return undefined;
      try {
        return face.getSnapshot();
      } catch (error) {
        return undefined;
      }
    }

    function makeSpan(doc, className, text) {
      const node = doc.createElement("span");
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    // The official right slot hides its subtree while composer activity is expanded.
    // Keep only a hidden anchor there and place the readout in the row's spare space.
    function createMeterView(doc) {
      const root = doc.createElement("span");
      root.className = "dsh-tps-dock";
      root.setAttribute("data-dsh-tps", "");
      root.setAttribute("data-dsh-tps-host", "row");
      root.setAttribute("role", "group");

      const readout = makeSpan(doc, "dsh-tps-readout");
      const live = makeSpan(doc, "dsh-tps-metric dsh-tps-live");
      const dot = makeSpan(doc, "dsh-tps-dot");
      dot.setAttribute("aria-hidden", "true");
      const liveLabel = makeSpan(doc, "dsh-tps-label");
      const liveName = makeSpan(doc, "dsh-tps-name", "实时");
      const liveUnit = makeSpan(doc, "dsh-tps-unit", " TPS");
      liveLabel.append(liveName, liveUnit);
      const approx = makeSpan(doc, "dsh-tps-approx", "≈");
      approx.setAttribute("aria-hidden", "true");
      const liveValue = makeSpan(doc, "dsh-tps-value", "—");
      live.append(dot, liveLabel, approx, liveValue);

      const divider = makeSpan(doc, "dsh-tps-divider");
      divider.setAttribute("aria-hidden", "true");

      const average = makeSpan(doc, "dsh-tps-metric dsh-tps-average");
      const averageLabel = makeSpan(doc, "dsh-tps-label");
      const averageName = makeSpan(doc, "dsh-tps-name", "平均");
      const averageUnit = makeSpan(doc, "dsh-tps-unit", " TPS");
      averageLabel.append(averageName, averageUnit);
      const averageValue = makeSpan(doc, "dsh-tps-value", "—");
      average.append(averageLabel, averageValue);

      readout.append(live, divider, average);
      root.append(readout);

      function update(view) {
        liveName.textContent = view.liveName;
        averageName.textContent = view.averageName;
        liveUnit.textContent = view.unit;
        averageUnit.textContent = view.unit;
        live.className = "dsh-tps-metric dsh-tps-live" + (view.active ? " is-active" : "");
        dot.className = "dsh-tps-dot" + (view.active ? " is-active" : "");
        approx.setAttribute("aria-hidden", view.active ? "false" : "true");
        approx.style.visibility = view.active ? "visible" : "hidden";
        liveValue.textContent = view.liveText;
        averageValue.textContent = view.averageText;
        live.title = view.liveTooltip;
        average.title = view.averageTooltip;
        root.setAttribute("aria-label", view.ariaLabel);
      }

      return { element: root, update };
    }

    function owningRow(anchor) {
      if (!anchor || typeof anchor.closest !== "function") return null;
      const card = anchor.closest("[data-composer-card]");
      if (!card) return null;
      let child = anchor;
      while (child && child.parentElement !== card) child = child.parentElement;
      return child;
    }

    function themeFooterSeat(row) {
      for (const child of row.children) {
        if (!child.classList || !child.classList.contains("dsh-claude-footer-slot")) continue;
        const seat = child.firstElementChild;
        if (seat && seat.classList.contains("dsh-claude-footer-seat")) return seat;
      }
      return null;
    }

    function placeMeter(node, row, trailing) {
      if (!row.isConnected || !trailing.isConnected) return false;
      const seat = themeFooterSeat(row);
      if (seat) {
        if (node.parentElement !== seat) seat.appendChild(node);
        node.setAttribute("data-dsh-tps-host", "claude-seat");
        return true;
      }
      if (node.parentElement !== row || node.nextSibling !== trailing) {
        row.insertBefore(node, trailing);
      }
      node.setAttribute("data-dsh-tps-host", "row");
      return true;
    }

    function TpsBar(props) {
      const ctx = props.ctx;
      const t = typeof props.t === "function" ? props.t : props.boundT;
      const current = ctx.get("uiSession").current;
      const subscribeCurrent = React.useCallback(function (listener) {
        return current.subscribe(listener);
      }, [current]);
      const getCurrent = React.useCallback(function () {
        return current.getSnapshot();
      }, [current]);
      const selection = React.useSyncExternalStore(subscribeCurrent, getCurrent);
      const sessionId = selection && selection.key !== undefined ? selection.key : undefined;
      let binding;
      let face;
      if (sessionId !== undefined) {
        try {
          binding = ctx.get("sessions").binding(sessionId);
          face = binding && binding.session && binding.session.projections
            ? binding.session.projections.faceOf("sessionStats")
            : undefined;
        } catch (error) {
          binding = undefined;
          face = undefined;
        }
      }
      const eventSource = binding ? binding.eventSource : undefined;
      const subscribeStats = React.useMemo(function () {
        if (!face) return NOOP_SUBSCRIBE;
        return function (listener) { return face.subscribe(listener); };
      }, [face]);
      const getStats = React.useCallback(function () {
        return readStats(face);
      }, [face]);
      const stats = React.useSyncExternalStore(subscribeStats, getStats);
      const average = averageTps(stats);
      const [live, setLive] = React.useState({ sessionId: null, tps: 0, active: false });
      const anchorRef = React.useRef(null);
      const updateRef = React.useRef(null);

      React.useEffect(function () {
        const key = sessionId === undefined ? null : sessionId;
        if (!eventSource) {
          setLive({ sessionId: key, tps: 0, active: false });
          return undefined;
        }
        const meter = createLiveMeter();
        const now = function () {
          return typeof performance !== "undefined" && typeof performance.now === "function"
            ? performance.now()
            : Date.now();
        };
        const publish = function () {
          const next = meter.sample(now());
          setLive(function (previous) {
            if (previous.sessionId === key && previous.active === next.active && previous.tps === next.tps) {
              return previous;
            }
            return { sessionId: key, tps: next.tps, active: next.active };
          });
        };
        meter.seed(eventSource.getSnapshot(), now());
        publish();
        const unsubscribe = eventSource.subscribe(function () {
          meter.accept(eventSource.getSnapshot(), now());
          publish();
        });
        const timer = setInterval(publish, SAMPLE_INTERVAL_MS);
        return function () {
          unsubscribe();
          clearInterval(timer);
        };
      }, [sessionId, eventSource]);

      React.useLayoutEffect(function () {
        const anchor = anchorRef.current;
        const row = owningRow(anchor);
        if (!row) return undefined;
        let directChild = anchor;
        while (directChild && directChild.parentElement !== row) directChild = directChild.parentElement;
        if (!directChild) return undefined;
        const doc = anchor.ownerDocument;
        const style = doc.createElement("style");
        style.setAttribute("data-dsh-tps-style", "");
        style.textContent = STYLES;
        doc.head.appendChild(style);
        const view = createMeterView(doc);
        updateRef.current = view.update;
        let disposed = false;
        let queued = false;
        const place = function () {
          if (!disposed) placeMeter(view.element, row, directChild);
        };
        place();
        const observer = new MutationObserver(function () {
          if (queued) return;
          queued = true;
          queueMicrotask(function () {
            queued = false;
            place();
          });
        });
        observer.observe(row, { childList: true, subtree: true });
        return function () {
          disposed = true;
          observer.disconnect();
          updateRef.current = null;
          view.element.remove();
          style.remove();
        };
      }, []);

      React.useLayoutEffect(function () {
        if (typeof updateRef.current !== "function") return;
        updateRef.current({
          liveName: t("name.live"),
          averageName: t("name.average"),
          unit: t("unit"),
          active,
          liveText,
          averageText,
          liveTooltip: t("tooltip.live"),
          averageTooltip: t("tooltip.average"),
          ariaLabel: t("aria.label")
        });
      });

      const hasSession = sessionId !== undefined && Boolean(binding);
      const currentLive = live.sessionId === (sessionId === undefined ? null : sessionId)
        ? live
        : { tps: 0, active: false };
      const active = hasSession && currentLive.active;
      const liveText = hasSession ? formatRate(currentLive.tps) : "—";
      const averageText = formatRate(average);

      return h("span", {
        ref: anchorRef,
        className: "dsh-tps-slot-anchor",
        "aria-hidden": "true",
        style: { display: "none" }
      });
    }

    return {
      inject: ["slots", "locale", "uiSession", "sessions"],
      apply: function apply(ctx) {
        ctx.effect(function () {
          return ctx.locale.register(NS, { zh: ZH, en: EN });
        }, "dsh-tps-footer: dictionaries");
        const boundT = ctx.locale.bind(NS);
        ctx.slots.inject("conversation.input.right", function () {
          return ctx.slots.register({
            name: "conversation.input.right",
            id: "dsh-tps-footer",
            order: 10,
            locale: NS
          }, function TpsBarSlot(slotProps) {
            return h(TpsBar, Object.assign({}, slotProps, { ctx: ctx, boundT: boundT }));
          });
        });
      },
      __dshTpsInternals: {
        estimateTextTokens,
        estimateDeltaTokens,
        averageTps,
        formatRate,
        createLiveMeter,
        createMeterView,
        themeFooterSeat,
        placeMeter,
        TpsBar
      }
    };
  }
});
