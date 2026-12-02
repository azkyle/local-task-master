/**
 * @fileoverview edit_task and edit_subtask MCP tools
 * Manually change task or subtask fields exactly as written (no AI).
 */

import type { TaskEditTarget } from '@tm/core';
import type { FastMCP } from 'fastmcp';
import { z } from 'zod';
import { handleApiResult, withToolContext } from '../../shared/utils.js';
import type { ToolContext } from '../../shared/types.js';

function createEditSchema(target: TaskEditTarget) {
	return z.object({
		id: z
			.string()
			.describe(
				target === 'subtask'
					? "Subtask ID in the format 'parentId.subtaskId' (e.g., '5.2')"
					: "Task ID (e.g., '15'). Use edit_subtask for subtasks."
			),
		title: z.string().optional().describe('Replace the title'),
		description: z.string().optional().describe('Replace the description'),
		details: z
			.string()
			.optional()
			.describe('Replace the implementation details'),
		testStrategy: z.string().optional().describe('Replace the test strategy'),
		priority: z
			.string()
			.optional()
			.describe('Replace the priority (low, medium, high, critical)'),
		dependencies: z
			.string()
			.optional()
			.describe(
				target === 'subtask'
					? "Replace dependencies: comma-separated IDs. A plain number is a sibling subtask (e.g., '1' on 5.2 means 5.1). Empty string removes all."
					: "Replace dependencies: comma-separated IDs (e.g., '1,2,3.1'). Empty string removes all."
			),
		appendDetails: z
			.string()
			.optional()
			.describe('Append a timestamped note to the details'),
		projectRoot: z
			.string()
			.describe('The directory of the project. Must be an absolute path.'),
		tag: z.string().optional().describe('Tag context to operate on')
	});
}

type EditArgs = z.infer<ReturnType<typeof createEditSchema>>;

const TOOL_TEXT: Record<
	TaskEditTarget,
	{ name: string; toolName: string; title: string; description: string }
> = {
	task: {
		name: 'edit_task',
		toolName: 'edit-task',
		title: 'Edit Task',
		description:
			'Manually edit a task without AI. Only the fields you provide change, and text is saved exactly as written. Use update_task for AI-assisted changes and set_task_status for status.'
	},
	subtask: {
		name: 'edit_subtask',
		toolName: 'edit-subtask',
		title: 'Edit Subtask',
		description:
			'Manually edit a subtask without AI. Only the fields you provide change, and text is saved exactly as written. Use update_subtask for AI-assisted changes and set_task_status for status.'
	}
};

function registerEditTool(server: FastMCP, target: TaskEditTarget) {
	const text = TOOL_TEXT[target];

	server.addTool({
		name: text.name,
		description: text.description,
		parameters: createEditSchema(target),
		annotations: {
			title: text.title,
			destructiveHint: true
		},
		execute: withToolContext(
			text.toolName,
			async (args: EditArgs, { log, tmCore }: ToolContext) => {
				const { id, projectRoot, tag, ...edits } = args;

				try {
					log.info(
						`Editing ${target} ${id}${tag ? ` in tag: ${tag}` : ' in current tag'}`
					);

					const result = await tmCore.tasks.edit(id, edits, tag, { target });

					log.info(
						`Edited ${target} ${result.taskId}: ${result.updatedFields.join(', ')}`
					);

					return handleApiResult({
						result: {
							success: true,
							data: {
								message: `Successfully updated ${target} ${result.taskId}`,
								...result
							}
						},
						log,
						projectRoot,
						tag
					});
				} catch (error: unknown) {
					const err = error instanceof Error ? error : new Error(String(error));
					log.error(`Error in ${text.toolName}: ${err.message}`);
					if (err.stack) {
						log.debug(err.stack);
					}
					return handleApiResult({
						result: {
							success: false,
							error: { message: `Failed to edit ${target}: ${err.message}` }
						},
						log,
						projectRoot,
						tag
					});
				}
			}
		)
	});
}

/**
 * Register the edit_task tool with the MCP server
 */
export function registerEditTaskTool(server: FastMCP) {
	registerEditTool(server, 'task');
}

/**
 * Register the edit_subtask tool with the MCP server
 */
export function registerEditSubtaskTool(server: FastMCP) {
	registerEditTool(server, 'subtask');
}
