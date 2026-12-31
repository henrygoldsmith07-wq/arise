import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness, sampleStore } from './helpers.mjs';
import { TOOLS } from '../src/tools.mjs';

describe('MCP protocol', () => {
  let h;
  before(() => {
    h = makeHarness({ seed: sampleStore() });
  });
  after(() => h.cleanup());

  it('initialize negotiates the protocol version and advertises capabilities', async () => {
    const res = await h.rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '0.0.1' },
    });
    assert.equal(res.jsonrpc, '2.0');
    assert.equal(res.result.protocolVersion, '2025-06-18');
    assert.equal(res.result.serverInfo.name, 'arise-mcp');
    assert.equal(res.result.capabilities.tools.listChanged, false);
    assert.ok(res.result.capabilities.resources);
    assert.ok(res.result.capabilities.prompts);
    assert.match(res.result.instructions, /get_training_context/);
  });

  it('falls back to the latest version for an unknown requested version', async () => {
    const res = await h.rpc('initialize', { protocolVersion: '1999-01-01' });
    assert.equal(res.result.protocolVersion, '2025-06-18');
    const older = await h.rpc('initialize', { protocolVersion: '2024-11-05' });
    assert.equal(older.result.protocolVersion, '2024-11-05');
  });

  it('notifications produce no response and ping returns an empty result', async () => {
    const note = await h.server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(note, null);
    const ping = await h.rpc('ping');
    assert.deepEqual(ping.result, {});
  });

  it('tools/list returns 26 tools with schemas and read-only annotations', async () => {
    const res = await h.rpc('tools/list', {});
    const tools = res.result.tools;
    assert.equal(tools.length, TOOLS.length);
    assert.equal(tools.length, 26);
    const writes = tools.filter((t) => t.annotations.readOnlyHint === false).map((t) => t.name).sort();
    assert.deepEqual(writes, [
      'create_workout',
      'delete_workout',
      'edit_workout',
      'generate_programme',
      'log_set',
      'log_workout',
      'move_workout',
      'start_programme',
      'update_training_setup',
    ]);
    for (const tool of tools) {
      assert.equal(tool.inputSchema.type, 'object');
      assert.ok(tool.description.length > 30, `${tool.name} has a useful description`);
    }
  });

  it('unknown methods return -32601 and unknown tools -32602', async () => {
    const bad = await h.rpc('does/not/exist', {});
    assert.equal(bad.error.code, -32601);
    const tool = await h.rpc('tools/call', { name: 'no_such_tool', arguments: {} });
    assert.equal(tool.error.code, -32602);
    const missing = await h.rpc('tools/call', {});
    assert.equal(missing.error.code, -32602);
  });

  it('invalid arguments are reported as an isError tool result, not a protocol error', async () => {
    const res = await h.call('log_set', { exerciseId: 'push-up', reps: -3 });
    assert.equal(res.isError, true);
    assert.match(res.text, /Invalid arguments/);
    const missing = await h.call('log_set', {});
    assert.equal(missing.isError, true);
    assert.match(missing.text, /exerciseId: is required/);
    const unknown = await h.call('log_set', { exerciseId: 'not-an-exercise', reps: 5 });
    assert.equal(unknown.isError, true);
    assert.match(unknown.text, /Unknown exercise/);
  });

  it('resources list and read methodology and the exercise library', async () => {
    const list = await h.rpc('resources/list', {});
    const uris = list.result.resources.map((r) => r.uri);
    assert.deepEqual(uris, ['arise://methodology', 'arise://exercises']);
    const method = await h.rpc('resources/read', { uri: 'arise://methodology' });
    assert.match(method.result.contents[0].text, /double progression/i);
    const exercises = await h.rpc('resources/read', { uri: 'arise://exercises' });
    const rows = JSON.parse(exercises.result.contents[0].text);
    assert.equal(rows.length, 324);
    assert.ok(rows.some((r) => r.id === 'bench-press-barbell'));
    const missing = await h.rpc('resources/read', { uri: 'arise://nope' });
    assert.equal(missing.error.code, -32602);
  });

  it('prompts list and get return ready-made agent prompts', async () => {
    const list = await h.rpc('prompts/list', {});
    assert.deepEqual(list.result.prompts.map((p) => p.name), ['review_training_week', 'plan_my_week', 'explain_exercise']);
    const plan = await h.rpc('prompts/get', { name: 'plan_my_week', arguments: { days: 3 } });
    assert.match(plan.result.messages[0].content.text, /3 training days/);
    const missingArg = await h.rpc('prompts/get', { name: 'explain_exercise', arguments: {} });
    assert.equal(missingArg.error.code, -32602);
  });

  it('rejects malformed JSON-RPC requests with -32600', async () => {
    const res = await h.server.handle({ id: 9, method: 'ping' });
    assert.equal(res.error.code, -32600);
    const arr = await h.server.handle([{ jsonrpc: '2.0', id: 1, method: 'ping' }]);
    assert.equal(arr.error.code, -32600);
  });
});
