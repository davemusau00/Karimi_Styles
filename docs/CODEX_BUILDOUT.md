# Codex buildout for The Living Atelier

## Delivery sequence

Complete each release as a narrow customer or studio workflow. Put the most visible next action in Studio. Product setup, payment onboarding, media clearance and staffing can move independently when the studio supplies the required facts.

| Order | Release | First usable outcome |
|---|---|---|
| 1A | Commission production and Today | A confirmed commission advances from measurement to recorded handover |
| 1B | Follow-up, client links and documents | The owner can chase overdue decisions, replace a link and share a document |
| 2 | Resource-aware booking | The studio can hold real resources and clients can confirm an available fitting |
| 3A | Editorial and portfolio | Karimi can publish a canonical collection with approved images and credits |
| 3B | Ready-to-ship commerce | Two shoppers can compete for the last unit without overcommitment |
| 4 | Modelling and events | Shoot terms, call sheets and approvals work, and a hosted event accepts RSVPs |
| 5 | Reconciliation and operating reports | A verified payment creates the right record; Studio can review exceptions and export |
| Optional | Delegation | Assigned collaborators get narrowly scoped access after the owner approves the change |

Schema filenames express dependencies, separate from the feature launch sequence. The local full-schema check applies all files to a disposable database. When a feature would need a small subset of a later schema, extract the minimum dependency into an earlier reviewed migration or build the two parts together. Keep `docs/FEATURE_MATRIX.md` current with what was actually enabled.

## Release 1A · Finish a commission

**Start at** `scaffold/features/commission.mjs` and `scaffold/schema/020_commission.sql`. Extend the project detail reached from an already confirmed commission. Keep the current checklist one click away. Initialize the production row when it is first needed or alongside the existing confirmation transaction. A repeat must resolve to the same production record. Standalone projects and modelling, event and shop work keep their current views.

- **Production view.** Show the customer brief, due date, next action, current stage, linked fitting and financial summary. Place private measurements and cost editing behind named sections. An agreed date takes precedence over an inferred target. Warn before moving a stage with an unresolved blocker.
- **Measurements.** Capture a typed set of named measurements and explicit centimetres or inches. Define valid positive ranges per measurement with Karimi. Save each correction as a new version with author and time. Keep notes and raw measurement data out of unauthenticated, client or maker responses unless their authorization explicitly requires that subset.
- **Fittings.** Allow dated notes linked to a booked session where available, including fit issue, requested alteration and decision. Keep completed notes and supersede them when corrected. A change to materials, price or delivery after acceptance becomes a separate change order linked to the original quote. Show the current and proposed amounts/dates before acceptance.
- **Costs.** Record material, labour, outsourcing and delivery quantities or cost entries. Keep the accepted quote and payment ledger intact. Calculate contribution as recognized job revenue less recorded direct costs using one documented reporting basis. An estimate must remain visibly distinct from an actual cost.
- **Quality and handover.** Require a passing QC check before marking ready. Provide pickup and delivery with date, staff actor and optional reference. Define with Karimi whether a balance can block handover. Commit the handover and delivered state together. A repeat displays the same handover. Give cancelled commissions a clear reason and procedure for any outstanding funds.
- **Today.** Query next actions, upcoming deadlines, blocked jobs, accepted quotes awaiting deposits and outstanding balances. Render tasks in plain language with a link to the record. Keep the owner’s existing calendar and inbox shortcuts.

**Done when** an existing commission and a new commission can be carried from deposit to QC and handover after reload, and client and anonymous views cannot retrieve private measurements or cost entries.

## Release 1B · Follow-up, private links and communications

**Start at** `scaffold/features/operations.mjs` and `scaffold/schema/010_operations.sql`. Retain the enquiry as the interaction record. Capture source, next contact, due date, and close or decline reason. For contacts coming through WhatsApp or Instagram, let the owner create a matching record without asking the client to submit again. Show possible duplicates using contact and current work. Preserve both records and a logged merge outcome when the owner elects to merge. Avoid automatic merges based on a name.

