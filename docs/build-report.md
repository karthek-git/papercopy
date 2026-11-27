# Paper-to-PC MVP: build report

Branch: `feat/mvp`. Date: 2026-11-27.

## Status

The MVP is built and committed. Tasks 1-10 are done and tested. The iOS Swift code (Tasks 11-12) is
written but has **never been compiled or run**, because the build machine has no Swift toolchain.

## What was tested

- 111 Node tests and 28 component tests pass (`npm test`).
- A full run in desktop Chrome in demo mode:
  - The PC page showed a QR code and a pairing link.
  - An image was uploaded on the phone page and the documents were read.
  - The review screen showed both patients as separate cards, plus the allergy flag.
  - The confirmed items were sent and arrived decrypted on the PC. The unticked low-confidence CKD item was not sent.
  - "Write to record" produced 2 Patients, 6 Conditions, 14 MedicationStatements, 1 AllergyIntolerance and 2 Provenance resources, with no console errors.
- `scripts/gen-cert.sh` produced a certificate and the server answered over HTTPS.

## Review

The final review was a **self-review by the author**, which is weaker than a fresh reviewer. A fresh
reviewer was attempted twice: the Fable attempt failed on usage credits, and the Opus attempt was
stopped (it should not have been started without asking). No independent findings exist.

Three issues were found and fixed, each with a test that was seen failing first:

- **Plain-HTTP failures.** Encryption and FHIR ids broke over plain `http://<LAN-IP>` with cryptic errors. The PC page now says it needs HTTPS.
- **Demo data looked real.** Demo mode shows the same sample patients for any photo. A red "sample data" warning now appears on the phone and PC pages.
- **Overclaiming copy.** "Nothing is stored on this phone" became "The photos and results were cleared from this page."

## Rulings made during the build, with the cost if wrong

1. The test script uses a glob (`node --test "tests/**/*.test.js"`), because Node 24 rejects the directory form.
2. React 19 instead of 18. Low risk; no 18-specific API is used.
3. `parseSchedule` returns null when any dose is over 10, so a date like 17-11-2026 is not read as a schedule.
4. Added `tests/schema.test.js` and `server/errors.js`, which the plan did not list. No cost.
5. Upstream 401/403/404 from the model service become 502, so the phone user does not see a misleading 401. 429 and 5xx pass through.
6. `health.demo` is derived from `provider.name === 'demo'`, and `createApp` accepts an injected provider. No cost.
7. The allergy conflict flag checks only that "keine bekannt" and a real allergy both exist, not which document each came from. It may flag within one document.
8. Only status `stopped` counts as inactive for safety flags, so paused medications still flag. This can add extra flags.
9. Follow-ups, free text and "keine bekannt" allergy statements are not written to FHIR, since they are outside the four resources in the brief. The PC page lists them as "not written to the record" so the doctor sees them.
10. Excluded diagnoses carry no clinical status, and Provenance is omitted when nothing clinical is written. This is valid FHIR.
11. Relay behavior: the session timeout starts when the first peer connects, binary frames are rejected, and a second phone message while no PC is connected closes the phone. A phone that sends before the PC joins loses its message if it disconnects.
12. `server/index.js` builds the HTTP(S) server itself and attaches the relay.
13. The mock FHIR store rewrites `urn:uuid` references to `Type/id`, rejects a bundle atomically if any entry is invalid, and has no size cap. Memory could grow if abused, which is fine for fake data.
14. Patient ids (`p1`, `p2`) are assigned on the server, and unticked items are stripped from what leaves the phone.
15. `ScanViewer` takes the images as a prop, and the Vitest include path is `src/**` because the Vite root is `web/`.
16. **No server-side `/api/qr`**, which the plan asked for. It would have sent the encryption key to the server, so the QR is rendered in the browser instead.
17. Two end-to-end flow tests passed on their first run because every piece they use already existed. No production code was written without a failing test.
18. `createApp` accepts `{publicUrl}`, and `/api/config` returns it (`PUBLIC_URL`).
19. `sendToKeyboard` refuses more than 200 items and `toKeyboardItems` caps text at 2000 characters, so the native side never has to reject a whole message.
20. The keyboard is cleared when a send to the PC succeeds. A doctor who never sends to a PC relies on the 15-minute expiry or the Clear button, so items may sit on the keyboard for up to 15 minutes.
21. Pure iOS logic (`SharedStore`, `BridgeMessage`, `groupItems`) lives in Foundation-only files, with an `ios/Package.swift` so `swift test` can run without the Xcode project.
22. The iOS bridge accepts messages only from the main frame on the configured host, and caps the expiry at 1 hour. The web view uses a non-persistent data store.

