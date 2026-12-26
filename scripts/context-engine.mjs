import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { transcriptFiles, mergeSteps } from './transcripts.mjs';
import { summarizeApiValue } from './api-value.mjs';

const fallbackLimit = 512_000;
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 128 && !/[^\w-]/.test(id);
const tokens = value => Number.isSafeInteger(value) && value > 0 ? value : 0;
const prompt = step => tokens(step.input_tokens) + tokens(step.cache_read_tokens);
const ratio = (part, total) => total ? part / total * 100 : 0;
const bucketNames = ['messages', 'replies', 'tools', 'system'];

function stat(path) {
  try { return statSync(path, { throwIfNoEntry: false }); } catch { return undefined; }
}

function entries(path) {
  try { return readdirSync(path, { withFileTypes: true }); } catch { return []; }
}

export function findHostAppDataDir(dataDir = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
  if (typeof dataDir !== 'string' || !dataDir) return;
  for (let path = resolve(dataDir); ; path = dirname(path)) {
    if (stat(join(path, 'brain'))?.isDirectory()) return path;
    // The host can start a sidecar or hook before it creates its first brain folder.
    if (basename(path) === 'sidecar_data' || basename(path) === 'brain') return dirname(path);
    if (path === dirname(path)) return;
  }
}

export function resolveHookAppDataDir(payload, env = process.env) {
  for (const candidate of [payload?.transcriptPath, payload?.artifactDirectoryPath]) {
    const found = typeof candidate === 'string' && isAbsolute(candidate) && findHostAppDataDir(candidate);
    if (found) return found;
  }
  const id = payload?.conversationId ?? payload?.conversation_id;
  if (env?.ANTIGRAVITY_CONVERSATION_ID && id && env.ANTIGRAVITY_CONVERSATION_ID !== id) return null;
  for (const candidate of [env?.ANTIGRAVITY_APP_DATA_DIR, env?.ANTIGRAVITY_EXECUTABLE_DATA_DIR]) {
    const found = typeof candidate === 'string' && isAbsolute(candidate) && findHostAppDataDir(candidate);
    if (found) return found;
  }
  return typeof env?.ANTIGRAVITY_APP_DATA_DIR === 'string' && isAbsolute(env.ANTIGRAVITY_APP_DATA_DIR)
    ? resolve(env.ANTIGRAVITY_APP_DATA_DIR) : null;
}

export function findAppDataDirs({ dataDir = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR, home = homedir() } = {}) {
  const host = findHostAppDataDir(dataDir);
  if (host && stat(join(host, 'brain'))?.isDirectory()) return [host];
  const root = join(home, '.gemini');
  return entries(root).map(entry => join(root, entry.name))
    .filter(path => stat(join(path, 'brain'))?.isDirectory()).sort();
}

function compactTokens(value, precise = false) {
  if (value >= 1_000_000) return Number((value / 1_000_000).toFixed(1)) + 'M';
  if (value < 1_000) return String(value);
  const thousands = value / 1000;
  return Number(thousands.toFixed(precise || thousands < 99.95 ? 1 : 0)) + 'k';
}

