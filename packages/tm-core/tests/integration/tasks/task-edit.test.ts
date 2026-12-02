/**
 * @fileoverview Integration tests for manual (no-AI) task editing
 *
 * Runs tasks.edit() through real TmCore services and file storage
 * against a temporary tasks.json.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTmCore, type TmCore } from '../../../src/index.js';

function readTasksFile(projectDir: string): any {
	return JSON.parse(
		fs.readFileSync(
			path.join(projectDir, '.taskmaster', 'tasks', 'tasks.json'),
			'utf-8'
		)
	);
}

describe('tasks.edit() - integration', () => {
	let projectDir: string;
	let tmCore: TmCore | null = null;

	beforeEach(() => {
		projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-task-edit-test-'));
		const tasksDir = path.join(projectDir, '.taskmaster', 'tasks');
		fs.mkdirSync(tasksDir, { recursive: true });

		fs.writeFileSync(
			path.join(tasksDir, 'tasks.json'),
			JSON.stringify({
				master: {
					tasks: [
						{
							id: 1,
							title: 'First',
							description: 'First task',
							status: 'pending',
							priority: 'medium',
							dependencies: [],
							details: 'Original details',
							testStrategy: '',
							subtasks: []
						},
						{
							id: 2,
							title: 'Second',
							description: 'Second task',
							status: 'in-progress',
							priority: 'low',
							dependencies: [1],
							details: '',
							testStrategy: 'Original strategy',
							metadata: { externalId: 'EXT-2' },
							subtasks: [
								{
									id: 1,
									title: 'Sub one',
									description: 'Sub one description',
									status: 'done',
									dependencies: [],
									details: 'Sub details',
									parentId: 2
								},
								{
									id: 2,
									title: 'Sub two',
									description: 'Sub two description',
									status: 'pending',
									dependencies: [1],
									details: '',
									parentId: 2,
									metadata: { keep: true }
								}
							]
						}
					],
					metadata: { created: '2026-01-01T00:00:00.000Z' }
				}
			}),
			'utf-8'
		);
		fs.writeFileSync(
			path.join(projectDir, '.taskmaster', 'config.json'),
			JSON.stringify({}),
			'utf-8'
		);
	});

	afterEach(async () => {
		if (tmCore) {
			await tmCore.close();
			tmCore = null;
		}
		fs.rmSync(projectDir, { recursive: true, force: true });
	});

	it('edits task fields as written and keeps the rest', async () => {
		tmCore = await createTmCore({ projectPath: projectDir });
		const details = '## Steps\n\n1. Keep *this* exactly  \n';

		const result = await tmCore.tasks.edit(
			'2',
			{ title: 'Second (edited)', details, priority: 'high' },
			'master'
		);

		expect(result.updatedFields).toEqual(['title', 'details', 'priority']);
		expect(result.isSubtask).toBe(false);

		const saved = readTasksFile(projectDir).master.tasks[1];
		expect(saved).toMatchObject({
			id: '2',
			title: 'Second (edited)',
			description: 'Second task',
			status: 'in-progress',
			priority: 'high',
			details,
			testStrategy: 'Original strategy',
			metadata: { externalId: 'EXT-2' }
		});
		expect(saved.subtasks).toHaveLength(2);
		expect(saved.updatedAt).toEqual(expect.any(String));
	});

	it('edits a subtask by dotted ID and keeps its other fields', async () => {
		tmCore = await createTmCore({ projectPath: projectDir });

		const result = await tmCore.tasks.edit(
			'2.2',
			{
				description: 'New sub description',
				testStrategy: 'Sub strategy',
				appendDetails: 'Note as written'
			},
			'master'
		);

		expect(result.isSubtask).toBe(true);
		expect(result.task?.id).toBe('2.2');

		const parent = readTasksFile(projectDir).master.tasks[1];
		const sub = parent.subtasks[1];
		expect(sub).toMatchObject({
			id: 2,
			title: 'Sub two',
			description: 'New sub description',
			testStrategy: 'Sub strategy',
			status: 'pending',
			dependencies: [1],
			metadata: { keep: true }
		});
		expect(sub.details).toMatch(
			/^<info added on (.+)>\nNote as written\n<\/info added on \1>$/
		);
		expect(parent.subtasks[0].title).toBe('Sub one');
		expect(parent.title).toBe('Second');
	});

	it('replaces subtask dependencies using the sibling number format', async () => {
		tmCore = await createTmCore({ projectPath: projectDir });

		await tmCore.tasks.edit('2.1', { dependencies: ['2'] }, 'master');

		const sub = readTasksFile(projectDir).master.tasks[1].subtasks[0];
		expect(sub.dependencies).toEqual([2]);
	});

	it('does not write anything when validation fails', async () => {
		tmCore = await createTmCore({ projectPath: projectDir });
		const before = fs.readFileSync(
			path.join(projectDir, '.taskmaster', 'tasks', 'tasks.json'),
			'utf-8'
		);

		await expect(
			tmCore.tasks.edit('1', { dependencies: ['99'] }, 'master')
		).rejects.toThrow('Dependency 99 not found');
		await expect(
			tmCore.tasks.edit('2.9', { title: 'x' }, 'master')
		).rejects.toThrow('Subtask 2.9 not found');

		const after = fs.readFileSync(
			path.join(projectDir, '.taskmaster', 'tasks', 'tasks.json'),
			'utf-8'
		);
		expect(after).toBe(before);
	});
});
