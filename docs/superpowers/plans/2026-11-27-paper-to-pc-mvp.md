# Paper-to-PC MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web app where a doctor photographs paper medical letters on a phone, a vision model extracts a structured list, the doctor confirms it, and it reaches a PC end-to-end encrypted and is written to a FHIR record.

**Architecture:** Two hand-off paths leave the phone page. Path A (organizer clarification): every extracted item has a copy button so the doctor can paste it into the hospital's separate iPhone app, which syncs to the PC itself. Path B (kept for hospitals without that infrastructure): the PC web page, described next. Path C (Stage 2, tasks 10-12): the same web app runs inside a thin native iOS shell that also contains a custom keyboard; the web app hands items to the keyboard through a bridge, and tapping an item inserts it into any focused field in any app. Stages 1 (tasks 1-9) works on its own in Safari; Stage 2 is optional and additive. One Node server serves two static pages (phone, PC), an extraction endpoint (a vision model behind a provider interface: Azure OpenAI in the EU, a local OpenAI-compatible server, or demo data; JSON-schema structured output), a dumb WebSocket relay that forwards ciphertext only, and an in-memory mock FHIR store. The PC creates a session and shows a QR code holding the session id and an AES-GCM key in the URL fragment (never sent to the server). The phone encrypts the doctor-confirmed JSON in the browser and sends it through the relay. A deterministic rules layer (schedule parser, status words, safety flags) sits after the model.

**Tech Stack:** Node 24 (ESM, `node:test`), express, ws, qrcode, WebCrypto, Azure OpenAI (EU Data Zone) over plain `fetch` for the cloud provider, React 18 (JSX, no TypeScript) built with Vite for the two pages, Vitest + Testing Library for components. Stage 2: Swift, UIKit (`UIInputViewController`), `WKWebView`, App Groups; built and tested by a teammate on a Mac (this dev machine is Linux and cannot compile iOS code).

**Spec:** `/home/karthik/c/and/AndroidStudioProjects/neph2/Paper_to_PC_Solution.pdf` (Sections 2-5) and `/home/karthik/c/and/AndroidStudioProjects/neph2/bgn.md`. There is no separate design doc; the user opted out of the design conversation and asked for the MVP directly.

## Global Constraints

- Target is an iPhone browser (Safari), so the phone page must be a plain web page with `<input type="file" accept="image/*" capture="environment" multiple>`; nothing is saved to the camera roll by the app.
- UI is React (JSX) built by Vite into `dist/`, which the Node server serves. All logic that is not UI lives in framework-free ES modules under `shared/` (`schema.js`, `rules.js`, `flags.js`, `fhir.js`, `crypto.js`, `review.js`, `bridge.js`) that both the server and the pages import (browser side through the `@shared` alias), so the same code runs on phone, PC and server and is unit-tested with `node:test`. `shared/` must not use Node-only APIs. Components are tested with Vitest, jsdom and Testing Library.
- Camera and WebCrypto need a secure context: the server must support HTTPS with a self-signed cert (Task 9); plain `localhost` is fine for development.
- The AES key travels only in the QR URL fragment (`#k=...`), never in a query string, request body, or server log.
- The relay stores nothing on disk, never logs message bodies, and deletes a session after delivery or disconnect.
- Nothing reaches the FHIR store unless the doctor confirmed that item.
- Organizer clarification: the phone page must offer a copy option per item for pasting into another iPhone app; the PC page and relay remain required as the fallback for hospitals without that app. Copy text is plain and human-readable, and carries no patient name or DOB. The exact format the other app expects is unknown, so the per-item format is a placeholder to be swapped later in one function (`formatItemText`).
- iOS Universal Clipboard can mirror copied text to other Apple devices on the same iCloud account; the copy UI says "Copied" and the README must note this.
- Safety flags use the wording "please check"; no treatment advice anywhere in UI copy or output.
- Only fake test data is ever sent to Azure OpenAI or any public FHIR server (HAPI is open to everyone).
- Extraction runs behind a provider interface (design choice A: one provider per deployment, chosen by `EXTRACT_PROVIDER`: `azure` (the cloud option: Azure OpenAI in the EU), `openai-compatible` (local Ollama/vLLM/llama.cpp server) or `demo`). Default: `azure` when `AZURE_OPENAI_API_KEY` is set, otherwise `demo`. No automatic fallback or cross-check between providers; a provider failure is an error, never a silent switch, so data never leaves the chosen environment unexpectedly. Azure settings: `AZURE_OPENAI_ENDPOINT` (host must end in `.openai.azure.com` or `.cognitiveservices.azure.com`, `https` only), `AZURE_OPENAI_DEPLOYMENT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_API_VERSION` (default `2024-10-21`, verify against current Azure docs). Request: `POST {endpoint}/openai/deployments/{deployment}/chat/completions?api-version={version}` with header `api-key`, images as `image_url` data URIs with `detail:'high'` (handwriting), and `response_format` json_schema strict. The code cannot verify the region or data-zone type: the README must instruct the operator to create the resource in an EU region (e.g. Sweden Central or West Europe), deploy as **Data Zone Standard (EU)**, and apply to Microsoft for modified abuse monitoring / zero data retention (reportedly approval-based, per Microsoft Q&A threads; confirm with Microsoft). At startup the server logs the Azure endpoint host (never keys). OpenAI-compatible: `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_MODEL`, optional `OPENAI_COMPAT_API_KEY`. Demo returns `fixtures/demo-extraction.json`. The active provider name is exposed by `GET /api/health` and shown on the phone page so the doctor can see where documents are read.
- FHIR version is R4; resources: Condition, MedicationStatement, AllergyIntolerance, Provenance.
- Status vocabulary: certainty `confirmed|suspected|excluded|history`; med status `new|changed|unchanged|stopped|paused|temporary`.
- Stage 2 (keyboard): the keyboard is a module of the same native app as the web shell, sharing data through an App Group container; the web app is unchanged apart from `shared/bridge.js` and the `KeyboardActions` component. Keyboard items expire after 900 seconds by default, can be cleared on demand, and are wiped when the doctor finishes a scan. The keyboard must work without Full Access (verify on device; if iOS blocks the shared container without it, record a ruling and fall back to Full Access with a README note). Keyboard text uses `formatItemText`, so it always matches the copy button.
- Out of scope for this plan (stretch): a custom URL scheme or share-sheet integration with the other iPhone app (copy and paste only), on-device de-identification, ICD-10-GM retrieval, ATC mapping, 2D medication-plan code, image deskew/shadow removal.

## Review Focus

