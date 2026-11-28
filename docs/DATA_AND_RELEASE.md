# Data, access and release procedure

## Source and environments

Only the production source tree was copied into this portable handoff. Existing database contents and secrets belong to the deployment environment. Do not use real client records for local development. The exported `.openai/hosting.example.json` describes logical binding names only. Keep the actual hosting identity in the source checkout selected for release if using the current Site. Set environment values in the hosting environment, never in Markdown, frontend assets, ZIP archives or command output.

Use distinct local, staging and production databases and file stores. The local HTTP adapter deliberately assigns a local test identity. Do not expose it on a public or shared network. If adding a cross-device staging preview, use separate credentials and disable live payment and messaging effects. Test a real migration on staging or a controlled database copy with personal values replaced. Investigate failures in logs using record IDs and reason codes.

## Integrating an extension

1. Open the feature route in `scaffold/features/` and its current adjacent endpoints. Decide whether an additive route or an internal store extension best fits.
2. Implement the owning service with explicit validated input and output for each scope. Handle not found, authorization, stale revision, conflict and validation as distinct results. Keep business state transitions in one service and use a consistent clock.
3. The unmounted dispatch adapter accepts explicitly implemented handlers and an authorizer. The host must supply an identity with the declared scope plus ownership of the exact target row. Use the current trusted platform owner check. Do not route provider traffic through the owner or client policies. Hook the route into the current Worker only after tests prove the actual bundle, authorization and app entry point.
4. Add views or small sections in the existing website, Studio or client UI. Render loading, empty, blocked and retry states. Keep unpublished or disabled features out of the menus.
5. Run the shipped regression suite as well as the new target tests. Record which code and data migrated and which views were verified. Use the feature matrix for rollout status.

## Migration rules

- `drizzle/0000_atelier.sql` is the existing migration. Append a new numbered deployable migration with the required journal entry; preserve existing behavior during the change. The files in `scaffold/schema/` have been validated against local SQLite. They are proposals until converted and validated with the deployment's migration runner. Use that runner's statement boundaries, preserving compound trigger statements. Do not apply every proposed table for a feature that only needs a few.
- Add columns and tables before changing readers and writers. Backfill in bounded batches, compare counts and verify links. Use a staged transition between legacy and new records. Keep any compatibility reads until all branches have been exercised with representative inputs.
- For legacy client tokens, migrate to a lookup that can enforce expiry and revocation. A safe rollout can import token digests, reconcile each mapped enquiry and enable new link issuance. Record a grace period for links already shared after the studio agrees the policy. The legacy resolver must respect revocation and cannot revive a disabled token through a fallback. Reissue links normally after expiry. Keep new tokens out of audit payloads and query strings. Avoid a plaintext token write for new links after cutover.
- Preserve booking identity when migrating to resource slots. Convert the stored Nairobi local day and start time to UTC, choose the approved default resource, report overlaps rather than arbitrarily deleting appointments, and reconcile open holds. Route the read and write paths consistently during cutover. Rollback keeps new writes visible and does not reopen consumed slots.
- Reconcile new finance receipts one-to-one to existing payment IDs. Preserve reference uniqueness and compare counts, amounts and project totals. A refund or correction adds an auditable record. Avoid reusing the provider ledger for a manual marker without evidence.
- Existing default looks can be returned from code before a corresponding database row exists. Materialize approved default IDs before creating foreign-key references. Use deterministic IDs, conflict-safe inserts and snapshots of existing visibility. Keep the homepage and URL aliases live through changes.
- Treat every public projection as an allowlist. A private file key, logged token, raw provider payload, project cost or original measurement cannot leak through an aggregate API. Choose retention and anonymization based on the business purpose and applicable obligations. Track owner decisions and record holds before destructive cleanup.

## Payment and messaging readiness

Use provider sandbox credentials and designated test recipients while developing. Use business-issued, authorized production credentials, callback endpoints and sender identities when the user supplies them. Verify signatures or the provider’s documented confirmation equivalent, scope secret storage, and separate tenant identities if that becomes relevant. Document how pending transactions are rechecked and how duplicate or expired effects are reconciled. Keep logs free of payment secrets and full callback bodies.

