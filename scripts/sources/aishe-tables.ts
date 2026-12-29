// The statistical tables of AISHE 2023-24: one passage for each state, programme or
// country in each table, so a figure can be cited with its table and row.
import { copyFileSync, mkdirSync } from "node:fs";
import type { Passage } from "../../lib/types";
import { words } from "./text";
import { readSheets, type Sheet } from "./xlsx";

const SOURCE = "corpus/manual/AISHE Final Report 2023-24.xlsx";
const SERVED = "/aishe-2023-24-tables.xlsx";
const LIMIT = 180; // words in one passage

// Tables worth a "highest and lowest" passage, with the column to order by.
const ORDERED: { table: string; column: RegExp; measure: string }[] = [
  { table: "1", column: /^total\b/i, measure: "number of universities" },
  { table: "4", column: /colleges? per lakh/i, measure: "colleges per lakh population aged 18 to 23" },
  { table: "6", column: /^grand total > total$/i, measure: "total enrolment" },
  { table: "11", column: /^all[^>]*> total$/i, measure: "enrolment" },
  { table: "16", column: /^grand total > total$/i, measure: "number of foreign students" },
  { table: "19", column: /^all[^>]*> (total|both)$/i, measure: "Gross Enrolment Ratio" },
  { table: "20", column: /^all/i, measure: "Gender Parity Index" },
  { table: "25", column: /^all institutions > regular & distance/i, measure: "pupil teacher ratio" },
];

type Table = { title: string; number: string; columns: string[][]; rows: Row[] };
type Row = { name: string; group?: string; values: (number | string | undefined)[] };

const isTitle = (cell: string) => /^Table\s*\d/i.test(cell);
const isBareLabel = (cell: string) => /^Table\s*\d+\s*(\.?\s*\(\w+\)|[a-z])?\s*\.?$/i.test(cell);
const tableNumber = (title: string) => title.match(/^Table\s*(\d+\s*\.?\s*(?:\(\w+\)|[a-z]\b)?)/i)![1].replace(/[\s.]/g, "");

const NUMBER = /^-?\d+(\.\d+)?(E-?\d+)?$/i;

// Estimated figures carry long decimals. Counts are shown whole, ratios to two places.
function tidy(value: string): number | string {
  if (!NUMBER.test(value)) return value;
  const n = Number(value);
  return Math.abs(n) >= 200 ? Math.round(n) : Math.round(n * 100) / 100;
}

const show = (value: number | string) => (typeof value === "number" ? value.toLocaleString("en-GB") : value);

// The sheets put tables side by side. Which title each column falls under.
function titlesByColumn(row: string[], width: number): (string | undefined)[] {
  const cells = row.map((text, column) => ({ text, column })).filter((c) => c.text);
  const label = cells.find((c) => isBareLabel(c.text))?.text.replace(/\.?$/, ".");
  const full = cells.filter((c) => !isBareLabel(c.text));
  return Array.from({ length: width }, (_, column) => {
    const own = full.filter((c) => c.column <= column).at(-1) ?? full[0];
    if (!own) return undefined;
    return isTitle(own.text) || !label ? own.text : `${label} ${own.text}`;
  });
}

function readTables(sheet: Sheet): Table[] {
  // The row numbering the columns 1, 2, 3 ends the header.
  const end = sheet.rows.findIndex((r) => r.filter(Boolean).slice(0, 3).join(",") === "1,2,3");
  if (end < 1) throw new Error(`No header found in sheet ${sheet.name}`);
  const width = Math.max(...sheet.rows.slice(0, end + 1).map((r) => r.length));

  // A merged header cell speaks for every column and row it covers.
  const header = sheet.rows.slice(0, end).map((r) => Array.from({ length: width }, (_, c) => r[c] ?? ""));
  for (const m of sheet.merges) {
    if (m.top === 0 || m.top >= end) continue;
    for (let r = m.top; r <= Math.min(m.bottom, end - 1); r++) {
      for (let c = m.left; c <= Math.min(m.right, width - 1); c++) header[r][c] = header[m.top][m.left];
    }
  }
  const columns = Array.from({ length: width }, (_, c) =>
    header
      .slice(1)
      .map((r) => r[c].replace(/\s+/g, " ").trim())
      .filter((v, i, all) => v && v !== all[i - 1]),
  );

  const data = sheet.rows.slice(end + 1);
  const serial = /^s[il]\.?\s*no/i.test(columns[0]?.[0] ?? "") ? 1 : 0;
  // Name columns run up to the first column that is mostly numbers.
  let first = serial;
  while (first < width - 1) {
    const cells = data.map((r) => r[first]).filter(Boolean);
    const numbers = cells.filter((v) => NUMBER.test(v) && !/^\d{4}-\d\d$/.test(v)).length;
    if (cells.length && numbers / cells.length > 0.5) break;
    first++;
  }

  let titles = titlesByColumn(sheet.rows[0], width);
  const tables = new Map<string, Table>();
  let carried = "";
  let group: string | undefined;

  for (const row of data) {
    if (row.some((c) => c && isTitle(c))) {
      titles = titlesByColumn(row, width);
      group = undefined;
      continue;
    }
    let names = row.slice(serial, first).map((v) => v ?? "");
    // In the discipline tables the broad group is written once, above its subjects.
    if (names.length === 2) {
      if (names[0]) carried = names[0];
      else if (names[1]) names = [carried, names[1]];
    }
    let name = [...new Set(names.filter(Boolean))].join(", ");
    if (!name && serial && row[0] && !NUMBER.test(row[0])) name = row[0];
    if (!name) continue;

    const values = Array.from({ length: width }, (_, c) => (c >= first && row[c] ? tidy(row[c]) : undefined));
    if (values.every((v) => v === undefined)) {
      if (name.length < 80) group = name; // a heading for the year rows below it
      continue;
    }
    const year = /^\d{4}-\d\d$/.test(name);
    if (!year) group = undefined;

    for (const title of new Set(titles.slice(first).filter((t): t is string => Boolean(t)))) {
      const own = values.map((v, c) => (titles[c] === title ? v : undefined));
      if (own.every((v) => v === undefined)) continue;
      let table = tables.get(title);
      if (!table) tables.set(title, (table = { title, number: tableNumber(title), columns, rows: [] }));
      table.rows.push({ name, group: year ? group : undefined, values: own });
    }
  }
  return [...tables.values()];
}

