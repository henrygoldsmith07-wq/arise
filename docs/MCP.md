# MCP server (AI assistants)

`mcp/` holds `arise-mcp`, a local-first [Model Context Protocol](https://modelcontextprotocol.io) server that lets an AI assistant read and change Arise training data: workouts, exercises, sets, history, programmes and the schedule. Its scope matches what the PUSH app's MCP offers its users; because Arise has no hosted account, the data comes from a local store file in Arise's own schema and moves between the app and the server as an `arise.export.v1` backup.

Full reference, tool table, PUSH parity table and security notes: [`mcp/README.md`](../mcp/README.md).

## Quick start

```bash
# 1. Move a backup from the app into the server's store
node mcp/bin/arise-mcp.mjs import ~/Downloads/arise-backup.arise

# 2. Connect a client (stdio: Claude Desktop, Claude Code, Cursor, …)
node mcp/bin/arise-mcp.mjs
#    or serve over HTTP with bearer tokens (write + read-only)
node mcp/bin/arise-mcp.mjs http
node mcp/bin/arise-mcp.mjs token

# 3. Take the changes back into the app: More → Import
node mcp/bin/arise-mcp.mjs export ~/Downloads/arise-updated.arise
```

A worked example ([`mcp/examples/agent-flow.mjs`](../mcp/examples/agent-flow.mjs)) runs a complete agent session against a throwaway store: `node mcp/examples/agent-flow.mjs`.

## What it covers

- **Read (17 tools):** training context, workouts and logged sets, schedule, programmes and week-by-week plans, exercise library search and detail, exercise history and progress, muscle volume, consistency and adherence, personal bests, recovery/readiness, calendar, training setup and the Arise method.
- **Write (9 tools):** start a programme, generate a programme from the profile (preview first), create/edit/move/delete workouts, log a set, log a whole workout, update the training setup. Every write takes `dryRun: true`; deletes need `confirm: true`.
- **Transport and safety:** stdio by default; HTTP binds `127.0.0.1`, needs `Authorization: Bearer <token>` (write token and read-only token, stored 0600), caps body size and rate, checks `Origin` against loopback, and appends writes to `~/.arise/mcp-audit.log`. The server makes no outbound network requests.

## Tests

`npm run test:mcp` from the repo root. The suite runs in-process and against the spawned stdio binary with temp homes and no network; it also round-trips backups through the app's own envelope and store validators.
