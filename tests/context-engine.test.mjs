import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseContext } from '../sidecars/gemini_chan/context.mjs';

function assertBucketInvariants(ctx) {
  const sum =
    ctx.buckets.messages.tokens +
    ctx.buckets.replies.tokens +
    ctx.buckets.tools.tokens +
    ctx.buckets.system.tokens;
  assert.equal(sum, ctx.usedTokens);
  assert.ok(ctx.buckets.messages.tokens >= 0);
  assert.ok(ctx.buckets.replies.tokens >= 0);
  assert.ok(ctx.buckets.tools.tokens >= 0);
  assert.ok(ctx.buckets.system.tokens >= 0);
  const topToolSum = ctx.topTools.reduce((total, tool) => total + tool.tokens, 0);
  assert.ok(topToolSum <= ctx.buckets.tools.tokens);
}

test('alternating model switches do not ratchet system bucket (low-start and high-start)', () => {
  for (const startHigh of [false, true]) {
    const steps = [];
    const lowBase = 20_000;
    const highBase = 46_000;
    let dyn = 0;

    steps.push({ type: 'USER_INPUT', content: 'start task' });
    dyn += 6;
    const initModel = startHigh ? 'gemini-4-neon-medium' : 'gemini-4-hydrogen-high';
    const initBase = startHigh ? highBase : lowBase;
    steps.push({
      type: 'PLANNER_RESPONSE',
      model: initModel,
      input_tokens: initBase + dyn,
      cache_read_tokens: 0,
      output_tokens: 500,
      content: 'ok',
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/0.ts' } }]
    });
    dyn += 500;

    for (let i = 1; i <= 44; i += 1) {
      const toolText = 'const x = 123456789;\n'.repeat(180);
      steps.push({ type: 'GENERIC', content: toolText });
      dyn += 1_300;
      const isHigh = startHigh ? i % 2 === 0 : i % 2 === 1;
      const model = isHigh ? 'gemini-4-neon-medium' : 'gemini-4-hydrogen-high';
      const base = isHigh ? highBase : lowBase;
      if (i % 4 === 0) {
        steps.push({ type: 'SYSTEM_MESSAGE', source: 'SYSTEM', content: 'sys '.repeat(250) });
        dyn += 270;
      }
      steps.push({
        type: 'PLANNER_RESPONSE',
        model,
        input_tokens: base + dyn,
        cache_read_tokens: 0,
        output_tokens: 300,
        content: 'step',
        tool_calls: [{ name: 'read_file', args: { Path: `/tmp/${i}.ts` } }]
      });
      dyn += 300;
    }

    const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
    assert.ok(ctx);
    assertBucketInvariants(ctx);
    assert.equal(ctx.compactionCount, 0, `unexpected compaction for startHigh=${startHigh}`);
    const lastBase = startHigh ? highBase : lowBase;
    assert.ok(
      ctx.buckets.system.tokens <= lastBase + 4_000,
      `system inflated to ${ctx.buckets.system.tokens} (lastBase=${lastBase}) for startHigh=${startHigh}`
    );
    assert.ok(
      ctx.buckets.tools.tokens >= 65_000,
      `tools eroded to ${ctx.buckets.tools.tokens} for startHigh=${startHigh}`
    );
  }
});

test('model-switch prompt oscillations with missing step.model do not ratchet or falsely compact', () => {
  const steps = [];
  let dyn = 100;
  steps.push({ type: 'USER_INPUT', content: 'u'.repeat(350) });
  steps.push({
    type: 'PLANNER_RESPONSE',
    input_tokens: 20_000 + dyn,
    cache_read_tokens: 0,
    output_tokens: 400,
    tool_calls: [{ name: 'run_command', args: { CommandLine: 'ls' } }]
  });
  dyn += 400;

  for (let i = 1; i <= 44; i += 1) {
    steps.push({ type: 'GENERIC', content: 'a'.repeat(3850) });
    dyn += 1_000;
    const base = i % 2 === 1 ? 46_000 : 20_000;
    steps.push({
      type: 'PLANNER_RESPONSE',
      input_tokens: base + dyn,
      cache_read_tokens: 0,
      output_tokens: 200,
      tool_calls: [{ name: 'run_command', args: { CommandLine: 'ls' } }]
    });
    dyn += 200;
  }

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 0);
  assert.ok(ctx.buckets.system.tokens <= 22_000, `system ratcheted to ${ctx.buckets.system.tokens}`);
  assert.ok(ctx.buckets.tools.tokens >= 44_000, `tools eroded to ${ctx.buckets.tools.tokens}`);
});

