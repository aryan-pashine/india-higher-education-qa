import type { DocKey } from "./documents";

// A passage is the unit we cite: a numbered paragraph, clause or short run of text.
export type Passage = {
  id: string; // "4.11", "intro-2" (both from the policy), "aishe-12"
  doc: DocKey;
  label: string; // "Para 4.11", "Regulation 8.7", "Page 42"
  chapter: string;
  section?: string;
  page: number; // page number printed on the page, or 0 for a spreadsheet or web page
  pdfPage: number; // page index in the PDF file, for #page= links
  url?: string; // set when the passage is not on a page of the document's main PDF
  text: string;
};

// A chunk is the unit we embed. Long passages have several.
export type Chunk = {
  passage: number; // index into passages
  vector: string; // the embedding as base64 of one signed byte per number, to keep the file small
};

export type SearchIndex = {
  model: string;
  passages: Passage[];
  chunks: Chunk[];
};
