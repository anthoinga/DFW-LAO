# Handoff: fix Sanity Studio deploy (local Mac)

You are a **local** Cursor agent on the developer’s Mac. The cloud agent cannot edit this machine. Apply the schema fix and finish Studio deploy here.

## Context

- Repo: `DFW-LAO` (pnpm monorepo). Public site is `apps/web`; Sanity Studio is `apps/studio`.
- Public site at `http://localhost:5173` is intentionally unstyled (skeleton until design).
- Studio deploy almost succeeded, then failed with:

  ```
  SchemaExtractionError: Field group 'content' is not defined in schema for type 'Text Section'
  ```

- Cause: shared `body` field sets `group: 'content'`, but nested section objects (`textSection`, etc.) do not define field groups.
- Hostname already created: `https://dfw-lao-heritage.sanity.studio`

## Environment (Mac + nvm)

Use **Node 22** (repo `.nvmrc`). Each nvm Node has its own global bins — `pnpm` on 26 ≠ pnpm on 22.

```sh
nvm use 22
nvm alias default 22   # optional, so new terminals stay on 22
node -v                # expect v22.x
```

If `pnpm` is missing on 22:

```sh
npm install -g pnpm@10.28.0
# or, if corepack exists in that Node's bin:
# corepack enable && corepack prepare pnpm@10.28.0 --activate
pnpm -v
```

Always `nvm use 22` (or `nvm use` inside the repo) before any `pnpm` command.

**Note:** `pnpm --filter studio deploy` is wrong — pnpm’s own `deploy` CLI. Use `run deploy`:

```sh
pnpm --filter studio run deploy
```

## Fix to apply

Edit `apps/studio/schemas/documents/content.ts`.

### 1. Replace the top-level `body` constant

Find:

```ts
const body = defineField({
	name: 'body',
	type: 'internationalizedArrayBlockContent',
	group: 'content'
});
```

Replace with:

```ts
/** Nested objects (e.g. textSection) must not set `group` — they have no field groups. */
const body = defineField({
	name: 'body',
	type: 'internationalizedArrayBlockContent'
});

const bodyInContent = defineField({
	name: 'body',
	type: 'internationalizedArrayBlockContent',
	group: 'content'
});
```

### 2. Keep nested Text Section on `body` (no group)

In the `textSection` array member, the field must remain `body` (not `bodyInContent`).

### 3. Document types that have `groups` should use `bodyInContent`

In the same file, on **event** and **teamMember** only, change the `body` field usage to `bodyInContent`.

Do **not** add `group: 'content'` to fields inside other nested `type: 'object'` members (e.g. instruments) unless that object also defines `groups`.

## Deploy Studio

From repo root:

```sh
nvm use 22
pnpm --filter studio exec sanity login   # if not already logged in
pnpm --filter studio run deploy
```

Expect success and Studio at: `https://dfw-lao-heritage.sanity.studio`

If hostname is already assigned, deploy should reuse it.

## After successful deploy

1. **CORS** — [sanity.io/manage](https://www.sanity.io/manage) → project → API → CORS origins. Ensure these exist (credentials allowed if offered):
   - `https://dfw-lao-heritage.sanity.studio`
   - `http://localhost:3333`
   - `http://localhost:5173`

2. **Commit the schema fix** on a local branch and push/PR if not already merged from remote.

3. **Do not** treat this as Cloudflare public-site deploy. Site deploy is later (`wrangler deploy` + D1/KV/secrets).

## Verify

- Open `https://dfw-lao-heritage.sanity.studio` — Content + Inbox workspaces load.
- `pnpm dev:studio` still works locally (`http://localhost:3333`).
- Publishing/editing a Page with a Text Section no longer errors on schema.

## Out of scope for this handoff

- Design / styling the public site
- Cloudflare Worker / D1 / production site deploy
- Translation webhooks (need a public site URL first)
- Bumping Node to 26
