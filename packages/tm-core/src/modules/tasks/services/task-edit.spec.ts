import { describe, expect, it } from 'vitest';
import type { Subtask, Task } from '../../../common/types/index.js';
import { TaskMasterError } from '../../../common/errors/task-master-error.js';
import { formatAppendedNote, planTaskEdit } from './task-edit.js';

const NOW = new Date('2026-01-02T03:04:05.000Z');

function subtask(
	id: number,
	parentId: string,
	overrides: Partial<Subtask> = {}
): Subtask {
	return {
		id,
		parentId,
		title: `Subtask ${parentId}.${id}`,
		description: '',
		status: 'pending',
		priority: 'medium',
		dependencies: [],
		details: '',
		testStrategy: '',
		...overrides
	};
}

function task(id: string, overrides: Partial<Task> = {}): Task {
	return {
		id,
		title: `Task ${id}`,
		description: `Description ${id}`,
		status: 'pending',
		priority: 'medium',
		dependencies: [],
		details: '',
		testStrategy: '',
		subtasks: [],
		...overrides
	};
}

function sampleTasks(): Task[] {
	return [
		task('1'),
		task('2', {
			details: 'Existing details',
			subtasks: [
				subtask(1, '2'),
				subtask(2, '2', { details: 'Sub details' }),
				subtask(3, '2')
			]
		}),
		task('3', { subtasks: [subtask(1, '3')] })
	];
}

describe('formatAppendedNote', () => {
	it('uses the timestamped info block', () => {
		expect(formatAppendedNote('Note', NOW)).toBe(
			'<info added on 2026-01-02T03:04:05.000Z>\nNote\n</info added on 2026-01-02T03:04:05.000Z>'
		);
	});
});

