/**
 * ai-services-unified.js
 *
 * Built-in AI provider routing has been removed from this fork. AI work is
 * done by an external agent (Claude Code, Google Antigravity, ...) using the
 * prepare/apply flow instead.
 *
 * This module is a temporary placeholder so existing commands still load.
 * Each AI command is being migrated to prepare/apply; once that is done this
 * file is deleted. See .taskmaster/docs/local-ai-plan.md.
 */

export class AiRoutingRemovedError extends Error {
	constructor(serviceName) {
		super(
			`Built-in AI routing has been removed (${serviceName}). ` +
				'Run this command with your AI agent using the prepare/apply flow ' +
				'(see .taskmaster/docs/local-ai-plan.md).'
		);
		this.name = 'AiRoutingRemovedError';
		this.code = 'AI_ROUTING_REMOVED';
	}
}

function removed(serviceName) {
	return async () => {
		throw new AiRoutingRemovedError(serviceName);
	};
}

export const generateTextService = removed('generateTextService');
export const streamTextService = removed('streamTextService');
export const streamObjectService = removed('streamObjectService');
export const generateObjectService = removed('generateObjectService');

/** Telemetry for AI usage no longer exists; kept as a no-op for callers. */
export async function logAiUsage() {
	return null;
}
