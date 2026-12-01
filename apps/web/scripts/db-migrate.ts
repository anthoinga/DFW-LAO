import { readFileSync } from 'node:fs';
import postgres from 'postgres';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
	console.error('Set DATABASE_URL (or POSTGRES_URL) before migrating.');
	process.exit(1);
}

const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, { max: 1, ssl: local ? false : 'require' });
const file = readFileSync(new URL('../migrations/0001_submissions.sql', import.meta.url), 'utf8');
const statements = file
	.split(/;\s*\n/)
	.map((statement) => statement.replace(/--[^\n]*/g, '').trim())
	.filter(Boolean);

for (const statement of statements) await sql.unsafe(statement);
await sql.end();
console.log('Applied migrations/0001_submissions.sql');
