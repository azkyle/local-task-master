# Plan: Task Master with a local AI agent (no built-in AI routing)

## Goal

Run Task Master without its built-in AI provider routing. Claude Code or Google Antigravity (the "agent") does all AI work. Task Master keeps the prompts, schemas, validation and `tasks.json` handling.

## Decisions

| # | Decision |
|---|---|
| 1 | Standalone fork: remove the built-in AI routing, providers and related packages entirely (no upstream merges). |
| 2 | Agent access through both CLI and MCP. |
| 3 | All 10 AI commands get prepare/apply support. |
| 4 | New logic lives in the existing JS modules under `scripts/modules/task-manager/`. |
| 5 | Antigravity is used through both MCP and terminal commands. |

## Current state (from exploration)

- All AI calls go through four functions in `scripts/modules/ai-services-unified.js`: `generateTextService`, `generateObjectService`, `streamTextService`, `streamObjectService`.
- Providers live in `src/ai-providers/` (~20) and `src/provider-registry/`.
- Ten command files call the AI services (all in `scripts/modules/task-manager/`): parse-prd (streaming and non-streaming), expand-task, update-tasks, update-task-by-id, update-subtask-by-id, add-task, analyze-task-complexity, research, scope-adjustment.
- Prompts: `src/prompts/*.json` loaded by `scripts/modules/prompt-manager.js`. Output schemas: `src/schemas/registry.js` (`COMMAND_SCHEMAS`). `scope-adjustment.js` has its prompts and schemas inline.
- `packages/tm-core` makes no AI calls. `packages/tm-bridge` talks to the remote Hamster API, not an LLM.
- MCP: `mcp-server/src/tools/` (JS tools, tiers in `tool-registry.js`, controlled by `TASK_MASTER_TOOLS`). `apps/mcp/src/tools/` (TS tools) make no AI calls.
- Existing partial "bring your own content" support: `add-task` manual fields (`manualTaskData`), and `add_subtask`.

## Approach: prepare / apply

Each AI command is split in two:

1. **Prepare** returns JSON: the context, the rendered prompt, and the JSON schema the answer must follow.
2. The agent writes the answer in that format.
3. **Apply** validates the answer with the same zod schema, assigns IDs, fixes dependencies and saves. Invalid answers return clear errors so the agent can retry.

Neither step calls a network service or needs an API key.

| Command | Prepare returns | Apply accepts |
|---|---|---|
| parse-prd | PRD text, task count, existing tasks | Array of new tasks |
| expand / expand-all | Task + context, number of subtasks (expand-all repeats per task) | Array of subtasks |
| update-task / update | Selected task(s) + change request | Updated task(s) |
| add-task | Existing tasks (for dependencies) | One new task (mostly exists as manual mode) |
| update-subtask | (not needed) | Note text appended directly |
| analyze-complexity | The tasks | A complexity report in the format `complexity-report` reads |
| scope-up / scope-down | Task + scope direction | Rewritten task |
| research | (optional) | Notes text saved to a task |

## Phases

### Phase 1: Remove built-in AI routing
- Delete `ai-services-unified.js`, `src/ai-providers/`, `src/provider-registry/`, `mcp-server/src/providers/mcp-provider.js` and `mcp-server/src/custom-sdk/`.
- Remove the `models` command and setup flow, API-key checks (`init`, startup), and AI telemetry/cost tracking.
- Remove `@ai-sdk/*`, `ai`, `ai-sdk-provider-*`, `@openrouter/ai-sdk-provider`, `ollama-ai-provider-v2`, dev dependency `@anthropic-ai/claude-code`, and `packages/ai-sdk-provider-grok-cli`. Keep `zod`.
- Clean up `.taskmaster/config.json` (model settings) and `supported-models.json`.
- Review `packages/tm-bridge` and the Hamster remote paths for AI-dependent behavior.

**Status: done**, with these items carried into Phase 2:
- `scripts/modules/ai-services-unified.js` is kept as a placeholder whose services throw `AiRoutingRemovedError`, so the 10 AI commands still load. Delete it once every command uses prepare/apply.
- AI usage telemetry (`telemetryData`, `displayAiUsageSummary`) is still threaded through the AI commands; remove it as each command is refactored.
- `--research` help text still mentions Perplexity; redefine it per command.
- Streaming parse-prd still exists (and `@streamparser/json` with it); drop it in Phase 2.
- `packages/tm-bridge` was not reviewed yet.
- The repo's own `.taskmaster/config.json` still has a `models` section; it is ignored on load.
- `apps/extension` dev-depends on the published `task-master-ai` package, which still pulls the AI SDKs into `node_modules`. Out of scope for now.

Test notes:
- Pre-existing failures (also fail on the original code): `tests/integration/manage-gitignore.test.js`, the `@tm/profiles` cursor case-insensitive test, and the `@tm/mcp` generate tool tests (they time out waiting for `npx @modelcontextprotocol/inspector`).
- Jest has a pre-existing order-dependent flake (`__signal_exit_emitter__`): run `npx jest --clearCache` before `npm test` for a reliable result.

### Phase 2: Prepare / apply per command
- Refactor each of the 10 command files into prepare and apply functions, reusing the existing prompt loading and `COMMAND_SCHEMAS`.
- Move `scope-adjustment` inline prompts and schemas into `src/prompts` and `src/schemas` for consistency.
- Keep all result handling (ID assignment, dependency fixes, saving) in the apply step.

### Phase 3: Interfaces
- CLI: `--prepare` and `--apply <file|->` flags on each AI command (stdin supported).
- MCP: matching `*_prepare` / `*_apply` tools (or equivalent), registered in the core and standard tiers.

### Phase 4: Agent setup
- Claude Code: `.claude/commands/` slash commands and an updated `CLAUDE.md` describing the prepare, write, apply loop.
- Antigravity: MCP configuration and a rules/workflow file with the same loop.

### Phase 5: Quality
- Tests per apply step: valid answers, invalid answers, ID and dependency handling, following the repo's test guidelines in `CLAUDE.md`.
- Docs in `apps/docs/`, a changeset (`npx changeset`), and `npm run turbo:typecheck`.

## Risks and notes
- Phase 1 deletes a lot; do it on the dev branch `claude/task-master-local-ai-5avryh` in small commits so it is easy to review.
- Existing tests that mock AI services will need updating or removing.
- Streaming parse-prd (with progress UI) has no direct equivalent in agent mode and can be dropped.
- The `task-master-ai` MCP server failed to connect in this session ("Connection closed"); this will need checking before testing the MCP route.
- `CLAUDE.md` says business logic belongs in `@tm/core`; decision 4 deliberately keeps these commands in the existing JS modules for speed.
