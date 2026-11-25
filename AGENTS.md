# Karimi Styles implementation instructions

## Product and access

Karimi Styles is a fashion storefront, client space and owner Studio. Karimi sells finished pieces, makes bespoke garments, models, and books or hosts events. Keep the public pages recognisably Karimi. Preserve the serif wordmark, ivory, espresso, burgundy, editorial photography and friendly wording. Studio should read like a working fashion business. Use labels such as Enquiries, Fittings, Next action and Handover.

Customers may browse, enquire and use scoped client links without an account. Keep Studio limited to the existing owner account. The future member schema may exist in code. Exposing any role beyond the owner requires a separate explicit decision and verified server-side access. Use the platform's trusted identity integration for the hosted owner. The local preview identity belongs only in the development adapter.

## Read before editing

1. Read `README.md` and `docs/FEATURE_MATRIX.md`.
2. Read the target release in `docs/CODEX_BUILDOUT.md` and its scenarios in `docs/QA_ACCEPTANCE.md`.
3. For persistence, access or deployment, read `docs/DATA_AND_RELEASE.md`.
4. Open the relevant existing routes and store calls before using the scaffold. `worker/index.js` contains the runtime gateway. `worker/store.js` contains the existing database commands. `frontend/app.js` contains the running interface. `drizzle/0000_atelier.sql` holds working records.
5. Run `npm run check` at the start and at the end. Resolve any pre-existing failure with evidence before widening the work.

## Implementation rules

- Work in a small end-to-end release with a reachable UI, an authorized service, persistence, recoverable errors and verified outcomes. Wire only complete routes into the running app. Keep unbuilt features in the scaffold.
- Reuse existing intake IDs, quotes, deposits, payments, bookings and project records. Preserve current edits, published looks and client links during rollout. Keep the current APIs working while newer routes are phased in.
- Treat the database as authoritative. Compute amounts on the server in integer KSh minor units. Use atomic writes for quote acceptance, stock holds, payments, order transitions and booking races. Add idempotency to retryable commands.
- Check the trusted owner, scoped client link or verified provider at the server boundary and check the target record. Apply access to reads, attachments, exports and writes. Treat user uploads, public text, browser state, callbacks and headers as untrusted unless the gateway establishes their authority.
- Keep client details, measurements, costs, documents, access tokens and unpublished media out of unrelated responses, cache entries, frontend fixtures and operational logs.
- Add append-only deployable migrations to `drizzle/` after staging review. Keep template files in `scaffold/schema/` while their feature is under development. Test an upgrade from representative existing records. Never edit the applied initial migration to make a new build pass.
- Favor the current no-dependency JavaScript and SQL project setup. Validate the actual bundle if adding server imports. The current build uses explicit bundle assembly. Introduce a proven bundler or extend the build intentionally when the feature imports new runtime modules.
- Confirm catalogue, delivery, workshop capacity, recipient details and payment terms before using them in production. Leave provider actions disconnected until real merchant credentials and the provider's supported verification process are available. Use test fixtures or the supported sandbox during development.
- Test customer, owner and denied paths. Add focused tests for retries, stale revisions, competing requests and rollback where the feature changes money, stock, availability or identity. Update the feature matrix to reflect the verified state.
- A ZIP is a source handoff. Keep its folder separate from a production working copy. Follow the site's normal deployment process only when the user asks for a release.

## Suggested first prompt

> Read AGENTS.md, docs/FEATURE_MATRIX.md and docs/CODEX_BUILDOUT.md. Implement Release 1A for Karimi Styles. Add a production record to each confirmed bespoke commission with a next action, due date, versioned measurements, fitting notes, quality check and pickup or delivery handover. Use the existing project and enquiry IDs and owner authorization. Apply an additive migration in local or staging data, wire the screens into Studio, preserve the existing client journey, and run the acceptance cases. Report the paths changed, checks run and any unresolved decision before publication.
