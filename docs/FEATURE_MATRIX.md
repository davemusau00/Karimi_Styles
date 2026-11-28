# Karimi Styles feature matrix

The shipped baseline is the public site and owner Studio at source commit `360e5ae`. The extension modules in this handoff are a starting point for development.

| Business area | Working entry points | Future work covered by the scaffold | Module |
|---|---|---|---|
| Owner home and CRM | Today panels, shared inbox, type filters, open/close handling, client intake, production next actions and dates, deposits, commission balance review, follow-ups, source, outcome notes and overdue quotes | Duplicate enquiry review, delivery performance and activity reporting | `operations` |
| Commission delivery | Release 1A connects confirmed bespoke projects to Production and Today. Includes versioned measurements, fitting corrections, client-approved change orders, costs, verified settlements, quality checks and handover. | Material inventory, maker capacity, shared documents and finance reconciliation are covered by later releases. | `commission` |
| Client communication | Expiring, replaceable and revocable enquiry links, quotes and balances, quote acceptance and fitting, quote validity, revision requests, private quote downloads and copyable reminders | Private uploads, payment acknowledgements and automated messaging | `operations` |
| Booking | One appointment per enquiry, fixed Nairobi time slots, overlap guard, studio rescheduling and cancellation | Hours, blackout dates, named resources, buffers, tentative holds, attendance states and transition out of the single-appointment model | `calendar` |
| Shop | A published look can display a price and collect an order enquiry | Sellable variants, verified size and materials, reserved stock, checkout, order account links, pickup or dispatch, returns, materials, samples | `commerce` |
| Brand and publishing | Editable homepage, single-image look uploads, publish/draft visibility, existing editorial sections | Stable public URLs, linked collections and stories, galleries, share previews, editable portfolio and comp card, credits, rights, scheduling and revision restore | `editorial` |
| Modelling, collaborations and events | Separate enquiry types, manual quote and appointment, a project checklist | Structured brief, usage rights and expiry, agreements, call sheets, approvals, published event, capacity, RSVP, waitlist and run of show | `creative` |
| Payments and reporting | Versioned quotes, unique manual payment references, deposit and balance records | Payment attempts and callbacks, receipts and quote documents, reconciliation and returns, exports and job contribution reporting | `finance` |
| Studio access and operations | Hosted owner account check, scoped client API, internal single-owner sign-in in the VPS adapter | Optional future assignments and role-specific access, retention reviews and controlled invitations | `access` |

## Where to work

| File or directory | Purpose |
|---|---|
| `frontend/app.js` | Storefront, Studio and client views and request handling |
| `frontend/data.js` | Shared branding defaults, Nairobi display helpers, initial templates, supported slots |
| `worker/index.js` | Actual HTTP routes, trusted owner identity, origin and body checks, upload and private/public projections |
| `worker/store.js` | Current enquiry, quote, payment, calendar, project and CMS functions |
| `drizzle/` | Working migration history |
| `scaffold/features/` | Planned route and workflow contracts, one module per domain |
| `scaffold/schema/` | Additive SQL proposals ordered by feature dependency |
| `scaffold/catalog.mjs` | Route lookup, transition lookup and an opt-in dispatch adapter |
| `scaffold/contracts.d.ts` | Shared route, identity and command type definitions |
| `scaffold/scaffold.test.mjs` | Staging schema, access, range and capacity invariant tests |

Release 1A mounts the commission routes under `/api/v2/`. See the deployment record for the revision and environment where acceptance was run.

Production release `d9c02ff94c81` includes enquiry follow-ups and private link management in Studio and quote downloads and expiry recovery in the client view.

VPS candidate `33a5edb01ed4` adds cancellation fund closeout, frees future fittings at handover, clears measurement fields when units change, and provides canonical URLs for the published collection and its looks. The VPS recovery drill opened a saved enquiry and a published look from an isolated restore of a current checkpoint.
