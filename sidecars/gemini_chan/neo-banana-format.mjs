import { t } from './i18n.mjs';
import { formatCountdown } from './quota-format.mjs';

const NEO_BANANA_BUSY_TTL_MS = 15 * 60_000;
const NEO_BANANA_ERROR_TTL_MS = 10 * 60_000;

export function resolveEffectiveNeoBananaStatus(status, nowMs = Date.now()) {
  if (!status || typeof status !== 'object') {
    return { state: 'ready', recentCalls5h: 0, etag: '' };
  }
  const recentCalls5h = Number.isFinite(status.recentCalls5h) && status.recentCalls5h > 0
    ? Math.floor(status.recentCalls5h)
    : 0;
  if (status.state === 'quota_reached') {
    if (typeof status.resetAt === 'string' && status.resetAt) {
      const resetMs = Date.parse(status.resetAt);
      if (!Number.isFinite(resetMs) || resetMs <= nowMs) {
        return {
          ...status,
          state: 'ready',
          resetAt: undefined,
          httpStatus: undefined,
          errorCode: undefined,
          model: undefined,
          recentCalls5h
        };
      }
    } else {
      const eventMs = typeof status.lastEventAt === 'string' ? Date.parse(status.lastEventAt) : NaN;
      if (Number.isFinite(eventMs) && nowMs - eventMs >= NEO_BANANA_ERROR_TTL_MS) {
        return {
          ...status,
          state: 'ready',
          resetAt: undefined,
          httpStatus: undefined,
          errorCode: undefined,
          model: undefined,
          recentCalls5h
        };
      }
    }
  } else if (status.state === 'server_busy' || status.state === 'error' || status.state === 'blocked') {
    const eventMs = typeof status.lastEventAt === 'string' ? Date.parse(status.lastEventAt) : NaN;
    const ttlMs = status.state === 'server_busy' ? NEO_BANANA_BUSY_TTL_MS : NEO_BANANA_ERROR_TTL_MS;
    if (Number.isFinite(eventMs) && nowMs - eventMs >= ttlMs) {
      if (status.fallbackQuota && typeof status.fallbackQuota === 'object') {
        return resolveEffectiveNeoBananaStatus({
          ...status.fallbackQuota,
          recentCalls5h,
          etag: status.etag
        }, nowMs);
      }
      return {
        ...status,
        state: 'ready',
        resetAt: undefined,
        httpStatus: undefined,
        errorCode: undefined,
        model: undefined,
        recentCalls5h
      };
    }
  }
  return { ...status, recentCalls5h };
}

export function formatNeoBananaAge(isoTimestamp, nowMs = Date.now(), language = 'en') {
  if (typeof isoTimestamp !== 'string' || !isoTimestamp) return null;
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return t(language, 'Just now');
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t(language, '{minutes}m ago', { minutes: diffMin });
  const diffHour = Math.floor(diffMin / 60);
  return t(language, '{hours}h ago', { hours: diffHour });
}

export function formatNeoBananaCountdown(resetAt, nowMs = Date.now()) {
  if (typeof resetAt !== 'string' || !resetAt) return null;
  const targetMs = Date.parse(resetAt);
  if (!Number.isFinite(targetMs) || targetMs <= nowMs) return null;
  const totalSec = Math.floor((targetMs - nowMs) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function neoBananaPresentation(status, nowMs = Date.now(), language = 'en') {
  const effective = resolveEffectiveNeoBananaStatus(status, nowMs);
  const callsText = effective.recentCalls5h > 0
    ? `×${effective.recentCalls5h} (5h)`
    : '';

  let tone = 'ready';
  let badgeLabel = t(language, 'Ready');
  let pulse = false;
  let metaText = '';
  let metaKind = '';
  let metaTitle = '';
  let tooltip = effective.recentCalls5h > 0
    ? t(language, 'Neon Banana ready · {count} in 5h', { count: effective.recentCalls5h })
    : t(language, 'Neon Banana ready');

  if (effective.state === 'quota_reached') {
    tone = 'error';
    badgeLabel = t(language, 'Quota reached');
    pulse = true;
    const compactCountdown = formatNeoBananaCountdown(effective.resetAt, nowMs);
    const localizedCountdown = formatCountdown(effective.resetAt, nowMs, language);
    metaText = compactCountdown ?? '';
    metaKind = compactCountdown ? 'countdown' : '';
    metaTitle = compactCountdown ? (localizedCountdown ?? '') : '';
    const code = effective.httpStatus ?? 429;
    const baseTip = effective.quotaScope === 'baseline'
      ? t(language, 'Baseline quota reached (HTTP {code})', { code })
      : t(language, 'Image quota exhausted (HTTP {code})', { code });
    tooltip = localizedCountdown ? `${baseTip} · ${localizedCountdown}` : baseTip;
  } else if (effective.state === 'server_busy') {
    tone = 'warning';
    const code = effective.httpStatus ?? 503;
    badgeLabel = t(language, 'Server busy · {code}', { code });
    pulse = true;
    metaText = formatNeoBananaAge(effective.lastEventAt, nowMs, language) ?? '';
    tooltip = t(language, 'Google server out of capacity for {model}', {
      model: effective.model || 'gemini-nano-banana-3'
    });
  } else if (effective.state === 'error') {
    tone = 'warning';
    const code = effective.httpStatus ?? 500;
    badgeLabel = code === 504
      ? t(language, 'Timeout · 504')
      : t(language, 'Error · {code}', { code });
    metaText = formatNeoBananaAge(effective.lastEventAt, nowMs, language) ?? '';
    tooltip = t(language, 'Transient image generation error (HTTP {code})', { code });
  } else if (effective.state === 'blocked') {
    tone = 'muted';
    badgeLabel = t(language, 'Safety block');
    metaText = formatNeoBananaAge(effective.lastEventAt, nowMs, language) ?? '';
    tooltip = t(language, 'Last image blocked ({code})', {
      code: effective.errorCode || 'IMAGE_SAFETY'
    });
  }

  return {
    state: effective.state,
    tone,
    badgeLabel,
    metaText,
    metaKind,
    metaTitle,
    callsText,
    tooltip,
    pulse
  };
}
