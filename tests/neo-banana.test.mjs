import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createNeoBananaTracker, parseDurationMs } from '../scripts/neo-banana.mjs';
import { readUnifiedConfig, setUnifiedConfig } from '../scripts/runtime-paths.mjs';
import { formatNeoBananaAge, formatNeoBananaCountdown, neoBananaPresentation, resolveEffectiveNeoBananaStatus } from '../sidecars/gemini_chan/neo-banana-format.mjs';

function makeBrainDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gemini-chan-nb-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeTranscript(brainDir, convId, steps, mtimeMs, filename = 'transcript.jsonl') {
  const logsDir = join(brainDir, convId, '.system_generated', 'logs');
  mkdirSync(logsDir, { recursive: true });
  const filePath = join(logsDir, filename);
  writeFileSync(filePath, steps.map(s => JSON.stringify(s)).join('\n') + '\n', 'utf8');
  const dt = new Date(mtimeMs);
  utimesSync(filePath, dt, dt);
  return filePath;
}

test('parseDurationMs parses Go-style and fractional-second countdowns and rejects invalid values', () => {
  assert.equal(parseDurationMs('4h44m39s'), (4 * 3600 + 44 * 60 + 39) * 1000);
  assert.equal(parseDurationMs('3h11m56s'), (3 * 3600 + 11 * 60 + 56) * 1000);
  assert.equal(parseDurationMs('15m'), 15 * 60 * 1000);
  assert.equal(parseDurationMs('45s'), 45 * 1000);
  assert.equal(parseDurationMs('45.2s'), 45_200);
  assert.equal(parseDurationMs('1m2.5s'), 62_500);
  assert.equal(parseDurationMs('0.001s'), 1);
  assert.equal(parseDurationMs('0s'), null);
  assert.equal(parseDurationMs(''), null);
  assert.equal(parseDurationMs('tomorrow'), null);
});

test('detects image-bucket 429 quota reached and expires back to ready after resetAt', t => {
  const brainDir = makeBrainDir(t);
  const eventAt = Date.parse('2026-12-20T04:24:42.000Z');
  writeTranscript(brainDir, '56ecf4df-test', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-20T04:24:39.000Z',
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: '2026-12-20T04:24:42.000Z',
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: transport error (ResourceExhausted, HTTP 429): You have exhausted your capacity on this model. Your quota will reset after 4h44m39s.: RESOURCE_EXHAUSTED (code 429): You have exhausted your capacity on this model. Your quota will reset after 4h44m39s.'
    }
  ], eventAt);

  let now = eventAt + 60_000;
  const tracker = createNeoBananaTracker({ directory: brainDir, clock: () => now, scanThrottleMs: 0 });
  const active = tracker.readCurrent(now);
  assert.equal(active.state, 'quota_reached');
  assert.equal(active.quotaScope, 'image_bucket');
  assert.equal(active.httpStatus, 429);
  assert.equal(active.errorCode, 'RESOURCE_EXHAUSTED');
  assert.equal(active.recentCalls5h, 1);
  assert.equal(active.resetAt, new Date(eventAt + parseDurationMs('4h44m39s')).toISOString());

  now = Date.parse(active.resetAt) + 1_000;
  const expired = tracker.readCurrent(now);
  assert.equal(expired.state, 'ready');
  assert.equal(expired.resetAt, undefined);
  assert.equal(expired.detail, 'Neon Banana ready · 1 in 5h');
});

test('detects fractional-second 429 and countdown-less 429 fallback expiring after errorTtlMs', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-20T05:00:00.000Z');
  writeTranscript(brainDir, 'conv-frac-429', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 45.2s.'
    }
  ], t0);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0, errorTtlMs: 10 * 60_000 });
  const frac = tracker.readCurrent(t0 + 10_000);
  assert.equal(frac.state, 'quota_reached');
  assert.equal(frac.resetAt, new Date(t0 + 45_200).toISOString());
  assert.equal(tracker.readCurrent(t0 + 46_000).state, 'ready');

  const t1 = t0 + 20 * 60_000;
  writeTranscript(brainDir, 'conv-nocountdown-429', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t1).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Rate limit reached.'
    }
  ], t1);
  const noCountdown = tracker.readCurrent(t1 + 60_000);
  assert.equal(noCountdown.state, 'quota_reached');
  assert.equal(noCountdown.resetAt, undefined);
  assert.equal(noCountdown.quotaScope, 'image_bucket');

  // Formatter keeps countdown-less quota_reached active (does not collapse to ready immediately).
  const effective = resolveEffectiveNeoBananaStatus(noCountdown, t1 + 60_000);
  assert.equal(effective.state, 'quota_reached');
  const presentation = neoBananaPresentation(noCountdown, t1 + 60_000, 'en');
  assert.equal(presentation.badgeLabel, 'Quota reached');
  assert.equal(presentation.metaText, '');

  // Expires after errorTtlMs in tracker.
  assert.equal(tracker.readCurrent(t1 + 11 * 60_000).state, 'ready');

  // Also test countdown-less baseline 429.
  const t2 = t1 + 20 * 60_000;
  writeTranscript(brainDir, 'conv-base-nocountdown', [
    {
      type: 'GENERIC',
      source: 'SYSTEM',
      created_at: new Date(t2).toISOString(),
      content: '<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-20T05:40:00Z sender=system content=The subagent Helper (image-generator) encountered an error: RESOURCE_EXHAUSTED (code 429): Individual quota reached.\n</SYSTEM_MESSAGE>'
    }
  ], t2);
  const baseNoCd = tracker.readCurrent(t2 + 30_000);
  assert.equal(baseNoCd.state, 'quota_reached');
  assert.equal(baseNoCd.quotaScope, 'baseline');
  assert.equal(baseNoCd.resetAt, undefined);
  assert.notEqual(baseNoCd.etag, noCountdown.etag);
  assert.equal(tracker.readCurrent(t2 + 11 * 60_000).state, 'ready');
});

test('detects baseline 429 on image-generator subagent system message', t => {
  const brainDir = makeBrainDir(t);
  const eventAt = Date.parse('2026-12-19T19:39:26.000Z');
  writeTranscript(brainDir, 'e013545f-test', [
    {
      type: 'GENERIC',
      source: 'SYSTEM',
      created_at: '2026-12-19T19:39:26.000Z',
      content: '<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-19T19:39:26Z sender=system priority=MESSAGE_PRIORITY_HIGH content=The subagent Helium Low Icon Generator (image-generator) with id "cd0c78fb" encountered an error and has either stopped or failed to start execution: RESOURCE_EXHAUSTED (code 429): Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 3h11m56s.\n</SYSTEM_MESSAGE>'
    }
  ], eventAt);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const status = tracker.readCurrent(eventAt + 10_000);
  assert.equal(status.state, 'quota_reached');
  assert.equal(status.quotaScope, 'baseline');
  assert.equal(status.httpStatus, 429);
  assert.equal(status.recentCalls5h, 0);
  assert.equal(status.resetAt, new Date(eventAt + parseDurationMs('3h11m56s')).toISOString());
});

test('ignores read_file tool output containing baseline 429 fixture and anchors real system message to [Message] timestamp', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-25T19:20:00.000Z');
  writeTranscript(brainDir, 'conv-readfile-fixture', [
    {
      type: 'GENERIC',
      source: 'MODEL',
      status: 'DONE',
      created_at: new Date(base).toISOString(),
      content: 'Showing lines 1-20 of 20\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-19T19:39:26Z sender=system priority=MESSAGE_PRIORITY_HIGH content=The subagent Helper (image-generator) with id "cd0c78fb" encountered an error and has either stopped or failed to start execution: RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 3h11m56s.\n</SYSTEM_MESSAGE>'
    }
  ], base);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  assert.equal(tracker.readCurrent(base + 10_000).state, 'ready');

  const msgAt = Date.parse('2026-12-25T19:10:00.000Z');
  const stepAt = Date.parse('2026-12-25T19:25:00.000Z');
  writeTranscript(brainDir, 'conv-real-older-ts', [
    {
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      status: 'DONE',
      created_at: new Date(stepAt).toISOString(),
      content: '<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-25T19:10:00Z sender=system priority=MESSAGE_PRIORITY_HIGH content=The subagent Helper (image-generator) with id "abc123" encountered an error and has either stopped or failed to start execution: RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 30m.\n</SYSTEM_MESSAGE>'
    }
  ], stepAt);

  const realStatus = tracker.readCurrent(stepAt + 5_000);
  assert.equal(realStatus.state, 'quota_reached');
  assert.equal(realStatus.lastEventAt, new Date(msgAt).toISOString());
  assert.equal(realStatus.resetAt, new Date(msgAt + 30 * 60_000).toISOString());
});

test('detects 503 server busy, 500/504 errors, and safety blocks with TTL expiry', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-21T06:41:46.000Z');
  writeTranscript(brainDir, 'conv-503', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: '2026-12-21T06:41:46.000Z',
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3 on the server: UNAVAILABLE (code 503)'
    }
  ], t0);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const busy = tracker.readCurrent(t0 + 2 * 60_000);
  assert.equal(busy.state, 'server_busy');
  assert.equal(busy.model, 'gemini-nano-banana-3');
  assert.equal(busy.httpStatus, 503);
  assert.equal(tracker.readCurrent(t0 + 16 * 60_000).state, 'ready');

  const t1 = t0 + 20 * 60_000;
  writeTranscript(brainDir, 'conv-500', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t1).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Internal, HTTP 500): INTERNAL'
    }
  ], t1);
  const err = tracker.readCurrent(t1 + 60_000);
  assert.equal(err.state, 'error');
  assert.equal(err.httpStatus, 500);
  assert.equal(tracker.readCurrent(t1 + 11 * 60_000).state, 'ready');

  const t2 = t1 + 15 * 60_000;
  writeTranscript(brainDir, 'conv-block', [
    {
      type: 'GENERIC',
      tool_name: 'generate_image',
      status: 'ERROR',
      created_at: new Date(t2).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: IMAGE_SAFETY'
    }
  ], t2);
  const blocked = tracker.readCurrent(t2 + 30_000);
  assert.equal(blocked.state, 'blocked');
  assert.equal(blocked.errorCode, 'IMAGE_SAFETY');
  assert.equal(tracker.readCurrent(t2 + 11 * 60_000).state, 'ready');
});

