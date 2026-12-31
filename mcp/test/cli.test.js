import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runCli } from '../src/cli.mjs';
import { tempHome, cleanup, sampleStore } from './helpers.mjs';
import { buildExportEnvelope, encodeBackup } from '../src/backup.mjs';

const BIN = fileURLToPath(new URL('../bin/arise-mcp.mjs', import.meta.url));

function fakeIo() {
  const out = { stdout: '', stderr: '' };
  return {
    out,
    io: {
      stdout: { write: (s) => (out.stdout += s) },
      stderr: { write: (s) => (out.stderr += s) },
    },
  };
}

describe('CLI commands (in-process)', () => {
  let home;
  let env;
  before(() => {
    home = tempHome('arise-mcp-cli-');
    env = { ARISE_MCP_HOME: home, ARISE_MCP_TODAY: '2026-12-29' };
  });
  after(() => cleanup(home));

  it('prints version and help', async () => {
    const v = fakeIo();
    assert.equal(await runCli(['--version'], { env, ...v }), 0);
    assert.match(v.out.stdout, /^arise-mcp 1\.0\.0/);
    const help = fakeIo();
    assert.equal(await runCli(['--help'], { env, ...help }), 0);
    assert.match(help.out.stdout, /Streamable HTTP/);
    assert.match(help.out.stdout, /log_set|import/);
  });

  it('init creates the store once and status reports it', async () => {
    const init = fakeIo();
    assert.equal(await runCli(['init'], { env, ...init }), 0);
    assert.match(init.out.stdout, /Created empty Arise MCP store/);
    const again = fakeIo();
    assert.equal(await runCli(['init'], { env, ...again }), 0);
    assert.match(again.out.stdout, /already exists/);
    const status = fakeIo();
    assert.equal(await runCli(['status', '--json'], { env, ...status }), 0);
    const json = JSON.parse(status.out.stdout);
    assert.equal(json.exists, true);
    assert.equal(json.tools, 26);
    assert.equal(json.today, '2026-12-29');
  });

  it('token prints, scopes and rotates bearer tokens', async () => {
    const write = fakeIo();
    assert.equal(await runCli(['token'], { env, ...write }), 0);
    const token = write.out.stdout.trim();
    assert.match(token, /^arise_/);
    const read = fakeIo();
    assert.equal(await runCli(['token', '--read-only'], { env, ...read }), 0);
    const readToken = read.out.stdout.trim();
    assert.notEqual(readToken, token);
    const rotated = fakeIo();
    assert.equal(await runCli(['token', '--rotate'], { env, ...rotated }), 0);
    assert.notEqual(rotated.out.stdout.trim(), token);
  });

  it('call runs one tool and exits 1 on tool errors', async () => {
    const ok = fakeIo();
    assert.equal(await runCli(['call', 'search_exercises', '{"query":"goblet"}'], { env, ...ok }), 0);
    const parsed = JSON.parse(ok.out.stdout);
    assert.ok(parsed.exercises.some((e) => e.id === 'goblet-squat'));
    const bad = fakeIo();
    assert.equal(await runCli(['call', 'log_set', '{"exerciseId":"nope","reps":5}'], { env, ...bad }), 1);
    assert.match(bad.out.stdout, /Unknown exercise/);
    const badJson = fakeIo();
    assert.equal(await runCli(['call', 'log_set', '{oops'], { env, ...badJson }), 1);
    const readOnly = fakeIo();
    assert.equal(await runCli(['call', 'log_set', '{"exerciseId":"push-up","reps":5}', '--read-only'], { env, ...readOnly }), 1);
    assert.match(readOnly.out.stdout, /read-only/);
  });

  it('import and export round-trip an Arise backup', async () => {
    const backupFile = path.join(home, 'incoming.arise');
    fs.writeFileSync(backupFile, encodeBackup(buildExportEnvelope(sampleStore()), { gzip: true }));
    const imp = fakeIo();
    assert.equal(await runCli(['import', backupFile], { env, ...imp }), 0);
    assert.match(imp.out.stdout, /\+2 sessions/);
    const status = fakeIo();
    await runCli(['status', '--json'], { env, ...status });
    assert.equal(JSON.parse(status.out.stdout).sessions, 2);
    assert.equal(JSON.parse(status.out.stdout).activeSchedule.programId, 'starter-3x');

    const outFile = path.join(home, 'out.arise');
    const exp = fakeIo();
    assert.equal(await runCli(['export', outFile, '--gzip'], { env, ...exp }), 0);
    assert.ok(fs.existsSync(outFile));
    const envelope = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.equal(envelope.format, 'arise+gzip');

    const plainFile = path.join(home, 'out.json');
    assert.equal(await runCli(['export', plainFile], { env, ...fakeIo() }), 0);
    const plain = JSON.parse(fs.readFileSync(plainFile, 'utf8'));
    assert.equal(plain.contract, 'arise.export.v1');
    assert.equal(plain.data.history.length, 2);
  });
});

describe('stdio server (spawned bin)', () => {
  let home;
  let child;
  let buffer = '';
  const waiters = [];
  const lines = [];

  function send(obj) {
    child.stdin.write(`${typeof obj === 'string' ? obj : JSON.stringify(obj)}\n`);
  }
  function nextMessage() {
    if (lines.length) return Promise.resolve(lines.shift());
    return new Promise((resolve, reject) => {
      waiters.push(resolve);
      setTimeout(() => reject(new Error('timed out waiting for stdio response')), 30000);
    });
  }

  before(async () => {
    home = tempHome('arise-mcp-stdio-');
    fs.writeFileSync(path.join(home, 'mcp-store.json'), JSON.stringify(sampleStore()));
    child = spawn(process.execPath, [BIN, '--home', home, '--today', '2026-12-29'], { stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        const waiter = waiters.shift();
        if (waiter) waiter(msg);
        else lines.push(msg);
      }
    });
  });

  after(() => {
    try {
      child.stdin.end();
    } catch {
      // already closed
    }
    try {
      child.kill();
    } catch {
      // already exited
    }
    cleanup(home);
  });

  it('speaks newline-delimited JSON-RPC over stdio', async () => {
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'cli-test', version: '1' } } });
    const init = await nextMessage();
    assert.equal(init.id, 1);
    assert.equal(init.result.serverInfo.name, 'arise-mcp');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const list = await nextMessage();
    assert.equal(list.result.tools.length, 26);

    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_training_context', arguments: {} } });
    const call = await nextMessage();
    assert.ok(!call.result.isError);
    const payload = JSON.parse(call.result.content[0].text);
    assert.equal(payload.schedule.programId, 'starter-3x');

    send('{broken json');
    const parseError = await nextMessage();
    assert.equal(parseError.error.code, -32700);

    send({ jsonrpc: '2.0', id: 4, method: 'ping' });
    const ping = await nextMessage();
    assert.deepEqual(ping.result, {});
  });
});