- **Quote validity.** Configure allowed validity with Karimi. Compute a version-specific expiration when quoting. Require both current version and unexpired time at acceptance. Give the client and studio a clear expiry state and a way to request a revised quote. Keep the revised quote and older accepted history immutable. Include no-deposit cases and old quotes without a deadline in migration design.
- **Client links.** Generate unpredictable tokens, store only a digest for new links, and return plaintext only when issuing a link. Resolve the token to its one enquiry, order or registration scope before loading anything. Each link must have expiry and server-side revocation. Use an audited replace action for links sent to the wrong person. Existing customers need a managed transition from legacy links. See the migration steps in [Data and Release](DATA_AND_RELEASE.md).
- **Files.** Label client-facing files explicitly when sharing. Keep originals private and resolve access per request. Sanitize display filenames, handle content type and enforce agreed size limits. A revoked grant or token ends access immediately. Quote documents and later receipts can use this same entitlement path.
- **Reminders.** Start with a manual copy and send option. For automated messages, choose existing business sender accounts and channels with Karimi. Put message intent in the same durable transaction as the event. A worker claims or leases it after commit, retries with backoff, and records a provider reference or final failure. Show failed sends to Studio. Prevent repeat confirmations when a request or worker retries. Treat marketing communications as a separate preference.
- **Documents.** Start with deterministic downloadable quote versions and payment acknowledgements. Use saved scopes, amounts, dates and verified payment references. Include the business identity and an optional externally issued tax reference if configured. A project quote or payment acknowledgement uses its own clear document type.

**Done when** Studio can remind a client, reissue their link, stop access using the old link, and share one document without exposing another enquiry’s record or a private file.

## Release 2 · Book people, places and time

**Start at** `scaffold/features/calendar.mjs` and `scaffold/schema/030_calendar.sql`. Give Studio a clear local-time schedule with weekly hours, blackout dates, appointment types, buffers and named resources. Seed a default studio resource through a reviewed operational step. Retain the current booking record during migration and keep its client UI usable.

- Derive availability from declared hours, blackouts, currently valid holds and confirmed resource blocks. Reserve all required resources at once, such as Karimi and the fitting space. Store instants consistently, display Africa/Nairobi and show the timezone at the point of booking.
- A hold has a configurable expiry and a confirmation action. Recheck quote/progress prerequisites when creating or confirming a hold. A hold that expires releases capacity even if a cleanup job is delayed. Hold, appointment state and resource ranges must commit atomically. Use SQL conflict constraints as the last line of enforcement.
- Use named statuses and plain messages for requested, held, confirmed, completed, cancelled and no-show. On reschedule, claim the new resources and release the old ones atomically. If unavailable, keep the original appointment. Reminders follow the final scheduled time.
- Keep commission fittings self-service where allowed. The studio proposes or books shoots, travel and event sessions. Clients may see times available or their own appointment. Staff notes, other clients and the reason for a blackout remain private.
- Add a schedule interface that fits a phone. Offer a day and upcoming list before introducing an elaborate timetable. Expose maker capacity forecasts only once the studio has actual work estimates and assigned staff.

**Done when** two eligible clients targeting the same resource cannot both confirm, a reschedule leaves the old booking in place on conflict, and legacy appointments still appear at their original Nairobi time.

## Release 3A · Publish collections, portfolio and journal

**Start at** `scaffold/features/editorial.mjs` and `scaffold/schema/050_editorial.sql`. Build a focused publishing desk in Studio for looks, collections, journal stories, portfolio projects and public event pages. Use typed blocks for hero, narrative, image group, gallery, credits and action. Use an explicit reference when one record appears in multiple places.

