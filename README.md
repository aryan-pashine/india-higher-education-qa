# Ask about Higher Education in India

**Live demo:** https://india-higher-education-qa.vercel.app (free tier, so the daily number of answers is limited)

Question answering over India's National Education Policy 2020 and official sources on higher education. Every answer cites the document and page it came from. The policy is covered in full, schools included. Everything else is covered for higher education only.

| Source | Dated | What is indexed | Passages |
|---|---|---|---|
| National Education Policy 2020 | July 2020 | All of it: introduction, Chapters 1 to 27 and the glossary | 336 |
| National Credit Framework | April 2023 | Body and annexures, without the school sections | 157 |
| PM-USHA Guidelines | June 2023 | Without the activity grids and blank target forms | 47 |
| PM-Vidyalaxmi Scheme Guidelines | 2024 | Without the state slot table and blank certificate forms | 46 |
| UGC Academic Bank of Credits Regulations | 2021 | With the December 2021 amendment applied to regulation 7.1 | 28 |
| All India Survey on Higher Education 2023-24 | Published 2026 | Key results, written chapters and definitions from the report | 115 |
| AISHE 2023-24 statistical tables (spreadsheet) | 2023-24 | All 62 sheets, one passage for each state, programme or country in each table, plus eight highest and lowest lists | 3,830 |
| NIRF India Rankings 2025, 17 categories | 2025 | Ranked lists, rank bands, a list for each state and a profile of each institution | 1,464 |
| NIRF 2025 methodology, Overall category | 2025 | Text of the methodology, without one summary table that does not extract | 34 |
| APAAR ID guides (7 files) | As of December 2026 | Text of six; the process flow chart is an image | 18 |
| Academic Bank of Credits user guides (5 files) | As of December 2026 | Text of four; one letter is a scan | 22 |
| Rajya Sabha Education Committee reports 362, 370, 371, 372, 375, 381, 382 and 383 | 2025 and 2026 | Chapters, without the closing summaries, minutes and most tables | 532 |
| Lok Sabha and Rajya Sabha answers (297 questions) | 2026 sessions | Higher education questions, without most annexed tables | 884 |

## Run it

Needs Node 20 or later.

1. `npm install`
2. Copy `.env.example` to `.env.local` and add a free key from https://aistudio.google.com/apikey
3. `npm run dev`, then open http://localhost:3000

Without a key the app still searches and shows the matching passages. The first question downloads the search model (about 35 MB) into `.models/`.

## How it works

1. `scripts/ingest.ts` reads each document (`scripts/sources/`), cuts it into 7,513 citeable passages, then embeds them in pieces of about 60 words with `bge-small-en-v1.5` on your CPU. The result is `data/index.json`.
2. `lib/retrieve.ts` picks 12 passages: 9 by meaning and 3 more by keyword (BM25). At most 4 may be AISHE table rows, 4 NIRF ranking passages, 3 Parliament answers and 3 committee report passages, or they would crowd out the rest. Each of those four keeps one slot for its best keyword match. Three kinds of question get a passage directly: one naming a policy paragraph ("para 11.9"), one asking for numbers about a named degree ("women in B.Tech") and one asking who tops a NIRF ranking.
3. `lib/llm.ts` sends those passages to Gemini with each document's name and date. It answers only from them and cites them by number. If `gemini-3.8-flash` is busy, out of quota or slow to start, `gemini-3.5-flash-lite` answers instead. If an answer comes back with no numbers, it asks once more and, if there are still none, warns the reader.
4. `app/page.tsx` streams the answer and links each citation to its passage, and each passage to the official page or file.

No vector database: 15,431 vectors, stored as one byte per number, are searched in memory.

## Search test

`npm run eval` asks 70 questions: 30 across the six main documents, 10 on the guides, committee reports and Parliament answers, 18 on the AISHE tables and NIRF, and 12 on school education from the policy.

