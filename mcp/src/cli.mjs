// cli.mjs — the `arise-mcp` command line: serve (stdio), http, init, status,
// token, import, export and call.

import fs from 'node:fs';
import { resolvePaths, readStoreFile, writeStoreFile, defaultStore, runWithStore } from './store.mjs';
import { parseBackupInput, mergeImportedStore, buildExportEnvelope, encodeBackup } from './backup.mjs';
import { loadOrCreateAuth } from './auth.mjs';
import { createServer, SERVER_INFO } from './protocol.mjs';
import { startStdioServer } from './stdio.mjs';
import { startHttpServer } from './http.mjs';
import { createAuditLogger } from './audit.mjs';
import { executeTool, TOOLS } from './tools.mjs';
import { resolveToday } from './engine.mjs';

const VERSION = SERVER_INFO.version;

export const HELP = `arise-mcp ${VERSION} — local-first MCP server for Arise training data

Usage:
  arise-mcp [serve]                 MCP server over stdio (default; for Claude Desktop, Cursor, …)
  arise-mcp http                    MCP server over Streamable HTTP (POST /mcp) with bearer auth
  arise-mcp init                    Create the data file (empty store) if it does not exist
  arise-mcp status                  Show the data file, counts and token state
  arise-mcp token [--read-only] [--rotate]   Print (or rotate) the HTTP bearer token(s)
  arise-mcp import <file> [--replace]        Import an Arise backup, export or raw store snapshot
  arise-mcp export <file> [--gzip]           Export an Arise-importable backup (arise.export.v1)
  arise-mcp call <tool> [json]      Run one tool directly against the store

Options:
  --data <file>        Store file (default ~/.arise/mcp-store.json; env ARISE_MCP_DATA)
  --home <dir>         Home for store, tokens and audit log (default ~/.arise; env ARISE_MCP_HOME)
  --read-only          Disable every write tool (also ARISE_MCP_READ_ONLY=1)
  --dry-run            Writes report what they would do without saving
  --today <YYYY-MM-DD> Override today's date (also ARISE_MCP_TODAY)
  --port <n>           HTTP port (default 7341; env ARISE_MCP_PORT)
  --host <addr>        HTTP bind address (default 127.0.0.1; env ARISE_MCP_HOST)
  --allow-origin <o>   Allow a non-loopback web Origin for HTTP (repeatable; env ARISE_MCP_ALLOW_ORIGINS)
  --strict-sessions    HTTP: require Mcp-Session-Id on every request after initialize
  --replace            import: replace schedule/onboarding/preferences with the file's copy
  --gzip               export: write the compressed .arise envelope
  --rotate             token: regenerate both tokens
  --read-only-token    token: print the read-only token instead of the write token
  --json               status/call: print raw JSON
  --help, --version
`;

