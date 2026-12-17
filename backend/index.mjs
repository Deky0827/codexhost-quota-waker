import { spawn } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const TARGETS = ["codex", "antigravity"];
const MAX_ROUNDS = 4;
const BUFFER_MINUTES = 5;
const BUFFER_MS = BUFFER_MINUTES * 60 * 1000;
const INTERVAL_MS = 5 * 60 * 60 * 1000 + BUFFER_MS;
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MINUTES = [2, 10];
const PROMPT = "Reply with exactly: ready. Do not inspect files, use tools, browse, or change anything.";

function emptyEngine() {
  return {
    day: "",
    round: 0,
    roundAttempts: 0,
    roundDueAt: null,
    nextRunAt: null,
    lastAttemptAt: null,
    lastSuccessAt: null,
    manual: null,
    status: "idle",
    message: ""
  };
}

function dayKey(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function localStart(date, time) {
  const [hour, minute] = time.split(":").map(Number);
  const start = new Date(date);
  const bufferedMinute = (hour * 60 + minute + BUFFER_MINUTES) % (24 * 60);
  start.setHours(Math.floor(bufferedMinute / 60), bufferedMinute % 60, 0, 0);
  return start;
}

function nextLocalStart(date, time) {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  return localStart(next, time);
}

function validTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeSettings(value = {}) {
  return {
    startTime: validTime(value.startTime) ? value.startTime : "05:00",
    enabled: {
      codex: value.enabled?.codex === true,
      antigravity: value.enabled?.antigravity === true
    }
  };
}

function normalizeEngine(value) {
  const baseline = emptyEngine();
  if (!value || typeof value !== "object") return baseline;
  return {
    ...baseline,
    ...value,
    round: Math.max(0, Math.min(MAX_ROUNDS, Number(value.round) || 0)),
    roundAttempts: Math.max(0, Math.min(MAX_ATTEMPTS, Number(value.roundAttempts) || 0))
  };
}

function normalizeState(value) {
  const engines = Object.fromEntries(TARGETS.map((target) => [target, normalizeEngine(value?.engines?.[target])]));
  if (value?.wakeBufferMinutes !== BUFFER_MINUTES) {
    for (const engine of Object.values(engines)) {
      const pendingTime = Date.parse(engine.nextRunAt);
      if (Number.isFinite(pendingTime) && engine.status !== "running" && !engine.roundDueAt && !engine.roundAttempts) {
        engine.nextRunAt = new Date(pendingTime + BUFFER_MS).toISOString();
      }
    }
  }
  return { wakeBufferMinutes: BUFFER_MINUTES, engines };
}

function findExecutable(target) {
  const names = target === "codex" ? ["codex.exe", "codex.cmd", "codex"] : ["agy.exe", "agy"];
  const candidates = [];
  if (target === "codex" && process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, "npm", "codex.cmd"));
  }
  if (target === "antigravity" && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, "agy", "bin", "agy.exe"));
  }
  for (const folder of (process.env.PATH || "").split(path.delimiter)) {
    if (!folder) continue;
    for (const name of names) candidates.push(path.join(folder, name));
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return "";
}

function commandFor(target, executable, workspace) {
  if (target === "codex") {
    let command = executable;
    let prefix = [];
    if (process.platform === "win32" && /\.cmd$/i.test(executable)) {
      const script = path.join(path.dirname(executable), "node_modules", "@openai", "codex", "bin", "codex.js");
      if (existsSync(script)) {
        command = process.execPath;
        prefix = [script];
      }
    }
    return {
      command,
      args: prefix.concat([
        "exec", "--skip-git-repo-check", "--sandbox", "read-only",
        "--ephemeral", "--color", "never", "--json", "-C", workspace, PROMPT
      ])
    };
  }
  return {
    command: executable,
    args: [
      "-p", PROMPT,
      "--output-format", "json",
      "--mode", "plan",
      "--settings", JSON.stringify({ historySize: 0 })
    ]
  };
}

