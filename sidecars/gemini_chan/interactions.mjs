import { isWorkPhase } from '../../scripts/pose-scheduler.mjs';
import { oneShotMs } from './idle.mjs';

const workPokeWindowMs = 2400;
const idlePokeWindowMs = 6000;
export const toyCooldownMs = 3200;
export const wakeTapMs = 400;

export function createSleepTaps() {
  let firstTap = -Infinity;
  return {
    reset() { firstTap = -Infinity; },
    tap(now) {
      if (now >= firstTap && now - firstTap <= wakeTapMs) {
        this.reset();
        return true;
      }
      firstTap = now;
      return false;
    }
  };
}
const workLines = {
  coding: "Busy coding, don't poke~",
  thinking: "Shh, I'm thinking…",
  searching: 'On the trail. One sec!',
  reading: "Hang on, I'm reading…",
  wrench: "Hold still, I'm tightening a bolt!",
  sweat: 'One thing at a time~',
  holo_desk: 'Easy, paws on the keyboard!',
  holo_panels: 'Wait, I’m sorting my screens!'
};

const localizedWork = {
  zh: {
    coding: '正在写代码呢，别戳我啦～', thinking: '嘘，思路马上就接上啦。',
    searching: '找到线索了，等我一下！', reading: '等一下嘛，我正看着呢。',
    wrench: '等等，螺丝还差半圈！', sweat: '一件一件来嘛～',
    holo_desk: '等等，爪子还在键盘上！', holo_panels: '等等，我在排面板呢！'
  },
  'zh-TW': {
    coding: '正在寫程式呢，別戳我啦～', thinking: '噓，思路馬上就接上啦。',
    searching: '找到線索了，等我一下！', reading: '等一下嘛，我正看著呢。',
    wrench: '等等，螺絲還差半圈！', sweat: '一件一件來嘛～',
    holo_desk: '等等，爪子還在鍵盤上！', holo_panels: '等等，我在排面板呢！'
  },
  ja: {
    coding: 'コーディング中だよ、つつかないで〜。', thinking: 'しーっ、考え中なの。',
    searching: '手がかり見つけた！ ちょっと待ってね。', reading: '読んでるところだから、ちょっと待って〜。',
    wrench: '待って、ネジはあと半回し！', sweat: 'ひとつずつね〜。',
    holo_desk: '待って、肉球はキーボードの上！', holo_panels: 'パネルを並べてるから待ってね！'
  },
  ko: {
    coding: '지금 코딩 중이야, 찌르지 마~', thinking: '쉿, 지금 생각 중이야…',
    searching: '단서를 찾았어! 잠깐만 기다려!', reading: '잠깐만, 지금 읽고 있는 중이야…',
    wrench: '잠깐, 나사 반 바퀴만 더 조이면 돼!', sweat: '하나씩 차근차근~',
    holo_desk: '살살, 발바닥이 키보드 위에 올라가 있단 말이야!', holo_panels: '잠깐만, 화면 정리 중이야!'
  }
};

const toyReplies = {
  en: { feather: 'Ooh! Catch it!', yarn: 'Nya~!' },
  zh: { feather: '哇，抓到了！', yarn: '喵！毛线球别跑～' },
  'zh-TW': { feather: '哇，抓到了！', yarn: '喵！毛線球別跑～' },
  ja: { feather: 'やった、キャッチ！', yarn: 'にゃっ、毛糸玉まて〜！' },
  ko: { feather: '야호, 잡았다!', yarn: '냥! 털실 공 도망가지 마~' }
};

export function isWorking(state) {
  return state === 'sweat' || isWorkPhase(state);
}

export function isPetting(id) {
  return id === 'petting' || id === 'pet_nuzzle';
}

export function createPetPokes(random = Math.random) {
  let taps = [];
  let working;
  let reaction;
  let sequence = 0;

  function resolve(work, now) {
    const busy = isWorking(work);
    if (busy !== working) {
      taps = [];
      working = busy;
    }
    if (reaction?.until <= now) reaction = undefined;
    return reaction;
  }

  return {
    resolve,
    reset() {
      taps = [];
      reaction = undefined;
    },
    react(state, now, language = 'en', availableActionIds) {
      resolve(state, now);
      if (reaction?.id === 'pout_turn') return null;
      const windowMs = working ? workPokeWindowMs : idlePokeWindowMs;
      taps = taps.filter(at => now - at <= windowMs);
      taps.push(now);
      if (taps.length >= (working ? 3 : 5)) {
        taps = [];
        reaction = { id: 'pout_turn', token: 'poke:' + ++sequence, until: now + oneShotMs };
        return { id: reaction.id, reason: working ? 'work' : 'idle' };
      }
      const id = working ? 'sweat' : isPetting(reaction?.id) ? reaction.id
        : availableActionIds?.has('pet_nuzzle') && random() < 0.35 ? 'pet_nuzzle' : 'petting';
      if (reaction?.id !== id) reaction = { id, token: 'poke:' + ++sequence, until: now + oneShotMs };
      return working ? { id, text: localizedWork[language]?.[state] ?? workLines[state] } : { id };
    },
    finish(token) {
      if (!reaction || token !== reaction.token) return false;
      reaction = undefined;
      return true;
    }
  };
}

const outcomes = new Set(['done', 'proud', 'spin', 'error', 'reset_hype']);
const idlePoses = new Set(['idle', 'low_quota']);