For automated jobs, store a durable intent once, claim with a limited lease, retry safely and stop when the effect is final. Use one idempotency key per external dispatch and resolve retry attempts against the provider reference. Send transactional messages only when the intended recipient and channel are known. Stage public sign-up and communication separately from production broadcasts.

## Staging, release and recovery

1. Verify the current source version and feature scope, then run `npm run check`. Review migration statements, exact target project, expected visibility and configured bindings.
2. Back up the existing database and object references using the supported hosting process. Record counts and a restore checkpoint. Prove a restore to a distinct staging environment against at least a quote, booking, payment and published asset.
3. Apply schema and backfills to staging first. Run the relevant [acceptance scenarios](QA_ACCEPTANCE.md) with separate customer and owner sessions. Verify anonymous and cross-record restrictions. Test on a phone-width viewport and check keyboard navigation.
4. Publish the intended revision when authorized. Confirm migration and runtime readiness. Smoke-test the live homepage, existing enquiry flow, valid or revoked test link as appropriate, and the Studio access gate. Verify the resulting production version and access mode without creating demo records.
5. For an incident, disable the smallest affected feature or restore compatible application code. Prefer a forward fix for additive data migrations. Keep customer payments and active reservations reconcilable. Recover from the verified restore checkpoint only through a planned recovery that accounts for later writes.

## Karimi VPS

The VPS target is `https://karimi.davemusau.co.ke` on `38.247.142.209`. Build the `Dockerfile` from the selected revision and record the image ID and source revision. Publish the app port to loopback. Give staging and production separate containers, storage paths and release labels. Set `KARIMI_SITE_ORIGIN`, `KARIMI_OWNER_EMAIL`, `KARIMI_DATA_DIR` and `KARIMI_RELEASE` at runtime. The service owns its disk-backed images, business SQLite database and owner identity database in that dedicated data directory.

The VPS uses internal Studio sign-in. On the VPS, use an interactive terminal to enroll the configured owner with `docker exec -it karimi-production node scripts/setup-owner.mjs`. The prompt hides input, and the service stores an scrypt verifier. The `--rotate` option replaces the configured owner's passphrase and revokes their sessions. Keep passphrases out of environment files, shell arguments, source and chat.

Use a Karimi-only Nginx virtual host and certificate. Set upstream `Host` to `karimi.davemusau.co.ke` and overwrite `X-Karimi-Client-IP` with the actual transport peer address. Validate the configuration and use a graceful reload. Verify exact-host HTTPS, the expected `X-Karimi-Release` and page content, owner sign-in, and unaffected neighbouring site responses. Compare authoritative and public DNS before certificate issuance. Keep the checked source revision and previous compatible image available for rollback.

Back up both SQLite databases using an online SQLite backup or while Karimi is stopped, together with the corresponding persistent media. Restore to isolated staging and verify business references, published image access and the owner gate. Release 1A records contribution at handover as the agreed price less actual direct costs. Estimates are separate, and cancellations with money held or owed appear in Studio for review.

### Release 1B enquiry operations

Candidate `fa4550c36fb6` passed `npm run check` on Windows and in the VPS Linux Docker build. Mobile browser checks covered Studio entry, follow-up, quote download and expiry, and client link replacement and revocation.

The Node adapter applies migration `0002_enquiry_operations` in a transaction, imports existing client link digests and retires the old plaintext lookup. Set `KARIMI_LEGACY_LINK_DAYS` before applying the migration if the grace period differs from 180 days. On the first startup, the adapter creates a restricted `client-link.key` in the service data directory. Include this key in the protected backup so the same intake request can recover its still-active link after restart or restoration.

New enquiry links default to 180 days. Studio can choose expiry for a replacement. A quote defaults to 14 days and is valid through the selected Nairobi calendar date. Existing quote versions without a deadline keep their original acceptance terms. Studio can copy reminders, and clients can download the current saved quote through their active link.

Test the release against a copy of existing records before cutover. The previous binary cannot resolve digest-based links. Keep the original checkpoint for pre-cutover rollback. After new writes, recover with a compatible build or a restore procedure that reconciles the new enquiries, links and quote decisions.

### Initial VPS deployment on 25 November 2026

