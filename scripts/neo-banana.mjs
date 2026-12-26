import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { readFile as fsReadFile, readdir as fsReaddir, stat as fsStat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { findAppDataDirs, findHostAppDataDir, parseSteps } from './context-engine.mjs';
import { readJson, withFileLock, writeJson } from './runtime-paths.mjs';
import { mergeSteps, transcriptFiles } from './transcripts.mjs';

const FIVE_HOURS_MS = 5 * 3_600_000;
const DEFAULT_LOOKBACK_MS = 6 * 3_600_000;
const DEFAULT_QUOTA_LOOKBACK_MS = 48 * 3_600_000;
const DEFAULT_BUSY_TTL_MS = 15 * 60_000;
const DEFAULT_ERROR_TTL_MS = 10 * 60_000;
const DEFAULT_SCAN_THROTTLE_MS = 15_000;
const FILE_CACHE_LIMIT = 64;
const ASYNC_CONCURRENCY = 8;
const MAX_DATE_MS = 8.64e15;

const RAW_IMAGE_HINT_RE =
  /generate_image|image-generator|image failed to generate|image generation quota exceeded/i;
const COMPACT_INDEXED_START_RE = /^\s*\{[^\n]*"step_index"\s*:\s*[01]\b/;
const TRUNCATED_ERROR_LINE_RE = /"status"\s*:\s*"ERROR"|"error"\s*:|"source"\s*:\s*"SYSTEM"|"type"\s*:\s*"SYSTEM_MESSAGE"/i;
const TRUNCATED_PLANNER_CALLS_RE = /"type"\s*:\s*"PLANNER_RESPONSE"/i;

const IMAGE_QUOTA_429_RE =
  /image generation quota exceeded[\s\S]*?(?:ResourceExhausted,\s*HTTP\s*429|RESOURCE_EXHAUSTED\s*\(code\s*429\))(?:[\s\S]*?reset(?:s)?\s+(?:after|in)\s+((?:\d+h)?(?:\d+m(?!s))?(?:\d+(?:\.\d+)?s)?(?:\d+(?:\.\d+)?ms)?)(?!\w))?/i;

const BASELINE_QUOTA_429_RE =
  /^(?:\s*The following is a <SYSTEM_MESSAGE> not actually sent by the user\.[^\n]*\s*)?(?:<SYSTEM_MESSAGE>\s*)?\[Message\]\s+timestamp=([0-9T:+\-.Z]+)\s+sender=system\b[^\n]*\bcontent=The subagent [^\n]*\(image-generator\)[^\n]*encountered an error[^\n]*RESOURCE_EXHAUSTED\s*\(code\s*429\):(?:[^\n]*Resets?\s+in\s+((?:\d+h)?(?:\d+m(?!s))?(?:\d+(?:\.\d+)?s)?(?:\d+(?:\.\d+)?ms)?)(?!\w))?/i;

const SERVER_BUSY_503_RE =
  /image failed to generate:[\s\S]*?(?:Unavailable,\s*HTTP\s*503|UNAVAILABLE\s*\(code\s*503\))/i;
const SERVER_BUSY_MODEL_RE = /No capacity available for model\s+([\w.-]+)/i;

const SERVER_ERROR_5XX_RE =
  /image failed to generate:[\s\S]*?(?:HTTP\s*(500|504)|code\s*(500|504)|\b(INTERNAL|DEADLINE_EXCEEDED)\b)/i;

const IMAGE_BLOCK_RE =
  /\b(IMAGE_SAFETY|IMAGE_PROHIBITED_CONTENT|IMAGE_RECITATION|IMAGE_OTHER|NO_IMAGE)\b/i;

const IMAGE_STEP_ERROR_PREFIX_RE =
  /^(?:Created At:[^\n]*\r?\n)?(?:Completed At:[^\n]*\r?\n)?(?:Encountered error in (?:step|tool) execution:\s*)?image (?:generation quota exceeded|failed to generate)/i;
const SHELL_OUTPUT_PREFIX_RE =
  /^(?:Created At:[^\n]*\r?\n)?(?:Completed At:[^\n]*\r?\n)?Command exited with code\b/i;
const STEP_ERROR_MARKER_RE = /Encountered error in step execution:|image failed to generate:|image generation quota exceeded/i;
const IMAGE_CONTEXT_RE = /image failed to generate:|generate_image/i;
const HEADER_COMPLETED_AT_RE = /^(?:Created At:\s*[0-9T:+\-.Z]+\r?\n)?Completed At:\s*([0-9T:+\-.Z]+)/i;
const HEADER_CREATED_AT_RE = /^Created At:\s*([0-9T:+\-.Z]+)/i;

const isValidId = id => typeof id === 'string' && id.length > 0 && id.length <= 128 && !/[^\w-]/.test(id);
const fp = file => file ? `${file.info.mtimeMs}:${file.info.size}` : '';

function safeReaddir(targetPath) {
  try {
    return readdirSync(targetPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function safeReaddirAsync(targetPath, readdirFn) {
  try {
    return await readdirFn(targetPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

function compactMayHideImage(raw) {
  if (!raw.includes('truncated_fields')) return false;
  for (const line of raw.split('\n')) {
    if (!line.includes('truncated_fields')) continue;
    if (TRUNCATED_ERROR_LINE_RE.test(line)) return true;
    if (TRUNCATED_PLANNER_CALLS_RE.test(line) && line.includes('"tool_calls"')) return true;
  }
  return false;
}

function toIsoSafe(ms) {
  return Number.isFinite(ms) && Math.abs(ms) <= MAX_DATE_MS ? new Date(ms).toISOString() : undefined;
}

function latestEventAt(entry) {
  let max = -Infinity;
  for (const ev of entry?.events ?? []) {
    if (Number.isFinite(ev?.at) && ev.at > max) max = ev.at;
  }
  return max;
}

function canSkipFull(full, compact, compactRead) {
  if (!compact || !compactRead.ok || compactRead.hasHint) return false;
  if (!full) return true;
  return (
    compact.info.mtimeMs >= full.info.mtimeMs &&
    compactRead.raw.trim().length > 0 &&
    COMPACT_INDEXED_START_RE.test(compactRead.raw) &&
    !compactMayHideImage(compactRead.raw)
  );
}

async function transcriptFilesAsync(brainDir, convId, statFn) {
  const logs = join(brainDir, convId, '.system_generated', 'logs');
  return Promise.all(['transcript_full.jsonl', 'transcript.jsonl'].map(async name => {
    const path = join(logs, name);
    try {
      const info = await statFn(path);
      return info?.isFile() ? { path, info } : null;
    } catch {
      return null;
    }
  }));
}

async function mapWithConcurrency(items, limit, fn) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(limit, items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= items.length) return;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

export function parseDurationMs(text) {
  if (!text) return null;
  const trimmed = String(text).trim();
  const match = /^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+(?:\.\d+)?)ms)?$/i.exec(trimmed);
  if (!match || (!match[1] && !match[2] && !match[3] && !match[4])) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const millis = Number(match[4] ?? 0);
  const total = Math.round((hours * 3600 + minutes * 60 + seconds) * 1000 + millis);
  return Number.isFinite(total) && total > 0 ? total : null;
}

function stepText(step) {
  const parts = [];
  if (typeof step.content === 'string' && step.content) parts.push(step.content);
  if (typeof step.error === 'string' && step.error) parts.push(step.error);
  if (typeof step.message === 'string' && step.message) parts.push(step.message);
  return parts.join('\n');
}

function parseExplicitStepTimestamp(step, text) {
  const type = typeof step.type === 'string' ? step.type.toUpperCase() : '';
  const isToolResult = type === 'GENERIC' || /^TOOL_(?:RESULT|OUTPUT|RESPONSE)$/.test(type) || type === 'FUNCTION_RESPONSE';
  const completed = HEADER_COMPLETED_AT_RE.exec(text)?.[1];
  if (isToolResult && completed) {
    const ms = Date.parse(completed);
    if (Number.isFinite(ms)) return ms;
  }
  if (typeof step.created_at === 'string') {
    const ms = Date.parse(step.created_at);
    if (Number.isFinite(ms)) return ms;
  }
  if (completed) {
    const ms = Date.parse(completed);
    if (Number.isFinite(ms)) return ms;
  }
  const created = HEADER_CREATED_AT_RE.exec(text)?.[1];
  if (created) {
    const ms = Date.parse(created);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function stepIdentity(step, index, text) {
  if (Number.isSafeInteger(step.step_index)) return `index:${step.step_index}`;
  return `pos:${index}:${step.type ?? ''}:${step.tool_name ?? ''}:${step.status ?? ''}:${text.slice(0, 160)}`;
}

function isErrorStep(step) {
  const status = typeof step.status === 'string' ? step.status.toUpperCase() : '';
  if (status === 'ERROR') return true;
  if (typeof step.error === 'string' && step.error.trim().length > 0) return true;
  return false;
}

function isSystemMessage(step) {
  const source = typeof step.source === 'string' ? step.source.toUpperCase() : '';
  const type = typeof step.type === 'string' ? step.type.toUpperCase() : '';
  return source === 'SYSTEM' || type === 'SYSTEM_MESSAGE';
}

function classifyBaselineError(text, at) {
  const baseMatch = BASELINE_QUOTA_429_RE.exec(text);
  if (!baseMatch) return null;
  const msgAt = Date.parse(baseMatch[1]);
  const eventAt = Number.isFinite(msgAt) ? msgAt : at;
  const durMs = baseMatch[2] ? parseDurationMs(baseMatch[2]) : null;
  const resetAt = durMs !== null ? toIsoSafe(eventAt + durMs) : undefined;
  return {
    kind: 'quota_reached',
    at: eventAt,
    quotaScope: 'baseline',
    httpStatus: 429,
    errorCode: 'RESOURCE_EXHAUSTED',
    ...(resetAt ? { resetAt } : {}),
    detail: 'Baseline quota reached (HTTP 429 RESOURCE_EXHAUSTED)'
  };
}

function classifyToolError(step, text, at, pendingTool) {
  if (!isErrorStep(step)) return null;
  if (typeof step.exit_code === 'number' || SHELL_OUTPUT_PREFIX_RE.test(text)) return null;

  const errorText = typeof step.error === 'string' && step.error.trim().length > 0
    ? step.error
    : text;

  if (pendingTool !== 'generate_image' && !IMAGE_STEP_ERROR_PREFIX_RE.test(errorText)) {
    return null;
  }

  const imgQuotaMatch = IMAGE_QUOTA_429_RE.exec(errorText);
  if (imgQuotaMatch) {
    const durMs = imgQuotaMatch[1] ? parseDurationMs(imgQuotaMatch[1]) : null;
    const resetAt = durMs !== null ? toIsoSafe(at + durMs) : undefined;
    return {
      kind: 'quota_reached',
      at,
      quotaScope: 'image_bucket',
      httpStatus: 429,
      errorCode: 'RESOURCE_EXHAUSTED',
      ...(resetAt ? { resetAt } : {}),
      detail: 'Image quota exhausted (HTTP 429 RESOURCE_EXHAUSTED)'
    };
  }

  const busyMatch = SERVER_BUSY_503_RE.exec(errorText);
  if (busyMatch) {
    const model = SERVER_BUSY_MODEL_RE.exec(errorText)?.[1] || 'gemini-nano-banana-3';
    return {
      kind: 'server_busy',
      at,
      model,
      httpStatus: 503,
      errorCode: 'UNAVAILABLE',
      detail: `Google server out of capacity for ${model} (not your quota)`
    };
  }

  const serverErrMatch = SERVER_ERROR_5XX_RE.exec(errorText);
  if (serverErrMatch) {
    const codeStr = serverErrMatch[1] || serverErrMatch[2];
    const errToken = (serverErrMatch[3] || '').toUpperCase();
    const httpStatus = codeStr ? Number(codeStr) : errToken === 'DEADLINE_EXCEEDED' ? 504 : 500;
    const errorCode = errToken || (httpStatus === 504 ? 'DEADLINE_EXCEEDED' : 'INTERNAL');
    return {
      kind: 'error',
      at,
      httpStatus,
      errorCode,
      detail: `Transient image generation error (HTTP ${httpStatus} ${errorCode})`
    };
  }

  if (pendingTool === 'generate_image' || IMAGE_CONTEXT_RE.test(errorText)) {
    const blockMatch = IMAGE_BLOCK_RE.exec(errorText);
    if (blockMatch) {
      const errorCode = blockMatch[1].toUpperCase();
      return {
        kind: 'blocked',
        at,
        errorCode,
        detail: `Last image blocked (${errorCode})`
      };
    }
  }

  return null;
}

function extractFileEvents(steps, fallbackMs, prevUndatedTimestamps = new Map()) {
  const events = [];
  const callTimestamps = [];
  const texts = steps.map(stepText);
  const explicitTs = steps.map((step, i) => parseExplicitStepTimestamp(step, texts[i]));
  const nextDated = new Array(steps.length).fill(null);
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    nextDated[i] = explicitTs[i] !== null ? explicitTs[i] : (i + 1 < steps.length ? nextDated[i + 1] : null);
  }
  const undatedTimestamps = new Map();
  let prevDated = null;
  let calls = [];

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const type = typeof step.type === 'string' ? step.type.toUpperCase() : '';
    const text = texts[i];
    let at;
    if (explicitTs[i] !== null) {
      at = explicitTs[i];
      prevDated = at;
    } else {
      const sid = stepIdentity(step, i, text);
      at = prevUndatedTimestamps.get(sid) ?? prevDated ?? nextDated[i] ?? fallbackMs;
      undatedTimestamps.set(sid, at);
    }

    if (type === 'PLANNER_RESPONSE') {
      const toolCalls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
      if (toolCalls.length) {
        for (const tc of toolCalls) {
          if (tc?.name === 'generate_image') callTimestamps.push(at);
        }
        calls = toolCalls.map(tc => ({
          name: tc?.name,
          id: typeof tc?.id === 'string' && tc.id
            ? tc.id
            : typeof tc?.call_id === 'string' && tc.call_id
              ? tc.call_id
              : typeof tc?.tool_call_id === 'string' && tc.tool_call_id
                ? tc.tool_call_id
                : undefined
        }));
      }
      continue;
    }

    if (isSystemMessage(step)) {
      const baseEvent = classifyBaselineError(text, at);
      if (baseEvent) events.push(baseEvent);
      continue;
    }

    const explicitTool = typeof step.tool_name === 'string' && step.tool_name ? step.tool_name : undefined;
    const isToolResultStep =
      type === 'GENERIC' ||
      /^TOOL_(?:RESULT|OUTPUT|RESPONSE)$/.test(type) ||
      type === 'FUNCTION_RESPONSE' ||
      Boolean(explicitTool);
    const errorStep = isErrorStep(step);

    if (!isToolResultStep && !errorStep) continue;

    const explicitId = typeof step.tool_call_id === 'string' && step.tool_call_id
      ? step.tool_call_id
      : typeof step.call_id === 'string' && step.call_id
        ? step.call_id
        : typeof step.id === 'string' && calls.some(c => c.id === step.id)
          ? step.id
          : undefined;
    const errorText = typeof step.error === 'string' && step.error.trim().length > 0
      ? step.error
      : text;

    let pendingTool;
    let alreadyCounted = false;
    const idIdx = explicitId ? calls.findIndex(c => c.id && c.id === explicitId) : -1;
    if (idIdx !== -1) {
      const [entry] = calls.splice(idIdx, 1);
      pendingTool = explicitTool ?? entry.name;
      alreadyCounted = entry.name === 'generate_image';
    } else if (explicitTool) {
      const idx = calls.findIndex(c => c.name === explicitTool);
      if (idx !== -1) calls.splice(idx, 1);
      pendingTool = explicitTool;
      alreadyCounted = idx !== -1 && explicitTool === 'generate_image';
    } else if (
      errorStep &&
      typeof step.exit_code !== 'number' &&
      !SHELL_OUTPUT_PREFIX_RE.test(text) &&
      IMAGE_STEP_ERROR_PREFIX_RE.test(errorText)
    ) {
      const idx = calls.findIndex(c => c.name === 'generate_image');
      if (idx !== -1) {
        calls.splice(idx, 1);
        pendingTool = 'generate_image';
        alreadyCounted = true;
      } else {
        pendingTool = undefined;
      }
    } else if (isToolResultStep) {
      const entry = calls.shift();
      pendingTool = entry?.name;
      alreadyCounted = entry?.name === 'generate_image';
    }

    if (errorStep) {
      if (pendingTool !== undefined && pendingTool !== 'generate_image') continue;
      if (pendingTool === undefined && !IMAGE_CONTEXT_RE.test(text) && !IMAGE_QUOTA_429_RE.test(text)) continue;
      const errEvent = classifyToolError(step, text, at, pendingTool);
      if (errEvent) {
        events.push(errEvent);
        if (!alreadyCounted) callTimestamps.push(at);
      }
      continue;
    }

    if (pendingTool === 'generate_image' && !STEP_ERROR_MARKER_RE.test(text)) {
      if (!alreadyCounted) callTimestamps.push(at);
      events.push({ kind: 'success', at, detail: 'Image generated successfully' });
    }
  }

  return { events, callTimestamps, undatedTimestamps };
}

function isEventActive(ev, now, busyTtlMs, errorTtlMs) {
  const ageMs = Math.max(0, now - ev.at);
  if (ev.kind === 'quota_reached') {
    const resetMs = ev.resetAt ? Date.parse(ev.resetAt) : NaN;
    return Number.isFinite(resetMs) ? resetMs > now : ageMs < errorTtlMs;
  }
  if (ev.kind === 'server_busy') return ageMs < busyTtlMs;
  if (ev.kind === 'error' || ev.kind === 'blocked') return ageMs < errorTtlMs;
  return false;
}

function buildStatus(events, callTimestamps, now, busyTtlMs, errorTtlMs, clearedAt = -Infinity) {
  const cutoff5h = now - FIVE_HOURS_MS;
  const recentCalls5h = callTimestamps.filter(ts => ts >= cutoff5h && ts <= now + 60_000).length;

  let latestAny;
  let latestSuccessAt = clearedAt;
  const latestQuotaByScope = new Map();
  for (const ev of events) {
    if (!latestAny || ev.at >= latestAny.at) latestAny = ev;
    if (ev.kind === 'success' && ev.at >= latestSuccessAt) latestSuccessAt = ev.at;
    if (ev.kind === 'quota_reached') {
      const scope = ev.quotaScope ?? 'image_bucket';
      const prev = latestQuotaByScope.get(scope);
      if (!prev || ev.at >= prev.at) latestQuotaByScope.set(scope, ev);
    }
  }

  let effective;
  for (const ev of events) {
    let eligible = false;
    if (ev.kind === 'success') {
      eligible = true;
    } else if (ev.kind === 'quota_reached') {
      const scope = ev.quotaScope ?? 'image_bucket';
      eligible = latestQuotaByScope.get(scope) === ev &&
        isEventActive(ev, now, busyTtlMs, errorTtlMs) &&
        (latestSuccessAt === -Infinity || ev.at > latestSuccessAt);
    } else {
      eligible = isEventActive(ev, now, busyTtlMs, errorTtlMs);
    }
    if (eligible && (!effective || ev.at >= effective.at)) {
      effective = ev;
    }
  }

  let state = 'ready';
  let model;
  let resetAt;
  let lastEventAt;
  let quotaScope;
  let httpStatus;
  let errorCode;
  let detail;
  let fallbackQuota;

  if (effective && effective.kind !== 'success') {
    lastEventAt = toIsoSafe(effective.at);
    state = effective.kind;
    if (effective.kind === 'quota_reached') {
      const resetMs = effective.resetAt ? Date.parse(effective.resetAt) : NaN;
      if (Number.isFinite(resetMs)) resetAt = toIsoSafe(resetMs);
      quotaScope = effective.quotaScope;
      httpStatus = effective.httpStatus;
      errorCode = effective.errorCode;
      detail = effective.detail;
    } else if (effective.kind === 'server_busy') {
      model = effective.model;
      httpStatus = effective.httpStatus;
      errorCode = effective.errorCode;
      detail = effective.detail;
    } else if (effective.kind === 'error') {
      httpStatus = effective.httpStatus;
      errorCode = effective.errorCode;
      detail = effective.detail;
    } else if (effective.kind === 'blocked') {
      errorCode = effective.errorCode;
      detail = effective.detail;
    }

    if (effective.kind !== 'quota_reached') {
      let underlyingQuota;
      for (const quotaEv of latestQuotaByScope.values()) {
        if (!isEventActive(quotaEv, now, busyTtlMs, errorTtlMs)) continue;
        if (latestSuccessAt !== -Infinity && quotaEv.at <= latestSuccessAt) continue;
        if (!underlyingQuota || quotaEv.at >= underlyingQuota.at) underlyingQuota = quotaEv;
      }
      if (underlyingQuota) {
        const resetMs = underlyingQuota.resetAt ? Date.parse(underlyingQuota.resetAt) : NaN;
        const safeResetAt = Number.isFinite(resetMs) ? toIsoSafe(resetMs) : undefined;
        const safeLastAt = toIsoSafe(underlyingQuota.at);
        fallbackQuota = {
          state: 'quota_reached',
          ...(safeResetAt ? { resetAt: safeResetAt } : {}),
          ...(safeLastAt ? { lastEventAt: safeLastAt } : {}),
          quotaScope: underlyingQuota.quotaScope,
          httpStatus: underlyingQuota.httpStatus,
          errorCode: underlyingQuota.errorCode,
          detail: underlyingQuota.detail
        };
      }
    }
  } else if (latestAny) {
    lastEventAt = toIsoSafe(latestAny.at);
  }

  if (state === 'ready') {
    detail = recentCalls5h > 0
      ? `Neon Banana ready · ${recentCalls5h} in 5h`
      : 'Neon Banana ready';
  }

  const etag = createHash('sha256')
    .update(JSON.stringify([
      state, model ?? '', quotaScope ?? '', resetAt ?? '', lastEventAt ?? '', recentCalls5h, httpStatus ?? '', errorCode ?? '',
      fallbackQuota?.resetAt ?? '', fallbackQuota?.lastEventAt ?? '', fallbackQuota?.quotaScope ?? ''
    ]))
    .digest('hex')
    .slice(0, 16);

  return {
    state,
    ...(model ? { model } : {}),
    ...(resetAt ? { resetAt } : {}),
    ...(lastEventAt ? { lastEventAt } : {}),
    ...(quotaScope ? { quotaScope } : {}),
    ...(httpStatus !== undefined ? { httpStatus } : {}),
    ...(errorCode ? { errorCode } : {}),
    ...(detail ? { detail } : {}),
    ...(fallbackQuota ? { fallbackQuota } : {}),
    recentCalls5h,
    etag
  };
}

function hasUnexpiredQuota(entry, now) {
  return Boolean(entry?.events?.some(ev => ev.kind === 'quota_reached' && ev.resetAt && Date.parse(ev.resetAt) > now));
}

function collectActiveFutureQuotas(events, now, busyTtlMs, errorTtlMs, clearedAt = -Infinity, prevCleared = null) {
  let latestSuccessAt = clearedAt;
  const latestQuotaByScope = new Map();
  for (const ev of events) {
    if (ev.kind === 'success' && ev.at >= latestSuccessAt) latestSuccessAt = ev.at;
    if (ev.kind === 'quota_reached') {
      const scope = ev.quotaScope ?? 'image_bucket';
      const prev = latestQuotaByScope.get(scope);
      if (!prev || ev.at >= prev.at) latestQuotaByScope.set(scope, ev);
    }
  }
  const active = [];
  for (const quotaEv of latestQuotaByScope.values()) {
    if (!isEventActive(quotaEv, now, busyTtlMs, errorTtlMs)) continue;
    if (latestSuccessAt !== -Infinity && quotaEv.at <= latestSuccessAt) continue;
    const resetMs = quotaEv.resetAt ? Date.parse(quotaEv.resetAt) : NaN;
    if (Number.isFinite(resetMs) && resetMs > now && toIsoSafe(resetMs)) active.push(quotaEv);
  }
  let clearedUntil = prevCleared && prevCleared.until > now && prevCleared.at <= latestSuccessAt
    ? prevCleared.until
    : -Infinity;
  if (latestSuccessAt !== -Infinity) {
    for (const ev of events) {
      if (ev.kind !== 'quota_reached' || ev.at > latestSuccessAt) continue;
      const resetMs = ev.resetAt ? Date.parse(ev.resetAt) : NaN;
      if (Number.isFinite(resetMs) && resetMs > now && resetMs > clearedUntil) {
        clearedUntil = resetMs;
      }
    }
  }
  const nextCleared = Number.isFinite(clearedUntil) && clearedUntil > now && latestSuccessAt !== -Infinity
    ? { at: latestSuccessAt, until: clearedUntil }
    : null;
  return { active, nextCleared };
}

function normalizePersistedQuotas(list, now) {
  if (!Array.isArray(list)) return [];
  const valid = [];
  for (const ev of list) {
    if (!ev || ev.kind !== 'quota_reached') continue;
    if (!Number.isFinite(ev.at)) continue;
    const resetMs = typeof ev.resetAt === 'string' ? Date.parse(ev.resetAt) : NaN;
    const safeResetAt = Number.isFinite(resetMs) && resetMs > now ? toIsoSafe(resetMs) : undefined;
    if (!safeResetAt) continue;
    valid.push({
      kind: 'quota_reached',
      at: ev.at,
      quotaScope: typeof ev.quotaScope === 'string' ? ev.quotaScope : 'image_bucket',
      httpStatus: Number.isFinite(ev.httpStatus) ? ev.httpStatus : 429,
      errorCode: typeof ev.errorCode === 'string' ? ev.errorCode : 'RESOURCE_EXHAUSTED',
      resetAt: safeResetAt,
      detail: typeof ev.detail === 'string' ? ev.detail : 'Quota reached (HTTP 429 RESOURCE_EXHAUSTED)'
    });
  }
  return valid;
}

function preserveFullFields(fullSteps, mergedSteps) {
  if (!fullSteps.length || !mergedSteps.length) return mergedSteps;
  const lastFull = fullSteps.at(-1);
  if (!Number.isSafeInteger(lastFull.step_index)) return mergedSteps;
  const mergedIdx = mergedSteps.findIndex(s => s?.step_index === lastFull.step_index);
  if (mergedIdx === -1) return mergedSteps;
  const candidate = mergedSteps[mergedIdx];
  if (!Array.isArray(candidate?.truncated_fields) || !candidate.truncated_fields.length) return mergedSteps;
  const restored = { ...candidate };
  for (const field of candidate.truncated_fields) {
    if (lastFull[field] !== undefined) restored[field] = lastFull[field];
  }
  const next = mergedSteps.slice();
  next[mergedIdx] = restored;
  return next;
}

function mergeTranscriptSteps(fullSteps, compactSteps, compactIsOlder) {
  if (compactIsOlder || !fullSteps.length || !compactSteps.length) {
    return mergeSteps(fullSteps, compactSteps, compactIsOlder);
  }
  const lastFull = fullSteps.at(-1);
  if (Number.isSafeInteger(lastFull.step_index) || !lastFull.created_at) {
    return preserveFullFields(fullSteps, mergeSteps(fullSteps, compactSteps, compactIsOlder));
  }

  const keyOf = step => Number.isSafeInteger(step.step_index)
    ? `index:${step.step_index}`
    : `row:${step.type}:${step.created_at ?? ''}:${JSON.stringify(step)}`;
  const positions = new Map(fullSteps.map((step, index) => [keyOf(step), index]));
  let anchor = compactSteps.length - 1;
  while (anchor >= 0 && !positions.has(keyOf(compactSteps[anchor]))) anchor -= 1;

  const lastFullMs = Date.parse(lastFull.created_at);
  const seen = new Set(positions.keys());
  const tail = [];
  for (const step of compactSteps.slice(anchor + 1)) {
    if (step.created_at) {
      const stepMs = Date.parse(step.created_at);
      if (Number.isFinite(lastFullMs) && Number.isFinite(stepMs)) {
        if (stepMs < lastFullMs) continue;
      } else if (step.created_at < lastFull.created_at) {
        continue;
      }
    }
    const key = keyOf(step);
    if (seen.has(key)) continue;
    seen.add(key);
    tail.push(step);
  }
  if (anchor >= 0 && positions.get(keyOf(compactSteps[anchor])) === fullSteps.length - 1) {
    return [...fullSteps.slice(0, -1), { ...lastFull, ...compactSteps[anchor] }, ...tail];
  }
  return tail.length ? [...fullSteps, ...tail] : fullSteps;
}

export function createNeoBananaTracker(options = {}) {
  const hasCustomHome = options.home !== undefined;
  const hasExplicitQuotaLookback = options.quotaLookbackMs !== undefined;
  const {
    directory,
    home = homedir(),
    clock = Date.now,
    lookbackMs = DEFAULT_LOOKBACK_MS,
    statePath,
    readState = readJson,
    writeState = writeJson,
    lockState = options.readState === undefined && options.writeState === undefined
      ? withFileLock
      : (_path, fn) => fn(),
    busyTtlMs = DEFAULT_BUSY_TTL_MS,
    errorTtlMs = DEFAULT_ERROR_TTL_MS,
    scanThrottleMs = DEFAULT_SCAN_THROTTLE_MS,
    readFile = readFileSync,
    readFileAsync = options.readFile ? async (path, enc) => readFile(path, enc) : fsReadFile,
    readdirAsync = fsReaddir,
    statAsync = fsStat
  } = options;

  const fileCache = new Map();
  let scannedNoQuota = new Map();
  let activeEntries = new Map();
  let persistedQuotas = [];
  let persistedCleared = null;
  let hasPersistedScope = false;
  let persistDirty = false;
  let lastPersistedKey = '';
  let lastScanAt = -Infinity;
  let lastActiveKey = '';
  let pendingActiveKey = '';
  let lastBrainsKey = '';
  let hasScanned = false;
  let scopeGen = 0;
  let convVersionSeq = 0;
  const convVersions = new Map();
  let scanInFlight = null;
  let queuedScan = null;
  const activeRefreshInFlight = new Map();

  function effectiveQuotaLookbackMs() {
    if (hasExplicitQuotaLookback) return options.quotaLookbackMs;
    if (statePath && hasPersistedScope) return lookbackMs;
    return Math.max(lookbackMs, DEFAULT_QUOTA_LOOKBACK_MS);
  }

  function bumpVersion(cacheKey) {
    convVersionSeq += 1;
    convVersions.set(cacheKey, convVersionSeq);
    return convVersionSeq;
  }

  function rememberFile(cacheKey, summary) {
    fileCache.delete(cacheKey);
    fileCache.set(cacheKey, summary);
    if (fileCache.size > FILE_CACHE_LIMIT) {
      const oldest = fileCache.keys().next().value;
      if (oldest !== undefined) fileCache.delete(oldest);
    }
    return summary;
  }

  function loadPersistedQuotas(brainsKey, now) {
    if (!statePath) {
      hasPersistedScope = false;
      persistedQuotas = [];
      persistedCleared = null;
      lastPersistedKey = '';
      persistDirty = false;
      return;
    }
    try {
      const stored = readState(statePath);
      const scopeRecord = stored?.version === 1 && stored?.scopes && typeof stored.scopes === 'object'
        ? stored.scopes[brainsKey]
        : null;
      if (scopeRecord && typeof scopeRecord === 'object' && Number.isFinite(scopeRecord.updatedAt)) {
        hasPersistedScope = true;
        persistedQuotas = normalizePersistedQuotas(scopeRecord.quotas, now);
        persistedCleared = Number.isFinite(scopeRecord.clearedAt) &&
          Number.isFinite(scopeRecord.clearedUntil) &&
          scopeRecord.clearedUntil > now
          ? { at: scopeRecord.clearedAt, until: scopeRecord.clearedUntil }
          : null;
        lastPersistedKey = JSON.stringify({ quotas: persistedQuotas, cleared: persistedCleared, covered: true });
        persistDirty = false;
        return;
      }
    } catch {
      // Treat unreadable snapshots as missing so recovery scan runs.
    }
    hasPersistedScope = false;
    persistedQuotas = [];
    persistedCleared = null;
    lastPersistedKey = '';
    persistDirty = true;
  }

  function syncPersistedQuotas(brainsKey, activeQuotas, nextCleared, now) {
    const valid = normalizePersistedQuotas(activeQuotas, now);
    persistedQuotas = valid;
    persistedCleared = nextCleared;
    if (!statePath || !brainsKey) return;
    const nextKey = JSON.stringify({ quotas: valid, cleared: nextCleared, covered: true });
    if (!persistDirty && nextKey === lastPersistedKey) return;
    try {
      lockState(statePath, () => {
        const stored = readState(statePath);
        const scopes = stored?.scopes && typeof stored.scopes === 'object' ? { ...stored.scopes } : {};
        scopes[brainsKey] = {
          quotas: valid,
          ...(nextCleared ? { clearedAt: nextCleared.at, clearedUntil: nextCleared.until } : {}),
          updatedAt: now
        };
        writeState(statePath, { version: 1, scopes });
      });
      lastPersistedKey = nextKey;
      persistDirty = false;
      hasPersistedScope = true;
    } catch {
      persistDirty = true;
    }
  }

  function safeReadFileSync(file) {
    if (!file) return { ok: true, hasHint: false, raw: '' };
    try {
      const raw = readFile(file.path, 'utf8');
      return { ok: true, hasHint: RAW_IMAGE_HINT_RE.test(raw), raw };
    } catch {
      return { ok: false, hasHint: false, raw: '' };
    }
  }

  async function safeReadFileAsync(file) {
    if (!file) return { ok: true, hasHint: false, raw: '' };
    try {
      const raw = await readFileAsync(file.path, 'utf8');
      return { ok: true, hasHint: RAW_IMAGE_HINT_RE.test(raw), raw };
    } catch {
      return { ok: false, hasHint: false, raw: '' };
    }
  }

  function resolveBrains(appDataDir) {
    if (directory) return [directory];
    if (typeof appDataDir === 'string' && appDataDir) return [join(appDataDir, 'brain')];
    if (!hasCustomHome) {
      const hostDir = findHostAppDataDir();
      if (hostDir) return [join(hostDir, 'brain')];
    }
    return findAppDataDirs({ home }).map(dir => join(dir, 'brain'));
  }

  function ensureScope(appDataDir, now) {
    const brains = resolveBrains(appDataDir);
    const brainsKey = brains.join('\0');
    if (brainsKey !== lastBrainsKey) {
      scopeGen += 1;
      convVersions.clear();
      queuedScan = null;
      pendingActiveKey = '';
      lastScanAt = -Infinity;
      activeEntries = new Map();
      scannedNoQuota = new Map();
      lastActiveKey = '';
      lastBrainsKey = brainsKey;
      hasScanned = false;
      loadPersistedQuotas(brainsKey, now);
    }
    return { brains, brainsKey };
  }

  function finalizeConversation(cacheKey, key, full, compact, fullRead, compactRead, latestMtime, previous, inLookback, now, nextNoQuota) {
    const bothOk = fullRead.ok && compactRead.ok;
    const anyOk = (full && fullRead.ok) || (compact && compactRead.ok);

    if (!anyOk) {
      if (previous && (inLookback || hasUnexpiredQuota(previous, now))) {
        return { cacheKey, cached: previous };
      }
      return null;
    }

    const anyHint = (full && fullRead.ok && fullRead.hasHint) || (compact && compactRead.ok && compactRead.hasHint);
    let extracted;
    if (!anyHint && bothOk) {
      extracted = { events: [], callTimestamps: [], undatedTimestamps: new Map() };
    } else {
      const fullSteps = full && fullRead.ok ? parseSteps(fullRead.raw) : [];
      const compactSteps = compact && compactRead.ok ? parseSteps(compactRead.raw) : [];
      const steps = bothOk
        ? mergeTranscriptSteps(fullSteps, compactSteps, (compact?.info.mtimeMs ?? 0) < (full?.info.mtimeMs ?? 0))
        : full && fullRead.ok
          ? fullSteps
          : compactSteps;
      extracted = extractFileEvents(steps, latestMtime, previous?.undatedTimestamps);
    }

    if (!bothOk && previous && (inLookback || hasUnexpiredQuota(previous, now))) {
      if (extracted.events.length === 0 || latestEventAt(previous) > latestEventAt(extracted)) {
        return { cacheKey, cached: previous };
      }
    }

    if (!inLookback && !hasUnexpiredQuota(extracted, now)) {
      if (bothOk) (nextNoQuota ?? scannedNoQuota).set(cacheKey, key);
      return null;
    }

    scannedNoQuota.delete(cacheKey);
    const effectiveKey = bothOk
      ? key
      : `${fullRead.ok ? fp(full) : 'err'}|${compactRead.ok ? fp(compact) : 'err'}`;
    const cached = rememberFile(cacheKey, { key: effectiveKey, ...extracted });
    return { cacheKey, cached };
  }

  function loadConversation(brainDir, convId, cutoff, quotaCutoff, now, nextNoQuota) {
    const [full, compact] = transcriptFiles(brainDir, convId);
    if (!full && !compact) return null;
    const latestMtime = Math.max(full?.info.mtimeMs ?? -Infinity, compact?.info.mtimeMs ?? -Infinity);
    const cacheKey = `${brainDir}/${convId}`;
    const key = `${fp(full)}|${fp(compact)}`;
    const previous = fileCache.get(cacheKey) ?? activeEntries.get(cacheKey);
    const inLookback = latestMtime >= cutoff;

    if (!inLookback) {
      if (previous?.key === key) {
        return hasUnexpiredQuota(previous, now) ? { cacheKey, cached: previous } : null;
      }
      if (latestMtime < quotaCutoff) return null;
      if (scannedNoQuota.get(cacheKey) === key) {
        nextNoQuota?.set(cacheKey, key);
        return null;
      }
    }

    if (previous?.key === key) {
      return { cacheKey, cached: previous };
    }

    if (compact && (!full || compact.info.mtimeMs >= full.info.mtimeMs)) {
      const compactRead = safeReadFileSync(compact);
      if (canSkipFull(full, compact, compactRead)) {
        const emptyFull = { ok: true, hasHint: false, raw: '' };
        return finalizeConversation(cacheKey, key, full, compact, emptyFull, compactRead, latestMtime, previous, inLookback, now, nextNoQuota);
      }
      const fullRead = safeReadFileSync(full);
      return finalizeConversation(cacheKey, key, full, compact, fullRead, compactRead, latestMtime, previous, inLookback, now, nextNoQuota);
    }

    const fullRead = safeReadFileSync(full);
    const compactRead = safeReadFileSync(compact);
    return finalizeConversation(cacheKey, key, full, compact, fullRead, compactRead, latestMtime, previous, inLookback, now, nextNoQuota);
  }

  async function loadConversationAsync(brainDir, convId, cutoff, quotaCutoff, now, nextNoQuota) {
    const [full, compact] = await transcriptFilesAsync(brainDir, convId, statAsync);
    if (!full && !compact) return null;
    const latestMtime = Math.max(full?.info.mtimeMs ?? -Infinity, compact?.info.mtimeMs ?? -Infinity);
    const cacheKey = `${brainDir}/${convId}`;
    const key = `${fp(full)}|${fp(compact)}`;
    const previous = fileCache.get(cacheKey) ?? activeEntries.get(cacheKey);
    const inLookback = latestMtime >= cutoff;

    if (!inLookback) {
      if (previous?.key === key) {
        return hasUnexpiredQuota(previous, now) ? { cacheKey, cached: previous } : null;
      }
      if (latestMtime < quotaCutoff) return null;
      if (scannedNoQuota.get(cacheKey) === key) {
        nextNoQuota?.set(cacheKey, key);
        return null;
      }
    }

    if (previous?.key === key) {
      return { cacheKey, cached: previous };
    }

    if (compact && (!full || compact.info.mtimeMs >= full.info.mtimeMs)) {
      const compactRead = await safeReadFileAsync(compact);
      if (canSkipFull(full, compact, compactRead)) {
        const emptyFull = { ok: true, hasHint: false, raw: '' };
        return finalizeConversation(cacheKey, key, full, compact, emptyFull, compactRead, latestMtime, previous, inLookback, now, nextNoQuota);
      }
      const fullRead = await safeReadFileAsync(full);
      return finalizeConversation(cacheKey, key, full, compact, fullRead, compactRead, latestMtime, previous, inLookback, now, nextNoQuota);
    }

    const [fullRead, compactRead] = await Promise.all([
      safeReadFileAsync(full),
      safeReadFileAsync(compact)
    ]);
    return finalizeConversation(cacheKey, key, full, compact, fullRead, compactRead, latestMtime, previous, inLookback, now, nextNoQuota);
  }

  function scan(now, brains) {
    const cutoff = now - lookbackMs;
    const quotaCutoff = now - effectiveQuotaLookbackMs();
    const nextActive = new Map();
    const nextNoQuota = new Map();

    for (const brainDir of brains) {
      for (const entry of safeReaddir(brainDir)) {
        if (!entry.isDirectory() || !isValidId(entry.name)) continue;
        const loaded = loadConversation(brainDir, entry.name, cutoff, quotaCutoff, now, nextNoQuota);
        if (loaded) {
          nextActive.set(loaded.cacheKey, loaded.cached);
          bumpVersion(loaded.cacheKey);
        }
      }
    }

    activeEntries = nextActive;
    scannedNoQuota = nextNoQuota;
    lastScanAt = now;
    hasScanned = true;
  }

  function refreshActive(convId, now, brains) {
    const cutoff = now - lookbackMs;
    const quotaCutoff = now - effectiveQuotaLookbackMs();
    for (const brainDir of brains) {
      const [full, compact] = transcriptFiles(brainDir, convId);
      if (!full && !compact) continue;
      const loaded = loadConversation(brainDir, convId, cutoff, quotaCutoff, now);
      const cacheKey = `${brainDir}/${convId}`;
      if (loaded) activeEntries.set(cacheKey, loaded.cached);
      else activeEntries.delete(cacheKey);
      bumpVersion(cacheKey);
      return;
    }
  }

  function computeStatus(now, brainsKey) {
    const events = persistedQuotas.length ? [...persistedQuotas] : [];
    const callTimestamps = [];
    for (const entry of activeEntries.values()) {
      events.push(...entry.events);
      callTimestamps.push(...entry.callTimestamps);
    }
    let clearedAt = persistedCleared && persistedCleared.until > now ? persistedCleared.at : -Infinity;
    if (hasScanned && statePath) {
      const { active, nextCleared } = collectActiveFutureQuotas(
        events, now, busyTtlMs, errorTtlMs, clearedAt, persistedCleared
      );
      syncPersistedQuotas(brainsKey, active, nextCleared, now);
      clearedAt = nextCleared ? nextCleared.at : -Infinity;
    } else if (hasScanned) {
      const { active, nextCleared } = collectActiveFutureQuotas(
        events, now, busyTtlMs, errorTtlMs, clearedAt, persistedCleared
      );
      persistedQuotas = normalizePersistedQuotas(active, now);
      persistedCleared = nextCleared;
      clearedAt = nextCleared ? nextCleared.at : -Infinity;
    }
    return buildStatus(events, callTimestamps, now, busyTtlMs, errorTtlMs, clearedAt);
  }

  function readCurrent(nowArg, activeConversationId, activeContextEtag, appDataDir) {
    const now = nowArg instanceof Date ? nowArg.getTime() : typeof nowArg === 'number' ? nowArg : clock();
    try {
      const { brains, brainsKey } = ensureScope(appDataDir, now);
      const activeKey = activeConversationId && isValidId(activeConversationId) && activeContextEtag
        ? `${activeConversationId}:${activeContextEtag}`
        : '';
      if (lastScanAt === -Infinity || now < lastScanAt || now - lastScanAt >= scanThrottleMs) {
        scan(now, brains);
        lastActiveKey = activeKey;
      } else if (activeKey && activeKey !== lastActiveKey) {
        lastActiveKey = activeKey;
        refreshActive(activeConversationId, now, brains);
      }

      return computeStatus(now, brainsKey);
    } catch {
      return buildStatus([], [], now, busyTtlMs, errorTtlMs);
    }
  }

  function scanAsync(now, brains, runBrainsKey, runScopeGen, activeKeyToAck) {
    const startVersions = new Map(convVersions);
    const promise = (async () => {
      const cutoff = now - lookbackMs;
      const quotaCutoff = now - effectiveQuotaLookbackMs();
      const targets = [];

      for (const brainDir of brains) {
        for (const entry of await safeReaddirAsync(brainDir, readdirAsync)) {
          if (!entry.isDirectory() || !isValidId(entry.name)) continue;
          targets.push({ brainDir, convId: entry.name });
        }
      }

      const nextNoQuota = new Map();
      const loadedList = await mapWithConcurrency(
        targets,
        ASYNC_CONCURRENCY,
        target => loadConversationAsync(target.brainDir, target.convId, cutoff, quotaCutoff, now, nextNoQuota)
      );

      if (scopeGen !== runScopeGen || lastBrainsKey !== runBrainsKey) return;

      const nextActive = new Map();
      const updatedFromScan = [];
      for (const loaded of loadedList) {
        if (!loaded) continue;
        const startVer = startVersions.get(loaded.cacheKey) ?? 0;
        const currentVer = convVersions.get(loaded.cacheKey) ?? 0;
        if (currentVer === startVer) {
          nextActive.set(loaded.cacheKey, loaded.cached);
          updatedFromScan.push(loaded.cacheKey);
        }
      }
      // Preserve any targeted refresh updates that landed while this scan ran.
      for (const [cacheKey, currentVer] of convVersions) {
        const startVer = startVersions.get(cacheKey) ?? 0;
        if (currentVer <= startVer) continue;
        if (activeEntries.has(cacheKey)) {
          nextActive.set(cacheKey, activeEntries.get(cacheKey));
          nextNoQuota.delete(cacheKey);
        } else {
          nextActive.delete(cacheKey);
        }
      }
      for (const cacheKey of updatedFromScan) bumpVersion(cacheKey);

      activeEntries = nextActive;
      scannedNoQuota = nextNoQuota;
      lastScanAt = now;
      hasScanned = true;
      if (activeKeyToAck) lastActiveKey = activeKeyToAck;
    })();

    const tracker = { scopeGen: runScopeGen, brainsKey: runBrainsKey, promise };
    scanInFlight = tracker;
    const cleanup = () => {
      if (scanInFlight !== tracker) return;
      scanInFlight = null;
      if (queuedScan && queuedScan.scopeGen === scopeGen && queuedScan.brainsKey === lastBrainsKey) {
        const next = queuedScan;
        queuedScan = null;
        scanAsync(next.now, next.brains, next.brainsKey, next.scopeGen, next.activeKey);
      }
    };
    promise.then(cleanup, cleanup);
    return promise;
  }

  async function refreshAsync(nowArg, activeConversationId, activeContextEtag, appDataDir) {
    const now = nowArg instanceof Date ? nowArg.getTime() : typeof nowArg === 'number' ? nowArg : clock();
    try {
      let brains;
      let brainsKey;
      if (appDataDir === undefined && lastBrainsKey) {
        brains = lastBrainsKey.split('\0');
        brainsKey = lastBrainsKey;
      } else {
        ({ brains, brainsKey } = ensureScope(appDataDir, now));
      }
      const runScopeGen = scopeGen;
      const activeKey = activeConversationId && isValidId(activeConversationId) && activeContextEtag
        ? `${activeConversationId}:${activeContextEtag}`
        : '';

      if (scanInFlight?.scopeGen === runScopeGen) {
        queuedScan = { now, brains, brainsKey, scopeGen: runScopeGen, activeKey };
      } else {
        scanAsync(now, brains, brainsKey, runScopeGen, activeKey);
      }
      while (scanInFlight?.scopeGen === runScopeGen) {
        try {
          await scanInFlight.promise;
        } catch {
          break;
        }
      }
      return computeStatus(now, lastBrainsKey);
    } catch {
      return buildStatus([], [], now, busyTtlMs, errorTtlMs);
    }
  }

  async function refreshConversationAsync(convId, nowArg, appDataDir, activeKeyToAck) {
    const now = nowArg instanceof Date ? nowArg.getTime() : typeof nowArg === 'number' ? nowArg : clock();
    if (!isValidId(convId)) return computeStatus(now, lastBrainsKey);
    try {
      let brains;
      let runBrainsKey;
      if (typeof appDataDir === 'string' && appDataDir) {
        const candidateBrains = resolveBrains(appDataDir);
        const candidateKey = candidateBrains.join('\0');
        if (lastBrainsKey && candidateKey !== lastBrainsKey) {
          return computeStatus(now, lastBrainsKey);
        }
        ({ brains, brainsKey: runBrainsKey } = ensureScope(appDataDir, now));
      } else if (lastBrainsKey) {
        brains = lastBrainsKey.split('\0');
        runBrainsKey = lastBrainsKey;
      } else {
        ({ brains, brainsKey: runBrainsKey } = ensureScope(undefined, now));
      }

      const runScopeGen = scopeGen;
      const inflightKey = `${runScopeGen}\0${convId}`;
      const existing = activeRefreshInFlight.get(inflightKey);
      if (existing) {
        existing.queued = { now, activeKeyToAck };
        try {
          await existing.promise;
        } catch {}
        return computeStatus(now, lastBrainsKey);
      }

      const state = { promise: null, queued: null };
      const promise = (async () => {
        let stepNow = now;
        let stepActiveKey = activeKeyToAck;
        while (true) {
          const cutoff = stepNow - lookbackMs;
          const quotaCutoff = stepNow - effectiveQuotaLookbackMs();
          for (const brainDir of brains) {
            const [full, compact] = await transcriptFilesAsync(brainDir, convId, statAsync);
            if (!full && !compact) continue;
            const loaded = await loadConversationAsync(brainDir, convId, cutoff, quotaCutoff, stepNow);
            if (scopeGen !== runScopeGen || lastBrainsKey !== runBrainsKey) return;
            const cacheKey = `${brainDir}/${convId}`;
            if (loaded) activeEntries.set(cacheKey, loaded.cached);
            else activeEntries.delete(cacheKey);
            bumpVersion(cacheKey);
            break;
          }
          if (scopeGen !== runScopeGen || lastBrainsKey !== runBrainsKey) return;
          if (stepActiveKey) lastActiveKey = stepActiveKey;
          if (!state.queued) return;
          stepNow = state.queued.now;
          stepActiveKey = state.queued.activeKeyToAck;
          state.queued = null;
        }
      })();
      state.promise = promise;
      activeRefreshInFlight.set(inflightKey, state);
      const clear = () => {
        if (activeRefreshInFlight.get(inflightKey) === state) {
          activeRefreshInFlight.delete(inflightKey);
        }
      };
      promise.then(clear, clear);
      try {
        await promise;
      } catch {}
      return computeStatus(now, lastBrainsKey);
    } catch {
      return computeStatus(now, lastBrainsKey);
    }
  }

  function readCached(nowArg, activeConversationId, activeContextEtag, appDataDir) {
    const now = nowArg instanceof Date ? nowArg.getTime() : typeof nowArg === 'number' ? nowArg : clock();
    try {
      const { brains, brainsKey } = ensureScope(appDataDir, now);
      const activeKey = activeConversationId && isValidId(activeConversationId) && activeContextEtag
        ? `${activeConversationId}:${activeContextEtag}`
        : '';
      if (!hasScanned) {
        scan(now, brains);
        lastActiveKey = activeKey;
      } else if (now < lastScanAt || now - lastScanAt >= scanThrottleMs) {
        void refreshAsync(now, activeConversationId, activeContextEtag, appDataDir);
      } else if (activeKey && activeKey !== lastActiveKey && activeKey !== pendingActiveKey) {
        pendingActiveKey = activeKey;
        const clearPending = () => {
          if (pendingActiveKey === activeKey) pendingActiveKey = '';
        };
        refreshConversationAsync(activeConversationId, now, appDataDir, activeKey).then(clearPending, clearPending);
      }
      return computeStatus(now, brainsKey);
    } catch {
      return buildStatus([], [], now, busyTtlMs, errorTtlMs);
    }
  }

  return { readCurrent, readCached, refreshAsync, refreshConversationAsync };
}