- Two patients in one stack with different birth dates must never merge (Task 2).
- Schedule strings other than `1-0-1-0`: `1-0-1`, `0-0-0-1`, `1/2-0-1/2-0`, `½-0-½-0`, garbage text (Task 2).
- Model returns malformed or schema-violating JSON, a local model wraps JSON in a code fence, a local server is slow or hangs, or no image is sent: endpoint answers 422/504/400 with a message and does not crash, and never silently switches provider (Task 3).
- "V.a." and "behoben" map to provisional / resolved in FHIR, not confirmed / active (Task 5).
- Wrong key or tampered ciphertext: PC shows an error and writes nothing (Task 6, 9).
- Relay: phone connects before PC, third peer on the same session, oversized message, unknown session (Task 6).
- Unconfirmed items are excluded from the FHIR bundle (Task 5).
- Stage 2: expired or cleared items must never appear in the keyboard; a malformed or oversized bridge message must not crash the native shell; in plain Safari the bridge must be absent without errors and the keyboard buttons hidden (Tasks 10-12).
- React state hygiene: after "Sent" or "New scan" no key, results or selection remain in state, and an unmounted PC page leaves no open socket (Tasks 8-9).
- Copy text for items with missing fields (no strength, schedule or change; umlauts; very long free text) is still clean, never contains `undefined`/`null`, and copy works when `navigator.clipboard` is unavailable (Task 8).

---

### Task 1: Scaffold, server skeleton and Vite/React shell

**Files:**
- Create: `package.json`, `.gitignore`, `vite.config.js`, `server/index.js`, `server/app.js`, `tests/health.test.js`, `web/phone.html`, `web/pc.html`, `web/src/phone/main.jsx`, `web/src/pc/main.jsx`

**Interfaces:**
- Produces: `createApp(): express.Express` in `server/app.js` (JSON body limit 25mb, serves the Vite build output `dist/` when it exists, `GET /api/health` → `{ok:true,demo:boolean}` where `demo` is true when `AZURE_OPENAI_API_KEY` is unset and `EXTRACT_PROVIDER` is unset; Task 3 later adds `provider`). `server/index.js` starts HTTP on `PORT` (default 3000).
- `package.json` scripts: `dev:server` = `node --watch server/index.js`, `dev:web` = `vite`, `build` = `vite build`, `start` = `node server/index.js`, `test` = `node --test tests/ && vitest run --passWithNoTests`.
- `vite.config.js`: plugin `@vitejs/plugin-react`; `root: 'web'`; `build.outDir: '../dist'`, `emptyOutDir: true`; multi-page `build.rollupOptions.input` = `web/phone.html` and `web/pc.html`; `resolve.alias['@shared']` = the repo's `shared/` directory; `server.host: true`, `server.fs.allow: ['..']`, `server.proxy` forwarding `/api`, `/mock-fhir` and `/relay` (with `ws: true`) to `http://localhost:3000`; HTTPS from `certs/key.pem` and `certs/cert.pem` when they exist; `test` block with `environment: 'jsdom'` and `include: ['web/src/**/*.test.{js,jsx}']`.
- The two `main.jsx` files mount a placeholder component ("Paper-to-PC phone" / "Paper-to-PC PC") into `#root`.

- [ ] **Step 1:** In the project root `git` is already initialised. Run `npm init -y`, set `"type":"module"` and the scripts above, then `npm i express ws qrcode react react-dom` and `npm i -D vite @vitejs/plugin-react vitest jsdom @testing-library/react @testing-library/user-event`. `.gitignore` keeps `node_modules`, `certs/`, `dist/`.
- [ ] **Step 2: Write failing test** `tests/health.test.js`: start `createApp()` on an ephemeral port, `GET /api/health` returns 200 and `{ok:true, demo:true}` when the key is unset.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL (module not found).
- [ ] **Step 4:** Implement `createApp`, `server/index.js`, `vite.config.js` and the two placeholder entries.
- [ ] **Step 5:** Run `npm test`. Expected: PASS. Then run `npm run build`. Expected: `dist/phone.html` and `dist/pc.html` exist.
- [ ] **Step 6:** `git add -A && git commit -m "feat: server skeleton and vite react shell"`

### Task 2: Schema, rules layer, patient grouping

**Files:**
- Create: `shared/schema.js`, `shared/rules.js`, `tests/rules.test.js`

**Interfaces:**
- Produces from `schema.js`: `EXTRACTION_SCHEMA` (a JSON Schema object for `{patients: Patient[]}`, used as the `json_schema` for structured output) and `EXTRACTION_TOOL = {name:'record_extraction', schema: EXTRACTION_SCHEMA}`, `validateExtraction(obj): {ok:true,value}|{ok:false,error:string}`.
- Patient shape: `{name, dob (ISO date or null), documents:[{type,date,page}], diagnoses:[Item], medications:[Item], allergies:[Item], followups:[Item], freetext:[Item]}`. Every Item has `id` (string), `text`, `source:{page:number, bbox:number[]|null, handwritten:boolean}`, `confidence:number 0-1`. Diagnosis adds `certainty`, `status:'active'|'resolved'|'history'`, `change?:{from,to}`. Medication adds `substance`, `strength`, `scheduleRaw`, `schedule`, `status`, `change?:{from,to}`, `note?`.
- Produces from `rules.js`: `parseSchedule(raw: string): {morning,noon,evening,night}|null` (numbers; fractions like `1/2` and `½` allowed), `normalizeMedStatus(word: string): MedStatus|null` (German words: NEU→new, Dosis reduziert/erhöht→changed, abgesetzt/STOP→stopped, pausiert→paused, befristet→temporary), `normalizeCertainty(word): Certainty|null` (V.a.→suspected, Z.n./Zustand nach→history, Ausschluss/ausgeschlossen→excluded, behoben→resolved status handled by caller), `groupPatients(patients: Patient[]): Patient[]` (merge only when normalized name AND dob both match; same name with different dob stays separate; a record with null dob merges only into a unique same-name patient).