test('FIFO calls queue aligns parallel tool_calls batches and ignores unrelated tool errors', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-22T02:00:00.000Z');
  const sameSecond = new Date(base).toISOString();

  // [read_file, generate_image] with identical 1s created_at — 503 on generate_image must not be swallowed.
  writeTranscript(brainDir, 'conv-parallel-503', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: sameSecond,
      tool_calls: [{ name: 'read_file' }, { name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: sameSecond,
      content: 'file contents'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: sameSecond,
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3 on the server'
    }
  ], base);
  const tracker1 = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const busy = tracker1.readCurrent(base + 10_000);
  assert.equal(busy.state, 'server_busy');
  assert.equal(busy.recentCalls5h, 1);

  // [failed_edit_file quoting 429 text, generate_image succeeding] — must stay ready with 1 call.
  const brain2 = makeBrainDir(t);
  writeTranscript(brain2, 'conv-edit-error-and-img', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: sameSecond,
      tool_calls: [{ name: 'edit_file' }, { name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: sameSecond,
      content: 'Encountered error in step execution: target not found: "image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): reset after 4h0m0s"'
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: sameSecond,
      content: 'Saved image.'
    }
  ], base);
  const tracker2 = createNeoBananaTracker({ directory: brain2, scanThrottleMs: 0 });
  const okAfterEditErr = tracker2.readCurrent(base + 10_000);
  assert.equal(okAfterEditErr.state, 'ready');
  assert.equal(okAfterEditErr.recentCalls5h, 1);

  // 4+ tool batch where generate_image is last.
  const brain3 = makeBrainDir(t);
  writeTranscript(brain3, 'conv-batch-5', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: sameSecond,
      tool_calls: [
        { name: 'read_file' },
        { name: 'read_file' },
        { name: 'run_command' },
        { name: 'edit_file' },
        { name: 'generate_image' }
      ]
    },
    { type: 'GENERIC', status: 'DONE', created_at: sameSecond, content: '1' },
    { type: 'GENERIC', status: 'DONE', created_at: sameSecond, content: '2' },
    { type: 'GENERIC', status: 'DONE', created_at: sameSecond, content: '3' },
    { type: 'GENERIC', status: 'DONE', created_at: sameSecond, content: '4' },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: sameSecond,
      content: 'Encountered error in step execution: image failed to generate: IMAGE_SAFETY'
    }
  ], base);
  const tracker3 = createNeoBananaTracker({ directory: brain3, scanThrottleMs: 0 });
  const batchBlocked = tracker3.readCurrent(base + 10_000);
  assert.equal(batchBlocked.state, 'blocked');
  assert.equal(batchBlocked.recentCalls5h, 1);
});

test('parallel generate_image calls count accurately and slow >60s calls are not double-counted', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-22T03:00:00.000Z');
  writeTranscript(brainDir, 'conv-parallel-imgs', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(base).toISOString(),
      tool_calls: [{ name: 'generate_image' }, { name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(base + 95_000).toISOString(),
      content: 'Image 1 saved.'
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(base + 105_000).toISOString(),
      content: 'Image 2 saved.'
    }
  ], base + 105_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const status = tracker.readCurrent(base + 120_000);
  assert.equal(status.state, 'ready');
  assert.equal(status.recentCalls5h, 2);
});

test('Completed At timestamp wins over created_at and later events win timestamp ties', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-22T03:30:00.000Z');
  const tEarly = new Date(base).toISOString();
  const tLater = new Date(base + 30_000).toISOString();

  writeTranscript(brainDir, 'conv-completed-at', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: tEarly,
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: tEarly,
      content: `Completed At: ${tLater}\nEncountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3 on the server`
    }
  ], base + 30_000);
  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const busy = tracker.readCurrent(base + 40_000);
  assert.equal(busy.state, 'server_busy');
  assert.equal(busy.lastEventAt, tLater);

  // Equal timestamps: later step (success) wins over earlier step (503).
  writeTranscript(brainDir, 'conv-tie-break', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: tLater,
      tool_calls: [{ name: 'generate_image' }, { name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: tLater,
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3 on the server'
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: tLater,
      content: 'Saved image.'
    }
  ], base + 30_000);
  const tied = tracker.readCurrent(base + 40_000);
  assert.equal(tied.state, 'ready');
});

test('merges transcript_full.jsonl with newer transcript.jsonl tail', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-22T03:45:00.000Z');
  writeTranscript(brainDir, 'conv-dual', [
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      created_at: new Date(base).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      step_index: 2,
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(base + 5_000).toISOString(),
      content: 'Image 1 saved.'
    }
  ], base + 5_000, 'transcript_full.jsonl');

  writeTranscript(brainDir, 'conv-dual', [
    {
      step_index: 2,
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(base + 5_000).toISOString(),
      content: 'Image 1 saved.'
    },
    {
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      created_at: new Date(base + 15_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      step_index: 4,
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(base + 20_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3 on the server'
    }
  ], base + 20_000, 'transcript.jsonl');

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const status = tracker.readCurrent(base + 25_000);
  assert.equal(status.state, 'server_busy');
  assert.equal(status.recentCalls5h, 2);
});

test('active conversation refreshes immediately on context etag change within scanThrottleMs', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-22T03:55:00.000Z');
  writeTranscript(brainDir, 'conv-active', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(base).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(base + 2_000).toISOString(),
      content: 'Image saved.'
    }
  ], base + 2_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 15_000 });
  const first = tracker.readCurrent(base + 3_000, 'conv-active', 'etag-1');
  assert.equal(first.state, 'ready');
  assert.equal(first.recentCalls5h, 1);

  writeTranscript(brainDir, 'conv-active', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(base).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(base + 2_000).toISOString(),
      content: 'Image saved.'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(base + 4_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3 on the server'
    }
  ], base + 4_000);

  // Same etag stays throttled.
  assert.equal(tracker.readCurrent(base + 5_000, 'conv-active', 'etag-1').state, 'ready');
  // Changed etag refreshes active conversation immediately.
  const refreshed = tracker.readCurrent(base + 5_000, 'conv-active', 'etag-2');
  assert.equal(refreshed.state, 'server_busy');
  assert.equal(refreshed.recentCalls5h, 2);
});

test('ignores prose/command/plan false positives and clears earlier errors on newer success', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-22T04:00:00.000Z');

  writeTranscript(brainDir, 'conv-meta', [
    {
      type: 'USER_INPUT',
      source: 'USER_EXPLICIT',
      created_at: new Date(base).toISOString(),
      content: 'Why did generate_image fail with RESOURCE_EXHAUSTED (code 429) and HTTP 503 UNAVAILABLE and IMAGE_SAFETY?'
    },
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(base + 5_000).toISOString(),
      content: 'Research summary: HTTP 503 No capacity available for model gemini-nano-banana-3, IMAGE_SAFETY, NO_IMAGE.'
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      source: 'MODEL',
      created_at: new Date(base + 6_000).toISOString(),
      content: 'Command exited with code 0.\nCommand output:\nEncountered error in step execution: image failed to generate: transport error (Internal, HTTP 500): INTERNAL\nimage generation quota exceeded, try again later: transport error (ResourceExhausted, HTTP 429): reset after 4h44m39s'
    },
    {
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      status: 'DONE',
      created_at: new Date(base + 7_000).toISOString(),
      content: '<SYSTEM_MESSAGE>\n<plan>\nimage failed to generate: with HTTP 500 / INTERNAL\n(image-generator) RESOURCE_EXHAUSTED (code 429): Resets in 3h11m56s.\n</plan>\n</SYSTEM_MESSAGE>'
    }
  ], base + 7_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const clean = tracker.readCurrent(base + 10_000);
  assert.equal(clean.state, 'ready');
  assert.equal(clean.recentCalls5h, 0);

  writeTranscript(brainDir, 'conv-503-then-ok', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(base + 20_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3 on the server'
    },
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(base + 60_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(base + 65_000).toISOString(),
      content: 'Saved generated image successfully.'
    }
  ], base + 65_000);

  const recovered = tracker.readCurrent(base + 70_000);
  assert.equal(recovered.state, 'ready');
  assert.equal(recovered.recentCalls5h, 2);
});

