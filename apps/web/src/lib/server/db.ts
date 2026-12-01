import postgres from 'postgres';
import { env } from './env.ts';

let client: ReturnType<typeof postgres> | undefined;

/** Neon/Vercel sets `POSTGRES_URL`. A hand-set `DATABASE_URL` wins. */
export function databaseUrl() {
	return env.DATABASE_URL || env.POSTGRES_URL;
}

export function databaseConfigured() {
	return Boolean(databaseUrl());
}

export function getSql() {
	const url = databaseUrl();
	if (!url) return null;
	const local = /localhost|127\.0\.0\.1/.test(url);
	client ??= postgres(url, {
		max: 1,
		ssl: local ? false : 'require',
		idle_timeout: 20
	});
	return client;
}

export type Sql = NonNullable<ReturnType<typeof getSql>>;

/**
 * Daily cap plus 6 messages per IP per minute.
 * With no database configured, limits are skipped (same as the old missing KV binding).
 */
export async function consumeChatQuota(
	ip: string,
	dailyLimit: number
): Promise<'ok' | 'rate_limited' | 'daily_limit'> {
	const sql = getSql();
	if (!sql) return 'ok';

	const [day] = await sql<{ count: number }[]>`
		INSERT INTO chat_daily (day, count) VALUES (CURRENT_DATE, 1)
		ON CONFLICT (day) DO UPDATE SET count = chat_daily.count + 1
		RETURNING count
	`;
	if (Number(day.count) > dailyLimit) {
		await sql`UPDATE chat_daily SET count = count - 1 WHERE day = CURRENT_DATE`;
		return 'daily_limit';
	}

	const [bucket] = await sql<{ hits: number }[]>`
		INSERT INTO chat_ip_hits (ip, window_start, hits)
		VALUES (${ip}, to_timestamp(floor(extract(epoch from now()) / 60) * 60), 1)
		ON CONFLICT (ip, window_start) DO UPDATE SET hits = chat_ip_hits.hits + 1
		RETURNING hits
	`;
	if (Number(bucket.hits) > 6) return 'rate_limited';
	return 'ok';
}