- [ ] **Step 1: Write failing tests** in `tests/rules.test.js`: `parseSchedule('1-0-1-0')` equals `{morning:1,noon:0,evening:1,night:0}`; `'1-0-1'` → evening 1, night 0; `'0-0-0-1'` → night 1; `'1/2-0-1/2-0'` and `'½-0-½-0'` → morning 0.5, evening 0.5; `'abc'` and `''` → null. `normalizeMedStatus('NEU')==='new'`, `'abgesetzt'==='stopped'`, `'pausiert'==='paused'`, unknown → null. `groupPatients` keeps two "Müller" with different dob separate and merges two "Walter Brunnhuber" 1946-… records.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `schema.js` (JSON schema + a hand-written validator, no extra dependency) and `rules.js`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: schema and rules layer`.

### Task 3: Extraction service, providers and endpoint

**Files:**
- Create: `server/extract.js`, `server/prompt.js`, `server/providers/index.js`, `server/providers/chatCompletions.js`, `server/providers/azure.js`, `server/providers/openaiCompatible.js`, `server/providers/demo.js`, `fixtures/demo-extraction.json`, `tests/extract.test.js`, `tests/providers.test.js`
- Modify: `server/app.js` (add `POST /api/extract`; `GET /api/health` also returns `provider`)

**Interfaces:**
- Consumes: `EXTRACTION_SCHEMA`, `validateExtraction`, `groupPatients`, `parseSchedule` (Task 2).
- Produces from `prompt.js`: `SYSTEM_PROMPT: string` shared by all real providers.
- Produces from `providers/*`: `type Provider = {name: 'azure'|'openai-compatible'|'demo', extract(images: Image[]): Promise<unknown>}` where `Image = {mediaType: 'image/jpeg'|'image/png'|'image/webp', data: string /* base64 */}` and `extract` returns the model's raw, unvalidated `{patients: [...]}` object. `getProvider(env: Record<string,string|undefined>, deps?: {client?, fetch?}): Provider` in `providers/index.js` implements the selection rule in Global Constraints; an unknown `EXTRACT_PROVIDER` or a missing required setting throws an error naming the setting.
- `chatCompletions.js` exports `chatCompletionsExtract({url, headers, model?, images, fetch, timeoutMs}): Promise<unknown>`: builds the request body (system prompt, images as `image_url` data URIs with `detail:'high'`, `response_format: {type:'json_schema', json_schema:{name:'record_extraction', schema: EXTRACTION_SCHEMA, strict:true}}`), posts it, and returns the parsed JSON from `choices[0].message.content`; if the content is not bare JSON, strip a surrounding code fence and parse; still not JSON → error with `.status===422`; a non-2xx reply → error with that status and the service's message but never the request body; no reply within `timeoutMs` (`EXTRACT_TIMEOUT_MS`, default 120000) → `.status===504`. `azure.js` builds the Azure URL and `api-key` header from the settings and calls it (the request body omits `model` because the deployment is in the URL); `openaiCompatible.js` calls it with `{BASE_URL}/chat/completions`, `model`, and `Authorization: Bearer` only when a key is set.
- Produces from `extract.js`: `extractDocuments(images: Image[], provider: Provider): Promise<{patients: Patient[], provider: string}>` which calls `provider.extract`, runs `validateExtraction` (failure → error with `.status===422`), `groupPatients`, and fills each medication's `schedule` via `parseSchedule(scheduleRaw)`. Endpoint body `{images:[{mediaType,data}]}`; 400 if zero images, more than 20 images, or any `mediaType` outside the three allowed; 422/504 pass through the error status with `{error}`; 200 `{patients, provider}`.
- `fixtures/demo-extraction.json` encodes the Section 4 answer key for Brunnhuber (new Sacubitril/Valsartan 24/26 1-0-1-0 and Empagliflozin 10 1-0-0-0; Apixaban 5→2.5 changed; Torasemid 10→20 changed; Ramipril and Metformin stopped; unchanged Amiodaron 200, Bisoprolol 2.5, Atorvastatin 40, Pantoprazol 20; Hyperkaliämie resolved→history; allergy iodinated contrast; follow-ups creatinine/potassium in 1 week and ICD evaluation ~01/2027) and Sedlmair (suspected complicated UTI and dehydration; CKD 2→3 low confidence "eGFR 35"; pacemaker 2021 handwritten; Rivaroxaban 20→15 from 18.11; Metformin paused since 17.11; Ibuprofen stopped; Cefpodoxim 200 1-0-1-0 temporary 7 days; free text: herbal prostate item, magnesium). Brunnhuber DOB 1946, Sedlmair 1952 (use fake full dates).

- [ ] **Step 1: Write failing tests.** `tests/providers.test.js`: `getProvider({})` → name `demo`; `getProvider({AZURE_OPENAI_API_KEY:'x', AZURE_OPENAI_ENDPOINT:'https://r.openai.azure.com', AZURE_OPENAI_DEPLOYMENT:'d'})` → `azure`; `EXTRACT_PROVIDER:'azure'` with an `http://` endpoint, or a host not ending in `.openai.azure.com`/`.cognitiveservices.azure.com`, throws naming `AZURE_OPENAI_ENDPOINT`; `getProvider({EXTRACT_PROVIDER:'openai-compatible'})` without base URL or model throws naming `OPENAI_COMPAT_BASE_URL`; `getProvider({EXTRACT_PROVIDER:'nope'})` throws. Azure provider with an injected fake `fetch`: the URL is `https://r.openai.azure.com/openai/deployments/d/chat/completions?api-version=2024-10-21`, the header is `api-key` (no `Authorization`), the body has `response_format.type==='json_schema'` and `image_url` entries with `detail:'high'`, and no `model` field; the returned JSON is parsed; a reply wrapped in a ```json fence is parsed; a non-JSON reply throws `.status===422`; a 429 reply throws `.status===429` without the request body in the message; a fetch that never resolves within a 50 ms timeout throws `.status===504`. OpenAI-compatible provider: sends `Authorization` only when a key is set and includes `model` in the body. Demo provider returns both Brunnhuber and Sedlmair as separate patients. `tests/extract.test.js`: with a fake provider returning valid data, `schedule` is filled from `scheduleRaw`; a provider returning `{}` → 422; a provider that throws is propagated and never replaced by the demo provider; endpoint: empty `images` → 400, `mediaType:'application/pdf'` → 400, 21 images → 400, valid request in demo mode → 200 with `provider:'demo'`; `GET /api/health` returns the provider name.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. `SYSTEM_PROMPT` must state: handwriting and strikethrough override print; crossed-out means stopped; never invent ICD codes (none are requested); copy 1-0-1-0 notation verbatim into `scheduleRaw`; "V.a./Verdacht"→suspected, "behoben"→resolved; bbox in 0-1 page-relative `[x,y,w,h]`; keep patients separate by name+DOB; unreadable → low confidence rather than guess. Never log image data or extracted text.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: extraction providers and endpoint`.


### Task 4: Safety flags

**Files:**
- Create: `shared/flags.js`, `tests/flags.test.js`

**Interfaces:**
- Produces: `safetyFlags(patient: Patient): Flag[]` with `Flag = {id, severity:'check', message:string, itemIds:string[]}`. Rules: (1) allergy item present while a discharge-letter document contains the text "keine bekannt" in an `allergies` item or a freetext item noted as no-allergies → "Allergy conflict between documents, please check"; (2) Ramipril and Sacubitril/Valsartan both present with neither stopped → "Both present, please check"; (3) NSAID (Ibuprofen, Diclofenac, Naproxen) plus an anticoagulant (Apixaban, Rivaroxaban, Edoxaban, Dabigatran, Phenprocoumon) not stopped → "please check". Every message includes "please check" and none gives an instruction to treat.
- Items for the allergy rule: the model records an explicit "no known allergies" statement as an allergy item with `text:'keine bekannt'` and the originating `documents[].type`.

- [ ] **Step 1: Write failing tests:** Brunnhuber fixture yields the allergy-conflict flag and the Ramipril/Sacubitril flag when Ramipril isn't stopped, but not when it is; Sedlmair with Ibuprofen `stopped` and Rivaroxaban yields no NSAID flag; flipping Ibuprofen to `unchanged` yields one; every message matches `/please check/i` and none matches `/should (take|stop|start)/i`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Name matching case-insensitive on `substance`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: safety flags`.

### Task 5: FHIR mapper

**Files:**
- Create: `shared/fhir.js`, `tests/fhir.test.js`

**Interfaces:**
- Consumes: Patient shape (Task 2).
- Produces: `toFhirBundle(patient: Patient, confirmedIds: string[], meta: {scanId:string, confirmedAt:string}): Bundle` (a FHIR R4 `transaction` Bundle). Includes only items whose `id` is in `confirmedIds`. Mapping: Condition (`verificationStatus`: confirmed→`confirmed`, suspected→`provisional`, excluded→`refuted`, history→`confirmed`; `clinicalStatus`: `active`, or `resolved` when status resolved/history), MedicationStatement (`status`: stopped→`stopped`, paused→`on-hold`, temporary/new/changed/unchanged→`active`; dosage text from strength; `timing` per schedule slot; change `from→to` and status word in a `note`), AllergyIntolerance, one Provenance per bundle referencing every resource with `recorded: confirmedAt`, `entity.what` = `scanId` and source page in an extension. Patient resource built from name and dob and referenced by all others via urn:uuid ids.