test('single-model dense tool underestimation attributes surplus to tools and keeps replies exact', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'inspect files' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-carbon-high',
      input_tokens: 20_000,
      cache_read_tokens: 0,
      output_tokens: 5_000,
      thinking: 't'.repeat(16_000),
      content: 'reading',
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/big.ts' } }]
    },
    { type: 'GENERIC', content: 'x'.repeat(38_500) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-carbon-high',
      input_tokens: 40_000,
      cache_read_tokens: 0,
      output_tokens: 200,
      content: 'done'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 0);
  assert.ok(ctx.buckets.system.tokens <= 20_500, `system leaked to ${ctx.buckets.system.tokens}`);
  assert.ok(ctx.buckets.tools.tokens >= 14_500, `tools undercounted at ${ctx.buckets.tools.tokens}`);
  assert.ok(ctx.topTools[0].tokens >= 14_500, `topTools did not scale up: ${ctx.topTools[0].tokens}`);
  assert.equal(ctx.buckets.replies.tokens, 5_183);
});

test('multi-image media underestimation attributes surplus to messages bucket', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'initial' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 20_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'ok'
    },
    {
      type: 'USER_INPUT',
      content: 'look at screenshots',
      media: [{}, {}, {}]
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 24_900,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'seen'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.ok(ctx.buckets.messages.tokens >= 4_500, `messages got ${ctx.buckets.messages.tokens}`);
  assert.ok(ctx.buckets.system.tokens <= 20_500, `system leaked to ${ctx.buckets.system.tokens}`);
});

