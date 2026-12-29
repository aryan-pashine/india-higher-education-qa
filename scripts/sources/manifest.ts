// One downloaded file, as listed in corpus/sources.json by scripts/fetch-corpus.ts.
export type Source = {
  doc: "apaar" | "abcguide" | "committee" | "parliament";
  title: string; // guide name, report subject or question subject
  url: string; // where a reader can open it
  file: string; // path under corpus/
  date?: string; // YYYY-MM-DD
  number?: number; // report or question number
  house?: "Lok Sabha" | "Rajya Sabha";
  kind?: string; // "starred" or "unstarred"
};
