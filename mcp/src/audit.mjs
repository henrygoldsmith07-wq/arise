// audit.mjs — append-only JSONL log of mutating MCP tool calls.
// One line per write: timestamp, tool, ok/error, dry-run flag, duration and
// the arguments (training data — the file stays local, 0600, next to the store).

import fs from 'node:fs';
import path from 'node:path';

export function createAuditLogger(file) {
  if (!file) return null;
  return function audit(entry) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const argsText = JSON.stringify(entry.args ?? {});
      const line = JSON.stringify({
        at: new Date().toISOString(),
        tool: entry.tool,
        ok: Boolean(entry.ok),
        dryRun: Boolean(entry.dryRun),
        ms: entry.ms ?? null,
        args: argsText.length > 2000 ? `${argsText.slice(0, 2000)}…` : entry.args ?? {},
      });
      fs.appendFileSync(file, `${line}\n`, { encoding: 'utf8', mode: 0o600 });
    } catch {
      // Auditing must never break a tool call.
    }
  };
}
