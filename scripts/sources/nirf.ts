// NIRF India Rankings 2025 (corpus/nirf/rankings-2025.json, saved from nirfindia.org
// through the browser) and the methodology document in corpus/manual.
import { copyFileSync, readFileSync } from "node:fs";
import type { Passage } from "../../lib/types";
import { pdfPages, toPassages, words, type Unit } from "./text";

const RANKINGS = "corpus/nirf/rankings-2025.json";
const METHODOLOGY = "corpus/manual/NIRF Overall Methodology.pdf";
const BASE = "https://www.nirfindia.org/Rankings/2025/";
const LIMIT = 160; // words in one passage

type Institution = { name: string; city: string; state: string };
type Ranked = Institution & { id: string; rank: string; score?: string; params?: Record<string, string> };
type Category = {
  key: string;
  page: string;
  title: string;
  ranked: Ranked[];
  banded: { band: string; page: string; institutions: Institution[] }[];
};

const PARAMETERS: Record<string, string> = {
  TLR: "teaching, learning and resources",
  RPC: "research and professional practice",
  GO: "graduation outcomes",
  OI: "outreach and inclusivity",
  PERCEPTION: "perception",
};

const nameOf = (category: Category) => category.title.replace(/^.*?2025:\s*/, "");
const place = (i: Institution) => `${i.city}, ${i.state}`;
const scored = (r: Ranked) => (r.score ? ` (score ${r.score})` : "");

// Split a list into passages, repeating the introduction on each.
function pack(intro: string, items: string[]): string[] {
  const out: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const item of items) {
    if (current.length && size + words(item) > LIMIT) {
      out.push(`${intro} ${current.join("; ")}.`);
      current = [];
      size = 0;
    }
    current.push(item);
    size += words(item);
  }
  if (current.length) out.push(`${intro} ${current.join("; ")}.`);
  return out;
}

type Entry = { chapter: string; section: string; page: string; text: string };

// The ranking tables themselves, ten ranks at a time, then the rank bands.
function lists(category: Category): Entry[] {
  const chapter = `${nameOf(category)} ranking`;
  const out: Entry[] = [];
  for (let i = 0; i < category.ranked.length; i += 10) {
    const some = category.ranked.slice(i, i + 10);
    const range = `ranks ${some[0].rank} to ${some.at(-1)!.rank}`;
    out.push({
      chapter,
      section: i === 0 ? `top ${some.length}, ${range}` : range,
      page: category.page,
      text:
        `${i === 0 ? `Top ${some.length} of the` : "The"} NIRF 2025 ${chapter}, ${range}. ` +
        some.map((r) => `${r.rank}. ${r.name}, ${place(r)}${scored(r)}`).join(". ") +
        ".",
    });
  }
  for (const { band, page, institutions } of category.banded) {
    const intro = `NIRF 2025 ${chapter}, rank band ${band}, listed alphabetically without individual ranks:`;
    for (const text of pack(intro, institutions.map((i) => `${i.name} (${place(i)})`))) {
      out.push({ chapter, section: `rank band ${band}`, page, text });
    }
  }
  return out;
}

// Every ranked institution of one state within one category.
function states(category: Category): Entry[] {
  const chapter = `${nameOf(category)} ranking`;
  const byState = new Map<string, string[]>();
  const add = (state: string, item: string) => byState.set(state, [...(byState.get(state) ?? []), item]);
  for (const r of category.ranked) add(r.state, `${r.rank}. ${r.name}, ${r.city}`);
  for (const { band, institutions } of category.banded) {
    for (const i of institutions) add(i.state, `${i.name}, ${i.city} (band ${band})`);
  }
  return [...byState].flatMap(([state, items]) =>
    pack(`Ranked institutions in ${state} in the NIRF 2025 ${chapter}, best first:`, items).map((text) => ({
      chapter,
      section: state,
      page: category.page,
      text,
    })),
  );
}

