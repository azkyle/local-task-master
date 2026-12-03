/**
 * @fileoverview Regression test: saving must not write parentId "undefined"
 *
 * Subtasks created by older code often have no parentId. Saving through
 * FileStorage used to store the literal text "undefined" for them.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileStorage } from '../../../src/modules/storage/adapters/file-storage/file-storage.js';

describe('FileStorage subtask parentId', () => {
	let tempDir: string;
	let tasksPath: string;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-parent-id-test-'));
		const tasksDir = path.join(tempDir, '.taskmaster', 'tasks');
		fs.mkdirSync(tasksDir, { recursive: true });
		tasksPath = path.join(tasksDir, 'tasks.json');

		fs.writeFileSync(
			tasksPath,
			JSON.stringify({
				master: {
					tasks: [
						{
							id: 4,
							title: 'Parent',
							description: '',
							status: 'pending',
							priority: 'medium',
							dependencies: [],
							details: '',
							testStrategy: '',
							subtasks: [
								{
									id: 1,
									title: 'No parentId',
									status: 'pending',
									dependencies: []
								},
								{
									id: 2,
									title: 'Already broken',
									status: 'pending',
									dependencies: [],
									parentId: 'undefined'
								},
								{
									id: 3,
									title: 'Has parentId',
									status: 'pending',
									dependencies: [],
									parentId: 4
								}
							]
						}
					],
					metadata: {}
				}
			}),
			'utf-8'
		);
	});

	afterEach(() => {
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	function savedSubtasks(): any[] {
		return JSON.parse(fs.readFileSync(tasksPath, 'utf-8')).master.tasks[0]
			.subtasks;
	}

	it('stores the parent task ID instead of "undefined" when saving', async () => {
		const storage = new FileStorage(tempDir);

		await storage.saveTasks(await storage.loadTasks('master'), 'master');

		expect(savedSubtasks().map((st) => st.parentId)).toEqual(['4', '4', '4']);
	});

	it('stores the parent task ID when a subtask is updated', async () => {
		const storage = new FileStorage(tempDir);

		await storage.updateTask('4.1', { title: 'Renamed' }, 'master');

		const subtasks = savedSubtasks();
		expect(subtasks[0]).toMatchObject({ title: 'Renamed', parentId: '4' });
		expect(fs.readFileSync(tasksPath, 'utf-8')).not.toContain('"undefined"');
	});
});
