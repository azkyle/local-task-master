---
"task-master-ai": major
---

Remove built-in AI provider routing. Task Master no longer calls AI providers itself and no longer needs AI API keys; your AI agent (Claude Code, Google Antigravity, ...) does the AI work instead.

- The `models` command, the `models` MCP tool, and the `/taskmaster:setup-models` and `/taskmaster:view-models` slash commands are removed.
- `task-master init` no longer asks you to configure AI models.
- Existing `.taskmaster/config.json` files still load; their `models`, `claudeCode`, `codexCli` and `grokCli` sections are ignored.
- AI commands (`parse-prd`, `expand`, `update`, `update-task`, `update-subtask`, `add-task --prompt`, `analyze-complexity`, `scope-up`, `scope-down`, `research`) report that built-in AI routing was removed until their agent-driven replacements ship.
