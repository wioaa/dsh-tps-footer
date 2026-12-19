# TPS Footer for DeepSeek Harness

Show the current session's model output speed **inside the DSH composer footer** — estimated live TPS and completed-response average TPS, side by side, without adding another toolbar or covering existing controls.

[中文说明](#中文说明) · [English details](docs/DETAIL.en.md) · [详细说明（中文）](docs/DETAIL.md)

![TPS Footer showing live and average TPS in the DSH composer footer](docs/preview.png)

## What it shows

| Readout | Meaning |
| --- | --- |
| **Live TPS** (`≈` while streaming) | An estimate of the current generation pace over roughly the last two seconds. It decays to `0.0` when output stops. |
| **Avg TPS** | Completed-response speed for the selected session, using DSH's authoritative token-usage statistics. It shows `—` until a completed response provides usable statistics. |

Only the selected session counts. Subagents and unselected background sessions never contribute.

The live number is an estimate: DSH does not report token counts per streamed delta, so the plugin estimates density from streamed reasoning, answer text and tool-call arguments. The average comes from completed-step `decodeTokens ÷ decodeSeconds`; time to first token and tool execution are excluded. See the [measurement details](docs/DETAIL.en.md#measurement) for the exact method.

## Fit with DSH

- Sits centered in the composer footer's free space, reusing its type scale, height and accent colors.
- Follows the **Claude Code** community theme when enabled, including its warm accent and dedicated footer seat when available.
- Keeps the native DSH appearance without requiring that theme.
- Stays compact on narrower layouts by dropping units and shortening labels.
- Runs entirely in the browser: no extra network requests, credential access or session-file writes. It only subscribes to the selected session's live event feed and reads its statistics projection.
- Stores no settings. Disabling or removing it restores the original footer.

## Install

The plugin is distributed as a DSH web-client bundle with no build step or runtime dependencies.

- **Plugin marketplace:** look for **TPS Footer** (`wioaa/dsh-tps-footer`). The listing is submitted to the [Awesome DSH Plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) catalog used by community markets.
- **From source:** add this repository through a DSH plugin manager that supports GitHub sources:

  ```text
  https://github.com/wioaa/dsh-tps-footer
  ```

  Enable **TPS Footer** if it is not enabled automatically. The footer readout appears as soon as the bundle is active. If enabling an updated local bundle does not refresh it, toggle the plugin off and on or reload DSH.

> **Package name:** use `dsh-tps-footer`. The shorter npm name `dsh-tps` belongs to a different, independently maintained sidebar/floating-card plugin.

## Compatibility

Verified live with DSH Desktop `0.3.0-rc.4` with both the native UI and `dsh-claude-style` enabled. The plugin uses DSH's session statistics projection, selected-session event feed, composer slot and a small number of host DOM hooks. These are not yet a stable third-party API, so a future DSH release may require an update.

## Development

```sh
npm test
```

The test suite uses Node's built-in test runner and covers live-window estimation, completed-step averaging, localization and footer placement.

Source layout:

- `client.js` — browser bundle: slot registration, session subscriptions, live estimator and scoped footer styles.
- `index.js` — no-op host entry; the plugin runs in the web client.
- `cordis.patch.yml` — bundle row inserted into the DSH profile.
- `locale/` — plugin manager titles and descriptions.
- `docs/` — screenshot and detailed measurement/compatibility notes.

## License

[MIT](LICENSE)

## 中文说明

**TPS Footer** 把当前会话的模型输出速度直接放在 DSH 输入框底栏中间，不新增整行工具条，也不遮挡左侧权限按钮或右侧模型控件。

- **实时 TPS**：生成时显示 `≈`，按最近约两秒的流式输出估算速度；停止输出后逐步回落到 `0.0`。它是根据流式字符密度计算的估算值，不是服务端 tokenizer 的逐字计数。
- **平均 TPS**：读取 DSH 内置的会话统计，只统计已完成回复，按 `decodeTokens ÷ decode 时长` 计算；不包含首 token 延迟和工具执行时间。第一条回复完成前显示 `—`。
- **只统计当前选中的会话**：子代理、后台会话和左侧未选中的会话不会混入读数。
- **适配两种外观**：原生界面与 Claude Code 主题均可使用；主题启用时跟随其暖色强调色、字体和底栏布局。
- **本地计算，无独立设置**：不增加网络请求，不读取凭据，不写入会话文件；在插件管理中停用即可恢复原始底栏。

安装：在市场收录后搜索 **TPS Footer**，或通过支持 GitHub 源的 DSH 插件管理器添加 `https://github.com/wioaa/dsh-tps-footer`。分发包名是 `dsh-tps-footer`，以免与 npm 上已有的同名 `dsh-tps` 侧栏／悬浮卡片插件混淆。

已在 DSH Desktop `0.3.0-rc.4` 的原生界面与 Claude Code 主题下实测。完整测量口径、会话切换行为和兼容性说明见[详细说明](docs/DETAIL.md)。
