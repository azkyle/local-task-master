# Plan: manual (no-AI) task editing alongside Task Master's AI commands

## Goal

Keep the original codebase and Task Master's AI commands as they are, and add manual commands that change tasks exactly as written, so wording and formatting are never rewritten by AI. The manual commands are available from the CLI and MCP.

## Decisions

| # | Decision |
|---|---|
| 1 | Keep the built-in AI routing and all AI commands unchanged. (An earlier Phase 1 that removed them was reverted.) |
| 2 | Add manual commands that never call AI. Naming: `edit-*` = manual, `update-*` = AI-assisted. |
| 3 | Two edit commands, mirroring the AI ones: `edit-task` and `edit-subtask` (MCP: `edit_task`, `edit_subtask`). |
| 4 | Editable fields: title, description, details, test strategy, priority, dependencies, plus appending a note to details. Status stays with `set-status`. |
| 5 | Appended notes use Task Master's existing timestamped block: `<info added on <ISO time>>` ... `</info added on <ISO time>>`. |
| 6 | Manual commands are available through both CLI and MCP. No agent-specific setup files are added. |
| 7 | Business logic lives in `@tm/core`, per `CLAUDE.md`; CLI and MCP stay thin. |
| 8 | MCP `core` tier gains `edit_task`, `edit_subtask`, `add_task` and `add_subtask`, so manual creating and editing work with the default MCP setting. |

## Naming convention (existing)

- CLI: kebab-case verb-noun (`add-task`, `remove-subtask`, `set-status`, `update-task`).
- MCP: the same in snake_case (`add_task`, `set_task_status`, `update_subtask`).
- Verbs: `add-` creates, `remove-`/`clear-` delete, `set-` changes one field directly, `update-` is the AI rewrite. New: `edit-` changes fields directly, as written.

## Findings

- `@tm/core` already has a direct, no-AI update: `tasks.update(taskId, updates)` (`packages/tm-core/src/modules/tasks/tasks-domain.ts`). No CLI command or MCP tool exposes it.
- Gap: file storage `updateTask` (`packages/tm-core/src/modules/storage/adapters/file-storage/file-storage.ts`) only finds top-level tasks, so subtask IDs like `1.2` fail with "not found". It also does no value validation.
- Gap: `add-subtask` (CLI and MCP) has no test strategy field. CLI `add-task` has no `--test-strategy` option (its MCP tool does).
- Pattern to follow: `set-status` is a TypeScript CLI command in `apps/cli` backed by `@tm/core`, with a matching TypeScript MCP tool (`set_task_status`) in `apps/mcp`.
- Manual creation already works without AI: `add-task --title --description` (no `--prompt`) and `add-subtask` (never uses AI). Their MCP tools `add_task` / `add_subtask` are only in the `standard` tier today, so agents on the default `core` tier cannot see them.

## MCP tool tiers

`TASK_MASTER_TOOLS` in `.mcp.json` picks the tools an agent sees; each tier includes the ones below it.

| Tier | Today | After this plan |
|---|---|---|
| `core` (default) | 7: `get_tasks`, `next_task`, `get_task`, `set_task_status`, `update_subtask`, `parse_prd`, `expand_task` | 11: today's 7 + `add_task`, `add_subtask`, `edit_task`, `edit_subtask` |
| `standard` | 14: core + `initialize_project`, `analyze_project_complexity`, `expand_all`, `add_subtask`, `remove_task`, `add_task`, `complexity_report` | 16: new core (11) + `initialize_project`, `analyze_project_complexity`, `expand_all`, `remove_task`, `complexity_report` |
| `all` | 44 | 46 (adds `edit_task`, `edit_subtask`) |

## Status

All four phases are implemented on branch `claude/task-master-local-ai-5avryh`.

## Phases

### Phase 1: Core editing logic in `@tm/core`
- Add an edit operation for tasks and subtasks: replace title, description, details, test strategy, priority, dependencies; append a timestamped note to details.
- Support subtask IDs (`1.2`) in file storage.
- Validate input: task/subtask exists, priority is valid, dependency IDs exist and are not self-references, IDs and status cannot be changed through edit, at least one field given.
- Preserve fields that are not being edited.

### Phase 2: CLI and MCP commands
- CLI (`apps/cli`): `edit-task --id=<id>` and `edit-subtask --id=<parent.sub>` with `--title`, `--description`, `--details`, `--test-strategy`, `--priority`, `--dependencies`, `--append-details`, `--tag`.
- MCP (`apps/mcp`): `edit_task` and `edit_subtask` tools with the same fields.
- Tiers (`mcp-server/src/tools/tool-registry.js`): add `edit_task`, `edit_subtask`, `add_task` and `add_subtask` to `core`; `standard` keeps including everything in `core`.

### Phase 3: Fill gaps in the existing manual commands
- Add a test strategy field to `add-subtask` (CLI and MCP).
- Add `--test-strategy` to CLI `add-task`.

### Phase 4: Quality
- Unit tests in `@tm/core` for the edit logic (fields, subtasks, validation, append format); CLI/MCP tests for output formatting, following the repo's test guidelines in `CLAUDE.md`.
- Update tier counts in tests: `tests/helpers/tool-counts.js` (core 7 → 11, standard 14 → 16, total 44 → 46) and any tests that list tier contents.
- Update tier documentation: `apps/docs/capabilities/mcp.mdx`, `apps/docs/getting-started/quick-start/configuration-quick.mdx`, `README.md`, `assets/AGENTS.md`, `.taskmaster/CLAUDE.md`, `manifest.json`, and the comment in `src/utils/create-mcp-config.js`.
- Document `edit-task` / `edit-subtask` and the test strategy options in `apps/docs/`.
- Add a changeset, and run `npm run turbo:typecheck` and the test suites.

## Notes
- Test baseline on the original code: `tests/integration/manage-gitignore.test.js`, one `@tm/profiles` cursor test, and the `@tm/mcp` generate tool tests (timing out on `npx @modelcontextprotocol/inspector`) already fail.
- Jest has a pre-existing order-dependent flake (`__signal_exit_emitter__`); run `npx jest --clearCache` before `npm test` for a reliable result.
