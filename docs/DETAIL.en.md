# TPS Footer

Puts the **currently selected session's** model output speed directly into the DSH composer footer. There is no separate status strip and no statistics panel to open. The live value estimates the current pace; the average reports completed-response speed and can cover either all completed output or only the most recent N output tokens.

![Live TPS and Avg TPS inline in the composer footer](preview.png)

## Placement and reading the display

- **Live TPS**: while output streams, the dot breathes gently in the active theme's accent color and `≈` appears before the value. This estimates output over roughly the last two seconds. When output stops, the value decays to `0.0` and the dot returns to gray. `≈` is visible only during generation but always reserves its space, so the number stays steady.
- **Avg TPS**: output rate of completed model responses in the chosen range. It shows `—` until usable responses exist. The default **All tokens** preserves the original behavior; **Last N tokens** displays the recent-window average in the same footer position.
- Hover the live value for its estimate definition. Hover the average for whether it is the full cumulative figure, the recent window, or a temporary full-session fallback while detail is not ready. Assistive technology reads the measurement note.
- The readout reuses the footer's type, color, and height in the space between the left and right tool groups without covering buttons. With Claude Code enabled, its accent and typography follow that theme's warm colors and font, and it joins the theme's dedicated inline footer seat when present. Narrow layouts drop `TPS` first, then shorten labels to `Live` and `Avg`; full hover definitions remain.

## Choose the range in native Settings

Open DSH **Settings → TPS footer** (`TPS 底栏` in Chinese). Its **Average TPS range** card offers:

| Choice | Stored value | Behavior |
| --- | --- | --- |
| All tokens (default) | `0` | Uses native cumulative `sessionStats` for every qualifying completed output in this session. |
| Last N tokens | Whole number `1`–`1,000,000` | Walks backward from the newest completed responses until N output tokens are covered. The draft starts at `16,000`. |

- A value takes effect only after **Save** is accepted by the DSH host. Until then the existing native value remains authoritative. Invalid input, host rejection, unavailable/read-only config, transport failure, and pending saves have distinct states; the page never reports success for an unaccepted draft and preserves rejected input for correction.
- Saving uses the native DSH config form and the plugin's live `Config` field, not a private file or browser storage. DSH persists the value across windows, conversations, and restarts. If the saved native value changes externally while there are no edits being saved, the draft follows the new saved value.
- This preference affects only Avg TPS. Live TPS is unchanged. Switching sessions immediately applies the same saved range to the newly selected session without editing chat content.
- With Last N tokens, if the session's counted output is already no more than N, the footer directly uses the authoritative full average: the whole session fits inside the range.
- Empty input, decimals, negative values, non-digits, separators, and values above `1,000,000` are invalid. `0` is invalid for the recent range because it must include at least one token; choose **All tokens** for no limit.

## Measurement

### All tokens: DSH's built-in cumulative statistics

Reads `@deepseek-ai/dsh-session-stats`'s `sessionStats` projection:

`Avg TPS = decodeTokens ÷ (decodeMs ÷ 1000)`

- `decodeTokens` is provider-reported output usage, not estimated frontend deltas.
- `decodeMs` runs from the first valid output delta to response settlement (assembled durable assistant message). It excludes time to first token and tool execution.
- Only completed model responses with valid output usage and an identifiable first output time contribute. A matching `assistant/message` closes the step opened by `step/start`; an `assistant/attempt` can supply the earliest output timestamp; records without usable usage or first output are not added.
- Usage is accounted at settlement, so the average may show `—` until the first response finishes and can jump when a long response completes. This is the tradeoff for authoritative provider counts.

### Last N tokens: bounded per-response sampling with the same accounting

DSH does not directly provide a speed for "the most recent N output tokens." The Host therefore registers a small derived read-only projection, `dshTpsResponses`, which computes `(outputTokens, decodeMs)` for each completed response from the same session events. It maintains:

- cumulative `decodeTokens` and `decodeMs` for every qualifying response in the session;
- a tail of recent response summaries, covering about the newest `1,000,000` counted output tokens and at most `8,192` response records. Older summaries are evicted without reducing the cumulative totals.

First-output detection follows the native rule for raw output deltas and compressed text, reasoning, and tool-call runs. Whitespace-only chunks do not count as output; a tool-call run becomes output when a name or non-empty arguments appear. Steps with neither valid usage nor first output are skipped. Interrupted completed messages with valid usage can contribute; a zero-token record with a valid first output adds decode time but no sampleable tokens. The plugin never substitutes its frontend character estimate for authoritative average tokens.

For a saved range N (`1 ≤ N ≤ 1,000,000`):

1. If native cumulative `decodeTokens ≤ N`, show its full authoritative average directly; no per-response detail is needed.
2. Otherwise response detail must be valid and its cumulative `decodeTokens` and `decodeMs` must match native `sessionStats`, preventing a stale detail frame from being paired with fresher totals.
3. Walk from the **newest completed response backward**. Fully included responses contribute their complete `decodeMs`. At the response that reaches or crosses N, take only the needed tokens and prorate its decode time by `included tokens ÷ that response's total tokens`. Older responses are excluded.
4. `window average TPS = included tokens ÷ (included and prorated decode milliseconds ÷ 1000)`.