- Release `2129141314d4` passed `npm run check` in the Linux Docker build and ran at `127.0.0.1:4293` in staging. Internal sign-in, session revocation, anonymous denial and SQLite backup integrity were verified there. A separate mobile browser run covered Today, production, measurement versioning, the checklist and scoped client approval.
- Initial production release `2129141314d4` served `https://karimi.davemusau.co.ke` through port 4294 with a fresh data directory and the enrolled Studio owner.
- After Host-WW published the A record, Let’s Encrypt issued the certificate expiring on 23 February 2027. HTTP redirects to HTTPS, and ACME challenges use `/var/www/karimi-acme`. The Karimi renewal dry run passed with the Nginx reload hook enabled, and the Certbot timer is active.
- The HTTPS homepage, health endpoint and Studio sign-in page passed. Anonymous Studio access returned 403. The davemusau.co.ke and Country hosts returned 200 after cutover. The prior Karimi Nginx configuration is in `/var/backups/karimi/nginx/karimi.davemusau.co.ke.20261125T161529Z`.

### Release 1B production cutover

- Release `d9c02ff94c81` serves the Karimi hostname from `127.0.0.1:4296` with data in `/var/lib/karimi/production-d9c02ff94c81`. Migration `0002_enquiry_operations` ran on a rehearsal snapshot and the final production copy. The database integrity check matched business records, legacy link digests and the enrolled owner before opening writes.
- Studio sign-in and sign-out forms use a same-origin referrer policy so native browser POSTs include the same-origin request header. The sign-in and sign-out journey passed in an HTTPS browser with a test owner. The live form reached credential validation, and the server rejected an invalid test account.
- The previous container `karimi-production-before-d9c02ff94c81`, its data in `/var/lib/karimi/production` and the prior Nginx configuration in `/var/backups/karimi/ops-d9c02ff94c81/nginx.conf` are the pre-cutover checkpoint. Recovery after production writes must preserve the data under the new directory.

### Production recovery drill

Use `scripts/restore-drill.mjs` in the matching Karimi image. The script captures online SQLite backups, completed media files and the protected client-link key. It checks the copies and opens an enquiry, its scoped client view and a published photo using in-process requests on the restored data. The container has no network access. The proof file records outcomes without client data or tokens.

Place a copy of the script on the VPS and run it with the current container's image, user and data mount. Use a new checkpoint directory for each run.

```bash
image=$(docker inspect -f '{{.Config.Image}}' karimi-production)
identity=$(docker inspect -f '{{.Config.User}}' karimi-production)
live_data=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/karimi"}}{{.Source}}{{end}}{{end}}' karimi-production)
backup_root=/var/backups/karimi/recovery
sudo install -d -m 0700 -o "${identity%:*}" -g "${identity#*:}" "$backup_root"
docker run --rm --network none --read-only --user "$identity" --cap-drop ALL \
  --security-opt no-new-privileges --memory 256m --cpus 0.5 \
  --tmpfs /tmp:rw,nosuid,noexec,size=128m \
  --mount "type=bind,src=$live_data,dst=/source,readonly" \
  --mount "type=bind,src=$backup_root,dst=/evidence" \
  --mount "type=bind,src=$(realpath scripts/restore-drill.mjs),dst=/tool/restore-drill.mjs,readonly" \
  "$image" node /tool/restore-drill.mjs /source "/evidence/restore-$(date -u +%Y%m%dT%H%M%SZ)"
```

The 25 November 2026 drill opened the saved production enquiry from checkpoint `/var/backups/karimi/recovery/restore-20261125-1`. It issued a scoped link inside the isolated restore and opened a bundled published look. The production media store had zero completed uploads, so the disk-backed check published and restored a sample upload inside the drill. The checkpoint remains on the VPS. Off-host backup scheduling needs an approved encrypted destination.

### Public discovery

The discovery build lists `/`, `/collections/atelier` and published `/looks/<id>` URLs in `/sitemap.xml`. Existing look IDs anchor the URLs when titles change. The collection and look pages render public content and share metadata on the server. Studio and client entry pages and application APIs send `noindex` directives. Bearer tokens stay in client-link fragments.

Candidate `33a5edb01ed4` passed the Windows and Linux builds, mobile HTTPS checks, and the recovery drill against the production checkpoint. Migration `0003_commission_closeout` also released a future fitting and preserved a past fitting in the upgrade fixture.
