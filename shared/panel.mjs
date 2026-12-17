const targets = ["codex", "antigravity"];

const words = {
  en: {
    title: "Quota Waker",
    subtitle: "Short scheduled requests with a five-minute buffer.",
    note: "Requests may use account quota. A successful CLI response does not confirm a provider-side quota reset.",
    startAt: "Daily start (Host local time)",
    save: "Save time",
    codex: "Codex",
    antigravity: "Antigravity",
    enabled: "Automatic requests on",
    disabled: "Automatic requests off",
    enable: "Enable schedule",
    pause: "Pause",
    wake: "Send one request now",
    reset: "Reset today's schedule",
    resetConfirm: "Clear this service's scheduled round count and retry state? The schedule will resume at the next future slot.",
    resetSaved: "Schedule reset.",
    manual: "Last manual request",
    hide: "Hide",
    waiting: "Scheduled",
    running: "Request running",
    success: "Request completed",
    failed: "Request failed",
    uncertain: "Result uncertain. Check before retrying.",
    done: "Today's rounds complete",
    paused: "Paused",
    idle: "Waiting for schedule",
    next: "Next request",
    last: "Last recorded request",
    round: "Scheduled rounds used",
    never: "Not yet",
    missing: "CLI not found",
    unknown: "Status unavailable",
    cliMissing: "Install or add the CLI to PATH, then try again.",
    cliFailed: "Check the CLI sign-in and connection, then try again.",
    cliUncertain: "The request timed out and may have reached the service.",
    cliInterrupted: "The Host stopped before confirming the result. This round was not retried to avoid a duplicate request.",
    retryNow: "Send request now? This uses the selected account.",
    enableNow: "Enable scheduled model requests for this service? It may send one immediately if today's first scheduled time has passed.",
    saved: "Schedule saved.",
    error: "The Host could not read this extension's status.",
    timeHelp: "The first request runs five minutes after the selected start. Later rounds follow the last successful request by 5 hours 5 minutes."
  },
  zh: {
    title: "额度唤醒器",
    subtitle: "每轮定时请求预留五分钟缓冲。",
    note: "请求可能消耗账号额度。CLI 成功返回不代表已确认服务商侧额度重置。",
    startAt: "每日开始时间（Host 本机时区）",
    save: "保存时间",
    codex: "Codex",
    antigravity: "Antigravity",
    enabled: "自动请求已开启",
    disabled: "自动请求已关闭",
    enable: "开启定时",
    pause: "暂停",
    wake: "立即发送一次请求",
    reset: "重置今日定时排期",
    resetConfirm: "清除此服务今天的定时轮次和重试状态？排期将从下一个未到的时间点继续。",
    resetSaved: "定时排期已重置。",
    manual: "上次手动请求",
    hide: "隐藏",
    waiting: "已排期",
    running: "请求进行中",
    success: "请求已完成",
    failed: "请求失败",
    uncertain: "结果不确定，请确认后再重试",
    done: "今日轮次已完成",
    paused: "已暂停",
    idle: "等待排期",
    next: "下次请求",
    last: "上次排期记录",
    round: "已用定时轮次",
    never: "尚未请求",
    missing: "未找到 CLI",
    unknown: "状态不可用",
    cliMissing: "请安装 CLI 或将其加入 PATH，然后重试。",
    cliFailed: "请检查 CLI 登录状态和网络连接，然后重试。",
    cliUncertain: "请求超时，服务商可能已经收到该请求。",
    cliInterrupted: "Host 在确认结果前停止了。为避免重复请求，这一轮不会自动重发。",
    retryNow: "现在发送请求？这会使用所选账号。",
    enableNow: "开启此服务的定时模型请求？如果今天首轮排期已过，可能会立即发送一条请求。",
    saved: "时间已保存。",
    error: "Host 暂时无法读取插件状态。",
    timeHelp: "首轮在设置时间后五分钟发送，后续轮次在上次成功后五小时零五分钟发送。"
  }
};

function language(api) {
  return String(api.locale || "en").toLowerCase().startsWith("zh") ? "zh" : "en";
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function asDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function formatDate(value, locale, copy, timezone) {
  const date = asDate(value);
  if (!date) return copy.never;
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    day: "numeric",
    timeZone: timezone && timezone !== "local" ? timezone : undefined
  }).format(date);
}

