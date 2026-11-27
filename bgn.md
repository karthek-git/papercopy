# From Paper to PC — ELI5

Healthcare Hackathon Bayern 2026, Challenge #3 (TUM Venture Labs Healthcare & Klinikum rechts der Isar)

## The problem

A patient arrives with a **paper letter** from another hospital that says what was wrong with them and which medicines they should take. The doctor has to **read it and type everything into the computer by hand**. That takes time they'd rather spend with patients.

**The goal:** the doctor takes a photo of the paper with their iPhone. The app reads it, figures out what matters, tidies it up, and sends it to the computer, where the doctor checks it and approves it.

## The two hard rules

1. **Privacy.** This is medical data, and the law (GDPR) is strict about it. You can't just send it to any AI on the internet.
2. **Safe transfer from phone to computer.** Moving the data without anyone snooping is called "the real challenge".

## Why it's hard: the messy papers

The 8 sample pages are messy on purpose, like a test with tricks in it:

| Trick | Like this... |
|---|---|
| Two patients in one pile | Two kids' homework mixed together. Don't swap them. |
| Handwriting and checkboxes | The AI has to read doctor scribbles and see which boxes are ticked. |
| Crooked or dark photos | Straighten and clean them up first. |
| Crossed-out text | "Metformin" is crossed out, so the patient **stopped** taking it. Plain text-reading software would miss that. |
| Uncertain words | "V.a." means "suspected". It's not confirmed, so record the uncertainty. |
| Change words | "NEU" (new) or "Dosis reduziert" (dose lowered). Store what changed, not only the dose. |
| Schedule codes | "1-0-1-0" means 1 pill morning, none at noon, 1 in the evening, none at night. |
| Papers that disagree | One says "allergic to contrast dye" and another says "no allergies". Raise a flag. |
| Old info | A medication list printed *before* the hospital stay is out of date. |
| Old "urgent" problems | A bronchitis from 2019 isn't urgent anymore. Move it to history. |
| Random notes | "Some herbal thing for the prostate". Save it as a note for the doctor. |

## The solution: an assembly line

```
Photo → Clean up → Privacy filter → AI reads it → Standardize
      → Safety flags → Doctor checks → Secure send → PC record
```

1. **Capture.** Scan the pages in a web app. Straighten them, group them by patient, and don't save them to the camera roll.
2. **Privacy gate.** Either remove names and birthdates on the phone before anything goes online, or use an EU-hosted AI that keeps nothing and doesn't learn from your data.
3. **AI extraction.** An AI that can *see* images reads the page and fills in a fixed form (JSON). It also reports where on the page each fact came from, so the doctor can tap a fact and see the spot.
4. **Standardize.**
   - Diagnoses get official codes (ICD-10). The AI may only choose from a real list, so it can't make codes up.
   - Medicines get matched to real ingredient codes.
   - Plain rules (not AI) handle words like "V.a." and schedules like "1-0-1-0".
5. **Safety flags.** The app says "please check this" and never "do this". Example: the allergy is missing from the discharge letter. If it gave treatment advice, it could legally count as a **medical device**, which means heavy regulation.
6. **Doctor review.** The doctor sees tidy lists with labels like *suspected*, *changed* and *stopped*. Doubtful items are marked. **Nothing is saved until the doctor says yes.**
7. **Phone-to-PC transfer** works like WhatsApp Web:
   - The PC shows a QR code.
   - The phone scans it and shares an encryption key through the code.
   - The data travels locked, through a middleman server that can't read it and deletes it afterward.
   - The phone keeps nothing.
8. **Write to the record.** The data is exported in **FHIR**, the standard format hospital systems understand, with a note on where each fact came from.

## What "right" looks like

- **Walter Brunnhuber:** new meds, changed doses (Apixaban 5 → 2.5 mg), stopped meds, a resolved problem moved to history, and the allergy conflict flagged.
- **Anton Sedlmair:** a suspected UTI, a kidney stage that may have changed, a pacemaker missing from his list, and several medication changes.

## The hackathon plan

- **Must have (MVP):** phone web capture, a backend calling the AI, the review screen, the QR-paired PC page with encrypted relay, and FHIR export.
- **Nice to have:** on-device privacy filtering, ICD lookup, the safety flags, and reading the 2D barcode on German medication plans.
- **Prove it works:** hand-label the 8 pages and measure the accuracy.
- **Pitch order:** time saved, then privacy, then a live demo (the two-patient and allergy tricks), then honest limits (a doctor must always confirm).

## What this means for us

- A **web app (PWA)** rather than an Android app, since the doctors have iPhones.
- A **backend** that calls the vision AI with a strict schema.
- A **review UI** where the doctor checks and approves.
- A **QR-paired relay** and **FHIR export**.