test('neoBananaPresentation formats all states, auto-expires quota, localizes copy across all 5 locales, and uses Neon Banana label', () => {
  const now = Date.parse('2026-12-22T06:00:00.000Z');
  const resetAt = new Date(now + 4 * 3_600_000 + 44 * 60_000).toISOString();

  const ready = neoBananaPresentation(null, now, 'en');
  assert.equal(ready.state, 'ready');
  assert.equal(ready.tone, 'ready');
  assert.equal(ready.badgeLabel, 'Ready');
  assert.equal(ready.pulse, false);
  assert.equal(ready.callsText, '');
  assert.equal(ready.tooltip, 'Neon Banana ready');
  assert.doesNotMatch(ready.tooltip, /nano banana/i);

  const quota = neoBananaPresentation({
    state: 'quota_reached',
    httpStatus: 429,
    quotaScope: 'image_bucket',
    resetAt,
    recentCalls5h: 4
  }, now, 'en');
  assert.equal(quota.tone, 'error');
  assert.equal(quota.badgeLabel, 'Quota reached');
  assert.equal(quota.pulse, true);
  assert.equal(quota.callsText, '×4 (5h)');
  assert.equal(quota.metaKind, 'countdown');
  assert.equal(quota.metaText, '4h 44m 0s');
  assert.match(quota.metaTitle, /Resets in 4h 44m/);
  assert.match(quota.tooltip, /Image quota exhausted \(HTTP 429\)/);
  assert.equal(formatNeoBananaCountdown(new Date(now + (4 * 3600 + 30 * 60 + 46) * 1000).toISOString(), now), '4h 30m 46s');
  assert.equal(formatNeoBananaCountdown(new Date(now + (15 * 60 + 5) * 1000).toISOString(), now), '15m 5s');
  assert.equal(formatNeoBananaCountdown(new Date(now + 45 * 1000).toISOString(), now), '45s');
  assert.equal(formatNeoBananaCountdown(new Date(now - 1_000).toISOString(), now), null);
  assert.equal(formatNeoBananaCountdown('', now), null);

  const expired = resolveEffectiveNeoBananaStatus({
    state: 'quota_reached',
    resetAt: new Date(now - 1_000).toISOString(),
    recentCalls5h: 2
  }, now);
  assert.equal(expired.state, 'ready');
  assert.equal(expired.resetAt, undefined);

  const busy = neoBananaPresentation({
    state: 'server_busy',
    httpStatus: 503,
    model: 'gemini-nano-banana-3',
    lastEventAt: new Date(now - 2 * 60_000).toISOString(),
    recentCalls5h: 1
  }, now, 'en');
  assert.equal(busy.tone, 'warning');
  assert.equal(busy.badgeLabel, 'Server busy · 503');
  assert.equal(busy.metaKind, '');
  assert.equal(busy.metaText, '2m ago');
  assert.equal(busy.pulse, true);

  const timeout = neoBananaPresentation({
    state: 'error',
    httpStatus: 504,
    lastEventAt: new Date(now - 20_000).toISOString(),
    recentCalls5h: 0
  }, now, 'en');
  assert.equal(timeout.badgeLabel, 'Timeout · 504');
  assert.equal(timeout.metaText, 'Just now');
  assert.equal(timeout.pulse, false);

  const blocked = neoBananaPresentation({
    state: 'blocked',
    errorCode: 'IMAGE_SAFETY',
    lastEventAt: new Date(now - 5 * 60_000).toISOString(),
    recentCalls5h: 0
  }, now, 'en');
  assert.equal(blocked.tone, 'muted');
  assert.equal(blocked.badgeLabel, 'Safety block');
  assert.equal(blocked.metaText, '5m ago');

  assert.equal(formatNeoBananaAge(new Date(now - 10_000).toISOString(), now, 'en'), 'Just now');
  assert.equal(formatNeoBananaAge(new Date(now - 5 * 60_000).toISOString(), now, 'en'), '5m ago');
  assert.equal(formatNeoBananaAge(new Date(now - 2 * 3_600_000).toISOString(), now, 'en'), '2h ago');
  assert.equal(formatNeoBananaAge('', now, 'en'), null);

  const locales = [
    ['zh', {
      ready: '就绪', tooltip: 'Neon Banana 已就绪', calls: '5h 内 3 次', readyWithCalls: 'Neon Banana 已就绪 · 5h 内 3 次',
      quota: '额度已满', imgTip: '生图额度已耗尽（HTTP 429）', baseTip: '基础额度已达上限（HTTP 429）',
      busy: '服务器繁忙 · 503', busyTip: 'Google 服务器 gemini-nano-banana-3 容量不足',
      timeout: '超时 · 504', err: '错误 · 500', errTip: '临时生图错误（HTTP 500）',
      blocked: '安全拦截', blockTip: '上一张图片被拦截（IMAGE_SAFETY）',
      justNow: '刚刚', minAgo: '5 分钟前', hourAgo: '2 小时前'
    }],
    ['zh-TW', {
      ready: '就緒', tooltip: 'Neon Banana 已就緒', calls: '5h 內 3 次', readyWithCalls: 'Neon Banana 已就緒 · 5h 內 3 次',
      quota: '額度已滿', imgTip: '生圖額度已耗盡（HTTP 429）', baseTip: '基礎額度已達上限（HTTP 429）',
      busy: '伺服器忙碌 · 503', busyTip: 'Google 伺服器 gemini-nano-banana-3 容量不足',
      timeout: '逾時 · 504', err: '錯誤 · 500', errTip: '暫時性生圖錯誤（HTTP 500）',
      blocked: '安全攔截', blockTip: '上一張圖片被攔截（IMAGE_SAFETY）',
      justNow: '剛剛', minAgo: '5 分鐘前', hourAgo: '2 小時前'
    }],
    ['ja', {
      ready: '準備完了', tooltip: 'Neon Banana は利用可能です', calls: '直近5時間で 3 回', readyWithCalls: 'Neon Banana は利用可能です · 直近5時間で 3 回',
      quota: '利用枠上限', imgTip: '画像生成の利用枠を使い切りました（HTTP 429）', baseTip: '基本利用枠の上限に達しました（HTTP 429）',
      busy: 'サーバー混雑 · 503', busyTip: 'Google サーバーの gemini-nano-banana-3 容量が不足しています',
      timeout: 'タイムアウト · 504', err: 'エラー · 500', errTip: '一時的な画像生成エラー（HTTP 500）',
      blocked: 'セーフティブロック', blockTip: '直前の画像がブロックされました（IMAGE_SAFETY）',
      justNow: 'たった今', minAgo: '5分前', hourAgo: '2時間前'
    }],
    ['ko', {
      ready: '준비됨', tooltip: 'Neon Banana 사용 가능', calls: '5시간 내 3회', readyWithCalls: 'Neon Banana 사용 가능 · 5시간 내 3회',
      quota: '한도 도달', imgTip: '이미지 생성 한도를 소진했습니다 (HTTP 429)', baseTip: '기본 할당량 한도에 도달했습니다 (HTTP 429)',
      busy: '서버 혼잡 · 503', busyTip: 'Google 서버 gemini-nano-banana-3 용량이 부족합니다',
      timeout: '시간 초과 · 504', err: '오류 · 500', errTip: '일시적 이미지 생성 오류 (HTTP 500)',
      blocked: '안전 차단', blockTip: '이전 이미지가 차단됨 (IMAGE_SAFETY)',
      justNow: '방금 전', minAgo: '5분 전', hourAgo: '2시간 전'
    }]
  ];

  for (const [lang, expected] of locales) {
    const locReady = neoBananaPresentation({ state: 'ready', recentCalls5h: 0 }, now, lang);
    assert.equal(locReady.badgeLabel, expected.ready, lang);
    assert.equal(locReady.tooltip, expected.tooltip, lang);
    assert.doesNotMatch(locReady.tooltip, /nano banana/i);

    const locReadyCalls = neoBananaPresentation({ state: 'ready', recentCalls5h: 3 }, now, lang);
    assert.equal(locReadyCalls.callsText, '×3 (5h)', lang);
    assert.equal(locReadyCalls.tooltip, expected.readyWithCalls, lang);

    const locImgQuota = neoBananaPresentation({ state: 'quota_reached', httpStatus: 429, quotaScope: 'image_bucket' }, now, lang);
    assert.equal(locImgQuota.badgeLabel, expected.quota, lang);
    assert.equal(locImgQuota.tooltip, expected.imgTip, lang);

    const locBaseQuota = neoBananaPresentation({ state: 'quota_reached', httpStatus: 429, quotaScope: 'baseline' }, now, lang);
    assert.equal(locBaseQuota.tooltip, expected.baseTip, lang);

    const locBusy = neoBananaPresentation({ state: 'server_busy', httpStatus: 503, model: 'gemini-nano-banana-3', lastEventAt: new Date(now - 5 * 60_000).toISOString() }, now, lang);
    assert.equal(locBusy.badgeLabel, expected.busy, lang);
    assert.equal(locBusy.tooltip, expected.busyTip, lang);
    assert.equal(locBusy.metaText, expected.minAgo, lang);

    const locTimeout = neoBananaPresentation({ state: 'error', httpStatus: 504, lastEventAt: new Date(now - 10_000).toISOString() }, now, lang);
    assert.equal(locTimeout.badgeLabel, expected.timeout, lang);
    assert.equal(locTimeout.metaText, expected.justNow, lang);

    const locErr = neoBananaPresentation({ state: 'error', httpStatus: 500, lastEventAt: new Date(now - 5 * 60_000).toISOString() }, now, lang);
    assert.equal(locErr.badgeLabel, expected.err, lang);
    assert.equal(locErr.tooltip, expected.errTip, lang);
    assert.equal(locErr.metaText, expected.minAgo, lang);
    assert.equal(formatNeoBananaAge(new Date(now - 2 * 3_600_000).toISOString(), now, lang), expected.hourAgo, lang);

    const locBlocked = neoBananaPresentation({ state: 'blocked', errorCode: 'IMAGE_SAFETY', lastEventAt: new Date(now - 5 * 60_000).toISOString() }, now, lang);
    assert.equal(locBlocked.badgeLabel, expected.blocked, lang);
    assert.equal(locBlocked.tooltip, expected.blockTip, lang);
  }
});

test('unified config defaults showNeoBananaStatus to true and persists updates', t => {
  const dir = makeBrainDir(t);
  const configPath = join(dir, 'unified-config.json');
  assert.equal(readUnifiedConfig(configPath).showNeoBananaStatus, true);
  assert.equal(setUnifiedConfig({ showNeoBananaStatus: false }, configPath), true);
  assert.equal(readUnifiedConfig(configPath).showNeoBananaStatus, false);
  assert.equal(setUnifiedConfig({ showNeoBananaStatus: true }, configPath), true);
  assert.equal(readUnifiedConfig(configPath).showNeoBananaStatus, true);
});

