// Hybrid search: meaning (embeddings) first, topped up with keyword (BM25) matches.
import { readFileSync } from "node:fs";
import path from "node:path";
import { DOCUMENTS, type DocKey } from "./documents";
import { embed, QUERY_PREFIX } from "./embed";
import type { Passage, SearchIndex } from "./types";

export const RESULTS = 12;
// Result slots reserved for keyword matches that meaning search did not pick.
const KEYWORD_SLOTS = 3;

// Table rows, rankings, Parliament answers and committee reports far outnumber
// everything else, so each gets a limited share of the results.
export const CAPS: Partial<Record<DocKey, number>> = { aishetables: 4, nirf: 4, parliament: 3, committee: 3 };

export type Mode = "hybrid" | "dense" | "bm25";

const STOPWORDS = new Set(
  "a about an and are as at be been by can does for from has have how in into is it its of on or says say should that the their there this to was what when which who will with would policy".split(" "),
);

// The tables say "Female" where people ask about women.
const SAME_WORD: Record<string, string> = { women: "female", woman: "female", men: "male" };

function tokens(text: string): string[] {
  // "B.Tech" and "Ph.D" are one word each, the same as "BTech" and "PhD".
  const joined = text.replace(/\b([A-Za-z]{1,3})\.(?=[A-Za-z])/g, "$1");
  return (joined.toLowerCase().match(/[a-z0-9]+(?:\.[0-9]+)*/g) ?? [])
    .filter((t) => !STOPWORDS.has(t))
    .map((t) => SAME_WORD[t] ?? t)
    .map((t) => (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
}

function load() {
  const file = path.join(process.cwd(), "data", "index.json");
  const index: SearchIndex = JSON.parse(readFileSync(file, "utf8"));
  const docs = index.passages.map((p) => {
    const counts = new Map<string, number>();
    // The document's name is searchable, so "under PM-USHA" or "AISHE" finds the right source.
    const all = tokens(`${DOCUMENTS[p.doc].short} ${p.chapter} ${p.section ?? ""} ${p.text}`);
    for (const t of all) counts.set(t, (counts.get(t) ?? 0) + 1);
    return { counts, length: all.length };
  });
  const df = new Map<string, number>();
  for (const doc of docs) for (const t of doc.counts.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const averageLength = docs.reduce((sum, d) => sum + d.length, 0) / docs.length;
  return { index, docs, df, averageLength, vectors: index.chunks.map((c) => unpack(c.vector)) };
}

function unpack(packed: string): Float32Array {
  const bytes = Buffer.from(packed, "base64");
  const vector = Float32Array.from(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length));
  const length = Math.hypot(...vector);
  return vector.map((v) => v / length);
}

let cache: ReturnType<typeof load> | undefined;

function bm25(query: string): number[] {
  const { docs, df, averageLength } = (cache ??= load());
  const k1 = 1.5;
  const b = 0.75;
  const terms = [...new Set(tokens(query))];
  return docs.map((doc) =>
    terms.reduce((score, term) => {
      const tf = doc.counts.get(term);
      if (!tf) return score;
      const n = df.get(term)!;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      return score + (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * doc.length) / averageLength));
    }, 0),
  );
}

async function dense(query: string): Promise<number[]> {
  const { index, vectors } = (cache ??= load());
  const [q] = await embed([QUERY_PREFIX + query]);
  const best = new Array<number>(index.passages.length).fill(-1);
  index.chunks.forEach((chunk, n) => {
    // Vectors are normalised, so the dot product is the cosine similarity.
    const score = vectors[n].reduce((sum, v, i) => sum + v * q[i], 0);
    if (score > best[chunk.passage]) best[chunk.passage] = score;
  });
  return best;
}