Example: the three newest responses, oldest to newest, are `(100 tokens, 1 s)`, `(100 tokens, 4 s)`, `(100 tokens, 10 s)`. Full cumulative is `300 ÷ 15 = 20 tok/s`:

- Last `100`: newest only, `100 ÷ 10 = 10 tok/s`.
- Last `150`: newest in full (`10 s`) plus half the preceding row prorated to `2 s`, giving `150 ÷ 12 = 12.5 tok/s`.
- Last `400`: exceeds cumulative `300`, so use the full authoritative `20 tok/s`.

**Only the boundary response's time is proportional by token share.** That is an estimate, not a per-token timestamp: real generation speed within a response varies, so the boundary row may be faster or slower in its included portion. Every fully included response uses authoritative provider token counts and native decode timing. "Last N output tokens" is not "last N characters" and is not a density estimate over a prefix of the stream.

### Explicit fallback while detail is not ready

The footer temporarily shows the native full-session average if per-response detail is unavailable, the retained suffix does not cover N tokens, its totals disagree with `sessionStats`, its structure is malformed, or the recent-record cap was reached. The hover text explicitly distinguishes this fallback: it names the selected recent range, says the full-session cumulative average is shown for now, and notes that it switches automatically once detail is available. The fallback value is still an accurate full average; an incomplete window is never silently presented as the recent-N figure. When a matching projection frame arrives, the displayed average switches to the window.

### Live TPS: estimated two-second sliding window

DSH's streaming protocol has no per-delta token counts; `usage` normally arrives only when a response ends. The live value reads the selected session's client `eventSource` transient `assistant/live-chunk` entries:

- Includes reasoning (`reasoning-delta`), answer text (`text-delta`), and tool-call arguments (`tool-call-delta`, counting a name once when present).
- Estimates density from characters: about four ASCII characters per token; one per newline or tab; two non-CJK BMP characters per token; one per CJK glyph including supplementary extensions; about two per other supplementary-plane character such as a typical emoji.
- Estimated tokens stay in a two-second rolling window and divide by observed elapsed time clamped between 200 ms and two seconds. The rate can move quickly very early in a stream.
- These are estimates, not provider tokenizer counts. Mixed languages, code, rare symbols, and emoji differ from actual usage. Live estimates never feed Avg TPS and are unaffected by its range setting.

## Sessions and lifetime

- Only the session selected in the main view contributes. Switching updates both native statistics and live feed. Subagents, background sessions, and unselected sidebar sessions never mix in.
- The average comes from session-scoped projections; DSH can rebuild from session history after reopening a finished chat. Live samples are transient browser state and clear on a DSH or plugin reload.
- On reload the previous projection and listeners are released before registration and resubscription. The wire view carries only numeric summaries, never message text.
- Version `0.2.0` stores only `averageTokens` (default `0`) in this plugin's own native DSH config. Disabling or removing it does not proactively reset that saved native value; reinstalling can read it again.

## Compatibility and removal

- `0.2.0` targets DSH Desktop `0.3.0-rc.5`. It declares a public `@deepseek-ai/schemastery` `~3.20.1` Config with a live volatile integer field, registers its own native settings presentation through `settings.configure({auto:false})`, and reads/saves it through `configForms`. It does not patch DSH sources or other plugins' configs.
- The Host registers a bounded derived projection through `sessionProjections.register`; the client subscribes to its numeric face on the selected session. Native plugin forms, projection registration, and `settings.section` are evolving extension points and may need updates for a future DSH release.
- After reloading `0.2.0`, the plugin was observed active on DSH `0.3.0-rc.5` with the Claude Code theme and the footer continued displaying live and average values. Both footer appearances were live-verified earlier on `0.3.0-rc.4`. Validation, save, rejection, loading, read-only, and external-revision behavior of the new settings page were exercised with automated native-form and UI interaction tests, not claimed as a manual desktop click-through screenshot.
- Local bundle registration lives in `cordis.patch.yml`. DSH's plugin manager installs the declared dependency; there is no extra build. Disabling/removing clears the footer, settings entry, dictionaries, scoped styles, listeners, timers, and projection. DSH owns persistence of the saved Config.

## Privacy

- The average needs only token counts, first-output time, and completion time. To determine the first output, the Host checks whether a chunk is non-empty while processing stream events, but stores no chunk text in its projection state and transmits none. The projection sent to the client contains numeric `[tokens, decode milliseconds]` pairs and cumulative numbers only.
- Live TPS still converts delta text to density numbers in the browser; it does not display, persist, or upload the text.
- The only setting sent to DSH's native config editor is the integer `averageTokens`. There are no credential reads, separate network calls, session-log writes from this plugin, or independent settings files.