export function createDailyGreeting(claim = () => true) {
  const greeted = new Map();
  return ({ routine, state, idleEligible, autoMode, work, recovering }) => {
    const { greetingScene: scene, greetingDateKey: key } = routine ?? {};
    if (!scene || !key || idleEligible !== true || autoMode === false || work || recovering || !idlePoses.has(state)) return null;
    const scenes = greeted.get(key) ?? new Set();
    if (scenes.has(scene) || !claim(key, scene)) return null;
    scenes.add(scene);
    greeted.set(key, scenes);
    if (greeted.size > 2) greeted.delete(greeted.keys().next().value);
    return { id: 'greeting_' + scene };
  };
}

// Keep conversation history separate while sharing the surface's daily greeting limit.
export function createConversationBubbles(claimGreeting) {
  const greet = createDailyGreeting(claimGreeting);
  const recent = new Map();
  return id => {
    const bubbles = recent.get(id) ?? { nextEvent: createEventBubbles(Math.random, greet), readyAt: -Infinity };
    recent.delete(id);
    recent.set(id, bubbles);
    if (recent.size > 16) recent.delete(recent.keys().next().value);
    return bubbles;
  };
}

export function createEventBubbles(random = Math.random, greet = createDailyGreeting()) {
  let prior;
  let priorTurn;
  let lastOutcome;
  const seenEvents = new Map();
  let low = false;
  let lastAlert;
  let previousQuotaTier;
  let lastQuotaAt = -Infinity;
  let idleAt;
  let nextIdle;
  let pending = [];
  return ({
    state, eventId, turnId, bubbleEvents = [], quotaAlert, quotaLow, quotaLabel, quotaTier, availableActionIds,
    activityAt, idleEligible = true, routine, autoMode, work, recovering
  }, now, quiet = true, { enabled = true, ready = true } = {}) => {
    const enqueue = quote => { if (enabled) pending.push({ quote, at: now }); };
    for (const [key, until] of seenEvents) if (until <= now) seenEvents.delete(key);
    for (const event of bubbleEvents) {
      if (event.until <= now || seenEvents.has(event.eventId)) continue;
      if (!event.turnId || event.turnId !== priorTurn) enqueue({ id: event.id });
      if (event.turnId) priorTurn = event.turnId;
      seenEvents.set(event.eventId, event.until);
    }
    if (outcomes.has(state) && !bubbleEvents.some(event => event.id === state && event.until > now)) {
      const key = state === 'reset_hype' ? undefined : eventId;
      if (key ? key !== lastOutcome : prior !== state) {
        enqueue({ id: state });
        if (key) lastOutcome = key;
      }
    }
    if (isWorking(state) && (turnId ? turnId !== priorTurn : !isWorking(prior))) {
      enqueue({ id: state });
      if (turnId) priorTurn = turnId;
    }
    prior = state;

    const lowWarning = quotaLow && !low;
    low = quotaLow;
    if (quotaAlert && (quotaAlert !== lastAlert || now - lastQuotaAt >= 30_000)) {
      enqueue({ text: quotaAlert, id: 'low_quota' });
      lastAlert = quotaAlert;
      lastQuotaAt = now;
    } else if (lowWarning) enqueue({ id: 'low_quota', ...(quotaLabel && { prefix: quotaLabel }) });
    if (previousQuotaTier === 'normal' && quotaTier === 'half' && availableActionIds?.has('quota_half')) {
      enqueue({ id: 'quota_half', ...(quotaLabel && { prefix: quotaLabel }) });
    }
    previousQuotaTier = quotaTier;
    if (quotaLow === false) lastAlert = undefined;

    if (!enabled || !idleEligible || !idlePoses.has(state)) nextIdle = undefined;
    else if (nextIdle === undefined || idleAt !== activityAt) {
      idleAt = activityAt;
      nextIdle = now + (quiet ? 90_000 : 45_000) * (1 + random() * 2 / 3);
    } else if (now >= nextIdle && !pending.length) {
      enqueue({ id: 'idle', ambient: true });
      nextIdle = undefined;
    }
    if (!enabled) pending = [];
    else pending = pending.filter(item => now - item.at < 12_000);
    if (ready && enabled) {
      const greeting = !pending.length && greet({ routine, state, idleEligible, autoMode, work, recovering });
      return greeting || pending.shift()?.quote || null;
    }
    return null;
  };
}

export const toyKinds = ['feather', 'yarn'];

export function createToyPlay(random = Math.random) {
  let kind = null;
  let action = null;
  let until = 0;
  let nextPlay = 0;
  let nextQuote = 0;
  let burst = 0;
  let lastAction;
  return {
    get kind() { return kind; },
    get burst() { return burst; },
    get playbackToken() { return action ? 'toy:' + burst : undefined; },
    select(value) {
      if (value === kind || (value !== null && !toyKinds.includes(value))) return;
      kind = value;
      action = null;
      until = 0;
      nextPlay = 0;
    },
    approach(state, now, manual = false, language = 'en') {
      if (!kind || state !== 'idle') return null;
      const reply = (toyReplies[language] ?? toyReplies.en)[kind];
      if (now < nextPlay || action && now < until) return null;
      const pool = kind === 'feather' ? ['spin', 'magic', 'running', 'proud'] : ['running', 'spin'];
      const choices = pool.filter(id => id !== lastAction);
      action = choices[Math.floor(random() * choices.length)];
      lastAction = action;
      until = now + oneShotMs;
      nextPlay = now + (kind === 'feather' ? toyCooldownMs : 6800);
      burst++;
      const text = manual || now >= nextQuote ? reply : '';
      if (text) nextQuote = now + 24_000;
      return { action, text };
    },
    finish(token, now) {
      if (token === undefined || token !== this.playbackToken) return false;
      nextPlay = Math.max(nextPlay, now + toyCooldownMs);
      action = null;
      return true;
    },
    resolve(state, now) {
      if (state !== 'idle' || now >= until) action = null;
      return action;
    }
  };
}