- Keep one published revision pointer per entry. Edits produce drafts, never changes to the live document. Preview privately, review credits and photo descriptions, and publish or schedule the approved revision. Restoring copies a historical version into a new draft with traceable provenance. Public pages read only the active publication.
- Add stable paths for individual looks, collections and stories. Redirect old slugs after a rename. Support correct title and descriptions, social preview images, canonical URL, and sitemap for approved public content as appropriate for the final domain. Leave private paths and bearer-link pages outside indexing. Review the live site’s current no-index setting before changing public discoverability.
- Create reusable collections with selected looks and image series, including front, back and details. Provide a simple image picker, credits, alt text, focal point, crop profile and media origin. Use private originals with publishable derivatives. Block expiry, revocation or unauthorized use in the selected surface.
- Give Karimi a verified portfolio with role, credited project, date, location if approved, and the booking action. Produce a comp card only from entered details and cleared imagery. Publish approved Embu Fashion Week credit and context. Ask the studio to verify garment images, sale availability and provenance before conversion to a commercial listing.
- Keep core pages responsive, keyboard-usable and lightweight. Treat image count, photo size and preview as edit-time feedback. Retain the current hero, navigation and enquiry buttons while converting their content sources.

**Done when** Karimi can draft, preview, schedule and publish a credited collection, an old link redirects after a slug change, and no image or text from a draft leaks into family pages, sitemap or social previews.

## Release 3B · Sell finished pieces

**Start at** `scaffold/features/commerce.mjs` and `scaffold/schema/040_commerce.sql`. Confirm Karimi’s actual ready-to-ship catalogue, stock, prices, delivery zones, pickup location and returns terms. Pilot one genuine SKU with a known quantity before expanding. Keep **Request this piece** as the fallback for pieces without verified checkout availability.

- Separate editorial looks, ready-to-ship units, made-to-order variants and bespoke commissions. A product can reference a persisted look. Current default looks can be materialized without changing their IDs or public appearance. Create barcode/SKU only if useful to operations. Add size and colour, sizing, materials, care, lead time, price and fulfilment. Keep material units and sample custody in their own records.
- Implement cart validation and guest checkout. Snapshot each SKU, selected options, unit price and fulfilment at the server. Confirm quantity server-side and create reservations for all lines and the pending order in one transaction. A later price edit must leave the existing order snapshot intact. Use an order-scoped client link with expiry. Distinguish an order enquiry from an in-progress order and a confirmed order.
- Available quantity equals on-hand less committed stock and still-valid holds. Reconcile duplicates and expired holds at the command boundary. Change the reservation to committed only for verified paid orders. At dispatch or pickup, mark it consumed and record the stock decrement in the same transaction. Return intake restores sellable units only after a condition check and records unsellable pieces separately. Record materials used against jobs and keep stock corrections as movements.
- Assign distinct actions for pickup, dispatch, delivery, cancellation, returns and refund review. Preserve an event trail. A successful late payment must go to a Studio review queue when capacity has already been released. Do not allocate stock to the wrong person or silently create unpaid replacements.
- Add manual verification for the first usable commerce pilot. Automate payments once merchant onboarding and provider verification are ready. A support path must show why a payment is pending or needs review and the order reference the customer should quote.

**Done when** competing clients cannot acquire the last unit twice, the balance and quantity remain correct following expiry or retry, and one real verified inventory item can move from checkout through recorded handover.

## Release 4 · Run modelling work and hosted events

**Start at** `scaffold/features/creative.mjs` and `scaffold/schema/060_creative.sql`. Keep client services and audience RSVP as separate journeys. An event booking for Karimi may use a project, quote and a calendar appointment. A hosted event needs a public page, a registration policy and capacity of its own.

