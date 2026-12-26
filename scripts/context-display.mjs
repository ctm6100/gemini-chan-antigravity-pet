const contextCategories = [
  ['messages', 'Conversation Messages'],
  ['replies', 'Agent Replies'],
  ['tools', 'Tool Calls'],
  ['system', 'System & Extensions']
];

const MODEL_VISUALS = [
  {
    id: 'gemini-4-neon-r',
    test: raw => /gemini[\s_-]*4[\s_-]*neon[\s_-]*r\b/.test(raw),
    icon: '/assets/gemini_kr.png',
    ring: 'linear-gradient(135deg, #98F5E1, #C4B5FD, #E2E8F0)',
    glow: 'rgba(152, 245, 225, 0.34)'
  },
  {
    id: 'neon',
    test: raw => /\bneon\b/.test(raw),
    icon: '/assets/gemini_neon.png',
    ring: 'linear-gradient(135deg, #60C8FF, #A5F3FC, #FDE68A, #F9A8D4)',
    glow: 'rgba(96, 200, 255, 0.34)'
  },
  {
    id: 'argon',
    test: raw => /\bargon\b/.test(raw),
    icon: '/assets/gemini_argon.png',
    ring: 'linear-gradient(135deg, #7C6CFF, #A78BFA, #60A5FA)',
    glow: 'rgba(124, 108, 255, 0.36)'
  },
  {
    id: 'carbon',
    test: raw => /\bcarbon\b/.test(raw),
    icon: '/assets/gemin_carbon.png',
    ring: 'linear-gradient(135deg, #CBD5E1, #64748B, #E2E8F0)',
    glow: 'rgba(148, 163, 184, 0.34)'
  },
  {
    id: 'hydrogen',
    test: raw => /\b(?:hydrogen|hrydogen|hrydon)\b/.test(raw),
    icon: '/assets/gemini_hrydogen.png',
    ring: 'linear-gradient(135deg, #38BDF8, #93C5FD, #F472B6)',
    glow: 'rgba(56, 189, 248, 0.34)'
  },
  {
    id: 'helium',
    test: raw => /\bhelium\b/.test(raw),
    icon: '/assets/gemini_helium.png',
    ring: 'linear-gradient(135deg, #7DD3FC, #FDE68A, #FDA4AF)',
    glow: 'rgba(125, 211, 252, 0.36)'
  },
  {
    id: 'gemini',
    test: raw => /\bgemini\b/.test(raw),
    icon: '/assets/gemini_1024.png',
    ring: 'linear-gradient(135deg, #4F8CFF, #9B6DFF, #EC6BC9)',
    glow: 'rgba(155, 109, 255, 0.35)'
  },
  {
    id: 'claude',
    test: raw => /\bclaude\b/.test(raw),
    icon: '/assets/cluade_1024.png',
    ring: 'linear-gradient(135deg, #F59E6C, #E8703A, #D95A2B)',
    glow: 'rgba(232, 112, 58, 0.36)'
  },
  {
    id: 'gpt',
    test: raw => /\b(?:gpt|openai)\b/.test(raw),
    icon: '/assets/gpt.png',
    ring: 'linear-gradient(135deg, #F8FAFC, #CBD5E1, #94A3B8)',
    glow: 'rgba(226, 232, 240, 0.34)'
  }
];

const DEFAULT_MODEL_VISUAL = {
  id: 'ds',
  icon: '/assets/ds.png',
  ring: 'linear-gradient(135deg, #3B82F6, #2563EB, #60A5FA)',
  glow: 'rgba(59, 130, 246, 0.36)'
};

export const modelAssetFiles = [...new Set([
  ...MODEL_VISUALS.map(entry => entry.icon),
  DEFAULT_MODEL_VISUAL.icon
].map(path => path.replace(/^\/assets\//, '')))];

export function contextModelVisual(context) {
  const raw = [context?.model, context?.modelLabel].filter(Boolean).join(' ').toLowerCase();
  const match = raw ? MODEL_VISUALS.find(entry => entry.test(raw)) : undefined;
  const { id, icon, ring, glow } = match ?? DEFAULT_MODEL_VISUAL;
  return { id, icon, ring, glow };
}

export function contextTokenCount(value, digits = 0) {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(digits || 1) + 'M';
  return value >= 1000 ? (value / 1000).toFixed(digits) + 'k' : String(value);
}

export function contextReadouts(context) {
  const known = context && (context.available || context.isEmpty || context.usedTokens > 0);
  const usedPct = known ? (context.usedPct ?? 0) : null;
  return {
    usedPct,
    percent: known ? usedPct.toFixed(1) + '%' : '—',
    tokens: known ? contextTokenCount(context.usedTokens, 1) + ' / ' + contextTokenCount(context.contextLimit) : '—'
  };
}

export function renderContextBreakdown(doc, bar, grid, context, localize) {
  const segments = [];
  const cells = [];
  const limit = Math.max(context?.contextLimit || 0, context?.usedTokens || 0);
  for (const [key, name] of contextCategories) {
    const { tokens = 0, pct = 0 } = context?.buckets?.[key] ?? {};
    const caption = localize(name);
    const segment = doc.createElement('span');
    segment.dataset.bucket = key;
    segment.style.flexBasis = (limit ? 100 * tokens / limit : 0) + '%';
    segment.title = localize('{category}: {tokens} tokens ({percent}%)', {
      category: caption, tokens: tokens.toLocaleString(), percent: pct.toFixed(1)
    });
    const cell = doc.createElement('span');
    cell.className = 'context-category';
    cell.dataset.bucket = key;
    cell.title = segment.title;
    const title = doc.createElement('span');
    title.textContent = caption;
    const value = doc.createElement('strong');
    value.textContent = contextTokenCount(tokens, tokens < 100_000 ? 1 : 0);
    cell.append(title, value);
    segments.push(segment);
    cells.push(cell);
  }
  bar.replaceChildren(...segments);
  grid.replaceChildren(...cells);
}
