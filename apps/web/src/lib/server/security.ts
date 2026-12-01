import { env } from './env.ts';

/** Cloudflare Turnstile server-side check. Uses Cloudflare's always-pass test key when unset (dev). */
export async function verifyTurnstile(token: FormDataEntryValue | null, ip?: string | null) {
	if (typeof token !== 'string' || !token) return false;
	const body = new FormData();
	body.append('secret', env.TURNSTILE_SECRET_KEY);
	body.append('response', token);
	if (ip) body.append('remoteip', ip);
	const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
		method: 'POST',
		body
	});
	const data = (await res.json()) as { success?: boolean };
	return Boolean(data.success);
}

const ADMIN_COOKIE = 'admin_session';

/** Same-length digest so password checks do not leak the length of the real password. */
export async function passwordMatches(given: string, expected: string) {
	const a = toBase64Url(await hmacSha256('dfw-admin-login', given));
	const b = toBase64Url(await hmacSha256('dfw-admin-login', expected));
	return safeEqual(a, b);
}

export async function adminSessionValue(password: string) {
	return toBase64Url(await hmacSha256(password, 'dfw-lao-admin'));
}

export async function hasAdminSession(cookie: string | undefined, password: string) {
	if (!cookie) return false;
	return safeEqual(cookie, await adminSessionValue(password));
}

export const adminCookieName = ADMIN_COOKIE;

/** Constant-time comparison for webhook signatures. */
export function safeEqual(a: string, b: string) {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export async function hmacSha256(secretKey: string, message: string): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secretKey),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

export const toBase64Url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');

/**
 * Sanity webhook signature (`sanity-webhook-signature: t=<ts>,v1=<base64url HMAC of "ts.body">`).
 * Rejects signatures older than 5 minutes.
 */
export async function verifySanityWebhook(
	body: string,
	header: string | null,
	webhookSecret?: string
) {
	if (!header || !webhookSecret) return false;
	const parts = Object.fromEntries(
		header.split(',').map((kv) => kv.trim().split('=') as [string, string])
	);
	const ts = Number(parts.t);
	if (!parts.v1 || !ts || Math.abs(Date.now() - ts) > 5 * 60_000) return false;
	const expected = toBase64Url(await hmacSha256(webhookSecret, `${ts}.${body}`));
	return safeEqual(expected, parts.v1);
}
