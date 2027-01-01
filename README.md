# TPS Footer for DeepSeek Harness

Show the current session's model output speed **inside the DSH composer footer**: estimated live TPS and completed-response average TPS, side by side. Choose in native Settings whether the average covers **all completed output** or only the **most recent N output tokens**.

[中文说明](#中文说明) · [English details](docs/DETAIL.en.md) · [详细说明（中文）](docs/DETAIL.md)

![TPS Footer showing live and average TPS in the DSH composer footer](docs/preview.png)

## What it shows

| Readout | Meaning |
| --- | --- |
| **Live TPS** (`≈` while streaming) | An estimate of the current generation pace over roughly the last two seconds. It decays to `0.0` when output stops. |
| **Avg TPS** | Completed-response speed for the selected session. The default **All tokens** uses DSH's authoritative cumulative token usage; **Last N tokens** includes only completed responses covering the most recent N reported output tokens. It shows `—` until a completed response provides usable statistics. |

Only the selected session counts. Subagents and unselected background sessions never contribute.

The live number is an estimate: DSH does not report token counts per streamed delta, so the plugin estimates density from streamed reasoning, answer text and tool-call arguments. Time to first token and tool execution are excluded from the average. See the [measurement details](docs/DETAIL.en.md#measurement) for the exact method.

## Average TPS range

Open DSH **Settings** and choose **TPS footer** (`TPS 底栏` in Chinese) in the settings sidebar. If **Wioaa Toolbox** is installed and enabled, the same settings panel is embedded under **Settings → Plugin toolbar** (`插件工具栏`) as the **TPS Footer** tab, with no separate sidebar entry; disabling the toolbox restores this plugin's independent entry automatically.

- **All tokens** (default, stored as `0`): uses the built-in cumulative `sessionStats` projection. This is identical to the previous footer and works for resumed sessions with long histories.
- **Last N tokens**: enter a whole number from `1` to `1,000,000` and click **Save**. The draft starts at `16,000`. The footer updates through DSH's native configuration notifications and the choice persists across chats, windows and restarts.
- The average walks backward from the newest completed response until N output tokens are included. Fully included responses contribute their native decode time. **Only the one response that crosses the window boundary is prorated by token share**; this is the sole approximation in the recent-token average.
- If the session has no more than N counted tokens, the footer uses the full authoritative average directly. Unfinished responses contribute nothing until they complete. If response-level detail is not ready, the footer temporarily falls back to the full cumulative average and says so in its hover tooltip.
- Live TPS is independent of this setting. Selecting **All tokens** always restores the native cumulative average. Invalid drafts never write.

The setting is a normal live configuration field of this plugin (`averageTokens`). The Host registers a small, bounded derived projection for the selected session's completed responses; the client reads DSH's native config form. There is no custom backend or separate settings file.

## Fit with DSH

- Sits centered in the composer footer's free space, reusing its type scale, height and accent colors.
- Follows the **Claude Code** community theme when enabled, including its warm accent and dedicated footer seat when available.
- The settings page is a native `settings.section` entry and uses native theme colors for both light and dark themes.
- Keeps the native DSH appearance without requiring that theme; stays compact on narrow layouts.
- No extra network requests, credential access or session-log writes. The host projection retains at most 8,192 recent response summaries and about the newest 1,000,000 counted tokens, plus cumulative totals; it stores only token counts and durations, never message text. Disabling or removing the plugin removes the projection; it does not erase the saved native config automatically.

## Install

The plugin is a DSH bundle with a small Host entry and a prebuilt browser entry. Its only runtime dependency is the public DSH schema package `@deepseek-ai/schemastery`, declared in `package.json`; there is no build step.

- **Plugin marketplace:** look for **TPS Footer** (`wioaa/dsh-tps-footer`). The listing is submitted to the [Awesome DSH Plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) catalog used by community markets.
- **From source:** add this repository through a DSH plugin manager that supports GitHub sources:

  ```text
  https://github.com/wioaa/dsh-tps-footer
  ```

  Enable **TPS Footer** if it is not enabled automatically. If enabling an updated local bundle does not refresh it, toggle the plugin off and on or reload DSH. Version `0.2.0` requires the native `configForms` client service and volatile plugin config support found in DSH `0.3.0-rc.5`.

> **Package name:** use `dsh-tps-footer`. The shorter npm name `dsh-tps` belongs to a different, independently maintained sidebar/floating-card plugin.

## Compatibility

Version `0.2.0` is built for DSH Desktop `0.3.0-rc.5`. After reload, the plugin was observed active with the footer continuing to show live and average readings. Footer styling was live-verified on `0.3.0-rc.4` with both the native UI and `dsh-claude-style`; the new settings surface was exercised through automated form and UI interaction tests. Version `0.2.1` adds Wioaa Toolbox embedding and was live-verified on DSH `0.4.0-rc.1`: the footer showed live/average TPS, the toolbox TPS tab rendered, and disabling the toolbox restored the standalone settings entry. Native plugin forms, projections and `settings.section` remain evolving interfaces, so a future DSH release may require an update.

## Development

```sh
npm install
npm test
```

The test suite uses Node's built-in test runner. Its 38 tests cover live-window estimation, native-style completed-response accounting, bounded retention, recent-token selection, prorated boundary decode time, authoritative fallback, manifest metadata, scoped theme styling, settings validation/save/rejection/loading flows, and footer placement.

Source layout:

- `index.js` — Host entry: native volatile config schema and bounded `dshTpsResponses` projection.
- `client.js` — browser bundle: footer, settings page, session subscriptions, live estimator and scoped styles.
- `cordis.patch.yml` — bundle row inserted into the DSH profile.
- `locale/` — plugin manager titles and descriptions.
- `docs/` — preview and detailed measurement/architecture notes.
- `test/` — Host projection/config tests and client/UI interaction tests.

## License

[MIT](LICENSE)

## 中文说明

**TPS Footer** 把当前会话的模型输出速度直接放在 DSH 输入框底栏中间，不新增整行工具条，也不遮挡左侧权限按钮或右侧模型控件。

- **实时 TPS**：生成时显示 `≈`，按最近约两秒的流式输出估算速度；停止输出后逐步回落到 `0.0`。它是根据流式字符密度计算的估算值，不是服务端 tokenizer 的逐字计数，也不受下面的平均统计范围影响。
- **平均 TPS**：只统计已完成且带服务端用量的模型响应，按输出 token 数除以解码时长计算，不包含首 token 等待和工具执行时间。第一条有效响应完成前显示 `—`。
- **只统计当前选中的会话**：子代理、后台会话和左侧未选中的会话不会混入读数。
- 适配原生界面与 Claude Code 主题；主题启用时跟随其暖色强调色、字体和底栏布局。
- 不增加网络请求，不读取凭据，不写入会话日志；所有增量只在内存中换算为数值。

### 在原生设置中选择平均 TPS 的统计范围

打开 DSH **设置**，在侧栏选择 **TPS 底栏**（英文界面为 **TPS footer**）。

- **全部 Token**（默认，配置值 `0`）：直接使用 DSH 内置累计统计，与升级前的平均 TPS 完全一致；重开很久以前的会话也能直接显示。
- **最近 N 个 Token**：填写 `1`–`1,000,000` 的整数并点 **保存**，草稿默认值为 `16,000`。这是插件自己的原生实时配置项 `averageTokens`，保存后通过 DSH 配置通知立即更新底栏，并跨对话、窗口和重启保留。
- 计算时从最新完成的响应向前取，直到覆盖最近 N 个已报告的输出 Token。完整纳入的响应使用其原生解码耗时；**只有跨入窗口边界的那一条响应**按纳入 Token 的比例折算耗时，这是唯一近似。
- 如果当前会话累计输出不超过 N，就直接使用原生全部累计平均值。未完成的响应不计入，完成后才更新；若逐响应明细暂未就绪，底栏会暂时显示全部累计平均值，并在悬停说明中明确标注，不会悄悄用过期明细计算。
- 输入无效时不会写入。选择「全部 Token」随时可恢复原生累计口径。

安装：在市场收录后搜索 **TPS Footer**，或通过支持 GitHub 源的 DSH 插件管理器添加 `https://github.com/wioaa/dsh-tps-footer`。分发包名是 `dsh-tps-footer`，以免与 npm 上已有的同名 `dsh-tps` 侧栏／悬浮卡片插件混淆。`0.2.0` 面向 DSH Desktop `0.3.0-rc.5`：重载后已实测插件生效、底栏继续显示实时与平均读数；底栏外观曾在 `0.3.0-rc.4` 的原生界面与 Claude Code 主题下实测，新设置页通过自动化的原生表单及界面交互测试验证。`0.2.1` 增加 Wioaa Toolbox 嵌入，并已在 DSH `0.4.0-rc.1` 实机复核：底栏实时/平均读数正常显示，工具箱的 TPS 页签正常渲染，停用工具箱后独立「TPS 底栏」入口自动恢复。完整口径、回退行为、隐私与兼容性见[详细说明](docs/DETAIL.md)。
