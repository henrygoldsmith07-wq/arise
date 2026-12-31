// protocol.mjs — MCP / JSON-RPC 2.0 dispatch shared by the stdio and HTTP
// transports. Implements initialize, ping, tools/list, tools/call,
// resources/list, resources/read, prompts/list, prompts/get and logging/setLevel.

import { listTools, executeTool, findTool } from './tools.mjs';
import { EXERCISES } from '../../src/lib/data.js';
import { exerciseSummary } from './catalog.mjs';
import { methodologyGuide } from './guide.mjs';

export const SERVER_INFO = { name: 'arise-mcp', version: '1.0.0' };
export const LATEST_PROTOCOL_VERSION = '2025-06-18';
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export const SERVER_INSTRUCTIONS = [
  'Arise is a local-first training app. This server reads and changes the athlete\'s Arise data on this machine.',
  'Start with get_training_context for the current state, get_schedule for planned sessions, search_exercises/get_exercise for the library, and list_workouts/get_workout for history.',
  'Changes: log_workout or log_set to record training, create_workout/edit_workout/move_workout for planned sessions, start_programme/generate_programme for programmes, update_training_setup for profile changes.',
  'Every write accepts dryRun: true to preview without saving, and delete_workout needs confirm: true.',
  'Explain recommendations using get_arise_method rather than inventing training science. Arise is training guidance, not medical advice.',
].join(' ');

export function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

export function jsonRpcError(id, code, message, data = undefined) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

function resourceList() {
  return [
    { uri: 'arise://methodology', name: 'How Arise decides', description: 'Progression, volume, readiness, strength estimates, schedule and data model.', mimeType: 'text/markdown' },
    { uri: 'arise://exercises', name: 'Exercise library', description: 'Every exercise with muscle, equipment, level, tags and 3D availability.', mimeType: 'application/json' },
  ];
}

const PROMPTS = [
  {
    name: 'review_training_week',
    description: 'Review the last 7 days of training and suggest what to adjust next week.',
    arguments: [],
  },
  {
    name: 'plan_my_week',
    description: 'Build or adjust this week\'s plan around the athlete\'s schedule, kit and recovery.',
    arguments: [{ name: 'days', description: 'Training days available this week (1–7).', required: false }],
  },
  {
    name: 'explain_exercise',
    description: 'Explain how to perform one exercise, its common mistakes and the athlete\'s history with it.',
    arguments: [{ name: 'exerciseId', description: 'Exercise id from search_exercises.', required: true }],
  },
];

function promptText(name, args = {}) {
  if (name === 'review_training_week') {
    return 'Review my last 7 days of Arise training: call get_training_context, get_schedule, list_workouts (last 7 days) and get_muscle_volume_report. Tell me what went well, what slipped, and one or two concrete changes for next week (sessions, load or volume). Use get_arise_method if you explain why.';
  }
  if (name === 'plan_my_week') {
    const days = args.days != null ? ` I have ${args.days} training day${Number(args.days) === 1 ? '' : 's'} this week.` : '';
    return `Plan my week in Arise.${days} Call get_training_context, get_training_setup, get_recovery_readiness and get_schedule first. If I have no active programme, preview one with generate_programme (preview: true) and explain the plan; if I do, propose specific edits (move_workout, create_workout, edit_workout) and apply them after I agree.`;
  }
  if (name === 'explain_exercise') {
    const id = args.exerciseId ? ` (exerciseId: ${args.exerciseId})` : '';
    return `Explain this Arise exercise${id}: call get_exercise, get_exercise_history and get_exercise_progress. Cover how to do it, the common mistakes, what my history says, and the engine's next target.`;
  }
  return '';
}

/**
 * Build a server bound to one data file and clock.
 * `handle(message)` accepts a parsed JSON-RPC object and returns a response
 * object, or null for notifications.
 */