test('ignores inner-line baseline 429 in SYSTEM_MESSAGE wrappers, unpaired shell/edit_file errors, and mid-body Completed At', t => {
  const brainDir = makeBrainDir(t);
  const base = Date.parse('2026-12-25T20:00:00.000Z');
  writeTranscript(brainDir, 'conv-hardening', [
    {
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      status: 'DONE',
      created_at: new Date(base).toISOString(),
      content: '<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-25T20:00:00Z sender=conv-hardening/task-10 content=Command exited with code 0.\nCommand output:\n[Message] timestamp=2026-12-25T19:55:00Z sender=system content=The subagent Helper (image-generator) encountered an error: RESOURCE_EXHAUSTED (code 429): Resets in 3h11m56s.\n</SYSTEM_MESSAGE>'
    },
    {
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      status: 'DONE',
      created_at: new Date(base + 1_000).toISOString(),
      content: '<SYSTEM_MESSAGE>\n<plan>\n[Message] timestamp=2026-12-25T19:56:00Z sender=system content=The subagent Helper (image-generator) encountered an error: RESOURCE_EXHAUSTED (code 429): Resets in 2h0m0s.\n</plan>\n</SYSTEM_MESSAGE>'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      exit_code: 1,
      created_at: new Date(base + 2_000).toISOString(),
      content: 'image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(base + 3_000).toISOString(),
      content: 'Created At: 2026-12-25T20:00:03Z\nCompleted At: 2026-12-25T20:00:04Z\nCommand exited with code 1.\nEncountered error in step execution: image failed to generate: Unavailable, HTTP 503: No capacity available for model gemini-nano-banana-3'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(base + 4_000).toISOString(),
      content: 'Target not found in scripts/neo-banana.mjs:\nimage generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    }
  ], base + 5_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const clean = tracker.readCurrent(base + 10_000);
  assert.equal(clean.state, 'ready');
  assert.equal(clean.recentCalls5h, 0);

  // Mid-body Completed At must not override step.created_at.
  const stepAt = Date.parse('2026-12-25T20:05:00.000Z');
  writeTranscript(brainDir, 'conv-midbody-completed', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(stepAt - 1_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(stepAt).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3\nLog quote: Completed At: 2026-12-25T20:59:59Z'
    }
  ], stepAt);

  const status = tracker.readCurrent(stepAt + 5_000);
  assert.equal(status.state, 'server_busy');
  assert.equal(status.lastEventAt, new Date(stepAt).toISOString());
});

test('resolveEffectiveNeoBananaStatus enforces client-side TTL for server_busy, error, blocked, and countdown-less quota_reached', () => {
  const base = Date.parse('2026-12-25T20:00:00.000Z');
  const iso = new Date(base).toISOString();

  assert.equal(resolveEffectiveNeoBananaStatus({ state: 'server_busy', lastEventAt: iso, httpStatus: 503 }, base + 14 * 60_000).state, 'server_busy');
  const expiredBusy = resolveEffectiveNeoBananaStatus({ state: 'server_busy', lastEventAt: iso, httpStatus: 503 }, base + 15 * 60_000);
  assert.equal(expiredBusy.state, 'ready');
  assert.equal(expiredBusy.httpStatus, undefined);

  assert.equal(resolveEffectiveNeoBananaStatus({ state: 'error', lastEventAt: iso, httpStatus: 500 }, base + 9 * 60_000).state, 'error');
  assert.equal(resolveEffectiveNeoBananaStatus({ state: 'error', lastEventAt: iso, httpStatus: 500 }, base + 10 * 60_000).state, 'ready');

  assert.equal(resolveEffectiveNeoBananaStatus({ state: 'blocked', lastEventAt: iso, errorCode: 'IMAGE_SAFETY' }, base + 9 * 60_000).state, 'blocked');
  assert.equal(resolveEffectiveNeoBananaStatus({ state: 'blocked', lastEventAt: iso, errorCode: 'IMAGE_SAFETY' }, base + 10 * 60_000).state, 'ready');

  assert.equal(resolveEffectiveNeoBananaStatus({ state: 'quota_reached', lastEventAt: iso, httpStatus: 429 }, base + 9 * 60_000).state, 'quota_reached');
  assert.equal(resolveEffectiveNeoBananaStatus({ state: 'quota_reached', lastEventAt: iso, httpStatus: 429 }, base + 10 * 60_000).state, 'ready');
});

test('extracts non-default model name from HTTP 503 capacity error', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T21:00:00.000Z');
  writeTranscript(brainDir, 'conv-503-model', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 - 1_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4 on the server: UNAVAILABLE (code 503)'
    }
  ], t0);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const busy = tracker.readCurrent(t0 + 5_000);
  assert.equal(busy.state, 'server_busy');
  assert.equal(busy.model, 'gemini-nano-banana-4');
  assert.equal(busy.httpStatus, 503);
});

test('out-of-order explicitly named tool results match queued calls without double-counting', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T21:05:00.000Z');
  writeTranscript(brainDir, 'conv-ooo-tools', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0).toISOString(),
      tool_calls: [{ name: 'generate_image' }, { name: 'read_file' }]
    },
    {
      type: 'GENERIC',
      tool_name: 'read_file',
      status: 'DONE',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'Read file content.'
    },
    {
      type: 'GENERIC',
      tool_name: 'generate_image',
      status: 'DONE',
      created_at: new Date(t0 + 2_000).toISOString(),
      content: 'Saved generated image.'
    }
  ], t0 + 2_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const status = tracker.readCurrent(t0 + 5_000);
  assert.equal(status.state, 'ready');
  assert.equal(status.recentCalls5h, 1);
});

test('preserves distinct same-second compact-tail 503 row when step_index is absent', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T21:10:00.000Z');
  const iso = new Date(t0).toISOString();
  const plannerRow = {
    type: 'PLANNER_RESPONSE',
    created_at: iso,
    tool_calls: [{ name: 'generate_image' }]
  };
  const errorRow = {
    type: 'GENERIC',
    status: 'ERROR',
    created_at: iso,
    content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4 on the server: UNAVAILABLE (code 503)'
  };

  writeTranscript(brainDir, 'conv-same-sec-compact', [plannerRow], t0, 'transcript_full.jsonl');
  writeTranscript(brainDir, 'conv-same-sec-compact', [plannerRow, errorRow], t0 + 1_000, 'transcript.jsonl');

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const status = tracker.readCurrent(t0 + 5_000);
  assert.equal(status.state, 'server_busy');
  assert.equal(status.model, 'gemini-nano-banana-4');
  assert.equal(status.recentCalls5h, 1);
});

test('undated transcript steps keep stable timestamps across subsequent file writes', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T10:00:00.000Z');
  const tLater = t0 + 4 * 3_600_000;

  // Mixed transcript: undated step inherits nearest dated neighbor instead of latestMtime.
  writeTranscript(brainDir, 'conv-mixed-undated', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
    },
    {
      type: 'USER_INPUT',
      created_at: new Date(tLater).toISOString(),
      content: 'follow up much later'
    }
  ], tLater);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  assert.equal(tracker.readCurrent(tLater + 60_000).state, 'ready');

  // Fully undated transcript: appending another undated row preserves first-seen timestamp of earlier row.
  const brain2 = makeBrainDir(t);
  const firstMtime = Date.parse('2026-12-25T12:00:00.000Z');
  const secondMtime = firstMtime + 20 * 60_000;
  const step1 = {
    type: 'GENERIC',
    status: 'ERROR',
    content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
  };
  writeTranscript(brain2, 'conv-all-undated', [step1], firstMtime);

  const tracker2 = createNeoBananaTracker({ directory: brain2, scanThrottleMs: 0 });
  const initial = tracker2.readCurrent(firstMtime + 60_000);
  assert.equal(initial.state, 'server_busy');
  assert.equal(initial.lastEventAt, new Date(firstMtime).toISOString());

  writeTranscript(brain2, 'conv-all-undated', [
    step1,
    { type: 'USER_INPUT', content: 'another undated message' }
  ], secondMtime);

  const updated = tracker2.readCurrent(secondMtime + 60_000);
  assert.equal(updated.state, 'ready');
  assert.equal(updated.lastEventAt, new Date(firstMtime).toISOString());
});

test('restores active 429 quota after a newer 503 expires while success still clears it', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T14:00:00.000Z');
  const resetAt = new Date(t0 + 4 * 3_600_000).toISOString();

  writeTranscript(brainDir, 'conv-429-then-503', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 5 * 60_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
    }
  ], t0 + 5 * 60_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  assert.equal(tracker.readCurrent(t0 + 6 * 60_000).state, 'server_busy');

  const restored = tracker.readCurrent(t0 + 21 * 60_000);
  assert.equal(restored.state, 'quota_reached');
  assert.equal(restored.resetAt, resetAt);
  assert.equal(restored.lastEventAt, new Date(t0).toISOString());

  // A newer success event still clears the earlier active 429.
  writeTranscript(brainDir, 'conv-429-then-503', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    },
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 + 22 * 60_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 22 * 60_000 + 2_000).toISOString(),
      content: 'Image generated.'
    }
  ], t0 + 22 * 60_000 + 2_000);

  assert.equal(tracker.readCurrent(t0 + 23 * 60_000).state, 'ready');
});

test('mergeTranscriptSteps preserves compact-tail order across same-second and later rows', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T21:15:00.000Z');
  const iso0 = new Date(t0).toISOString();
  const iso2 = new Date(t0 + 2_000).toISOString();
  const plannerRow = {
    type: 'PLANNER_RESPONSE',
    created_at: iso0,
    tool_calls: [{ name: 'read_file' }, { name: 'generate_image' }]
  };
  const readResultRow = {
    type: 'GENERIC',
    status: 'DONE',
    created_at: iso0,
    content: 'file contents'
  };
  const imageErrorRow = {
    type: 'GENERIC',
    status: 'ERROR',
    created_at: iso2,
    content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
  };

  writeTranscript(brainDir, 'conv-compact-order', [plannerRow], t0, 'transcript_full.jsonl');
  writeTranscript(brainDir, 'conv-compact-order', [plannerRow, readResultRow, imageErrorRow], t0 + 2_000, 'transcript.jsonl');

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const status = tracker.readCurrent(t0 + 5_000);
  assert.equal(status.state, 'server_busy');
  assert.equal(status.model, 'gemini-nano-banana-4');
  assert.equal(status.recentCalls5h, 1);
});

