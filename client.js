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
    const MAX_FINITE_TOKENS = 1000000;
    const DEFAULT_RECENT_TOKENS = 16000;
    const NOOP_SUBSCRIBE = function () { return function () {}; };

    const TOOLBOX_REGISTRY_KEY = "__dshWioaaToolboxV1";
    function toolPanelRegistry() {
      let existing = globalThis[TOOLBOX_REGISTRY_KEY]
      if (existing) return existing
      const tools = new Map()
      const hubs = new Set()
      const listeners = new Set()
      let snapshot = []
      let registrations = 0

      const notify = () => {
        snapshot = Array.from(tools.values()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id))
        for (const listener of Array.from(listeners)) {
          try {
            listener()
          } catch (error) {
            console.error('[wioaa-toolbox] panel listener failed', error)
          }
        }
      }

      const unmountStandalone = (entry) => {
        if (!entry.standaloneDispose) return
        const dispose = entry.standaloneDispose
        entry.standaloneDispose = null
        dispose()
      }

      const sync = (entry) => {
        if (!tools.has(entry.id)) return
        try {
          if (hubs.size > 0) {
            unmountStandalone(entry)
          } else if (!entry.standaloneDispose) {
            const dispose = entry.mountStandalone()
            entry.standaloneDispose = typeof dispose === 'function' ? dispose : () => {}
          }
        } catch (error) {
          console.error('[wioaa-toolbox] panel registration failed', entry.id, error)
        }
      }

      const created = {
        version: 1,
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        getSnapshot() {
          return snapshot
        },
        hasHub() {
          return hubs.size > 0
        },
        registerTool(entry) {
          if (!entry || typeof entry.id !== 'string' || typeof entry.render !== 'function' || typeof entry.mountStandalone !== 'function') {
            throw new TypeError('Invalid tool panel entry')
          }
          if (tools.has(entry.id)) throw new Error('Duplicate tool panel: ' + entry.id)
          const registered = { ...entry, registrationId: ++registrations, standaloneDispose: null }
          tools.set(entry.id, registered)
          sync(registered)
          notify()
          let active = true
          return () => {
            if (!active) return
            active = false
            if (tools.get(entry.id) === registered) tools.delete(entry.id)
            try {
              unmountStandalone(registered)
            } catch (error) {
              console.error('[wioaa-toolbox] standalone cleanup failed', entry.id, error)
            } finally {
              notify()
            }
          }
        },
        registerHub(id) {
          if (typeof id !== 'string' || id === '') throw new TypeError('Hub id is required')
          if (hubs.has(id)) throw new Error('Duplicate tool hub: ' + id)
          hubs.add(id)
          for (const entry of tools.values()) sync(entry)
          notify()
          let active = true
          return () => {
            if (!active) return
            active = false
            hubs.delete(id)
            if (hubs.size === 0) {
              for (const entry of tools.values()) sync(entry)
            }
            notify()
          }
        },
      }
      Object.defineProperty(globalThis, TOOLBOX_REGISTRY_KEY, { value: created, configurable: true, enumerable: false, writable: false })
      return created
    }

    const ZH = {
      "name.live": "实时",
      "name.average": "平均",
      "unit": " TPS",
      "tooltip.live": "近 2 秒的输出速度估算（tok/s）。统计思考、正文和工具参数的流式增量；非生成状态逐渐衰减为 0。服务端不提供逐 token 计数，因此实时值不是精确计数。",
      "tooltip.averageAll": "当前会话全部已完成模型输出的平均速度（tok/s）：服务端报告的 output tokens ÷ 解码时长。解码时长从首个输出增量到响应完成，不含等待首 token 的时间；新响应完成后更新。",
      "tooltip.averageWindow": "最近 {limit} 个已统计输出 Token 的平均速度（tok/s）。从最新完成的响应向前取足窗口；整条纳入的响应使用完整解码耗时，跨入窗口边界的那条按纳入 Token 的比例折算。不含首 token 等待和工具执行，未完成的响应完成后才计入。",
      "tooltip.averageCovered": "当前累计已统计输出为 {total} Token，未超过设置的最近 {limit} Token，因此按全部已完成输出计算平均速度（tok/s）。",
      "tooltip.averageFallback": "设置范围是最近 {limit} 个输出 Token，但逐响应明细尚未就绪。当前暂时显示本会话全部已完成输出的累计平均速度（tok/s），明细可用后自动切换。",
      "aria.label": "模型输出速度：实时 TPS 为近 2 秒滑动窗口估算值，平均 TPS 按所选统计范围的已完成输出计算。",
      "nav.label": "TPS 底栏",
      "toolbox.description.all": "平均 TPS：统计全部已完成输出的 Token",
      "toolbox.description.recent": "平均 TPS：统计最近 {tokens} 个已完成输出 Token",
      "settings.eyebrow": "TPS FOOTER",
      "settings.title": "TPS 底栏",
      "settings.intro": "设置输入框底栏里「平均 TPS」的统计范围。实时 TPS 始终按最近 2 秒估算，不受这里影响。",
      "settings.card.title": "平均 TPS 统计范围",
      "settings.card.description": "平均速度只统计已完成并带服务端用量的模型响应。选择要纳入最近多少输出 Token。",
      "settings.mode.legend": "选择平均 TPS 的统计范围",
      "settings.mode.all.label": "全部 Token",
      "settings.mode.all.badge": "默认",
      "settings.mode.all.description": "统计当前会话全部已完成输出，直接使用 DSH 原生累计的 Token 数与解码耗时。",
      "settings.mode.recent.label": "最近 N 个 Token",
      "settings.mode.recent.description": "只统计最近的输出：从最新完成的响应向前取足 N 个 Token，跨入窗口边界的那条响应按 Token 比例折算耗时。",
      "settings.amount.label": "最近输出 Token 数",
      "settings.amount.unit": "Token",
      "settings.amount.hint": "可填 1–1,000,000 的整数。超过当前会话累计时自动等同全部 Token；需要不限数量请选「全部 Token」。",
      "settings.amount.invalid": "请输入 1 到 1,000,000 之间的整数。",
      "settings.status.loading": "正在读取原生配置…",
      "settings.status.unavailable": "当前无法读写原生配置，底栏会按全部 Token 显示。",
      "settings.status.clean": "当前生效：{range}",
      "settings.status.dirty": "有未保存的更改",
      "settings.status.saved": "已保存并生效：{range}",
      "settings.save": "保存",
      "settings.saving": "正在保存…",
      "settings.error.rejected": "DSH 没有接受这次更改，已保留你的输入。请检查配置后重试。",
      "settings.error.network": "无法连接到 DSH 宿主，更改尚未保存。",
      "settings.error.unavailable": "原生配置当前不可写，更改尚未保存。",
      "settings.range.all": "全部 Token",
      "settings.range.recent": "最近 {tokens} 个 Token",
      "settings.note": "「全部 Token」与 DSH 官方会话统计一致。选择最近 N 个 Token 时，只有跨入窗口边界的那条响应需要按时长比例估算；未完成的回复不计入，完成后才更新。若明细尚未就绪，底栏会暂时回退为全部累计，并在悬停说明中标明。"
    };
    const EN = {
      "name.live": "Live",
      "name.average": "Avg",
      "unit": " TPS",
      "tooltip.live": "Estimated output rate over the last 2 seconds (tok/s), based on streamed reasoning, text, and tool-argument deltas. It decays to 0 when idle. Providers do not expose per-token counts, so this live value is approximate.",
      "tooltip.averageAll": "Average output rate for all completed model responses in this session (tok/s): provider-reported output tokens ÷ decode time. Decode time runs from the first output delta to response completion and excludes time to first token. Updates when a response settles.",
      "tooltip.averageWindow": "Average output rate over the most recent {limit} counted output tokens (tok/s). Walks backward from the newest completed responses; fully included responses use their whole decode time, and the response crossing the window boundary contributes time in proportion to its included tokens. Excludes time to first token and tool execution; unfinished responses count only after they settle.",
      "tooltip.averageCovered": "This session has {total} counted output tokens so far, within the configured Last {limit} tokens range, so the average uses all completed output (tok/s).",
      "tooltip.averageFallback": "The selected range is the last {limit} output tokens, but per-response detail is not ready yet. Showing the full-session cumulative average (tok/s) for now; it will switch automatically when the detail is available.",
      "aria.label": "Model output speed: live TPS is estimated over a 2-second sliding window; average TPS covers completed output in the selected range.",
      "nav.label": "TPS footer",
      "toolbox.description.all": "Average TPS: all completed output tokens",
      "toolbox.description.recent": "Average TPS: last {tokens} completed output tokens",
      "settings.eyebrow": "TPS FOOTER",
      "settings.title": "TPS footer",
      "settings.intro": "Choose how much completed output the Avg TPS readout in the composer footer covers. Live TPS remains an estimate over the last two seconds and is not affected.",
      "settings.card.title": "Average TPS range",
      "settings.card.description": "Average speed includes only completed model responses with provider-reported usage. Choose how many recent output tokens to include.",
      "settings.mode.legend": "Average TPS range",
      "settings.mode.all.label": "All tokens",
      "settings.mode.all.badge": "Default",
      "settings.mode.all.description": "Use every completed output in the current session, directly from DSH's native cumulative token count and decode time.",
      "settings.mode.recent.label": "Last N tokens",
      "settings.mode.recent.description": "Use only recent output: walk backward from the newest completed response until N tokens are covered. The response crossing the window boundary contributes decode time in proportion to its included tokens.",
      "settings.amount.label": "Recent output tokens",
      "settings.amount.unit": "tokens",
      "settings.amount.hint": "Enter a whole number from 1 to 1,000,000. If it exceeds this session's cumulative total, all tokens are used. Choose All tokens for no limit.",
      "settings.amount.invalid": "Enter a whole number between 1 and 1,000,000.",
      "settings.status.loading": "Reading native configuration…",
      "settings.status.unavailable": "Native configuration is unavailable. The footer will use All tokens.",
      "settings.status.clean": "In effect: {range}",
      "settings.status.dirty": "Unsaved changes",
      "settings.status.saved": "Saved and in effect: {range}",
      "settings.save": "Save",
      "settings.saving": "Saving…",
      "settings.error.rejected": "DSH did not accept this change. Your input is still here; check the configuration and try again.",
      "settings.error.network": "Could not reach the DSH host. Your change was not saved.",
      "settings.error.unavailable": "Native configuration is not writable. Your change was not saved.",
      "settings.range.all": "All tokens",
      "settings.range.recent": "Last {tokens} tokens",
      "settings.note": "All tokens matches DSH's official session statistics. With Last N tokens, only the response crossing the window boundary needs proportional decode-time estimation; unfinished replies contribute nothing until they complete. If the detail is not ready yet, the footer temporarily falls back to the full cumulative average and says so on hover."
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

    const SETTINGS_STYLES = [
      ".dsh-tps-settings{box-sizing:border-box;width:100%;max-width:760px;padding:4px 0 40px;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:22px;text-align:left;-webkit-font-smoothing:antialiased}",
      ".dsh-tps-settings *,.dsh-tps-settings *::before,.dsh-tps-settings *::after{box-sizing:border-box}",
      ".dsh-tps-settings-header{margin:0 0 24px}",
      ".dsh-tps-settings-eyebrow{margin:0 0 8px;color:var(--dsw-alias-brand-primary);font-size:12px;font-weight:600;line-height:18px;letter-spacing:.07em}",
      ".dsh-tps-settings-title{margin:0 0 8px;color:var(--dsw-alias-label-primary);font-size:24px;font-weight:600;line-height:32px;letter-spacing:-.015em}",
      ".dsh-tps-settings-lede{max-width:640px;margin:0;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:22px}",
      ".dsh-tps-settings-card{overflow:hidden;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-panel,16px);background:var(--dsw-alias-bg-base)}",
      ".dsh-tps-settings-card-head{display:flex;align-items:flex-start;gap:12px;padding:20px 22px 18px;border-bottom:1px solid var(--dsw-alias-border-l1)}",
      ".dsh-tps-settings-mark{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:10px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 11%,transparent)}",
      ".dsh-tps-settings-heading{flex:1;min-width:0}",
      ".dsh-tps-settings-card-title{margin:0;color:var(--dsw-alias-label-primary);font-size:16px;font-weight:600;line-height:24px}",
      ".dsh-tps-settings-card-desc{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}",
      ".dsh-tps-settings-body{padding:0 22px}",
      ".dsh-tps-settings-options{display:grid;gap:0;min-width:0;margin:0;padding:0;border:0}",
      ".dsh-tps-settings-legend{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}",
      ".dsh-tps-settings-option{display:flex;align-items:flex-start;gap:12px;padding:16px 0;cursor:pointer}",
      ".dsh-tps-settings-option + .dsh-tps-settings-option{border-top:1px solid var(--dsw-alias-border-l1)}",
      ".dsh-tps-settings-option.is-disabled{cursor:default;opacity:.6}",
      ".dsh-tps-settings-radio{flex:none;width:16px;height:16px;margin:3px 0 0;accent-color:var(--dsw-alias-brand-primary);cursor:inherit}",
      ".dsh-tps-settings-option-copy{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".dsh-tps-settings-option-label{display:flex;align-items:center;flex-wrap:wrap;gap:8px;color:var(--dsw-alias-label-primary);font-size:14px;font-weight:500;line-height:22px}",
      ".dsh-tps-settings-badge{display:inline-flex;align-items:center;height:20px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);font-size:11px;font-weight:500;line-height:16px;white-space:nowrap}",
      ".dsh-tps-settings-option-desc{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}",
      ".dsh-tps-settings-amount{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;padding:16px 0 18px 28px;border-top:1px solid var(--dsw-alias-border-l1)}",
      ".dsh-tps-settings-amount-label{flex:1 1 180px;min-width:0;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;line-height:20px}",
      ".dsh-tps-settings-input-wrap{display:inline-flex;align-items:center;flex:none;overflow:hidden;height:34px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}",
      ".dsh-tps-settings-input-wrap:focus-within{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}",
      ".dsh-tps-settings-input-wrap.is-invalid{border-color:var(--dsw-alias-state-error-primary)}",
      ".dsh-tps-settings-input-wrap.is-invalid:focus-within{border-color:var(--dsw-alias-state-error-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-error-primary) 22%,transparent)}",
      ".dsh-tps-settings-input{width:132px;height:100%;margin:0;padding:0 10px 0 12px;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;font-variant-numeric:tabular-nums;text-align:right}",
      ".dsh-tps-settings-input:disabled{opacity:.6;cursor:default}",
      ".dsh-tps-settings-unit{flex:none;padding:0 11px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:20px}",
      ".dsh-tps-settings-hint{flex-basis:100%;margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}",
      ".dsh-tps-settings-error{flex-basis:100%;margin:0;color:var(--dsw-alias-state-error-primary);font-size:12px;font-weight:500;line-height:18px}",
      ".dsh-tps-settings-card-foot{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 22px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}",
      ".dsh-tps-settings-sync{display:inline-flex;align-items:center;gap:7px;min-width:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}",
      ".dsh-tps-settings-sync-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}",
      ".dsh-tps-settings-sync.is-dirty{color:var(--dsw-alias-state-warn-primary)}",
      ".dsh-tps-settings-sync.is-dirty .dsh-tps-settings-sync-dot{background:var(--dsw-alias-state-warn-primary)}",
      ".dsh-tps-settings-sync.is-saved{color:var(--dsw-alias-state-success-primary)}",
      ".dsh-tps-settings-sync.is-saved .dsh-tps-settings-sync-dot{background:var(--dsw-alias-state-success-primary)}",
      ".dsh-tps-settings-save{display:inline-flex;align-items:center;justify-content:center;flex:none;min-width:88px;height:34px;padding:0 18px;border:1px solid transparent;border-radius:10px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font:inherit;font-size:13px;font-weight:600;line-height:20px;white-space:nowrap;cursor:pointer}",
      ".dsh-tps-settings-save:hover:not(:disabled){filter:brightness(1.06)}",
      ".dsh-tps-settings-save:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}",
      ".dsh-tps-settings-save:disabled{opacity:.45;cursor:default}",
      ".dsh-tps-settings-feedback{display:flex;align-items:flex-start;gap:8px;margin:0;padding:12px 22px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-state-success-primary);font-size:13px;line-height:20px}",
      ".dsh-tps-settings-feedback.is-error{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent)}",
      ".dsh-tps-settings-feedback-dot{flex:none;width:6px;height:6px;margin-top:7px;border-radius:50%;background:currentColor}",
      ".dsh-tps-settings-note{display:flex;gap:10px;margin:16px 2px 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:20px}",
      ".dsh-tps-settings-note-mark{flex:none;display:grid;place-items:center;width:18px;height:18px;margin-top:1px;border:1px solid var(--dsw-alias-border-l2);border-radius:50%;color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;line-height:16px}",
      "@media(max-width:520px){.dsh-tps-settings-card-head{padding:16px}.dsh-tps-settings-body{padding:0 16px}.dsh-tps-settings-card-foot{flex-wrap:wrap;padding:12px 16px}.dsh-tps-settings-amount{padding-left:0}.dsh-tps-settings-feedback{padding:12px 16px}.dsh-tps-settings-input{width:112px}.dsh-tps-settings-save{margin-left:auto}}"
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

    const TOKEN_COUNT_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

    function formatTokenCount(value) {
      return Number.isFinite(value) ? TOKEN_COUNT_FORMAT.format(value) : "";
    }

    function parseAverageTokenInput(value) {
      const text = typeof value === "string" ? value.trim() : "";
      if (!/^[0-9]+$/.test(text)) return null;
      const amount = Number(text);
      return Number.isSafeInteger(amount) && amount >= 1 && amount <= MAX_FINITE_TOKENS ? amount : null;
    }

    function normalizeAverageTokens(value) {
      return Number.isInteger(value) && value >= 1 && value <= MAX_FINITE_TOKENS ? value : 0;
    }

    function averageTokensFromSnapshot(snapshot) {
      if (!snapshot || snapshot.status !== "ready" || !snapshot.value || typeof snapshot.value !== "object") return 0;
      return normalizeAverageTokens(snapshot.value.averageTokens);
    }

    function formatRange(t, averageTokens) {
      const amount = normalizeAverageTokens(averageTokens);
      return amount === 0 ? t("settings.range.all") : t("settings.range.recent").replace("{tokens}", formatTokenCount(amount));
    }

    function usableTotals(value) {
      return Boolean(value && typeof value === "object"
        && Number.isFinite(value.decodeTokens) && value.decodeTokens > 0
        && Number.isFinite(value.decodeMs) && value.decodeMs > 0);
    }

    function selectAverageTps(detail, stats, limit) {
      const hasOfficial = usableTotals(stats);
      const hasDetail = usableTotals(detail);
      const source = hasOfficial ? stats : hasDetail ? detail : null;
      if (!source) return { mode: "empty", tps: null, tokens: 0, decodeMs: 0 };
      const total = source.decodeTokens;
      const totalMs = source.decodeMs;
      const full = function (mode) {
        return { mode, tps: total / (totalMs / 1000), tokens: total, decodeMs: totalMs };
      };
      if (limit === null || limit === undefined) return full("all");
      if (!Number.isInteger(limit) || limit <= 0) return { mode: "empty", tps: null, tokens: 0, decodeMs: 0 };
      if (limit >= total) return full("all");
      if (!hasDetail || !Array.isArray(detail.responses)) return full("fallback");
      if (hasOfficial && (detail.decodeTokens !== stats.decodeTokens || detail.decodeMs !== stats.decodeMs)) return full("fallback");
      let tokens = 0;
      let decodeMs = 0;
      for (let index = detail.responses.length - 1; index >= 0 && tokens < limit; index -= 1) {
        const response = detail.responses[index];
        if (!Array.isArray(response) || response.length !== 2) return full("fallback");
        const responseTokens = response[0];
        const responseMs = response[1];
        if (!(typeof responseTokens === "number" && Number.isFinite(responseTokens) && responseTokens > 0) || !(typeof responseMs === "number" && Number.isFinite(responseMs) && responseMs >= 0)) return full("fallback");
        const taken = Math.min(responseTokens, limit - tokens);
        tokens += taken;
        decodeMs += responseMs * (taken / responseTokens);
      }
      if (tokens < limit) return full("fallback");
      return { mode: "window", tps: decodeMs > 0 ? tokens / (decodeMs / 1000) : null, tokens, decodeMs };
    }

    function averageTooltip(t, result, limit) {
      const amount = Number.isInteger(limit) && limit > 0 ? limit : 0;
      if (amount === 0) return t("tooltip.averageAll");
      const values = { limit: formatTokenCount(amount), total: formatTokenCount(result.tokens) };
      let key = "tooltip.averageWindow";
      if (result.mode === "fallback") key = "tooltip.averageFallback";
      else if (result.mode === "all") key = "tooltip.averageCovered";
      return t(key).replace(/\{(limit|total)\}/g, function (match, name) { return values[name]; });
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
      let responseFace;
      if (sessionId !== undefined) {
        try {
          binding = ctx.get("sessions").binding(sessionId);
        } catch (error) {
          binding = undefined;
        }
        const projections = binding && binding.session ? binding.session.projections : undefined;
        if (projections) {
          try { face = projections.faceOf("sessionStats"); } catch (error) { face = undefined; }
          try { responseFace = projections.faceOf("dshTpsResponses"); } catch (error) { responseFace = undefined; }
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
      const subscribeDetail = React.useMemo(function () {
        if (!responseFace) return NOOP_SUBSCRIBE;
        return function (listener) { return responseFace.subscribe(listener); };
      }, [responseFace]);
      const getDetail = React.useCallback(function () {
        return readStats(responseFace);
      }, [responseFace]);
      const detail = React.useSyncExternalStore(subscribeDetail, getDetail);
      const form = props.form;
      const subscribePreferences = React.useMemo(function () {
        if (!form || typeof form.subscribe !== "function") return NOOP_SUBSCRIBE;
        return function (listener) { return form.subscribe(listener); };
      }, [form]);
      const getPreferences = React.useCallback(function () {
        if (!form || typeof form.getSnapshot !== "function") return undefined;
        try { return form.getSnapshot(); } catch (error) { return undefined; }
      }, [form]);
      const preferences = React.useSyncExternalStore(subscribePreferences, getPreferences);
      const averageTokens = averageTokensFromSnapshot(preferences);
      const averageLimit = averageTokens === 0 ? null : averageTokens;
      const average = selectAverageTps(detail, stats, averageLimit);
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
          averageTooltip: averageTooltip(t, average, averageLimit),
          ariaLabel: t("aria.label")
        });
      });

      const hasSession = sessionId !== undefined && Boolean(binding);
      const currentLive = live.sessionId === (sessionId === undefined ? null : sessionId)
        ? live
        : { tps: 0, active: false };
      const active = hasSession && currentLive.active;
      const liveText = hasSession ? formatRate(currentLive.tps) : "—";
      const averageText = formatRate(average.tps);

      return h("span", {
        ref: anchorRef,
        className: "dsh-tps-slot-anchor",
        "aria-hidden": "true",
        style: { display: "none" }
      });
    }

    function SettingsGauge() {
      return h("svg", {
        viewBox: "0 0 24 24",
        width: 20,
        height: 20,
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.8,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true"
      },
      h("path", { d: "M3.8 17.2a8.2 8.2 0 0 1 16.4 0" }),
      h("path", { d: "M12 14.2l4.1-4.7" }),
      h("circle", { cx: 12, cy: 14.2, r: 1.5, fill: "currentColor", stroke: "none" }));
    }

    function TpsSettings(props) {
      const t = props.boundT;
      const form = props.form;
      const subscribe = React.useCallback(function (listener) {
        return form.subscribe(listener);
      }, [form]);
      const getSnapshot = React.useCallback(function () {
        return form.getSnapshot();
      }, [form]);
      const snapshot = React.useSyncExternalStore(subscribe, getSnapshot);
      const status = snapshot && typeof snapshot.status === "string" ? snapshot.status : "unavailable";
      const canEdit = status === "ready" && Boolean(snapshot.writable);
      const saved = status === "ready" ? averageTokensFromSnapshot(snapshot) : 0;
      const [mode, setMode] = React.useState(saved > 0 ? "recent" : "all");
      const [amount, setAmount] = React.useState(String(saved > 0 ? saved : DEFAULT_RECENT_TOKENS));
      const [saving, setSaving] = React.useState(false);
      const [feedback, setFeedback] = React.useState(null);
      const alive = React.useRef(true);

      React.useEffect(function () {
        setMode(saved > 0 ? "recent" : "all");
        if (saved > 0) setAmount(String(saved));
      }, [saved]);
      React.useEffect(function () {
        alive.current = true;
        return function () { alive.current = false; };
      }, []);
      React.useEffect(function () {
        const doc = document;
        const style = doc.createElement("style");
        style.setAttribute("data-dsh-tps-settings-style", "");
        style.textContent = SETTINGS_STYLES;
        doc.head.appendChild(style);
        return function () { style.remove(); };
      }, []);

      const parsed = mode === "recent" ? parseAverageTokenInput(amount) : 0;
      const invalid = mode === "recent" && parsed === null;
      const dirty = mode === "all" ? saved !== 0 : invalid || parsed !== saved;
      const disabled = !canEdit || saving;
      const savedNotice = feedback && feedback.kind === "saved" && feedback.value === saved;
      const statusKey = status === "loading"
        ? "settings.status.loading"
        : status !== "ready"
          ? "settings.status.unavailable"
          : saving
            ? "settings.saving"
            : savedNotice
              ? "settings.status.saved"
              : dirty
                ? "settings.status.dirty"
                : "settings.status.clean";
      const statusText = t(statusKey).replace("{range}", formatRange(t, saved));
      const statusClass = savedNotice && !dirty
        ? " is-saved"
        : dirty && status === "ready" ? " is-dirty" : "";

      const chooseMode = function (next) {
        if (disabled || next === mode) return;
        setMode(next);
        setFeedback(null);
      };
      const changeAmount = function (event) {
        setAmount(event.target.value);
        setFeedback(null);
      };
      const submit = async function (event) {
        event.preventDefault();
        if (saving) return;
        if (invalid) {
          setFeedback({ kind: "validation" });
          return;
        }
        const next = mode === "all" ? 0 : parsed;
        if (!canEdit) {
          setFeedback({ kind: "error", key: "unavailable" });
          return;
        }
        if (next === saved) return;
        setSaving(true);
        setFeedback(null);
        try {
          const current = form.getSnapshot();
          if (!current || current.status !== "ready" || !current.writable) {
            if (alive.current) setFeedback({ kind: "error", key: "unavailable" });
            return;
          }
          const accepted = await form.set("averageTokens", next);
          if (alive.current) setFeedback(accepted ? { kind: "saved", value: next } : { kind: "error", key: "rejected" });
        } catch (error) {
          if (alive.current) setFeedback({ kind: "error", key: "network" });
        } finally {
          if (alive.current) setSaving(false);
        }
      };

      const errorText = invalid
        ? t("settings.amount.invalid")
        : feedback && feedback.kind === "validation"
          ? t("settings.amount.invalid")
          : null;
      const submitError = feedback && feedback.kind === "error" ? t("settings.error." + feedback.key) : null;

      const option = function (value, labelKey, badgeKey, descriptionKey) {
        const checked = mode === value;
        return h("label", { className: "dsh-tps-settings-option" + (disabled ? " is-disabled" : "") },
          h("input", {
            className: "dsh-tps-settings-radio",
            type: "radio",
            name: "dsh-tps-average-range",
            value,
            checked,
            disabled,
            onChange: function () { chooseMode(value); }
          }),
          h("span", { className: "dsh-tps-settings-option-copy" },
            h("span", { className: "dsh-tps-settings-option-label" },
              t(labelKey),
              badgeKey ? h("span", { className: "dsh-tps-settings-badge" }, t(badgeKey)) : null),
            h("span", { className: "dsh-tps-settings-option-desc" }, t(descriptionKey))));
      };

      return h("section", { className: "dsh-tps-settings", "data-dsh-tps-settings": "", "aria-labelledby": "dsh-tps-settings-title" },
        h("header", { className: "dsh-tps-settings-header" },
          h("p", { className: "dsh-tps-settings-eyebrow" }, t("settings.eyebrow")),
          h("h2", { id: "dsh-tps-settings-title", className: "dsh-tps-settings-title" }, t("settings.title")),
          h("p", { className: "dsh-tps-settings-lede" }, t("settings.intro"))),
        h("form", { className: "dsh-tps-settings-card", onSubmit: submit, noValidate: true, "aria-busy": saving ? "true" : "false" },
          h("div", { className: "dsh-tps-settings-card-head" },
            h("span", { className: "dsh-tps-settings-mark" }, h(SettingsGauge)),
            h("div", { className: "dsh-tps-settings-heading" },
              h("h3", { className: "dsh-tps-settings-card-title" }, t("settings.card.title")),
              h("p", { className: "dsh-tps-settings-card-desc" }, t("settings.card.description")))),
          h("div", { className: "dsh-tps-settings-body" },
            h("fieldset", { className: "dsh-tps-settings-options", disabled },
              h("legend", { className: "dsh-tps-settings-legend" }, t("settings.mode.legend")),
              option("all", "settings.mode.all.label", "settings.mode.all.badge", "settings.mode.all.description"),
              option("recent", "settings.mode.recent.label", null, "settings.mode.recent.description")),
            mode === "recent" ? h("div", { className: "dsh-tps-settings-amount" },
              h("label", { className: "dsh-tps-settings-amount-label", htmlFor: "dsh-tps-settings-tokens" }, t("settings.amount.label")),
              h("span", { className: "dsh-tps-settings-input-wrap" + (invalid ? " is-invalid" : "") },
                h("input", {
                  id: "dsh-tps-settings-tokens",
                  className: "dsh-tps-settings-input",
                  type: "text",
                  inputMode: "numeric",
                  autoComplete: "off",
                  spellCheck: false,
                  value: amount,
                  disabled,
                  "aria-invalid": invalid ? "true" : "false",
                  "aria-describedby": "dsh-tps-settings-tokens-hint" + (errorText ? " dsh-tps-settings-tokens-error" : ""),
                  onChange: changeAmount
                }),
                h("span", { className: "dsh-tps-settings-unit", "aria-hidden": "true" }, t("settings.amount.unit"))),
              h("p", { id: "dsh-tps-settings-tokens-hint", className: "dsh-tps-settings-hint" }, t("settings.amount.hint")),
              errorText ? h("p", { id: "dsh-tps-settings-tokens-error", className: "dsh-tps-settings-error", role: "alert" }, errorText) : null) : null),
          h("div", { className: "dsh-tps-settings-card-foot" },
            h("span", { className: "dsh-tps-settings-sync" + statusClass, role: "status", "aria-live": "polite" },
              h("span", { className: "dsh-tps-settings-sync-dot", "aria-hidden": "true" }),
              statusText),
            h("button", { className: "dsh-tps-settings-save", type: "submit", disabled: disabled || !dirty || invalid }, t(saving ? "settings.saving" : "settings.save"))),
          submitError ? h("p", { className: "dsh-tps-settings-feedback is-error", role: "alert" },
            h("span", { className: "dsh-tps-settings-feedback-dot", "aria-hidden": "true" }),
            submitError) : null),
        h("p", { className: "dsh-tps-settings-note" },
          h("span", { className: "dsh-tps-settings-note-mark", "aria-hidden": "true" }, "i"),
          h("span", null, t("settings.note"))));
    }

    return {
      inject: ["slots", "locale", "uiSession", "sessions", "configForms"],
      apply: function apply(ctx) {
        ctx.effect(function () {
          return ctx.locale.register(NS, { zh: ZH, en: EN });
        }, "dsh-tps-footer: dictionaries");
        const boundT = ctx.locale.bind(NS);
        const form = ctx.configForms.get(NS);
        ctx.slots.inject("conversation.input.right", function () {
          return ctx.slots.register({
            name: "conversation.input.right",
            id: "dsh-tps-footer",
            order: 10,
            locale: NS
          }, function TpsBarSlot(slotProps) {
            return h(TpsBar, Object.assign({}, slotProps, { ctx: ctx, boundT: boundT, form: form }));
          });
        });
        ctx.effect(function () {
          return toolPanelRegistry().registerTool({
            id: "dsh-tps-footer",
            order: 66,
            label: function () { return boundT("nav.label"); },
            description: function () {
              const tokens = averageTokensFromSnapshot(form.getSnapshot());
              return tokens > 0
                ? boundT("toolbox.description.recent").replace("{tokens}", formatTokenCount(tokens))
                : boundT("toolbox.description.all");
            },
            render: function () { return h(TpsSettings, { boundT: boundT, form: form }); },
            mountStandalone: function () {
              return ctx.slots.inject("settings.section", function () {
                return ctx.slots.register({
                  name: "settings.section",
                  id: "dsh-tps-footer",
                  order: 66,
                  label: function () { return boundT("nav.label"); },
                  locale: NS
                }, function TpsSettingsSlot(slotProps) {
                  return h(TpsSettings, Object.assign({}, slotProps, { boundT: boundT, form: form }));
                });
              });
            }
          });
        }, "dsh-tps-footer: toolbox panel");
      },
      __dshTpsInternals: {
        MESSAGES: { zh: ZH, en: EN },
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
        placeMeter,
        TpsBar,
        TpsSettings
      }
    };
  }
});