// "Under Graduate: Male 12, Female 14; Ph.D.: Male 1, Female 2."
function describe(columns: string[][], values: Row["values"]): string[] {
  const groups = new Map<string, string[]>();
  values.forEach((value, c) => {
    if (value === undefined) return;
    const path = columns[c];
    const key = path.length > 1 ? path.slice(0, -1).join(", ") : "";
    const own = groups.get(key) ?? [];
    own.push(`${path.at(-1) ?? ""} ${show(value)}`.trim());
    groups.set(key, own);
  });
  return [...groups].map(([key, own]) => `${key ? `${key}: ` : ""}${own.join(", ")}.`);
}

// Pack lines into passages, each one starting with the row's name.
function pack(name: string, lines: string[]): string[] {
  const out: string[] = [];
  let current = "";
  for (const line of lines) {
    if (current && words(current) + words(line) > LIMIT) {
      out.push(current);
      current = "";
    }
    current = current ? `${current} ${line}` : `${name}. ${line}`;
  }
  if (current) out.push(current);
  return out;
}

type Entry = { table: Table; section: string; text: string };

function rowEntries(table: Table): Entry[] {
  // Trend tables have a row for each year under each state.
  const trend = table.rows.some((r) => /^\d{4}-\d\d$/.test(r.name));
  const bySubject = new Map<string, Row[]>();
  for (const row of table.rows) {
    const subject = trend ? (row.group ?? "All India") : row.name;
    bySubject.set(subject, [...(bySubject.get(subject) ?? []), row]);
  }

  return [...bySubject].flatMap(([subject, rows]) => {
    let lines: string[];
    if (!trend) {
      lines = rows.flatMap((r) => describe(table.columns, r.values));
    } else {
      // One line for each column group, giving every year, so a trend stays together.
      const groups = new Map<string, number[]>();
      table.columns.forEach((path, c) => {
        if (!rows.some((r) => r.values[c] !== undefined)) return;
        const key = path.length > 1 ? path.slice(0, -1).join(", ") : "";
        groups.set(key, [...(groups.get(key) ?? []), c]);
      });
      lines = [...groups].map(([key, own]) => {
        const years = rows.map((r) => {
          const figures = own
            .filter((c) => r.values[c] !== undefined)
            .map((c) => (own.length > 1 ? `${table.columns[c].at(-1)} ${show(r.values[c]!)}` : show(r.values[c]!)));
          return figures.length ? `${r.name}: ${figures.join(", ")}` : "";
        });
        return `${key ? `${key.replace(/\.$/, "")}. ` : ""}${years.filter(Boolean).join("; ")}.`;
      });
    }
    return pack(subject, lines).map((text) => ({ table, section: subject, text }));
  });
}

function orderedEntries(tables: Table[]): Entry[] {
  return ORDERED.map(({ table: number, column, measure }) => {
    const table = tables.find((t) => t.number === number);
    const c = table?.columns.findIndex((path, i) => column.test(path.join(" > ")) && table.rows.some((r) => r.values[i] !== undefined));
    if (!table || c === undefined || c < 0) throw new Error(`No "${measure}" column found in table ${number}`);
    const ordered = table.rows
      .filter((r) => !/total|all india/i.test(r.name) && typeof r.values[c] === "number")
      .sort((a, b) => (b.values[c] as number) - (a.values[c] as number));
    const list = (rows: Row[]) => rows.map((r) => `${r.name} ${show(r.values[c]!)}`).join("; ");
    const india = table.rows.find((r) => /all india|grand total/i.test(r.name))?.values[c];
    return {
      table,
      section: `highest and lowest ${measure}`,
      text:
        `Highest ${measure}, 2023-24 (${table.columns[c].join(", ")}): ${list(ordered.slice(0, 10))}. ` +
        `Lowest: ${list(ordered.slice(-5).reverse())}.` +
        (india === undefined ? "" : ` All India: ${show(india)}.`),
    };
  });
}

export function parseAisheTables(): Passage[] {
  const tables = readSheets(SOURCE).flatMap(readTables);
  mkdirSync("public", { recursive: true });
  copyFileSync(SOURCE, `public${SERVED}`);

  return [...orderedEntries(tables), ...tables.flatMap(rowEntries)].map(({ table, section, text }, i) => ({
    id: `aishetables-${i + 1}`,
    doc: "aishetables",
    label: `Table ${table.number}`,
    chapter: table.title.replace(/\s+/g, " "),
    section,
    page: 0, // a spreadsheet has no pages
    pdfPage: 0,
    url: SERVED,
    text,
  }));
}