test('retains 8h 429 quota past 6h lookback across warm and cold tracker instances', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T08:00:00.000Z');
  const expectedResetAt = new Date(t0 + 8 * 3_600_000).toISOString();

  writeTranscript(brainDir, 'conv-long-quota', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 8h.'
    }
  ], t0);

  const warmTracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  assert.equal(warmTracker.readCurrent(t0 + 60_000).state, 'quota_reached');
  const at7hWarm = warmTracker.readCurrent(t0 + 7 * 3_600_000);
  assert.equal(at7hWarm.state, 'quota_reached');
  assert.equal(at7hWarm.resetAt, expectedResetAt);
  assert.equal(warmTracker.readCurrent(t0 + 8 * 3_600_000 + 1_000).state, 'ready');

  const coldTracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const at7hCold = coldTracker.readCurrent(t0 + 7 * 3_600_000);
  assert.equal(at7hCold.state, 'quota_reached');
  assert.equal(at7hCold.resetAt, expectedResetAt);
  assert.equal(coldTracker.readCurrent(t0 + 8 * 3_600_000 + 1_000).state, 'ready');
});

test('scopes tracker scan and cache state to the passed appDataDir', t => {
  const root = makeBrainDir(t);
  const appDataA = join(root, 'host-a');
  const appDataB = join(root, 'host-b');
  const t0 = Date.parse('2026-12-25T21:20:00.000Z');

  writeTranscript(join(appDataA, 'brain'), 'conv-a', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
    }
  ], t0 + 1_000);

  writeTranscript(join(appDataB, 'brain'), 'conv-b', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 1_000);

  const tracker = createNeoBananaTracker({ home: join(root, 'empty-home'), scanThrottleMs: 60_000 });
  const aStatus = tracker.readCurrent(t0 + 5_000, 'conv-a', 'etag-a', appDataA);
  assert.equal(aStatus.state, 'server_busy');
  assert.equal(aStatus.recentCalls5h, 1);

  const bStatus = tracker.readCurrent(t0 + 6_000, 'conv-b', 'etag-b', appDataB);
  assert.equal(bStatus.state, 'ready');
  assert.equal(bStatus.recentCalls5h, 1);
});

test('parses millisecond resets as ms instead of minutes and rejects unsupported suffixes', t => {
  assert.equal(parseDurationMs('500ms'), 500);
  assert.equal(parseDurationMs('1.5s'), 1500);
  assert.equal(parseDurationMs('2m500ms'), 120_500);
  assert.equal(parseDurationMs('0ms'), null);
  assert.equal(parseDurationMs('10minutes'), null);
  assert.equal(parseDurationMs('500us'), null);

  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T21:25:00.000Z');
  writeTranscript(brainDir, 'conv-ms-img', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 500ms.'
    }
  ], t0);
  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const imgMs = tracker.readCurrent(t0 + 100);
  assert.equal(imgMs.state, 'quota_reached');
  assert.equal(imgMs.resetAt, new Date(t0 + 500).toISOString());
  assert.equal(tracker.readCurrent(t0 + 600).state, 'ready');

  const t1 = t0 + 10_000;
  writeTranscript(brainDir, 'conv-ms-base', [
    {
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      created_at: new Date(t1).toISOString(),
      content: `<SYSTEM_MESSAGE>\n[Message] timestamp=${new Date(t1).toISOString()} sender=system content=The subagent Helper (image-generator) encountered an error: RESOURCE_EXHAUSTED (code 429): Resets in 500ms.\n</SYSTEM_MESSAGE>`
    }
  ], t1);
  const baseMs = tracker.readCurrent(t1 + 100);
  assert.equal(baseMs.state, 'quota_reached');
  assert.equal(baseMs.resetAt, new Date(t1 + 500).toISOString());
  assert.equal(tracker.readCurrent(t1 + 600).state, 'ready');

  const t2 = t1 + 10_000;
  writeTranscript(brainDir, 'conv-bad-suffix', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t2).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 10minutes.'
    }
  ], t2);
  const badSuffix = tracker.readCurrent(t2 + 1_000);
  assert.equal(badSuffix.state, 'quota_reached');
  assert.equal(badSuffix.resetAt, undefined);

  const t3 = t2 + 10_000;
  writeTranscript(brainDir, 'conv-bad-us', [
    {
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      created_at: new Date(t3).toISOString(),
      content: `<SYSTEM_MESSAGE>\n[Message] timestamp=${new Date(t3).toISOString()} sender=system content=The subagent Helper (image-generator) encountered an error: RESOURCE_EXHAUSTED (code 429): Resets in 500us.\n</SYSTEM_MESSAGE>`
    }
  ], t3);
  const badUs = tracker.readCurrent(t3 + 1_000);
  assert.equal(badUs.state, 'quota_reached');
  assert.equal(badUs.resetAt, undefined);
});

test('reuses activeEntries summaries when more than 64 recent conversations are unchanged', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-25T21:30:00.000Z');
  for (let i = 0; i < 70; i += 1) {
    writeTranscript(brainDir, `conv-${String(i).padStart(2, '0')}`, [
      { type: 'USER_INPUT', created_at: new Date(t0).toISOString(), content: `hello ${i}` }
    ], t0);
  }

  let reads = 0;
  const tracker = createNeoBananaTracker({
    directory: brainDir,
    scanThrottleMs: 0,
    readFile(path, enc) {
      reads += 1;
      return readFileSync(path, enc);
    }
  });

  tracker.readCurrent(t0 + 1_000);
  assert.equal(reads, 70);
  reads = 0;
  tracker.readCurrent(t0 + 2_000);
  assert.equal(reads, 0);
});

test('styles.css applies dark Neon Banana palette via data-theme, data-surface, and guarded media fallback', () => {
  const css = readFileSync(new URL('../sidecars/gemini_chan/styles.css', import.meta.url), 'utf8');
  assert.match(css, /:root\[data-theme="dark"\]\s+\.neo-banana-title,\s*\.neo-banana-row\[data-surface="dark"\]\s+\.neo-banana-title/);
  assert.match(css, /:root\[data-theme="dark"\]\s+\.neo-banana-pill\[data-tone="ready"\],\s*\.neo-banana-row\[data-surface="dark"\]\s+\.neo-banana-pill\[data-tone="ready"\]/);
  assert.match(css, /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/i);
  assert.match(css, /:root:not\(\[data-theme="light"\]\)\s+\.neo-banana-row:not\(\[data-surface="light"\]\)\s+\.neo-banana-title/);
  assert.match(css, /:root:not\(\[data-theme="light"\]\)\s+\.neo-banana-row:not\(\[data-surface="light"\]\)\s+\.neo-banana-pill\[data-tone="ready"\]/);
});

test('keeps cached undated step timestamp even after a later dated row is appended', t => {
  const brainDir = makeBrainDir(t);
  const firstMtime = Date.parse('2026-12-26T00:00:00.000Z');
  const laterTs = firstMtime + 3 * 3_600_000;
  const undatedError = {
    type: 'GENERIC',
    status: 'ERROR',
    content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
  };

  writeTranscript(brainDir, 'conv-undated-then-dated', [undatedError], firstMtime);
  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const initial = tracker.readCurrent(firstMtime + 60_000);
  assert.equal(initial.state, 'server_busy');
  assert.equal(initial.lastEventAt, new Date(firstMtime).toISOString());

  writeTranscript(brainDir, 'conv-undated-then-dated', [
    undatedError,
    { type: 'USER_INPUT', created_at: new Date(laterTs).toISOString(), content: 'later dated follow up' }
  ], laterTs);

  const afterDated = tracker.readCurrent(laterTs + 60_000);
  assert.equal(afterDated.state, 'ready');
  assert.equal(afterDated.lastEventAt, new Date(firstMtime).toISOString());
});

test('matches anonymous out-of-order image errors and explicit tool_call_id values accurately', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T01:00:00.000Z');
  const iso = new Date(t0).toISOString();

  // [read_file, generate_image] where anonymous image 503 arrives BEFORE anonymous read_file result.
  writeTranscript(brainDir, 'conv-anon-ooo', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: iso,
      tool_calls: [{ name: 'read_file' }, { name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: iso,
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: iso,
      content: 'file contents'
    }
  ], t0);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const busy = tracker.readCurrent(t0 + 5_000);
  assert.equal(busy.state, 'server_busy');
  assert.equal(busy.model, 'gemini-nano-banana-4');
  assert.equal(busy.recentCalls5h, 1);

  // Explicit tool_call_id matches out-of-order results without double-counting.
  const brain2 = makeBrainDir(t);
  writeTranscript(brain2, 'conv-call-id', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: iso,
      tool_calls: [
        { id: 'call-1', name: 'generate_image' },
        { id: 'call-2', name: 'read_file' }
      ]
    },
    {
      type: 'GENERIC',
      tool_call_id: 'call-2',
      status: 'DONE',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'file contents'
    },
    {
      type: 'GENERIC',
      tool_call_id: 'call-1',
      status: 'DONE',
      created_at: new Date(t0 + 2_000).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 2_000);

  const tracker2 = createNeoBananaTracker({ directory: brain2, scanThrottleMs: 0 });
  const status2 = tracker2.readCurrent(t0 + 5_000);
  assert.equal(status2.state, 'ready');
  assert.equal(status2.recentCalls5h, 1);
});

