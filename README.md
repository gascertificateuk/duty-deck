# DutyDeck

HS code finder, import costing sheet and PI/invoice builder for Bangladeshi importers and C&F agents.

- Frontend: plain HTML, CSS and JavaScript (no build step), in `index.html`, `css/` and `js/`.
- Backend: one Vercel Node function, `api/main.js`, which routes every `/api/*` call (`lib/router.js`).
- Database: Postgres (Neon through Vercel Storage). Tables are created on the first request.
- AI HS finder: Google Gemini free tier by default; Claude can be switched on with an env var.

## Deploy on Vercel

1. Import this GitHub repo in Vercel. Framework preset: **Other**. Leave build and output settings empty.
2. **Database:** in the project, open **Storage → Create → Neon (Postgres)** and connect it to the project. Vercel adds `DATABASE_URL` for you.
3. **Settings → Environment Variables**, add:

| Name | Needed | What to put |
|---|---|---|
| `AUTH_SECRET` | yes | Any random text, 32+ characters. It signs login cookies. Generate one with `openssl rand -hex 32`. |
| `GEMINI_API_KEY` | for the AI finder | A free key from Google AI Studio (aistudio.google.com → Get API key). |
| `ADMIN_EMAILS` | yes | Your login email. This account sees the **Tariff data** page to import the NBR tariff. Comma separated for more than one. |
| `APP_URL` | recommended | The live address, e.g. `https://dutydeck.vercel.app`. Used in invite and reset links. |
| `RESEND_API_KEY`, `MAIL_FROM` | optional | Send invite and password reset emails through Resend. Without them, invite links are shown in the app to copy or share on WhatsApp. |
| `AI_PROVIDER` | optional | `gemini` (default) or `claude`. |
| `ANTHROPIC_API_KEY` | optional | Only when `AI_PROVIDER=claude`. |
| `GEMINI_MODEL` | optional | Defaults to `gemini-3.8-flash`, then `gemini-3.6-flash` and `gemini-3.5-flash-lite` when one is busy. |
| `AI_DAILY_LIMIT` | optional | AI searches per team per day. Default 100. |

4. Redeploy. Open the site, sign up with the email you put in `ADMIN_EMAILS`. You are the Owner of your company.

Note on the Gemini free tier: Google may use free-tier prompts to improve its products, and it has per-minute and per-day limits. For private customer data or heavy use, switch to a paid key.

## How the finder picks codes

1. The AI first says what the goods are (from the words and up to 3 photos), then chooses only from codes that exist in the loaded tariff. Each code is "fits" or "only if", with the condition that must be true.
2. `lib/hs-guide.js` is a hand-checked list of about 65 common products with their codes and conditions. It joins the answer only when the AI agrees on the product, and leaves out what the AI ruled out.
3. The "Lowest tax" mark compares only codes for the same goods. It never adds a code. With equal tax rates the lower average assessed value is marked instead.
4. There are always at least 3 codes to compare when the heading has them. Close codes that do not apply are in their own group, without "Use in costing".
5. When a model is slow the next one starts beside it. Without AI, the checked list and the word search answer.

## HS codes and tariff data

- `js/hs6.js` holds all 5,612 six-digit codes of HS 2022 (UN Comtrade list, public domain). The finder only shows codes that are in this list or in the loaded tariff. Without a Gemini key, or when the AI is down, it matches by product name (`js/hs-search.js`).
- `data/bd-tariff-2026-27.csv` holds the Bangladesh tariff for 2026-27: 7,465 eight-digit codes with CD, SD, RD, VAT, AIT and AT. It loads itself on the first request after a deploy (`lib/official-tariff.js`), unless an admin has already activated a tariff. `BUNDLED_TARIFF=off` turns this off.
- For a code with a blank rate, users can type the rates themselves (saved per company).

Where the bundled rates come from:

| Column | Source |
|---|---|
| Codes, descriptions, units | NBR First Schedule 2026-27, chapters 1 to 98 (nbr.gov.bd, 7 June 2026) |
| CD, RD, SD, VAT, AIT | Bangladesh Customs online tariff (customs.gov.bd), read on 23 December 2026. Where its CD differs from the First Schedule (6 codes: cashew nuts and dates), the online rate is used |
| AT | Not published per code. 7.5% (commercial importer rate, Finance Ordinance 2025) where VAT is 15%; 0 for goods that SRO 181/2025 and 139/2026 exempt outright; blank where the exemption depends on the importer, or where VAT is not 15% |

