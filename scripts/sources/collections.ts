// The collections fetched by scripts/fetch-corpus.ts: guides to the two ID schemes, the
// Education Committee's reports and Parliament answers.
import { existsSync, readFileSync } from "node:fs";
import type { Passage } from "../../lib/types";
import type { Source } from "./manifest";
import { sentenceCase } from "./reports";
import { joinLines, pdfPages, toPassages, type Unit, withoutSchool, words } from "./text";

const MANIFEST = "corpus/sources.json";

const collapse = (row: string) => row.replace(/\s+/g, " ").trim();
// Table rows have two or more wide gaps between columns.
const isTableRow = (row: string) => (row.match(/\S\s{3,}(?=\S)/g)?.length ?? 0) >= 2;

// What is left of a table after that is mostly numbers, or short lines with no punctuation.
function isText(lines: string[]): boolean {
  const all = lines.join(" ").split(/\s+/);
  const numbers = all.filter((w) => /^[₹(]*[\d,.%()/–-]+$/.test(w)).length;
  if (numbers / all.length >= 0.4) return false;
  if (all.length >= 12 && all.length / lines.length >= 5) return true;
  return all.length >= 3 && /[.:;?”"]$/.test(lines[lines.length - 1]);
}

type Page = { rows: string[]; pdfPage: number; printed: number };

function readPages(file: string): Page[] {
  return pdfPages(`corpus/${file}`, "-layout").map((text, i) => {
    const rows = text.split("\n");
    // A bare number at the foot of the page is its printed page number.
    let last = rows.length - 1;
    while (last >= 0 && !rows[last].trim()) last--;
    const foot = rows[last]?.trim() ?? "";
    const numbered = /^\d{1,3}$/.test(foot);
    if (numbered || /^[ivx]+$/i.test(foot)) rows.splice(last, 1);
    return { rows, pdfPage: i + 1, printed: numbered ? Number(foot) : i + 1 };
  });
}

const dateText = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// Guides are slides and screenshots, so each page is one unit of whatever text it has.
function guide(source: Source): Passage[] {
  const units: Unit[] = [];
  pdfPages(`corpus/${source.file}`).forEach((page, i) => {
    const rows = page.split("\n").map(collapse).filter((r) => r && !/^\d{1,3}$/.test(r));
    // Overlapping text in a slide comes out as one long run of letters.
    const text = withoutSchool(joinLines(rows).replace(/(?<=^|\s)[A-Za-z-]{30,}(?=\s|[.,]|$)/g, "").replace(/\s{2,}/g, " "));
    if (words(text) >= 12) units.push({ text, page: i + 1, pdfPage: i + 1, chapter: source.title });
  });
  return toPassages(source.doc, units, (first) => `Page ${first.page}`);
}

const REPORT_TITLES: Record<number, string> = {
  362: "Action taken on the 356th Report: NEP 2020 in higher education",
  370: "Reservation for SCs, STs and OBCs in educational institutions, including private ones",
  371: "Review of NTA, NAAC, draft UGC regulations and other bodies",
  372: "Education loan schemes and access to higher education",
  375: "Demands for Grants 2026-27, Higher Education",
  381: "Action taken on the 364th Report: Demands for Grants 2025-26, Higher Education",
  382: "Reforms to the National Testing Agency",
  383: "Action taken on the 372nd Report: education loans",
};

const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;

// Sub-headings in action taken reports say who is speaking.
const SPEAKERS: [RegExp, string][] = [
  [/^further recommendations?\s*:?$/i, "The committee's further comment:"],
  [/^recommendations?\s*:?$/i, "The committee's recommendation:"],
  [/^action taken\s*:?$/i, "The government's reply on action taken:"],
];

function report(source: Source): Passage[] {
  const pages = readPages(source.file);
  const has = (page: Page, pattern: RegExp) => page.rows.some((r) => pattern.test(collapse(r)));
  // The first four pages are the cover and contents, which repeat the headings.
  const start = pages.findIndex((p, i) => i >= 4 && has(p, /^(REPORT|CHAPTER[\s-]*(1|I))$/));
  if (start < 0) throw new Error(`Cannot find where the report starts in ${source.file}`);

  const chapter = `${REPORT_TITLES[source.number!] ?? source.title} (${dateText(source.date!)})`;
  const units: Unit[] = [];
  let section: string | undefined;
  let speaker = "";
  let block: string[] = [];
  let at = { page: 1, pdfPage: 1 };
  const flush = () => {
    if (block.length && isText(block)) {
      const text = withoutSchool(joinLines(block));
      if (text) {
        units.push({ text: speaker ? `${speaker} ${text}` : text, ...at, chapter, section });
        speaker = "";
      }
    }
    block = [];
  };

  read: for (const page of pages.slice(start)) {
    const rows = page.rows;
    for (let i = 0; i < rows.length; i++) {
      const row = collapse(rows[i]);
      // The summary of recommendations repeats the chapters, and the minutes follow it.
      if (row.length < 90 && (/^MINUTES\b/.test(row) || /(recommendations|observations)\b.{0,40}\bat a glance/i.test(row))) {
        break read;
      }
      if (!row || isTableRow(rows[i]) || /^\(Para [\d.]+.*\)$/i.test(row) || /^\*+$/.test(row)) {
        flush();
        continue;
      }
      const heading = row.match(/^CHAPTER[\s-]*([IVX]+|\d{1,2})$/);
      if (heading) {
        flush();
        const title: string[] = [];
        for (let j = i + 1; j < rows.length && title.length < 4; j++) {
          const next = collapse(rows[j]);
          if (!next) {
            if (title.length) break;
          } else if (next === next.toUpperCase() || (!title.length && next.length < 80 && !next.endsWith("."))) {
            title.push(next);
            i = j;
          } else break;
        }
        section = `Chapter ${heading[1]}: ${sentenceCase(title.join(" "))}`;
        continue;
      }
      const spoken = SPEAKERS.find(([pattern]) => pattern.test(row));
      if (spoken) {
        flush();
        speaker = spoken[1];
        continue;
      }
      // A numbered paragraph starts a new unit.
      if (/^(\d{1,2}\.\d{1,3}\.?|\d{1,3}\.)\s+[A-Z]/.test(row)) flush();
      if (!block.length) at = { page: page.printed, pdfPage: page.pdfPage };
      block.push(row);
    }
    flush();
  }

  return toPassages(source.doc, units, () => `${ordinal(source.number!)} Report`);
}

// A question and its answer. Only the answer is evidence, so the question is kept short.
function answer(source: Source): Passage[] {
  const pages = readPages(source.file);
  // The listings do not say which department answered; the first page does.
  if (/DEPARTMENT OF SCHOOL/i.test(pages[0].rows.slice(0, 20).join(" "))) return [];

  const section = `${source.house} ${source.kind} question ${source.number}, answered ${dateText(source.date!)}`;
  const question: string[] = [];
  const units: Unit[] = [];
  let state: "header" | "question" | "answer" = "header";
  let inStatementTitle = false;
  let block: string[] = [];
  let at = { page: 1, pdfPage: 1 };
  const flush = () => {
    if (block.length && isText(block)) {
      const text = withoutSchool(joinLines(block));
      if (text) units.push({ text, ...at, chapter: source.title, section });
    }
    block = [];
  };

  for (const page of pages) {
    for (const raw of page.rows) {
      const row = collapse(raw);
      if (state !== "answer") {
        if (/^ANSWER(ED)?$/.test(row)) state = "answer";
        else if (/^Will the Minister/i.test(row)) state = "question";
        else if (state === "question" && row) question.push(row);
        continue;
      }
      if (/^STATEMENT\b/.test(row)) inStatementTitle = true;
      if (inStatementTitle) {
        if (!row || row.endsWith(":")) inStatementTitle = false;
        continue;
      }
      // The answering minister's name and office, and the closing stars.
      if (/^(THE )?MINISTER\b[^a-z]*$/.test(row) || /^\((SHRI|SHRIMATI|SMT|DR|SUSHRI|KUMARI|PROF)[^a-z]*\)$/.test(row)) continue;
      if (!row || isTableRow(raw) || /^\*+$/.test(row) || /statement is laid on the table/i.test(row)) {
        flush();
        continue;
      }
      if (!block.length) at = { page: page.pdfPage, pdfPage: page.pdfPage };
      block.push(row);
    }
    flush();
  }
  if (!units.length) return [];

  const asked = question.join(" ").split(/\s+/).filter(Boolean);
  const short = asked.length > 60 ? `${asked.slice(0, 60).join(" ")} ...` : asked.join(" ");
  if (short) units[0] = { ...units[0], text: `Asked: ${short} Answered: ${units[0].text}` };

  return toPassages(source.doc, units, () => `${source.house} Q.${source.number}`);
}

const PARSERS = { apaar: guide, abcguide: guide, committee: report, parliament: answer };

export function parseCollections(): Passage[] {
  if (!existsSync(MANIFEST)) throw new Error(`No ${MANIFEST}. Run "npm run fetch" first.`);
  const sources: Source[] = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const count: Record<string, number> = {};
  const unread: string[] = [];

  const passages = sources.flatMap((source) => {
    const found = PARSERS[source.doc](source);
    if (!found.length) unread.push(source.file);
    return found.map((p) => ({
      ...p,
      id: `${source.doc}-${(count[source.doc] = (count[source.doc] ?? 0) + 1)}`,
      url: `${source.url}#page=${p.pdfPage}`,
    }));
  });

  // Scanned images and school department answers yield nothing.
  console.log(`Nothing indexed from ${unread.length} of ${sources.length} downloaded files.`);
  return passages;
}