test('newer 429 supersedes older longer 429 in same scope while transient 503 carries fallbackQuota', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T02:00:00.000Z');

  // 4h 429 followed by newer 30m 429 in same image_bucket scope must NOT resurrect the 4h 429.
  writeTranscript(brainDir, 'conv-supersede-429', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 5 * 60_000).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 30m.'
    }
  ], t0 + 5 * 60_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const activeNew = tracker.readCurrent(t0 + 10 * 60_000);
  assert.equal(activeNew.state, 'quota_reached');
  assert.equal(activeNew.resetAt, new Date(t0 + 35 * 60_000).toISOString());

  const expiredNew = tracker.readCurrent(t0 + 36 * 60_000);
  assert.equal(expiredNew.state, 'ready');
  assert.equal(expiredNew.resetAt, undefined);

  // Active 429 overlaid by newer 503 exposes fallbackQuota and client restores it after 503 TTL.
  const brain2 = makeBrainDir(t);
  const reset4h = new Date(t0 + 4 * 3_600_000).toISOString();
  writeTranscript(brain2, 'conv-503-fallback-quota', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 5 * 60_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
    }
  ], t0 + 5 * 60_000);

  const tracker2 = createNeoBananaTracker({ directory: brain2, scanThrottleMs: 0 });
  const overlaid = tracker2.readCurrent(t0 + 6 * 60_000);
  assert.equal(overlaid.state, 'server_busy');
  assert.equal(overlaid.fallbackQuota?.state, 'quota_reached');
  assert.equal(overlaid.fallbackQuota?.resetAt, reset4h);

  const clientRestored = resolveEffectiveNeoBananaStatus(overlaid, t0 + 21 * 60_000);
  assert.equal(clientRestored.state, 'quota_reached');
  assert.equal(clientRestored.resetAt, reset4h);

  const clientExpired = resolveEffectiveNeoBananaStatus(overlaid, t0 + 4 * 3_600_000 + 1_000);
  assert.equal(clientExpired.state, 'ready');
});

test('mergeTranscriptSteps compares epoch ms rather than raw timestamp strings', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T10:00:00.000Z');
  const plannerRow = {
    type: 'PLANNER_RESPONSE',
    created_at: '2026-12-26T10:00:00Z',
    tool_calls: [{ name: 'generate_image' }]
  };
  const errorRow = {
    type: 'GENERIC',
    status: 'ERROR',
    created_at: '2026-12-26T10:00:00.000Z',
    content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
  };

  writeTranscript(brainDir, 'conv-epoch-ms', [plannerRow], t0, 'transcript_full.jsonl');
  writeTranscript(brainDir, 'conv-epoch-ms', [plannerRow, errorRow], t0 + 1_000, 'transcript.jsonl');

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const status = tracker.readCurrent(t0 + 5_000);
  assert.equal(status.state, 'server_busy');
  assert.equal(status.model, 'gemini-nano-banana-4');

  // Timezone-offset equivalent instant is also preserved.
  const brain2 = makeBrainDir(t);
  const offsetErrorRow = {
    ...errorRow,
    created_at: '2026-12-26T18:00:00+08:00'
  };
  writeTranscript(brain2, 'conv-tz-offset', [plannerRow], t0, 'transcript_full.jsonl');
  writeTranscript(brain2, 'conv-tz-offset', [plannerRow, offsetErrorRow], t0 + 1_000, 'transcript.jsonl');
  const tracker2 = createNeoBananaTracker({ directory: brain2, scanThrottleMs: 0 });
  assert.equal(tracker2.readCurrent(t0 + 5_000).state, 'server_busy');
});

test('transient read failures preserve last good summary and readable counterpart file', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T04:00:00.000Z');
  const fullPath = writeTranscript(brainDir, 'conv-read-err', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    }
  ], t0, 'transcript_full.jsonl');
  const compactPath = writeTranscript(brainDir, 'conv-read-err', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    }
  ], t0, 'transcript.jsonl');

  let failMode = 'none';
  let fullAttempts = 0;
  const tracker = createNeoBananaTracker({
    directory: brainDir,
    scanThrottleMs: 0,
    readFile(path, enc) {
      if (path === fullPath) fullAttempts += 1;
      if (failMode === 'all') throw new Error('EIO');
      if (failMode === 'full' && path === fullPath) throw new Error('EIO');
      return readFileSync(path, enc);
    }
  });

  assert.equal(tracker.readCurrent(t0 + 5_000).state, 'quota_reached');

  // Bump mtime so the tracker retries reading both files.
  const t1 = new Date(t0 + 10_000);
  utimesSync(fullPath, t1, t1);
  utimesSync(compactPath, t1, t1);
  failMode = 'all';
  assert.equal(tracker.readCurrent(t0 + 15_000).state, 'quota_reached');

  // Failing only full still reads healthy compact counterpart and marks key for retry.
  failMode = 'full';
  const beforePartial = fullAttempts;
  assert.equal(tracker.readCurrent(t0 + 20_000).state, 'quota_reached');
  assert.ok(fullAttempts > beforePartial);

  failMode = 'none';
  const beforeRetry = fullAttempts;
  assert.equal(tracker.readCurrent(t0 + 25_000).state, 'quota_reached');
  assert.ok(fullAttempts > beforeRetry);
});

test('negative quota cache does not thrash with 520 eligible conversations and prunes aged entries', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T00:00:00.000Z');
  const mtimeOld = t0;
  for (let i = 0; i < 520; i += 1) {
    writeTranscript(brainDir, `conv-old-${String(i).padStart(3, '0')}`, [
      { type: 'USER_INPUT', created_at: new Date(mtimeOld).toISOString(), content: `msg ${i}` }
    ], mtimeOld);
  }

  let reads = 0;
  const tracker = createNeoBananaTracker({
    directory: brainDir,
    scanThrottleMs: 0,
    lookbackMs: 6 * 3_600_000,
    quotaLookbackMs: 48 * 3_600_000,
    readFile(path, enc) {
      reads += 1;
      return readFileSync(path, enc);
    }
  });

  // At +10h all 520 sit between lookbackMs (6h) and quotaLookbackMs (48h).
  tracker.readCurrent(t0 + 10 * 3_600_000);
  assert.equal(reads, 520);
  reads = 0;
  tracker.readCurrent(t0 + 11 * 3_600_000);
  assert.equal(reads, 0);

  // At +50h all 520 are outside quotaLookbackMs and pruned with zero reads.
  reads = 0;
  tracker.readCurrent(t0 + 50 * 3_600_000);
  assert.equal(reads, 0);
});

test('compact-first skips transcript_full.jsonl for non-image chats and reads it on truncated errors', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T05:00:00.000Z');

  // Non-image conversation with truncated read_file step: compact-first must NOT read transcript_full.jsonl.
  writeTranscript(brainDir, 'conv-non-image', [
    {
      step_index: 1,
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0).toISOString(),
      content: 'large read_file result...',
      truncated_fields: ['content']
    }
  ], t0, 'transcript_full.jsonl');
  writeTranscript(brainDir, 'conv-non-image', [
    {
      step_index: 1,
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0).toISOString(),
      content: 'short preview',
      truncated_fields: ['content']
    }
  ], t0, 'transcript.jsonl');

  const reads = [];
  const tracker = createNeoBananaTracker({
    directory: brainDir,
    scanThrottleMs: 0,
    readFile(path, enc) {
      reads.push(path);
      return readFileSync(path, enc);
    }
  });
  assert.equal(tracker.readCurrent(t0 + 5_000).state, 'ready');
  assert.equal(reads.length, 1);
  assert.match(reads[0], /transcript\.jsonl$/);

  // Truncated ERROR line in transcript.jsonl MUST fall back to reading transcript_full.jsonl.
  writeTranscript(brainDir, 'conv-truncated-err', [
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      step_index: 2,
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
    }
  ], t0 + 1_000, 'transcript_full.jsonl');
  writeTranscript(brainDir, 'conv-truncated-err', [
    {
      step_index: 1,
      type: 'USER_INPUT',
      created_at: new Date(t0).toISOString(),
      content: 'make an icon'
    },
    {
      step_index: 2,
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'Encountered error...',
      truncated_fields: ['content']
    }
  ], t0 + 1_000, 'transcript.jsonl');

  reads.length = 0;
  const status = tracker.readCurrent(t0 + 6_000);
  assert.equal(status.state, 'server_busy');
  assert.equal(status.model, 'gemini-nano-banana-4');
  assert.ok(reads.some(p => /transcript_full\.jsonl$/.test(p)));
});

test('persists active 429 quota to statePath across restarts without 48h cold-start scans', t => {
  const root = makeBrainDir(t);
  const brainDir = join(root, 'brain');
  const statePath = join(root, 'neo-banana-state.json');
  const t0 = Date.parse('2026-12-26T00:00:00.000Z');
  const resetAt = new Date(t0 + 12 * 3_600_000).toISOString();

  writeTranscript(brainDir, 'conv-persist-429', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 12h.'
    }
  ], t0);

  const tracker1 = createNeoBananaTracker({ directory: brainDir, statePath, scanThrottleMs: 0 });
  const initial = tracker1.readCurrent(t0 + 60_000);
  assert.equal(initial.state, 'quota_reached');
  assert.equal(initial.resetAt, resetAt);

  // Fresh tracker at +10h (past default 6h lookback) hydrates persisted quota with 0 transcript reads.
  let reads = 0;
  const tracker2 = createNeoBananaTracker({
    directory: brainDir,
    statePath,
    scanThrottleMs: 0,
    readFile(path, enc) {
      reads += 1;
      return readFileSync(path, enc);
    }
  });
  const hydrated = tracker2.readCurrent(t0 + 10 * 3_600_000);
  assert.equal(reads, 0);
  assert.equal(hydrated.state, 'quota_reached');
  assert.equal(hydrated.resetAt, resetAt);

  // Newer success clears persisted quota and updates statePath.
  writeTranscript(brainDir, 'conv-recovery', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 + 10 * 3_600_000 + 1_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 10 * 3_600_000 + 2_000).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 10 * 3_600_000 + 2_000);

  const cleared = tracker2.readCurrent(t0 + 10 * 3_600_000 + 5_000);
  assert.equal(cleared.state, 'ready');
  const savedState = JSON.parse(readFileSync(statePath, 'utf8'));
  assert.deepEqual(savedState.scopes[brainDir].quotas, []);
  assert.equal(savedState.scopes[brainDir].clearedUntil, Date.parse(resetAt));
});

