/**
 * @fileoverview Unit tests for edit-task and edit-subtask commands
 */

import { Command } from 'commander';
import {
	type Mock,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vitest';

vi.mock('@tm/core', async (importOriginal) => ({
	...(await importOriginal<typeof import('@tm/core')>()),
	createTmCore: vi.fn()
}));

vi.mock('../utils/project-root.js', () => ({
	getProjectRoot: vi.fn().mockReturnValue('/test/project')
}));

import { createTmCore } from '@tm/core';
import { getProjectRoot } from '../utils/project-root.js';
import { EditSubtaskCommand, EditTaskCommand } from './edit.command.js';

describe('edit-task / edit-subtask commands', () => {
	let mockEdit: Mock;
	let consoleLogSpy: any;
	let consoleErrorSpy: any;
	let processExitSpy: any;

	function run(...args: string[]): Promise<Command> {
		const program = new Command().exitOverride();
		EditTaskCommand.register(program);
		EditSubtaskCommand.register(program);
		return program.parseAsync(['node', 'task-master', ...args]);
	}

	function loggedOutput(): string {
		return consoleLogSpy.mock.calls
			.map((c: unknown[]) => c.join(' '))
			.join('\n');
	}

	beforeEach(() => {
		vi.clearAllMocks();
		(getProjectRoot as Mock).mockReturnValue('/test/project');

		mockEdit = vi.fn().mockResolvedValue({
			taskId: '3',
			isSubtask: false,
			updatedFields: ['title', 'priority'],
			task: { id: '3', title: 'New title' }
		});
		(createTmCore as Mock).mockResolvedValue({ tasks: { edit: mockEdit } });

		consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
		consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		processExitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
			throw new Error('process.exit called');
		});
	});

	afterEach(() => {
		consoleLogSpy.mockRestore();
		consoleErrorSpy.mockRestore();
		processExitSpy.mockRestore();
	});

	describe('registration', () => {
		it('registers both commands with their names', () => {
			const program = new Command();
			EditTaskCommand.register(program);
			EditSubtaskCommand.register(program);

			expect(program.commands.map((c) => c.name())).toEqual([
				'edit-task',
				'edit-subtask'
			]);
		});

		it('offers every editable field as an option', () => {
			const longs = new EditTaskCommand().options.map((o) => o.long);

			expect(longs).toEqual(
				expect.arrayContaining([
					'--title',
					'--description',
					'--details',
					'--test-strategy',
					'--priority',
					'--dependencies',
					'--append-details',
					'--tag'
				])
			);
		});
	});

	describe('passing edits to tm-core', () => {
		it('passes text exactly as given, with the task target', async () => {
			await run(
				'edit-task',
				'3',
				'--title',
				'  New **title** ',
				'--details',
				'Line 1\n\nLine 2',
				'--test-strategy',
				'Run it',
				'--tag',
				'feature'
			);

			expect(mockEdit).toHaveBeenCalledWith(
				'3',
				{
					title: '  New **title** ',
					description: undefined,
					details: 'Line 1\n\nLine 2',
					testStrategy: 'Run it',
					priority: undefined,
					dependencies: undefined,
					appendDetails: undefined
				},
				'feature',
				{ target: 'task' }
			);
		});

		it('accepts --id and uses the subtask target for edit-subtask', async () => {
			await run('edit-subtask', '--id=3.2', '--append-details=Note');

			expect(mockEdit).toHaveBeenCalledWith(
				'3.2',
				expect.objectContaining({ appendDetails: 'Note' }),
				undefined,
				{ target: 'subtask' }
			);
		});

		it('passes the dependencies value through', async () => {
			await run('edit-task', '3', '--dependencies', '1,2.1');

			expect(mockEdit.mock.calls[0][1].dependencies).toBe('1,2.1');
		});

		it('passes an empty dependencies value through', async () => {
			await run('edit-task', '3', '--dependencies', '');

			expect(mockEdit.mock.calls[0][1].dependencies).toBe('');
		});
	});

	describe('output', () => {
		it('lists the changed fields in text mode', async () => {
			await run('edit-task', '3', '--title', 'New title', '--priority', 'high');

			const output = loggedOutput();
			expect(output).toContain('Updated task 3');
			expect(output).toContain('Title');
			expect(output).toContain('Priority');
		});

		it('prints the result as JSON', async () => {
			await run('edit-task', '3', '--title', 'New title', '-f', 'json');

			expect(JSON.parse(consoleLogSpy.mock.calls[0][0])).toEqual({
				success: true,
				taskId: '3',
				isSubtask: false,
				updatedFields: ['title', 'priority'],
				task: { id: '3', title: 'New title' }
			});
		});

		it('reports errors and exits with code 1', async () => {
			mockEdit.mockRejectedValue(new Error('Task 99 not found'));

			await expect(
				run('edit-task', '99', '--title', 'x', '-f', 'json')
			).rejects.toThrow('process.exit called');

			expect(JSON.parse(consoleLogSpy.mock.calls[0][0])).toEqual({
				success: false,
				error: 'Task 99 not found'
			});
			expect(processExitSpy).toHaveBeenCalledWith(1);
		});

		it('requires an ID', async () => {
			await expect(run('edit-task', '--title', 'x')).rejects.toThrow(
				'process.exit called'
			);

			expect(createTmCore).not.toHaveBeenCalled();
			expect(consoleErrorSpy.mock.calls.flat().join(' ')).toContain(
				'task ID is required'
			);
		});
	});
});
