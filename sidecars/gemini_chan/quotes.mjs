function cleanPool(pool) {
  return Array.isArray(pool)
    ? pool.filter(line => typeof line === 'string').map(line => line.trim()).filter(Boolean)
    : [];
}

function mergePool(builtIn, custom) {
  return [...new Set([...cleanPool(builtIn), ...cleanPool(custom)])];
}

export function mergeQuotes(actionIds, builtIn, custom) {
  return {
    states: Object.fromEntries(actionIds.map(id => [
      id, mergePool(builtIn.states?.[id] ?? builtIn.upcomingActions?.[id], custom?.states?.[id])
    ])),
    ...(builtIn.greetings && { greetings: builtIn.greetings }),
    ambient: mergePool(builtIn.ambient, custom?.ambient),
    ...(builtIn.pout && { pout: builtIn.pout })
  };
}

export function createQuotePicker({ states, ambient, greetings }, random = Math.random) {
  const bags = new Map();
  const last = new Map();
  const ambientKey = Symbol('ambient');

  function draw(key, pool, previous) {
    let bag = bags.get(key);
    if (!bag?.some(line => line !== previous)) {
      bag = [...pool];
      for (let index = bag.length - 1; index > 0; index--) {
        const swap = Math.floor(random() * (index + 1));
        [bag[index], bag[swap]] = [bag[swap], bag[index]];
      }
      bags.set(key, bag);
    }
    // The previous line could be at the top of a new bag or shared by two pools.
    const index = bag.findIndex(line => line !== previous);
    return index < 0 ? undefined : bag.splice(index, 1)[0];
  }

  return function pickQuote(id, allowAmbient = true) {
    const previous = last.get(id);
    const pool = states[id] ?? (id?.startsWith('greeting_') ? greetings?.[id.slice(9)] : undefined) ?? [];
    const useAmbient = id === 'idle' && allowAmbient && ambient.length > 0;
    const preferAmbient = useAmbient && random() < 0.25;
    const drawState = () => draw(id, pool, previous);
    const drawAmbient = () => draw(ambientKey, ambient, previous);
    const quote = preferAmbient
      ? drawAmbient() ?? drawState()
      : drawState() ?? (useAmbient ? drawAmbient() : undefined);
    if (quote !== undefined) last.set(id, quote);
    return quote ?? previous;
  };
}


// The original custom file shape augments English. Localized additions can
// live under languages.zh / languages['zh-TW'] / languages.ja / languages.ko without mixing languages in a bubble.
export function mergeLocalizedQuotes(actionIds, builtIn, localized, custom) {
  return {
    en: mergeQuotes(actionIds, builtIn, custom),
    ...Object.fromEntries(Object.entries(localized ?? {}).map(([language, book]) => [
      language, mergeQuotes(actionIds, book, custom?.languages?.[language])
    ]))
  };
}