test('readCached returns immediately without sync reads and refreshes asynchronously', async t => {
  const root = makeBrainDir(t);
  const appDataA = join(root, 'host-a');
  const appDataB = join(root, 'host-b');
  const t0 = Date.parse('2026-12-26T06:00:00.000Z');

  writeTranscript(join(appDataA, 'brain'), 'conv-1', [
    { type: 'USER_INPUT', created_at: new Date(t0).toISOString(), content: 'hi' }
  ], t0);
  writeTranscript(join(appDataA, 'brain'), 'conv-bg', [
    { type: 'USER_INPUT', created_at: new Date(t0).toISOString(), content: 'bg' }
  ], t0);
  writeTranscript(join(appDataB, 'brain'), 'conv-b', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
    }
  ], t0);

  let syncReads = 0;
  let asyncReads = [];
  let releaseDelayedRead;
  const tracker = createNeoBananaTracker({
    home: join(root, 'empty-home'),
    scanThrottleMs: 10_000,
    readFile(path, enc) {
      syncReads += 1;
      return readFileSync(path, enc);
    },
    async readFileAsync(path, enc) {
      asyncReads.push(path);
      if (releaseDelayedRead && path.includes('host-a')) {
        await releaseDelayedRead;
      }
      return readFileSync(path, enc);
    }
  });

  // Cold start populates initial cache.
  assert.equal(tracker.readCached(t0 + 1_000, 'conv-1', 'etag-1', appDataA).state, 'ready');
  syncReads = 0;

  // Update background chat with 503; readCached past throttle returns cached ready with 0 sync reads.
  writeTranscript(join(appDataA, 'brain'), 'conv-bg', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 + 12_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 13_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
    }
  ], t0 + 13_000);

  const stale = tracker.readCached(t0 + 15_000, 'conv-1', 'etag-1', appDataA);
  assert.equal(stale.state, 'ready');
  assert.equal(syncReads, 0);

  const refreshed = await tracker.refreshAsync(t0 + 15_000, 'conv-1', 'etag-1', appDataA);
  assert.equal(refreshed.state, 'server_busy');
  assert.equal(refreshed.model, 'gemini-nano-banana-4');

  // Targeted refreshConversationAsync only reads conv-bg.
  asyncReads = [];
  writeTranscript(join(appDataA, 'brain'), 'conv-bg', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 + 16_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 17_000).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 17_000);
  const bgUpdated = await tracker.refreshConversationAsync('conv-bg', t0 + 18_000, appDataA);
  assert.equal(bgUpdated.state, 'ready');
  assert.ok(asyncReads.every(p => p.includes('conv-bg')));

  // Switching appDataDir mid-async-scan discards stale host-a results (including A -> B -> A).
  let resolveSlow;
  let hostAReadEntered;
  const hostAEnteredPromise = new Promise(resolve => { hostAReadEntered = resolve; });
  releaseDelayedRead = new Promise(resolve => { resolveSlow = resolve; });
  writeTranscript(join(appDataA, 'brain'), 'conv-1', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 20_000).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 2h.'
    }
  ], t0 + 20_000);
  writeTranscript(join(appDataB, 'brain'), 'conv-b', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 20_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-host-b'
    }
  ], t0 + 20_000);

  const origAsyncRead = readFileSync;
  const abaTracker = createNeoBananaTracker({
    home: join(root, 'empty-home'),
    scanThrottleMs: 10_000,
    readFile: (path, enc) => origAsyncRead(path, enc),
    async readFileAsync(path, enc) {
      if (releaseDelayedRead && path.includes('host-a') && path.includes('conv-1')) {
        hostAReadEntered();
        await releaseDelayedRead;
      }
      return origAsyncRead(path, enc);
    }
  });
  abaTracker.readCached(t0 + 21_000, 'conv-1', 'etag-a1', appDataA);
  writeTranscript(join(appDataA, 'brain'), 'conv-1', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 21_200).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 2h.'
    }
  ], t0 + 21_200);
  const slowScan = abaTracker.refreshAsync(t0 + 21_500, 'conv-1', 'etag-a1', appDataA);
  await hostAEnteredPromise;
  const bStatus = abaTracker.readCached(t0 + 21_600, 'conv-b', 'etag-b', appDataB);
  assert.equal(bStatus.state, 'server_busy');
  assert.equal(bStatus.model, 'gemini-nano-banana-host-b');

  // Switch back to host-a (A -> B -> A) after updating conv-1 to ready; gen-1 scan must be discarded.
  writeTranscript(join(appDataA, 'brain'), 'conv-1', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 + 21_700).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 21_800).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 21_800);
  const aRecovered = abaTracker.readCached(t0 + 21_900, 'conv-1', 'etag-a2', appDataA);
  assert.equal(aRecovered.state, 'ready');
  resolveSlow();
  await slowScan;
  assert.equal(abaTracker.readCached(t0 + 22_000, 'conv-1', 'etag-a2', appDataA).state, 'ready');
});

test('older async scan does not overwrite a newer targeted refresh commit', async t => {
  const root = makeBrainDir(t);
  const appData = join(root, 'host');
  const t0 = Date.parse('2026-12-26T07:00:00.000Z');

  writeTranscript(join(appData, 'brain'), 'conv-1', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
    }
  ], t0);

  let entered;
  let release;
  const enteredPromise = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  let blockFirst = true;
  const tracker = createNeoBananaTracker({
    home: join(root, 'empty-home'),
    scanThrottleMs: 10_000,
    async readFileAsync(path, enc) {
      if (blockFirst) {
        blockFirst = false;
        entered();
        await gate;
      }
      return readFileSync(path, enc);
    }
  });

  const slowScan = tracker.refreshAsync(t0 + 1_000, 'conv-1', 'etag-1', appData);
  await enteredPromise;

  writeTranscript(join(appData, 'brain'), 'conv-1', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 + 2_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 3_000).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 3_000);

  const newer = await tracker.refreshConversationAsync('conv-1', t0 + 4_000, appData);
  assert.equal(newer.state, 'ready');
  release();
  await slowScan;
  assert.equal(tracker.readCached(t0 + 5_000, 'conv-1', 'etag-2', appData).state, 'ready');
});

test('in-flight refreshConversationAsync queues a trailing read for newer activity', async t => {
  const root = makeBrainDir(t);
  const appData = join(root, 'host');
  const t0 = Date.parse('2026-12-26T07:10:00.000Z');

  writeTranscript(join(appData, 'brain'), 'conv-q', [
    { type: 'USER_INPUT', created_at: new Date(t0).toISOString(), content: 'start' }
  ], t0);

  let entered;
  let release;
  const enteredPromise = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  let blockOnce = true;
  const tracker = createNeoBananaTracker({
    home: join(root, 'empty-home'),
    scanThrottleMs: 60_000,
    async readFileAsync(path, enc) {
      if (blockOnce) {
        blockOnce = false;
        entered();
        await gate;
      }
      return readFileSync(path, enc);
    }
  });

  tracker.readCached(t0 + 1_000, 'conv-q', 'etag-1', appData);
  writeTranscript(join(appData, 'brain'), 'conv-q', [
    { type: 'USER_INPUT', created_at: new Date(t0).toISOString(), content: 'start' },
    { type: 'USER_INPUT', created_at: new Date(t0 + 1_500).toISOString(), content: 'second' }
  ], t0 + 1_500);
  const first = tracker.refreshConversationAsync('conv-q', t0 + 2_000, appData, 'conv-q:etag-2');
  await enteredPromise;

  writeTranscript(join(appData, 'brain'), 'conv-q', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 3_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
    }
  ], t0 + 3_000);
  const second = tracker.refreshConversationAsync('conv-q', t0 + 4_000, appData, 'conv-q:etag-3');
  release();
  await Promise.all([first, second]);
  const finalStatus = tracker.readCached(t0 + 5_000, 'conv-q', 'etag-3', appData);
  assert.equal(finalStatus.state, 'server_busy');
  assert.equal(finalStatus.model, 'gemini-nano-banana-4');
});

test('parses both files when only full has an image hint and never skips empty or unindexed compact', t => {
  const t0 = Date.parse('2026-12-26T08:00:00.000Z');
  const iso = new Date(t0).toISOString();

  // 1) Full has generate_image planner; compact adds hintless anonymous DONE result -> must parse both.
  const b1 = makeBrainDir(t);
  const plannerRow = { step_index: 1, type: 'PLANNER_RESPONSE', created_at: iso, tool_calls: [{ name: 'generate_image' }] };
  writeTranscript(b1, 'conv-hint-in-full', [plannerRow], t0, 'transcript_full.jsonl');
  writeTranscript(b1, 'conv-hint-in-full', [
    plannerRow,
    { step_index: 2, type: 'GENERIC', status: 'DONE', created_at: new Date(t0 + 1_000).toISOString(), content: 'done.' }
  ], t0 + 1_000, 'transcript.jsonl');
  const t1 = createNeoBananaTracker({ directory: b1, scanThrottleMs: 0 });
  const s1 = t1.readCurrent(t0 + 5_000);
  assert.equal(s1.state, 'ready');
  assert.equal(s1.recentCalls5h, 1);

  // Also verify compact-only anonymous IMAGE_SAFETY error is preserved when full has the hint.
  const b1b = makeBrainDir(t);
  writeTranscript(b1b, 'conv-hint-in-full-block', [plannerRow], t0, 'transcript_full.jsonl');
  writeTranscript(b1b, 'conv-hint-in-full-block', [
    plannerRow,
    { step_index: 2, type: 'GENERIC', status: 'ERROR', created_at: new Date(t0 + 1_000).toISOString(), content: 'Encountered error: IMAGE_SAFETY' }
  ], t0 + 1_000, 'transcript.jsonl');
  const t1b = createNeoBananaTracker({ directory: b1b, scanThrottleMs: 0 });
  const s1b = t1b.readCurrent(t0 + 5_000);
  assert.equal(s1b.state, 'blocked');
  assert.equal(s1b.errorCode, 'IMAGE_SAFETY');

  // 2) Empty compact must NOT skip full.
  const b2 = makeBrainDir(t);
  writeTranscript(b2, 'conv-empty-compact', [
    {
      step_index: 1,
      type: 'GENERIC',
      status: 'ERROR',
      created_at: iso,
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-3'
    }
  ], t0, 'transcript_full.jsonl');
  const emptyCompact = writeTranscript(b2, 'conv-empty-compact', [], t0 + 1_000, 'transcript.jsonl');
  const emptyDt = new Date(t0 + 1_000);
  utimesSync(emptyCompact, emptyDt, emptyDt);
  const t2 = createNeoBananaTracker({ directory: b2, scanThrottleMs: 0 });
  const s2 = t2.readCurrent(t0 + 5_000);
  assert.equal(s2.state, 'server_busy');
  assert.equal(s2.model, 'gemini-nano-banana-3');

  // 3) Unindexed compact (no step_index) must NOT skip full.
  const b3 = makeBrainDir(t);
  writeTranscript(b3, 'conv-unindexed-compact', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: iso,
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
    }
  ], t0, 'transcript_full.jsonl');
  writeTranscript(b3, 'conv-unindexed-compact', [
    { type: 'USER_INPUT', created_at: new Date(t0 + 1_000).toISOString(), content: 'ordinary message' }
  ], t0 + 1_000, 'transcript.jsonl');
  const t3 = createNeoBananaTracker({ directory: b3, scanThrottleMs: 0 });
  const s3 = t3.readCurrent(t0 + 5_000);
  assert.equal(s3.state, 'server_busy');
  assert.equal(s3.model, 'gemini-nano-banana-4');
});

