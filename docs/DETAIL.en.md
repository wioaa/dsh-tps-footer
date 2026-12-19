# TPS Footer

Puts the **currently selected session's** model output speed directly into the DSH composer footer. There is no separate status strip and no statistics panel to open: the live value estimates the current pace, and the average reports completed-response speed.

![Live TPS and Avg TPS inline in the composer footer](preview.png)

## Placement and reading the display

- **Live TPS**: while output is streaming, the dot breathes gently in the active theme's accent color and a `≈` appears before the value. This estimates output over roughly the last two seconds. When output stops, the value decays and settles at `0.0`, and the dot returns to gray. The `≈` is visible only during generation but always reserves its space, so the number stays steady.
- **Avg TPS**: average output rate of completed model responses in the current session. It shows `—` until a completed response provides usable statistics, then updates as steps finish.
- Both metrics sit together on one compact baseline, separated by a thin vertical divider. Hover either value for its full definition; assistive technology reads a description of the measurement.
- The readout reuses the composer footer's type, color, and height, centered in the free space between the left- and right-hand tool groups without covering any button. With the Claude Code theme enabled, its breathing accent and typography follow that theme's warm colors and font; if the theme provides a dedicated inline footer seat, the readout automatically joins it. On narrow layouts it drops the `TPS` unit first, then shortens the labels to `Live` and `Avg`; the full hover definitions remain available.

## Measurement

### Avg TPS: DSH's authoritative completed-step projection

Reads the built-in `sessionStats` projection (`@deepseek-ai/dsh-session-stats`):

`Avg TPS = decodeTokens ÷ (decodeMs ÷ 1000)`

- `decodeTokens` comes from provider-reported output usage, not from counting frontend deltas.
- `decodeMs` runs from the first output delta to response settlement (durable assistant message assembly). It excludes time to first token and tool execution.
- A response contributes only when it completes with valid output usage and an identifiable first-token time. Missing-usage or missing-first-token steps are excluded.
- Because usage is accounted at settlement, the average can show `—` while the first response is still streaming and may jump when that response completes. This is the tradeoff for using authoritative provider counts.

### Live TPS: estimated two-second sliding window

DSH's streaming protocol has no per-delta token counts; `usage` normally arrives only at the end of the response. The live value therefore cannot be read as an exact counter. The plugin subscribes to the selected session's client `eventSource` and reads only transient `assistant/live-chunk` entries:

- Includes reasoning (`reasoning-delta`), answer text (`text-delta`), and tool-call arguments (`tool-call-delta`, counting a name once when present).
- Estimates token density from characters: about four ASCII characters per token; one token per newline or tab; two non-CJK BMP characters per token; one token per CJK glyph (including supplementary CJK extensions); about two tokens per other supplementary-plane character, such as a typical emoji.
- Estimated tokens stay in a rolling window. The rate is the estimated token total divided by observed elapsed time, clamped between 200 ms and two seconds. Very early in a stream the short observation interval can make the number move quickly.
- These are density estimates, not counts from the provider's tokenizer. Mixed languages, code, rare symbols, and emoji can differ from actual token counts. Use the average or DSH's full statistics view for authoritative cumulative figures.

## Sessions and lifetime

- Only the session currently selected in the main view counts. Switching changes both the projection and event feed immediately. Returning to a session mid-stream rebuilds the active window from its retained transient entries.
- Subagents, background sessions, and unselected sidebar sessions never contribute to the current numbers.
- The average survives reopening a finished session because it comes from a durable projection. Live samples are transient browser state and disappear on a DSH or plugin reload. An aborted attempt may briefly affect live estimates but does not contribute to the exact average unless the server settles it as a completed assistant message with usage.
- Everything runs in the browser. There are no network requests, credential reads, or session-file writes. The only DOM changes are this one readout node and its scoped stylesheet inside the host composer row; no DSH source file or existing control is modified.

## Compatibility and removal

- Implemented against DSH Desktop `0.3.0-rc.4` using its built-in `sessionStats` projection, session event feed, and composer DOM. These client interfaces and private style class names are not a stable public SDK for third-party plugins; check compatibility if a DSH upgrade stops rendering the readout.
- The official `conversation.input.right` slot anchors the plugin to the composer. It then places itself in the footer's available space rather than adding a second full-width bar to that tool area. The Claude Code theme is verified live on this machine; if its dedicated footer slot appears or disappears, the readout moves automatically between that inline seat and the footer's spare space.
- Local bundle registration lives in `cordis.patch.yml` at the package root. Once installed/enabled the readout appears without a separate build or restart.
- Disable or remove it in Plugins to restore the original layout. Unloading disposes its dictionaries, slot registration, event subscriptions, timer, readout node, and scoped styles. It stores no independent settings.

## Privacy

Only numeric token totals, decode timing, and the character length/type of streamed deltas are used for estimation. Delta strings are converted to numbers in memory and are never displayed, persisted, or transmitted.
