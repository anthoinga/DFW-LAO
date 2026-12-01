import { error, json } from '@sveltejs/kit';
import {
	issueChatToken,
	streamReply,
	systemPrompt,
	validateMessages,
	verifyChatToken
} from '#lib/server/chat.ts';
import { consumeChatQuota } from '#lib/server/db.ts';
import { env } from '#lib/server/env.ts';
import { verifyTurnstile } from '#lib/server/security.ts';
import type { RequestHandler } from './$types';

/**
 * POST { messages, turnstileToken? , chatToken? } → text/event-stream.
 * Guarded by Turnstile (first turn), a per-IP rate limit, a daily global cap and the prepaid API balance.
 */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	const apiKey = env.ANTHROPIC_API_KEY;
	if (!apiKey) return json({ error: 'unavailable' }, { status: 503 });

	const body = (await request.json().catch(() => null)) as {
		messages?: unknown;
		turnstileToken?: string;
		chatToken?: string;
	} | null;
	const messages = validateMessages(body?.messages);
	if (!messages) error(400, 'Invalid messages');

	const ip = getClientAddress();
	let chatToken = body?.chatToken;
	if (!(await verifyChatToken(chatToken))) {
		if (!(await verifyTurnstile(body?.turnstileToken ?? null, ip)))
			error(403, 'Verification required');
		chatToken = await issueChatToken();
	}

	const quota = await consumeChatQuota(ip, env.CHAT_DAILY_LIMIT);
	if (quota !== 'ok') return json({ error: quota }, { status: 429 });

	return new Response(streamReply(apiKey, await systemPrompt(), messages), {
		headers: {
			'content-type': 'text/event-stream; charset=utf-8',
			'cache-control': 'no-store',
			'x-chat-token': chatToken ?? ''
		}
	});
};
