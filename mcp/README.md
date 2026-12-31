# arise-mcp — let an AI agent read and change your Arise training

`arise-mcp` is a local-first [Model Context Protocol](https://modelcontextprotocol.io) server for Arise. It gives an agent (Claude Desktop, Claude Code, Cursor, ChatGPT via a connector, or your own script) the same kind of access the PUSH app's MCP gives its users — read workouts, exercises, sets and history; create and edit workouts; log sets; manage programmes and the schedule — without an Arise account, because Arise has no server: the data lives in one local store file in Arise's own format.

- **Zero runtime dependencies** (Node.js 20+ built-ins only) and it reuses the app's own engine modules (`src/lib/data.js`, `progression.js`, `personalRecords.js`, `programmeGenerator.js`, …) so the exercise library, e1RM maths, volume landmarks, PRs and programme generator are the same code the app runs.
- **Two transports**: stdio (default; the client launches the process) and Streamable HTTP (`POST /mcp`) with bearer-token auth and read-only scopes.
- **Safe writes**: every write accepts `dryRun: true`; deletes need `confirm: true`; writes are validated against Arise's store validator, serialised, written atomically and logged to an audit file; `--read-only` disables all writes.

## Quick start

### 1. Point it at your Arise data

Arise keeps its data in the browser (IndexedDB). To hand it to the MCP server, move a backup between the app and the store file:

```bash
# In Arise: More → Export full backup → saves e.g. ~/Downloads/arise-backup.arise
node mcp/bin/arise-mcp.mjs import ~/Downloads/arise-backup.arise

# …let the agent read and change things…

# Export a backup the app imports: Arise → More → Import → pick the file
node mcp/bin/arise-mcp.mjs export ~/Downloads/arise-updated.arise
```

`import` merges by session id (newest `savedAt` wins) and keeps your current schedule and onboarding unless you pass `--replace`. `export` writes the same `arise.export.v1` envelope (or a gzip `.arise` with `--gzip`) that Arise's own backup produces, validated with the app's envelope and store validators before it is written.

The store lives at `~/.arise/mcp-store.json` (override with `--data <file>` or `ARISE_MCP_DATA`). Start from empty with `arise-mcp init`, or seed it with `import`.

### 2. Connect a client (stdio)

Claude Desktop (`claude_desktop_config.json`), Claude Code (`claude mcp add arise -- node /path/to/arise/mcp/bin/arise-mcp.mjs`) or any MCP client that launches a stdio command:

```json
{
  "mcpServers": {
    "arise": {
      "command": "node",
      "args": ["/absolute/path/to/arise/mcp/bin/arise-mcp.mjs"],
      "env": { "ARISE_MCP_TODAY": "" }
    }
  }
}
```

A copy is in [`examples/mcp.json`](examples/mcp.json). On Windows use `node.exe` and double backslashes in the path.

### 3. Or connect over HTTP (remote connectors, ChatGPT, curl)

```bash
node mcp/bin/arise-mcp.mjs http            # http://127.0.0.1:7341/mcp
node mcp/bin/arise-mcp.mjs token           # print the read-write bearer token
node mcp/bin/arise-mcp.mjs token --read-only   # read-only token for read-only agents
```

Every `/mcp` request needs `Authorization: Bearer <token>`. The first run generates two tokens in `~/.arise/mcp-auth.json` (mode 0600): the write token allows every tool, the read token only the 17 read tools. `token --rotate` regenerates both; `ARISE_MCP_TOKEN` / `ARISE_MCP_READ_TOKEN` override them (for containers and tests).

HTTP security defaults: bind `127.0.0.1` only, 1 MB body cap, 240 requests/min per IP, 12 failed-auth attempts/min before throttling, and `Origin` must be absent or a loopback origin unless you pass `--allow-origin https://your-client.example` (DNS-rebinding protection from the MCP spec). There is no built-in TLS or OAuth: for a remote connector, run it behind your own HTTPS reverse proxy or tunnel and keep the token secret.

Health check: `GET /health` (no auth, no data).

## Tools (26)

Read tools work on every token; write tools need the write token (or a stdio server without `--read-only`).

| Tool | R/W | What it does |
| --- | --- | --- |
| `get_training_context` | read | One-call snapshot: profile, active programme and progress, today/next session, recent volume, streak, muscle volume, readiness |
| `list_workouts` | read | Completed workouts newest first (filter by date range or exercise), with top sets and volume |
| `get_workout` | read | One logged workout or scheduled session in full: blocks, every set, flags, volume, PRs |
| `get_schedule` | read | Active schedule: dated sessions, status, exercises, set counts, rep targets |
| `list_programmes` | read | Built-in programmes + custom templates + which is active |
| `get_programme` | read | Week-by-week plan for a programme, template or the active one |
| `search_exercises` | read | Search 324 exercises by name/muscle/equipment/level/tag; kit fit, 3D availability, history stats; sort by recent/never/most-performed |
| `get_exercise` | read | Full exercise detail: cues, instructions, common mistakes, coaching, substitutions, 3D availability, next target |
| `get_exercise_history` | read | Performed sets for one exercise grouped by session, bests, next target |
| `get_exercise_progress` | read | Session-by-session e1RM, volume and change for one exercise |
| `get_muscle_volume_report` | read | Sets by muscle (window), weekly average, landmarks, days since trained, balance advice |
| `get_consistency_report` | read | Sessions, training days, streak, gaps, adherence (planned vs done vs missed) |
| `list_personal_bests` | read | Best e1RM, heaviest set, best bodyweight reps per exercise + recent PR events |
| `get_recovery_readiness` | read | Latest readiness check-in + per-muscle recovery heuristic |
| `get_training_calendar` | read | Calendar days with completed and planned sessions |
| `get_training_setup` | read | Onboarding, kit, units, custom exercises, body weight, valid vocabulary |
| `get_arise_method` | read | How Arise's engine decides (progression, volume, readiness, e1RM, schedule, data model) |
| `start_programme` | write | Make a built-in programme or custom template active from a date (needs `replace: true` over an active schedule) |
| `generate_programme` | write | Generate a dated programme from the profile with the app's generator; `preview: true` to look first |
| `create_workout` | write | Create a one-off planned workout (title, exercises, sets, rep targets) in the schedule |
| `edit_workout` | write | Edit a scheduled session or a logged workout: add/remove/replace/move exercise, update prescription, add/update/remove logged sets |
| `move_workout` | write | Reschedule a planned session to a new date (refuses a clash unless `allowSameDay: true`) |
| `log_set` | write | Log one performed set into today's/dated session (or a specific `sessionId`), replace a set with `setIndex` |
| `log_workout` | write | Log a whole completed workout; marks the planned session on that date done; returns volume, PRs, next targets |
| `delete_workout` | write | Delete a logged workout or cancel a planned session; requires `confirm: true` |
| `update_training_setup` | write | Change goal, level, location, days/week, minutes, kit, preferred/disliked exercises, units, experience |

Every write tool also accepts `dryRun: true`: it validates, returns what would happen and saves nothing.

Resources: `arise://methodology` (markdown) and `arise://exercises` (JSON). Prompts: `review_training_week`, `plan_my_week`, `explain_exercise`.

### Capability parity with PUSH's MCP

| PUSH MCP capability | arise-mcp |
| --- | --- |
| workout summary, calendar, consistency, personal bests, muscle volume, recovery, exercise history/progress | `get_training_context`, `list_workouts`, `get_workout`, `get_training_calendar`, `get_consistency_report`, `list_personal_bests`, `get_muscle_volume_report`, `get_recovery_readiness`, `get_exercise_history`, `get_exercise_progress` |
| exercise library search + performed exercises | `search_exercises` (`performedOnly: true`), `get_exercise` |
| programme list / summary / preview & apply edits | `list_programmes`, `get_programme`, `generate_programme` (`preview`), `start_programme`, `create_workout`, `edit_workout`, `move_workout` |
| training setup + custom exercises + science articles | `get_training_setup`, `update_training_setup`, `get_arise_method` |
| OAuth sign-in against a hosted account | local bearer tokens (write + read-only) for HTTP; stdio is local-process trust. Arise has no hosted accounts, so there is nothing to sign in to. |

## A small example

[`examples/agent-flow.mjs`](examples/agent-flow.mjs) spawns the real server over stdio against a throwaway store and runs a full agent session: context → start a programme → read the schedule → log a set → log a workout → read progress → export a backup. Run it from the repo root:

```bash
node mcp/examples/agent-flow.mjs
```

```
→ initialize                      arise-mcp 1.0.0 (protocol 2025-06-18)
→ tools/list                      26 tools (17 read, 9 write)
→ get_training_context            no schedule yet · 0 sessions
→ start_programme starter-3x      started Starter 3×Week on 2026-12-28 (6 sessions)
→ get_schedule                    3 sessions this week · next: 2026-12-28 Push + Legs (4 exercises)
→ log_set push-up 10              logged into starter-3x-w1-d1 · next target 11 reps
→ log_workout (4 sets)            starter-3x-w1-d2 · 680 kg · 0 PRs
→ log_workout (heavier)           starter-3x-w1-d3 · 337.5 kg · 1 PR (bench 22.5 kg)
→ get_exercise_progress           bench-press-dumbbell e1RM 25.3 → 28.5 kg (+12.6%)
→ get_training_context            3 sessions · 1017.5 kg in 28 days · streak 1
→ export                          wrote arise-backup.arise (arise.export.v1, imports in Arise → More → Import)

Done. Example store: removed (pass --keep to inspect it)
```

A raw HTTP call:

```bash
node mcp/bin/arise-mcp.mjs http &
TOKEN=$(node mcp/bin/arise-mcp.mjs token)
curl -s http://127.0.0.1:7341/mcp \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_training_context","arguments":{}}}'
```

## Command line

```
arise-mcp [serve]                 MCP server over stdio (default)
arise-mcp http                    MCP server over Streamable HTTP (POST /mcp)
arise-mcp init                    Create the data file (empty store) if missing
arise-mcp status [--json]         Data file, counts, token state
arise-mcp token [--read-only] [--rotate]
arise-mcp import <file> [--replace]
arise-mcp export <file> [--gzip]
arise-mcp call <tool> [json]      Run one tool directly (debugging, scripts)
```

Flags: `--data`, `--home`, `--read-only`, `--dry-run`, `--today YYYY-MM-DD`, `--port`, `--host`, `--allow-origin`, `--strict-sessions`, `--json`. Environment: `ARISE_MCP_DATA`, `ARISE_MCP_HOME`, `ARISE_MCP_TOKEN`, `ARISE_MCP_READ_TOKEN`, `ARISE_MCP_READ_ONLY`, `ARISE_MCP_TODAY`, `ARISE_MCP_PORT`, `ARISE_MCP_HOST`, `ARISE_MCP_ALLOW_ORIGINS`.

## Data model, safety and privacy

- The store file is Arise's canonical snapshot (schema version 9): `history[]`, `activeSchedule`, `onboarding`, `preferences`, `customTemplates`, `readinessLog`, `bodyweightLog`, `programHistory`, `gymPrefs`, `tombstones`, … The app's `validateStoreData` gates every read and write.
- Writes run one at a time per file, reload the file first (so a second process cannot silently clobber changes), write a temp file and rename, keep the previous version as `<file>.bak`, and set the file to 0600 in a 0700 directory.
- Mutating tool calls are appended to `~/.arise/mcp-audit.log` (JSONL, 0600) with timestamp, tool, ok/error, dry-run and arguments.
- The server makes **no network requests** and sends nothing anywhere. Everything stays in the store file and the audit log on this machine.
- Deleting: `delete_workout` refuses until `confirm: true`; a logged workout's scheduled session goes back to `planned` (pass `removeFromSchedule: true` to remove it from the schedule too).
- Arise's output is training guidance, not medical advice.

## Development

```bash
npm run test:mcp                     # from the repo root: node --test --test-concurrency=1 mcp/test/*.test.js
node mcp/examples/agent-flow.mjs
```

The suite needs no network and no install: it runs against throwaway temp homes, never `~/.arise`.

The suite covers the MCP protocol (initialize, tools, resources, prompts, errors), every tool on seeded and empty stores, dry-run and read-only modes, input validation, HTTP auth/scopes/limits/SSE, token handling, CLI commands, the spawned stdio server, and backup round-trips through the app's own export contract validators.

## Licence

MIT (same as the rest of Arise).
