import type { z } from 'zod';
import { sanityWriter } from '#lib/sanity/client.ts';
import { getSql, type Sql } from './db.ts';
import { notifyOrg, sendMail } from './email';
import type { assistanceSchema, campRegistrationSchema } from './forms';

/** How long sensitive submissions are kept before automatic deletion. */
export const RETENTION_DAYS = 365;

const purgeAfter = () => new Date(Date.now() + RETENTION_DAYS * 86_400_000).toISOString();

async function purgeExpired(sql: Sql) {
	await sql`DELETE FROM camp_children WHERE registration_id IN (SELECT id FROM camp_registrations WHERE purge_after < now())`;
	await sql`DELETE FROM camp_registrations WHERE purge_after < now()`;
	await sql`DELETE FROM assistance_requests WHERE purge_after < now()`;
}

function requireSql() {
	const sql = getSql();
	if (!sql) throw new Error('DATABASE_URL is not set');
	return sql;
}

export async function saveAssistanceRequest(
	data: z.infer<typeof assistanceSchema>,
	locale: string
) {
	const sql = requireSql();
	const id = crypto.randomUUID();
	await sql`
		INSERT INTO assistance_requests (
			id, locale, first_name, last_name, email, phone, programs, details, preferred_language, consent_at, purge_after
		) VALUES (
			${id}, ${locale}, ${data.firstName}, ${data.lastName}, ${data.email || null}, ${data.phone || null},
			${JSON.stringify(data.programs)}, ${data.details ?? null}, ${data.preferredLanguage}, ${new Date().toISOString()}, ${purgeAfter()}
		)
	`;
	await purgeExpired(sql);
	// Notification carries only what's needed to follow up; full details stay in the admin area.
	await notifyOrg(
		'New community help request',
		`${data.firstName} ${data.lastName} asked for help with: ${data.programs.join(', ')}.\nPreferred language: ${data.preferredLanguage}.\nReview it in the admin area.`
	);
	return id;
}

export async function saveCampRegistration(
	data: z.infer<typeof campRegistrationSchema>,
	seasonYear: number,
	locale: string
) {
	const sql = requireSql();
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	await sql.begin(async (tx) => {
		await tx`
			INSERT INTO camp_registrations (
				id, locale, season_year, parent_name, parent_email, parent_phone, emergency_name, emergency_phone,
				volunteer_interest, comments, photo_release, liability_consent_at, purge_after
			) VALUES (
				${id}, ${locale}, ${seasonYear}, ${data.parentName}, ${data.parentEmail}, ${data.parentPhone},
				${data.emergencyName}, ${data.emergencyPhone}, ${data.volunteerInterest ? 1 : 0}, ${data.comments ?? null},
				${data.photoRelease ? 1 : 0}, ${now}, ${purgeAfter()}
			)
		`;
		for (const child of data.children) {
			await tx`
				INSERT INTO camp_children (id, registration_id, first_name, last_name, age, tshirt_size, allergies_medical)
				VALUES (
					${crypto.randomUUID()}, ${id}, ${child.firstName}, ${child.lastName}, ${child.age},
					${child.tshirtSize}, ${child.allergiesMedical ?? null}
				)
			`;
		}
	});
	await purgeExpired(sql);
	const names = data.children.map((c) => c.firstName).join(', ');
	await notifyOrg(
		`Camp ${seasonYear} registration: ${data.children.length} camper(s)`,
		`${data.parentName} registered ${names}. Review details in the admin area.`,
		data.parentEmail
	);
	await sendMail({
		to: data.parentEmail,
		subject: `DFW Lao Heritage Camp ${seasonYear}: registration received`,
		text: `Thank you, ${data.parentName}. We received your registration for ${names}. We'll be in touch with next steps.`
	});
	return id;
}

type Row = Record<string, string | number | null>;

export async function listSubmissions() {
	const sql = getSql();
	if (!sql) return { assistance: [] as Row[], registrations: [] as Row[] };

	const [assistance, registrations] = await Promise.all([
		sql<Row[]>`
			SELECT id, received_at::text AS received_at, locale, first_name, last_name, email, phone, programs, details, preferred_language
			FROM assistance_requests ORDER BY received_at DESC LIMIT 200
		`,
		sql<Row[]>`
			SELECT r.id, r.received_at::text AS received_at, r.season_year, r.parent_name, r.parent_email, r.parent_phone,
				r.emergency_name, r.emergency_phone, r.photo_release,
				COALESCE(
					json_agg(json_build_object(
						'name', c.first_name || ' ' || c.last_name,
						'age', c.age,
						'tshirt', c.tshirt_size,
						'medical', c.allergies_medical
					)) FILTER (WHERE c.id IS NOT NULL),
					'[]'::json
				)::text AS children
			FROM camp_registrations r
			LEFT JOIN camp_children c ON c.registration_id = r.id
			GROUP BY r.id
			ORDER BY r.received_at DESC
			LIMIT 200
		`
	]);
	return { assistance, registrations };
}

/** Low-sensitivity submissions go to the private Sanity `submissions` dataset (Studio Inbox). */
export async function saveInboxSubmission(
	type: 'contactMessage' | 'volunteerInterest' | 'newsletterSubscriber',
	data: Record<string, unknown>,
	locale: string
) {
	const client = sanityWriter('submissions');
	if (!client) return false;
	await client.create({ _type: type, ...data, locale, receivedAt: new Date().toISOString() });
	return true;
}
