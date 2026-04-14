# Reno Budget

Single-page dashboard for a Malaysian condo renovation (keys Q4 2026).

- **Source of truth:** a private Google Sheet (ID baked in [wrangler.toml](wrangler.toml))
- **Hosting:** Cloudflare Pages (static) + Pages Function (`/api/sheet`) that reads the Sheet via a Google service account
- **Frontend:** plain HTML/CSS/JS + Chart.js via CDN — no build step
- **AI:** "Ask Claude" buttons open claude.ai in a new tab with prompts pre-filled from the budget JSON

## Layout

```
reno-budget/
├── functions/api/sheet.js   # Cloudflare Pages Function (GET /api/sheet)
├── functions/api/health.js  # GET /api/health
├── public/                  # static site root
│   ├── index.html           # Dashboard
│   ├── items.html           # Items by category
│   ├── layout.html          # Floor plan + Claude Q&A link
│   ├── timeline.html        # Milestones + countdown
│   ├── css/style.css
│   ├── js/{api,dashboard,items}.js
│   └── img/floorplan-{1,2}.png   # save the chat attachments here
├── wrangler.toml
├── package.json
└── README.md
```

## One-time setup

### 1. Google service account (so the Pages Function can read the private Sheet)

1. Go to <https://console.cloud.google.com/> → create a project (or reuse one).
2. Enable the **Google Sheets API**.
3. **IAM & Admin → Service Accounts → Create** — give it a name like `reno-budget-reader`.
4. On the service account, **Keys → Add key → JSON** — download the JSON.
5. From the JSON, copy:
   - `client_email` → the SA email (looks like `reno-budget-reader@<project>.iam.gserviceaccount.com`)
   - `private_key` → the full PEM block (starts with `-----BEGIN PRIVATE KEY-----`)
6. Open the Google Sheet (ID `1u5xyhWfufl_ljhgiU_XJWbwwp6hXYXFf-CdvsWPAW60`) and **Share** it (Viewer) with the SA email.

### 2. Push to GitHub

```bash
cd reno-budget
git init && git add . && git commit -m "init reno-budget"
git branch -M main
git remote add origin git@github.com:<you>/reno-budget.git
git push -u origin main
```

### 3. Cloudflare Pages

1. Dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pick this repo.
2. Build settings: **framework preset** = None, **build command** = (leave empty), **output dir** = `public`.
3. Deploy. First deploy creates `<project>.pages.dev`.
4. **Settings → Environment variables** → add, for both Production and Preview:
   - `SHEET_ID` = `1u5xyhWfufl_ljhgiU_XJWbwwp6hXYXFf-CdvsWPAW60` (plaintext)
   - `SHEET_RANGE` = `Sheet1!B3:I200` (plaintext, optional)
   - `GOOGLE_SA_EMAIL` = the SA email (encrypt / secret)
   - `GOOGLE_SA_PRIVATE_KEY` = the full PEM, newlines included (encrypt / secret)
5. Re-deploy. Visit the Pages URL → dashboard should load.

> Shortcut: `wrangler pages secret put GOOGLE_SA_PRIVATE_KEY --project-name=reno-budget` lets you paste the PEM via stdin.

## Local development

```bash
npm install                # installs wrangler
# Put secrets in a .dev.vars file at the repo root (gitignored):
#   GOOGLE_SA_EMAIL="..."
#   GOOGLE_SA_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
#   SHEET_ID="1u5xyhWfufl_ljhgiU_XJWbwwp6hXYXFf-CdvsWPAW60"
npx wrangler pages dev public
# visit http://localhost:8788
```

## Verifying

- `curl http://localhost:8788/api/sheet` → JSON with ~70 items, `totals.all ≈ 92944.60`.
- Dashboard shows countdown to 1 Oct 2026 handover.
- Edit a price in the Google Sheet → reload site → new total.
- Unshare the Sheet from the SA email → API returns a `fetch_failed` 500 with a helpful message.

## Floor plan images

Save the two floor-plan attachments from the original chat to:
- `public/img/floorplan-1.png` (labelled rooms)
- `public/img/floorplan-2.png` (dimensions)

The Layout page gracefully falls back to a placeholder card if either is missing.
