// node --test tjstack/hooks
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { apply, fresh, claudeUsage, replyCost, testResult } = require('./metrics')
const { boardHtml } = require('./board')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tjstack-metrics-'))
const reply = (id, model, usage) => JSON.stringify({ type: 'assistant', message: { id, model, usage } })

test('reply cost follows the price list, fast mode doubles, unknown model is unpriced', () => {
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 }
  assert.strictEqual(replyCost('claude-opus-5-5', u), 4 + 20 + 0.2 + 5)
  assert.strictEqual(replyCost('claude-opus-5-5[1m]', { ...u, speed: 'fast' }), 2 * (4 + 20 + 0.2 + 5))
  assert.strictEqual(replyCost('gpt-9', u), null)
})

test('claude usage counts each reply once and sums subagent transcripts', () => {
  const main = path.join(tmp, 'main.jsonl')
  const sub = path.join(tmp, 'sub.jsonl')
  const u = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 }
  fs.writeFileSync(main, [reply('a', 'claude-opus-5-5', u), reply('a', 'claude-opus-5-5', u), 'not json "usage"', reply('b', 'claude-opus-5-5', u)].join('\n'))
  fs.writeFileSync(sub, reply('c', 'claude-haiku-5-5', u))
  const r = claudeUsage([main, sub, path.join(tmp, 'missing.jsonl')])
  assert.deepStrictEqual(r.tokens, { input: 30, output: 15, cacheRead: 300, cacheWrite: 0 })
  assert.strictEqual(r.model, 'claude-opus-5-5')
  assert.ok(r.cost > 0)
})

test('test results from runner output and exit status', () => {
  assert.deepStrictEqual(testResult('# pass 7\n# fail 0', false), { state: 'pass', passed: 7, failed: 0 })
  assert.strictEqual(testResult('3 passed, 1 failed in 0.2s', false).state, 'fail')
  assert.strictEqual(testResult('FAIL src/a.test.ts', false).state, 'fail')
  assert.strictEqual(testResult('whatever', true).state, 'fail')
})

test('a cursor session: prompt, test run, edit, stop', () => {
  const base = { conversation_id: 'c1', model: 'gpt-5', workspace_roots: [tmp] }
  let s = fresh('cursor', 'c1', 0)
  s = apply('cursor', { ...base, hook_event_name: 'beforeSubmitPrompt', prompt: 'Fix the parser\nmore' }, s, 1000)
  s = apply('cursor', { ...base, hook_event_name: 'afterShellExecution', command: 'npm test', output: '12 passing' }, s, 2000)
  assert.deepStrictEqual(s.tests, { state: 'pass', passed: 12, failed: null })
  s = apply('cursor', { ...base, hook_event_name: 'afterFileEdit', file_path: '/x/a.js', edits: [] }, s, 3000)
  assert.strictEqual(s.tests.state, 'stale')
  s = apply('cursor', { ...base, hook_event_name: 'stop', status: 'completed', loop_count: 0 }, s, 6000)
  assert.strictEqual(s.name, 'Fix the parser')
  assert.strictEqual(s.model, 'gpt-5')
  assert.strictEqual(s.turns, 1)
  assert.strictEqual(s.agentMs, 5000)
  assert.strictEqual(s.cost, null)
  assert.deepStrictEqual(s.files, ['/x/a.js'])
})

test('a cursor CLI session: only sessionEnd, name and turns from the transcript', () => {
  const transcript = path.join(tmp, 'cursor.jsonl')
  fs.writeFileSync(transcript, [
    JSON.stringify({ role: 'user', message: { content: [{ type: 'text', text: '<timestamp>x</timestamp>\n<user_query>\nSay hi\nplease\n</user_query>' }] } }),
    JSON.stringify({ role: 'assistant', message: { content: [{ type: 'text', text: 'Hi' }] } }),
    JSON.stringify({ type: 'turn_ended', status: 'success' }),
  ].join('\n'))
  const s = apply('cursor', { conversation_id: 'c2', hook_event_name: 'sessionEnd', duration_ms: 4200, transcript_path: transcript }, fresh('cursor', 'c2', 0), 1)
  assert.strictEqual(s.name, 'Say hi')
  assert.strictEqual(s.turns, 1)
  assert.strictEqual(s.agentMs, 4200)
  // After stop has timed the turns (the IDE), sessionEnd keeps that time.
  const timed = apply('cursor', { conversation_id: 'c2', hook_event_name: 'sessionEnd', duration_ms: 999999 }, { ...s, agentMs: 3000 }, 2)
  assert.strictEqual(timed.agentMs, 3000)
})