function estimateText(text) {
  if (typeof text !== 'string' || !text.length) return 0;
  const sample = text.slice(0, 2000);
  const punctuation = sample.match(/[{}\[\]:"<>\\]/g)?.length ?? 0;
  return Math.ceil(text.length / (punctuation / sample.length > 0.08 ? 3.45 : 3.85));
}

function estimateStep(step) {
  return 6 + estimateText(step.content) + (Array.isArray(step.media) ? step.media.length * 258 : 0);
}

export function parseSteps(text) {
  const steps = [];
  for (const line of text.split('\n')) {
    try {
      const step = JSON.parse(line);
      if (typeof step?.type === 'string') steps.push(step);
    } catch { /* The last line can be incomplete while the host is writing. */ }
  }
  return steps;
}

function fingerprint(info) {
  return info ? `${info.mtimeMs}:${info.size}` : '';
}

export function modelSlug(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase()
    .replace(/\s*\(([^)]*)\)$/, '-$1').replace(/\s+/g, '-')
    .replace(/^claude-(\d+(?:\.\d+)?)-(sonnet|opus|haiku)/, 'claude-$2-$1')
    .replace(/^(claude-\w+-\d+)\./, '$1-') : '';
}

function modelLabel(model) {
  if (!model) return 'Default model';
  if (model === 'gemini-pro-orchestrator') return 'Orchestrator (Carbon)';
  if (model === 'gemini-pro-orchestrator-argon') return 'Orchestrator (Argon)';
  return model.replace(/-(?:minimal|(?:extra-|x)?(?:low|high)|medium|max|tiered|none)$/, '')
    .replace(/^(claude-\w+-\d+)-(\d+)/, '$1.$2').split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

function selectedModel(text) {
  const selected = text.match(/last_selected_agent_model\s*:\s*"?([\w.-]+)/)?.[1] ?? '';
  const placeholder = selected.match(/^MODEL_PLACEHOLDER_M(\d+)$/);
  if (placeholder) return modelIds[1000 + Number(placeholder[1])] ?? '';
  const legacy = selected.match(/^MODEL_(?:GOOGLE|OPENAI)?_?(GEMINI_2_5_(?:FLASH|PRO)|GPT_OSS_120B_MEDIUM|CLAUDE_4_5_HAIKU)$/);
  if (legacy) return modelSlug(legacy[1].toLowerCase().replace('2_5', '2.5').replace('4_5', '4.5').replaceAll('_', '-'));
  return /^(?:gemini|claude|gpt)-/i.test(selected) ? modelSlug(selected) : '';
}

// Model enumeration and protobuf field numbers follow the reference Context Panel.
const modelIds = {
  246: 'gemini-2.5-pro',
  312: 'gemini-2.5-flash',
  313: 'gemini-2.5-flash-thinking',
  329: 'gemini-2.5-flash-thinking',
  330: 'gemini-2.5-flash-lite',
  281: 'claude-sonnet-4',
  282: 'claude-sonnet-4',
  290: 'claude-opus-4',
  291: 'claude-opus-4',
  333: 'claude-sonnet-4-5',
  334: 'claude-sonnet-4-5',
  340: 'claude-haiku-4-5',
  341: 'claude-haiku-4-5',
  342: 'gpt-oss-120b-medium',
  1016: 'gemini-3.1-pro',
  1018: 'gemini-3-flash-preview',
  1020: 'gemini-3.5-flash-medium',
  1021: 'gemini-3.1-flash-image',
  1026: 'claude-opus-4-6',
  1035: 'claude-sonnet-4-6',
  1036: 'gemini-3.1-pro',
  1037: 'gemini-3.1-pro',
  1047: 'gemini-3-flash-preview',
  1050: 'gemini-3.1-flash-lite',
  1071: 'gemini-3.6-flash-high',
  1072: 'gemini-3.6-flash-medium',
  1073: 'gemini-3.6-flash-low',
  1084: 'gemini-3-flash-preview',
  1132: 'gemini-3.5-flash-high',
  1133: 'gemini-3.5-flash-high',
  1187: 'gemini-3.5-flash-extra-low',
  1196: 'gemini-3.6-flash',
  1266: 'gemini-3.6-flash',
  1298: 'gemini-3.7-flash-high',
  1299: 'gemini-3.7-flash-medium',
  1300: 'gemini-3.7-flash-low',
  1301: 'gemini-3.7-flash-tiered',
  1318: 'gemini-3.8-flash-high',
  1319: 'gemini-3.8-flash-medium',
  1320: 'gemini-3.8-flash-low',
  1322: 'gemini-3.8-flash-tiered',
  1400: 'claude-opus-5-5-low',
  1401: 'claude-opus-5-5-medium',
  1402: 'claude-opus-5-5-high',
  1403: 'claude-sonnet-5-5-low',
  1404: 'claude-sonnet-5-5-medium',
  1405: 'claude-sonnet-5-5-high',
  1417: 'gemini-4-argon-high',
  1418: 'gemini-4-argon-medium',
  1419: 'gemini-4-argon-low',
  1427: 'gemini-4-carbon-high',
  1437: 'gemini-4-carbon-medium',
  1438: 'gemini-4-carbon-low',
  1525: 'gemini-4-hydrogen-high',
  1526: 'gemini-4-hydrogen-medium',
  1527: 'gemini-4-hydrogen-low',
  1528: 'gemini-4-hydrogen-xhigh',
  1533: 'gemini-4-neon-medium',
  1537: 'gemini-4-neon-high',
  1667: 'gemini-pro-orchestrator',
  1669: 'gemini-flash-worker-agy',
  1681: 'gemini-pro-orchestrator-argon',
};

// Decode just the varint and length-delimited fields used by host metadata.
function protoFields(bytes) {
  const fields = new Map();
  if (!(bytes instanceof Uint8Array)) return fields;
  let offset = 0;
  function varint() {
    let value = 0n;
    for (let shift = 0n; shift < 70n && offset < bytes.length; shift += 7n) {
      const byte = bytes[offset++];
      value |= BigInt(byte & 0x7f) << shift;
      if (!(byte & 0x80)) return Number(value);
    }
    throw new Error('Invalid protobuf varint');
  }
  try {
    while (offset < bytes.length) {
      const tag = varint();
      const field = Math.floor(tag / 8);
      const wire = tag % 8;
      if (!field) break;
      if (wire === 0) {
        const value = varint();
        if (!fields.has(field)) fields.set(field, value);
        continue;
      }
      const size = wire === 2 ? varint() : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (size < 0 || size > bytes.length - offset) break;
      if (wire === 2 && !fields.has(field)) fields.set(field, bytes.subarray(offset, offset + size));
      offset += size;
    }
  } catch { /* A malformed row may still contain usable fields. */ }
  return fields;
}

const nested = (fields, field) => protoFields(fields.get(field));
const decoder = new TextDecoder();
const modelName = (fields, field) => {
  const value = fields.get(field);
  return value instanceof Uint8Array ? modelSlug(decoder.decode(value)) : '';
};

function metadataModel(bytes, isStep) {
  const root = protoFields(bytes);
  const data = isStep ? root : nested(root, 1);
  const model = isStep ? nested(data, 24) : data;
  const names = [modelName(model, isStep ? 12 : 19), modelName(model, isStep ? 8 : 21)];
  return names.find(name => /^(?:gemini-|claude-|gpt-)/.test(name) &&
    !/^gemini-(?:3-flash-(?:agent(?:-[ab])?|[ab])|4-argon-[bf]|3\.8-flash-n)$/.test(name))
    || modelIds[model.get(isStep ? 1 : 3)] || modelIds[nested(data, isStep ? 9 : 4).get(1)]
    || names.find(name => /^(?:gemini-|claude-|gpt-)/.test(name));
}

function readDatabase(path) {
  let db;
  try {
    const sqlite = process.getBuiltinModule?.('node:sqlite');
    const Database = sqlite?.DatabaseSync ?? sqlite?.Database;
    if (!Database) return {};
    db = new Database(path, { readOnly: true });
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name));
    const models = [];
    if (tables.has('steps')) {
      const rows = db.prepare('SELECT metadata FROM steps WHERE metadata IS NOT NULL ORDER BY idx DESC LIMIT 8').all();
      models.push(...rows.map(row => metadataModel(row.metadata, true)));
    }
    if (tables.has('gen_metadata')) {
      const rows = db.prepare('SELECT data FROM gen_metadata ORDER BY rowid DESC LIMIT 5').all();
      models.push(...rows.map(row => metadataModel(row.data, false)));
    }
    let limit = 0;
    if (tables.has('executor_metadata')) {
      const row = db.prepare('SELECT data FROM executor_metadata ORDER BY rowid DESC LIMIT 1').get();
      limit = tokens(nested(nested(protoFields(row?.data), 10), 2).get(5));
    }
    return { model: models.find(name => name && name !== 'gemini-flash-worker-agy') || models.find(Boolean), limit };
  } catch {
    // Retry even if the file signature stays the same after a lock is released.
    return { retry: true };
  } finally {
    try { db?.close(); } catch {}
  }
}

function customizationCounts(appData, home) {
  const config = join(home, '.gemini', 'config');
  const skills = new Set();
  const plugins = join(config, 'plugins');
  const pluginRoots = entries(plugins).map(entry => join(plugins, entry.name, 'skills'));
  for (const root of [join(config, 'skills'), join(appData, 'builtin', 'skills'), ...pluginRoots]) {
    for (const entry of entries(root)) {
      if (stat(join(root, entry.name, 'SKILL.md'))?.isFile()) skills.add(entry.name);
    }
  }
  let configured = {};
  try {
    configured = JSON.parse(readFileSync(join(config, 'mcp_config.json'), 'utf8'))?.mcpServers ?? {};
  } catch {}
  const mcp = new Set([...entries(join(appData, 'mcp')).filter(entry => entry.isDirectory()).map(entry => entry.name),
    ...Object.keys(configured)]);
  return { skillsCount: skills.size, mcpCount: [...mcp].filter(name => configured[name]?.disabled !== true).length };
}

const heuristicKeys = ['messages', 'tools', 'system'];
const maxExtraHeuristicRatio = 0.6;
const maxExtraMediaTokens = 4_000;
const calibrationUncertaintyLimit = 4_000;
const maxModelOffset = 60_000;

const emptyRawPart = () => ({
  est: { messages: 0, tools: 0, system: 0 },
  media: { messages: 0, tools: 0, system: 0 },
  ledger: { replies: 0, tools: 0, system: 0 },
  toolTokens: new Map()
});

const cloneRawPart = part => ({
  est: { ...part.est },
  media: { ...part.media },
  ledger: { ...part.ledger },
  toolTokens: new Map(part.toolTokens)
});

const rawPartEstSum = part => part.est.messages + part.est.tools + part.est.system;
const rawPartMediaSum = part => part.media.messages + part.media.tools + part.media.system;
const rawPartLedgerSum = part => part.ledger.replies + part.ledger.tools + part.ledger.system;
const rawPartSum = part => rawPartEstSum(part) + rawPartLedgerSum(part);

function mergeRawPartInto(dst, src) {
  for (const key of heuristicKeys) {
    dst.est[key] += src.est[key];
    dst.media[key] += src.media[key];
  }
  dst.ledger.replies += src.ledger.replies;
  dst.ledger.tools += src.ledger.tools;
  dst.ledger.system += src.ledger.system;
  for (const [name, count] of src.toolTokens) {
    if (count > 0) dst.toolTokens.set(name, (dst.toolTokens.get(name) ?? 0) + count);
  }
}

function addToolToPart(part, name, count, kind, mediaCount = 0) {
  if (kind === 'est') {
    part.est.tools += count;
    if (mediaCount > 0) part.media.tools += mediaCount;
  } else {
    part.ledger.tools += count;
  }
  if (name && count > 0) part.toolTokens.set(name, (part.toolTokens.get(name) ?? 0) + count);
}

function apportion(keys, weights, target) {
  const out = {};
  for (const key of keys) out[key] = 0;
  const safeTarget = Math.max(0, Math.floor(target));
  if (!safeTarget || !keys.length) return out;

  let total = 0;
  const nonNegWeights = keys.map(key => {
    const w = weights[key] > 0 ? Math.floor(weights[key]) : 0;
    total += w;
    return w;
  });
  if (total === 0) {
    out[keys[keys.length - 1]] = safeTarget;
    return out;
  }

  const remainders = [];
  let assigned = 0;
  for (let i = 0; i < keys.length; i += 1) {
    const num = nonNegWeights[i] * safeTarget;
    const quotient = Math.floor(num / total);
    out[keys[i]] = quotient;
    assigned += quotient;
    remainders.push({ key: keys[i], index: i, rem: num % total });
  }
  const leftover = safeTarget - assigned;
  if (leftover > 0) {
    remainders.sort((a, b) => b.rem - a.rem || a.index - b.index);
    for (let i = 0; i < leftover; i += 1) out[remainders[i].key] += 1;
  }
  return out;
}

function scaleToolMap(toolTokens, oldTools, newTools) {
  const scaled = new Map();
  const safeOld = Math.floor(oldTools);
  const safeNew = Math.floor(newTools);
  if (safeOld <= 0 || safeNew <= 0) return scaled;
  for (const [name, count] of toolTokens) {
    if (count <= 0) continue;
    const value = Math.floor(Math.floor(count) * safeNew / safeOld);
    if (value > 0) scaled.set(name, value);
  }
  return scaled;
}

function scaleRawPartInPlace(part, target, { clearMedia }) {
  const safeTarget = Math.max(0, Math.floor(target));
  const current = rawPartSum(part);
  const oldTools = part.est.tools + part.ledger.tools;

  if (clearMedia) {
    part.media = { messages: 0, tools: 0, system: 0 };
  } else if (current > 0) {
    for (const key of heuristicKeys) {
      if (part.media[key] > 0) {
        part.media[key] = Math.floor(part.media[key] * safeTarget / current);
      }
    }
  } else {
    part.media = { messages: 0, tools: 0, system: 0 };
  }

  const scaled = apportion(
    ['estMessages', 'estTools', 'estSystem', 'ledgerReplies', 'ledgerTools', 'ledgerSystem'],
    {
      estMessages: part.est.messages,
      estTools: part.est.tools,
      estSystem: part.est.system,
      ledgerReplies: part.ledger.replies,
      ledgerTools: part.ledger.tools,
      ledgerSystem: part.ledger.system
    },
    safeTarget
  );
  part.est.messages = scaled.estMessages;
  part.est.tools = scaled.estTools;
  part.est.system = scaled.estSystem;
  part.ledger.replies = scaled.ledgerReplies;
  part.ledger.tools = scaled.ledgerTools;
  part.ledger.system = scaled.ledgerSystem;
  part.toolTokens = scaleToolMap(part.toolTokens, oldTools, part.est.tools + part.ledger.tools);
}

function projectWindow(baseSystem, win, target) {
  const safeBase = Math.max(0, Math.floor(baseSystem));
  const safeTarget = Math.max(0, Math.floor(target));
  const rawTools = win.est.tools + win.ledger.tools;
  const rawTotal = safeBase + rawPartSum(win);

  let buckets;
  if (safeTarget <= rawTotal) {
    const reserve = Math.min(safeBase, Math.floor(safeTarget * 0.85));
    const budget = safeTarget - reserve;
    buckets = apportion(
      ['messages', 'replies', 'tools', 'system'],
      {
        messages: win.est.messages,
        replies: win.ledger.replies,
        tools: rawTools,
        system: (safeBase - reserve) + win.ledger.system + win.est.system
      },
      budget
    );
    buckets.system += reserve;
  } else {
    buckets = {
      messages: win.est.messages,
      replies: win.ledger.replies,
      tools: rawTools,
      system: safeBase + win.ledger.system + win.est.system
    };
    const surplus = safeTarget - rawTotal;
    const estSum = rawPartEstSum(win);
    const stage1 = estSum > 0 ? Math.min(surplus, Math.floor(estSum * maxExtraHeuristicRatio)) : 0;
    if (stage1 > 0) {
      const add1 = apportion(heuristicKeys, win.est, stage1);
      buckets.messages += add1.messages;
      buckets.tools += add1.tools;
      buckets.system += add1.system;
    }
    const mediaSum = rawPartMediaSum(win);
    const remAfter1 = surplus - stage1;
    const stage2 = mediaSum > 0 && remAfter1 > 0 ? Math.min(remAfter1, mediaSum * maxExtraMediaTokens) : 0;
    if (stage2 > 0) {
      const add2 = apportion(heuristicKeys, win.media, stage2);
      buckets.messages += add2.messages;
      buckets.tools += add2.tools;
      buckets.system += add2.system;
    }
    buckets.system += remAfter1 - stage2;
  }

  return {
    buckets,
    toolTokens: scaleToolMap(win.toolTokens, rawTools, buckets.tools)
  };
}

function summarize(steps, { id = null, known = true, database = {}, selected = '', updatedAt = 0, counts = {} } = {}) {
  let win = emptyRawPart();
  let tail = emptyRawPart();
  let calls = [];
  let firstPrompt = 0;
  let anchorBase = 0;
  let activePrompt = 0;
  let latest;
  let lastKnownModel = '';
  let lastVisibleOutEst = 0;
  const modelOffsets = new Map();
  let pendingCheckpoint;
  let preCheckpoint;
  let compactionCount = 0;
  let compactionSavedTokens = 0;
  let sessionInput = 0;
  let sessionCache = 0;

  const baseForModel = m => {
    const minBase = Math.min(anchorBase, Math.max(4_000, Math.floor(anchorBase * 0.35)));
    const offset = m ? (modelOffsets.get(m)?.offset ?? 0) : 0;
    return Math.max(minBase, anchorBase + offset);
  };
  const activeBaseSystem = () => baseForModel(lastKnownModel);
  const clampAnchorForCap = (m, cap) => {
    const safeCap = Math.max(0, Math.floor(cap));
    if (baseForModel(m) <= safeCap) return;
    const offset = m ? (modelOffsets.get(m)?.offset ?? 0) : 0;
    if (offset >= 0) {
      anchorBase = Math.min(anchorBase, Math.max(0, safeCap - offset));
    } else {
      anchorBase = Math.max(0, Math.min(anchorBase, safeCap - offset));
      if (baseForModel(m) > safeCap) {
        anchorBase = Math.min(anchorBase, safeCap < 4_000 ? safeCap : Math.floor(safeCap / 0.35));
      }
    }
  };
  const currentUsed = () =>
    activePrompt > 0
      ? activePrompt + rawPartSum(tail)
      : (firstPrompt > 0 || compactionCount > 0 ? activeBaseSystem() : 0) + rawPartSum(win) + rawPartSum(tail);

  for (const step of steps) {
    if (step.type === 'CHECKPOINT') {
      const usedBefore = currentUsed();
      if (pendingCheckpoint !== undefined) {
        compactionSavedTokens += Math.max(0, pendingCheckpoint - usedBefore);
      }
      pendingCheckpoint = prompt(step) || usedBefore;
      compactionCount++;
      preCheckpoint = cloneRawPart(win);
      mergeRawPartInto(preCheckpoint, tail);
      win = emptyRawPart();
      tail = emptyRawPart();
      activePrompt = 0;
      calls = [];
      if (!firstPrompt) anchorBase = 10_000;
      const exactSummary = tokens(step.output_tokens);
      if (exactSummary > 0) tail.ledger.system = exactSummary;
      else tail.est.system = estimateStep(step);
      continue;
    }

    if (step.type === 'PLANNER_RESPONSE') {
      const toolCalls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
      const input = prompt(step);
      // A planner row can be present before the host records its accounting.
      if (!input) {
        if (toolCalls.length) calls = toolCalls.map(call => call?.name);
        continue;
      }

      const curModel = modelSlug(step.model);
      if (pendingCheckpoint !== undefined) {
        // Skip offset calibration on the first PLANNER_RESPONSE after a CHECKPOINT.
        compactionSavedTokens += Math.max(0, pendingCheckpoint - input);
        pendingCheckpoint = undefined;
        if (!firstPrompt) firstPrompt = input;
        const effectiveModel = curModel || lastKnownModel;
        const tailSum = rawPartSum(tail);
        clampAnchorForCap(
          effectiveModel,
          tailSum <= input ? input - tailSum : Math.floor(input * 0.85)
        );
        const curBase = baseForModel(effectiveModel);
        const retained = Math.max(0, input - curBase - tailSum);
        if (preCheckpoint) {
          const keep = Math.min(retained, rawPartSum(preCheckpoint));
          if (keep > 0) {
            scaleRawPartInPlace(preCheckpoint, keep, { clearMedia: true });
            mergeRawPartInto(win, preCheckpoint);
          }
        }
        preCheckpoint = undefined;
        mergeRawPartInto(win, tail);
        tail = emptyRawPart();
        if (curModel) {
          if (!modelOffsets.size) modelOffsets.set(curModel, { offset: 0, uncertainty: 0 });
          lastKnownModel = curModel;
        }
      } else if (!firstPrompt) {
        firstPrompt = input;
        mergeRawPartInto(win, tail);
        tail = emptyRawPart();
        const cap = Math.floor(input * 0.85);
        if (rawPartSum(win) > cap) scaleRawPartInPlace(win, cap, { clearMedia: false });
        anchorBase = input - rawPartSum(win);
        if (curModel) {
          modelOffsets.set(curModel, { offset: 0, uncertainty: 0 });
          lastKnownModel = curModel;
        }
      } else if (latest) {
        const prevPrompt = prompt(latest);
        const drop = prevPrompt - input;
        const modelChanged = Boolean(lastKnownModel && curModel && lastKnownModel !== curModel);
        const sameModel = Boolean(lastKnownModel && curModel && lastKnownModel === curModel);
        const prevEntry = lastKnownModel ? modelOffsets.get(lastKnownModel) : undefined;
        const curEntry = curModel ? modelOffsets.get(curModel) : undefined;
        const bothCalibrated = Boolean(
          prevEntry && prevEntry.uncertainty <= calibrationUncertaintyLimit &&
          curEntry && curEntry.uncertainty <= calibrationUncertaintyLimit
        );

        let isCompaction = false;
        let savedDelta = 0;
        // Compare dynamic prompt delta only once both models have calibrated base offsets.
        if (modelChanged && bothCalibrated) {
          const prevBase = baseForModel(lastKnownModel);
          const curBase = baseForModel(curModel);
          const prevDyn = Math.max(0, prevPrompt - prevBase);
          const effectivePrevDyn = prevDyn > 0 ? prevDyn : prevPrompt;
          const dynDrop = (prevPrompt - prevBase) - (input - curBase);
          if (dynDrop >= Math.max(15_000, effectivePrevDyn * 0.5)) {
            isCompaction = true;
            savedDelta = dynDrop;
          }
        } else {
          const dropThreshold = modelChanged
            ? Math.max(60_000, prevPrompt * 0.55)
            : sameModel
              ? Math.max(25_000, prevPrompt * 0.35)
              : Math.max(45_000, prevPrompt * 0.45);
          if (drop >= dropThreshold) {
            isCompaction = true;
            savedDelta = drop;
          }
        }

        if (isCompaction) {
          compactionCount++;
          compactionSavedTokens += Math.max(0, savedDelta);
          mergeRawPartInto(win, tail);
          tail = emptyRawPart();
          const effectiveModel = curModel || lastKnownModel;
          const cap = rawPartSum(win) > 0 ? Math.floor(input * 0.85) : input;
          clampAnchorForCap(effectiveModel, cap);
          const curBase = baseForModel(effectiveModel);
          scaleRawPartInPlace(win, Math.max(0, input - curBase), { clearMedia: true });
          if (curModel) lastKnownModel = curModel;
        } else {
          if (curModel && !modelOffsets.size) {
            modelOffsets.set(curModel, { offset: 0, uncertainty: 0 });
          } else if (modelChanged) {
            const tailLedger = rawPartLedgerSum(tail);
            const tailEst = rawPartEstSum(tail);
            const tailMedia = rawPartMediaSum(tail);
            const thoughtUncertainty = Math.max(
              0,
              tokens(latest.output_tokens) - Math.ceil(lastVisibleOutEst * 1.6)
            );
            const diff = input - (prevPrompt + tailLedger + Math.round(tailEst * 1.25));
            const stepUncertainty = Math.max(
              1,
              Math.ceil(tailEst * 0.6) + tailMedia * maxExtraMediaTokens + thoughtUncertainty
            );
            const clampOffset = (off, modelPrompt) =>
              Math.max(-maxModelOffset, Math.min(Math.min(maxModelOffset, modelPrompt - anchorBase), off));

            if (prevEntry && (!curEntry || prevEntry.uncertainty + stepUncertainty < curEntry.uncertainty)) {
              modelOffsets.set(curModel, {
                offset: clampOffset(prevEntry.offset + diff, input),
                uncertainty: prevEntry.uncertainty + stepUncertainty
              });
            }
            const refreshedCur = modelOffsets.get(curModel);
            const refreshedPrev = modelOffsets.get(lastKnownModel);
            if (refreshedCur && (!refreshedPrev || refreshedCur.uncertainty + stepUncertainty < refreshedPrev.uncertainty)) {
              modelOffsets.set(lastKnownModel, {
                offset: clampOffset(refreshedCur.offset - diff, prevPrompt),
                uncertainty: refreshedCur.uncertainty + stepUncertainty
              });
            }
          }
          mergeRawPartInto(win, tail);
          tail = emptyRawPart();
          if (curModel) lastKnownModel = curModel;
        }
      }

      activePrompt = input;
      latest = step;
      sessionInput += input;
      sessionCache += tokens(step.cache_read_tokens);

      calls = toolCalls.map(call => call?.name);
      const weights = toolCalls.map(call => estimateText(JSON.stringify(call)));
      const toolWeightSum = weights.reduce((a, b) => a + b, 0);
      const contentWeight = estimateText(step.content);
      const totalWeight = toolWeightSum + contentWeight + estimateText(step.thinking);
      const output = tokens(step.output_tokens);
      let toolOutput = 0;
      for (const [index, weight] of weights.entries()) {
        const allocation = weight && totalWeight ? Math.floor(output * weight / totalWeight) : 0;
        addToolToPart(tail, calls[index], allocation, 'ledger');
        toolOutput += allocation;
      }
      tail.ledger.replies += output - toolOutput;
      lastVisibleOutEst = toolWeightSum + contentWeight;
      continue;
    }

    const estimate = estimateStep(step);
    const mediaCount = Array.isArray(step.media) ? step.media.length : 0;
    if (step.type === 'USER_INPUT') {
      tail.est.messages += estimate;
      tail.media.messages += mediaCount;
    } else if (step.source === 'SYSTEM' || step.type === 'SYSTEM_MESSAGE') {
      tail.est.system += estimate;
      tail.media.system += mediaCount;
    } else if (step.type === 'GENERIC' || /^TOOL_(?:RESULT|OUTPUT|RESPONSE)$/.test(step.type) || Boolean(step.tool_name)) {
      const pendingTool = calls.shift();
      addToolToPart(tail, step.tool_name ?? pendingTool, estimate, 'est', mediaCount);
    } else {
      tail.est.system += estimate;
      tail.media.system += mediaCount;
    }
  }

  let totals;
  let toolTokens;
  if (activePrompt > 0) {
    const projected = projectWindow(activeBaseSystem(), win, activePrompt);
    totals = projected.buckets;
    toolTokens = projected.toolTokens;
    totals.messages += tail.est.messages;
    totals.replies += tail.ledger.replies;
    totals.tools += tail.est.tools + tail.ledger.tools;
    totals.system += tail.est.system + tail.ledger.system;
    for (const [name, count] of tail.toolTokens) {
      if (count > 0) toolTokens.set(name, (toolTokens.get(name) ?? 0) + count);
    }
  } else {
    const combined = cloneRawPart(win);
    mergeRawPartInto(combined, tail);
    totals = {
      messages: combined.est.messages,
      replies: combined.ledger.replies,
      tools: combined.est.tools + combined.ledger.tools,
      system: combined.est.system + combined.ledger.system + (compactionCount > 0 ? activeBaseSystem() : 0)
    };
    toolTokens = combined.toolTokens;
  }

  const sum = () => totals.messages + totals.replies + totals.tools + totals.system;
  if (pendingCheckpoint !== undefined) compactionSavedTokens += Math.max(0, pendingCheckpoint - sum());
  if (!firstPrompt && steps.length && !compactionCount && sum()) totals.system += 10_000;

  const cacheReadTokens = pendingCheckpoint === undefined ? tokens(latest?.cache_read_tokens) : 0;
  const cacheHitRate = latest && pendingCheckpoint === undefined ? ratio(cacheReadTokens, prompt(latest)) : 0;
  const model = database.model || modelSlug(latest?.model) || selected;
  const label = modelLabel(model);
  const ledgerLimit = tokens(latest?.context_limit) || tokens(latest?.context_window) ||
    tokens(latest?.max_context_tokens);
  const contextLimit = database.limit || ledgerLimit ||
    (/^(?:gemini|claude|gpt)-/.test(model) && !model.includes('orchestrator') ? 256_000 : fallbackLimit);
  const usedTokens = sum();
  const usedPct = ratio(usedTokens, contextLimit);
  const tone = usedTokens > 300_000 || usedPct > 70 ? 'high'
    : usedTokens >= 150_000 || usedPct >= 40 ? 'warm' : 'cool';
  const usage = `${compactTokens(usedTokens, true)} / ${compactTokens(contextLimit, true)} (${usedPct.toFixed(1)}%)`;
  const details = known ? [usage] : [];
  if (model) details.push(label);
  if (latest && pendingCheckpoint === undefined && Number.isSafeInteger(latest.cache_read_tokens) &&
      latest.cache_read_tokens >= 0) {
    details.push(`Input ${compactTokens(prompt(latest), true)} · ${Math.round(cacheHitRate)}% cached`);
  }

  return {
    conversationId: id, available: usedTokens > 0, isEmpty: known && usedTokens === 0, updatedAt,
    usedTokens, contextLimit, limitTokens: contextLimit, percent: usedPct, usedPct,
    tone, text: known ? compactTokens(usedTokens) : '—', details,
    tooltip: known ? `Context: ${usage}` : 'Context: unavailable',
    model, modelLabel: label, freeTokens: Math.max(0, contextLimit - usedTokens),
    cacheHitRate, cacheReadTokens, sessionCacheRate: ratio(sessionCache, sessionInput),
    compactionCount, compactionSavedTokens,
    apiValue: summarizeApiValue(steps, modelSlug),
    apiByProvider: {
      gemini: summarizeApiValue(steps, modelSlug, 'gemini'),
      claude: summarizeApiValue(steps, modelSlug, 'claude')
    },
    buckets: Object.fromEntries(bucketNames.map(name => [name, { tokens: totals[name], pct: ratio(totals[name], usedTokens) }])),
    topTools: [...toolTokens].filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1])
      .slice(0, 5).map(([name, count]) => ({ name, tokens: count })),
    skillsCount: counts.skillsCount ?? 0, mcpCount: counts.mcpCount ?? 0
  };
}