- **Creative jobs.** Extend the agreed brief with client/organizer contact, location, deliverables, role, shoot date, territory, media channels, usage term, exclusivity and travel. Store approved versions of the usage terms. Add a place to upload signed agreements and record their verified status. Treat approval of a deliverable and signing an agreement as distinct actions. Create proper downloadable call sheets and asset approvals.
- **Usage and assets.** Keep usage expiry visible in Studio. Resolve a client’s rights to download a specific delivery file server-side. Record a withdrawal or expiration with an audited outcome. Link look and sample checkout to a shoot or event.
- **Hosted events.** Include date, place and role, visible capacity or registration availability, deadline and an RSVP action. Require only needed attendee information. Handle duplicates without disclosing attendee identity. Reserve seats and guard against capacity races. On cancellation promote the oldest eligible waitlisted request that fits the available seats under a policy agreed with Karimi, and communicate the change exactly once.
- **Event operations.** Add run of show, check-in, who attended, accommodations where explicitly needed and access-limited, and post-event follow-up. Maintain a resource booking for spaces and staff. Keep private attendance details out of the event page.

**Done when** Studio runs one shoot from agreed scope to approved deliverable and one event from published page to check-in, including realistic full-capacity and missed-session cases.

## Release 5 · Verify money and show operating results

**Start at** `scaffold/features/finance.mjs` and `scaffold/schema/070_finance.sql`. Keep existing manual deposits and balance records stable. Align new receipt records to the current payment IDs using a verified one-to-one map. Keep source inputs on immutable records and write refund or reversal entries.

- Use an explicit provider adapter and trusted configuration per environment. Build production payment calls only after approved merchant setup. Validate server callbacks using the selected provider’s supported verification model. Reconcile against the expected amount, currency, request and equivalent payment state before applying. Use provider idempotency and an internal command key where available. Persist duplicate, late, mismatched and unmatched events with a minimized audit trail. Avoid treating the browser return URL as proof of payment.
- Save quote and order snapshots with their document revisions. Create downloadable quotes, receipts or acknowledgements and order confirmations according to their purpose. Support an eTIMS reference field and configure the applicable tax invoicing process with Karimi’s accountant. Keep tax and payment provider choices out of default code.
- Add one plain-language finance view. Separate quote totals, deposits received, remaining balances, fulfilment, refunds and exceptions. Show cost and contribution by project with an explicit date range and data definition. Finance exports should match their on-screen totals, protect customer fields, and neutralize spreadsheet formulas in exported text cells.
- Add a Studio summary for qualified enquiries and response time, conversion, delivery performance, outstanding balance, maker capacity and finished stock movement. Explain filters and missing data. Avoid decorative metrics without a usable source.

**Done when** a repeat provider event cannot create an extra receipt, a late or mismatched result opens an exception, a return and refund reconcile against the right source receipt, and a date-range export agrees with the totals in Studio.

## Optional · Assign collaborators

**Start at** `scaffold/features/access.mjs` and `scaffold/schema/080_access.sql`. The shipped owner is the only Studio user. Review delegation separately if Karimi later wants a coordinator, maker, financier or project collaborator. Use explicit invitations, accepted authenticated identity, record-level assignment, revocation and limited DTOs. A maker sees assigned work and only approved measurements needed for that task. Payment references, private media, client contact and owner settings require narrower access. Ensure assignment removal takes effect immediately. Keep public and client links unaffected by staff access changes.

## Codex release prompts

**Client link work**

> Implement Release 1B client-link expiry, revocation and reissue. Use an additive migration and a tested legacy-link transition. Require exact target scope and permission for quote, fitting and shared-file operations. Show the owner how to copy a replacement and give clients a plain recovery state. Include expiry, revocation, cross-enquiry and stale-quote cases in the test run.

**Commerce work**

> Implement Release 3B for one verified ready-to-ship SKU with manual payment review. Add only the migrations and routes required for listing, reserved stock, checkout, an order link, pickup or delivery and a basic return. Use transactional quantity updates, server pricing and retry protection. Exercise concurrent buyers and late payments in staging.

**Publishing work**

> Implement Release 3A for a shareable look and collection. Preserve the public appearance of existing looks, put newly edited content in draft revisions by default, enforce media rights, and add preview, publishing, restore and slug-redirect actions. Run public, client and owner authorization checks. Summarize the features proven end to end and the gaps that remain.