export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  const listFlags = new Set(['allow-origin']);
  const boolFlags = new Set(['read-only', 'dry-run', 'replace', 'gzip', 'rotate', 'json', 'help', 'version', 'strict-sessions', 'read-only-token']);
  const valueFlags = new Set(['data', 'home', 'today', 'port', 'host', 'allow-origin']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const name = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      const inline = eq >= 0 ? arg.slice(eq + 1) : null;
      if (boolFlags.has(name)) {
        flags[name] = inline == null ? true : !['0', 'false', 'no'].includes(inline.toLowerCase());
      } else if (valueFlags.has(name)) {
        const value = inline != null ? inline : argv[++i];
        if (value == null) throw new Error(`Option --${name} needs a value.`);
        if (listFlags.has(name)) flags[name] = [...(flags[name] || []), value];
        else flags[name] = value;
      } else {
        throw new Error(`Unknown option --${name}. Run arise-mcp --help.`);
      }
    } else if (arg === '-h') {
      flags.help = true;
    } else if (arg === '-v') {
      flags.version = true;
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function buildConfig(flags, env = process.env) {
  const paths = resolvePaths({ dataFile: flags.data || null, home: flags.home || null, env });
  const todayPinned = flags.today || env.ARISE_MCP_TODAY;
  const today = todayPinned ? resolveToday({ ...env, ...(flags.today ? { ARISE_MCP_TODAY: flags.today } : {}) }) : () => resolveToday(env);
  const readOnly = Boolean(flags['read-only']) || ['1', 'true', 'on', 'yes'].includes(String(env.ARISE_MCP_READ_ONLY || '').toLowerCase());
  const dryRun = Boolean(flags['dry-run']);
  const allowOrigins = [
    ...(flags['allow-origin'] || []),
    ...String(env.ARISE_MCP_ALLOW_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  return { paths, today, readOnly, dryRun, allowOrigins };
}

function out(io, text) {
  io.stdout.write(`${text}\n`);
}

function err(io, text) {
  io.stderr.write(`${text}\n`);
}

export async function runCli(argv, { env = process.env, io = process, logger = console } = {}) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    err(io, error.message);
    return 2;
  }
  const { flags, positional } = parsed;
  if (flags.version) {
    out(io, `arise-mcp ${VERSION}`);
    return 0;
  }
  if (flags.help || positional[0] === 'help') {
    out(io, HELP);
    return 0;
  }
  const command = positional[0] || 'serve';
  let config;
  try {
    config = buildConfig(flags, env);
  } catch (error) {
    err(io, error.message);
    return 2;
  }
  const { paths, today, readOnly, dryRun, allowOrigins } = config;
  const currentToday = () => (typeof today === 'function' ? today() : today);
  const audit = createAuditLogger(paths.auditFile);

  try {
    switch (command) {
      case 'serve': {
        const server = createServer({ paths, today, readOnly, dryRun, logger, audit });
        startStdioServer({ server, logger });
        err(io, `arise-mcp ${VERSION} stdio server · store ${paths.dataFile}${readOnly ? ' · read-only' : ''}${dryRun ? ' · dry-run' : ''}`);
        return await new Promise((resolve) => {
          process.stdin.on('end', () => resolve(0));
          process.stdin.on('close', () => resolve(0));
        });
      }
      case 'http': {
        const loadAuth = () => loadOrCreateAuth(paths.authFile, { env });
        const auth = loadAuth();
        const port = Number(flags.port ?? env.ARISE_MCP_PORT ?? 7341);
        const host = String(flags.host ?? env.ARISE_MCP_HOST ?? '127.0.0.1');
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid port: ${flags.port}`);
        const server = createServer({ paths, today, readOnly, dryRun, logger, audit });
        const started = await startHttpServer({
          server,
          auth: loadAuth,
          host,
          port,
          readOnly,
          dryRun,
          logger,
          allowOrigins,
          strictSessions: Boolean(flags['strict-sessions']),
        });
        err(
          io,
          `arise-mcp ${VERSION} HTTP server on http://${host}:${started.port}/mcp · bearer auth${readOnly ? ' · read-only' : ''} · store ${paths.dataFile}\n` +
            `Tokens live in ${paths.authFile} (run \`arise-mcp token\`). Health check: http://${host}:${started.port}/health`,
        );
        if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
          err(io, `Warning: bound to ${host} (not loopback). Anyone who can reach this port can try to use the API; keep TLS and a strong token in front of it.`);
        }
        await new Promise((resolve) => {
          const stop = () => {
            started.close().finally(resolve);
          };
          process.once('SIGINT', stop);
          process.once('SIGTERM', stop);
        });
        return 0;
      }
      case 'init': {
        const loaded = readStoreFile(paths.dataFile);
        if (loaded.exists) {
          out(io, `Data file already exists: ${paths.dataFile} (${loaded.store.history.length} sessions, version ${loaded.store.version}).`);
          return 0;
        }
        writeStoreFile(paths.dataFile, defaultStore());
        out(io, `Created empty Arise MCP store at ${paths.dataFile}`);
        return 0;
      }
      case 'status': {
        const loaded = readStoreFile(paths.dataFile);
        const schedule = loaded.store.activeSchedule;
        const authExists = fs.existsSync(paths.authFile);
        const summary = {
          version: VERSION,
          dataFile: paths.dataFile,
          exists: loaded.exists,
          storeVersion: loaded.store.version,
          sessions: loaded.store.history.length,
          activeSchedule: schedule ? { programId: schedule.programId || null, sessions: (schedule.sessions || []).length } : null,
          onboarding: Boolean(loaded.store.onboarding),
          customTemplates: (loaded.store.customTemplates || []).filter((t) => t && !t.deletedAt).length,
          tokensConfigured: authExists || Boolean(env.ARISE_MCP_TOKEN),
          authFile: paths.authFile,
          auditLog: paths.auditFile,
          tools: TOOLS.length,
          today: currentToday(),
          readOnly,
        };
        out(io, flags.json ? JSON.stringify(summary, null, 2) : Object.entries(summary).map(([k, v]) => `${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : v}`).join('\n'));
        return 0;
      }
      case 'token': {
        const auth = loadOrCreateAuth(paths.authFile, { rotate: Boolean(flags.rotate), env });
        const readToken = Boolean(flags['read-only-token'] || flags['read-only']);
        out(io, readToken ? auth.readToken : auth.token);
        err(io, `${readToken ? 'Read-only' : 'Read-write'} token (${auth.file}${auth.envOverride ? '; env override active' : ''})${flags.rotate ? ' — rotated' : ''}`);
        return 0;
      }
      case 'import': {
        const file = positional[1];
        if (!file) throw new Error('Usage: arise-mcp import <file> [--replace]');
        const text = fs.readFileSync(file, 'utf8');
        const imported = parseBackupInput(text);
        const outcome = await runWithStore({ file: paths.dataFile, dryRun }, (current) => {
          const { store, summary } = mergeImportedStore(current, imported, { replace: Boolean(flags.replace) });
          return { store, result: { imported: file, replace: Boolean(flags.replace), ...summary, sessionsTotal: store.history.length } };
        });
        out(io, flags.json ? JSON.stringify(outcome.result, null, 2) : `Imported ${file}: +${outcome.result.added.sessions ?? 0} sessions, ${outcome.result.updated.sessions ?? 0} updated, total ${outcome.result.sessionsTotal}.`);
        return 0;
      }
      case 'export': {
        const file = positional[1];
        if (!file) throw new Error('Usage: arise-mcp export <file> [--gzip]');
        const loaded = readStoreFile(paths.dataFile);
        const envelope = buildExportEnvelope(loaded.store);
        const text = encodeBackup(envelope, { gzip: Boolean(flags.gzip) });
        fs.writeFileSync(file, text, { encoding: 'utf8', mode: 0o600 });
        out(io, `Exported ${loaded.store.history.length} sessions to ${file} (${Buffer.byteLength(text)} bytes, ${flags.gzip ? 'gzip .arise' : 'arise.export.v1 JSON'}). Import it in Arise: More → Import.`);
        return 0;
      }
      case 'call': {
        const toolName = positional[1];
        if (!toolName) throw new Error('Usage: arise-mcp call <tool> [json-args]');
        let args = {};
        if (positional[2] != null) {
          try {
            args = JSON.parse(positional[2]);
          } catch {
            throw new Error('Tool arguments must be a JSON object.');
          }
        }
        const result = await executeTool(toolName, args, { paths, today: currentToday(), dryRun, readOnly, logger });
        if (flags.json) out(io, JSON.stringify(result.structuredContent ?? result, null, 2));
        else out(io, result.content?.[0]?.text ?? '');
        return result.isError ? 1 : 0;
      }
      default:
        err(io, `Unknown command "${command}". Run arise-mcp --help.`);
        return 2;
    }
  } catch (error) {
    err(io, `arise-mcp: ${error.message}`);
    return 1;
  }
}