function startRequest(target, executable, workspace) {
  const spec = commandFor(target, executable, workspace);
  let child = null;
  let timeout;
  const promise = new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let stdout = "";
    let stderr = "";
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };
    try {
      child = spawn(spec.command, spec.args, {
        cwd: workspace,
        windowsHide: true,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch {
      finish({ outcome: "failed", message: "CLI could not be started." });
      return;
    }
    timeout = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch {}
      finish({ outcome: "uncertain", message: "The CLI timed out. The request may have reached the service." });
    }, 120000);
    child.stdout.on("data", (chunk) => {
      if (stdout.length < 131072) stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 65536) stderr += chunk.toString("utf8");
    });
    child.once("error", () => finish({ outcome: "failed", message: "CLI could not be started." }));
    child.once("close", (code) => {
      if (timedOut) return;
      if (code !== 0) {
        const targetName = target === "codex" ? "Codex" : "Antigravity";
        const firstLine = stderr
          .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .find(Boolean);
        const safeLine = firstLine
          ? firstLine
              .replace(/https?:\/\/\S+/gi, "[URL]")
              .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[account]")
              .replace(/\b(?:Bearer\s+)?(?:sk-[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{16,})/gi, "[redacted]")
              .slice(0, 180)
          : `exit code ${code}`;
        finish({ outcome: "failed", message: `${targetName} CLI error: ${safeLine}` });
        return;
      }
      if (target === "antigravity") {
        try {
          const result = JSON.parse(stdout);
          if (result.status !== "SUCCESS") {
            finish({ outcome: "failed", message: "The Antigravity CLI did not report a successful request." });
            return;
          }
        } catch {
          finish({ outcome: "uncertain", message: "The Antigravity result could not be confirmed." });
          return;
        }
      }
      finish({ outcome: "success", message: "The CLI returned successfully." });
    });
  });
  promise.kill = () => child?.kill();
  return promise;
}

