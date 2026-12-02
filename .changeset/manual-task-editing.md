---
"task-master-ai": minor
---

Add manual, no-AI editing of tasks and subtasks, so your wording and formatting are saved exactly as written.

- New `task-master edit-task` and `task-master edit-subtask` commands, and matching `edit_task` and `edit_subtask` MCP tools. They change the title, description, details, test strategy, priority or dependencies, or append a timestamped note to the details. Only the fields you pass change.
- The default `core` MCP tool set now includes `add_task`, `add_subtask`, `edit_task` and `edit_subtask`, so agents can create and edit tasks by hand without switching to `standard`. `core` now has 11 tools and `standard` has 16.
- `add-subtask` (CLI and MCP) can set a test strategy, and CLI `add-task` accepts `--test-strategy` when creating a task manually.

The AI-assisted `update-task`, `update-subtask` and `update` commands are unchanged.