export function createServer({ paths, today, readOnly = false, dryRun = false, logger = console, audit = null } = {}) {
  const ctx = { paths, today, readOnly, dryRun, logger };

  async function handle(message, override = {}) {
    const effectiveReadOnly = override.readOnly ?? readOnly;
    const effectiveDryRun = override.dryRun ?? dryRun;
    const callCtx = { ...ctx, today: typeof today === 'function' ? today() : today, readOnly: effectiveReadOnly, dryRun: effectiveDryRun };
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
      return jsonRpcError(null, -32600, 'Invalid Request: expected a single JSON-RPC object.');
    }
    const isNotification = message.id === undefined || message.id === null;
    if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      return isNotification ? null : jsonRpcError(message.id, -32600, 'Invalid Request: expected jsonrpc "2.0" and a method.');
    }
    if (isNotification) {
      // notifications/initialized, notifications/cancelled, … carry no response.
      return null;
    }
    const id = message.id;
    const params = message.params && typeof message.params === 'object' ? message.params : {};
    try {
      switch (message.method) {
        case 'initialize': {
          const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : LATEST_PROTOCOL_VERSION;
          const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL_VERSION;
          return jsonRpcResult(id, {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
              logging: {},
            },
            serverInfo: SERVER_INFO,
            instructions: SERVER_INSTRUCTIONS,
          });
        }
        case 'ping':
          return jsonRpcResult(id, {});
        case 'logging/setLevel':
          return jsonRpcResult(id, {});
        case 'tools/list':
          return jsonRpcResult(id, { tools: listTools({ readOnly: effectiveReadOnly }) });
        case 'tools/call': {
          if (typeof params.name !== 'string' || !params.name) return jsonRpcError(id, -32602, 'tools/call requires params.name.');
          const tool = findTool(params.name);
          if (!tool) return jsonRpcError(id, -32602, `Unknown tool: ${params.name}`);
          const started = Date.now();
          const result = await executeTool(params.name, params.arguments, callCtx);
          if (audit && !tool.readOnly) {
            audit({ tool: params.name, ok: !result.isError, dryRun: Boolean(effectiveDryRun || params.arguments?.dryRun), ms: Date.now() - started, args: params.arguments ?? {} });
          }
          return jsonRpcResult(id, result);
        }
        case 'resources/list':
          return jsonRpcResult(id, { resources: resourceList() });
        case 'resources/read': {
          const uri = params.uri;
          if (uri === 'arise://methodology') {
            const guide = methodologyGuide(null);
            const topics = guide.topics.map((t) => methodologyGuide(t));
            const text = [`# ${guide.title}`, ...guide.text, ...topics.flatMap((t) => [`\n## ${t.title}`, ...t.text])].join('\n');
            return jsonRpcResult(id, { contents: [{ uri, mimeType: 'text/markdown', text }] });
          }
          if (uri === 'arise://exercises') {
            const rows = EXERCISES.map((ex) => exerciseSummary(ex));
            return jsonRpcResult(id, { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(rows) }] });
          }
          return jsonRpcError(id, -32602, `Unknown resource: ${uri}`);
        }
        case 'prompts/list':
          return jsonRpcResult(id, { prompts: PROMPTS });
        case 'prompts/get': {
          const prompt = PROMPTS.find((p) => p.name === params.name);
          if (!prompt) return jsonRpcError(id, -32602, `Unknown prompt: ${params.name}`);
          const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
          for (const arg of prompt.arguments) {
            if (arg.required && !args[arg.name]) return jsonRpcError(id, -32602, `Prompt ${prompt.name} requires argument "${arg.name}".`);
          }
          return jsonRpcResult(id, {
            description: prompt.description,
            messages: [{ role: 'user', content: { type: 'text', text: promptText(prompt.name, args) } }],
          });
        }
        default:
          return jsonRpcError(id, -32601, `Method not found: ${message.method}`);
      }
    } catch (error) {
      if (error?.rpcCode) return jsonRpcError(id, error.rpcCode, error.message);
      logger?.error?.(`[arise-mcp] ${message.method} failed: ${error?.stack || error}`);
      return jsonRpcError(id, -32603, `Internal error: ${error?.message || 'unexpected error'}`);
    }
  }

  return { handle, info: SERVER_INFO };
}
