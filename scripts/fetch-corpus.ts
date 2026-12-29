// Downloads the APAAR and Academic Bank of Credits guides, the Education Committee's higher
// education reports and the 2026 Parliament answers on higher education, then lists them in
// corpus/sources.json for the ingest step. Files already downloaded are kept.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Source } from "./sources/manifest";

const GUIDES: [doc: "apaar" | "abcguide", title: string, url: string][] = [
  ["apaar", "Frequently asked questions", "https://cdn-apaar.dl6.in/apaar/faq/06-APAAR-FAQ-Eng_v1.pdf"],
  ["apaar", "General advisory", "https://cdn-apaar.dl6.in/apaar/info/APAAR_General_advisory.pdf"],
  ["apaar", "Key features", "https://cdn-apaar.dl6.in/resources/resoucre_files/01-APAAR-Key-Features-Eng.pdf"],
  ["apaar", "How an ID is created", "https://cdn-apaar.dl6.in/resources/resoucre_files/02-B-APAAR-ID-Process-Flow-WO-TollFree-Eng.pdf"],
  ["apaar", "Important information", "https://cdn-apaar.dl6.in/resources/resoucre_files/03-APAAR-Important-Information-Eng.pdf"],
  ["apaar", "Misconceptions", "https://cdn-apaar.dl6.in/resources/resoucre_files/04-APAAR-Misconception-Eng.pdf"],
  ["apaar", "Key decisions", "https://cdn-apaar.dl6.in/resources/resoucre_files/05-B-APAAR-Key-Decisions-Support-WO-TollFree-Eng.pdf"],
  ["abcguide", "Step by step guide for institutions", "https://abc.digilocker.gov.in/assets/resources/Step_by_Step_Guide_ABCID_Institutions.pdf"],
  ["abcguide", "Step by step guide for students", "https://abc.digilocker.gov.in/assets/resources/Step_by_Step_Guide_ABCID_Students.pdf"],
  ["abcguide", "User manual", "https://abc.digilocker.gov.in/assets/resources/Academic-Bank-of-Credits_User_Manual_V3.pdf"],
  ["abcguide", "UGC letter on implementation, 2022", "https://abc.digilocker.gov.in/assets/resources/0719410_ABC_001.pdf"],
  ["abcguide", "Letter for implementation", "https://abc.digilocker.gov.in/assets/resources/ABC%20Letter%20for%20Implementation.pdf"],
];

// Department-related Parliamentary Standing Committee on Education (Rajya Sabha).
const REPORT_NUMBERS = [362, 370, 371, 372, 375, 381, 382, 383];
const REPORT_LIST =
  "https://integration.rajyasabha.digital/committee-integration/api/v1/web/committee-reports?mstCommId=16&departmentId=&presentationYear=&search=&page=1&size=60&sortOn=reportNo&sortBy=desc&locale=en";

// The 2026 sessions.
const LOK_SABHA_SESSIONS = [7, 8, 9];
const RAJYA_SABHA_SESSIONS = [270, 271, 272];

// The listings give no department, so questions are picked by their subject line.
const HIGHER =
  /universit|college|higher|\bHEIs?\b|\bCEIs?\b|\bUGC\b|AICTE|\bIITs?\b|\bNITs?\b|\bIIMs?\b|IISER|IIIT|research|Ph\.?\s?D|doctoral|technical (education|institut)|engineering|medical entrance|NIRF|NAAC|accredit|\bNTA\b|\bNET\b|CUET|JEE|GATE|NEET|fellowship|education(al)? loan|loans?\b|vidyalaxmi|PM-?USHA|RUSA|SWAYAM|academic bank|APAAR|credit framework|faculty|professor|vice.?chancellor|campus|institutes? of (national importance|eminence)|foreign (students|universit)|central (educational )?institution|internship|placement/i;
const SCHOOL =
  /school|vidyalaya|navodaya|\bKVs?\b|KGBV|NCERT|CBSE|mid.?day|POSHAN|samagra|PM.?SHRI|literacy|ULLAS|anganwadi|board exam|DIKSHA|NIPUN|UDISE|children|class(es)? \d|girl child|RTE|right to education|SHRESHTA|sainik|PARAKH|teacher eligibility|\bTET\b|B\.?Ed|pupil/i;

const clean = (s: string) => s.replace(/&amp;/g, "&").replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&#\d+;/g, " ").replace(/\s+/g, " ").trim();
const isoDate = (s: string) => s.split(/[./]/).reverse().join("-"); // 09.03.2026 -> 2026-03-09

