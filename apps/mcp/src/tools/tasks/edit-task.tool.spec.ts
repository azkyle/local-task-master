/**
 * @fileoverview Unit tests for the edit_task and edit_subtask MCP tools
 */

import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tm/core', async (importOriginal) => ({
	...(await importOriginal<typeof import('@tm/core')>()),
	createTmCore: vi.fn()
}));

import { createTmCore } from '@tm/core';
import {
	registerEditSubtaskTool,
	registerEditTaskTool
} from './edit-task.tool.js';

type ToolConfig = {
	name: string;
	parameters: { safeParse: (v: unknown) => { success: boolean } };
	execute: (args: any, context: any) => Promise<any>;
};

function registerTool(register: (server: any) => void): ToolConfig {
	let config: ToolConfig | undefined;
	register({ addTool: (c: ToolConfig) => (config = c) });
	return config!;
}

const context = {
	log: { info: vi.fn(), error: vi.fn(), debug: vi.fn(), warn: vi.fn() },
	session: {}
};

describe('edit_task / edit_subtask MCP tools', () => {
	let mockEdit: Mock;

	beforeEach(() => {
		vi.clearAllMocks();
		delete process.env.TASK_MASTER_PROJECT_ROOT;
		mockEdit = vi.fn().mockResolvedValue({
			taskId: '5.2',
			isSubtask: true,
			updatedFields: ['details'],
			task: { id: '5.2', title: 'Sub' }
		});
		(createTmCore as Mock).mockResolvedValue({ tasks: { edit: mockEdit } });
	});

	it('registers both tools by name', () => {
		expect(registerTool(registerEditTaskTool).name).toBe('edit_task');
		expect(registerTool(registerEditSubtaskTool).name).toBe('edit_subtask');
	});

	it('requires id and projectRoot', () => {
		const { parameters } = registerTool(registerEditTaskTool);

		expect(parameters.safeParse({ title: 'x' }).success).toBe(false);
		expect(
			parameters.safeParse({ id: '1', projectRoot: '/p', title: 'x' }).success
		).toBe(true);
	});

	it('passes only the provided fields and the subtask target to tm-core', async () => {
		const tool = registerTool(registerEditSubtaskTool);

		await tool.execute(
			{
				id: '5.2',
				projectRoot: '/project',
				tag: 'feature',
				details: '  Exact text\n',
				dependencies: '1'
			},
			context
		);

		expect(mockEdit).toHaveBeenCalledWith(
			'5.2',
			{ details: '  Exact text\n', dependencies: '1' },
			'feature',
			{ target: 'subtask' }
		);
	});

	it('returns the edit result', async () => {
		const tool = registerTool(registerEditSubtaskTool);

		const response = await tool.execute(
			{ id: '5.2', projectRoot: '/project', tag: 'master', details: 'x' },
			context
		);

		const payload = JSON.parse(response.content[0].text);
		expect(payload.data).toMatchObject({
			message: 'Successfully updated subtask 5.2',
			taskId: '5.2',
			isSubtask: true,
			updatedFields: ['details']
		});
	});

	it('returns an error response when the edit fails', async () => {
		mockEdit.mockRejectedValue(new Error('Task 99 not found'));
		const tool = registerTool(registerEditTaskTool);

		const response = await tool.execute(
			{ id: '99', projectRoot: '/project', tag: 'master', title: 'x' },
			context
		);

		expect(response.isError).toBe(true);
		expect(response.content[0].text).toContain(
			'Failed to edit task: Task 99 not found'
		);
		expect(mockEdit).toHaveBeenCalledWith('99', { title: 'x' }, 'master', {
			target: 'task'
		});
	});
});
