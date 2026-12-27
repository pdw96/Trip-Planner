<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Code review

Trace each changed path through its callers and tests. Write findings in Korean. At the relevant line, describe the trigger and user impact. Flag changes that could allow an incorrect merge, bypass authorization, or corrupt data. Follow the review and reapproval rules in [CLAUDE.md](CLAUDE.md).

- **Trip access.** In Server Actions and Route Handlers, identify the caller from the server session. Check that each read and write enforces the caller's role and that each schedule, place, or wallet ID belongs to the authorized trip.
- **Sharing and deletion.** For invitations, departures, and account deletion, check owner and member behavior against the feature spec. Verify which records survive and which schedules and budgets remaining members can see.
- **Migrations.** Review the schema, generated SQL, and migration journal together. Production migrates before the new build goes live. Check the old code against the new database both during deployment and after rollback once new data exists. The full migration rules are in [.claude/rules/migrations.md](.claude/rules/migrations.md); read them when a PR touches `drizzle/` or `src/db/schema.ts`.
- **Approvals and disclosure.** Check risky paths against the [human gate](.github/scripts/human-gate.mjs) and production permission changes against the [access log](docs/access-rights.md). Report exposed secrets or member data through [SECURITY.md](SECURITY.md).

State which checks ran and what remains unverified. Use the Node.js version, commands, and build-only test values in the [CI workflow](.github/workflows/ci.yml).

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