- [ ] **Step 1: Write failing tests:** suspected UTI → `verificationStatus` code `provisional` and `clinicalStatus` `active`; Hyperkaliämie (history/resolved) → `resolved`; Metformin stopped → `stopped`; Apixaban changed note contains `5 mg` and `2.5 mg`; with `confirmedIds` omitting Ramipril the bundle has no Ramipril resource; empty `confirmedIds` yields a bundle with only Patient (no clinical resources); Provenance lists every non-Patient resource.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement with plain objects (no FHIR library).
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: fhir mapper`.

### Task 6: Encrypted relay and crypto helpers

**Files:**
- Create: `server/relay.js`, `shared/crypto.js`, `tests/relay.test.js`, `tests/crypto.test.js`
- Modify: `server/index.js` (attach relay to the HTTP/HTTPS server)

**Interfaces:**
- Produces from `relay.js`: `attachRelay(httpServer, opts?: {maxBytes?:number (default 2_000_000), ttlMs?:number (default 600_000)}): void`. Clients connect to `/relay?session=<id>&role=pc|phone`. Rules: `session` must be 16-64 chars `[A-Za-z0-9_-]`, else close 4400; a second peer with the same role closes 4409; text frames are forwarded verbatim to the other role; if the other role is absent, phone frames are buffered (max 1 frame) until the PC connects and sent once; when either side closes or the TTL expires the session is deleted; frames above `maxBytes` close 1009; relay never parses or logs frame content.
- Produces from `shared/crypto.js` (browser + Node, uses `globalThis.crypto`, no Buffer): `generateKey(): Promise<string>` (base64url of 32 raw bytes), `encryptJson(keyB64u: string, obj: unknown): Promise<string>` (base64url of `iv(12) || ciphertext+tag`), `decryptJson(keyB64u: string, payload: string): Promise<unknown>` (throws on wrong key or tampering).

- [ ] **Step 1: Write failing tests:** crypto round-trip returns the same object; wrong key rejects; flipping one byte of the payload rejects; two encryptions of the same object differ. Relay: phone frame reaches PC; phone connecting first has its frame delivered once the PC connects; a third `phone` peer is closed with 4409; unknown/short session id closes 4400; an oversized frame closes the socket; after the PC closes, the session is gone (reconnecting phone does not receive anything stale).
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement using `ws` `WebSocketServer({noServer:true})` and the HTTP server `upgrade` event so it works under both HTTP and HTTPS.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: encrypted relay`.

### Task 7: Mock FHIR store

**Files:**
- Create: `server/mockFhir.js`, `tests/mockFhir.test.js`
- Modify: `server/app.js`

**Interfaces:**
- Produces: `createMockFhir(): {router: express.Router, reset(): void}` mounted at `/mock-fhir`. `POST /mock-fhir` accepts a transaction Bundle, stores resources in memory keyed by resource type, assigns ids, returns the stored bundle with 200. `GET /mock-fhir/:type` returns a searchset Bundle of that type. `GET /mock-fhir/_dump` returns everything (used for before/after diff). `DELETE /mock-fhir` resets. Rejects bodies whose `resourceType` is not `Bundle` with 400.

- [ ] **Step 1: Write failing tests:** post a bundle with one Condition → `GET /mock-fhir/Condition` returns it; `_dump` before and after differ; non-Bundle body → 400; `DELETE` empties it.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement and mount in `createApp`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: mock fhir store`.

### Task 8: Phone page (React: capture, extract, review, copy, send)

**Files:**
- Modify: `web/src/phone/main.jsx`
- Create: `web/src/phone/App.jsx`, `CaptureStep.jsx`, `ReviewStep.jsx`, `PatientCard.jsx`, `ItemRow.jsx`, `ScanViewer.jsx`, `usePairing.js`, `web/src/lib/clipboard.js`, `web/src/lib/resizeImage.js`, `web/src/lib/api.js`, `web/src/styles.css`, `shared/review.js`, `tests/review.test.js`, `web/src/phone/ItemRow.test.jsx`, `web/src/phone/App.test.jsx`

**Interfaces:**
- Consumes: `POST /api/extract`, `GET /api/health`, `@shared/crypto` (Task 6), relay at `/relay?role=phone`, `@shared/flags` (`safetyFlags`, Task 4).
- Produces from `shared/review.js` (pure, testable in Node): `formatItemText(kind: 'diagnosis'|'medication'|'allergy'|'followup'|'freetext', item: Item): string`, `initialSelection(patient: Patient): string[]` (ids of items pre-ticked: everything with `confidence >= 0.7`; lower-confidence items start unticked and are marked "low confidence"), `confirmedPayload(patients: Patient[], selected: Record<string,string[]>, flagsByPatient): {patients:Patient[], confirmedIds:Record<string,string[]>, flags:Flag[]}`.
- Copy line formats (exact, placeholder until the other app's format is known): medication `Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)` (strength, schedule and change parts omitted when absent; for stopped/paused/temporary/new the status word is appended in parentheses, e.g. `Metformin (stopped)`); diagnosis `<text> (suspected)` / `(resolved)` / `(history)` / `(excluded)`, nothing appended for plain confirmed-active; allergy `Allergy: <text>`; follow-up `Follow-up: <text>`; free text `Note: <text>`.
- `web/src/lib/clipboard.js`: `copyText(text: string): Promise<boolean>` tries `navigator.clipboard.writeText`, falls back to a hidden textarea plus `document.execCommand('copy')`, resolves false on failure. `web/src/lib/api.js`: `fetchHealth(): Promise<{ok:boolean,provider:string}>`, `extract(images: {mediaType,data}[]): Promise<{patients: Patient[], provider: string}>` (throws an `Error` with the server's message on non-200). `web/src/lib/resizeImage.js`: `resizeImage(file: File, maxPx = 2000, quality = 0.85): Promise<{mediaType:'image/jpeg', data:string /* base64 */, previewUrl:string}>` via canvas.
- `usePairing(): {session: string|null, key: string|null, paired: boolean, forget(): void}` reads `s` from `location.search` and `k` from `location.hash`; `forget()` clears both from state and removes them from the URL with `history.replaceState`.
- Components: `ItemRow({kind, item, checked, onToggle, onShowScan})` renders the tick box, a Copy button (shows "Copied" for 1.5 s, or "Copy failed, select and copy manually" when `copyText` resolves false), status chips, a low-confidence marker and a "show on scan" button. `PatientCard({patient, selectedIds, onToggle, flags, onShowScan})`. `ScanViewer({page, bbox, onClose})` shows the page image with the box drawn over it. `App` holds one state machine `capture | reading | review | sent | error` and the selected ids per patient.
- Page flow: the header shows "Reading documents with: <provider>" from `fetchHealth`. Without a pairing, the send action is hidden and a small note says "Not paired with a PC. You can still copy items." Step 1: choose or take photos (multiple, shown as thumbnails, resized on the device). Step 2: "Read documents" calls `extract` and shows a spinner. Step 3: one card per patient (name, DOB; patients with different DOB are separate cards), sections Diagnoses / Medications / Allergies / Follow-ups / Other, safety flags in a "Please check" box above the lists. Copying works at any time, even before confirming; no copy-section or copy-all for now. Step 4: "Confirm and send to PC" (shown only when paired) encrypts `confirmedPayload` with `@shared/crypto` and sends it over the relay, then clears images, results, selection and the key from state, calls `forget()`, and shows "Sent. Nothing is stored on this phone."

- [ ] **Step 1: Write failing tests.** `tests/review.test.js` (node): `formatItemText('medication', …)` for Apixaban 2.5 mg 1-0-1-0 changed from 5 mg equals `Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)`; a medication with only `substance` yields just the substance (no `undefined`, `null` or trailing comma); Metformin stopped yields `Metformin (stopped)`; a suspected diagnosis yields `<text> (suspected)`; items with confidence 0.95 are pre-ticked and 0.4 are not; `confirmedPayload` includes only selected ids and carries flags; a patient with nothing selected yields an empty id list (not undefined). `ItemRow.test.jsx` (Vitest + Testing Library): clicking Copy on a stopped Metformin calls the clipboard with `Metformin (stopped)` and shows "Copied"; when the clipboard rejects and the fallback fails it shows "Copy failed, select and copy manually"; clicking the tick box calls `onToggle` with the item id; a 0.4-confidence item shows the low-confidence marker. `App.test.jsx` with `api.js` mocked to return the demo fixture and no pairing params in the URL: after "Read documents" the Brunnhuber and Sedlmair cards render separately, the "Not paired with a PC" note is visible, no "Confirm and send to PC" button exists, and copy still works.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `review.js`, the lib files, the hook, the components and styles (large touch targets, mobile-first, English UI with German source text left as-is).
- [ ] **Step 4:** Run `npm test`. Expected: PASS. Run `npm run build`, start the server in demo mode, open `/phone.html` and `/phone.html?s=test#k=test` and confirm no console errors.
- [ ] **Step 5:** Commit `feat: phone page`.

