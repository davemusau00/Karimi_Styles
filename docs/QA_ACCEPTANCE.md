# Acceptance checks

A test passes when the user can complete the workflow in its real entry point and an independent read shows the saved result. Scaffold tests verify route and schema invariants on disposable data. They are distinct from release acceptance.

## Working baseline

- [ ] From a public look, submit a fictional custom request on a narrow screen. Reload and follow the enquiry from Studio.
- [ ] Prepare and revise the quote. Reject the old version, accept the current one, record a verified test reference, and open the resulting project. Retry confirmation and confirm there is just one project and deposit.
- [ ] Record a balance and confirm the correct due and paid totals. A second project cannot reuse the payment reference.
- [ ] Book a fitting from its scoped client link. It appears in Studio's Nairobi calendar with the correct client. An overlapping second booking is rejected. Cancel or reschedule from Studio and inspect both views.
- [ ] An anonymous visitor with an invalid client link and a visitor signed in as someone other than the owner cannot load the Studio dataset.
- [ ] Edit and publish a look. The uploaded image appears publicly once published. A draft image and an unrelated client file cannot be fetched.

## Release 1A · Commission production

- [ ] Two confirmed existing and new commissions create one production record each. Standalone projects continue reading normally.
- [ ] Record a measurement in the selected unit and save a correction. The prior version and author remain visible to the owner. No client or anonymous endpoint exposes the values or costs.
- [ ] Add a fitting note and request an alteration. A new change order displays the old and proposed scope/amount. Accepting it twice preserves one decision and the original quote.
- [ ] Save material and labour costs. Owner contribution matches a hand calculation under the documented recognition basis. There is one record per retried cost command.
- [ ] Attempt handover before QC, then follow fitting, finishing, QC, ready and handed over. Capture method and date. The approved balance rule is enforced server-side.
- [ ] Next action, due date and outstanding balance appear on Today under the correct job and clear when resolved.
- [ ] Hand over a paid commission with a future fitting. The booking ID and date remain in history, and another commission can reserve the slot.
- [ ] Cancel a commission with a deposit. Settle the agreed verified refund and retained amount once, reconcile them to funds received, and clear the Today item. A duplicate reference or an excessive refund leaves the disposition unsaved.
- [ ] Open a previous measurement version, switch units, and verify the fields clear before entering the new measurements.

## Release 1B · Communications and access

- [ ] An unexpired current quote accepts once. A stale or expired quote cannot convert and explains how to request an update.
- [ ] A new link is scoped and expiring. Reissue it, reject the previous link and reject attempts to read another client's booking, payments or files using the new link.
- [ ] Test a legacy link before and after migration according to the agreed grace period. Revocation remains effective through all resolvers.
- [ ] Shared PDF or image works on the correct link, becomes unavailable once revoked, and cannot be guessed via its object key.
- [ ] A duplicated booking or confirmation creates at most one queued outbound intent. Simulate a lost provider reply and a declined message. Studio shows the state and a safe retry path.
- [ ] Private and date-limited customer files never appear in search metadata, public HTML, visitor analytics or shared caches.

## Release 2 · Resource calendar

- [ ] Weekly hours, a blackout and a buffer affect availability. Times shown to customers use Nairobi time.
- [ ] Two clients attempt overlapping holds for the same person or room; only one succeeds. Two adjacent reservations are allowed when their buffers permit it.
- [ ] Run the same test with two resources. A partial failure leaves no stranded slot. A reschedule conflict preserves the previous appointment intact.
- [ ] A hold stops blocking after expiry even when the cleanup job is delayed. A late confirmation returns a recoverable explanation and no new reservation.
- [ ] Mark complete and no-show, and make a cancellation visible in the client view. Confirm old confirmed appointments survive migration and keep their local date.

## Release 3 · Brand and commerce

- [ ] Draft a look with several photos and credits. Preview it privately, schedule it, confirm publishing changes only the canonical public revision, restore a previous version into a new draft, and follow an old-slug redirect.
- [ ] Switch a shared asset to restricted. The affected pages respect its policy. A crop and alt text render on mobile and desktop. Public social previews use only approved imagery.
- [ ] Checkout uses the server's price, shipping and quantity. Verify two sessions competing for the last unit, two lines when one fails, a quoting retry, and an expired hold with a late payment.
- [ ] Make one pickup order and one delivery order. Compare on-hand, held, committed, dispatched and returned values against the ledger after all actions. An unapproved return leaves sellable quantity unchanged.
- [ ] App works at phone width and with keyboard-only navigation. Error, waiting and unavailable states give an action or short explanation.
- [ ] The homepage, published collection and published looks return canonical HTML and appear in the sitemap. A draft look returns 404 and stays out of the sitemap. Studio and client entry pages return `noindex`, and a legacy client-link fragment still opens its enquiry.

## Release 4 · Creative operations

- [ ] A modelling brief becomes a project with signed-scope status, creator credits, usage territory, term and expiry. The approved call-sheet revision can be shared only with its intended clients or assigned staff.
- [ ] Submit a delivery asset, request changes, approve a replacement and block a stale approval. Verify revoked or expired file access.
- [ ] Publish a venue and session with a real capacity. Try simultaneous RSVPs for the last available seats, duplicate submissions, a cancellation and one waitlist promotion.
- [ ] Check guests in and compare seat counts. An attendee's personally identifying details are absent from public event HTML and APIs.

## Release 5 · Finance and operations

- [ ] Submit verified, invalid, duplicated, late and amount-mismatched provider results in the supported test environment. A successful order receives exactly one receipt. Exceptions retain an actionable reason and leave stock and balances consistent.
- [ ] Record one partial refund then an additional refund. Total approved/in-progress/completed refunds cannot exceed the original receipt. Retry or re-establish a failed refund through review.
- [ ] Compare date-limited file export and UI totals for quote, collected payments, refunds, balance and direct costs. Spreadsheet formula triggers in text export are neutralized.
- [ ] Verify current owner access and deny a client, anonymous visitor or unrelated member. If delegation has been explicitly enabled, test each allowed and denied workload and immediate revocation.
- [ ] Restore a staging copy with one historical quote, booking, private file and verified payment. Reconcile counts, attachment references and searchable identifiers. Record the restore result before release.
