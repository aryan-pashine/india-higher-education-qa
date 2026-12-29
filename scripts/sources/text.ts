// Text helpers shared by the document parsers.
import { execFileSync } from "node:child_process";
import type { DocKey } from "../../lib/documents";
import type { Passage } from "../../lib/types";

export const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

export function pdfPages(file: string, ...args: string[]): string[] {
  const out = execFileSync("pdftotext", ["-enc", "UTF-8", ...args, file, "-"], {
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
  });
  return out.replace(/\r/g, "").split("\f");
}

export function joinLines(lines: string[]): string {
  return lines.reduce((acc, line) => {
    if (!acc) return line;
    // "mid-" + "day" stays "mid-day"
    return acc.endsWith("-") && /^[a-z]/.test(line) ? acc + line : `${acc} ${line}`;
  }, "");
}

export const sentences = (text: string) => text.split(/(?<=[.;?])\s+(?=[A-Z0-9(“"•])/);

// The policy is indexed whole. Elsewhere the tool covers higher education, so in a
// document that mixes the two, drop sentences about schools that say nothing about it.
const SCHOOL =
  /\bschool(s|ing|children)?\b|anganwadi|pre-?school|\b(NCERT|CBSE|NIOS|CIET|SCERTs?|PARAKH|SCMCs?)\b|\bClass(es)? (I{1,3}|IV|V|VI{1,3}|IX|X|XI{1,2}|\d{1,2})\b/i;
const HIGHER =
  /higher education|\bHEIs?\b|universit|college|research|\bUG\b|\bPG\b|degree|graduat|professional|\bUGC\b|\bAICTE\b|doctoral|Ph\.? ?D/i;

export function withoutSchool(text: string): string {
  return sentences(text)
    .filter((s) => !(SCHOOL.test(s) && !HIGHER.test(s)))
    .join(" ");
}

export type Unit = { text: string; page: number; pdfPage: number; chapter: string; section?: string };

const TARGET = 180;
const LIMIT = 250;

// Cut a unit that is too long for one citation at sentence boundaries, or by
// words when a table has no sentences.
function split(unit: Unit): Unit[] {
  if (words(unit.text) <= LIMIT) return [unit];
  const pieces = sentences(unit.text).flatMap((s) => {
    const all = s.split(/\s+/);
    if (all.length <= LIMIT) return [s];
    return Array.from({ length: Math.ceil(all.length / TARGET) }, (_, i) =>
      all.slice(i * TARGET, (i + 1) * TARGET).join(" "),
    );
  });
  const result: Unit[] = [];
  let current = "";
  for (const piece of pieces) {
    if (current && words(current) + words(piece) > TARGET) {
      result.push({ ...unit, text: current });
      current = "";
    }
    current = current ? `${current} ${piece}` : piece;
  }
  if (current) result.push({ ...unit, text: current });
  return result;
}

// Gather short paragraphs under one heading into passages of a citeable size.
export function toPassages(doc: DocKey, units: Unit[], label: (first: Unit) => string): Passage[] {
  const groups: Unit[][] = [];
  let current: Unit[] = [];
  let size = 0;
  for (const unit of units.flatMap(split)) {
    const first = current[0];
    const newChapter = first && first.chapter !== unit.chapter;
    const newSection = first && first.section !== unit.section && size >= 30;
    const full = first && size >= 80 && size + words(unit.text) > LIMIT;
    if (newChapter || newSection || full || size >= TARGET) {
      groups.push(current);
      current = [];
      size = 0;
    }
    current.push(unit);
    size += words(unit.text);
  }
  if (current.length) groups.push(current);

  return groups
    .map((group) => ({ first: group[0], text: joinLines(group.map((u) => u.text)) }))
    .filter((g) => words(g.text) >= 20) // headings and stray labels
    .map(({ first, text }, i) => ({
      id: `${doc}-${i + 1}`,
      doc,
      label: label(first),
      chapter: first.chapter,
      section: first.section,
      page: first.page,
      pdfPage: first.pdfPage,
      text,
    }));
}
