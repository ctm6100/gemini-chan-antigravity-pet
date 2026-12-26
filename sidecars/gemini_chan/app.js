import { bindRoleDuet } from '../../scripts/role-duet.mjs';
import { createLruCache } from '../../scripts/lru-cache.mjs';
import { createLoopBoundary } from '../../scripts/loop-boundary.mjs';
import { actionLabel, normalizeLanguage, quotaName, t } from './i18n.mjs';
import { contextModelVisual, contextReadouts, contextTokenCount, renderContextBreakdown } from '../../scripts/context-display.mjs';
import { hasBubbleRoom, bubbleRemaining, createQuoteThrottle } from '../../desktop/quote-throttle.mjs';
import { createQuotePicker } from './quotes.mjs';
import { createSoundPlayer } from './sfx.mjs';
import { normalizeWeeklyQuotaDays, normalizeWeeklyQuotaSegments, quotaMeterCopy } from './quota-format.mjs';
import { neoBananaPresentation } from './neo-banana-format.mjs';

const $ = id => document.getElementById(id);
const actions = new Map();
const actionButtons = new Map();
let claudeMenu = {};
const defaultIdleFrame = '/assets/states/idle_01.png';
const imageCache = createLruCache(12, promise => void promise.then(url => url && URL.revokeObjectURL(url)));
const videoCache = createLruCache(8);
const placeholder = $('sprite').querySelector('.placeholder').cloneNode(true);
const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const colorSchemeQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
function isSidecarLightTheme() {
  const theme = document.documentElement.dataset.theme;
  if (theme === 'light') return true;
  if (theme === 'dark') return false;
  return colorSchemeQuery ? !colorSchemeQuery.matches : false;
}
function resolveAutoPalette(state) {
  const palettes = state?.hostThemePalettes;
  if (palettes && typeof palettes === 'object') {
    if (palettes.mode === 'THEME_MODE_LIGHT') return palettes.light ?? 'google';
    if (palettes.mode === 'THEME_MODE_DARK') return palettes.dark ?? 'google';
    return (isSidecarLightTheme() ? palettes.light : palettes.dark) ?? 'google';
  }
  return state?.hostPalette ?? 'google';
}
function syncAutoPalette() {
  if (!data) return;
  const prefPalette = data.display?.sidebarPalette ?? 'auto';
  if (prefPalette === 'auto') document.documentElement.dataset.palette = resolveAutoPalette(data);
}
colorSchemeQuery?.addEventListener?.('change', syncAutoPalette);
if (typeof MutationObserver === 'function') {
  new MutationObserver(syncAutoPalette).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
const motionListeners = new Set();
const motion = {
  get matches() { return !data?.display?.ignoreReducedMotion && reducedMotionQuery.matches; },
  addEventListener(type, listener) {
    if (type === 'change') motionListeners.add(listener);
    reducedMotionQuery.addEventListener?.(type, listener);
  },
  removeEventListener(type, listener) {
    if (type === 'change') motionListeners.delete(listener);
    reducedMotionQuery.removeEventListener(type, listener);
  }
};
const roleDuet = bindRoleDuet($('pet'), () => panelIsVisible() && !motion.matches, async path => {
  const blob = await videoBlob(path);
  const url = URL.createObjectURL(blob.type === 'video/webm' ? blob : new Blob([blob], { type: 'video/webm' }));
  return { url, dispose: () => URL.revokeObjectURL(url) };
});
motion.addEventListener('change', () => { if (motion.matches) roleDuet.stop(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) roleDuet.stop(); });
const quotaCards = new Map();
let data;
let shown;
let language;
let pickers;
let pickersByCharacter;
const label = (key, values) => t(language, key, values);
const sound = createSoundPlayer(window.AudioContext, () => Boolean(data?.settings.sfxEnabled));
const displaySwitches = ['showPet', 'showQuotaRing', 'showContextRing'];
const settingSwitches = ['showPet', 'alwaysOnTop', 'showDockIcon', 'autoStartDesktop', 'showSidecarDesktopControls', 'showSidecarContextCard',
  'showSidecarQuotaCard', 'showAllModelQuotas', 'showNeoBananaStatus', 'checkUpdates', 'showBubble', 'quietBubbles', 'sfxEnabled', 'ignoreReducedMotion'];
const settingChoices = ['sidebarPalette', 'quotaRingDisplay', 'contextRingDisplay', 'side', 'scale', 'edgeInset', 'contextRingMode', 'quotaSelection', 'language', 'skin', 'characterMode'];
const weeklyModeInput = $('pref-weeklyQuotaSegmentMode');
const weeklyDaysGroup = $('pref-weeklyQuotaDays');
const weeklySegmentsInput = $('pref-weeklyQuotaSegments');
const quotaModeSwitcher = $('quota-mode-switcher');
const quotaWorkingDays = $('quota-working-days');
const quotaSettingsBtn = $('quota-settings-btn');
const quotaSettingsDrawer = $('quota-settings-drawer');
const quotaReserveInput = $('quota-reserve');
const quotaReserveValue = $('quota-reserve-value');
let weeklyModeDraft;
let weeklyDaysDraft;
let quotaMode = readLocalPref('quotaModeV2', 'used') === 'remain' ? 'remain' : 'used';
let quotaReserve = Math.min(30, Math.max(0, Math.round(Number(readLocalPref('quotaReserve', '0')) || 0)));
let quotaSettingsOpen = false;
let editingEdgeInset = false;
let editingWeeklySegments = false;
let contextKey;
let neoBananaKey;
let apiValueKey;
let quoteTimer;
let clearVisual;
let cancelVideoLoad;
let frontVideo;
const loopBoundary = createLoopBoundary(({ action, token }) => animate(action, token));
let shownOneShot;
let revision = 0;
let pending = 0;
let mutations = Promise.resolve();

let noticeSeen = 0;
const quotes = createQuoteThrottle(showNoticeBubble);
let quoteFadeTimer;
let visibleNotice;
let copyReset;
let updateCopyReset;
let updateFeedback;
let lastQuota;
let quotaInteractive;

function readLocalPref(key, fallback) {
  try {
    const value = globalThis.localStorage?.getItem('gemini-chan:' + key);
    return value === null || value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function writeLocalPref(key, value) {
  try {
    globalThis.localStorage?.setItem('gemini-chan:' + key, String(value));
  } catch {}
}

async function request(path, body, signal) {
  const fetcher = window.sidecar?.fetch?.bind(window.sidecar) || window.fetch.bind(window);
  return fetcher(path, body === undefined ? {} : {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

let hadConversation = false;

function currentConversationId() {
  const live = window.sidecar;
  if (live?.conversationId === '' && (hadConversation || live.isNewConversation === true || live.explicitEmpty === true)) {
    return null;
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const urlId = new URLSearchParams(location.search).get('conversationId');
  const isUuid = id => typeof id === 'string' && id.length === 36 && uuid.test(id);
  const id = isUuid(live?.conversationId) ? live.conversationId : urlId;
  if (isUuid(id)) {
    if (live?.conversationId !== '') hadConversation = true;
    return id;
  }
}

function conversationDetails(id) {
  if (id === null) return { conversationId: null, explicitEmpty: true };
  return id === undefined ? {} : { conversationId: id };
}

async function json(path, body, signal) {
  const response = await request(path, body === undefined ? undefined
    : { ...conversationDetails(currentConversationId()), ...body }, signal);
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

function spriteUrl(file) {
  const path = file.startsWith('/') ? file : '/assets/states/' + encodeURIComponent(file);
  const cached = imageCache.get(path);
  if (cached) return cached;
  const loading = request(path)
    .then(response => response.ok ? response.blob() : null)
    .then(blob => blob && URL.createObjectURL(blob))
    .catch(() => null)
    .then(url => {
      if (!url && imageCache.get(path) === loading) imageCache.delete(path);
      return url;
    });
  return imageCache.set(path, loading);
}

async function loadFrame(file) {
  const url = await spriteUrl(file);
  if (!url) return null;
  const img = new Image();
  img.alt = '';
  img.src = url;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function videoBlob(path) {
  const cached = videoCache.get(path);
  if (cached) return cached;
  const loading = request(path).then(response => {
    if (!response.ok) throw new Error('Video unavailable');
    return response.blob();
  }).catch(error => {
    if (videoCache.get(path) === loading) videoCache.delete(path);
    throw error;
  });
  return videoCache.set(path, loading);
}

function swapVisual(layers, cleanup, video = false) {
  clearVisual?.();
  const sprite = $('sprite');
  sprite.replaceChildren(...layers);
  sprite.classList.toggle('video-sprite', video);
  clearVisual = cleanup;
}

async function animateFrames(action, ownRevision, token) {
  const idle = data?.characterId === 'claude' ? data.fallbackFrame : data?.fallbackFrame ?? defaultIdleFrame;
  const files = action.frames.length ? action.frames : idle ? [idle] : [];
  const frames = [];
  for (const file of files) {
    const frame = await loadFrame(file);
    if (ownRevision !== revision) return;
    frames.push(frame || (!idle || file === idle || file === 'idle_01.png' ? null : await loadFrame(idle)));
    if (ownRevision !== revision) return;
  }

  const layers = frames.map(frame => frame || placeholder.cloneNode(true));
  if (!layers.length) layers.push(placeholder.cloneNode(true));
  let frameIndex = 0;
  function showFrame() {
    for (const [index, layer] of layers.entries()) layer.classList.toggle('current', index === frameIndex);
  }
  function resetFrame() {
    if (motion.matches) {
      if (token === undefined) frameIndex = 0;
      showFrame();
    }
  }
  showFrame();
  const animation = setInterval(() => {
    if (motion.matches || document.hidden) return;
    if (action.oneShot === true && frameIndex === layers.length - 1) {
      clearInterval(animation);
      if (token !== undefined && ownRevision === revision) void update('/api/action/finished', { token });
      return;
    }
    frameIndex = (frameIndex + 1) % layers.length;
    showFrame();
  }, (action.frameMs || 450) / (action.playbackRate > 0 ? action.playbackRate : 1));
  motion.addEventListener('change', resetFrame);
  swapVisual(layers, () => {
    clearInterval(animation);
    motion.removeEventListener('change', resetFrame);
  });
}

function animate(action, token) {
  $('pet').toggleAttribute('data-bubble-room', hasBubbleRoom(action, data?.characterId));
  if (token !== undefined && action.oneShot !== true) action = { ...action, oneShot: true };
  cancelVideoLoad?.();
  const ownRevision = ++revision;
  const fallback = () => void animateFrames(action, ownRevision, token);
  if (!action.video) {
    fallback();
    return;
  }

  // The host serves plugin assets through its fetch bridge. A local blob URL
  // lets Chromium decode and seek without special media requests to the host.
  const video = document.createElement('video');
  video.autoplay = true;
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.loop = action.oneShot !== true;
  video.playbackRate = Number.isFinite(action.playbackRate) && action.playbackRate > 0 ? action.playbackRate : 1;
  video.defaultPlaybackRate = video.playbackRate;
  let url;
  let committed = false;
  let cancelled = false;
  let fallingBack = false;
  let receiptSent = false;
  const deadline = setTimeout(useFrames, 4500);

  function dispose() {
    cancelled = true;
    clearTimeout(deadline);
    motion.removeEventListener('change', syncPlayback);
    document.removeEventListener('visibilitychange', syncPlayback);
    video.removeEventListener('error', useFrames);
    if (frontVideo?.element === video) frontVideo = undefined;
    video.pause();
    video.removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
  }
  cancelVideoLoad = dispose;

  function useFrames() {
    if (cancelled || fallingBack || ownRevision !== revision) return;
    if (loopBoundary.finish(video)) return;
    fallingBack = true;
    if (!committed) dispose();
    else {
      frontVideo = undefined;
      video.removeEventListener('error', useFrames);
    }
    cancelVideoLoad = undefined;
    fallback();
  }

  function syncPlayback() {
    if (!url) return;
    video.autoplay = !motion.matches && !document.hidden;
    if (motion.matches || document.hidden) {
      loopBoundary.finish(video);
      video.pause();
      if (motion.matches && token === undefined && video.readyState > 0) video.currentTime = 0;
    } else if (!video.ended) {
      void video.play().catch(error => {
        if (error.name !== 'AbortError' && !motion.matches && !document.hidden) useFrames();
      });
    }
  }

  function commit() {
    if (cancelled || committed || ownRevision !== revision) return;
    committed = true;
    cancelVideoLoad = undefined;
    clearTimeout(deadline);
    syncPlayback();
    swapVisual([video], dispose, true);
    frontVideo = { element: video, action, token };
  }

  video.addEventListener('loadeddata', commit, { once: true });
  video.addEventListener('playing', commit, { once: true });
  video.addEventListener('error', useFrames);
  video.addEventListener('pause', () => {
    if (video.paused && !video.ended) loopBoundary.finish(video);
  });
  video.addEventListener('ended', () => {
    if (cancelled || fallingBack || ownRevision !== revision) return;
    if (loopBoundary.finish(video)) return;
    if (token !== undefined && !receiptSent) {
      receiptSent = true;
      void update('/api/action/finished', { token });
    }
  });
  motion.addEventListener('change', syncPlayback);
  document.addEventListener('visibilitychange', syncPlayback);

  void videoBlob(action.video).then(blob => {
    if (cancelled) return;
    url = URL.createObjectURL(blob.type === 'video/webm' ? blob : new Blob([blob], { type: 'video/webm' }));
    video.autoplay = !motion.matches && !document.hidden;
    video.src = url;
  }).catch(useFrames);
}

function hideQuote() {
  clearTimeout(quoteTimer);
  clearTimeout(quoteFadeTimer);
  visibleNotice = undefined;
  $('quote').hidden = true;
}

function showNoticeBubble(notice) {
  const { action, text, prefix, expiresAt, ambient, language: noticeLanguage } = notice;
  const remaining = bubbleRemaining(expiresAt);
  if (!remaining || document.hidden || noticeLanguage && noticeLanguage !== language ||
      !data.settings.showBubble && !notice.interactive || notice.dream && data.state !== 'sleeping') return false;
  const quote = text || pickers?.[language]?.(action, ambient);
  if (!quote) return false;
  visibleNotice = notice;
  const bubble = $('quote');
  $('quote-line').textContent = prefix ? prefix + ' · ' + quote : quote;
  bubble.dataset.bubbleStyle = actions.get(action)?.bubbleStyle || 'speech';
  bubble.hidden = false;
  bubble.classList.remove('popping', 'fading', 'is-popping');
  if (!motion.matches) {
    void bubble.offsetWidth;
    bubble.classList.add('popping');
  }
  clearTimeout(quoteTimer);
  clearTimeout(quoteFadeTimer);
  quoteFadeTimer = setTimeout(() => bubble.classList.add('fading'), Math.max(0, remaining - 220));
  quoteTimer = setTimeout(hideQuote, remaining);
}

function popQuote() {
  const bubble = $('quote');
  if (bubble.hidden || bubble.classList.contains('is-popping')) return;
  clearTimeout(quoteTimer);
  clearTimeout(quoteFadeTimer);
  visibleNotice = undefined;
  bubble.classList.remove('popping', 'fading');
  bubble.classList.add('is-popping');
  void sound.play('pop');
  if (motion.matches) hideQuote();
  else quoteTimer = setTimeout(hideQuote, 190);
}

$('quote').addEventListener('click', popQuote);
$('quote').addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  popQuote();
});

function setText(id, value) {
  const element = $(id);
  if (element.textContent !== value) element.textContent = value;
}

function buildNeoBananaRow() {
  const row = document.createElement('div');
  row.id = 'neo-banana-row';
  row.className = 'neo-banana-row';
  row.hidden = true;

  const identity = document.createElement('div');
  identity.className = 'neo-banana-identity';
  const icon = document.createElement('span');
  icon.className = 'neo-banana-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '🍌';
  const title = document.createElement('span');
  title.className = 'neo-banana-title';
  title.textContent = 'Neon Banana';
  const calls = document.createElement('span');
  calls.id = 'neo-banana-calls';
  calls.className = 'neo-banana-calls';
  calls.hidden = true;
  if (typeof document.createElementNS === 'function') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'neo-banana-calls-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of [
      ['rect', { x: '2', y: '1.75', width: '12', height: '12.5', rx: '1.5' }],
      ['rect', { x: '3.8', y: '3.3', width: '8.4', height: '7.1', rx: '0.7' }],
      ['circle', { cx: '6.3', cy: '5.7', r: '1.05' }],
      ['path', { d: 'M3.9 9.5 6.1 7.3 8.8 10.3' }],
      ['path', { d: 'M7.6 8.9 9.7 6.5 12.1 9.5' }]
    ]) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      svg.append(node);
    }
    calls.append(svg);
  }
  const callsLabel = document.createElement('span');
  callsLabel.id = 'neo-banana-calls-text';
  calls.append(callsLabel);
  identity.append(icon, title, calls);

  const status = document.createElement('div');
  status.className = 'neo-banana-status';
  const meta = document.createElement('span');
  meta.id = 'neo-banana-meta';
  meta.className = 'neo-banana-meta';
  meta.hidden = true;
  if (typeof document.createElementNS === 'function') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'neo-banana-meta-icon';
    svg.setAttribute('class', 'neo-banana-meta-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('hidden', '');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '8');
    circle.setAttribute('cy', '8');
    circle.setAttribute('r', '6');
    const hand = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    hand.setAttribute('d', 'M8 4.8V8l2.2 1.4');
    svg.append(circle, hand);
    meta.append(svg);
  }
  const metaLabel = document.createElement('span');
  metaLabel.id = 'neo-banana-meta-text';
  meta.append(metaLabel);
  const pill = document.createElement('span');
  pill.id = 'neo-banana-pill';
  pill.className = 'neo-banana-pill';
  const dot = document.createElement('span');
  dot.id = 'neo-banana-dot';
  dot.className = 'neo-banana-dot';
  dot.setAttribute('aria-hidden', 'true');
  dot.hidden = true;
  const badge = document.createElement('span');
  badge.id = 'neo-banana-label';
  pill.append(dot, badge);
  status.append(meta, pill);

  row.append(identity, status);
  return row;
}

const PROVIDER_META = {
  gemini: {
    name: 'Gemini',
    avatar: '/assets/gemini_1024.png',
    gradient: 'linear-gradient(90deg, #4F8CFF 0%, #9B6DFF 52%, #EC6BC9 100%)'
  },
  claude: {
    name: 'Claude / GPT',
    avatar: '/assets/cluade_1024.png',
    gradient: 'linear-gradient(90deg, #F59E6C 0%, #E8703A 55%, #D95A2B 100%)'
  }
};
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad2 = n => String(n).padStart(2, '0');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createClockIcon() {
  if (typeof document.createElementNS !== 'function') {
    return el('span', 'mq-clock-icon', '◷');
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '11');
  svg.setAttribute('height', '11');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const circle = document.createElementNS(ns, 'circle');
  circle.setAttribute('cx', '12');
  circle.setAttribute('cy', '12');
  circle.setAttribute('r', '10');
  const poly = document.createElementNS(ns, 'polyline');
  poly.setAttribute('points', '12 6 12 12 16 14');
  svg.append(circle, poly);
  return svg;
}

function formatLive5hCountdown(resetTime, now = Date.now()) {
  const target = typeof resetTime === 'string' ? Date.parse(resetTime) : NaN;
  if (!Number.isFinite(target)) return null;
  const remainingSec = Math.floor((target - now) / 1000);
  if (remainingSec <= 0) return label('Reset due');
  const h = Math.floor(remainingSec / 3600);
  const m = Math.floor((remainingSec % 3600) / 60);
  const s = remainingSec % 60;
  return h > 0
    ? label('{hours}h {minutes}m {seconds}s', { hours: h, minutes: pad2(m), seconds: pad2(s) })
    : label('{minutes}m {seconds}s', { minutes: m, seconds: pad2(s) });
}

function formatExactResetTime(resetTime) {
  const target = typeof resetTime === 'string' ? Date.parse(resetTime) : NaN;
  if (!Number.isFinite(target)) return '';
  const d = new Date(target);
  return label('Exact reset {time}', { time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` });
}

function formatWeeklyResetTooltip(resetTime) {
  const target = typeof resetTime === 'string' ? Date.parse(resetTime) : NaN;
  if (!Number.isFinite(target)) return '';
  const d = new Date(target);
  return label('Reset {day} {time}', {
    day: label(SHORT_WEEKDAYS[d.getDay()]),
    time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  });
}

function computeWeeklyTimeline(weeklyRow, config, now = Date.now()) {
  const mode = config?.weeklyQuotaSegmentMode ?? 'schedule';
  const activeDays = normalizeWeeklyQuotaDays(config?.weeklyQuotaDays);
  const segments = mode === 'custom'
    ? normalizeWeeklyQuotaSegments(config?.weeklyQuotaSegments)
    : mode === 'off' ? 0 : activeDays.length;

  const weekMs = 7 * 86400 * 1000;
  const target = typeof weeklyRow?.resetTime === 'string' ? Date.parse(weeklyRow.resetTime) : NaN;
  const hasValidReset = Number.isFinite(target) && target - now > 0 && target - now <= weekMs;

  const daySlots = [];
  if (mode === 'schedule' && activeDays.length > 0) {
    const activeSet = new Set(activeDays);
    const anchor = hasValidReset ? new Date(target) : new Date(now);
    const cursor = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
    if (hasValidReset && anchor.getHours() === 0 && anchor.getMinutes() === 0 && anchor.getSeconds() === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    const seenDays = new Set();
    for (let i = 0; i < 7 && daySlots.length < activeDays.length; i++) {
      const dayNum = cursor.getDay();
      if (activeSet.has(dayNum) && !seenDays.has(dayNum)) {
        seenDays.add(dayNum);
        const startMs = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()).getTime();
        const endMs = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1).getTime();
        daySlots.unshift({ dayNum, startMs, endMs });
      }
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  let resetPosLTR = 100;
  if (hasValidReset && daySlots.length > 0) {
    const last = daySlots[daySlots.length - 1];
    if (target > last.startMs && target <= last.endMs) {
      const timeOfDayFrac = (target - last.startMs) / (last.endMs - last.startMs);
      resetPosLTR = ((daySlots.length - 1 + timeOfDayFrac) / daySlots.length) * 100;
    }
  }

  let elapsedPct = 50;
  if (daySlots.length > 0 && hasValidReset) {
    const activeSlotIndex = daySlots.findIndex(slot => now >= slot.startMs && now < slot.endMs);
    if (activeSlotIndex !== -1) {
      const slot = daySlots[activeSlotIndex];
      const dayFrac = (now - slot.startMs) / (slot.endMs - slot.startMs);
      elapsedPct = ((activeSlotIndex + dayFrac) / daySlots.length) * 100;
    } else {
      const completed = daySlots.filter(slot => slot.endMs <= now).length;
      elapsedPct = (completed / daySlots.length) * 100;
    }
    elapsedPct = Math.min(resetPosLTR, Math.max(0, elapsedPct));
  } else if (hasValidReset) {
    elapsedPct = Math.min(100, Math.max(0, ((weekMs - (target - now)) / weekMs) * 100));
  } else if (Number.isFinite(weeklyRow?.meter?.expected)) {
    elapsedPct = Math.min(100, Math.max(0, (1 - weeklyRow.meter.expected) * 100));
  }

  const daysChrono = daySlots.map(slot => slot.dayNum);
  return { hasValidReset, segments, elapsedPct, resetPosLTR, daysChrono, todayDay: new Date(now).getDay() };
}

function buildQuotaGroups(groups, interactive) {
  quotaCards.clear();
  neoBananaKey = undefined;
  quotaInteractive = interactive;
  const cards = [];

  for (const group of groups) {
    const rows = group.rows ?? [];
    const weeklyRow = rows.find(row => row.id.endsWith(':weekly')) ?? rows[0];
    const h5Row = rows.find(row => row.id.endsWith(':5h')) ?? rows[1];
    if (!weeklyRow) continue;

    const providerKey = weeklyRow.id.startsWith('claude:') ? 'claude' : 'gemini';
    const meta = PROVIDER_META[providerKey];

    const groupTitle = label(group.name);

    const card = el('section', 'mq-card');
    card.dataset.provider = providerKey;

    // Header
    const head = el('div', 'mq-card-head');
    const left = el('div', 'mq-card-left');
    const avatar = el('img', 'mq-avatar');
    avatar.alt = groupTitle;
    avatar.src = meta.avatar;
    void spriteUrl(meta.avatar).then(url => {
      if (url) avatar.src = url;
    });

    const identity = el('div', 'mq-identity');
    const titleRow = el('div', 'mq-title-row');
    const nameSpan = el('span', 'mq-provider-name', groupTitle);

    const miniGroup = el('div', 'mq-mini-group');
    const miniTrack = el('span', 'mq-mini-track');
    const miniUsed = el('span', 'mq-mini-used');
    const miniFill = el('span', 'mq-mini-fill');
    miniFill.style.background = meta.gradient;
    const miniSeam = el('span', 'mq-mini-seam');
    miniTrack.append(miniUsed, miniFill, miniSeam);
    const miniPct = el('span', 'mq-mini-pct', '—');
    miniGroup.append(miniTrack, miniPct);
    titleRow.append(nameSpan);

    const row5h = el('div', 'mq-5h-row');
    const h5Label = el('span', 'mq-5h-label', label('5h'));
    const reset5hTip = el('span', 'mq-5h-tip');
    reset5hTip.setAttribute('data-tip-align', 'left');
    const reset5hText = el('span', 'mq-5h-countdown', '—');
    reset5hTip.append(createClockIcon(), reset5hText);
    row5h.append(h5Label, miniGroup, reset5hTip);
    identity.append(titleRow, row5h);
    left.append(avatar, identity);

    const heroBtn = el('button', 'mq-hero-btn');
    heroBtn.type = 'button';
    heroBtn.setAttribute('data-tip', label('Click to toggle Remain / Used'));
    heroBtn.setAttribute('data-tip-align', 'right');
    heroBtn.addEventListener('click', () => setQuotaMode(quotaMode === 'remain' ? 'used' : 'remain'));
    const heroNum = el('span', 'mq-hero-num', '—');
    const heroUnit = el('span', 'mq-hero-unit', '');
    heroBtn.append(heroNum, heroUnit);
    head.append(left, heroBtn);

    // Weekly 5-Day Timeline
    const timelineWrap = el('div', 'mq-timeline-wrap');
    const nowMarker = el('div', 'mq-now-marker');
    const nowPill = el('span', 'mq-now-pill', label('Now'));
    nowMarker.append(nowPill, el('span', 'mq-now-line'));

    const resetTick = el('div', 'mq-reset-tick');
    resetTick.append(el('span', 'mq-reset-tick-bar'));

    const trackBtn = el('div', 'mq-track-btn');
    const trackOuter = el('div', 'mq-track-outer');
    const trackUsed = el('div', 'mq-track-used');
    const trackRemain = el('div', 'mq-track-remain');
    trackRemain.style.background = meta.gradient;
    const trackSeam = el('div', 'mq-track-seam');
    const segLines = el('div', 'mq-seg-lines');
    segLines.setAttribute('aria-hidden', 'true');
    trackOuter.append(trackUsed, trackRemain, trackSeam, segLines);
    trackBtn.append(trackOuter);

    const dayLabels = el('div', 'mq-day-labels');
    timelineWrap.append(nowMarker, resetTick, trackBtn, dayLabels);

    // Footer
    const footer = el('div', 'mq-card-footer');
    const weeklyReset = el('span', 'mq-weekly-reset', '');
    const deltaPill = el('span', 'mq-delta-pill', '');
    deltaPill.hidden = true;
    footer.append(weeklyReset, deltaPill);

    card.append(head, timelineWrap, footer);
    if (providerKey === 'gemini') card.append(buildNeoBananaRow());
    cards.push(card);
    quotaCards.set(providerKey, {
      providerKey,
      groupName: group.name,
      avatar,
      nameSpan,
      heroBtn,
      nowPill,
      weeklyId: weeklyRow.id,
      h5Id: h5Row?.id ?? null,
      h5Label,
      miniGroup,
      miniUsed,
      miniFill,
      miniSeam,
      miniPct,
      reset5hTip,
      reset5hText,
      heroNum,
      heroUnit,
      timelineWrap,
      nowMarker,
      resetTick,
      trackBtn,
      trackUsed,
      trackRemain,
      trackSeam,
      segLines,
      dayLabels,
      weeklyReset,
      deltaPill,
      latestH5ResetTime: null
    });
  }

  $('pools').replaceChildren(...cards);
}

function renderQuotaModeUI() {
  if (quotaModeSwitcher) {
    quotaModeSwitcher.setAttribute('data-mode', quotaMode);
    for (const btn of quotaModeSwitcher.children) {
      if (!btn.dataset?.setMode) continue;
      const active = btn.dataset.setMode === quotaMode;
      btn.classList?.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
  }
  if (quotaReserveInput && quotaReserveInput.value !== String(quotaReserve)) quotaReserveInput.value = String(quotaReserve);
  if (quotaReserveValue) quotaReserveValue.textContent = `${quotaReserve}%`;
}

function renderWorkingDaysBar(config) {
  if (!quotaWorkingDays) return;
  const days = weeklyDaysDraft ?? normalizeWeeklyQuotaDays(config?.weeklyQuotaDays);
  const mode = weeklyModeDraft?.value ?? config?.weeklyQuotaSegmentMode ?? 'schedule';
  const isSchedule = mode === 'schedule';
  quotaWorkingDays.classList?.toggle('is-disabled', !isSchedule);
  for (const pill of quotaWorkingDays.children) {
    const day = Number(pill.dataset?.quotaDay);
    if (!Number.isInteger(day)) continue;
    const selected = days.includes(day);
    const shortKey = pill.dataset?.short ?? SHORT_WEEKDAYS[day];
    if (shortKey) pill.textContent = label(shortKey).slice(0, 1);
    pill.disabled = !isSchedule;
    pill.classList?.toggle('active', selected);
    pill.setAttribute('aria-pressed', String(selected));
    pill.setAttribute('aria-disabled', String(!isSchedule || (selected && days.length === 1)));
  }
}

function setQuotaMode(nextMode) {
  quotaMode = nextMode === 'remain' ? 'remain' : 'used';
  writeLocalPref('quotaModeV2', quotaMode);
  renderQuotaModeUI();
  if (data?.quota) {
    lastQuota = undefined;
    updateQuota(data.quota, data.quotaSelection, data.display?.showSidecarDesktopControls !== false);
  }
}

function effectivePercentages(fraction) {
  if (!Number.isFinite(fraction)) return { remain: null, used: null };
  const rawRemain = Math.round((fraction + Number.EPSILON) * 100);
  const remain = Math.min(100, Math.max(0, rawRemain - quotaReserve));
  return { remain, used: 100 - remain };
}

let neoBananaTimer;
let neoBananaNeedsTick = false;

function neoBananaRowVisible() {
  const row = $('neo-banana-row');
  if (!row || row.hidden) return false;
  let parent = row.parentElement ?? row.parent;
  while (parent) {
    if (parent.hidden) return false;
    parent = parent.parentElement ?? parent.parent;
  }
  return true;
}

function syncNeoBananaTimer() {
  const canTick = neoBananaNeedsTick && Boolean(data) && !document.hidden && panelIsVisible() &&
    neoBananaRowVisible() &&
    data.display?.showSidecarQuotaCard !== false &&
    data.display?.showNeoBananaStatus !== false;
  if (!canTick) {
    if (neoBananaTimer !== undefined) {
      clearInterval(neoBananaTimer);
      neoBananaTimer = undefined;
    }
    return;
  }
  if (neoBananaTimer === undefined) {
    neoBananaTimer = setInterval(() => {
      if (!data || document.hidden || !panelIsVisible() || !neoBananaRowVisible() ||
          data.display?.showSidecarQuotaCard === false ||
          data.display?.showNeoBananaStatus === false) {
        syncNeoBananaTimer();
        return;
      }
      renderNeoBanana(data.neoBanana, true);
    }, 1000);
  }
}

function detectNeoBananaSurface() {
  const theme = document.documentElement?.dataset?.theme;
  if (theme === 'dark' || theme === 'light') return theme;
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
  const bg = style?.backgroundColor || '';
  const match = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?))?\s*\)$/i.exec(bg.trim());
  if (!match) return '';
  if (match[4] !== undefined && Number(match[4]) === 0) return '';
  const luma = 0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3]);
  return luma < 140 ? 'dark' : 'light';
}

function renderNeoBanana(status, visible) {
  const row = $('neo-banana-row');
  if (!row) return;
  if (!visible) {
    if (neoBananaKey !== 'hidden') {
      neoBananaKey = 'hidden';
      row.hidden = true;
    }
    neoBananaNeedsTick = false;
    syncNeoBananaTimer();
    return;
  }
  const surface = detectNeoBananaSurface();
  if (surface) row.dataset.surface = surface;
  else delete row.dataset.surface;
  const nowMs = Date.now();
  const info = neoBananaPresentation(status, nowMs, language);
  neoBananaNeedsTick = info.state !== 'ready';
  const key = JSON.stringify([
    true, info.state, info.tone, info.badgeLabel, info.pulse,
    info.callsText, info.metaKind, info.metaText, info.metaTitle, info.tooltip, language
  ]);
  if (key === neoBananaKey) {
    syncNeoBananaTimer();
    return;
  }
  neoBananaKey = key;
  row.hidden = false;
  row.dataset.tone = info.tone;
  const calls = $('neo-banana-calls');
  if (calls) calls.hidden = !info.callsText;
  const callsLabel = $('neo-banana-calls-text');
  if (callsLabel) callsLabel.textContent = info.callsText;
  const meta = $('neo-banana-meta');
  if (meta) {
    meta.hidden = !info.metaText;
    meta.title = info.metaTitle;
  }
  const metaIcon = $('neo-banana-meta-icon');
  if (metaIcon) metaIcon.toggleAttribute('hidden', info.metaKind !== 'countdown');
  const metaLabel = $('neo-banana-meta-text');
  if (metaLabel) metaLabel.textContent = info.metaText;
  const pill = $('neo-banana-pill');
  if (pill) {
    pill.dataset.tone = info.tone;
    pill.title = info.tooltip;
  }
  const dot = $('neo-banana-dot');
  if (dot) dot.hidden = !info.pulse;
  const badge = $('neo-banana-label');
  if (badge) badge.textContent = info.badgeLabel;
  syncNeoBananaTimer();
}

// Browsing a provider is local to this view. Only a meter click changes the desktop ring.
let quotaPreview;
const quotaProviders = ['gemini', 'claude'];
const switches = { character: 'characterMode', api: 'apiProvider' };
for (const [prefix, key] of Object.entries(switches)) {
  for (const value of ['auto', ...quotaProviders]) {
    $(prefix + '-' + value).addEventListener('click', () => update('/api/presentation', { key, value }));
  }
}
function activeProvider(snapshot) {
  return snapshot && 'activeProvider' in snapshot ? snapshot.activeProvider : snapshot?.apiCycleId?.split(':')[0];
}
function renderQuotaView(snapshot) {
  const sections = Array.from($('pools').children);
  const single = !snapshot.display?.showAllModelQuotas &&
    quotaProviders.every(id => sections.some(section => section.dataset.provider === id));
  const model = activeProvider(snapshot) || snapshot.context?.model || snapshot.context?.modelLabel || '';
  const current = /^(claude|gpt)/i.test(model) ? 'claude'
    : /^(gemini|orchestrator)/i.test(model) ? 'gemini'
    : snapshot.quotaSelection?.startsWith('claude:') ? 'claude' : 'gemini';
  const visible = quotaPreview ?? current;
  $('quota-switch').hidden = !single;
  for (const id of quotaProviders) $('view-' + id).setAttribute('aria-pressed', String(id === visible));
  for (const section of sections) {
    section.hidden = single && section.dataset.provider !== visible;
  }
  if (data && neoBananaRowVisible()) {
    renderNeoBanana(data.neoBanana, data.display?.showNeoBananaStatus !== false);
  } else {
    syncNeoBananaTimer();
  }
}
for (const id of quotaProviders) {
  $('view-' + id).addEventListener('click', () => {
    if (!data) return;
    quotaPreview = id;
    renderQuotaView(data);
  });
}

function updateQuota(quota, selection, interactive) {
  const display = data?.display ?? {};
  const serialized = JSON.stringify([
    quota, interactive ? selection : null, interactive, language,
    quotaMode, quotaReserve, display.weeklyQuotaSegmentMode, display.weeklyQuotaDays, display.weeklyQuotaSegments
  ]);
  if (serialized === lastQuota) return;
  lastQuota = serialized;

  renderQuotaModeUI();
  renderWorkingDaysBar(display);

  const plan = $('plan');
  plan.hidden = !quota.plan;
  plan.textContent = quota.plan || '';
  $('quota-message').hidden = quota.available;
  setText('quota-message', label('Quota unavailable'));

  const groups = quota.groups ?? [];
  if (!quotaCards.size || quotaInteractive !== interactive) buildQuotaGroups(groups, interactive);

  const isRemain = quotaMode === 'remain';
  const now = Date.now();

  for (const group of groups) {
    const rows = group.rows ?? [];
    const weeklyRow = rows.find(row => row.id.endsWith(':weekly')) ?? rows[0];
    const h5Row = rows.find(row => row.id.endsWith(':5h')) ?? rows[1];
    if (!weeklyRow) continue;

    const providerKey = weeklyRow.id.startsWith('claude:') ? 'claude' : 'gemini';
    const refs = quotaCards.get(providerKey);
    if (!refs) continue;

    const groupTitle = label(group.name ?? refs.groupName);
    refs.groupName = group.name ?? refs.groupName;
    refs.avatar.alt = groupTitle;
    refs.nameSpan.textContent = groupTitle;
    refs.h5Label.textContent = label('5h');
    refs.heroBtn.setAttribute('data-tip', label('Click to toggle Remain / Used'));
    refs.nowPill.textContent = label('Now');

    const wk = effectivePercentages(weeklyRow.fraction);
    const h5 = effectivePercentages(h5Row?.fraction);

    // Hero percentage
    if (wk.remain === null) {
      refs.heroNum.textContent = '—';
      refs.heroUnit.textContent = '';
    } else {
      refs.heroNum.textContent = `${isRemain ? wk.remain : wk.used}%`;
      refs.heroUnit.textContent = label(isRemain ? 'left' : 'used');
    }

    // 5h mini progress bar
    if (h5.remain === null) {
      refs.miniPct.textContent = '—';
      refs.miniUsed.style.width = '0%';
      refs.miniFill.style.left = '0%';
      refs.miniFill.style.width = '0%';
      refs.miniSeam.style.opacity = '0';
    } else {
      refs.miniPct.textContent = `${isRemain ? h5.remain : h5.used}%`;
      if (isRemain) {
        refs.miniUsed.style.width = '0%';
        refs.miniFill.style.left = '0%';
        refs.miniFill.style.width = `${h5.remain}%`;
        refs.miniSeam.style.left = `${h5.remain}%`;
        refs.miniSeam.style.opacity = '0';
      } else {
        refs.miniUsed.style.width = `${h5.used}%`;
        refs.miniFill.style.left = `${h5.used}%`;
        refs.miniFill.style.width = `${h5.remain}%`;
        refs.miniSeam.style.left = `${h5.used}%`;
        refs.miniSeam.style.opacity = h5.used > 0 && h5.remain > 0 ? '1' : '0';
      }
    }

    // 5h countdown + exact reset tooltip
    refs.latestH5ResetTime = h5Row?.resetTime ?? null;
    const h5Countdown = formatLive5hCountdown(refs.latestH5ResetTime, now) ?? h5Row?.countdown ?? '—';
    refs.reset5hText.textContent = h5Countdown;
    const exactTip = formatExactResetTime(refs.latestH5ResetTime);
    if (exactTip) refs.reset5hTip.setAttribute('data-tip', exactTip);
    else refs.reset5hTip.removeAttribute('data-tip');

    // Weekly timeline bars & markers (bounded by exact time-of-day reset position)
    const timeline = computeWeeklyTimeline(weeklyRow, display, now);
    refs.nowMarker.hidden = !timeline.hasValidReset;
    const wkRemPct = wk.remain ?? 0;
    const wkUsedPct = wk.used ?? 0;
    const span = timeline.resetPosLTR;
    const usedWidth = (wkUsedPct / 100) * span;
    const remWidth = (wkRemPct / 100) * span;

    let resetTickPos;
    if (isRemain) {
      const resetLeft = 100 - span;
      resetTickPos = resetLeft;
      refs.trackUsed.style.width = '0%';
      refs.trackRemain.style.left = `${resetLeft.toFixed(2)}%`;
      refs.trackRemain.style.width = `${remWidth.toFixed(2)}%`;
      refs.trackSeam.style.left = `${(resetLeft + remWidth).toFixed(2)}%`;
      refs.trackSeam.style.opacity = '0';

      refs.nowMarker.style.left = `${(100 - timeline.elapsedPct).toFixed(2)}%`;
      refs.resetTick.style.left = `${resetLeft.toFixed(2)}%`;
    } else {
      resetTickPos = span;
      refs.trackUsed.style.width = `${usedWidth.toFixed(2)}%`;
      refs.trackRemain.style.left = `${usedWidth.toFixed(2)}%`;
      refs.trackRemain.style.width = `${remWidth.toFixed(2)}%`;
      refs.trackSeam.style.left = `${usedWidth.toFixed(2)}%`;
      refs.trackSeam.style.opacity = wkUsedPct > 0 && wkRemPct > 0 ? '1' : '0';

      refs.nowMarker.style.left = `${timeline.elapsedPct.toFixed(2)}%`;
      refs.resetTick.style.left = `${span.toFixed(2)}%`;
    }

    if (resetTickPos < 18) refs.resetTick.setAttribute('data-tip-align', 'left');
    else if (resetTickPos > 82) refs.resetTick.setAttribute('data-tip-align', 'right');
    else refs.resetTick.removeAttribute('data-tip-align');

    const weeklyTip = formatWeeklyResetTooltip(weeklyRow.resetTime);
    if (weeklyTip) {
      refs.resetTick.hidden = false;
      refs.resetTick.setAttribute('data-tip', weeklyTip);
    } else {
      refs.resetTick.hidden = true;
    }

    // Segment dividers
    const segCount = timeline.segments;
    if (segCount >= 2) {
      refs.segLines.hidden = false;
      refs.segLines.style.gridTemplateColumns = `repeat(${segCount}, 1fr)`;
      if (refs.segLines.children.length !== segCount) {
        refs.segLines.replaceChildren(...Array.from({ length: segCount }, () => el('span', 'mq-seg-cell')));
      }
    } else {
      refs.segLines.hidden = true;
      refs.segLines.replaceChildren();
    }

    // Day labels underneath (RTL in Remain, LTR in Used)
    if (timeline.daysChrono.length) {
      const ordered = isRemain ? [...timeline.daysChrono].reverse() : timeline.daysChrono;
      refs.dayLabels.hidden = false;
      refs.dayLabels.style.gridTemplateColumns = `repeat(${ordered.length}, 1fr)`;
      refs.dayLabels.replaceChildren(...ordered.map(dayNum => {
        const shortName = SHORT_WEEKDAYS[dayNum];
        const cls = dayNum === timeline.todayDay ? 'mq-day-label today' : 'mq-day-label';
        return el('span', cls, label(shortName));
      }));
    } else {
      refs.dayLabels.hidden = true;
      refs.dayLabels.replaceChildren();
    }

    // Footer
    refs.weeklyReset.textContent = weeklyRow.countdown ?? '';
    const meterCopy = quotaMeterCopy(weeklyRow.meter ?? {}, language);
    if (meterCopy.status) {
      refs.deltaPill.hidden = false;
      refs.deltaPill.textContent = meterCopy.status;
      const isPositive = (weeklyRow.meter?.pace ?? 0) > 0;
      refs.deltaPill.classList.toggle('positive', isPositive);
      refs.deltaPill.classList.toggle('negative', !isPositive);
      refs.deltaPill.title = meterCopy.guide || '';
    } else {
      refs.deltaPill.hidden = true;
      refs.deltaPill.textContent = '';
      refs.deltaPill.classList.remove('positive', 'negative');
    }
  }
}

function tickQuotaCountdowns() {
  if (document.hidden || !quotaCards.size) return;
  const now = Date.now();
  for (const refs of quotaCards.values()) {
    if (!refs.latestH5ResetTime) continue;
    const next = formatLive5hCountdown(refs.latestH5ResetTime, now);
    if (next && refs.reset5hText.textContent !== next) refs.reset5hText.textContent = next;
    const tip = formatExactResetTime(refs.latestH5ResetTime);
    if (tip) refs.reset5hTip.setAttribute('data-tip', tip);
  }
}

function setLanguage(value) {
  language = normalizeLanguage(value);
  document.documentElement.lang = language;
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = label(node.dataset.text);
  for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', label(node.dataset.label));
  for (const node of document.querySelectorAll('[data-title]')) node.title = label(node.dataset.title);
}

function render(snapshot) {
  const previous = data;
  data = snapshot;
  const ignoreReducedMotion = Boolean(snapshot.display?.ignoreReducedMotion);
  const motionChanged = Boolean(previous?.display?.ignoreReducedMotion) !== ignoreReducedMotion;
  document.documentElement.toggleAttribute?.('data-ignore-reduced-motion', ignoreReducedMotion);
  if (motionChanged) for (const listener of motionListeners) listener();
  const newLanguage = normalizeLanguage(snapshot.language) !== language;
  if (newLanguage) {
    setLanguage(snapshot.language);
    quotes.reset();
    hideQuote();
  }
  const { state, settings, hook, activeCount, pinned, petCount, quota } = snapshot;
  const characterChanged = previous?.characterId !== snapshot.characterId;
  const skinChanged = characterChanged || previous?.activeSkinId !== snapshot.activeSkinId;
  if (characterChanged) {
    pickers = pickersByCharacter?.[snapshot.characterId] ?? pickersByCharacter?.gemini;
    quotes.reset();
    hideQuote();
  }
  if (previous && skinChanged) {
    videoCache.clear();
    imageCache.clear();
  }
  const action = snapshot.action ?? actions.get(state) ?? actions.get('idle');
  const changed = skinChanged || shown !== action?.id || shownOneShot !== snapshot.oneShotToken;
  const immediate = skinChanged || snapshot.immediateAction ||
    previous?.settings.autoMode !== settings.autoMode || !settings.autoMode;
  const streamChanged = previous?.noticeStream !== snapshot.noticeStream;
  if (streamChanged) noticeSeen = 0;
  if (streamChanged || previous?.conversationId !== snapshot.conversationId || !settings.showBubble) quotes.discardPending();
  if ((!settings.showBubble && visibleNotice && !visibleNotice.interactive) ||
      (state !== 'sleeping' && visibleNotice?.dream)) hideQuote();
  if (action && changed) {
    shown = action.id;
    shownOneShot = snapshot.oneShotToken;
    const target = { action: snapshot.ambientVideo ? { ...action, playbackRate: 1 } : action, token: shownOneShot };
    if (!loopBoundary.defer(frontVideo, target, {
      immediate, moving: !cancelVideoLoad && panelIsVisible() && !motion.matches
    })) animate(target.action, target.token);
  } else if (immediate || !panelIsVisible() || motion.matches) loopBoundary.finish();
  roleDuet.update(snapshot);
  if (!document.hidden && snapshot.notice?.id > noticeSeen) {
    noticeSeen = snapshot.notice.id;
    if (settings.showBubble || snapshot.notice.interactive) quotes.offer(snapshot.notice);
  }
  if (previous && petCount > previous.petCount) makeHearts();
  if (previous && snapshot.sleepyTapCount > previous.sleepyTapCount && !motion.matches) {
    $('pet').animate?.([{ translate: '-2px 0' }, { translate: '2px 0' }, { translate: '0 0' }], { duration: 220 });
  }
  if (snapshot.sfxCue) void sound.play(snapshot.sfxCue);
  else if (previous && snapshot.completion && snapshot.completion !== previous.completion &&
    !snapshot.desktopPet?.running && !document.hidden) void sound.play('done');

  const workLabel = snapshot.characterId === 'claude' && snapshot.work === 'wrench' ? 'running' : snapshot.work;
  const statusAction = actions.get(workLabel) ?? action;
  const showTool = settings.autoMode && hook?.tool &&
    (state === 'error' || (hook.relevant && statusAction?.group === 'work' && state !== 'done'));
  const mode = $('mode');
  mode.disabled = false;
  $('mode-dot').hidden = !settings.autoMode;
  $('mode-dot').toggleAttribute('data-busy', Boolean(activeCount || snapshot.work || showTool));
  $('mode-pin').hidden = settings.autoMode;
  $('resume-auto').hidden = settings.autoMode;
  const currentLabel = actionLabel(language, statusAction);
  const isClaude = snapshot.characterId === 'claude';
  const menuPin = isClaude ? claudeMenu[pinned] ?? pinned : pinned;
  const pinnedLabel = actionLabel(language, actions.get(menuPin));
  const activity = settings.autoMode
    ? [label('Auto'), currentLabel, ...(showTool ? [hook.tool] : [])].join(' · ')
    : pinnedLabel;
  setText('activity', activity);
  mode.title = (settings.autoMode ? '' : label('Manual') + ' · ') + activity + ' · ' + label('Choose an action');
  mode.setAttribute('aria-label', mode.title);
  $('active').hidden = !activeCount;
  setText('active', activeCount ? label('{count} active', { count: activeCount }) : '');
  $('pet-count').hidden = petCount === 0;
  setText('pet-count', '♡ ' + petCount);
  $('pet').setAttribute('aria-label', label('Pet {name}', { name: snapshot.characterId === 'claude' ? 'Claude-chan' : 'Gemini-chan' }) +
    (petCount ? ' (' + label('{count} pets', { count: petCount }) + ')' : ''));

  $('quota-card').hidden = snapshot.display?.showSidecarQuotaCard === false;
  $('auto').setAttribute('aria-pressed', settings.autoMode);
  setText('auto-check', settings.autoMode ? '✓' : '↺');
  $('pinned').hidden = settings.autoMode;
  setText('pinned', label('Pinned: {action}', { action: pinnedLabel }));
  for (const [prefix, key] of Object.entries(switches)) {
    const selected = snapshot.display?.[key] ?? 'auto';
    for (const id of ['auto', ...quotaProviders]) {
      $(prefix + '-' + id).setAttribute('aria-pressed', String(id === selected));
    }
  }
  if (characterChanged || newLanguage) {
    setText('action-character', isClaude ? 'Claude-chan' : 'Gemini-chan');
    $('actions').scrollTop = 0;
  }
  for (const [id, { button, text }] of actionButtons) {
    button.hidden = isClaude && Object.hasOwn(claudeMenu, id);
    text.textContent = actionLabel(language, actions.get(id));
    button.setAttribute('aria-pressed', !settings.autoMode && id === menuPin);
  }
  renderSettings(snapshot.display ?? {});
  renderUpdate(snapshot.display?.checkUpdates ? snapshot.update : null,
    previous?.display?.checkUpdates ? previous.update : null);
  renderUpdateFeedback();
  renderContext(snapshot.context);
  const provider = snapshot.display?.apiProvider;
  const scope = provider === 'gemini' ? 'Gemini' : provider === 'claude' ? 'Claude/GPT' : '';
  setText('api-value-scope', (scope ? scope + ' · ' : '') + label('Conversation total · API list-price estimate'));
  renderApiValue(snapshot.apiValue, snapshot.apiValueCycle, snapshot.apiCycleId, snapshot.display?.apiPeriod, Boolean(scope));
  const desktopHint = snapshot.desktopPet?.hint;
  $('desktop-notice').hidden = !desktopHint;
  setText('desktop-notice', desktopHint ? label(desktopHint) : '');
  $('desktop-setup').hidden = !snapshot.desktopPet?.setupCommand;
  if ($('desktop-setup').hidden) $('desktop-command').hidden = true;
  if (previous?.conversationId !== snapshot.conversationId ||
      activeProvider(previous) !== activeProvider(snapshot) ||
      previous?.context?.model !== snapshot.context?.model ||
      previous?.context?.modelLabel !== snapshot.context?.modelLabel ||
      snapshot.display?.showAllModelQuotas) quotaPreview = undefined;
  updateQuota(quota, snapshot.quotaSelection, snapshot.display?.showSidecarDesktopControls !== false);
  renderQuotaView(snapshot);
  renderNeoBanana(snapshot.neoBanana, snapshot.display?.showNeoBananaStatus !== false);
}

$('desktop-setup').addEventListener('click', async () => {
  const command = data?.desktopPet?.setupCommand;
  if (!command) return;
  const button = $('desktop-setup');
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(command);
    clearTimeout(copyReset);
    button.textContent = label('Copied. Run in a terminal.');
    copyReset = setTimeout(() => { button.textContent = label('Copy desktop install command'); }, 2500);
  } catch {
    const field = $('desktop-command');
    field.hidden = false;
    field.value = command;
    field.focus();
    field.select();
  }
});

function renderUpdate(update, previous) {
  $('update-banner').hidden = !update;
  if (update?.version !== previous?.version) {
    $('update-command').hidden = true;
    clearTimeout(updateCopyReset);
    updateCopyReset = undefined;
  }
  const release = $('update-release');
  if (update) release.setAttribute('href', update.releaseUrl);
  else release.removeAttribute('href');
  setText('update-version', update ? label('New version {version}', { version: update.version }) : '');
  setText('update-copy', label(updateCopyReset === undefined ? 'Copy command' : 'Copied'));
}

function renderUpdateFeedback() {
  const keys = {
    checking: 'Checking for updates…',
    latest: 'You’re up to date.',
    skipped: 'You’re up to date.',
    available: 'New version {version}',
    failed: 'Update check failed.'
  };
  setText('update-status', updateFeedback ? label(keys[updateFeedback.status] ?? keys.failed, updateFeedback) : '');
}

$('update-now').addEventListener('click', async () => {
  const button = $('update-now');
  if (button.disabled) return;
  button.disabled = true;
  updateFeedback = { status: 'checking' };
  renderUpdateFeedback();
  try {
    updateFeedback = await json('/api/updates/check', {});
    void poll();
  } catch {
    updateFeedback = { status: 'failed' };
  } finally {
    button.disabled = false;
    renderUpdateFeedback();
  }
});

$('update-copy').addEventListener('click', async () => {
  const update = data?.update;
  if (!data?.display?.checkUpdates || !update?.command) return;
  try {
    await navigator.clipboard.writeText(update.command);
    if (!data?.display?.checkUpdates || data.update?.version !== update.version) return;
    clearTimeout(updateCopyReset);
    setText('update-copy', label('Copied'));
    updateCopyReset = setTimeout(() => {
      updateCopyReset = undefined;
      setText('update-copy', label('Copy command'));
    }, 2500);
  } catch {
    if (!data?.display?.checkUpdates || data.update?.version !== update.version) return;
    const field = $('update-command');
    field.hidden = false;
    field.value = update.command;
    field.focus();
    field.select();
  }
});

$('update-dismiss').addEventListener('click', () => {
  if (data?.update) void update('/api/updates/dismiss', { version: data.update.version });
});

let outfitOptionsKey;
function renderWeeklySettings(config) {
  const mode = weeklyModeDraft?.value ?? config.weeklyQuotaSegmentMode ?? 'schedule';
  const days = weeklyDaysDraft ?? normalizeWeeklyQuotaDays(config.weeklyQuotaDays);
  weeklyModeInput.value = mode;
  weeklyDaysGroup.hidden = mode !== 'schedule';
  $('weekly-segment-count').hidden = mode !== 'custom';
  if (!editingWeeklySegments) weeklySegmentsInput.value = String(config.weeklyQuotaSegments ?? 7);
  for (const button of weeklyDaysGroup.children) {
    const selected = days.includes(Number(button.dataset.day));
    button.textContent = label(button.dataset.short).slice(0, 1);
    button.setAttribute('aria-pressed', selected);
    button.setAttribute('aria-disabled', selected && days.length === 1);
  }
  renderWorkingDaysBar({ ...config, weeklyQuotaSegmentMode: mode, weeklyQuotaDays: days });
}

function renderSettings(config) {
  const skins = data?.availableSkins?.filter(skin => skin.id !== 'default') ?? [];
  const outfit = $('pref-skin');
  const keyForOptions = JSON.stringify([language, skins]);
  if (outfitOptionsKey !== keyForOptions) {
    outfitOptionsKey = keyForOptions;
    outfit.replaceChildren(...[
      { id: 'auto', name: label('Auto · Follow Routine') },
      { id: 'default', name: label('Default') },
      ...skins
    ].map(({ id, name, names }) => {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = names?.[language] ?? name;
      return option;
    }));
  }
  for (const key of settingSwitches) $('pref-' + key).checked = config[key] === true;
  renderWeeklySettings(config);
  for (const key of settingChoices) {
    if (key !== 'edgeInset' || !editingEdgeInset) $('pref-' + key).value = String(config[key] ?? '');
  }
  const selection = config[data?.characterId === 'claude' ? 'claudeSkin' : 'skin'];
  outfit.value = selection === 'auto' || skins.some(skin => skin.id === selection) ? selection : 'default';
  $('pref-quotaRingDisplay').value = config.showQuotaRing === false ? 'hidden' : config.quotaRingDisplay ?? 'always';
  $('pref-contextRingDisplay').value = config.showContextRing === false ? 'hidden' : config.contextRingDisplay ?? 'always';
  const edgeValue = $('pref-edgeInset-value');
  if (edgeValue && !editingEdgeInset) edgeValue.textContent = (config.edgeInset ?? 0) + 'px';
  const prefPalette = config.sidebarPalette ?? 'auto';
  document.documentElement.dataset.palette = prefPalette === 'auto' ? resolveAutoPalette(data) : prefPalette;
  document.documentElement.dataset.desktopControls = String(config.showSidecarDesktopControls !== false);
  const active = data?.desktopPet?.active === true;
  const visible = active && displaySwitches.some(key => config[key]);
  const desktop = $('desktop-pet');
  desktop.setAttribute('aria-pressed', visible);
  let desktopTooltip = 'Show the desktop overlay';
  if (visible) desktopTooltip = config.showPet ? 'Hide the desktop overlay temporarily' : 'Show the desktop pet';
  desktop.title = label(desktopTooltip);
  setText('desktop-status', label('Desktop Pet'));
  $('context-card').hidden = config.showSidecarContextCard === false;
  $('context-link').setAttribute('aria-pressed', active && config.showContextRing === true);
  for (const id of ['toy-feather', 'toy-yarn']) $(id).disabled = !config.showPet;
}

const cycleButton = $('api-value-cycle-badge');
cycleButton.addEventListener('click', () => {
  if (!data) return;
  return update('/api/presentation', () => ({
    key: 'apiPeriod', value: data.display?.apiPeriod === '5h' ? 'weekly' : '5h'
  }));
});

function renderApiValue(value, cycle, cycleId, period = 'weekly', manual = false) {
  const key = JSON.stringify([value, cycle, cycleId, period, language, manual]);
  if (key === apiValueKey) return;
  apiValueKey = key;
  const count = number => Number.isFinite(number) ? number.toLocaleString(language) : '—';
  const dollars = number => {
    if (!Number.isFinite(number)) return '—';
    const format = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (number > 0 && number < 0.01) return '< $' + format.format(0.01);
    return '$' + format.format(number);
  };
  const setAmount = (id, text) => {
    const node = $(id);
    if (text.startsWith('$')) {
      const prefix = document.createElement('span');
      prefix.className = 'api-value-approx';
      prefix.textContent = '≈';
      node.replaceChildren(prefix, document.createTextNode(text));
    } else {
      node.textContent = text;
    }
  };
  const percent = number => Number.isFinite(number)
    ? new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(number)
    : null;
  const family = cycleId?.split(':')[0];
  const provider = family === 'claude' ? 'Claude / GPT' : 'Gemini';
  const duration = period === '5h' ? '5h' : 'Weekly';
  const caption = family ? quotaName(language, provider + ' · ' + duration) : label(duration);
  cycleButton.hidden = false;
  cycleButton.dataset.family = family ?? '';
  cycleButton.textContent = manual ? label(duration) : caption.replace('Claude / GPT', 'Claude/GPT');
  cycleButton.title = label('Switch API period to {period}', { period: label(period === '5h' ? 'Weekly' : '5h') });
  cycleButton.setAttribute('aria-label', caption + '. ' + cycleButton.title);
  setAmount('api-value-cost', dollars(value?.costUsd));
  setAmount('api-value-cycle-cost', dollars(cycle?.costUsd));
  const rate = percent(value?.hitRate);
  for (const [prefix, usage] of [['api-value-cache', value], ['api-value-cycle-cache', cycle]]) {
    const summary = $(prefix + '-summary');
    const priced = Number.isFinite(usage?.savingsUsd);
    const tokens = Number.isFinite(usage?.readTokens) ? contextTokenCount(usage.readTokens) : null;
    summary.dataset.saved = String(priced && usage.savingsUsd > 0);
    summary.textContent = priced ? label('Saved {amount}', { amount: dollars(usage.savingsUsd) }) : '';
    setText(prefix + '-hits', tokens ? label('{tokens} cache hit', { tokens })
      : priced ? '' : label('Cache details unavailable'));
  }
  setText('api-value-input', count(value?.uncachedTokens));
  setText('api-value-cache', count(value?.readTokens) + (rate === null ? '' : ' · ' + rate));
  $('api-value-write-label').hidden = $('api-value-writes').hidden = !value?.writeTokens;
  setText('api-value-writes', count(value?.writeTokens));
  setText('api-value-output', count(value?.outputTokens));
  setText('api-value-total', count(value?.totalTokens));
  setText('api-value-read-cost', dollars(value?.cacheReadUsd));
  setText('api-value-full-price', dollars(value?.fullInputUsd));
  const cycleSection = $('api-value-cycle-section');
  cycleSection.hidden = !cycle;
  if (cycle) {
    const pool = quotaName(language, cycle.name);
    const chats = cycle.conversations === 1 ? label('{pool} cycle · 1 chat', { pool })
      : label('{pool} cycle · {count} chats', { pool, count: count(cycle.conversations ?? 0) });
    const cycleRate = percent(cycle.hitRate);
    setText('api-value-cycle-scope', chats);
    setText('api-value-cycle-saved', dollars(cycle.savingsUsd));
    setText('api-value-cycle-cache', count(cycle.readTokens) + (cycleRate === null ? '' : ' · ' + cycleRate));
    setText('api-value-cycle-total', count(cycle.totalTokens));
    setText('api-value-cycle-full-price', dollars(cycle.fullInputUsd));
  }
  const note = value?.unpricedCalls || cycle?.unpricedCalls ? label('Some model calls have no list price') : '';
  setText('api-value-note', note);
  $('api-value-note').hidden = !note;
}

function renderContext(context) {
  const key = JSON.stringify([context?.etag ?? context, language]);
  if (key === contextKey) return;
  contextKey = key;
  const { percent, tokens, usedPct } = contextReadouts(context);
  const visual = contextModelVisual(context);
  const modelWrap = $('context-model-wrap');
  const modelIcon = $('context-model-icon');
  const modelText = context?.modelLabel ? label(context.modelLabel) : '';
  if (modelWrap) {
    modelWrap.style.setProperty('--model-ring', visual.ring);
    modelWrap.style.setProperty('--model-glow', visual.glow);
    modelWrap.dataset.modelIcon = visual.id;
    modelWrap.title = modelText;
  }
  if (modelIcon) {
    modelIcon.dataset.iconPath = visual.icon;
    modelIcon.src = visual.icon;
    void spriteUrl(visual.icon).then(url => {
      if (url && modelIcon.dataset.iconPath === visual.icon) modelIcon.src = url;
    });
  }
  $('context-model').hidden = !context?.modelLabel;
  setText('context-model', modelText);
  $('context-model').title = $('context-model').textContent;
  setText('context-percent', percent);
  setText('context-tokens', tokens);
  setText('context-cache', usedPct === null ? '—' : label('Last call cache hit {percent}% ({tokens})', {
    percent: Math.round(context.cacheHitRate ?? 0), tokens: contextTokenCount(context.cacheReadTokens)
  }));
  setText('context-capacity', usedPct === null ? '—' : context.compactionCount
    ? label('Compacted {count} · Saved {tokens}', {
      count: context.compactionCount, tokens: contextTokenCount(context.compactionSavedTokens)
    })
    : label('{tokens} free', { tokens: contextTokenCount(context.freeTokens) }));
  renderContextBreakdown(document, $('context-bar'), $('context-buckets'), context, label);
  setText('context-extensions', label('{skills} skills · {mcp} MCP', {
    skills: context?.skillsCount ?? 0, mcp: context?.mcpCount ?? 0
  }));
  $('context-tools').replaceChildren(...(context?.topTools ?? []).slice(0, 5).map(({ name, tokens }) => {
    const row = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = name;
    title.title = name;
    const value = document.createElement('strong');
    value.textContent = contextTokenCount(tokens, 1);
    value.title = tokens.toLocaleString(language);
    row.append(title, value);
    return row;
  }));
}

$('desktop-pet').addEventListener('click', () => {
  if (!data) return;
  const id = currentConversationId();
  const report = activateConversation(id);
  void update('/api/desktop-pet/toggle', report ?? { conversationId: id, activatedAt: lastActivatedAt });
});

function showNotice(text) {
  setText('notice', label(text));
  $('notice').hidden = !text;
}

let pollTimer;
let polling = false;
let pollAgain = false;
let panelIntersects = false;
let activation;
let lastActivatedAt = 0;
const panel = document.querySelector('main');

function activateConversation(id) {
  lastActivatedAt = Math.max(Date.now(), lastActivatedAt + 1);
  activation = id === undefined ? undefined : { ...conversationDetails(id), activatedAt: lastActivatedAt };
  return activation;
}

function panelIsVisible() {
  if (!panelIntersects || document.hidden || document.visibilityState === 'hidden' ||
      panel.offsetParent === null || panel.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return false;
  const { width, height } = panel.getBoundingClientRect();
  return width > 0 && height > 0;
}

function watchPanelVisibility() {
  // The implicit root clips through the host's iframe even across origins.
  // Chromium's visibility tracking also handles a host overlay or visibility:hidden.
  const tracksVisibility = 'isVisible' in IntersectionObserverEntry.prototype;
  const observer = new IntersectionObserver(([entry]) => {
    const visible = entry.isIntersecting && entry.intersectionRatio > 0 &&
      (!tracksVisibility || entry.isVisible);
    if (visible === panelIntersects) return;
    panelIntersects = visible;
    if (!visible) {
      activation = undefined;
      roleDuet.stop();
      loopBoundary.finish();
    }
    syncNeoBananaTimer();
    void poll();
  }, tracksVisibility ? { trackVisibility: true, delay: 100 } : {});
  observer.observe(panel);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) activation = undefined;
    else {
      if (document.visibilityState === 'visible' && panelIsVisible()) activateConversation(currentConversationId());
      void poll();
    }
    syncNeoBananaTimer();
  });
  window.addEventListener('focus', () => {
    if (!document.hasFocus() || !panelIsVisible()) return;
    activateConversation(currentConversationId());
    void poll();
  });
}

async function poll() {
  clearTimeout(pollTimer);
  if (polling) {
    pollAgain = true;
    return;
  }
  polling = true;
  const before = revisionOfData;
  try {
    const conversationId = currentConversationId();
    const visible = panelIsVisible();
    if (!visible || conversationId === undefined) activation = undefined;
    else if (!activation || activation.conversationId !== conversationId) activateConversation(conversationId);
    const query = conversationId === null ? '?explicitEmpty=true'
      : conversationId === undefined ? '' : '?conversationId=' + encodeURIComponent(conversationId);
    const snapshot = activation
      ? await json('/api/conversation/visible', activation)
      : await json('/api/state' + query);
    if (!pending && before === revisionOfData && conversationId === currentConversationId()) {
      render(snapshot);
      if (connectionFailed) showNotice('');
      connectionFailed = false;
    }
  } catch {
    if (!pending) {
      connectionFailed = true;
      showNotice('Reconnecting to Gemini-chan…');
      if (data) renderNeoBanana(data.neoBanana, data.display?.showNeoBananaStatus !== false);
    }
  } finally {
    polling = false;
    if (pollAgain) {
      pollAgain = false;
      void poll();
    } else {
      pollTimer = setTimeout(poll, document.hidden ? 4000 : panelIntersects ? 250 : 1000);
    }
  }
}

let revisionOfData = 0;
let connectionFailed = false;

async function quotaMutation(path, body) {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_resolve, reject) => {
      // An active plus one trailing refresh can each try both bounded CLI commands.
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Quota refresh timed out'));
      }, 125_000);
    });
    return await Promise.race([json(path, body, controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

function update(path, body, failure = 'Gemini-chan could not save the change.') {
  pending++;
  revisionOfData++;
  mutations = mutations.then(async () => {
    try {
      const payload = typeof body === 'function' ? body() : body;
      render(await (path === '/api/quota/refresh' ? quotaMutation(path, payload) : json(path, payload)));
      showNotice('');
    } catch {
      showNotice(failure);
    } finally {
      revisionOfData++;
      pending--;
    }
  });
  return mutations;
}

function makeHearts() {
  for (const [index, drift] of [-42, -3, 31].entries()) {
    const heart = document.createElement('span');
    heart.className = 'heart';
    heart.textContent = '♥';
    heart.style.setProperty('--drift', drift + 'px');
    heart.style.animationDelay = index * 55 + 'ms';
    $('hearts').append(heart);
    setTimeout(() => heart.remove(), 1000);
  }
}

function pet() {
  void sound.unlock();
  void update('/api/action', { action: 'pet' });
}

function closeActions() {
  if ($('actions').matches(':popover-open')) $('actions').hidePopover();
}

function positionActions(x, y, context) {
  const menu = $('actions');
  menu.scrollTop = 0;
  menu.style.left = Math.min(Math.max(8, x), Math.max(8, innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.min(Math.max(8, y), Math.max(8, innerHeight - menu.offsetHeight - 8)) + 'px';
  if (context) $('auto').focus();
}

$('actions').addEventListener('toggle', event => {
  if (event.newState !== 'open') return;
  if (data) void update('/api/activity', {});
  if (contextMenu) return;
  const anchor = event.source || actionsAnchor;
  const { left, right, bottom } = anchor.getBoundingClientRect();
  positionActions(anchor === $('mode') ? left : right - $('actions').offsetWidth, bottom + 5, false);
});

let contextMenu = false;
let actionsAnchor = $('actions-button');
function openContextMenu(x, y) {
  contextMenu = true;
  if (!$('actions').matches(':popover-open')) $('actions').showPopover();
  positionActions(x, y, true);
}
for (const button of [$('actions-button'), $('mode')]) {
  button.addEventListener('click', () => {
    contextMenu = false;
    actionsAnchor = button;
  });
}
$('pet').addEventListener('contextmenu', event => {
  event.preventDefault();
  const rect = $('pet').getBoundingClientRect();
  openContextMenu(event.clientX || rect.left + rect.width / 2, event.clientY || rect.top + rect.height / 2);
});
$('pet').addEventListener('keydown', event => {
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
  event.preventDefault();
  const rect = $('pet').getBoundingClientRect();
  openContextMenu(rect.left + rect.width / 2, rect.top + rect.height / 2);
});
$('pet').addEventListener('click', pet);

function selectAction(action) {
  closeActions();
  void update('/api/action', { action });
}

async function refreshQuota() {
  closeActions();
  const button = $('refresh');
  if (button.disabled) return;
  button.disabled = true;
  button.classList?.remove('spinning');
  void button.offsetWidth;
  button.classList?.add('spinning');
  try {
    await update('/api/quota/refresh', {}, 'Quota refresh could not reach Gemini-chan.');
  } finally {
    button.disabled = false;
  }
}

$('auto').addEventListener('click', () => selectAction('auto'));
$('resume-auto').addEventListener('click', () => {
  selectAction('auto');
  $('mode').focus();
});
$('context-link').addEventListener('click', () => {
  if (data?.display) void update('/api/presentation', () => ({
    key: 'showContextRing', value: !(data.desktopPet?.active && data.display.showContextRing)
  }));
});
$('settings-button').addEventListener('click', () => {
  closeActions();
  $('settings').showModal();
});
for (const key of [...settingSwitches, ...settingChoices]) {
  const control = $('pref-' + key);
  if (key === 'edgeInset') {
    control.addEventListener('input', () => {
      editingEdgeInset = true;
      const edgeValue = $('pref-edgeInset-value');
      if (edgeValue) edgeValue.textContent = control.value + 'px';
    });
    control.addEventListener('pointercancel', () => {
      editingEdgeInset = false;
      if (data?.display) renderSettings(data.display);
    });
  }
  control.addEventListener('change', () => {
    if (key === 'edgeInset') editingEdgeInset = false;
    const value = settingSwitches.includes(key) ? control.checked : key === 'scale' || key === 'edgeInset' ? Number(control.value) : control.value;
    if (key === 'sfxEnabled' && value) void sound.unlock();
    void update('/api/presentation', { key: key === 'skin' && data?.characterId === 'claude' ? 'claudeSkin' : key, value }).then(() => {
      if (data?.display) renderSettings(data.display);
      if (key === 'characterMode' && data?.display?.characterMode === value && $('settings').open) $('settings').close();
      if (key === 'sfxEnabled' && value && data?.display?.sfxEnabled) void sound.play('pet');
    });
  });
}
weeklyModeInput.addEventListener('change', () => {
  if (!data?.display) return;
  const draft = { key: 'weeklyQuotaSegmentMode', value: weeklyModeInput.value };
  weeklyModeDraft = draft;
  renderWeeklySettings(data.display);
  void update('/api/presentation', draft).then(() => {
    if (weeklyModeDraft !== draft) return;
    weeklyModeDraft = undefined;
    renderWeeklySettings(data.display);
  });
});
for (const button of weeklyDaysGroup.children) {
  button.addEventListener('click', () => toggleWeeklyDay(Number(button.dataset.day), weeklyDaysGroup.hidden));
}
function toggleWeeklyDay(day, blocked = false) {
  if (!data?.display || blocked || !Number.isInteger(day)) return;
  const days = weeklyDaysDraft ?? normalizeWeeklyQuotaDays(data.display.weeklyQuotaDays);
  if (days.length === 1 && days.includes(day)) return;
  const next = normalizeWeeklyQuotaDays(days.includes(day) ? days.filter(value => value !== day) : [...days, day]);
  weeklyDaysDraft = next;
  renderWeeklySettings(data.display);
  lastQuota = undefined;
  if (data.quota) updateQuota(data.quota, data.quotaSelection, data.display?.showSidecarDesktopControls !== false);
  void update('/api/presentation', { key: 'weeklyQuotaDays', value: next }).then(() => {
    if (weeklyDaysDraft !== next) return;
    weeklyDaysDraft = undefined;
    renderWeeklySettings(data.display);
  });
}
if (quotaModeSwitcher) {
  for (const btn of quotaModeSwitcher.children) {
    if (btn.dataset?.setMode) {
      btn.addEventListener('click', () => setQuotaMode(btn.dataset.setMode));
    }
  }
}
if (quotaWorkingDays) {
  for (const pill of quotaWorkingDays.children) {
    const day = Number(pill.dataset?.quotaDay);
    if (Number.isInteger(day)) {
      pill.addEventListener('click', () => {
        const mode = weeklyModeDraft?.value ?? data?.display?.weeklyQuotaSegmentMode ?? 'schedule';
        toggleWeeklyDay(day, mode !== 'schedule');
      });
    }
  }
}
if (quotaSettingsBtn && quotaSettingsDrawer) {
  quotaSettingsBtn.addEventListener('click', () => {
    quotaSettingsOpen = !quotaSettingsOpen;
    quotaSettingsDrawer.classList?.toggle('open', quotaSettingsOpen);
    quotaSettingsDrawer.setAttribute('aria-hidden', String(!quotaSettingsOpen));
    quotaSettingsDrawer.inert = !quotaSettingsOpen;
    quotaSettingsDrawer.toggleAttribute?.('inert', !quotaSettingsOpen);
    quotaSettingsBtn.setAttribute('aria-expanded', String(quotaSettingsOpen));
  });
}
if (quotaReserveInput) {
  quotaReserveInput.addEventListener('input', () => {
    quotaReserve = Math.min(30, Math.max(0, Math.round(Number(quotaReserveInput.value) || 0)));
    writeLocalPref('quotaReserve', quotaReserve);
    renderQuotaModeUI();
    if (data?.quota) {
      lastQuota = undefined;
      updateQuota(data.quota, data.quotaSelection, data.display?.showSidecarDesktopControls !== false);
    }
  });
}
weeklySegmentsInput.addEventListener('input', () => { editingWeeklySegments = true; });
function commitWeeklySegments() {
  if (!editingWeeklySegments) return;
  editingWeeklySegments = false;
  const value = normalizeWeeklyQuotaSegments(weeklySegmentsInput.valueAsNumber);
  weeklySegmentsInput.value = String(value);
  void update('/api/presentation', { key: 'weeklyQuotaSegments', value }).then(() => {
    if (data?.display) renderSettings(data.display);
  });
}
weeklySegmentsInput.addEventListener('change', commitWeeklySegments);
weeklySegmentsInput.addEventListener('blur', commitWeeklySegments);
weeklySegmentsInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitWeeklySegments();
  }
});
for (const [id, kind] of [['toy-feather', 'feather'], ['toy-yarn', 'yarn'], ['toy-away', null]]) {
  $(id).addEventListener('click', () => {
    closeActions();
    void update('/api/desktop-pet/toy', { kind }, 'Could not change the desktop toy.');
  });
}
$('refresh').addEventListener('click', refreshQuota);

async function start() {
  try {
    const response = await json('/api/actions');
    const { actions: catalog, quoteBooks, claudeQuotes, fallbackFrame } = response;
    claudeMenu = response.claudeMenu ?? {};
    const makePickers = books => Object.fromEntries(Object.entries(books ?? {})
      .map(([id, book]) => [id, createQuotePicker(book)]));
    pickersByCharacter = { gemini: makePickers(quoteBooks), claude: makePickers(claudeQuotes) };
    pickers = pickersByCharacter.gemini;
    for (const action of catalog) {
      actions.set(action.id, action);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'menu-button';
      button.setAttribute('aria-pressed', 'false');
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.className = 'menu-icon';
      icon.textContent = action.icon;
      const text = document.createElement('span');
      text.textContent = actionLabel(language, action);
      button.append(icon, text);
      button.addEventListener('click', () => selectAction(action.id));
      $(action.group).append(button);
      actionButtons.set(action.id, { button, text });
    }
    watchPanelVisibility();
    void spriteUrl(fallbackFrame ?? defaultIdleFrame);
    void poll();
    setInterval(tickQuotaCountdowns, 1000);
  } catch {
    showNotice('Gemini-chan could not load its actions. Reopen the panel to try again.');
  }
}

void start();
