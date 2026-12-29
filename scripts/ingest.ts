// Builds data/index.json from the policy and the files in corpus/. Needs pdftotext (Poppler) on PATH.
import { mkdirSync, writeFileSync } from "node:fs";
import { DOCUMENTS } from "../lib/documents";
import { embed, EMBED_MODEL } from "../lib/embed";
import type { Chunk, Passage, SearchIndex } from "../lib/types";
import { parseAbc } from "./sources/abc";
import { parseAisheTables } from "./sources/aishe-tables";
import { parseCollections } from "./sources/collections";
import { parseNep } from "./sources/nep";
import { parseMethodology, parseRankings } from "./sources/nirf";
import { parseReport, REPORTS } from "./sources/reports";
import { sentences, words } from "./sources/text";

const CHUNK_WORDS = 60; // size of an embedded piece: small pieces find buried sentences

// Split a passage into windows the embedding model can read in full.
function windows(text: string): string[] {
  const pieces = sentences(text).flatMap((s) => {
    // Tables have no sentence ends, so cut those by length.
    const all = s.split(/\s+/);
    return Array.from({ length: Math.ceil(all.length / CHUNK_WORDS) }, (_, i) =>
      all.slice(i * CHUNK_WORDS, (i + 1) * CHUNK_WORDS).join(" "),
    );
  });
  const result: string[] = [];
  let current = "";
  for (const piece of pieces) {
    if (current && words(current) + words(piece) > CHUNK_WORDS) {
      result.push(current);
      current = "";
    }
    current = current ? `${current} ${piece}` : piece;
  }
  if (current) result.push(current);
  return result;
}

// One byte per number, scaled so the largest uses the full range. Search renormalises.
function pack(vector: number[]): string {
  const max = Math.max(...vector.map(Math.abs));
  return Buffer.from(Int8Array.from(vector, (v) => Math.round((v / max) * 127)).buffer).toString("base64");
}

const passages: Passage[] = [
  ...parseNep(),
  ...REPORTS.flatMap(parseReport),
  ...parseAbc(),
  ...parseCollections(),
  ...parseAisheTables(),
  ...parseRankings(),
  ...parseMethodology(),
];
for (const [key, doc] of Object.entries(DOCUMENTS)) {
  const own = passages.filter((p) => p.doc === key);
  if (!own.length) throw new Error(`Nothing was read from ${doc.title}`);
  console.log(`${doc.short.padEnd(24)} ${String(own.length).padStart(4)} passages`);
}

const inputs = passages.flatMap((p, index) =>
  windows(p.text).map((text) => ({
    passage: index,
    text: `${DOCUMENTS[p.doc].short}. ${p.chapter}${p.section ? `, ${p.section}` : ""}. ${text}`,
  })),
);

console.log(`${passages.length} passages, ${inputs.length} chunks. Embedding...`);
const chunks: Chunk[] = [];
for (let i = 0; i < inputs.length; i += 16) {
  const batch = inputs.slice(i, i + 16);
  const vectors = await embed(batch.map((b) => b.text));
  batch.forEach((b, j) => chunks.push({ passage: b.passage, vector: pack(vectors[j]) }));
  if (i % 1600 === 0 && i) console.log(`  ${i} done`);
}

const index: SearchIndex = { model: EMBED_MODEL, passages, chunks };
mkdirSync("data", { recursive: true });
writeFileSync("data/index.json", JSON.stringify(index));
console.log("Wrote data/index.json");
