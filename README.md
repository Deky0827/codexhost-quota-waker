# Quota Waker / 额度唤醒器

Current package **1.0.6** adds a five-minute buffer to each scheduled round and records manual requests separately from scheduled rounds. Use **Reset today's schedule** on the standalone page to clear a service's scheduled count and resume at the next future slot.

Quota Waker is a CodexHost v2 extension. It can send one short, no-tools request through the official Codex CLI and Antigravity CLI. Its first request is scheduled for 05:05 local time by default and schedules up to four rounds per enabled service. Each service has its own schedule and failure state.

额度唤醒器是 CodexHost v2 扩展。它通过官方 Codex CLI 和 Antigravity CLI 分别发送简短、无需工具的请求。每个启用的服务按本机时区默认在 05:05 发起首轮，每天最多排期四轮，各自记录进度和错误。

The catalog preview uses sample status data. / 插件预览图使用演示状态数据。

## Before enabling / 启用前

- Keep the CodexHost Host running. Closing the Host pauses scheduled requests. After it resumes, the extension makes at most one catch-up request instead of replaying missed rounds in a burst.
- Install and sign in to the official Codex CLI and Antigravity CLI under the same operating-system account as CodexHost. The extension searches the current `PATH` and standard Windows CLI locations.
- Codex uses an ephemeral CLI session. Antigravity runs in a dedicated empty extension workspace in plan mode and requests zero retained prompt history for that workspace.
- Enabling a service can send a request immediately when today's first scheduled time has passed. A successful CLI response confirms that the request completed. It does not confirm that the provider reset its quota. Requests may consume plan quota.
- Each round makes up to three attempts in total after ordinary CLI errors, with short delays. A two-minute timeout is marked uncertain and is not retried automatically because the provider may already have received the request.

- 保持 CodexHost Host 运行。关闭 Host 时定时请求会暂停，恢复后最多补发一条，不会把错过的轮次连发。
- 在与 CodexHost 相同的 Windows 用户账户下安装并登录官方 Codex CLI 和 Antigravity CLI。插件会从当前 `PATH` 和 Windows 常见 CLI 目录查找程序。
- Codex 使用临时 CLI 会话。Antigravity 在插件专用空目录的 plan 模式运行，并将该目录的提示历史保留数设为零。
- 开启某端服务时，如果当天首轮排期已过，可能立即发送一次请求。CLI 成功返回表示请求完成，不表示服务商已重置额度。请求可能消耗套餐额度。
- 普通 CLI 错误后每轮最多尝试三次，轮次之间采用短延迟。两分钟超时会标记为结果不确定，不自动重试，因为服务商可能已经收到该请求。

## Import and enable / 导入和启用

### CodexHost Desktop

1. Open **Settings → Plugins**.
2. Import `codexhost-quota-waker-1.0.6.zip`, or choose the local directory `outputs/quota-waker` during development. Import it for the same extension ID and confirm the update if prompted.
3. Enable **Quota Waker**.
4. Open its page from the **Plugin Pages** group in Settings. Turn on Codex and Antigravity separately. Confirm the prompt because each activation sends a real model request.

### CodexHost Web

1. Open the **Plugins** workspace.
2. Import `codexhost-quota-waker-1.0.6.zip`, or use the local directory during development, then enable **Quota Waker**.
3. In the top page switcher, select **Quota Waker** to open its independent page. Turn on either service to start its schedule.

The compact widget appears in the lower-right corner of the CodexHost main window. Its Hide button removes it for the current page lifetime. Reopening the page remounts it.

桌面端在「设置 → 插件」导入 ZIP 或开发目录并启用，然后从「插件页面」分组打开页面。Web 端在「插件」工作区导入并启用，再从顶部切页栏打开「额度唤醒器」。分别开启 Codex 和 Antigravity 后才会开始定时。主窗口右下角会显示紧凑挂件，隐藏后重新打开页面即可再次显示。

## Scheduling / 调度规则