// Everything the rankings say about one institution.
function profiles(categories: Category[]): Entry[] {
  type Profile = Institution & { ranks: string[]; scores: string[]; page: string };
  const byCode = new Map<string, Profile>();
  const byName = new Map<string, Profile>();
  const key = (i: Institution) => `${i.name} ${i.state}`.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  for (const category of categories) {
    for (const r of category.ranked) {
      // The ID ends in a code for the institution that is the same in every category.
      const code = r.id.split("-").slice(2).join("-");
      let profile = byCode.get(code);
      if (!profile) {
        profile = { name: r.name, city: r.city, state: r.state, ranks: [], scores: [], page: category.page };
        byCode.set(code, profile);
        byName.set(key(r), profile);
      }
      profile.ranks.push(`rank ${r.rank} in ${nameOf(category)}${scored(r)}`);
      if (r.params) {
        const figures = Object.entries(r.params).map(([p, v]) => `${PARAMETERS[p] ?? p} ${v}`);
        profile.scores.push(`${nameOf(category)} parameter scores out of 100: ${figures.join(", ")}.`);
      }
    }
  }
  // Rank-band lists give no ID, so match them on name and state.
  for (const category of categories) {
    for (const { band, page, institutions } of category.banded) {
      for (const i of institutions) {
        let profile = byName.get(key(i));
        if (!profile) {
          profile = { ...i, ranks: [], scores: [], page };
          byName.set(key(i), profile);
        }
        profile.ranks.push(`rank band ${band} in ${nameOf(category)}`);
      }
    }
  }

  return [...byName.values()].map((p) => ({
    chapter: "Institution ranks",
    section: p.name,
    page: p.page,
    text: [`${p.name} (${place(p)}) in NIRF India Rankings 2025: ${p.ranks.join("; ")}.`, ...p.scores].join(" "),
  }));
}

export function parseRankings(): Passage[] {
  const { categories }: { categories: Category[] } = JSON.parse(readFileSync(RANKINGS, "utf8"));
  const entries = [...categories.flatMap(lists), ...categories.flatMap(states), ...profiles(categories)];
  return entries.map(({ chapter, section, page, text }, i) => ({
    id: `nirf-${i + 1}`,
    doc: "nirf",
    label: section,
    chapter,
    section,
    page: 0, // web pages
    pdfPage: 0,
    url: BASE + page,
    text,
  }));
}

export function parseMethodology(): Passage[] {
  copyFileSync(METHODOLOGY, "public/nirf-methodology-2025.pdf");
  const units: Unit[] = [];
  let chapter = "Salient Features";
  let section: string | undefined;

  pdfPages(METHODOLOGY).forEach((page, index) => {
    const pdfPage = index + 1;
    // The cover, and a summary table that does not survive extraction.
    if (index === 0 || page.includes("Summary of Ranking Parameters")) return;
    // The table of parameters, their marks and weights has no heading of its own.
    if (page.trimStart().startsWith("S. No.")) chapter = "Parameters, marks and weights of the Overall ranking";
    for (const line of page.split("\n").map((l) => l.replace(/\s+/g, " ").trim())) {
      if (!line || line === ".") continue;
      const heading = line.match(/^[1-5]\. ?((?:Salient|Eligibility|Data Collection|Implementation|Errors|Teaching|Research|Graduation|Outreach|Perception)[^:(]*)/);
      // In the table of parameters the same names are rows, not headings.
      if (heading && !chapter.startsWith("Parameters,") || /^1\. Teaching/.test(line)) {
        chapter = heading![1].replace(/ \d\.\d.*$/, "").replace(/[–-]\s*$/, "").trim();
        section = undefined;
      }
      const part = line.match(/^([A-F])[.:] ([A-Z][^:•]{8,}?)(?::|$)/);
      if (part && !chapter.startsWith("Parameters,") && /\(|marks/i.test(line)) section = part[2].trim();
      units.push({ text: line, page: pdfPage, pdfPage, chapter, section });
    }
  });
  return toPassages("nirfmethod", units, (u) => `Page ${u.page}`);
}
