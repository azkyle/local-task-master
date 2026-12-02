# Plan: manual (no-AI) task editing alongside Task Master's AI commands

## Goal

Keep Task Master's AI commands working as originally intended, and add manual commands that change tasks exactly as written, so wording and formatting are never rewritten by AI. An AI agent (Claude Code, Google Antigravity) or a person can call the manual commands from the CLI or MCP.

## Decisions

| # | Decision |
|---|---|
| 1 | Keep the built-in AI routing and all AI commands unchanged. (An earlier Phase 1 that removed them was reverted.) |
| 2 | Add manual commands that never call AI. Naming: `edit-*` = manual, `update-*` = AI-assisted. |
| 3 | Two edit commands, mirroring the AI ones: `edit-task` and `edit-subtask` (MCP: `edit_task`, `edit_subtask`). |
| 4 | Editable fields: title, description, details, test strategy, priority, dependencies, plus appending a note to details. Status stays with `set-status`. |
| 5 | Appended notes use Task Master's existing timestamped block: `<info added on <ISO time>>` ... `</info added on <ISO time>>`. |
| 6 | Agent access through both CLI and MCP. Antigravity is used through both MCP and terminal commands. |
| 7 | Business logic lives in `@tm/core`, per `CLAUDE.md`; CLI and MCP stay thin. |

## Naming convention (existing)

- CLI: kebab-case verb-noun (`add-task`, `remove-subtask`, `set-status`, `update-task`).
- MCP: the same in snake_case (`add_task`, `set_task_status`, `update_subtask`).
- Verbs: `add-` creates, `remove-`/`clear-` delete, `set-` changes one field directly, `update-` is the AI rewrite. New: `edit-` changes fields directly, as written.

## Findings

- `@tm/core` already has a direct, no-AI update: `tasks.update(taskId, updates)` (`packages/tm-core/src/modules/tasks/tasks-domain.ts`). No CLI command or MCP tool exposes it.
- Gap: file storage `updateTask` (`packages/tm-core/src/modules/storage/adapters/file-storage/file-storage.ts`) only finds top-level tasks, so subtask IDs like `1.2` fail with "not found". It also does no value validation.
- Gap: `add-subtask` (CLI and MCP) has no test strategy field. CLI `add-task` has no `--test-strategy` option (its MCP tool does).
- Pattern to follow: `set-status` is a TypeScript CLI command in `apps/cli` backed by `@tm/core`, with a matching TypeScript MCP tool (`set_task_status`) in `apps/mcp`.

## Phases

### Phase 1: Core editing logic in `@tm/core`
- Add an edit operation for tasks and subtasks: replace title, description, details, test strategy, priority, dependencies; append a timestamped note to details.
- Support subtask IDs (`1.2`) in file storage.
- Validate input: task/subtask exists, priority is valid, dependency IDs exist and are not self-references, IDs and status cannot be changed through edit, at least one field given.
- Preserve fields that are not being edited.

### Phase 2: CLI and MCP commands
- CLI (`apps/cli`): `edit-task --id=<id>` and `edit-subtask --id=<parent.sub>` with `--title`, `--description`, `--details`, `--test-strategy`, `--priority`, `--dependencies`, `--append-details`, `--tag`.
- MCP (`apps/mcp`): `edit_task` and `edit_subtask` tools with the same fields; register them in the MCP tool tiers.

### Phase 3: Fill gaps in the existing manual commands
- Add a test strategy field to `add-subtask` (CLI and MCP).
- Add `--test-strategy` to CLI `add-task`.

### Phase 4: Agent setup
- Claude Code: slash commands and `CLAUDE.md` guidance on when to use `edit-*` (exact wording) versus `update-*` (AI rewrite).
- Antigravity: MCP configuration and a rules/workflow file with the same guidance.

### Phase 5: Quality
- Unit tests in `@tm/core` for the edit logic (fields, subtasks, validation, append format); CLI/MCP tests for output formatting, following the repo's test guidelines in `CLAUDE.md`.
- Docs in `apps/docs/`, a changeset, and `npm run turbo:typecheck`.

## Notes
- Test baseline on the original code: `tests/integration/manage-gitignore.test.js`, one `@tm/profiles` cursor test, and the `@tm/mcp` generate tool tests (timing out on `npx @modelcontextprotocol/inspector`) already fail.
- Jest has a pre-existing order-dependent flake (`__signal_exit_emitter__`); run `npx jest --clearCache` before `npm test` for a reliable result.