describe('planTaskEdit', () => {
	describe('field replacement', () => {
		it('stores text exactly as given, without trimming or reformatting', () => {
			const text = '  **Keep** this\n\n- exact\tformatting  ';
			const plan = planTaskEdit(
				sampleTasks(),
				'1',
				{
					title: '  Exact Title ',
					description: text,
					details: text,
					testStrategy: text
				},
				NOW
			);

			expect(plan.updates).toEqual({
				title: '  Exact Title ',
				description: text,
				details: text,
				testStrategy: text,
				updatedAt: NOW.toISOString()
			});
			expect(plan.updatedFields).toEqual([
				'title',
				'description',
				'details',
				'testStrategy'
			]);
			expect(plan.isSubtask).toBe(false);
		});

		it('only includes the fields being edited', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'1',
				{ description: 'New' },
				NOW
			);

			expect(Object.keys(plan.updates).sort()).toEqual([
				'description',
				'updatedAt'
			]);
		});

		it('allows clearing description, details and test strategy', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'2',
				{ details: '', description: '', testStrategy: '' },
				NOW
			);

			expect(plan.updates.details).toBe('');
			expect(plan.updates.description).toBe('');
			expect(plan.updates.testStrategy).toBe('');
		});

		it('normalizes priority case', () => {
			const plan = planTaskEdit(sampleTasks(), '1', { priority: 'HIGH' }, NOW);

			expect(plan.updates.priority).toBe('high');
		});

		it('recognizes subtask IDs', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'2.2',
				{ title: 'Renamed' },
				NOW
			);

			expect(plan.isSubtask).toBe(true);
			expect(plan.updates.title).toBe('Renamed');
		});
	});

	describe('appending a note', () => {
		it('appends a timestamped block after existing details', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'2',
				{ appendDetails: 'Note' },
				NOW
			);

			expect(plan.updates.details).toBe(
				`Existing details\n${formatAppendedNote('Note', NOW)}`
			);
			expect(plan.updatedFields).toEqual(['appendDetails']);
		});

		it('uses only the block when details are empty', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'1',
				{ appendDetails: 'Note' },
				NOW
			);

			expect(plan.updates.details).toBe(formatAppendedNote('Note', NOW));
		});

		it('appends to the replacement details when both are given', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'2.2',
				{ details: 'Replaced', appendDetails: 'Note' },
				NOW
			);

			expect(plan.updates.details).toBe(
				`Replaced\n${formatAppendedNote('Note', NOW)}`
			);
			expect(plan.updatedFields).toEqual(['details', 'appendDetails']);
		});

		it('appends to a subtask’s own details', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'2.2',
				{ appendDetails: 'Note' },
				NOW
			);

			expect(plan.updates.details).toBe(
				`Sub details\n${formatAppendedNote('Note', NOW)}`
			);
		});
	});

	describe('dependencies', () => {
		it('stores task dependencies as strings and removes duplicates', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'3',
				{ dependencies: ['1', ' 2 ', '2', '2.1'] },
				NOW
			);

			expect(plan.updates.dependencies).toEqual(['1', '2', '2.1']);
		});

		it('treats a plain number on a subtask as a sibling and stores it as a number', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'2.3',
				{ dependencies: ['1', '2.2', '3.1'] },
				NOW
			);

			expect(plan.updates.dependencies).toEqual([1, 2, '3.1']);
		});

		it('accepts a comma-separated string', () => {
			const plan = planTaskEdit(
				sampleTasks(),
				'3',
				{ dependencies: '1, 2 ,2.1' },
				NOW
			);

			expect(plan.updates.dependencies).toEqual(['1', '2', '2.1']);
		});

		it('treats an empty string as removing all dependencies', () => {
			const plan = planTaskEdit(sampleTasks(), '2', { dependencies: '' }, NOW);

			expect(plan.updates.dependencies).toEqual([]);
		});

		it('allows an empty list to remove all dependencies', () => {
			const plan = planTaskEdit(sampleTasks(), '2', { dependencies: [] }, NOW);

			expect(plan.updates.dependencies).toEqual([]);
		});

		it.each([
			['task self-reference', '2', ['2']],
			['subtask self-reference by number', '2.2', ['2']],
			['subtask self-reference by full ID', '2.2', ['2.2']]
		])('rejects a %s', (_label, id, deps) => {
			expect(() =>
				planTaskEdit(sampleTasks(), id, { dependencies: deps }, NOW)
			).toThrow('cannot depend on itself');
		});

		it.each([
			['missing task', '1', ['99']],
			['missing subtask', '1', ['2.9']],
			['missing sibling', '2.1', ['9']]
		])('rejects a %s', (_label, id, deps) => {
			expect(() =>
				planTaskEdit(sampleTasks(), id, { dependencies: deps }, NOW)
			).toThrow('not found');
		});

		it('rejects malformed and empty IDs', () => {
			expect(() =>
				planTaskEdit(sampleTasks(), '1', { dependencies: ['abc'] }, NOW)
			).toThrow('Invalid dependency ID');
			expect(() =>
				planTaskEdit(sampleTasks(), '1', { dependencies: [' '] }, NOW)
			).toThrow('cannot be empty');
		});
	});

	describe('validation', () => {
		it('requires at least one field', () => {
			expect(() => planTaskEdit(sampleTasks(), '1', {}, NOW)).toThrow(
				'Nothing to edit'
			);
		});

		it.each(['status', 'id', 'subtasks', 'parentId'])(
			'refuses to change %s',
			(field) => {
				expect(() =>
					planTaskEdit(sampleTasks(), '1', { [field]: 'x' } as never, NOW)
				).toThrow('cannot be changed with edit');
			}
		);

		it('rejects an empty title', () => {
			expect(() =>
				planTaskEdit(sampleTasks(), '1', { title: '   ' }, NOW)
			).toThrow('Title cannot be empty');
		});

		it('rejects an empty note', () => {
			expect(() =>
				planTaskEdit(sampleTasks(), '1', { appendDetails: '\n' }, NOW)
			).toThrow('cannot be empty');
		});

		it('rejects an invalid priority', () => {
			expect(() =>
				planTaskEdit(sampleTasks(), '1', { priority: 'urgent' }, NOW)
			).toThrow('Invalid priority: urgent');
		});

		it('rejects non-text values', () => {
			expect(() =>
				planTaskEdit(sampleTasks(), '1', { title: 5 } as never, NOW)
			).toThrow('must be text');
		});

		it.each([
			['task', '99', 'Task 99 not found'],
			['parent', '99.1', 'Parent task 99 not found'],
			['subtask', '2.9', 'Subtask 2.9 not found'],
			['malformed subtask ID', '2.x', 'Invalid subtask ID']
		])('reports a missing or invalid %s', (_label, id, message) => {
			expect(() =>
				planTaskEdit(sampleTasks(), id, { title: 'x' }, NOW)
			).toThrow(message);
		});

		it('rejects a subtask ID when a task is required', () => {
			expect(() =>
				planTaskEdit(sampleTasks(), '2.1', { title: 'x' }, NOW, 'task')
			).toThrow('Use edit-subtask');
		});

		it('rejects a task ID when a subtask is required', () => {
			expect(() =>
				planTaskEdit(sampleTasks(), '2', { title: 'x' }, NOW, 'subtask')
			).toThrow('is not a subtask ID');
		});

		it('accepts matching ID kinds', () => {
			expect(
				planTaskEdit(sampleTasks(), '2', { title: 'x' }, NOW, 'task').isSubtask
			).toBe(false);
			expect(
				planTaskEdit(sampleTasks(), '2.1', { title: 'x' }, NOW, 'subtask')
					.isSubtask
			).toBe(true);
		});

		it('throws TaskMasterError', () => {
			expect(() => planTaskEdit(sampleTasks(), '1', {}, NOW)).toThrow(
				TaskMasterError
			);
		});
	});
});
