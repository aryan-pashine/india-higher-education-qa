// The framework, scheme guidelines and statistics report: PDFs without numbered paragraphs.
import { existsSync, readdirSync } from "node:fs";
import type { DocKey } from "../../lib/documents";
import type { Passage } from "../../lib/types";
import { joinLines, pdfPages, toPassages, type Unit, withoutSchool, words } from "./text";

type Heading = { chapter?: string; section?: string; keep?: string };

type Report = {
  doc: DocKey;
  folder: string; // under corpus/
  layout: boolean; // keep table rows together; off for two-column pages
  pages: (pdfPage: number) => boolean;
  start: string; // chapter name before the first heading
  heading: (line: string) => Heading | undefined;
  footer: RegExp[]; // running footers, removed from each page
  printed: (footers: string[], pdfPage: number) => number;
  skipFrom?: RegExp; // school-only sections
  skipTo?: RegExp;
  schoolSentences?: boolean;
  chartGarbage?: boolean; // drop blocks that are chart labels and axis numbers
  notes?: Record<number, string>; // context for a page that loses its column names
};

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII"];
const inRange = (n: number, ...ranges: [number, number][]) => ranges.some(([a, b]) => n >= a && n <= b);
const lastNumber = (footers: string[], fallback: number) => {
  const found = footers.map((f) => f.match(/^(?:Page )?(\d{1,3})\b/)).find(Boolean);
  return found ? Number(found[1]) : fallback;
};

const ACRONYMS = ["AISHE", "MERU", "NEP", "HLC", "GER", "GPI", "PTR", "PM-USHA", "HEI", "HEIs", "Ph.D", "UGC", "AICTE", "NAAC", "NTA", "ICHR", "ICPR", "ICSSR", "IIAS", "IIT", "NIT", "OBCs", "SCs", "STs"];
export function sentenceCase(text: string): string {
  // A bracketed note in mixed case does not stop a heading in capitals being one.
  const heading = text.replace(/\(.*?\)/g, "");
  if (heading !== heading.toUpperCase()) return text;
  let result = text.toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  for (const word of ACRONYMS) result = result.replace(new RegExp(`\\b${word.replace(".", "\\.")}\\b`, "gi"), word);
  return result;
}

const PMUSHA_CHAPTERS = [
  "Introduction",
  "Institutional structure",
  "Objectives",
  "Scope",
  "Components and funding limits",
  "Activities under each component",
  "Outputs and outcomes",
  "Short-listing criteria",
  "Management, monitoring, evaluation and research",
  "Monitoring and evaluation",
  "Mentoring",
  "Funding support",
  "Agreements with state governments",
];

const NCRF_SECTIONS: Record<string, string> = {
  "1": "Overview",
  "2": "Why a national credit framework",
  "3": "Developing the framework",
  "4": "Special provisions",
};

export const REPORTS: Report[] = [
  {
    doc: "pmusha",
    folder: "pm-usha",
    layout: true,
    // 1 to 3 are cover and index; 15 to 27 are rotated activity grids and blank target forms.
    pages: (n) => n >= 4 && !inRange(n, [15, 27]),
    start: "Introduction",
    footer: [/^Page \d+$/],
    printed: (footers, n) => lastNumber(footers, n - 1),
    heading: (line) => {
      const chapter = line.match(/^CHAPTER\s*-?\s*([IVX]+)\b/);
      if (chapter) {
        const i = ROMAN.indexOf(chapter[1]);
        return { chapter: `Chapter ${chapter[1]}: ${PMUSHA_CHAPTERS[i] ?? ""}`, section: "" };
      }
      const component = line.match(/^COMPONENT (\d)\s*[-–]\s*(.+?):?$/);
      if (component) return { section: `Component ${component[1]}: ${sentenceCase(component[2])}` };
      return undefined;
    },
  },
  {
    doc: "vidyalaxmi",
    folder: "vidyalaxmi",
    layout: true,
    // 19 is an empty annexure page, 20 a state table that does not extract, 22 to 24 blank forms.
    pages: (n) => !inRange(n, [19, 20], [22, 24]),
    start: "Scope of the scheme",
    footer: [/^\d+\s*\|\s*P ?M ?-/],
    printed: (footers, n) => lastNumber(footers, n),
    heading: (() => {
      let last = 0;
      return (line: string) => {
        const annexure = line.match(/^Annexure[\s-]*(\d)\b/i);
        if (annexure) {
          last = 99; // numbered lines inside annexures are list items
          return { chapter: `Annexure ${annexure[1]}`, section: "", keep: line };
        }
        const top = line.match(/^(\d{1,2})\.\s+([A-Z].+?):?$/);
        if (top && Number(top[1]) > last && Number(top[1]) <= last + 2) {
          last = Number(top[1]);
          const title = top[2];
          // Long headings are whole sentences: keep them in the text too.
          return { chapter: title.length > 60 ? `Section ${top[1]}` : title, section: "", keep: line };
        }
        return undefined;
      };
    })(),
  },
  {
    doc: "ncrf",
    folder: "ncrf",
    layout: true,
    pages: (n) => n >= 18, // cover, foreword, committee and contents come first
    start: "Executive summary",
    footer: [/^\d{1,3}$/],
    printed: (footers, n) => lastNumber(footers, n - 7),
    schoolSentences: true,
    notes: {
      57:
        "Table 5, NCrF credit levels for higher education qualifications: undergraduate certificate and diploma, " +
        "bachelor's, postgraduate diploma, master's and doctoral (PhD) degrees. Columns: qualification, learning " +
        "hours per year, credits per year, NCrF credit level, credit points.",
    },
    skipFrom: /^(1\.2\.1\.?\s+School Education|I\.\s+School Education)\s*$/i,
    skipTo: /^1\.2\.2|II\.\s+Higher Education/i,
    heading: (line) => {
      const part = line.match(/^(?:\d\.\s+)?SECTION\s+(\d)\s*:/i);
      if (part) return { chapter: `Section ${part[1]}: ${NCRF_SECTIONS[part[1]] ?? ""}`, section: "" };
      const annexure = line.match(/^Annexure (I{1,3})\s*:\s*(.+)$/i);
      if (annexure) return { chapter: `Annexure ${annexure[1].toUpperCase()}`, section: annexure[2] };
      const section = line.match(/^([1-4]\.\d(?:\.\d{1,2})?)\.?\s+([A-Z].{3,})$/);
      if (section) return { section: `${section[1]} ${sentenceCase(section[2])}` };
      return undefined;
    },
  },
  {
    doc: "aishe",
    folder: "aishe-2023-24",
    layout: false,
    // Key results, the written chapters and the definitions. The statistical tables are left out.
    pages: (n) => inRange(n, [19, 23], [25, 81], [286, 297]),
    start: "Key results",
    footer: [/^AISHE 2023-24$/, /^(\d{1,3}|A-\d+)$/],
    printed: (footers, n) => lastNumber(footers, n),
    chartGarbage: true,
    heading: (line) => {
      if (/^Chapter I\b/.test(line)) return { chapter: "Introduction", section: "" };
      if (/^Chapter II\b/.test(line)) return { chapter: "Analysis of 2023-24", section: "" };
      if (/^CHAPTER III\b/.test(line)) return { chapter: "Trends over five and ten years", section: "" };
      if (/^Annexure\s*-\s*I\b/.test(line)) return { chapter: "Concepts and definitions", section: "" };
      const section = line.match(/^(\d\.\d{1,2}(?:\.\d{1,2})*)\.?\s+([A-Z].{2,70})$/);
      if (section) return { section: `${section[1]} ${sentenceCase(section[2].replace(/:$/, ""))}` };
      return undefined;
    },
  },
];

