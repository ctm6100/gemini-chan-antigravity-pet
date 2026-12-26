import { normalizeLanguage, t } from './i18n.mjs';
import { lowQuotaThreshold } from './quota.mjs';

const weeklyDurationMs = 7 * 86400 * 1000;
const weeklyCalendarOrder = [1, 2, 3, 4, 5, 6, 0];
export const defaultWeeklyQuotaDays = [1, 2, 3, 4, 5];

export function normalizeWeeklyQuotaSegments(value) {
  return Number.isFinite(value) ? Math.min(20, Math.max(2, Math.trunc(value))) : 7;
}

export function normalizeWeeklyQuotaDays(value) {
  if (!Array.isArray(value) || !value.length ||
      !Array.from(value).every(day => Number.isInteger(day) && day >= 0 && day <= 6)) return [...defaultWeeklyQuotaDays];
  return weeklyCalendarOrder.filter(day => value.includes(day));
}

export function isWeeklyQuotaSegmentMode(value) {
  return ['off', 'schedule', 'custom'].includes(value);
}

export function normalizeWeeklyQuotaSegmentMode(config) {
  const mode = config?.weeklyQuotaSegmentMode;
  if (isWeeklyQuotaSegmentMode(mode)) return mode;
  if (mode !== undefined) return 'schedule';
  if (config?.weeklyQuotaSegmentsEnabled === false) return 'off';
  return normalizeWeeklyQuotaSegments(config?.weeklyQuotaSegments) === 7 ? 'schedule' : 'custom';
}

export function isWeeklyQuotaPool(id) {
  return id === 'gemini:weekly' || id === 'claude:weekly';
}

export function weeklyQuotaMeter(pool, config = {}, now = Date.now()) {
  const mode = isWeeklyQuotaPool(pool.id) ? normalizeWeeklyQuotaSegmentMode(config) : 'off';
  if (mode !== 'schedule') {
    const segments = mode === 'custom' ? normalizeWeeklyQuotaSegments(config.weeklyQuotaSegments) : 0;
    return { segments, futureActiveDays: null, expected: null, pace: null };
  }
  const activeDays = normalizeWeeklyQuotaDays(config.weeklyQuotaDays);
  const segments = activeDays.length;
  const resetMs = typeof pool.resetTime === 'string' ? Date.parse(pool.resetTime) : NaN;
  const remaining = resetMs - now;
  if (!(remaining > 0 && remaining <= weeklyDurationMs)) return { segments, futureActiveDays: null, expected: null, pace: null };

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const resetDay = new Date(resetMs);
  const resetHour = resetDay.getHours();
  resetDay.setHours(0, 0, 0, 0);
  let futureActiveDays = 0;
  for (const day = new Date(today); day < resetDay;) {
    day.setDate(day.getDate() + 1);
    day.setHours(0, 0, 0, 0);
    if (activeDays.includes(day.getDay()) && (day < resetDay || resetHour >= 12)) futureActiveDays++;
  }
  const maxFuture = activeDays.includes(today.getDay()) ? segments - 1 : segments;
  futureActiveDays = Math.min(futureActiveDays, maxFuture);
  const expected = futureActiveDays / segments;
  const difference = expected > 0 && Number.isFinite(pool.fraction) ? pool.fraction - expected : 0;
  const rounded = Math.round(Math.abs(difference) * 100);
  const pace = rounded >= 1 ? Math.sign(difference) * rounded : null;
  return { segments, futureActiveDays, expected, pace };
}

export function quotaMeterCopy({ expected, pace, futureActiveDays }, language) {
  return {
    guide: expected > 0 ? t(language, futureActiveDays === 1
      ? 'Today’s floor: keep {percent} for 1 more day'
      : 'Today’s floor: keep {percent} for {days} more days', { percent: formatPercent(expected), days: futureActiveDays }) : '',
    status: pace === null ? '' : t(language, pace > 0 ? 'Today +{percent}%' : 'Over −{percent}%', { percent: Math.abs(pace) })
  };
}

export function renderQuotaMeter(row, fraction, { segments, expected }, { guide, status }, countdown) {
  const track = row.querySelector('.track');
  track.toggleAttribute('data-segmented', segments >= 2);
  if (segments >= 2) {
    track.style.setProperty('--quota-segment-step', (100 / segments) + '%');
    track.style.setProperty('--quota-gap-half', segments <= 10 ? '1px' : '0.5px');
  }
  const fill = row.querySelector('.fill');
  fill.style.width = (fraction ?? 0) * 100 + '%';
  fill.classList.toggle('low', fraction !== null && fraction < lowQuotaThreshold);
  fill.classList.toggle('medium', fraction >= lowQuotaThreshold && fraction <= 0.5);
  const marker = row.querySelector('.quota-guide');
  marker.hidden = !(expected > 0 && expected < 1);
  marker.title = guide;
  if (!marker.hidden) marker.style.setProperty('--quota-expected', (expected * 100) + '%');
  const meta = row.querySelector('.quota-meta');
  meta.hidden = !countdown && !status;
  const reset = row.querySelector('.reset');
  if (reset.textContent !== (countdown ?? '')) reset.textContent = countdown ?? '';
  reset.hidden = !countdown;
  const paceText = row.querySelector('.quota-pace');
  if (paceText.textContent !== status) paceText.textContent = status;
  paceText.title = guide;
  paceText.hidden = !status;
}

export function formatPercent(fraction) {
  return Math.round((fraction + Number.EPSILON) * 100) + '%';
}

export function formatCountdown(resetTime, now = Date.now(), language = 'en') {
  language = normalizeLanguage(language);
  const target = Date.parse(resetTime);
  if (!Number.isFinite(target)) return null;
  const remaining = target - now;
  if (remaining <= 0) return t(language, 'Reset due');
  const minutes = Math.floor(remaining / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const units = { en: ['d', 'h', 'm'], zh: [' 天', ' 小时', ' 分钟'], 'zh-TW': [' 天', ' 小時', ' 分鐘'], ja: ['日', '時間', '分'], ko: ['일', '시간', '분'] }[language];
  const separator = language === 'ja' ? '' : ' ';
  const parts = days ? [days + units[0], hours % 24 + units[1]]
    : [...(hours ? [hours + units[1]] : []), minutes % 60 + units[2]];
  const short = { en: '<1m', zh: '不到 1 分钟', 'zh-TW': '不到 1 分鐘', ja: '1分未満', ko: '1분 미만' }[language];
  return t(language, 'Resets in {time}', { time: minutes ? parts.join(separator) : short });
}