export async function activate(ctx) {
  await mkdir(ctx.dataDir, { recursive: true });
  const workspace = path.join(ctx.dataDir, "empty-workspace");
  await mkdir(workspace, { recursive: true });
  const statePath = path.join(ctx.dataDir, "state.json");
  let state;
  try {
    state = normalizeState(JSON.parse(await readFile(statePath, "utf8")));
  } catch {
    state = normalizeState();
  }

  let disposed = false;
  let ticking = false;
  let saveChain = Promise.resolve();
  const activeRuns = new Map();

  function saveState() {
    const snapshot = JSON.stringify(state, null, 2);
    saveChain = saveChain.catch(() => {}).then(async () => {
      const tempPath = statePath + ".tmp";
      await writeFile(tempPath, snapshot, "utf8");
      await rename(tempPath, statePath);
    });
    return saveChain;
  }

  async function currentSettings() {
    return normalizeSettings(await ctx.readSettings());
  }

  async function snapshot() {
    return {
      settings: await currentSettings(),
      engines: state.engines,
      available: Object.fromEntries(TARGETS.map((target) => [target, Boolean(findExecutable(target))])),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "local"
    };
  }

  function updateDay(engine, now, settings) {
    const today = dayKey(now);
    if (engine.day !== today) {
      const lastAttemptAt = engine.lastAttemptAt;
      const lastSuccessAt = engine.lastSuccessAt;
      Object.assign(engine, emptyEngine(), {
        day: today,
        status: "waiting",
        lastAttemptAt,
        lastSuccessAt,
        manual: engine.manual
      });
      const start = localStart(now, settings.startTime);
      engine.nextRunAt = (now < start ? start : now).toISOString();
    }
    if (engine.round >= MAX_ROUNDS) {
      engine.status = "done";
      engine.nextRunAt = nextLocalStart(now, settings.startTime).toISOString();
    } else if (!engine.nextRunAt) {
      const start = localStart(now, settings.startTime);
      engine.nextRunAt = (now < start ? start : now).toISOString();
    }
  }

  function recoverInterruptedRuns(now, settings) {
    for (const engine of Object.values(state.engines)) {
      if (engine.manual?.status === "running") {
        engine.manual.status = "uncertain";
        engine.manual.message = "The Host stopped before the CLI result was confirmed.";
      }
      if (engine.status !== "running") continue;
      const attemptedAt = engine.lastAttemptAt ? new Date(engine.lastAttemptAt).getTime() : now.getTime();
      engine.status = "uncertain";
      engine.message = "Host restarted before the CLI result was confirmed; this round was not retried to avoid duplicate usage.";
      engine.round = Math.min(MAX_ROUNDS, engine.round + 1);
      engine.roundAttempts = 0;
      engine.roundDueAt = null;
      engine.nextRunAt = engine.round >= MAX_ROUNDS
        ? nextLocalStart(now, settings.startTime).toISOString()
        : new Date((Number.isFinite(attemptedAt) ? attemptedAt : now.getTime()) + INTERVAL_MS).toISOString();
    }
  }

  async function runManual(target, engine, run) {
    const executable = findExecutable(target);
    engine.manual = { status: "running", lastAttemptAt: new Date().toISOString(), message: "" };
    await saveState();
    if (disposed) return;
    let result = { outcome: "failed", message: "CLI not found. Install it or add it to PATH." };
    if (executable) {
      run.request = startRequest(target, executable, workspace);
      result = await run.request;
    }
    if (disposed) return;
    engine.manual.status = result.outcome;
    engine.manual.message = result.message;
    await saveState();
  }

  async function runEngine(target, isManual = false) {
    if (disposed || activeRuns.has(target)) return;
    const run = { cancelled: false, request: null, isManual };
    activeRuns.set(target, run);
    const engine = state.engines[target];
    if (isManual) {
      try {
        await runManual(target, engine, run);
      } catch {
        try { run.request?.kill?.(); } catch {}
        engine.manual.status = "uncertain";
        engine.manual.message = "The CLI result could not be saved.";
        await saveState().catch(() => {});
      } finally {
        activeRuns.delete(target);
      }
      return;
    }
    const now = new Date();
    const settings = await currentSettings();
    if (disposed) return;
    updateDay(engine, now, settings);
    if (!settings.enabled[target] || engine.round >= MAX_ROUNDS || Date.parse(engine.nextRunAt) > Date.now()) {
      activeRuns.delete(target);
      return;
    }

    const executable = findExecutable(target);
    engine.status = "running";
    engine.message = executable ? "" : "CLI not found. Install it or add it to PATH.";
    engine.lastAttemptAt = now.toISOString();
    engine.roundDueAt = engine.roundDueAt || engine.nextRunAt || now.toISOString();
    await saveState();
    if (disposed || run.cancelled) {
      engine.status = "disabled";
      engine.message = "";
      activeRuns.delete(target);
      await saveState();
      return;
    }
    if (!executable) {
      await finishFailure(target, { outcome: "failed", message: engine.message }, now, settings);
      activeRuns.delete(target);
      return;
    }

    const request = startRequest(target, executable, workspace);
    run.request = request;
    const result = await request;
    if (disposed) return;
    const finishedAt = new Date();
    if (run.cancelled) {
      engine.status = "disabled";
      engine.message = "The request was stopped before its result was confirmed.";
      engine.round += 1;
      engine.roundAttempts = 0;
      engine.nextRunAt = engine.round >= MAX_ROUNDS
        ? nextLocalStart(finishedAt, settings.startTime).toISOString()
        : new Date(new Date(engine.roundDueAt).getTime() + INTERVAL_MS).toISOString();
      engine.roundDueAt = null;
      await saveState();
      activeRuns.delete(target);
      return;
    }
    if (result.outcome === "success") {
      engine.lastSuccessAt = finishedAt.toISOString();
      engine.status = "success";
      engine.message = result.message;
      engine.round += 1;
      engine.roundAttempts = 0;
      engine.roundDueAt = null;
      engine.nextRunAt = engine.round >= MAX_ROUNDS
        ? nextLocalStart(finishedAt, settings.startTime).toISOString()
        : new Date(finishedAt.getTime() + INTERVAL_MS).toISOString();
    } else {
      await finishFailure(target, result, finishedAt, settings);
      activeRuns.delete(target);
      return;
    }
    await saveState();
    activeRuns.delete(target);
  }

  async function finishFailure(target, result, now, settings) {
    const engine = state.engines[target];
    engine.status = result.outcome;
    engine.message = result.message;
    engine.roundAttempts += 1;
    if (result.outcome === "uncertain") {
      engine.round += 1;
      engine.roundAttempts = 0;
      engine.nextRunAt = engine.round >= MAX_ROUNDS
        ? nextLocalStart(now, settings.startTime).toISOString()
        : new Date(new Date(engine.roundDueAt).getTime() + INTERVAL_MS).toISOString();
      engine.roundDueAt = null;
    } else if (engine.roundAttempts < MAX_ATTEMPTS) {
      const waitMs = RETRY_DELAYS_MINUTES[engine.roundAttempts - 1] * 60 * 1000;
      engine.nextRunAt = new Date(now.getTime() + waitMs).toISOString();
    } else {
      engine.round += 1;
      engine.roundAttempts = 0;
      engine.nextRunAt = engine.round >= MAX_ROUNDS
        ? nextLocalStart(now, settings.startTime).toISOString()
        : new Date(new Date(engine.roundDueAt).getTime() + INTERVAL_MS).toISOString();
      engine.roundDueAt = null;
    }
    await saveState();
  }

  async function recoverRunError(target) {
    const engine = state.engines[target];
    const run = activeRuns.get(target);
    try { run?.request?.kill?.(); } catch {}
    activeRuns.delete(target);
    if (engine.status === "running") {
      const settings = await currentSettings().catch(() => normalizeSettings());
      const now = new Date();
      engine.status = "uncertain";
      engine.message = "The Host stopped before the CLI result was confirmed; this round was not retried to avoid duplicate usage.";
      engine.round = Math.min(MAX_ROUNDS, engine.round + 1);
      engine.roundAttempts = 0;
      engine.nextRunAt = engine.round >= MAX_ROUNDS
        ? nextLocalStart(now, settings.startTime).toISOString()
        : new Date(now.getTime() + INTERVAL_MS).toISOString();
      engine.roundDueAt = null;
    } else if (engine.status !== "failed" && engine.status !== "uncertain") {
      engine.status = "failed";
      engine.message = "The scheduled request could not be completed.";
      engine.nextRunAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();
    }
    await saveState().catch(() => {});
  }

  function launchEngine(target, isManual = false) {
    void runEngine(target, isManual).catch(() => {
      void recoverRunError(target).catch(() => {});
    });
  }

  async function tick() {
    if (disposed || ticking) return;
    ticking = true;
    try {
      const settings = await currentSettings();
      const now = new Date();
      const due = [];
      for (const target of TARGETS) {
        const engine = state.engines[target];
        if (!settings.enabled[target]) {
          if (engine.status !== "running") engine.status = "disabled";
          continue;
        }
        updateDay(engine, now, settings);
        const next = engine.nextRunAt ? new Date(engine.nextRunAt).getTime() : 0;
        if (engine.round < MAX_ROUNDS && Number.isFinite(next) && next <= now.getTime() && !activeRuns.has(target)) {
          due.push(target);
        }
      }
      await saveState();
      for (const target of due) launchEngine(target);
    } finally {
      ticking = false;
    }
  }

  async function safeTick() {
    try {
      await tick();
    } catch {
      // A transient Host settings or storage error should not terminate the backend process.
    }
  }

  ctx.handle("getState", snapshot);

  ctx.handle("updateSettings", async (params = {}) => {
    const existing = await ctx.readSettings();
    const settings = normalizeSettings({
      ...existing,
      ...(validTime(params.startTime) ? { startTime: params.startTime } : {}),
      ...(params.enabled && typeof params.enabled === "object"
        ? { enabled: { ...(existing?.enabled || {}), ...params.enabled } }
        : {})
    });
    await ctx.writeSettings(settings);
    if (validTime(params.startTime)) {
      const now = new Date();
      for (const engine of Object.values(state.engines)) {
        if (engine.round === 0 && engine.roundAttempts === 0) {
          const start = localStart(now, settings.startTime);
          engine.nextRunAt = (now < start ? start : now).toISOString();
        }
      }
    }
    for (const target of TARGETS) {
      if (existing?.enabled?.[target] === true && !settings.enabled[target]) {
        const run = activeRuns.get(target);
        if (run && !run.isManual) {
          run.cancelled = true;
          if (run.request) {
            const engine = state.engines[target];
            engine.message = "The request was stopped before its result was confirmed.";
          }
          run.request?.kill?.();
        }
        state.engines[target].status = "disabled";
      }
    }
    await safeTick();
    return snapshot();
  });

  ctx.handle("wakeNow", async (params = {}) => {
    if (!TARGETS.includes(params.target)) throw new Error("Unknown target.");
    launchEngine(params.target, true);
    return snapshot();
  });

  ctx.handle("resetSchedule", async ({ target } = {}) => {
    if (!TARGETS.includes(target)) throw new Error("Unknown target.");
    const settings = await currentSettings();
    if (activeRuns.has(target)) throw new Error("A request is already running.");
    const engine = state.engines[target];
    const now = new Date();
    const start = localStart(now, settings.startTime);
    const nextSlot = Math.max(0, Math.floor((now - start) / INTERVAL_MS) + 1);
    const next = new Date(start.getTime() + nextSlot * INTERVAL_MS);
    const nextStart = nextSlot < MAX_ROUNDS && dayKey(next) === dayKey(now)
      ? next
      : nextLocalStart(now, settings.startTime);
    Object.assign(engine, {
      day: dayKey(now),
      round: 0,
      roundAttempts: 0,
      roundDueAt: null,
      nextRunAt: nextStart.toISOString(),
      status: settings.enabled[target] ? "waiting" : "disabled",
      message: ""
    });
    await saveState();
    return snapshot();
  });

  const startupSettings = await currentSettings().catch(() => normalizeSettings());
  recoverInterruptedRuns(new Date(), startupSettings);
  await saveState().catch(() => {});
  const timer = setInterval(() => void safeTick(), 15000);
  await safeTick();
  return async () => {
    disposed = true;
    clearInterval(timer);
    for (const [target, run] of activeRuns) {
      run.cancelled = true;
      if (run.isManual) {
        const manual = state.engines[target].manual;
        if (manual?.status === "running") {
          manual.status = "uncertain";
          manual.message = "The request stopped before its result was confirmed.";
        }
        try { run.request?.kill?.(); } catch {}
        continue;
      }
      if (run.request) {
        const engine = state.engines[target];
        const settings = await currentSettings().catch(() => normalizeSettings());
        engine.round += 1;
        engine.roundAttempts = 0;
        engine.status = "uncertain";
        engine.message = "The request stopped before its result was confirmed.";
        engine.nextRunAt = engine.round >= MAX_ROUNDS
          ? nextLocalStart(new Date(), settings.startTime).toISOString()
          : new Date(new Date(engine.roundDueAt).getTime() + INTERVAL_MS).toISOString();
        engine.roundDueAt = null;
      }
      try { run.request?.kill?.(); } catch {}
    }
    await saveState();
    await saveChain.catch(() => {});
  };
}