// Chart labels and axis values come out as short lines full of numbers.
function isProse(lines: string[]): boolean {
  const all = lines.join(" ").split(/\s+/);
  const numbers = all.filter((w) => /^[\d,.%()-]+$/.test(w)).length;
  return all.length >= 10 && numbers / all.length < 0.4 && all.length / lines.length >= 4;
}

export function parseReport(report: Report): Passage[] {
  const dir = `corpus/${report.folder}`;
  const pdf = existsSync(dir) ? readdirSync(dir).find((f) => f.toLowerCase().endsWith(".pdf")) : undefined;
  if (!pdf) throw new Error(`No PDF in ${dir}. See "Get the documents" in README.md.`);

  const units: Unit[] = [];
  let chapter = report.start;
  let section: string | undefined;
  let skipping = false;

  pdfPages(`${dir}/${pdf}`, ...(report.layout ? ["-layout"] : [])).forEach((text, i) => {
    const pdfPage = i + 1;
    if (!report.pages(pdfPage)) return;

    const rows = text.split("\n").map((r) => r.replace(/\s+/g, " ").trim());
    const isFooter = (row: string) => report.footer.some((f) => f.test(row));
    // Footers sit at the bottom of the page. A bare number higher up may be a table cell.
    const bottom = rows.flatMap((row, at) => (row ? [at] : [])).slice(-3);
    const footers = bottom.map((at) => rows[at]).filter(isFooter);
    const page = report.printed(footers.reverse(), pdfPage);

    const capitals = (row: string) => /[A-Z]{3}/.test(row) && !/[a-z]/.test(row);
    let wrapped = -1; // second line of a heading, already used
    let block: string[] = [];
    const flush = () => {
      if (block.length && (!report.chartGarbage || isProse(block))) {
        let body = joinLines(block);
        if (report.schoolSentences) body = withoutSchool(body);
        if (words(body)) units.push({ text: body, page, pdfPage, chapter, section: section || undefined });
      }
      block = [];
    };

    rows.forEach((row, at) => {
      if (at === wrapped || (bottom.includes(at) && isFooter(row))) return;
      if (!row) return flush();
      if (skipping) {
        if (!report.skipTo!.test(row)) return;
        skipping = false;
      } else if (report.skipFrom?.test(row)) {
        flush();
        skipping = true;
        return;
      }
      let heading = report.heading(row);
      if (heading) {
        flush();
        // Long headings in capitals run onto the next line.
        const next = rows.findIndex((r, i) => i > at && r);
        if (next > 0 && capitals(row) && capitals(rows[next]) && !/^\d/.test(rows[next]) && !report.heading(rows[next])) {
          heading = report.heading(`${row} ${rows[next]}`) ?? heading;
          wrapped = next;
        }
        chapter = heading.chapter ?? chapter;
        section = heading.section ?? section;
        if (heading.keep) block.push(heading.keep);
        return;
      }
      block.push(row);
    });
    flush();
  });

  return toPassages(report.doc, units, (first) => `Page ${first.page}`).map((p) => {
    const note = report.notes?.[p.pdfPage];
    return note ? { ...p, text: `${note} ${p.text}` } : p;
  });
}