// The Parliament listings are large and sometimes slow, so each gets three goes.
async function json(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.warn(`Listing attempt ${attempt} failed (${(error as Error).message}): ${url}`);
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5000 * attempt));
    }
  }
}

type Download = Source & { from: string }; // "from" may be a short-lived signed address

async function listAll(): Promise<Download[]> {
  const found: Download[] = GUIDES.map(([doc, title, url]) => ({
    doc,
    title,
    url,
    from: url,
    file: `guides/${decodeURIComponent(path.posix.basename(url))}`,
  }));

  const reports = (await json(REPORT_LIST)).data.records;
  for (const number of REPORT_NUMBERS) {
    const report = reports.find((r: any) => r.reportNo === number);
    if (!report) throw new Error(`Report ${number} is not in the committee's list`);
    found.push({
      doc: "committee",
      title: clean(report.subjectOfTheReport),
      number,
      date: isoDate(report.dateOfPresentation),
      // The download address expires, so the app serves its own copy.
      url: `/reports/${number}.pdf`,
      from: report.url,
      file: `committee/${number}.pdf`,
    });
  }

  const question = (house: "Lok Sabha" | "Rajya Sabha", session: number, q: { no: number; type: string; date: string; subject: string; url?: string }) => {
    const subject = clean(q.subject ?? "");
    if (!q.url || !HIGHER.test(subject) || SCHOOL.test(subject)) return;
    const name = path.posix.basename(new URL(q.url).pathname);
    found.push({
      doc: "parliament",
      title: subject,
      house,
      number: q.no,
      kind: clean(q.type).toLowerCase(),
      date: isoDate(q.date),
      url: q.url,
      from: q.url,
      file: `questions/${house === "Lok Sabha" ? "ls" : "rs"}-${session}-${name}`,
    });
  };

  for (const session of LOK_SABHA_SESSIONS) {
    for (let page = 1; ; page++) {
      const body = await json(
        `https://sansad.in/api_ls/question/qetFilteredQuestionsAns?loksabhaNo=18&sessionNumber=${session}&pageNo=${page}&locale=en&pageSize=1000`,
      );
      const list = body[0]?.listOfQuestions ?? [];
      for (const q of list) {
        if (q.ministry?.trim().toUpperCase() !== "EDUCATION") continue;
        question("Lok Sabha", session, { no: q.quesNo, type: q.type, date: q.date, subject: q.subjects, url: q.questionsFilePath });
      }
      if (list.length < 1000) break;
    }
  }
  for (const session of RAJYA_SABHA_SESSIONS) {
    for (const q of await json(`https://rsdoc.nic.in/Question/Search_Questions?whereclause=ses_no=${session}`)) {
      if (q.min_name?.trim().toUpperCase() !== "EDUCATION") continue;
      question("Rajya Sabha", session, { no: q.qno, type: q.qtype, date: q.ans_date, subject: q.qtitle, url: q.files });
    }
  }
  return found;
}

async function save(item: Download): Promise<number> {
  const target = `corpus/${item.file}`;
  if (existsSync(target)) return 0;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(item.from, { signal: AbortSignal.timeout(180_000) });
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!res.ok || bytes.subarray(0, 5).toString() !== "%PDF-") throw new Error(`HTTP ${res.status}, not a PDF`);
      writeFileSync(target, bytes);
      return bytes.length;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
    }
  }
}

const items = await listAll();
for (const folder of ["guides", "committee", "questions"]) mkdirSync(`corpus/${folder}`, { recursive: true });
console.log(`${items.length} files listed. Downloading...`);

const queue = [...items];
const failed: Download[] = [];
let bytes = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        const size = await save(item);
        bytes += size;
      } catch (error) {
        failed.push(item);
        console.warn(`Failed: ${item.file} (${(error as Error).message})`);
      }
    }
  }),
);

const sources: Source[] = items.filter((i) => !failed.includes(i)).map(({ from, ...source }) => source);
writeFileSync("corpus/sources.json", JSON.stringify(sources, null, 1));
// The committee's own download links expire, so the app serves these reports itself.
mkdirSync("public/reports", { recursive: true });
for (const s of sources.filter((s) => s.doc === "committee")) copyFileSync(`corpus/${s.file}`, `public/reports/${s.number}.pdf`);
console.log(`Downloaded ${(bytes / 1e6).toFixed(0)} MB. ${sources.length} files listed in corpus/sources.json, ${failed.length} failed.`);