function statusText(status, copy) {
  const labels = {
    waiting: copy.waiting,
    running: copy.running,
    success: copy.success,
    failed: copy.failed,
    uncertain: copy.uncertain,
    done: copy.done,
    disabled: copy.paused,
    idle: copy.idle
  };
  return labels[status] || copy.unknown;
}

function makeButton(text, className, action) {
  const button = element("button", className, text);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function makeCard(target, state, enabled, copy, locale, onToggle, onWake, onReset) {
  const engine = state?.engines?.[target] || {};
  const cliMissing = state?.available?.[target] === false;
  const card = element("section", "qw-card");
  const header = element("div", "qw-card-header");
  const title = element("h2", "qw-engine-name", copy[target]);
  const shownStatus = cliMissing && !engine.lastAttemptAt ? "failed" : engine.status;
  const statusLabel = cliMissing && !engine.lastAttemptAt
    ? copy.missing
    : statusText(engine.status, copy);
  const status = element(
    "span",
    "qw-status qw-status-" + (shownStatus || "idle"),
    statusLabel
  );
  header.append(title, status);

  const times = element("dl", "qw-times");
  const next = element("div", "qw-time-row");
  next.append(
    element("dt", "", copy.next),
    element("dd", "", formatDate(engine.nextRunAt, locale, copy, state?.timezone))
  );
  const last = element("div", "qw-time-row");
  last.append(
    element("dt", "", copy.last),
    element("dd", "", formatDate(engine.lastAttemptAt, locale, copy, state?.timezone))
  );
  times.append(next, last);
  if (engine.manual) {
    const manual = element("div", "qw-time-row");
    const label = statusText(engine.manual.status, copy);
    const time = formatDate(engine.manual.lastAttemptAt, locale, copy, state?.timezone);
    manual.append(element("dt", "", copy.manual), element("dd", "", time + " · " + label));
    times.append(manual);
  }

  const roundNumber = Number(engine.round || 0);
  const round = element("p", "qw-round", copy.round + " " + Math.min(roundNumber, 4) + " / 4");
  const toggle = makeButton(enabled ? copy.pause : copy.enable, enabled ? "qw-button qw-button-muted" : "qw-button", onToggle);
  const wake = makeButton(copy.wake, "qw-button qw-button-outline", onWake);
  const reset = makeButton(copy.reset, "qw-button qw-button-outline", onReset);
  const running = engine.status === "running" || engine.manual?.status === "running";
  wake.disabled = running;
  reset.disabled = running;
  const actions = element("div", "qw-actions");
  actions.append(toggle, wake);
  if (onReset) actions.append(reset);
  card.append(header, times, round, actions);
  if (cliMissing && !engine.lastAttemptAt) {
    card.append(element("p", "qw-error", copy.cliMissing));
  } else if (engine.status === "failed" || engine.status === "uncertain") {
    const missingMessage = engine.message?.includes("CLI not found");
    const cliDetail = engine.message?.includes(" CLI error: ") ? engine.message : "";
    const interruptedMessage = engine.message?.startsWith("Host restarted before") || engine.message?.startsWith("The Host stopped before");
    const message = engine.status === "uncertain"
      ? interruptedMessage ? copy.cliInterrupted : copy.cliUncertain
      : missingMessage ? copy.cliMissing : cliDetail || copy.cliFailed;
    card.append(element("p", "qw-error", message));
  }
  if (engine.manual?.status === "failed" && !cliMissing) {
    const message = engine.manual.message?.includes(" CLI error: ") ? engine.manual.message : copy.cliFailed;
    card.append(element("p", "qw-error", message));
  }
  return card;
}

export async function mountPanel(root, api, options = {}) {
  const compact = options.compact === true;
  let currentLanguage = language(api);
  let locale = currentLanguage === "zh" ? "zh-CN" : "en-US";
  let hidden = false;
  let lastState = null;
  let lastSettings = null;
  let noticeText = "";
  let disposed = false;
  let busy = false;
  let copy = words[currentLanguage];

  async function readState() {
    if (disposed || busy) return;
    busy = true;
    try {
      const result = await api.backend.invoke("getState");
      lastState = result;
      lastSettings = result.settings;
      noticeText = "";
      render();
    } catch {
      noticeText = copy.error;
      render();
    } finally {
      busy = false;
    }
  }

  async function setEnabled(target, enabled) {
    if (enabled && !window.confirm(copy.enableNow)) return;
    try {
      const current = lastSettings || {};
      const nextEnabled = { ...(current.enabled || {}), [target]: enabled };
      const result = await api.backend.invoke("updateSettings", { enabled: nextEnabled });
      lastState = result;
      lastSettings = result.settings;
      noticeText = "";
      render();
    } catch {
      noticeText = copy.error;
      render();
    }
  }

  async function wake(target) {
    if (!window.confirm(copy.retryNow)) return;
    try {
      lastState = await api.backend.invoke("wakeNow", { target });
      lastSettings = lastState.settings;
      noticeText = "";
      render();
      window.setTimeout(() => void readState(), 300);
    } catch {
      noticeText = copy.error;
      render();
    }
  }

  async function resetSchedule(target) {
    if (!window.confirm(copy.resetConfirm)) return;
    try {
      lastState = await api.backend.invoke("resetSchedule", { target });
      lastSettings = lastState.settings;
      noticeText = copy.resetSaved;
      render();
    } catch {
      noticeText = copy.error;
      render();
    }
  }

  async function saveTime(input) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.value)) return;
    try {
      const result = await api.backend.invoke("updateSettings", { startTime: input.value });
      lastState = result;
      lastSettings = result.settings;
      noticeText = copy.saved;
      render();
    } catch {
      noticeText = copy.error;
      render();
    }
  }

  function render() {
    if (disposed) return;
    root.replaceChildren();
    if (compact && hidden) return;
    const app = element("div", compact ? "qw-widget" : "qw-page");
    const header = element("header", "qw-heading");
    const heading = element("h1", "", copy.title);
    const subtitle = compact ? null : element("p", "qw-subtitle", copy.subtitle);
    header.append(heading);
    if (subtitle) header.append(subtitle);
    if (compact) {
      header.append(makeButton(copy.hide, "qw-hide", () => {
        hidden = true;
        render();
      }));
    }

    if (!compact) {
      const config = element("section", "qw-config");
      const timeLabel = element("label", "qw-start-label", copy.startAt);
      const timeInput = element("input", "qw-time-input");
      timeInput.type = "time";
      timeInput.value = lastSettings?.startTime || "05:00";
      timeLabel.append(timeInput);
      config.append(timeLabel, makeButton(copy.save, "qw-button qw-button-muted", () => saveTime(timeInput)));
      app.append(header, config);
    } else {
      app.append(header);
    }

    if (noticeText) app.append(element("p", "qw-notice", noticeText));
    if (!compact && lastSettings?.startTime) app.append(element("p", "qw-help", copy.timeHelp));
    if (!compact) app.append(element("p", "qw-note", copy.note));

    const grid = element("div", compact ? "qw-widget-grid" : "qw-grid");
    for (const target of targets) {
      grid.append(makeCard(
        target,
        lastState || {},
        lastSettings?.enabled?.[target] === true,
        copy,
        locale,
        () => setEnabled(target, lastSettings?.enabled?.[target] !== true),
        () => wake(target),
        compact ? undefined : () => resetSchedule(target)
      ));
    }
    app.append(grid);
    root.append(app);
  }

  render();
  await readState();
  const poll = window.setInterval(readState, compact ? 30000 : 15000);
  const onAbort = () => {
    disposed = true;
    window.clearInterval(poll);
    root.replaceChildren();
  };
  const stopLocale = api.onLocaleChange?.((nextLocale) => {
    currentLanguage = String(nextLocale || "en").toLowerCase().startsWith("zh") ? "zh" : "en";
    locale = currentLanguage === "zh" ? "zh-CN" : "en-US";
    copy = words[currentLanguage];
    render();
  });
  if (api.signal?.aborted) onAbort();
  else if (api.signal) api.signal.addEventListener("abort", onAbort, { once: true });
  return () => {
    onAbort();
    if (api.signal) api.signal.removeEventListener("abort", onAbort);
    if (typeof stopLocale === "function") stopLocale();
  };
}