test('a claude session: a failing test run, then stop reads the transcript', () => {
  const transcript = path.join(tmp, 's1.jsonl')
  fs.writeFileSync(transcript, reply('m', 'claude-sonnet-5-5', { input_tokens: 1000, output_tokens: 1000 }))
  const base = { session_id: 's1', cwd: tmp, transcript_path: transcript }
  let s = fresh('claude', 's1', 0)
  s = apply('claude', { ...base, hook_event_name: 'UserPromptSubmit', prompt: '/tjstack:retro' }, s, 0)
  assert.strictEqual(s.name, '')
  s = apply('claude', { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'pytest -q' }, error: '2 failed, 5 passed' }, s, 10)
  assert.deepStrictEqual(s.tests, { state: 'fail', passed: 5, failed: 2 })
  s = apply('claude', { ...base, hook_event_name: 'Stop' }, s, 500)
  assert.strictEqual(s.agentMs, 500)
  assert.strictEqual(s.tokens.output, 1000)
  assert.strictEqual(s.cost, (1000 * 2 + 1000 * 10) / 1e6)
})

test('an antigravity session: PreInvocation gates on invocationNum 0, PostToolUse tracks tests and edits, Stop ends turn', () => {
  const base = { conversationId: 'ag1', modelName: 'gemini-3-pro', cwd: tmp, workspacePaths: [tmp] }
  let s = fresh('antigravity', 'ag1', 0)
  s = apply('antigravity', { ...base, hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'Add Antigravity support\ndetails' }, s, 1000)
  // Follow-up model call in the same turn must not reset turnStart.
  s = apply('antigravity', { ...base, hookEventName: 'PreInvocation', invocationNum: 1, lastUserInput: 'Add Antigravity support' }, s, 2500)
  s = apply('antigravity', { ...base, hookEventName: 'PostToolUse', toolCall: { name: 'run_command', args: { CommandLine: 'npm test' } } }, s, 3000)
  assert.strictEqual(s.tests.state, 'pass')
  s = apply('antigravity', { ...base, hookEventName: 'PostToolUse', toolCall: { name: 'replace_file_content', args: { TargetFile: '/x/app.js' } } }, s, 3500)
  assert.strictEqual(s.tests.state, 'stale')
  s = apply('antigravity', { ...base, hookEventName: 'PostToolUse', toolCall: { name: 'run_command', args: { CommandLine: 'pytest -q' } }, error: 'exit status 1' }, s, 4000)
  assert.strictEqual(s.tests.state, 'fail')
  s = apply('antigravity', { ...base, hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL' }, s, 6000)
  assert.strictEqual(s.name, 'Add Antigravity support')
  assert.strictEqual(s.model, 'gemini-3-pro')
  assert.strictEqual(s.turns, 1)
  assert.strictEqual(s.agentMs, 5000)
  assert.deepStrictEqual(s.files, ['/x/app.js'])
})

test('an opencode session: prompt, shell and edit tools, then the idle event carries native tokens and cost', () => {
  const base = { cwd: tmp, model: 'claude-sonnet-5-5' }
  let s = fresh('opencode', 'ses_oc1', 0)
  s = apply('opencode', { ...base, hook_event_name: 'UserPromptSubmit', prompt: 'Add OpenCode support\ndetails' }, s, 1000)
  s = apply('opencode', { ...base, hook_event_name: 'PostToolUse', tool_name: 'shell', tool_input: { command: 'node --test' }, tool_output: '# pass 4\n# fail 0' }, s, 2000)
  assert.deepStrictEqual(s.tests, { state: 'pass', passed: 4, failed: 0 })
  s = apply('opencode', { ...base, hook_event_name: 'PostToolUse', tool_name: 'edit', tool_input: { path: '/x/app.js' } }, s, 2500)
  assert.strictEqual(s.tests.state, 'stale')
  s = apply('opencode', { ...base, hook_event_name: 'PostToolUse', tool_name: 'shell', tool_input: { command: 'pytest -q' }, tool_output: '', error: true }, s, 3000)
  assert.strictEqual(s.tests.state, 'fail')
  s = apply('opencode', { ...base, hook_event_name: 'Stop', cost: 0.5, tokens: { input: 1000, output: 200, reasoning: 50, cache: { read: 300, write: 40 } } }, s, 6000)
  assert.strictEqual(s.name, 'Add OpenCode support')
  assert.strictEqual(s.model, 'claude-sonnet-5-5')
  assert.strictEqual(s.turns, 1)
  assert.strictEqual(s.agentMs, 5000)
  assert.deepStrictEqual(s.files, ['/x/app.js'])
  assert.strictEqual(s.cost, 0.5)
  assert.strictEqual(s.lastTurnCost, 0.5)
  assert.deepStrictEqual(s.tokens, { input: 1000, output: 250, cacheRead: 300, cacheWrite: 40 })
  s = apply('opencode', { ...base, hook_event_name: 'Stop', cost: 0.75, tokens: { input: 1500, output: 300, reasoning: 0, cache: { read: 400, write: 40 } } }, s, 7000)
  assert.strictEqual(s.lastTurnCost, 0.25)
  assert.strictEqual(s.turns, 2)
})

test('the board keeps names as data, never markup', () => {
  const html = boardHtml([{ ...fresh('claude', 'x', 0), name: '</script><img src=x onerror=alert(1)>', files: ['/secret/path.js'] }], 0)
  assert.ok(!html.includes('</script><img'))
  assert.ok(!html.includes('/secret/path.js'))
})
