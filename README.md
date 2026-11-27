# Paper-to-PC (MVP)

Photograph paper medical letters on a phone, let a vision model extract diagnoses, medications and
allergies, review and confirm them, then either **copy items one by one** into another app or **send
them encrypted to a hospital PC** that writes them to a FHIR record.

> **Fake data only.** This is a hackathon demo. Real patient data needs an EU-hosted, zero-retention
> deployment, a data processing agreement, a data protection impact assessment and sign-off from the
> hospital's data protection officer. Nothing here has been reviewed for medical-device or AI Act status.

> **No login.** The server has no authentication. Anyone who can reach its port can call `/api/extract`
> (which spends your Azure quota) and read the mock record at `/mock-fhir/_dump`. Run it only on a trusted
> network for the demo. Add authentication before any real use.

## Changing the brand colour

The whole Material 3 theme (light and dark) comes from one seed colour, currently Google blue `#4285f4`.
Edit `SEED` in `scripts/gen-theme.mjs`, then run `npm run gen:brand`. That regenerates
`web/src/theme.css`, the app icons, and the colours in the manifest and the browser `theme-color` tags.
It needs Python 3 with Pillow for the icons. A test fails if the manifest or icons drift from the theme.

## Languages (English and German)

The phone app and the PC page are available in English and German. The default follows the system: German
when the phone's or browser's first supported language is German, otherwise English. A single small text
in the top bar (**EN** or **DE**) shows the language in use (also when it came from the system); tapping it
switches to the other language immediately and is remembered on that device (the only thing stored; no patient data). To follow the
system again, clear the site's data in the browser. The copied report and item text follow the chosen language
too. Texts live in `shared/i18n/en.js` and `shared/i18n/de.js`; a test fails if a key or placeholder exists
in only one of them. The German texts were written without a native-speaker review: please have one checked
before clinical use. Not translated: the model's extracted wording (it stays as written in the document), and
server error messages (for example the 20-photo limit).

## Starting the phone app without a PC

The phone app has two tabs at the bottom, and they are independent:

