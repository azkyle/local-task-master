---
"task-master-ai": patch
---

Fix subtasks being saved with `"parentId": "undefined"` in `tasks.json`. Commands such as `set-status` and `edit-subtask` now save the parent task's ID, and repair subtasks that already had `"undefined"`.
