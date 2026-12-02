/**
 * @fileoverview Manual (no-AI) task and subtask editing
 *
 * Validates a set of field edits and turns them into a storage update.
 * Text is stored exactly as given: nothing is rewritten, reformatted or trimmed.
 */

import { TASK_PRIORITIES } from '../../../common/constants/index.js';
import {
	ERROR_CODES,
	TaskMasterError
} from '../../../common/errors/task-master-error.js';
import type {
	Subtask,
	Task,
	TaskPriority
} from '../../../common/types/index.js';
import { isValidTaskIdFormat } from '../validation/task-id.js';

/**
 * Fields that can be changed with a manual edit.
 * Status is changed with set-status; IDs, parent and subtasks cannot be edited.
 */
export interface TaskEditInput {
	/** Replace the title */
	title?: string;
	/** Replace the description */
	description?: string;
	/** Replace the implementation details */
	details?: string;
	/** Replace the test strategy */
	testStrategy?: string;
	/** Replace the priority (low, medium, high, critical) */
	priority?: string;
	/**
	 * Replace the dependency list, as a list or a comma-separated string.
	 * An empty list or empty string removes all dependencies.
	 * For a subtask, a plain number refers to a sibling subtask (e.g. "2" on 5.4 means 5.2).
	 */
	dependencies?: string[] | string;
	/** Append a timestamped note to the details */
	appendDetails?: string;
}

/**
 * What kind of item an edit is meant for. When set, an ID of the other kind
 * is rejected (e.g. edit-task given "3.2").
 */
export type TaskEditTarget = 'task' | 'subtask';

/** Options for a manual edit */
export interface TaskEditOptions {
	/** Require a task ID or a subtask ID */
	target?: TaskEditTarget;
}

/** The names of the fields a manual edit can change */
export type TaskEditField = keyof TaskEditInput;

export const TASK_EDIT_FIELDS: readonly TaskEditField[] = [
	'title',
	'description',
	'details',
	'testStrategy',
	'priority',
	'dependencies',
	'appendDetails'
] as const;

/**
 * Result of a manual edit
 */
export interface TaskEditResult {
	/** The ID that was edited, e.g. "3" or "3.2" */
	taskId: string;
	/** Whether the edited item is a subtask */
	isSubtask: boolean;
	/** The fields that were changed, in TASK_EDIT_FIELDS order */
	updatedFields: TaskEditField[];
	/** The task or subtask after the edit */
	task: Task | null;
}

/**
 * A validated edit, ready to pass to storage
 */
export interface TaskEditPlan {
	isSubtask: boolean;
	updates: Partial<Task>;
	updatedFields: TaskEditField[];
}

/**
 * Format a note for appending to details, using Task Master's existing
 * timestamped block (the same one update-subtask uses).
 */
export function formatAppendedNote(note: string, now: Date): string {
	const timestamp = now.toISOString();
	return `<info added on ${timestamp}>\n${note}\n</info added on ${timestamp}>`;
}

function validationError(message: string, taskId: string): TaskMasterError {
	return new TaskMasterError(message, ERROR_CODES.VALIDATION_ERROR, {
		operation: 'editTask',
		resource: 'task',
		taskId
	});
}

/**
 * Find the task or subtask being edited
 */
function findTarget(
	tasks: Task[],
	taskId: string
): { task: Task | Subtask; parent?: Task } {
	if (taskId.includes('.')) {
		const parts = taskId.split('.');
		if (parts.length !== 2 || !/^\d+$/.test(parts[1])) {
			throw validationError(
				`Invalid subtask ID: ${taskId}. Expected format: <parentId>.<subtaskId>, e.g. 3.2`,
				taskId
			);
		}
		const [parentId, subId] = parts;
		const parent = tasks.find((t) => String(t.id) === parentId);
		if (!parent) {
			throw new TaskMasterError(
				`Parent task ${parentId} not found`,
				ERROR_CODES.TASK_NOT_FOUND,
				{ operation: 'editTask', resource: 'task', taskId }
			);
		}
		const subtask = parent.subtasks?.find((st) => String(st.id) === subId);
		if (!subtask) {
			throw new TaskMasterError(
				`Subtask ${taskId} not found`,
				ERROR_CODES.TASK_NOT_FOUND,
				{ operation: 'editTask', resource: 'task', taskId }
			);
		}
		return { task: subtask, parent };
	}

	const task = tasks.find((t) => String(t.id) === taskId);
	if (!task) {
		throw new TaskMasterError(
			`Task ${taskId} not found`,
			ERROR_CODES.TASK_NOT_FOUND,
			{ operation: 'editTask', resource: 'task', taskId }
		);
	}
	return { task };
}

/**
 * Check that a task or subtask ID exists
 */
function idExists(tasks: Task[], id: string): boolean {
	if (id.includes('.')) {
		const [parentId, subId] = id.split('.');
		const parent = tasks.find((t) => String(t.id) === parentId);
		return !!parent?.subtasks?.some((st) => String(st.id) === subId);
	}
	return tasks.some((t) => String(t.id) === id);
}

/**
 * Validate and normalize a replacement dependency list.
 * Tasks store dependencies as strings. Subtasks follow the existing file format:
 * sibling subtasks as numbers, anything else as a dotted string.
 */