- **Scan** opens on a home screen with **New scan** (live camera), **Choose photos** (the phone's photo picker), and the iPhone
  scanner when available. Scan, review and copy items without any PC. Your scan survives switching tabs.
  **New scan** (top of the review screen, with a confirmation) clears the screen and starts over.
- **PC** is where you pair with the hospital PC: scan the QR code shown on the PC page with the app's own
  camera, or paste its link ("Copy link" on the PC page). The tab shows whether you are paired and has a
  Disconnect button. **Pair with a PC** on the review screen jumps to this tab and returns to your results
  when pairing succeeds.

The tab bar is a floating rounded bar. The live camera is full screen (tab bar and app title hidden; the close, tips and page-count buttons float on the camera; the page strip with Capture and Done sit in a solid bottom panel; tips behind an info button) with the pages in a single row directly above the **Capture** and **Done** buttons, which float at the
bottom. The row scrolls sideways. On the other screens the main action
(**Read documents**, **Confirm and send to PC**) floats above the tab bar. Only a link from the same server is
accepted for pairing, and the key is kept in memory only.

To install it like an app on the iPhone: open the page in Safari, Share > Add to Home Screen. It then
opens full screen, straight into the Scan tab.

## Reconciliation across documents (medications, diagnoses, follow-ups, allergies)

A stack often holds several medication lists written at different times: an old stay, a fax, an ER form,
the latest discharge letter, and a printed plan that may be outdated. After reading, medicines are
grouped (same name after lowercasing and removing accents and spaces, plus a small brand-name table, so
Xarelto and Rivaroxaban match; there is no fuzzy matching, so different drugs never merge). Then:

- The newest **discharge letter or doctor's report** entry is the current one. A later-dated **plan, ER
  form or fax does not override it**.
- The other entries are kept but marked **outdated**, unticked, and collapsed under "Earlier or outdated
  entries". Entries only in an ER form, fax or plan dated *before* the latest discharge letter are marked
  outdated too ("older than the 30.10.2026 ...").
- If a later-dated document disagrees with the current entry (dose, schedule or stopped/active), a
  **please-check** note shows both ("the 03.11.2026 medication plan lists 5 mg, but the discharge letter
  says 2,5 mg").
- Outdated entries no longer trigger the Ramipril/Sacubitril or NSAID warnings.

On the sample stack for Brunnhuber this turns 37 medication entries into the 10 current ones in the brief
and flags the four places where the outdated 03.11 plan disagrees (`fixtures/brunnhuber-merged.json` is a
regression test for it).

**Diagnoses** use the same current/outdated logic, matched by a table of common conditions (heart failure,
atrial fibrillation, kidney disease, diabetes, hypertension, colon cancer, ...). Specific rules come first, so
acute kidney injury never merges with chronic kidney disease, nor pulmonary with arterial hypertension.
A condition that is not in the table is only merged when its wording is identical, so unknown conditions
simply stay as separate lines. A diagnosis that appears only in an older document is **never** hidden (a
GP's problem list may be the only record of a chronic condition). A line repeated in the same document is
labelled "Repeated" rather than "Outdated". The table is `CONDITION_RULES` in `shared/reconcile.js`.

**Follow-ups** are tasks with a time. An older line is marked as done/outdated when a newer discharge
letter or report covers all of its tasks (same recognised task, for example "Kreatinin und Kalium"), when
its due date (from "in 6 Wochen" or an explicit date; the latest date in the line) fell before the newest
letter, or when it comes from an ER form, fax or plan older than that letter. Conditional lines ("bei
Zunahme ... ") are never aged out. Sample results: Brunnhuber 34 diagnoses -> 12 conditions and 12
follow-ups -> 5; Kowalski 21 -> 15 diagnoses and 10 -> 7 follow-ups.

**Allergies** get the most conservative treatment, because an allergy must never be hidden by mistake:

- The same allergen written differently in several documents ("Jodhaltige Kontrastmittel", "KM
  (Urtikaria 2019)", "Kontrastmittel (jodhaltig)") is grouped, and the entry from the newest discharge letter
  or report is the current one. A status prefix such as "NEU:" and suffixes such as "-Unverträglichkeit" are
  ignored, and unrelated allergies never share a name.
- An allergy is **never aged out**: if the newest letter is silent about an allergy documented earlier, it
  stays current.
- A **"keine bekannt"** statement never cancels a documented allergy. If any documented allergy is older, the
  same date or undated, the statement stays visible but is **not pre-ticked** and is marked "Contradicts
  documented allergy: ...", and the "documents disagree" warning stays. A copied report then lists the
  allergy, not both. If every documented allergy is *newer* than the statement, it is marked outdated.

Not reconciled yet: a medicine that a later plan lists but the discharge letter does not. Details nested inside another line (for example the
kidney stage inside an acute kidney injury line) are not pulled out.

## Copying

- **Copy** on an item copies that one line.
- **Copy section** copies every *ticked* item of that section, one per line (same format as the item copy).
- **Copy report** copies the whole report for that patient: a header with the patient's name and birth
  date, then Diagnoses, Medications, Allergies, Follow-ups and Other as bullet lists (ticked items only),
  and the "Please check" notes at the end.

Unlike the single-item copy, the report includes the patient's name and birth date on purpose, so a pasted
report is never anonymous. Remember that iOS Universal Clipboard can mirror copied text to other Apple
devices on the same iCloud account.

## When a scan mixes patients

Most scans are about one patient. If the model finds more than one, the review screen shows a red
warning ("Pages from more than one patient"). The patient with the most pages is treated as the likely
target, and pages that look like another patient are outlined **red** in the page strip (pages that
produced nothing are **amber**). Sending stays blocked until the doctor chooses **Only <patient>**,
**Include everyone**, or **Scan other pages** (which returns to the thumbnails, where a red page can be
excluded and new pages added). An excluded page's data is dropped from the results; the photo was
already read and cannot be unread, so excluding is about the record, not about privacy.

This depends on the model reporting the right page for each item, so treat the red marking as a prompt to
look, not a verdict.

## Two ways to hand data on

1. **Copy per item** (phone page): every item has a Copy button; paste it into the hospital's separate
   iPhone app, which syncs to the PC itself. Works without any PC page.
   *Heads up:* iOS Universal Clipboard can mirror copied text to other Apple devices on the same iCloud
   account. The copy text contains no patient name or date of birth, but it is still health data.
2. **PC page** (for hospitals without that app): the PC shows a QR code; the phone scans it, the doctor
   confirms items, and only the confirmed items travel, encrypted in the browser (AES-GCM). The key is in
   the URL `#fragment` and never reaches the server. The relay forwards ciphertext and keeps nothing.

Follow-ups, free-text items and "keine bekannt" allergy statements are shown on the PC page as
**not written to the record** (the four FHIR resources in the brief do not cover them).

## Run it

```bash
npm install
npm run build          # builds the React pages into dist/
npm start              # http://localhost:3000  (demo mode: no model needed)
```

Open `http://localhost:3000/pc.html` on the PC. Without a model configured the server runs in **demo
mode** and returns the answer key from `fixtures/demo-extraction.json` for any photo.

Development: `npm run dev:server` and `npm run dev:web` (Vite proxies `/api`, `/relay`, `/mock-fhir`).
Tests: `npm test` (Node tests for server and shared code, Vitest for the React components).

### A real iPhone needs HTTPS (camera and encryption)

```bash
./scripts/gen-cert.sh                      # self-signed cert for localhost + LAN IP into certs/
PUBLIC_URL=https://<your-LAN-IP>:3000 npm start
```

Trust the certificate on the phone (Settings > General > About > Certificate Trust Settings), then
scan the QR code shown on `https://<your-LAN-IP>:3000/pc.html`.

## Extraction providers (one per deployment)

Chosen with `EXTRACT_PROVIDER` (`azure`, `openai-compatible`, `demo`). Default: `azure` when
`AZURE_OPENAI_API_KEY` is set, otherwise `demo`. There is **no automatic fallback**: if the chosen
provider fails you get an error, and data never silently goes elsewhere. The server prints the active
provider when it starts and `/api/health` reports it; the phone page does not show it, except for a red
warning when the demo provider is active.

### Azure OpenAI (EU)

```bash
export AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com
export AZURE_OPENAI_DEPLOYMENT=<deployment name>
export AZURE_OPENAI_API_KEY=...
export AZURE_OPENAI_API_VERSION=2024-10-21   # default; verify against current Azure docs
```

The code cannot check where your data is processed. In Azure you must:
- create the resource in an **EU region** (for example Sweden Central or West Europe);
- deploy the model as **Data Zone Standard (EU)**;
- apply to Microsoft for **modified abuse monitoring / zero data retention**. Reportedly this is
  approval-based, not a switch. Confirm with Microsoft, in writing, whether it covers image inputs.

The server logs the endpoint host at startup (never the key).

### Local model on a Mac (for the teammate)

Serve a vision model (for example a Gemma 4 build) through any OpenAI-compatible server such as Ollama
or an MLX server. Then either run this server on the Mac, or point a server elsewhere at the Mac:

```bash
export EXTRACT_PROVIDER=openai-compatible
export OPENAI_COMPAT_BASE_URL=http://localhost:11434/v1
export OPENAI_COMPAT_MODEL=<model name>
export EXTRACT_TIMEOUT_MS=300000     # local models are slow
```

Exact server flags and model names are for you to confirm; they are not verified here. Testing starts on
Azure; validate the local provider later with the same sample pages and the answer key in the brief.

## What is not built

On-device de-identification, ICD-10-GM retrieval, ATC mapping, decoding the 2D medication-plan code,
image deskew and shadow removal, and the iOS keyboard (Stage 2 in the plan).