- The default base time is 05:00 and the first request is scheduled for 05:05 local time. Later rounds are scheduled five hours and five minutes after the previous successful request, up to four rounds per local day.
- Delayed starts move the following rounds later. If the computer or Host was offline, one due request runs after recovery. The scheduler does not send a burst of catch-up requests.
- Failed attempts do not block the other service. A final failed round advances to the next five-hour-five-minute slot. After round four, the next daily start is the following day.
- The selected start time is saved by the extension. The interval and daily maximum are fixed at five hours and five minutes and four rounds.

- 默认以本机时间 05:00 为起点，首轮排在 05:05。后续轮次从上一次成功请求起间隔五小时零五分钟，每个本地日最多四轮。
- 延迟会顺延后续轮次。电脑或 Host 离线期间到期的任务，恢复后最多补发一条，不会连续补发。
- 某一端失败不会阻塞另一端。最后一次失败后等待下一个排期。完成第四轮后等到次日的开始时间。
- 开始时间可以在页面修改，间隔固定为五小时零五分钟，每日最多四轮。
- 「立即发送一次请求」单独记录结果，定时计数和下次排期保持原值。独立页面可对单个服务点「重置今日定时排期」，清零定时轮次并从下一个未到的时间点继续。按默认 05:00 起点计算，重置当天的候选时间为 05:05、10:10、15:15 和 20:20。

## Create a GitHub Release / 发布 GitHub Release

1. Put the extension source and README in a public GitHub repository.
2. Create a GitHub Release with the tag `v1.0.6`.
3. Attach `codexhost-quota-waker-1.0.6.zip` as a release asset.
4. Use the current update notes below as the release description, then add later changes when publishing future versions.

## Update notes / 版本更新说明

### 1.0.4

- Manual requests have their own result and leave the scheduled round count and next run time intact. The standalone page can reset one service's schedule and resume at the next future slot.
- 单独显示手动请求结果，保留定时轮次和下次排期。独立页面支持按服务重置今日定时排期，并跳到下一个未到的时间点。

### 1.0.3

- Manual wake requests now start in the background and return status immediately, so a slow CLI call cannot hold a Host invocation open past its 10-second timeout.
- Failed CLI rounds release their active-run lock, allowing a later retry.
- After clicking **Send now**, the page performs a quick status refresh.

### 1.0.3

- 手动唤醒改为后台启动并立即返回状态，CLI 请求较慢时不再占住 Host 调用直到超过 10 秒超时。
- CLI 失败后释放运行锁，后续重试可以继续。
- 点击“立即发送”后，页面会快速刷新状态。

### 1.0.2

- Recovers an interrupted `running` state as uncertain on backend restart and avoids replaying that same request.
- Catches transient scheduler tick errors so a temporary Host settings or storage failure does not leave the backend process unhandled.
- Keeps the v1.0.1 Codex CLI argument correction and concise error details.

### 1.0.2

- 后端重启时将中断中的 `running` 状态恢复为“不确定”，不重放同一条请求。
- 捕获定时器中的临时 Host 设置/存储错误，避免未处理异常终止后台进程。
- 保留 1.0.1 对 Codex CLI 参数的修正和简短错误详情。

### 1.0.1

- Fixed Codex requests failing before they started. Codex CLI's `exec` command rejects the unsupported `--ask-for-approval` argument; the extension now uses its explicit read-only sandbox without that argument.
- Failed CLI responses now show a short sanitized first error line in the status card to make later diagnosis easier.
- Existing schedule and retry behavior is unchanged.

### 1.0.1

- 修复 Codex 请求在启动前失败的问题：`codex exec` 不接受原先传入的 `--ask-for-approval` 参数；现改为仅使用明确的只读沙箱参数。
- CLI 失败时，状态卡会显示经过简短清理的首条错误信息，便于后续定位。
- 原有的定时和重试行为不变。

The ZIP must contain `manifest.json` at its root.

## Official CLI documentation / 官方 CLI 文档

- Codex CLI: https://developers.openai.com/codex/cli/
- Antigravity CLI headless mode: https://antigravity.google/docs/cli/headless/
