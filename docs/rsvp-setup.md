# Engagement RSVP

This feature runs inside the existing Tentwala Next.js/Firebase website. It does not create a separate hosted site. Source changes have not been deployed.

## Routes and workflow

- `/rsvp`: introduction, create and manage entry points; linked from navigation and the home page.
- `/rsvp/create`: authenticated team members create a draft with names, engagement date/time, venue, map link, message, RSVP deadline, food options and host email.
- `/rsvp/manage`: team members see all events (up to 200); hosts see events assigned to their email.
- `/rsvp/manage/<id>`: edit details, upload two portraits, preview, publish/unpublish, close/reopen responses, copy the invitation URL and share on WhatsApp.
- `/rsvp/<id>`: published guest invitation. Guests need no account. Drafts are inaccessible to guests. Closed invitations remain readable.

The private dashboard includes response/attendance/meal totals, name/mobile search, attendance filters, filtered CSV export and guest corrections. A common invitation link cannot identify people who have not responded.

## Required Firebase configuration

1. Retain the existing `NEXT_PUBLIC_FIREBASE_*` settings, including a valid Storage bucket. Enable Firestore and Cloud Storage in that project.
2. Enable **Email/Password** in Firebase Authentication. Add the production website domain and `localhost` to authorized domains as needed. Provision team and host users through Firebase Authentication; there is no public registration page. Users can request a password reset and verify their email from the sign-in flow.
3. Set `RSVP_ADMIN_EMAILS` to comma-separated team email addresses in `.env.local` and in the App Hosting runtime environment. Only verified accounts on this list can create events. An assigned verified host can manage their own event but cannot create new events or access other hosts’ data. Initially, use your team email as the event host if you do not need separate host accounts.
4. Configure **server credentials**. Firebase Admin uses Application Default Credentials on Firebase App Hosting/Cloud Run. For local development, set `GOOGLE_APPLICATION_CREDENTIALS` to the path of a private service-account file outside the repository, or set the server-only `FIREBASE_ADMIN_SERVICE_ACCOUNT` environment variable to its JSON. Never use a `NEXT_PUBLIC_` prefix for credentials. The service account needs Firestore read/write, Firebase Auth token verification/account lookup and Storage object read/write access to the configured bucket.
5. Apply the Firestore and Storage restrictions below **before collecting real guest details**. Existing deployed rules are not included in this repository and have not been changed or verified.

Restart the development server after changing environment variables. The page can render without Admin credentials, but creating events and collecting responses require a working backend.

## Database access rules

All RSVP data flows through authenticated/validated Next.js API routes using Firebase Admin. Browser SDKs must have no direct access to RSVP documents or files, including authenticated clients. Merge these matches into your existing rules without changing access for unrelated collections:

```text
// Within Firestore: match /databases/{database}/documents { ... }
match /rsvpEvents/{document=**} {
  allow read, write: if false;
}
match /rsvpRateLimits/{document=**} {
  allow read, write: if false;
}

// Within Storage: match /b/{bucket}/o { ... }
match /rsvp/{path=**} {
  allow read, write: if false;
}
```

Firebase rules grants are additive: a broad `allow ...: if true` or catch-all granting access to signed-in users will override the intended restrictions above. Replace such catch-alls with rules scoped to existing non-RSVP collections/paths; adding a deny match alone cannot revoke a broader grant. Verify in the Firebase rules simulator that anonymous users and unrelated signed-in users cannot read/write RSVP documents, response subcollections, rate limits or portrait objects. The server Admin SDK bypasses these client rules and enforces access itself. Portraits are served by the API: drafts require host/team authorization and published invitations permit public portrait reads.

## Stored data and guest updates

`rsvpEvents/<slug-random-id>` stores invitation details, state, host email and creator UID. The public API explicitly returns only invitation fields, excluding ownership data. Guest records are stored under `responses/<sha256-normalized-mobile>`; edit-token hashes are never returned by host APIs. Portraits are stored under `rsvp/<event-id>/boy` and `girl` (JPEG, PNG or WebP, maximum 4 MB each).

Guests provide a name, mobile number, attendance, total guests, meal counts and optional message. Ten-digit Indian numbers normalize to `91` plus the number. International numbers must include the country code. Declines store zero attendees/meals. Attending parties are limited to 50; meal counts must total attendance and match the event’s food options.

A first successful response creates an HTTP-only, same-site edit cookie in the submitting browser. Reusing the same mobile from that browser updates the existing record transactionally; a different browser cannot overwrite a record using the mobile number alone. Hosts can make corrections if guests lose browser access. Mobile numbers cannot be changed during a correction. Cookies are marked secure in production; use HTTPS. This is a common-link form, so it cannot verify guest identity or prevent someone from initially responding with another person’s number. OTP verification is not included.

RSVP deadlines include the entire selected day in `Asia/Kolkata`. Closed, draft and expired invitations reject guest writes, including updates. Guests see a notice describing how their details are shared with the event host. CSV cells are escaped and spreadsheet formulas are neutralized.

Submissions use a honeypot and a persistent per-event/IP hourly limit (20 submission attempts). Cloud Run supplies the proxy address; if deploying behind a different proxy, review the `X-Forwarded-For` handling. For large public traffic, add platform rate limiting/App Check before enabling public event creation. This feature currently has no public signup or free self-service creation.

Set a Firestore TTL policy on `rsvpRateLimits.expiresAt` to clean up expired rate-limit records. Without TTL, old buckets no longer count but remain stored. Decide how long to retain guest details and photos; automated event-data deletion is not implemented.

## Verification

Run `npm run test:rsvp`, `npx tsc --noEmit` and `npm run build`.

The automated tests cover validation, meal totals, deadlines, duplicate/update protection, draft/closed writes and host authorization using mocked Firebase storage. They do not contact a live project.

After Firebase setup, smoke-test with a verified team account: create a draft, upload both portraits, preview, publish, open the link in a signed-out browser, submit, update from the original browser, confirm duplicate protection in a second browser, check dashboard totals and CSV, close responses and verify submissions are rejected. Sign in as a different host and verify event isolation. Confirm direct client Firestore/Storage reads are denied. Live Firebase behavior remains unverified until these checks run against the configured project.