Left blank on purpose: AT for 937 codes, all rates but CD for 34 codes the online tariff does not show (for example 9619.00.00), and rates that are a fixed amount instead of a percentage (sugar, scrap iron, gold), which the description states.

When rates change during the year, import a new file, or update the CSV and raise `revision` in `lib/official-tariff.js`.

To load another tariff file:

1. Save it as CSV (Excel: Save As → CSV UTF-8). Columns: HS code, description, unit, CD, SD, RD, VAT, AIT, AT. HS code, description and CD are required. A missing column or blank cell is stored as "not loaded", never as 0. Write 0 or "-" for no duty.
2. Log in with an `ADMIN_EMAILS` account, open **Tariff data**, choose the file, press **Check file**, then **Import and activate**. Tick "official" only for the gazetted file.

Each import is kept as a version. Lines whose rates changed remember the old rates, which the app shows as "changed in budget". For very large files there is a command line version:

```
DATABASE_URL=... node scripts/import-tariff.js tariff.csv "NBR Customs Tariff 2026-27" --fy 2026-27 --official
```

## Customs assessment values

Shown next to the HS code in the finder, HS database, sources drawer and costing sheet.

- `js/assessed.js`: average value per kg that customs assessed, for each 8-digit code, from the [NBR monthly import statements](https://nbr.gov.bd/publications/customs/eng) (commercial IM-4 and bond IM-7). NBR gives totals per code, so these are averages over all brands, sizes and origins, not a price list. Codes with under 10 kg in a month are left out for that month. NBR publishes imports only, not exports.
- `js/min-values.js`: minimum values in USD from SRO 189-Ain/2026/44/Customs (8 June 2026), as amended by SRO 242/2026. Typed from the gazette; edit it by hand when a new SRO comes.

To add a new month, put all the statement PDFs in one folder (needs `pdftotext`) and run:

```
node scripts/build-assessed.js <folder>
```

It checks every file against the statement's own grand total. The March, April and May 2026 bond files and the April and May 2026 commercial files have the assessed and invoice columns under each other's heading; the script puts them right.

In the costing sheet, assessment value = quantity x assessed price x assessment rate, and duty is counted on exactly that. The assessment rate is separate from the exchange rate for the goods. With no assessed price, CIF x exchange rate is used. Note that NBR's published assessed values are about 2% above the SRO minimum for goods with one minimum value (1% insurance and 1% landing charge, it seems); the sheet adds neither, by the owner's decision.

## Costing sheet

LC, C&F, transport and other costs are entered once per sheet, below the products (`costings.costs`). For the cost per piece they are split across the products by goods value. Sheets saved before this had the charges on every product row; when opened, those are added up into the shared section, so the total stays the same. An invoice keeps the shares it was made with.

## Roles

- **Owner:** everything, plus company settings, team invites and role changes.
- **Staff:** HS finder, costing sheets, invoices, HS database.

## Local development

```
npm install
DATABASE_URL=postgres://... AUTH_SECRET=$(openssl rand -hex 32) GEMINI_API_KEY=... npm run dev
```

Tests need a local Postgres (default `postgres://postgres@localhost:5433/postgres`, or set `TEST_DATABASE_URL`). They use a fake AI server, so no key is needed:

```
npm test
```

Photos: Unsplash (free to use under the Unsplash License). PDF export uses html2canvas and jsPDF (MIT), bundled in `js/vendor/`.

## Costing sheet: comparing two HS codes

A click on a product's HS code opens a comparison of that code with a similar one, using the quantity, price, rates and costs already on the line. Similar codes come from the product name (`js/hs-search.js`), the codes tried before and the same tariff heading, and only lines with known rates are listed. The note says which code fits by product name, or by AI after "Check with AI". It never recommends a code for its lower duty.

Freight and insurance are typed once per import, next to the LC and C&F costs. They are split over the products by quantity × price and saved on the rows, so the CIF calculation and saved sheets keep their format.