export function parseContext(text) {
  const steps = parseSteps(text);
  return steps.length ? summarize(steps) : null;
}

export function createCompactionTracker() {
  let previous;
  return context => {
    if (!context?.conversationId || (!context.available && !context.isEmpty) ||
        !Number.isSafeInteger(context.compactionCount)) {
      previous = undefined;
      return;
    }
    const current = {
      id: context.conversationId, count: context.compactionCount, saved: tokens(context.compactionSavedTokens)
    };
    const before = previous;
    previous = current;
    if (before?.id === current.id && current.count > before.count) {
      return { id: current.id, count: current.count, savedTokens: Math.max(0, current.saved - before.saved) };
    }
  };
}

export function createContextEngine({ directory, home = homedir(), clock = Date.now, pollMs = 750 } = {}) {
  const fileCache = new Map();
  const modelCache = new Map();
  const summaries = new Map();
  const countsCache = new Map();
  let latestScan;
  let lastRead;

  function remember(cache, key, value) {
    cache.delete(key);
    cache.set(key, value);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    return value;
  }

  function readSteps(file) {
    if (!file) return [];
    const key = fingerprint(file.info);
    const cached = fileCache.get(file.path);
    if (cached?.key === key) return cached.steps;
    const steps = parseSteps(readFileSync(file.path, 'utf8'));
    return remember(fileCache, file.path, { key, steps }).steps;
  }

  function readCounts(appData, now) {
    const cached = countsCache.get(appData);
    if (cached && now >= cached.at && now - cached.at < 10_000) return cached.value;
    return remember(countsCache, appData, { at: now, value: customizationCounts(appData, home) }).value;
  }

  function select(id, appDataDir, activity) {
    if (id === null || (id !== undefined && !validId(id))) return { id: null, appDataDir: null };
    const now = clock();
    // A host scope is authoritative even while its brain folder is being created.
    const scoped = appDataDir || findHostAppDataDir();
    if (id === undefined && latestScan && latestScan.scope === scoped && latestScan.activity === activity &&
        now >= latestScan.at && now - latestScan.at < pollMs) return latestScan.target;

    const brains = directory ? [{ brain: directory, appDataDir: dirname(directory) }]
      : (scoped ? [scoped] : findAppDataDirs({ home })).map(path => ({ brain: join(path, 'brain'), appDataDir: path }));
    if (id !== undefined) {
      const source = brains.find(({ brain }) => stat(join(brain, id))?.isDirectory()) ?? brains[0];
      return { brain: source?.brain, appDataDir: source?.appDataDir ?? null, id };
    }

    let newest = { id: undefined, appDataDir: scoped ?? null };
    let newestMtime = -Infinity;
    for (const source of brains) {
      for (const entry of entries(source.brain)) {
        if (!entry.isDirectory() || !validId(entry.name)) continue;
        const mtime = Math.max(...transcriptFiles(source.brain, entry.name).map(file => file?.info.mtimeMs ?? -Infinity));
        if (mtime > newestMtime) {
          newestMtime = mtime;
          newest = { ...source, id: entry.name };
        }
      }
    }
    latestScan = { scope: scoped, activity, at: now, target: newest };
    return newest;
  }

  function read(target, activity, { force = false } = {}) {
    const { id, brain, appDataDir } = target;
    const now = clock();
    const scope = JSON.stringify([id, brain, appDataDir]);
    if (!force && lastRead?.scope === scope && lastRead.activity === activity &&
        now >= lastRead.at && now - lastRead.at < pollMs) return lastRead.result;
    const [full, compact] = id && brain ? transcriptFiles(brain, id) : [null, null];
    const dbPath = id && appDataDir ? join(appDataDir, 'conversations', id + '.db') : null;
    const statePath = id && appDataDir ? join(appDataDir, 'antigravity_state.pbtxt') : null;
    const dbStat = dbPath ? stat(dbPath) : null;
    const walStat = dbPath ? stat(dbPath + '-wal') : null;
    const stateStat = statePath ? stat(statePath) : null;
    const modelKey = JSON.stringify([fingerprint(dbStat), fingerprint(walStat),
      fingerprint(stateStat)]);
    try {
      let metadata = modelCache.get(scope);
      if (metadata?.key !== modelKey) {
        const database = dbStat?.size ? readDatabase(dbPath) : {};
        let selected = '';
        if (stateStat?.isFile() && !database.model) {
          try { selected = selectedModel(readFileSync(statePath, 'utf8')); } catch { database.retry = true; }
        }
        metadata = { key: modelKey, database, selected };
        if (!database.retry) remember(modelCache, scope, metadata);
      }
      const counts = appDataDir && id ? readCounts(appDataDir, now) : {};
      const key = JSON.stringify([fingerprint(full?.info), fingerprint(compact?.info), modelKey,
        metadata.database.model, metadata.database.limit, metadata.selected, counts]);
      let result = summaries.get(scope)?.key === key ? summaries.get(scope) : null;
      if (!result) {
        const steps = mergeSteps(readSteps(full), readSteps(compact), compact?.info.mtimeMs < full?.info.mtimeMs);
        const summary = summarize(steps, {
          id, known: id !== undefined, ...metadata, counts, updatedAt: Math.max(full?.info.mtimeMs ?? 0, compact?.info.mtimeMs ?? 0,
            dbStat?.mtimeMs ?? 0, walStat?.mtimeMs ?? 0, stateStat?.mtimeMs ?? 0)
        });
        const etag = createHash('sha256').update(JSON.stringify([scope, key, summary])).digest('hex');
        result = remember(summaries, scope, { key, summary: { ...summary, etag } });
      }
      lastRead = { scope, activity, at: now, result: result.summary };
      return result.summary;
    } catch {
      // A file can disappear between stat and read. Keep valid data for this
      // conversation and retry the next time the caller polls.
      return summaries.get(scope)?.summary ?? summarize([], { id, known: false });
    }
  }

  return { select, read };
}

/* Reference Context Panel model enumeration
MIT License

Copyright (c) 2026 Ahmet Sahin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