function ranked(scores: number[]): number[] {
  return scores
    .map((score, i) => ({ score, i }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.i);
}

// "What does para 11.9 say?" should return 11.9 of the policy whatever the search thinks.
function namedParagraphs(query: string, passages: Passage[]): number[] {
  const mentions = query.matchAll(/\b(?:para(?:graph)?|section|clause)\s*(\d{1,2}(?:\.\d{1,2}){1,2})/gi);
  return [...mentions]
    .map((m) => passages.findIndex((p) => p.id === m[1]))
    .filter((i) => i >= 0);
}

// A question asking for numbers about a degree gets that degree's rows from the AISHE
// programme tables. Both searches tend to pass them over for shorter or similar rows.
function namedProgrammes(query: string, passages: Passage[]): number[] {
  if (!/how many|number|enrol|students|women|female|\bmen\b|\bmale|pass(ed)?[ -]?out/i.test(query)) return [];
  return passages.flatMap((p, i) => {
    if (p.doc !== "aishetables" || !/program/i.test(p.chapter)) return [];
    // "B.Tech.-Bachelor of Technology" is asked for as "B.Tech" or "BTech".
    const short = (p.section ?? "").split(/\s*-\s*(?=Bachelor|Master|Doctor)/)[0];
    const letters = short.replace(/[^A-Za-z]/g, "");
    if (!(short.includes(".") || /^[A-Z]{3,}$/.test(short)) || letters.length < 2) return [];
    // Two letters must be capitals, or "be" and "me" would count as degrees.
    const spelling = [...letters].join("\\.? ?");
    const pattern = new RegExp(`(?<![A-Za-z.-])${spelling}(?![A-Za-z-]|\\.[A-Za-z])`, letters.length > 2 ? "i" : "");
    return pattern.test(query) ? [i] : [];
  });
}

// NIRF categories as a question might name them, the narrower ones first.
const CATEGORIES: [RegExp, string][] = [
  [/state public universit/i, "State Public Universities"],
  [/open universit/i, "Open University"],
  [/skill universit/i, "Skill University"],
  [/\bSDG|sustainable development/i, "SDG Institutions"],
  [/innovation/i, "Innovation"],
  [/agricultur/i, "Agriculture and Allied Sectors"],
  [/architecture|planning/i, "Architecture and Planning"],
  [/\blaw\b/i, "Law"],
  [/dental/i, "Dental"],
  [/medical/i, "Medical"],
  [/pharmacy/i, "Pharmacy"],
  [/management|business school|\bMBA\b/i, "Management"],
  [/engineering/i, "Engineering"],
  [/research/i, "Research Institutions"],
  [/\bcolleges?\b/i, "College"],
  [/universit/i, "University"],
];

// "Who tops the NIRF law ranking?" wants the head of that list. A list of names reads
// like nothing in particular to either search.
function topRanked(query: string, passages: Passage[]): number[] {
  if (!/\bnirf\b|\brank/i.test(query) || !/\b(tops?|best|first|leading|highest)\b|number one/i.test(query)) return [];
  const category = CATEGORIES.find(([pattern]) => pattern.test(query))?.[1] ?? "Overall";
  const i = passages.findIndex(
    (p) => p.doc === "nirf" && p.chapter === `${category} ranking` && p.section?.startsWith("top "),
  );
  return i < 0 ? [] : [i];
}

export async function retrieve(query: string, k = RESULTS, mode: Mode = "hybrid"): Promise<Passage[]> {
  const { index } = (cache ??= load());
  const meaning = mode === "bm25" ? [] : ranked(await dense(query));
  const keyword = mode === "dense" ? [] : ranked(bm25(query));

  const picked: number[] = [];
  const used: Partial<Record<DocKey, number>> = {};
  // held: how many of a capped source's slots to leave for a later call.
  const take = (candidates: number[], upTo: number, held = 0) => {
    for (const i of candidates) {
      if (picked.length >= upTo) return;
      const { doc } = index.passages[i];
      // Some tables repeat a row word for word, for all students and for regular ones.
      const repeated = picked.some((p) => index.passages[p].text === index.passages[i].text);
      if (repeated || (used[doc] ?? 0) >= (CAPS[doc] ?? k + held) - held) continue;
      picked.push(i);
      used[doc] = (used[doc] ?? 0) + 1;
    }
  };
  take(namedParagraphs(query, index.passages), k);
  take(topRanked(query, index.passages), k);
  take(namedProgrammes(query, index.passages), picked.length + 3);
  // In a combined search each capped source keeps one slot for its best keyword match.
  if (mode === "hybrid") take(meaning, k - KEYWORD_SLOTS, 1);
  take(keyword, k);
  take(meaning, k);
  return picked.map((i) => index.passages[i]);
}