### Task 9: PC page (React), HTTPS, end-to-end check

**Files:**
- Modify: `web/src/pc/main.jsx`, `server/index.js` (HTTPS when `certs/key.pem` and `certs/cert.pem` exist), `server/app.js`
- Create: `web/src/pc/App.jsx`, `PairingQr.jsx`, `ResultView.jsx`, `DiffPanel.jsx`, `usePcSession.js`, `web/src/pc/App.test.jsx`, `scripts/gen-cert.sh`, `tests/e2e.test.js`, `README.md`
- Add endpoints in `server/app.js`: `GET /api/qr?text=<url>` → PNG via `qrcode` (text must start with `http`, else 400); `GET /api/config` → `{publicUrl: string|null}` from the `PUBLIC_URL` env var.

**Interfaces:**
- Consumes: `generateKey`, `decryptJson` (`@shared/crypto`), relay (`role=pc`), `toFhirBundle` (`@shared/fhir`), `/mock-fhir`.
- Produces: `usePcSession(): {sessionId: string, phoneUrl: string, status: 'waiting'|'received'|'error', payload: ConfirmedPayload|null, error: string|null, rotate(): void}`. It generates a 24-character session id and a key, opens the PC relay socket, decrypts incoming frames, and closes the socket on unmount and on `rotate()`. `phoneUrl` is `<publicUrl or location.origin>/phone.html?s=<id>#k=<key>`.
- Components: `PairingQr` (QR image from `/api/qr` plus the URL text and a "Waiting for phone" status), `ResultView` (per patient the confirmed lists and flags), `DiffPanel` (record from `/mock-fhir/_dump` before, and what the bundle would add), `App` with a "Write to record" button that builds one bundle per patient via `toFhirBundle(patient, confirmedIds[patient.id], {scanId, confirmedAt})`, POSTs each to `/mock-fhir`, then refreshes the "after" panel, and a "New scan" button that calls `rotate()`. A decrypt failure shows "Could not decrypt, please rescan" and writes nothing.
- `gen-cert.sh`: `openssl req -x509` self-signed cert for `localhost` plus the LAN IP into `certs/`.
- `README.md`: a "Local model on a Mac" section for the teammate (serve a vision model such as Gemma 4 through any OpenAI-compatible server, e.g. Ollama or an MLX server, on the Mac; either run this Node server on the Mac with `EXTRACT_PROVIDER=openai-compatible`, `OPENAI_COMPAT_BASE_URL=http://localhost:11434/v1` and `OPENAI_COMPAT_MODEL=<model>`, or point a server elsewhere at the Mac's LAN address; expect slower responses, so keep `EXTRACT_TIMEOUT_MS` high; the exact server flags and model names are for the teammate to confirm, they are not verified here), and a note that testing starts on Azure and the local provider is validated later with the same sample pages; the two hand-off paths (copy into the hospital's sync app vs the PC page for hospitals without it), the Universal Clipboard caveat, run steps (`npm run build` then `npm start`; `npm run dev:server` plus `npm run dev:web` for development, demo mode vs Azure settings, HTTPS cert for iPhone, `PUBLIC_URL`), the privacy caveat (real patient data needs an EU zero-retention deployment and DPO approval; this demo is for fake data only), and the not-implemented stretch list.

- [ ] **Step 1: Write failing tests.** `tests/e2e.test.js` (node, demo mode): start the server; open a PC ws and a phone ws on one session; generate a key; POST `/api/extract` with one dummy 1x1 JPEG; take the two demo patients, build `confirmedPayload` selecting all items, encrypt, send via phone ws; PC ws receives and decrypts; POST each `toFhirBundle` to `/mock-fhir`; `GET /mock-fhir/MedicationStatement` contains Apixaban with a note containing `2.5 mg`; `GET /mock-fhir/Condition` contains the Hyperkaliämie condition as `resolved`. A second case sends with the wrong key and asserts decrypt rejects and `_dump` stays empty. `GET /api/qr?text=javascript:alert(1)` → 400; `GET /api/config` returns `{publicUrl:null}` when unset. `web/src/pc/App.test.jsx` (Vitest) with a fake `WebSocket` class: a payload encrypted with the page's own key renders both patients; a payload encrypted with a different key shows "Could not decrypt, please rescan" and no request to `/mock-fhir` is made; unmounting the component closes the socket; "New scan" changes the session id and closes the old socket.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the hook, components, endpoints, HTTPS startup and `gen-cert.sh`; write `README.md`.
- [ ] **Step 4:** Run `npm test`. Expected: all tests PASS.
- [ ] **Step 5:** Run `npm run build` and `npm start`, open `https://localhost:3000/pc.html` (after `scripts/gen-cert.sh`), open the printed phone URL in a second tab, run the demo-mode flow end to end, and confirm the PC shows both patients unmerged, the allergy-conflict flag, and the before/after diff after "Write to record". Report anything that does not work rather than claiming success.
- [ ] **Step 6:** Commit `feat: pc page, https, e2e`.

---

## Stage 2: Keyboard module (optional, built on a Mac)