function resolveDependencies(
	tasks: Task[],
	taskId: string,
	parent: Task | undefined,
	dependencies: string[]
): Array<string | number> {
	const resolved: Array<string | number> = [];
	const seen = new Set<string>();

	for (const raw of dependencies) {
		const dep = String(raw).trim();
		if (!dep) {
			throw validationError('Dependency IDs cannot be empty', taskId);
		}
		if (!isValidTaskIdFormat(dep)) {
			throw validationError(`Invalid dependency ID: ${dep}`, taskId);
		}

		// Full ID used for existence and self-reference checks
		const fullId = parent && /^\d+$/.test(dep) ? `${parent.id}.${dep}` : dep;

		if (fullId === taskId) {
			throw validationError(`${taskId} cannot depend on itself`, taskId);
		}
		if (!idExists(tasks, fullId)) {
			throw validationError(
				parent && /^\d+$/.test(dep)
					? `Dependency ${dep} not found: subtask ${fullId} does not exist`
					: `Dependency ${dep} not found`,
				taskId
			);
		}
		if (seen.has(fullId)) {
			continue;
		}
		seen.add(fullId);

		if (parent) {
			const [depParent, depSub] = fullId.split('.');
			resolved.push(
				depSub !== undefined && depParent === String(parent.id)
					? Number(depSub)
					: fullId
			);
		} else {
			resolved.push(fullId);
		}
	}

	return resolved;
}

/**
 * Validate a manual edit against the current tasks and build the storage update.
 *
 * @param tasks - All tasks in the tag
 * @param taskId - Task ID ("3") or subtask ID ("3.2")
 * @param edits - The fields to change
 * @param now - Time used for the appended note and updatedAt
 * @param target - Optionally require a task ID or a subtask ID
 */
export function planTaskEdit(
	tasks: Task[],
	taskId: string,
	edits: TaskEditInput,
	now: Date = new Date(),
	target?: TaskEditTarget
): TaskEditPlan {
	const id = String(taskId).trim();
	if (!id) {
		throw validationError('A task ID is required', id);
	}
	if (target === 'task' && id.includes('.')) {
		throw validationError(
			`${id} is a subtask ID. Use edit-subtask (MCP: edit_subtask) to edit subtasks.`,
			id
		);
	}
	if (target === 'subtask' && !id.includes('.')) {
		throw validationError(
			`${id} is not a subtask ID. Use <parentId>.<subtaskId> (e.g. ${id}.1), or edit-task (MCP: edit_task) to edit a task.`,
			id
		);
	}

	const input = (edits ?? {}) as Record<string, unknown>;
	const unknownFields = Object.keys(input).filter(
		(key) =>
			input[key] !== undefined &&
			!TASK_EDIT_FIELDS.includes(key as TaskEditField)
	);
	if (unknownFields.length > 0) {
		throw validationError(
			`These fields cannot be changed with edit: ${unknownFields.join(', ')}. ` +
				'Use set-status to change status.',
			id
		);
	}

	const updatedFields = TASK_EDIT_FIELDS.filter(
		(field) => input[field] !== undefined
	);
	if (updatedFields.length === 0) {
		throw validationError(
			`Nothing to edit. Provide at least one of: ${TASK_EDIT_FIELDS.join(', ')}`,
			id
		);
	}

	const { task: current, parent } = findTarget(tasks, id);
	const updates: Partial<Task> = {};

	for (const field of [
		'title',
		'description',
		'details',
		'testStrategy',
		'appendDetails'
	] as const) {
		if (input[field] !== undefined && typeof input[field] !== 'string') {
			throw validationError(`${field} must be text`, id);
		}
	}

	if (edits.title !== undefined) {
		if (edits.title.trim() === '') {
			throw validationError('Title cannot be empty', id);
		}
		updates.title = edits.title;
	}
	if (edits.description !== undefined) {
		updates.description = edits.description;
	}
	if (edits.details !== undefined) {
		updates.details = edits.details;
	}
	if (edits.testStrategy !== undefined) {
		updates.testStrategy = edits.testStrategy;
	}

	if (edits.priority !== undefined) {
		const priority = String(edits.priority).trim().toLowerCase();
		if (!TASK_PRIORITIES.includes(priority as TaskPriority)) {
			throw validationError(
				`Invalid priority: ${edits.priority}. Valid values: ${TASK_PRIORITIES.join(', ')}`,
				id
			);
		}
		updates.priority = priority as TaskPriority;
	}

	if (edits.dependencies !== undefined) {
		const deps = edits.dependencies;
		if (typeof deps !== 'string' && !Array.isArray(deps)) {
			throw validationError('dependencies must be a list of IDs', id);
		}
		const list =
			typeof deps === 'string'
				? deps
						.split(',')
						.map((dep) => dep.trim())
						.filter((dep) => dep !== '')
				: deps;
		updates.dependencies = resolveDependencies(
			tasks,
			id,
			parent,
			list
		) as string[];
	}

	if (edits.appendDetails !== undefined) {
		if (edits.appendDetails.trim() === '') {
			throw validationError('The note to append cannot be empty', id);
		}
		const base =
			updates.details !== undefined ? updates.details : current.details || '';
		const note = formatAppendedNote(edits.appendDetails, now);
		updates.details = base ? `${base}\n${note}` : note;
	}

	updates.updatedAt = now.toISOString();

	return { isSubtask: !!parent, updates, updatedFields };
}
