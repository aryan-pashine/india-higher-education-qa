// The Academic Bank of Credits Regulations 2021, from the pages of UGC's online compendium,
// with the clause that the First Amendment replaced swapped for the amended wording.
import { readFileSync } from "node:fs";
import type { Passage } from "../../lib/types";
import { joinLines, words } from "./text";

const PAGES = [555, 556, 557, 558, 559, 560, 561, 562];
const PAGE_URL = "https://www.ugc.gov.in/e-book/UGC_Regulation/files/basic-html/page";
const AMENDMENT_URL = "https://www.ugc.gov.in/pdfnews/5572622_Academic-Bank-of-Credits-Regulation.pdf#page=3";

// Transcribed from the gazette notification of 28 December 2021, which is a scan.
const AMENDED_7_1 =
  "7.1. Eligibility of institutions to register with the Academic Bank of Credits, as substituted by the First " +
  "Amendment of 28 December 2021: Universities and Autonomous Colleges satisfying sub-regulation (2) of " +
  "regulation 1 and the Institutions of National Importance as declared by the Government of India and specially " +
  "empowered by an Act of Parliament to confer or grant degrees. (This replaces the original clause, which also " +
  "required accreditation or a ranking.)";

const REGULATIONS: Record<string, string> = {
  "1": "Title, application and commencement",
  "2": "Definitions",
  "3": "The Academic Bank of Credits",
  "4": "Objectives",
  "5": "Organisation of the Academic Bank of Credits",
  "6": "Functions of the Academic Bank of Credits",
  "7": "Eligibility of institutions",
  "8": "How credits are deposited, transferred and redeemed",
  "9": "Monitoring, support and quality assurance",
  "10": "Consequences of violation",
  "11": "Interpretation",
  "12": "Power to remove difficulty",
};

// The page is one preformatted block per printed page, with running heads and a page number.
function pageLines(number: number): string[] {
  const html = readFileSync(`corpus/abc-regulations/page${number}.html`, "utf8");
  const body = html.slice(html.indexOf("<pre"), html.lastIndexOf("</pre>"));
  return body
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(
      (l) =>
        l &&
        !/^\d{3}$/.test(l) &&
        !/^(UGC Regulations|University Grants Commission)$/.test(l) &&
        !/^Regulations pertaining to Credits, Academic Programmes/.test(l),
    );
}

export function parseAbc(): Passage[] {
  type Clause = { regulation: string; id: string; page: number; url?: string; lines: string[] };
  const clauses: Clause[] = [];
  let regulation = 1;
  let current: Clause = { regulation: "1", id: "1", page: 554, lines: [] };
  const open = (id: string, page: number) => {
    if (current.lines.length) clauses.push(current);
    current = { regulation: String(regulation), id, page, lines: [] };
  };

  for (const number of PAGES) {
    const page = number - 1; // printed page numbers run one behind
    current.page ||= page;
    for (const line of pageLines(number)) {
      const top = line.match(/^(\d{1,2})\.\s+[A-Z]/);
      if (top && Number(top[1]) === regulation + 1) {
        regulation++;
        open(String(regulation), page);
      } else {
        const clause = line.match(/^(\d{1,2}\.\d{1,2})\.?(\s|$)/);
        if (clause && Number(clause[1].split(".")[0]) === regulation) open(clause[1], page);
      }
      current.lines.push(line);
    }
  }
  if (current.lines.length) clauses.push(current);

  const amended = clauses.findIndex((c) => c.id === "7.1");
  if (amended < 0) throw new Error("Could not find clause 7.1 of the credit bank regulations");
  clauses[amended] = { ...clauses[amended], lines: [AMENDED_7_1], url: AMENDMENT_URL, page: 3 };

  const passages: Passage[] = [];
  let group: Clause[] = [];
  const flush = () => {
    if (!group.length) return;
    const first = group[0];
    const url = first.url ?? `${PAGE_URL}${first.page + 1}.html`;
    passages.push({
      id: `abc-${passages.length + 1}`,
      doc: "abc",
      label: `Regulation ${first.id}`,
      chapter: REGULATIONS[first.regulation] ?? `Regulation ${first.regulation}`,
      page: first.page,
      pdfPage: 3,
      url,
      text: joinLines(group.map((c) => joinLines(c.lines))),
    });
    group = [];
  };
  for (const clause of clauses) {
    // The amended clause stands alone, so that it cites the amendment and nothing else.
    const previous = group[0];
    if (previous && (previous.regulation !== clause.regulation || previous.url || clause.url)) flush();
    group.push(clause);
    if (words(group.flatMap((c) => c.lines).join(" ")) >= 150) flush();
  }
  flush();
  return passages;
}