test('cleared quota watermark prevents resurrection after recovery conversation ages out', t => {
  const root = makeBrainDir(t);
  const brainDir = join(root, 'brain');
  const statePath = join(root, 'neo-banana-state.json');
  const t0 = Date.parse('2026-12-26T00:00:00.000Z');

  // Conversation A hits a 12h 429 at t0.
  writeTranscript(brainDir, 'conv-a', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 12h.'
    }
  ], t0);

  // Conversation B succeeds at t0 + 1h.
  writeTranscript(brainDir, 'conv-b', [
    {
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0 + 3_600_000).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 3_600_000 + 2_000).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 3_600_000 + 2_000);

  const tracker = createNeoBananaTracker({ directory: brainDir, statePath, scanThrottleMs: 0 });
  assert.equal(tracker.readCurrent(t0 + 2 * 3_600_000).state, 'ready');

  // At t0 + 8h, conversation B is past the 6h lookback, yet A's cleared 12h quota must NOT resurrect.
  assert.equal(tracker.readCurrent(t0 + 8 * 3_600_000).state, 'ready');

  // Also stays ready across restart with statePath.
  const restarted = createNeoBananaTracker({ directory: brainDir, statePath, scanThrottleMs: 0 });
  assert.equal(restarted.readCurrent(t0 + 8 * 3_600_000).state, 'ready');
});

test('missing or corrupt statePath still performs 48h recovery scan for active long quotas', t => {
  const root = makeBrainDir(t);
  const brainDir = join(root, 'brain');
  const statePath = join(root, 'neo-banana-state.json');
  const t0 = Date.parse('2026-12-26T00:00:00.000Z');
  const expectedResetAt = new Date(t0 + 8 * 3_600_000).toISOString();

  writeTranscript(brainDir, 'conv-8h', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 8h.'
    }
  ], t0);

  const missingTracker = createNeoBananaTracker({ directory: brainDir, statePath, scanThrottleMs: 0 });
  const foundMissing = missingTracker.readCurrent(t0 + 7 * 3_600_000);
  assert.equal(foundMissing.state, 'quota_reached');
  assert.equal(foundMissing.resetAt, expectedResetAt);

  // Corrupt state file triggers recovery scan too.
  const corruptPath = join(root, 'corrupt-state.json');
  writeFileSync(corruptPath, '{not valid json', 'utf8');
  const corruptTracker = createNeoBananaTracker({ directory: brainDir, statePath: corruptPath, scanThrottleMs: 0 });
  const foundCorrupt = corruptTracker.readCurrent(t0 + 7 * 3_600_000);
  assert.equal(foundCorrupt.state, 'quota_reached');
  assert.equal(foundCorrupt.resetAt, expectedResetAt);
});

test('partial read failure preserves newer cached event over older nonempty counterpart', t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T09:00:00.000Z');
  const fullPath = writeTranscript(brainDir, 'conv-partial-newer', [
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      step_index: 2,
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'Saved image.'
    },
    {
      step_index: 3,
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0 + 60_000).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-4'
    }
  ], t0 + 60_000, 'transcript_full.jsonl');

  const compactPath = writeTranscript(brainDir, 'conv-partial-newer', [
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      created_at: new Date(t0).toISOString(),
      tool_calls: [{ name: 'generate_image' }]
    },
    {
      step_index: 2,
      type: 'GENERIC',
      status: 'DONE',
      created_at: new Date(t0 + 1_000).toISOString(),
      content: 'Saved image.'
    }
  ], t0 + 1_000, 'transcript.jsonl');

  let failFull = false;
  const tracker = createNeoBananaTracker({
    directory: brainDir,
    scanThrottleMs: 0,
    readFile(path, enc) {
      if (failFull && path === fullPath) throw new Error('EIO');
      return readFileSync(path, enc);
    }
  });
  assert.equal(tracker.readCurrent(t0 + 70_000).state, 'server_busy');

  failFull = true;
  const t1 = new Date(t0 + 80_000);
  utimesSync(fullPath, t1, t1);
  utimesSync(compactPath, t1, t1);
  assert.equal(tracker.readCurrent(t0 + 90_000).state, 'server_busy');
});

test('persisted state uses lockState, preserves other scopes, and retries after write failure', t => {
  const root = makeBrainDir(t);
  const brainDir = join(root, 'brain');
  const statePath = join(root, 'neo-banana-state.json');
  const t0 = Date.parse('2026-12-26T10:00:00.000Z');

  writeTranscript(brainDir, 'conv-lock', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 4h.'
    }
  ], t0);

  let lockCalls = 0;
  let failWrite = true;
  let backing = { version: 1, scopes: { '/other/scope': { quotas: [], updatedAt: t0 } } };
  const tracker = createNeoBananaTracker({
    directory: brainDir,
    statePath,
    scanThrottleMs: 0,
    lockState(_path, fn) {
      lockCalls += 1;
      return fn();
    },
    readState: () => structuredClone(backing),
    writeState(_path, next) {
      if (failWrite) throw new Error('ENOSPC');
      backing = structuredClone(next);
    }
  });

  assert.equal(tracker.readCurrent(t0 + 10_000).state, 'quota_reached');
  assert.equal(lockCalls, 1);
  assert.equal(backing.scopes[brainDir], undefined);

  // Retry succeeds without changing transcript state.
  failWrite = false;
  assert.equal(tracker.readCurrent(t0 + 20_000).state, 'quota_reached');
  assert.equal(lockCalls, 2);
  assert.ok(backing.scopes['/other/scope']);
  assert.equal(backing.scopes[brainDir].quotas.length, 1);
});

test('argumentless refreshAsync keeps the selected isolated scope instead of reverting to default host', async t => {
  const root = makeBrainDir(t);
  const appDataDefault = join(root, 'default');
  const appDataIsolated = join(root, 'isolated');
  const t0 = Date.parse('2026-12-26T11:00:00.000Z');

  writeTranscript(join(appDataDefault, 'brain'), 'conv-default', [
    { type: 'USER_INPUT', created_at: new Date(t0).toISOString(), content: 'default host' }
  ], t0);
  writeTranscript(join(appDataIsolated, 'brain'), 'conv-iso', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image failed to generate: transport error (Unavailable, HTTP 503): No capacity available for model gemini-nano-banana-iso'
    }
  ], t0);

  const tracker = createNeoBananaTracker({ home: appDataDefault, scanThrottleMs: 60_000 });
  const initial = tracker.readCached(t0 + 1_000, 'conv-iso', 'etag-1', appDataIsolated);
  assert.equal(initial.state, 'server_busy');
  assert.equal(initial.model, 'gemini-nano-banana-iso');

  const periodic = await tracker.refreshAsync(t0 + 16_000);
  assert.equal(periodic.state, 'server_busy');
  assert.equal(periodic.model, 'gemini-nano-banana-iso');
});

test('handles oversized reset durations safely and avoids unhandled rejections on scan cleanup', async t => {
  const brainDir = makeBrainDir(t);
  const t0 = Date.parse('2026-12-26T12:00:00.000Z');
  writeTranscript(brainDir, 'conv-huge-reset', [
    {
      type: 'GENERIC',
      status: 'ERROR',
      created_at: new Date(t0).toISOString(),
      content: 'Encountered error in step execution: image generation quota exceeded, try again later: RESOURCE_EXHAUSTED (code 429): Your quota will reset after 999999999999999h.'
    }
  ], t0);

  const tracker = createNeoBananaTracker({ directory: brainDir, scanThrottleMs: 0 });
  const huge = tracker.readCurrent(t0 + 1_000);
  assert.equal(huge.state, 'quota_reached');
  assert.equal(huge.resetAt, undefined);

  let unhandled = false;
  const onUnhandled = () => { unhandled = true; };
  process.once('unhandledRejection', onUnhandled);
  try {
    const failingTracker = createNeoBananaTracker({
      directory: brainDir,
      scanThrottleMs: 0,
      async readdirAsync() {
        throw new Error('BOOM');
      }
    });
    const result = await failingTracker.refreshAsync(t0 + 2_000);
    assert.equal(result.state, 'ready');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(unhandled, false);
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
  }
});