test('early downward and upward model switches avoid crushing dynamic buckets and leave zero residue', () => {
  const down = [
    { type: 'USER_INPUT', content: 'a'.repeat(1_000) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 45_000,
      cache_read_tokens: 0,
      output_tokens: 2_000,
      content: 'plan',
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/a.ts' } }]
    },
    { type: 'GENERIC', content: 'b'.repeat(7_700) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 21_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'exec'
    }
  ];
  const downCtx = parseContext(down.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(downCtx);
  assertBucketInvariants(downCtx);
  assert.ok(downCtx.buckets.messages.tokens > 0);
  assert.ok(downCtx.buckets.replies.tokens > 0);
  assert.ok(downCtx.buckets.tools.tokens > 0);

  const upAndBack = [
    { type: 'USER_INPUT', content: 'start' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 18_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'ok'
    },
    { type: 'USER_INPUT', content: 'u'.repeat(380) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 38_105,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'ok'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 18_205,
      cache_read_tokens: 0,
      output_tokens: 50,
      content: 'back'
    }
  ];
  const upCtx = parseContext(upAndBack.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(upCtx);
  assertBucketInvariants(upCtx);
  assert.equal(upCtx.compactionCount, 0);
  assert.ok(upCtx.buckets.messages.tokens < 500, `messages inflated to ${upCtx.buckets.messages.tokens}`);
  assert.ok(upCtx.buckets.system.tokens <= 18_200, `system left residue: ${upCtx.buckets.system.tokens}`);
});

test('CHECKPOINT retention, trailing CHECKPOINT at EOF, and implicit compaction preserve dynamic proportions', () => {
  const cpRetained = [
    { type: 'USER_INPUT', content: 'u'.repeat(3_850) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 25_000,
      cache_read_tokens: 0,
      output_tokens: 1_000,
      content: 'working',
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/a.ts' } }]
    },
    { type: 'GENERIC', content: 'c'.repeat(38_500) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 36_000,
      cache_read_tokens: 0,
      output_tokens: 500,
      content: 'checkpointing'
    },
    { type: 'CHECKPOINT', output_tokens: 2_000 },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 30_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'resumed'
    }
  ];
  const cpCtx = parseContext(cpRetained.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(cpCtx);
  assertBucketInvariants(cpCtx);
  assert.equal(cpCtx.compactionCount, 1);
  assert.equal(cpCtx.compactionSavedTokens, 6_500);
  assert.ok(cpCtx.buckets.tools.tokens > 0);
  assert.ok(cpCtx.buckets.messages.tokens > 0);

  const cpEof = cpRetained.slice(0, -1);
  const cpEofCtx = parseContext(cpEof.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(cpEofCtx);
  assertBucketInvariants(cpEofCtx);
  assert.equal(cpEofCtx.compactionCount, 1);
  assert.equal(cpEofCtx.cacheHitRate, 0);

  const implicit = [
    { type: 'USER_INPUT', content: 'build feature' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 30_000,
      cache_read_tokens: 0,
      output_tokens: 2_000,
      content: 'ok',
      tool_calls: [{ name: 'edit_file', args: { Path: '/tmp/a.ts' } }]
    },
    { type: 'GENERIC', content: 'z'.repeat(38_500) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 240_000,
      cache_read_tokens: 0,
      output_tokens: 500,
      content: 'huge'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 35_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'small'
    }
  ];
  const impCtx = parseContext(implicit.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(impCtx);
  assertBucketInvariants(impCtx);
  assert.equal(impCtx.compactionCount, 1);
  assert.ok(impCtx.buckets.tools.tokens >= 4_500);
  assert.ok(impCtx.buckets.system.tokens <= 30_000);
});

test('prime-number rounding across 100 turns and un-ledgered streaming PLANNER_RESPONSE tool alignment', () => {
  const steps = [{ type: 'USER_INPUT', content: 'tiny user msg 12345' }];
  let prompt = 20_007;
  steps.push({
    type: 'PLANNER_RESPONSE',
    model: 'gemini-4-neon-medium',
    input_tokens: prompt,
    cache_read_tokens: 0,
    output_tokens: 131,
    content: 'hi'
  });
  for (let i = 0; i < 100; i += 1) {
    steps.push({
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 0,
      output_tokens: 0,
      tool_calls: [{ name: i % 2 === 0 ? 'read_file' : 'grep_search', args: { i } }]
    });
    steps.push({ type: 'GENERIC', content: 'k'.repeat(77) });
    prompt += i % 2 === 0 ? 19 : 23;
    steps.push({
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: prompt,
      cache_read_tokens: 0,
      output_tokens: 17,
      content: 'ok'
    });
  }

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.ok(ctx.buckets.messages.tokens > 0, 'small messages bucket decayed to zero');
  assert.ok(ctx.topTools.some(t => t.name === 'read_file'));
  assert.ok(ctx.topTools.some(t => t.name === 'grep_search'));
});

test('path-independence: single-model vs 20 round-trip switches produce identical buckets and topTools', () => {
  const build = oscillate => {
    const steps = [{ type: 'USER_INPUT', content: 'start path test' }];
    let dyn = 0;
    steps.push({
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 20_000,
      cache_read_tokens: 0,
      output_tokens: 200,
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/a.ts' } }]
    });
    dyn += 200;

    for (let i = 1; i <= 40; i += 1) {
      steps.push({ type: 'GENERIC', content: 'x'.repeat(3850) });
      dyn += 1_000;
      const onNeon = oscillate && i % 2 === 1;
      steps.push({
        type: 'PLANNER_RESPONSE',
        model: onNeon ? 'gemini-4-neon-medium' : 'gemini-4-hydrogen-high',
        input_tokens: (onNeon ? 46_000 : 20_000) + dyn,
        cache_read_tokens: 0,
        output_tokens: 150,
        tool_calls: [{ name: i % 3 === 0 ? 'run_command' : 'read_file', args: { i } }]
      });
      dyn += 150;
    }
    return parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  };

  const single = build(false);
  const switched = build(true);
  assert.ok(single && switched);
  assertBucketInvariants(single);
  assertBucketInvariants(switched);
  assert.equal(single.compactionCount, 0);
  assert.equal(switched.compactionCount, 0);
  assert.deepEqual(switched.buckets, single.buckets);
  assert.deepEqual(switched.topTools, single.topTools);
});

test('consecutive CHECKPOINTs and CHECKPOINT with input_tokens preserve exact savings', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'start' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 100_000,
      cache_read_tokens: 0,
      output_tokens: 500,
      content: 'turn 1'
    },
    { type: 'CHECKPOINT', input_tokens: 90_000, cache_read_tokens: 0, output_tokens: 2_000 },
    { type: 'CHECKPOINT', output_tokens: 1_500 },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 20_000,
      cache_read_tokens: 0,
      output_tokens: 300,
      content: 'after'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 2);
  assert.equal(ctx.compactionSavedTokens, 81_992);
});

test('sub-100k calibrated model-switch compaction (80k Neon -> 25k Hydrogen) triggers compaction and retains tools', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'init' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 46_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'ok'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 20_100,
      cache_read_tokens: 0,
      output_tokens: 100,
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/a.ts' } }]
    },
    { type: 'GENERIC', content: 'd'.repeat(38_500) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 80_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'big'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 25_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'compacted'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 1);
  assert.ok(ctx.buckets.tools.tokens > 0);
});