### Decisions still needed from you

- **No login on the server.** `/api/extract` and `/mock-fhir` are unauthenticated and the server listens on all interfaces. Anyone on the network can spend Azure quota or read the mock record. The README warns about this. A token or login is a design decision.
- **The keyboard shows no patient identity.** Items sent for patient A could be pasted into patient B's chart, and only one patient's items can be on the keyboard at a time. Showing initials and birth year in the keyboard bar is one option, but it is a privacy trade-off.

## Deferred minor findings

- `normalizeMedStatus` and `normalizeCertainty` are never used in production, so the model's status is trusted. A note of "STOP!" with status "unchanged" would not be caught.
- The PC page crashes if a payload is missing the follow-up, free-text or allergy lists. The phone always sends them.
- Network failures to the model return a generic 500 instead of a 502 with a message.
- There is no cap on concurrent relay sessions, no security headers (CSP, Referrer-Policy), and no cap on photos in the UI (the server rejects more than 20).
- The iOS keyboard height constraint is required priority and may log layout warnings. `ios/Package.swift` (a target rooted at `.`) is untested.

## Not verified

- iPhone Safari: camera, canvas resize, clipboard, WebCrypto.
- Scanning the QR code with a real phone, and trusting the self-signed certificate on iOS.
- Any real Azure call (the API version `2024-10-21` and strict JSON-schema acceptance are unconfirmed) and any local-model call.
- The public HAPI FHIR server.
- All Swift code, including whether the keyboard reads the shared container with Full Access off.

## Next steps

- **Teammate on the Mac:** follow `ios/README.md`, then run `cd ios && swift test`, then check the keyboard on a real iPhone.
- **You:** set `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT` and `AZURE_OPENAI_API_KEY`, and check a real extraction against the 8 sample pages and the answer key in Section 4 of the brief.
- **Both:** decide the two open points above.

The executor ledger with every ruling is at `.superpowers/sdd/2026-11-27-paper-to-pc-mvp/progress.md`
(git-ignored; kept because Tasks 11-12 are still open).

## Stage 3: continuous scanning with background extraction (added later)

Trigger: running the 20 hackathon sample photos in one request through Azure (`gpt-6.2-sol`, Sweden
Central) returned an empty record for one patient (Hildegard Wimmer, pages 18-19, which extract fully when
sent alone) and labeled one page off by one. Decisions with the user: web live scanner plus the iOS
VisionKit scanner, extraction in batches of 3 in the background, and a "Finished scanning?" dialog after
10 seconds with no new page.

What was built (tests: 138 Node + 51 component, all passing):
- **Batch-safe extraction:** `pageOffset` on `/api/extract`, explicit `Page n:` labels before each image, and a `nothing-extracted` flag for a patient with no items.
- **Queue and merge:** `ExtractionQueue` sends 3 pages at a time (2 at once), keeps global page numbers, supports retry, and `mergeBatches` combines the patients by name and birth date.
- **Scan detector:** pure state machine (steady for 900 ms, sharp, not blank, different from the last page, idle after 10 s).
- **Live scan screen:** auto-capture, manual Capture, thumbnails (sent pages ticked, only unsent removable), Done waits for an in-flight capture, camera errors fall back to the file picker.
- **Native scanner:** web bridge (`scanWithNativeScanner`) plus Swift `DocumentScannerBridge` (VisionKit). The Swift part is written but not compiled or run.

Findings from the real-model run on the 20 sample photos (not yet fixed): the same patient appears with
many duplicate medications across documents (31 for Brunnhuber) because there is no reconciliation between
documents, and the outdated 03.11 plan is not marked as outdated.

Known gaps: auto-capture thresholds are untested on real paper and an iPhone; a failed background batch is
only reported when the doctor finishes; the claim that batches of 3 prevent the empty-patient omission
still has to be re-checked against the real model; Stage 3 had no independent review.

Photos reach Azure as soon as a batch of 3 is full, before the doctor presses Done. The scan screen says
so; pages already sent cannot be recalled.
