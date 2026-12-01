-- Sensitive submissions and chat counters. Re-running is safe.

CREATE TABLE IF NOT EXISTS assistance_requests (
	id TEXT PRIMARY KEY,
	received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
	locale TEXT NOT NULL,
	first_name TEXT NOT NULL,
	last_name TEXT NOT NULL,
	email TEXT,
	phone TEXT,
	programs TEXT NOT NULL,
	details TEXT,
	preferred_language TEXT,
	consent_at TIMESTAMPTZ NOT NULL,
	purge_after TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS camp_registrations (
	id TEXT PRIMARY KEY,
	received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
	locale TEXT NOT NULL,
	season_year INTEGER NOT NULL,
	parent_name TEXT NOT NULL,
	parent_email TEXT NOT NULL,
	parent_phone TEXT NOT NULL,
	emergency_name TEXT NOT NULL,
	emergency_phone TEXT NOT NULL,
	volunteer_interest SMALLINT NOT NULL DEFAULT 0,
	comments TEXT,
	photo_release SMALLINT NOT NULL,
	liability_consent_at TIMESTAMPTZ NOT NULL,
	purge_after TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS camp_children (
	id TEXT PRIMARY KEY,
	registration_id TEXT NOT NULL REFERENCES camp_registrations(id) ON DELETE CASCADE,
	first_name TEXT NOT NULL,
	last_name TEXT NOT NULL,
	age INTEGER NOT NULL,
	tshirt_size TEXT NOT NULL,
	allergies_medical TEXT
);

CREATE TABLE IF NOT EXISTS chat_daily (
	day DATE PRIMARY KEY,
	count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_ip_hits (
	ip TEXT NOT NULL,
	window_start TIMESTAMPTZ NOT NULL,
	hits INTEGER NOT NULL,
	PRIMARY KEY (ip, window_start)
);

CREATE INDEX IF NOT EXISTS idx_assistance_purge ON assistance_requests(purge_after);
CREATE INDEX IF NOT EXISTS idx_camp_purge ON camp_registrations(purge_after);
CREATE INDEX IF NOT EXISTS idx_children_registration ON camp_children(registration_id);