| Search | Right passage in top 3 | Top 12 | MRR |
|---|---|---|---|
| Keyword only | 51/70 | 63/70 | 0.65 |
| Meaning only | 59/70 | 70/70 | 0.80 |
| Combined | 61/70 | 70/70 | 0.80 |

Read this with caution. The questions were written by the project's builder, a passage counts as right if it contains a chosen phrase, and the number of results, the limits per source, the keyword rules and the direct rules were adjusted using these same questions. All three rows include the direct rules. Without the limits, combined search found 63 of 70. The test covers search only, not the quality of written answers.

## Get the documents

`data/index.json` is included, so this is only needed to rebuild it. The policy is in `public/nep-2020.pdf`.

1. `npm run fetch` downloads the guides, committee reports and Parliament answers (about 100 MB) and copies the reports to `public/reports/`, which the app serves because the committee's download links expire. The set of questions can grow while a session is running.
2. Save the files below under `corpus/`.
3. Save `AISHE Final Report 2023-24.xlsx` and `NIRF Overall Methodology.pdf` under `corpus/manual/`.
4. Save the NIRF 2025 ranking tables as `corpus/nirf/rankings-2025.json`. nirfindia.org refuses scripted requests, so `npm run fetch` does not collect them; they were read from the ranking pages in a browser.
5. `npm run ingest` (needs `pdftotext` from Poppler on your PATH).

| Folder | Download |
|---|---|
| `corpus/ncrf/` | https://www.ugc.gov.in/pdfnews/9028476_Report-of-National-Credit-Framework.pdf |
| `corpus/pm-usha/` | https://pmusha.education.gov.in/pm-usha/assets/docs/PM%20USHA%20Final%20Guidelines.pdf |
| `corpus/vidyalaxmi/` | https://static.investindia.gov.in/s3fs-public/2025-03/pm_vidyalaxmi_scheme_guidelines.pdf |
| `corpus/aishe-2023-24/` | https://cdnbbsr.s3waas.gov.in/s392049debbe566ca5782a3045cf300a3c/uploads/2026/07/202607131602421770.pdf |
| `corpus/abc-regulations/` | `page555.html` to `page562.html` from https://www.ugc.gov.in/e-book/UGC_Regulation/files/basic-html/ |

The amendment to the credit bank regulations is a scan, so its one changed clause is typed into `scripts/sources/abc.ts`. Source: https://www.ugc.gov.in/pdfnews/5572622_Academic-Bank-of-Credits-Regulation.pdf

## Limits

- A table passage is one row. Questions that need many rows at once, such as adding up states or ranking them by a column without a prepared list, get an incomplete answer.
- Most tables in committee reports and Parliament annexures are not searchable.
- NIRF: the published ranking lists and parameter scores, not the data sheet of each institution. The methodology is the one for the Overall category only.
- Parliament questions are picked by subject line, so some on higher education are missed.
- Not included: the Ministry of Education's annual report and Press Information Bureau releases.
- Tables in PDF documents that are indexed lose their column layout.
- Each document is a snapshot. Later amendments and circulars are not included.

## Hosting

The live demo runs on Vercel. To deploy your own copy:

1. `vercel link`
2. `vercel env add GEMINI_API_KEY production`
3. `vercel deploy --prod`

The build downloads the search model so the server function carries it (`next.config.ts`, `vercel.json`).

Free tier, as of 29 December 2026: `gemini-3.8-flash` allows 20 requests a day (from Google's own refusal message), after which `gemini-3.5-flash-lite` answers. Limits are per project and reset at midnight Pacific time. See yours at https://aistudio.google.com/rate-limit. There is no per-visitor limit, so one visitor can use up the shared quota.

Gemini API terms, checked on 28 December 2026 (https://aistudio.google.com/docs/terms):

- On the free tier Google may use questions and answers to improve its products, and human reviewers may read them.
- Apps offered to users in the European Economic Area, Switzerland or the UK must use paid services.
- Apps must not be directed at, or likely to be used by, people under 18.

## Source

Documents published by the Government of India, the University Grants Commission and the Parliament of India. This project is unofficial.
