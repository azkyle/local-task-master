/**
 * @fileoverview edit-task and edit-subtask commands
 * Manually change task or subtask fields exactly as written (no AI).
 * Thin presentation layer over tmCore.tasks.edit().
 */

import {
	type TaskEditField,
	type TaskEditInput,
	type TaskEditResult,
	type TaskEditTarget,
	type TmCore,
	createTmCore
} from '@tm/core';
import boxen from 'boxen';
import chalk from 'chalk';
import { Command } from 'commander';
import { displayError } from '../utils/error-handler.js';
import { getProjectRoot } from '../utils/project-root.js';

/**
 * Options for the edit-task and edit-subtask commands
 */
export interface EditCommandOptions {
	id?: string;
	title?: string;
	description?: string;
	details?: string;
	testStrategy?: string;
	priority?: string;
	dependencies?: string;
	appendDetails?: string;
	tag?: string;
	format?: 'text' | 'json';
	silent?: boolean;
	project?: string;
}

/** Display labels for edited fields */
const FIELD_LABELS: Record<TaskEditField, string> = {
	title: 'Title',
	description: 'Description',
	details: 'Details',
	testStrategy: 'Test strategy',
	priority: 'Priority',
	dependencies: 'Dependencies',
	appendDetails: 'Note appended to details'
};

const COMMAND_TEXT: Record<
	TaskEditTarget,
	{ name: string; noun: string; description: string; example: string }
> = {
	task: {
		name: 'edit-task',
		noun: 'task',
		description: 'Manually edit a task exactly as written (no AI)',
		example: '3'
	},
	subtask: {
		name: 'edit-subtask',
		noun: 'subtask',
		description: 'Manually edit a subtask exactly as written (no AI)',
		example: '3.2'
	}
};

/**
 * Shared implementation for edit-task and edit-subtask
 */
export class EditCommand extends Command {
	private tmCore?: TmCore;
	private lastResult?: TaskEditResult;
	private readonly target: TaskEditTarget;

	constructor(target: TaskEditTarget, name?: string) {
		const text = COMMAND_TEXT[target];
		super(name || text.name);
		this.target = target;

		this.description(text.description)
			.argument('[id]', `${text.noun} ID (e.g., ${text.example})`)
			.option(
				'-i, --id <id>',
				`${text.noun} ID (fallback if not using positional)`
			)
			.option('--title <text>', 'Replace the title')
			.option('--description <text>', 'Replace the description')
			.option('--details <text>', 'Replace the implementation details')
			.option('--test-strategy <text>', 'Replace the test strategy')
			.option(
				'--priority <priority>',
				'Replace the priority (low, medium, high, critical)'
			)
			.option(
				'--dependencies <ids>',
				target === 'subtask'
					? 'Replace dependencies: comma-separated IDs; a plain number is a sibling subtask (use "" to remove all)'
					: 'Replace dependencies: comma-separated IDs (use "" to remove all)'
			)
			.option(
				'--append-details <text>',
				'Append a timestamped note to the details'
			)
			.option('-t, --tag <tag>', 'Tag to use (defaults to the active tag)')
			.option('-f, --format <format>', 'Output format (text, json)', 'text')
			.option('--silent', 'Suppress output (useful for programmatic usage)')
			.option(
				'-p, --project <path>',
				'Project root directory (auto-detected if not provided)'
			)
			.addHelpText(
				'after',
				`\nExamples:\n` +
					`  task-master ${text.name} ${text.example} --title="New title"\n` +
					`  task-master ${text.name} --id=${text.example} --details="Exact text" --priority=high\n` +
					`  task-master ${text.name} ${text.example} --append-details="Note to add"\n`
			)
			.action(async (idArg?: string, options?: EditCommandOptions) => {
				await this.executeCommand({ ...options, id: idArg || options?.id });
			});
	}

	/**
	 * Build the edit input from the given options
	 */
	private toEditInput(options: EditCommandOptions): TaskEditInput {
		return {
			title: options.title,
			description: options.description,
			details: options.details,
			testStrategy: options.testStrategy,
			priority: options.priority,
			dependencies: options.dependencies,
			appendDetails: options.appendDetails
		};
	}

	private async executeCommand(options: EditCommandOptions): Promise<void> {
		const text = COMMAND_TEXT[this.target];
		let hasError = false;

		try {
			if (!options.id) {
				throw new Error(
					`A ${text.noun} ID is required.\n` +
						`Usage: task-master ${text.name} ${text.example} --title="New title"`
				);
			}

			this.tmCore = await createTmCore({
				projectPath: getProjectRoot(options.project)
			});

			this.lastResult = await this.tmCore.tasks.edit(
				options.id,
				this.toEditInput(options),
				options.tag,
				{ target: this.target }
			);

			this.displayResult(this.lastResult, options);
		} catch (error: any) {
			hasError = true;
			if (options.format === 'json') {
				const message = error?.getSanitizedDetails
					? error.getSanitizedDetails().message
					: error instanceof Error
						? error.message
						: String(error);
				console.log(JSON.stringify({ success: false, error: message }));
			} else if (!options.silent) {
				displayError(error, { skipExit: true });
			}
		}

		if (hasError) {
			process.exit(1);
		}
	}

	private displayResult(
		result: TaskEditResult,
		options: EditCommandOptions
	): void {
		if (options.format === 'json') {
			console.log(JSON.stringify({ success: true, ...result }, null, 2));
			return;
		}
		if (options.silent) {
			return;
		}

		const noun = result.isSubtask ? 'subtask' : 'task';
		const fields = result.updatedFields
			.map((field) => `  ${chalk.cyan('•')} ${FIELD_LABELS[field]}`)
			.join('\n');

		console.log(
			boxen(
				chalk.white.bold(`✅ Updated ${noun} ${result.taskId}`) +
					(result.task?.title ? `: ${chalk.white(result.task.title)}` : '') +
					'\n\n' +
					chalk.blue('Changed:') +
					'\n' +
					fields +
					'\n\n' +
					chalk.gray(`View it with: task-master show ${result.taskId}`),
				{
					padding: 1,
					borderColor: 'green',
					borderStyle: 'round',
					margin: { top: 1 }
				}
			)
		);
	}

	/**
	 * Get the last command result (useful for testing or chaining)
	 */
	getLastResult(): TaskEditResult | undefined {
		return this.lastResult;
	}
}

/**
 * edit-task: manually edit a task
 */
export class EditTaskCommand extends EditCommand {
	constructor(name?: string) {
		super('task', name);
	}

	static register(program: Command, name?: string): EditTaskCommand {
		const command = new EditTaskCommand(name);
		program.addCommand(command);
		return command;
	}
}

/**
 * edit-subtask: manually edit a subtask
 */
export class EditSubtaskCommand extends EditCommand {
	constructor(name?: string) {
		super('subtask', name);
	}

	static register(program: Command, name?: string): EditSubtaskCommand {
		const command = new EditSubtaskCommand(name);
		program.addCommand(command);
		return command;
	}
}
