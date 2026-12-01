import { dev } from '$app/env';
import { fail, redirect } from '@sveltejs/kit';
import { env } from '#lib/server/env.ts';
import {
	adminCookieName,
	adminSessionValue,
	hasAdminSession,
	passwordMatches
} from '#lib/server/security.ts';
import { listSubmissions } from '#lib/server/submissions.ts';
import type { Actions, PageServerLoad } from './$types';

const cookieOptions = {
	httpOnly: true,
	secure: !dev,
	sameSite: 'lax' as const,
	path: '/admin',
	maxAge: 60 * 60 * 12
};

/** Sensitive submissions. A password cookie gates this page; nothing here is in the CMS. */
export const load: PageServerLoad = async ({ cookies, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const password = env.ADMIN_PASSWORD;
	const openInDev = dev && !password;
	const signedIn =
		openInDev || (password ? await hasAdminSession(cookies.get(adminCookieName), password) : false);
	if (!signedIn)
		return { signedIn: false, configured: Boolean(password), assistance: [], registrations: [] };
	return { signedIn: true, configured: true, ...(await listSubmissions()) };
};

export const actions: Actions = {
	login: async ({ request, cookies }) => {
		const password = env.ADMIN_PASSWORD;
		const given = String((await request.formData()).get('password') ?? '');
		if (!password || !(await passwordMatches(given, password)))
			return fail(401, { error: 'Incorrect password' });
		cookies.set(adminCookieName, await adminSessionValue(password), cookieOptions);
		redirect(303, '/admin/submissions');
	}
};