Task 10 is plain web code and is tested here. Tasks 11-12 are Swift: write the files here, and a teammate with a Mac and Xcode creates the project, builds, runs the XCTest cases and checks the on-device behavior. Verification steps for those tasks name what the teammate runs; mark them in the ledger as "written, not compiled here" until the teammate reports back.

**Shared contract (used by Tasks 10-12):**
- Bridge message posted by the web app to the native handler named `keyboardBridge`: `{type:'set', items: KeyboardItem[], expiresAt: string (ISO-8601 UTC)}` or `{type:'clear'}`.
- `KeyboardItem = {id: string, kind: 'diagnosis'|'medication'|'allergy'|'followup'|'freetext', label: string, text: string}`. `label` is a short chip title (substance or diagnosis name, at most 40 characters); `text` is the `formatItemText` output. No patient name or DOB is ever included.
- App Group id: `group.com.example.paper2pc` (teammate replaces `com.example` with their bundle prefix in one constant). Shared file: `keyboard-items.json` in the App Group container, file protection `complete`.

### Task 10: Web bridge and "Send to keyboard" button

**Files:**
- Create: `shared/bridge.js`, `tests/bridge.test.js`, `web/src/phone/KeyboardActions.jsx`, `web/src/phone/KeyboardActions.test.jsx`
- Modify: `shared/review.js` (add `toKeyboardItems`), `web/src/phone/PatientCard.jsx`, `web/src/phone/App.jsx`

**Interfaces:**
- Consumes: `formatItemText(kind, item)`, `initialSelection` (Task 8).
- Produces from `review.js`: `toKeyboardItems(patient: Patient, selectedIds: string[]): KeyboardItem[]` (selected items only, `label` truncated to 40 characters with an ellipsis, `text` from `formatItemText`).
- Produces from `bridge.js`: `isNative(): boolean` (true only if `globalThis.webkit?.messageHandlers?.keyboardBridge` exists), `sendToKeyboard(items: KeyboardItem[], ttlSec?: number /* default 900 */): boolean`, `clearKeyboard(): boolean`; both return false (and do nothing) when not native; never throw.
- `KeyboardActions({patient, selectedIds}: Props): JSX.Element|null` renders nothing unless `isNative()`; otherwise "Send selected to keyboard" and "Clear keyboard" buttons and the hint "Switch to the Paper-to-PC keyboard in any app and tap an item." `PatientCard` renders it. After the doctor finishes (the "Sent" screen or a "New scan" action) `App` calls `clearKeyboard()`.

- [ ] **Step 1: Write failing tests.** `tests/bridge.test.js` with a fake `globalThis.webkit.messageHandlers.keyboardBridge.postMessage` recorder: `isNative()` false without the fake and true with it; `sendToKeyboard([{...}], 60)` posts `{type:'set', items, expiresAt}` where `expiresAt` is about 60 s ahead; default ttl gives about 900 s; `clearKeyboard()` posts `{type:'clear'}`; both return false and post nothing when not native; `postMessage` throwing yields false, not an exception. In `tests/review.test.js` add: `toKeyboardItems` returns only selected items, truncates a 100-character substance to 40 characters ending in an ellipsis, and contains no patient name. `KeyboardActions.test.jsx`: renders nothing without the fake bridge; with it, clicking "Send selected to keyboard" posts the selected items only; clicking "Clear keyboard" posts `{type:'clear'}`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `bridge.js`, `toKeyboardItems`, the component, and wire it into `PatientCard` and `App`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS (whole suite).
- [ ] **Step 5:** Commit `feat: web bridge for keyboard`.

### Task 11: Native iOS shell and shared store (Swift)

**Files:**
- Create: `ios/README.md`, `ios/Shared/SharedStore.swift`, `ios/App/KeyboardBridge.swift`, `ios/App/WebViewController.swift`, `ios/Tests/SharedStoreTests.swift`

