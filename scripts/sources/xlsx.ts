// Just enough of the .xlsx format to read cell values and merged ranges.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

export type Sheet = {
  name: string;
  rows: string[][]; // by row then column, empty string where there is no value
  merges: { top: number; left: number; bottom: number; right: number }[];
};

// An .xlsx file is a zip archive of XML parts.
function unzip(file: string): (part: string) => string {
  const bytes = readFileSync(file);
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error(`${file} is not a zip archive`);
  const parts = new Map<string, { method: number; size: number; offset: number }>();
  let at = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    const nameLength = bytes.readUInt16LE(at + 28);
    parts.set(bytes.toString("utf8", at + 46, at + 46 + nameLength), {
      method: bytes.readUInt16LE(at + 10),
      size: bytes.readUInt32LE(at + 20),
      offset: bytes.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return (name) => {
    const part = parts.get(name);
    if (!part) return "";
    const start = part.offset + 30 + bytes.readUInt16LE(part.offset + 26) + bytes.readUInt16LE(part.offset + 28);
    const data = bytes.subarray(start, start + part.size);
    return (part.method === 8 ? inflateRawSync(data) : data).toString("utf8");
  };
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/_x000D_/g, " ")
    .replace(/&amp;/g, "&");

const textOf = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decode(m[1])).join("");

const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

// "BC12" -> row 11, column 54
function position(ref: string): { row: number; column: number } {
  const [, letters, digits] = ref.match(/^([A-Z]+)(\d+)$/)!;
  const column = [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return { row: Number(digits) - 1, column };
}

export function readSheets(file: string): Sheet[] {
  const read = unzip(file);
  const shared = [...read("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const targets = new Map(
    [...read("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s[^>]*>/g)].map((m) => [
      attribute(m[0], "Id"),
      attribute(m[0], "Target")!.replace(/^\/?(xl\/)?/, "xl/"),
    ]),
  );

  return [...read("xl/workbook.xml").matchAll(/<sheet\s[^>]*>/g)]
    .filter((m) => !/state="(hidden|veryHidden)"/.test(m[0]))
    .map((m) => {
      const xml = read(targets.get(attribute(m[0], "r:id"))!);
      const rows: string[][] = [];
      for (const cell of xml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const [, attributes, inner = ""] = cell;
        const type = attribute(` ${attributes}`, "t");
        const raw = inner.match(/<v>([^<]*)<\/v>/)?.[1];
        const value =
          type === "s" ? (raw === undefined ? "" : shared[Number(raw)]) : type === "inlineStr" ? textOf(inner) : decode(raw ?? "");
        if (!value.trim()) continue;
        const { row, column } = position(attribute(` ${attributes}`, "r")!);
        (rows[row] ??= [])[column] = value.replace(/\s+/g, " ").trim();
      }
      const merges = [...xml.matchAll(/<mergeCell\s+ref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map((merge) => {
        const from = position(merge[1]);
        const to = position(merge[2]);
        return { top: from.row, left: from.column, bottom: to.row, right: to.column };
      });
      return {
        name: decode(attribute(m[0], "name")!).trim(),
        rows: Array.from(rows, (row) => Array.from(row ?? [], (v) => v ?? "")),
        merges,
      };
    });
}