Open decisions: the tech stack, which AI model and hosting satisfy the privacy rule, and how to get the 8 sample pages (they're not in this folder).

## Where the brief defines what to extract

The brief does **not** give a formal schema. It defines what the jury will test. The exact schema is up to us.

| What | Where in the PDF | How explicit |
|---|---|---|
| Overall target ("understand the letter, filter what matters, standardize it") | Section 1, "Target" | Vague, no fields named |
| Traps the system must handle | Section 2 table, "What the system must do" | Fairly explicit, the closest thing to a requirements list |
| Diagnoses and medications as the main content | Section 3, step 4 (Normalization) | Implicit |
| Extraction method (strict JSON schema, bounding boxes) | Section 3, step 3 | Says a schema is needed but doesn't define it |
| Review status vocabulary (Verdacht, ausgeschlossen, geändert, pausiert, abgesetzt, befristet) | Section 3, step 6 | Gives the status words |
| FHIR output resources (Condition, MedicationStatement, AllergyIntolerance, Provenance) | Section 3, step 8 | Defines the output types |
| One example medication item | Section 3, after step 8 | The only concrete schema fragment |
| Expected results per patient | Section 4 | The best "answer key" |
| Accuracy metrics (medication, dose, schedule, status, diagnosis certainty) | Section 5, Evaluation | Names what gets scored |

Patient name and date of birth, document type and date are only loosely grounded. Name and date of birth are the matching key for the two-patient trap. Follow-ups and allergies appear mainly in the Section 4 answer key. The safest schema design works backwards from Section 4 and Section 5.

## What to extract (general)

1. **Patient:** name and date of birth, used to match each page to the right person.
2. **Diagnoses:** name, ICD-10-GM code, certainty (confirmed, suspected, excluded, history), status (active or resolved), and changes (e.g. CKD stage 2 to 3).
3. **Medications:** substance, strength, schedule (morning / noon / evening / night), status (new, changed, unchanged, stopped, paused, temporary), change details (old to new), and handwritten overrides.
4. **Allergies and history:** allergies, and items missing from the list (e.g. a handwritten pacemaker).
5. **Follow-ups and extras:** follow-up tasks, and free-text items for the doctor to confirm.

Metadata on every item: source (page and bounding box), is-handwritten, and confidence (0 to 1).

Derived afterward, not extracted: safety flags ("please check", never treatment advice) and reconciliation of an outdated plan against the newer discharge letter.

## Glossary

### ICD-10-GM
- **ICD** is the International Classification of Diseases (WHO), a worldwide list where every disease has a code.
- **10** is the 10th revision. **GM** is "German Modification", the German edition, published by the BfArM and used for billing and records.
- Example: "kidney disease, stage 3" becomes a code like `N18.3`.
- In this project the model may only pick from retrieved candidates in the official catalog, and we validate that every code exists, so it can never invent one.
- Watch out: in the Brunnhuber follow-up ("ICD evaluation around 01/2027"), **ICD** means **implantable cardioverter-defibrillator**, a device in the chest. It is a follow-up task, not a code. Don't confuse the two.

### FHIR
- **Fast Healthcare Interoperability Resources** (pronounced "fire"), a standard for packaging and sharing health data between systems.
- Data is split into **resources** (small standard forms), usually JSON, linked to each other, and exchanged over a normal REST web API. **R4** is the 4th release, the most widely used.

| Resource | What it holds | Example |
|---|---|---|
| Condition | A diagnosis, with verification status (confirmed, provisional, refuted) and clinical status (active, resolved) | "Suspected UTI" is provisional and active. "Hyperkaliämie, behoben" is confirmed and resolved |
| MedicationStatement | A medicine with dose, schedule and status | Apixaban 2.5 mg, 1-0-1-0 |
| AllergyIntolerance | An allergy | Iodinated contrast agent |
| Provenance | Where the data came from | "Extracted from page 2 of this scan, confirmed by a doctor" |

- Status words map onto FHIR fields: "V.a." (suspected) becomes provisional, "behoben" (resolved) becomes resolved.
- Plan: bundle confirmed items into a FHIR bundle, send to a mock record or the public HAPI FHIR test server, and show a before/after diff.
- The public HAPI server is open to everyone, so only send fake test data there.

### HL7
- **Health Level Seven**, the organization (HL7 International) that publishes health data standards. FHIR is one of its standards.

| Standard | Era | What it is |
|---|---|---|
| HL7 v2 | 1980s to now | Pipe-delimited text messages. Still the most common in hospitals |
| HL7 v3 / CDA | 2000s | Heavy XML documents. Less popular |
| HL7 FHIR | 2010s to now | Modern web-style JSON resources over REST |

- The brief only asks for FHIR R4. A real hospital may still run HL7 v2 internally behind a gateway. If asked "does it support HL7?", the answer is "yes, via HL7 FHIR R4".