**Interfaces:**
- Consumes: the shared contract above.
- Produces: `struct KeyboardItem: Codable, Equatable { let id, kind, label, text: String }`; `final class SharedStore { init(containerURL: URL, now: @escaping () -> Date = Date.init); func save(_ items: [KeyboardItem], expiresAt: Date) throws; func load() -> [KeyboardItem]; func clear() }` where `load()` returns `[]` and deletes the file when `expiresAt` has passed or the file is unreadable; `final class KeyboardBridge: NSObject, WKScriptMessageHandler` registered under the name `keyboardBridge`, which decodes the message, rejects a malformed message or more than 200 items or any `text` over 2000 characters (ignores it, no crash), and calls `save`/`clear`. `WebViewController` loads the web app URL from an `AppConfig.startURL` constant (the server's HTTPS address) in a `WKWebView` with the bridge installed and allows camera input.
- `ios/README.md` (for the teammate): create an Xcode iOS app project "PaperToPC" in `ios/`, add the files, set the App Group capability on the app and keyboard targets, add `NSCameraUsageDescription` ("Used to photograph paper documents"), set `AppConfig.startURL`, trust the dev cert on the phone, build to a device.

- [ ] **Step 1: Write failing tests** in `ios/Tests/SharedStoreTests.swift` (XCTest, run by the teammate with Cmd-U, or `swift test` if a Swift toolchain is available): save then load returns the same items; load after `expiresAt` returns `[]` and the file is gone; load of a corrupted file returns `[]`; `clear()` removes the file; with an injected `now` closure the boundary at exactly `expiresAt` counts as expired.
- [ ] **Step 2:** Teammate (or `swift test` where available) runs the tests. Expected: FAIL (types missing). If no Swift toolchain exists here, ledger "Task 11: written, not compiled here".
- [ ] **Step 3:** Implement `SharedStore` (JSON `{expiresAt, items}`, atomic write, file protection `complete`), `KeyboardBridge`, `WebViewController`, and write `ios/README.md`.
- [ ] **Step 4:** Teammate runs the tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat: ios shell and shared store`.

### Task 12: Keyboard extension (Swift)

**Files:**
- Create: `ios/Keyboard/KeyboardViewController.swift`, `ios/Keyboard/Info.plist.notes.md`, `ios/Keyboard/ItemGrouping.swift`, `ios/Tests/ItemGroupingTests.swift`

**Interfaces:**
- Consumes: `SharedStore`, `KeyboardItem` (Task 11); App Group id from the shared contract.
- Produces: `func groupItems(_ items: [KeyboardItem]) -> [(kind: String, items: [KeyboardItem])]` (fixed section order diagnosis, medication, allergy, followup, freetext; empty sections omitted; original order kept inside a section); `final class KeyboardViewController: UIInputViewController` showing a section selector, a scrolling list of chips (`label`), and a globe key (`needsInputModeSwitchKey` respected). Tapping a chip calls `textDocumentProxy.insertText(item.text)`. It reloads from `SharedStore.load()` in `viewWillAppear`. When the list is empty or expired it shows "No items. Open Paper-to-PC and tap Send to keyboard." `RequestsOpenAccess` is false.
- `Info.plist.notes.md` records the extension's required plist keys (`NSExtensionPointIdentifier` = `com.apple.keyboard-service`, `PrimaryLanguage`, `IsASCIICapable` false, `RequestsOpenAccess` false) and the App Group setup.

- [ ] **Step 1: Write failing tests** in `ios/Tests/ItemGroupingTests.swift`: mixed items come back in the fixed section order; empty sections are omitted; order within a section is preserved; an unknown `kind` is grouped under a final "other" section rather than dropped.
- [ ] **Step 2:** Teammate (or `swift test`) runs them. Expected: FAIL.
- [ ] **Step 3:** Implement `ItemGrouping.swift` and `KeyboardViewController.swift` (UIKit, programmatic layout, no storyboards).
- [ ] **Step 4:** Teammate runs the tests. Expected: PASS. On a real iPhone: enable the keyboard in Settings, send items from the web app inside the shell, open Notes, switch keyboards, tap a chip, and confirm the text is inserted; wait past expiry (or tap Clear keyboard) and confirm the chips disappear; confirm it works with Full Access off. Report results; record any failure as a ruling.
- [ ] **Step 5:** Commit `feat: keyboard extension`.

---

## Stage 3: Continuous scanning with background extraction (approach C)

Decided with the user: a live camera mode that auto-captures pages one after another, extracts in the
background in small batches while the doctor keeps scanning, and after **10 seconds with no new page**
asks "Finished scanning?" (Done / Keep scanning). Where the iOS shell exists, Apple's native document
scanner (VisionKit) can feed the same pipeline; plain browsers use the web scanner. Motivated by the
20-photo sample run: one request with 20 images silently returned an empty record for one patient and
labeled one page off by one, so extraction now runs in batches of at most 3 pages with explicit page
labels and a client-side merge.

**Constraints for Stage 3**
- Photos leave the phone for extraction as soon as a batch of 3 is full (before the doctor presses Done). The scan screen must say so; pages already sent cannot be recalled, and only unsent pages can be removed.
- The camera needs HTTPS or localhost (already required). Camera frames and photos stay in memory; nothing is written to storage.
- Auto-capture thresholds are starting values to tune on a real iPhone: stable for 900 ms, new page when the 32x32 greyscale thumbnail differs from the last capture by a mean absolute difference of at least 12, sharp enough, not blank. A manual Capture button always works.
- Native scanner code (Swift) is written but cannot be compiled on this machine, like Stage 2.

### Task 13: Batch-safe extraction (server) and empty-patient flag

**Files:**
- Modify: `server/app.js`, `server/extract.js`, `server/providers/chatCompletions.js`, `shared/flags.js`
- Test: `tests/extract.test.js`, `tests/providers.test.js`, `tests/flags.test.js`

**Interfaces:**
- `POST /api/extract` body gains optional `pageOffset` (integer 0..1000, default 0; otherwise 400). `extractDocuments(images, provider, {pageOffset = 0} = {})` adds `pageOffset` to every `source.page` and every `documents[].page` in the result, so batches report global page numbers.
- `chatCompletionsExtract` precedes each image with a text part `Page <n>:` (n starting at 1) so the model's page index matches the image order.
- `safetyFlags(patient)` adds `{id:'nothing-extracted', severity:'check', message:'Nothing was extracted for <name>, please check the scan.', itemIds:[]}` when every list (diagnoses, medications, allergies, followups, freetext) is empty.

- [ ] **Step 1: Write failing tests.** extract: with `pageOffset: 3` a fake provider's page 1 item becomes page 4 and `documents[].page` shifts too; endpoint rejects `pageOffset: -1`, `1.5` and `'x'` with 400 and accepts omission. providers: the request body's user content has a text part `Page 1:` immediately before the first image and `Page 2:` before the second. flags: an empty patient yields exactly the `nothing-extracted` flag mentioning the name; a patient with only a free-text item does not.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: batch-safe extraction`.

### Task 14: Client merge and background extraction queue

**Files:**
- Create: `shared/merge.js`, `web/src/lib/extractionQueue.js`, `tests/merge.test.js`, `web/src/lib/extractionQueue.test.js`

**Interfaces:**
- `mergeBatches(results: {patients: Patient[]}[]): Patient[]` concatenates all patients, merges with `groupPatients`, and renumbers patient ids `p1, p2, ...`.
- `class ExtractionQueue` (`web/src/lib/extractionQueue.js`): `constructor({extract, batchSize = 3, concurrency = 2})` where `extract(images, {pageOffset}) => Promise<{patients, provider}>`; `add(page)` appends `{mediaType,data}` and starts a batch whenever `batchSize` pages are unsent; `flush()` sends any remaining pages as a final batch; `state()` returns `{added, sent, batches:[{offset,size,status:'pending'|'running'|'done'|'failed',error?}]}`; `unsentCount()`; `removeUnsent(index)`; `retryFailed()`; `result(): Promise<{patients: Patient[], provider: string}>` resolves after all batches finished (call after `flush()`) via `mergeBatches`, and rejects with the first batch error when any batch is still failed; `onChange(listener)` returns an unsubscribe function.

- [ ] **Step 1: Write failing tests.** merge: two batches with the same patient (name+dob) merge into one with unique item ids and ids `p1`..; different dob stays separate. queue (fake extract recording calls): seven pages added give batches of 3, 3 and (after `flush()`) 1 with offsets 0, 3, 6; concurrency never exceeds 2; `removeUnsent` removes only unsent pages and refuses sent ones; a failing batch shows `failed`, `result()` rejects, `retryFailed()` re-runs it and `result()` then resolves with merged patients; `onChange` fires on state changes and the unsubscribe stops it.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: extraction queue and merge`.

### Task 15: Scan detection state machine

**Files:**
- Create: `shared/scanDetect.js`, `tests/scanDetect.test.js`

**Interfaces:**
- `meanAbsDiff(a: Uint8Array, b: Uint8Array): number`, `sharpness(grey: Uint8Array, width: number, height: number): number` (variance of a 4-neighbour Laplacian), `contrast(grey: Uint8Array): number` (standard deviation).
- `class ScanDetector` with options `{stableMs = 900, motionThreshold = 6, newPageThreshold = 12, minSharpness = 40, minContrast = 20, idleMs = 10000}`: `feed(frame: {t: number, grey: Uint8Array, width: number, height: number}): {event: 'capture'|'idle'|null}`; `markCaptured(frame)` (also used for manual captures); `reset()`. Rules: a frame is stable when its diff to the previous frame is below `motionThreshold`; it triggers `capture` once it has been stable for `stableMs`, is sharp, has contrast, and differs from the last captured thumbnail by at least `newPageThreshold` (always true before the first capture); after a capture the same page never triggers again until it differs; `idle` fires once when at least one page was captured and `idleMs` passed since the last capture or since the idle dialog was dismissed (`dismissIdle(t)` restarts the timer); no `idle` before the first capture.

- [ ] **Step 1: Write failing tests** with synthetic grey frames (flat, noisy, and two clearly different patterned "pages"): a held page captures once after `stableMs`; moving frames never capture; a blurry or blank stable frame never captures; the same page held for a long time does not capture twice; swapping to a different page captures again after it is stable; `idle` fires 10 s after the last capture and only once until `dismissIdle`; no idle before any capture; `markCaptured` on a manual capture suppresses an immediate auto-capture of the same page.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement as pure code (no DOM).
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: scan detector`.

### Task 16: Live scan screen and phone flow integration

**Files:**
- Create: `web/src/lib/camera.js`, `web/src/phone/LiveScan.jsx`, `web/src/phone/LiveScan.test.jsx`
- Modify: `web/src/phone/App.jsx`, `web/src/phone/CaptureStep.jsx`, `web/src/phone/App.test.jsx`, `web/src/styles.css`

**Interfaces:**
- `createCamera(): Promise<Camera>` where `Camera = {video: HTMLVideoElement, grabFrame(): {t, grey, width, height}, capturePage(): Promise<{mediaType:'image/jpeg', data:string, previewUrl:string}>, stop(): void}`; uses `getUserMedia({video:{facingMode:'environment', width:{ideal:3840}, height:{ideal:2160}}})`, a 32x32 greyscale thumbnail for detection (plus a 160-wide copy for sharpness), and the same 2000 px / 0.85 JPEG output as `resizeImage`. Errors map to messages ("Camera permission denied", "No camera available", "The camera needs HTTPS").
- `LiveScan({createCamera = createCamera, queue, onDone, onCancel, now = Date.now})`: shows the live video, a counter ("3 pages, 2 sent for reading"), a thumbnail strip (each unsent page has a remove button; sent pages show a tick), a Capture button, a Done button, a flash on capture and a line "Photos are sent for reading as you scan." It polls `grabFrame()` every 150 ms into a `ScanDetector`; on `capture` it calls `capturePage()` and `queue.add(page)`; on `idle` it shows a dialog "Finished scanning?" with "Done" and "Keep scanning" (which calls `dismissIdle`); Done flushes the queue and calls `onDone()`; unmount stops the camera.
- `App` flow: step `capture` offers "Scan with camera" (opens `LiveScan`) and the existing file input; picked files also go through `queue.add`. After Done or "Read documents" the app calls `queue.flush()`, shows "Reading documents… batch x of y" from `queue.state()`, then `queue.result()` feeds the existing review step. A failed batch shows its error with a Retry button.

- [ ] **Step 1: Write failing tests.** LiveScan with a fake `createCamera` and fake timers: a stable frame sequence captures a page and adds it to a fake queue; 10 s later the dialog appears; "Keep scanning" hides it and it reappears after another 10 s; "Done" flushes the queue and calls `onDone`; manual Capture adds a page; unmounting calls `camera.stop()`; a rejected `createCamera` shows its message and a fallback hint to use the file picker. App: with the API mocked, adding 4 files results in two `extract` calls (3 pages, then 1 after Read documents) whose second call has `pageOffset` 3, and the review step shows the merged patients; a failed batch shows Retry and recovers.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement; `api.extract(images, {pageOffset})` sends `pageOffset`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. Then a manual check in desktop Chrome with a fake video device if available; report what could not be checked (real iPhone camera quality, thresholds).
- [ ] **Step 5:** Commit `feat: live scan with background extraction`.

### Task 17: Native scanner bridge (web side)

**Files:**
- Modify: `shared/bridge.js`, `web/src/phone/LiveScan.jsx` (or `CaptureStep.jsx`), `tests/bridge.test.js`, `web/src/phone/LiveScan.test.jsx`

**Interfaces:**
- `isNativeScanner(): boolean` (true when `globalThis.webkit?.messageHandlers?.documentScanner?.postMessage` is a function); `scanWithNativeScanner(): Promise<{mediaType:'image/jpeg', data:string}[]>` posts `{type:'scan', maxEdge: 2000}` and returns the handler's reply (a Promise on `WKScriptMessageHandlerWithReply`), validating that it is an array of at most 20 items with `mediaType==='image/jpeg'` and a non-empty `data` string; rejects with a readable error otherwise or when the user cancels (reply `[]` resolves to an empty array).
- UI: when `isNativeScanner()`, the scan screen offers "Scan with iPhone scanner"; returned pages get preview URLs and go through the same `queue.add`.

- [ ] **Step 1: Write failing tests** with a fake handler: not native without the handler; a valid reply is returned; a reply that is not an array, has more than 20 pages, or has a page without `data` rejects; a cancelled scan (`[]`) returns `[]`; the button renders only when native and feeds pages to the queue.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: native scanner bridge (web)`.

### Task 18: Native scanner (Swift, VisionKit)

**Files:**
- Create: `ios/App/DocumentScannerBridge.swift`, `ios/Shared/ScanGeometry.swift`, `ios/Tests/ScanGeometryTests.swift`
- Modify: `ios/App/WebViewController.swift`, `ios/Package.swift`, `ios/README.md`

**Interfaces:**
- `enum ScanGeometry { static func scaledSize(width: Int, height: Int, maxEdge: Int) -> (width: Int, height: Int) }` (never upscales, keeps aspect ratio, rounds to whole pixels).
- `final class DocumentScannerBridge: NSObject, WKScriptMessageHandlerWithReply, VNDocumentCameraViewControllerDelegate` registered as `documentScanner`: accepts `{type:'scan', maxEdge}` only from the main frame on the configured host, presents `VNDocumentCameraViewController`, and replies with an array of `{mediaType:'image/jpeg', data:<base64>}` (each page scaled with `ScanGeometry`, JPEG quality 0.85); an empty array when the user cancels; an error string when scanning is unsupported. Replies exactly once per request.

- [ ] **Step 1: Write failing tests** `ScanGeometryTests`: a 3072x4096 page with maxEdge 2000 gives 1500x2000; a smaller page is unchanged; a landscape page scales the width; zero or negative maxEdge is treated as unscaled.
- [ ] **Step 2:** Teammate (or `swift test`) runs them. Expected: FAIL. Not run here.
- [ ] **Step 3:** Implement; add `NSCameraUsageDescription` to the README setup; register the handler in `WebViewController`.
- [ ] **Step 4:** Teammate runs the tests and checks on a device: the scanner opens, multi-page scan returns pages, cancelling returns to the web page.
- [ ] **Step 5:** Commit `feat: native document scanner`.

---

## Self-Review

- **Coverage:** capture (T8), extraction with schema (T3), rules layer for schedules/status/grouping (T2), safety flags (T4), doctor review with source highlight and confidence (T8), QR-paired E2E relay (T6, T9), FHIR export with Provenance and before/after (T5, T7, T9). Stretch items are listed as out of scope. Stage 2 (tasks 10-12) adds the keyboard path. Provider choice A (switchable cloud / local / demo extraction) is covered by Task 3.
- **Types:** `Patient`, `Item`, `Flag`, `confirmedPayload`, `toFhirBundle(patient, confirmedIds, meta)` and `encryptJson/decryptJson` are defined once (T2, T4, T5, T6, T8) and reused with the same names in T9.
- **Stage 2 caveat:** tasks 11-12 cannot be compiled on this Linux machine; their tests run on the teammate's Mac, and the ledger must say "written, not compiled here" until they report back.
- **Shared modules:** flags, FHIR, crypto, rules, schema, review and bridge live in `shared/` so the phone page, PC page and server import the same code (resolves the earlier gap where browser pages needed server-folder modules).
- **Known gaps:** the extraction quality against the real 8 pages is untested because the sample pages are not in the repo (add them under `samples/` and compare to the Section 4 answer key before the pitch); no automated image cleanup; `PUBLIC_URL` must be set to the LAN address for a real phone.