test('lower-uncertainty offset refinement converges after initial large-tail switch', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'start' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 20_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/big.ts' } }]
    },
    { type: 'GENERIC', content: 'a'.repeat(77_000) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 46_000 + 20_100,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'switched with huge tail'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 20_000 + 20_200,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'back'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 46_000 + 20_300,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'on neon'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 0);
  assert.ok(
    Math.abs(ctx.buckets.system.tokens - 46_000) < 500,
    `expected system near 46k, got ${ctx.buckets.system.tokens}`
  );
  assert.ok(ctx.buckets.tools.tokens >= 19_500);
});

test('same-model 20k thought-pruning drop (120k -> 100k) does not trigger false compaction', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'analyze' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 20_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'ok'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 120_000,
      cache_read_tokens: 0,
      output_tokens: 20_000,
      thinking: 't'.repeat(60_000),
      content: 'done thinking'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 100_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'next turn'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 0);
});

test('post-CHECKPOINT resume on uncalibrated higher-base model does not inflate retained messages or replies', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'u'.repeat(1_925) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 20_500,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'before checkpoint'
    },
    { type: 'CHECKPOINT', output_tokens: 1_000 },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 47_600,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'resumed on neon'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 1);
  assert.ok(ctx.buckets.messages.tokens < 1_000, `messages inflated to ${ctx.buckets.messages.tokens}`);
  assert.equal(ctx.buckets.replies.tokens, 200);
});

test('same-model implicit compaction below Turn-1 anchorBase retains dynamic tools', () => {
  const steps = [
    { type: 'USER_INPUT', content: 'start' },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 30_000,
      cache_read_tokens: 0,
      output_tokens: 500,
      content: 'reading',
      tool_calls: [{ name: 'read_file', args: { Path: '/tmp/a.ts' } }]
    },
    { type: 'GENERIC', content: 'x'.repeat(38_500) },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 100_000,
      cache_read_tokens: 0,
      output_tokens: 200,
      content: 'large'
    },
    {
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-medium',
      input_tokens: 25_000,
      cache_read_tokens: 0,
      output_tokens: 100,
      content: 'compacted below turn-1 base'
    }
  ];

  const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
  assert.ok(ctx);
  assertBucketInvariants(ctx);
  assert.equal(ctx.compactionCount, 1);
  assert.ok(ctx.buckets.tools.tokens > 0, 'tools wiped to zero');
  assert.ok(ctx.buckets.system.tokens <= 22_000, `system kept too much: ${ctx.buckets.system.tokens}`);
});

test('same-model implicit compactions (70k -> 30k and 200k -> 120k) are detected', () => {
  for (const [before, after] of [[70_000, 30_000], [200_000, 120_000]]) {
    const steps = [
      { type: 'USER_INPUT', content: 'start' },
      {
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-medium',
        input_tokens: 20_000,
        cache_read_tokens: 0,
        output_tokens: 200,
        content: 'init',
        tool_calls: [{ name: 'read_file', args: { Path: '/tmp/a.ts' } }]
      },
      { type: 'GENERIC', content: 'x'.repeat(20_000) },
      {
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-medium',
        input_tokens: before,
        cache_read_tokens: 0,
        output_tokens: 200,
        content: 'before drop'
      },
      {
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-medium',
        input_tokens: after,
        cache_read_tokens: 0,
        output_tokens: 100,
        content: 'after drop'
      }
    ];
    const ctx = parseContext(steps.map(s => JSON.stringify(s)).join('\n'));
    assert.ok(ctx);
    assertBucketInvariants(ctx);
    assert.equal(ctx.compactionCount, 1, `expected compaction for ${before} -> ${after}`);
    assert.equal(ctx.compactionSavedTokens, before - after);
    assert.ok(ctx.buckets.tools.tokens > 0, `expected tools retained for ${before} -> ${after}`);
  }
});
