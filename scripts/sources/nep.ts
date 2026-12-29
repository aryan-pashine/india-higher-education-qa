// The whole of public/nep-2020.pdf, schools included, one passage per numbered paragraph.
import type { Passage } from "../../lib/types";
import { joinLines, pdfPages, words } from "./text";

const PDF = "public/nep-2020.pdf";
const HEADER = "National Education Policy 2020";
const INTRO_HEADINGS = ["Previous Policies", "Principles of this Policy", "The Vision of this Policy"];
const PARAGRAPH = /^(\d{1,2}(?:\.\d{1,2}){1,2})\.?\s+(.*)$/;
const PART = /^Part (IV|I{1,3})\.\s+((?:[A-Z]+(?: |$))+)(.*)$/;
const CHAPTER = /^(\d{1,2})\.\s+(\D.*)$/;
const BLOCK_WORDS = 200; // size of an unnumbered passage

type Line = { text: string; page: number; pdfPage: number };

// Flatten the PDF into lines, without running headers and page numbers.
function readLines(): Line[] {
  const lines: Line[] = [];
  pdfPages(PDF).forEach((pageText, i) => {
    const rows = pageText.split("\n").map((r) => r.trim()).filter(Boolean);
    if (rows[0] === HEADER) rows.shift();
    let page = i; // the printed number is one behind the PDF page
    if (/^\d{1,2}$/.test(rows.at(-1) ?? "")) page = Number(rows.pop());
    for (const text of rows) lines.push({ text, page, pdfPage: i + 1 });
  });
  return lines;
}

function parseBody(lines: Line[]): Passage[] {
  const passages: Passage[] = [];
  const start = lines.findIndex((l) => l.text === "Introduction" && l.pdfPage > 2 && l.page === 3);
  if (start < 0) throw new Error("Could not find the Introduction");

  let chapterNo = 0;
  let chapter = "Introduction";
  let section: string | undefined;
  let buffer: Line[] = [];
  let paragraphId: string | undefined;
  let unnumbered = 0;

  const push = (id: string, label: string, group: Line[], text = joinLines(group.map((l) => l.text))) => {
    passages.push({ id, doc: "nep", label, chapter, section, page: group[0].page, pdfPage: group[0].pdfPage, text });
  };

  // Some paragraph numbers sit mid-line in the PDF (27.2 and 27.3), so split on
  // the next number in sequence. Cross-references to other numbers stay put.
  const pushNumbered = (first: string) => {
    let id = first;
    let text = joinLines(buffer.map((l) => l.text));
    const [major, minor, sub] = first.split(".").map(Number);
    for (let next = minor + 1; sub === undefined; next++) {
      const marker = ` ${major}.${next}. `;
      const at = text.indexOf(marker);
      if (at < 0) break;
      push(id, `Para ${id}`, buffer, text.slice(0, at));
      id = `${major}.${next}`;
      text = text.slice(at + marker.length);
    }
    push(id, `Para ${id}`, buffer, text);
  };

  const flush = () => {
    if (!buffer.length) return;
    if (paragraphId) {
      pushNumbered(paragraphId);
    } else {
      // Unnumbered text (introduction, part preamble): group into citeable blocks.
      let group: Line[] = [];
      for (const line of buffer) {
        group.push(line);
        if (words(joinLines(group.map((l) => l.text))) >= BLOCK_WORDS) {
          push(`intro-${++unnumbered}`, chapter, group);
          group = [];
        }
      }
      if (group.length) push(`intro-${++unnumbered}`, chapter, group);
    }
    buffer = [];
    paragraphId = undefined;
  };

  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    const { text } = line;
    if (/^\*{4,}$/.test(text)) break; // end of chapter 27

    // The 5+3+3+4 diagram extracts as scrambled labels. Skip the rest of that page.
    if (text === "Previous academic structure") {
      while (lines[i + 1]?.pdfPage === line.pdfPage) i++;
      continue;
    }

    const part = text.match(PART);
    if (part) {
      flush();
      section = undefined;
      const name = part[2].trim().toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
      chapter = `Part ${part[1]}: ${name}`;
      if (part[3].trim()) buffer.push({ ...line, text: part[3].trim() });
      continue;
    }

    const heading = text.match(CHAPTER);
    if (heading && Number(heading[1]) === chapterNo + 1) {
      flush();
      chapterNo++;
      chapter = `Chapter ${chapterNo}: ${heading[2]}`;
      section = undefined;
      continue;
    }

    const paragraph = text.match(PARAGRAPH);
    if (paragraph && Number(paragraph[1].split(".")[0]) === chapterNo) {
      flush();
      paragraphId = paragraph[1];
      buffer.push({ ...line, text: paragraph[2] });
      continue;
    }

    const isSubheading =
      (chapterNo === 0 && INTRO_HEADINGS.includes(text)) ||
      (chapterNo > 0 &&
        text.length <= 110 &&
        /^[A-Z]/.test(text) &&
        !/[.;:,?]$/.test(text) &&
        PARAGRAPH.test(lines[i + 1]?.text ?? ""));
    if (isSubheading) {
      flush();
      section = text;
      continue;
    }

    buffer.push(line);
  }
  flush();
  return passages;
}

// The glossary is two columns that do not line up row by row, so pair them by order.
function parseAbbreviations(): Passage[] {
  const short: string[] = [];
  const long: string[] = [];
  let page = 0;
  let pdfPage = 0;
  pdfPages(PDF, "-layout").forEach((pageText, i) => {
    if (!/Abbreviations/.test(pageText) && !pdfPage) return;
    if (i < 10) return; // contents page also mentions the list
    pdfPage ||= i + 1;
    page ||= i;
    for (const row of pageText.split("\n")) {
      const clean = row.trim();
      if (!clean || clean === HEADER || clean === "Abbreviations" || /^(\d+|\*+)$/.test(clean)) continue;
      if (/^\s/.test(row)) {
        long.push(clean);
      } else {
        const [abbr, ...rest] = clean.split(/\s{2,}/);
        short.push(abbr);
        const expansion = rest.join(" ");
        if (expansion && expansion !== "Abbreviations") long.push(expansion);
      }
    }
  });
  if (!short.length || short.length !== long.length) {
    throw new Error(`Glossary mismatch: ${short.length} abbreviations, ${long.length} expansions`);
  }
  const passages: Passage[] = [];
  for (let i = 0; i < short.length; i += 20) {
    const pairs = short.slice(i, i + 20).map((s, j) => `${s}: ${long[i + j]}`);
    passages.push({
      id: `abbr-${i / 20 + 1}`,
      doc: "nep",
      label: "Abbreviations",
      chapter: "List of abbreviations",
      page,
      pdfPage,
      text: pairs.join("; "),
    });
  }
  return passages;
}

export function parseNep(): Passage[] {
  return [...parseBody(readLines()), ...parseAbbreviations()];
}
