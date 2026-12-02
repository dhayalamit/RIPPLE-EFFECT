# RIPPLE — Decision Intelligence & Impact Management Platform (INNOVEDAM 2026, PS-02)

> **One decision. Every consequence. The right action.**

RIPPLE identifies downstream operational consequences of business decisions across interconnected teams, routes targeted and clearance-redacted notifications only to affected owners, and supports full accountability and reversals without broadcasting noise.

---

## Quick Start

### 1. Run Locally (Backend + Frontend)
```bash
# Terminal 1: Backend API (port 3001)
cd server
npm install
npm start

# Terminal 2: Frontend Dashboard (port 5173)
cd client
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 2. Run Automated Golden & Edge-Case Tests
```bash
cd server
npm test
```

### 3. Standalone Frontend Deployment (Vercel)
The `client/` app includes a bundled browser-side fallback of the exact R1–R5 Impact Engine (`client/src/engine/browserApi.js`) so it works standalone on Vercel without requiring a separate backend server (or connects to `VITE_API_URL` if configured).

---

## Architecture & Data Flow

1. **Dataset Intake (`data/*.csv`)**: Loads `employees.csv` (30), `work_items.csv` (120), `dependencies.csv` (132), `decisions.csv` (60), and `rules.csv` (5).
2. **Deterministic Impact Engine (`server/engine/impactEngine.js`)**:
   - Processes decisions in `(timestamp, decision_id)` order.
   - Applies **R1** (Draft gate), **R5** (Reversal reusing prior scope), **R2** (BFS `prerequisite -> dependent` with cycle-safe `visited` set), **R3** (distinct `Open` owners; traverse `Closed` without notifying), and **R4** (server-side redaction for `Internal` clearance on `Confidential` decisions).
3. **Interactive UI (`client/src/`)**:
   - **Overview**: KPIs, Notification Efficiency (`86.4%` noise reduction vs naive broadcast), and Rules R1–R5.
   - **Create Decision**: Intake form + Dry-Run Impact Preview.
   - **Impact & Graph**: Explainable BFS dependency graph + side-by-side R4 redaction inspector.
   - **My Actions**: Employee persona switcher (`E001`–`E030`), `"Why am I receiving this?"` path explanations, acknowledgements, and action status tracking.
   - **Decision History**: Filterable log with one-click Approve Draft & Reverse Decision.
   - **Jury Test Bench**: Sequential CSV/JSON evaluation, Jury CSV export, and live Precision/Recall/F1 scoring against an answer key.

---

## Rules & Assumptions (R1–R5)

- **R1**: Only `Approved` decisions trigger actions. `Draft` decisions return `IGNORED_DRAFT` with 0 notifications.
- **R2**: BFS from `root_work_id` along `prerequisite_work_id -> dependent_work_id` transitively, including root. Visited set guarantees termination on cycles.
- **R3**: Recipients are the distinct `owner_id`s of affected `Open` work items. `Closed` items are traversed and listed in the affected set, but their owners are not notified for those closed items.
- **R4**: When `decision.visibility === 'Confidential'` and `recipient.clearance === 'Internal'`, `decision_text` is redacted and replaced with safe action context.
- **R5**: Reversals (`reverses_id`) reuse the referenced decision's stored affected work and recipient sets, mark prior actions `Withdrawn`, mark the prior decision `REVERSED`, and send withdrawal notices (respecting R4). Invalid/duplicate reversals return `NOOP_INVALID_REVERSAL`.
- **Decider assumption**: The decider is notified if they own an affected `Open` work item (consistent with R3).

---

## How to Run the Jury Test

1. Open the **Jury Test Bench** tab in the UI.
2. Paste the 12 unseen jury decisions (CSV or JSON).
3. Keep **"Include 60 baseline decisions"** checked if any unseen decision reverses `B001`–`B060`.
4. Click **Run Sequential Evaluation**, inspect the exact `affected_work_ids` and `recipient_ids`, and click **Download Jury CSV** (or paste an answer key CSV to compute live F1 scores).

---

## Evaluation Evidence

- **60 Practice Decisions**: `48 NOTIFIED`, `6 IGNORED_DRAFT`, `6 WITHDRAWN_PRIOR` (100% match with Section 5 worked examples `B001`, `B003`, `B008`, `B009`, `B010`, `B028`).
- **Notification Efficiency**: `221` targeted notifications sent vs `1,620` naive broadcasts (`54 approved × 30 employees`) = **86.4% noise reduction**.
- **Edge Cases Verified**: Cycle termination (`W004 -> W001`), unknown root (`ERROR_UNKNOWN_ROOT` / HTTP `422`), reversal of draft (`NOOP_INVALID_REVERSAL`), double reversal (`NOOP_INVALID_REVERSAL`), and idempotent re-runs.

---

## Limitations & Disclosure

- **Limitations**: Synthetic dataset and deterministic rules; single-tenant prototype with persona switcher instead of SSO; in-app notifications (no external email/Slack delivery).
- **Tech Stack**: Node.js, Express, React 18, Vite, Tailwind CSS, Lucide Icons.
