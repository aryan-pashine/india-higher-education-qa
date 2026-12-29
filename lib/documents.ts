// The documents the tool answers from. Safe to import in the browser.
export const DOCUMENTS = {
  nep: {
    title: "National Education Policy 2020",
    short: "NEP 2020",
    date: "July 2020",
    kind: "Policy",
    url: "/nep-2020.pdf",
  },
  ncrf: {
    title: "National Credit Framework",
    short: "Credit Framework",
    date: "April 2023",
    kind: "Framework",
    url: "https://www.ugc.gov.in/pdfnews/9028476_Report-of-National-Credit-Framework.pdf",
  },
  pmusha: {
    title: "PM-USHA Guidelines",
    short: "PM-USHA",
    date: "June 2023",
    kind: "Scheme guidelines",
    url: "https://pmusha.education.gov.in/pm-usha/assets/docs/PM%20USHA%20Final%20Guidelines.pdf",
  },
  vidyalaxmi: {
    title: "PM-Vidyalaxmi Scheme Guidelines",
    short: "PM-Vidyalaxmi",
    date: "2024",
    kind: "Scheme guidelines",
    url: "https://static.investindia.gov.in/s3fs-public/2025-03/pm_vidyalaxmi_scheme_guidelines.pdf",
  },
  abc: {
    title: "UGC Academic Bank of Credits Regulations",
    short: "Credit Bank Regulations",
    date: "2021, amended December 2021",
    kind: "Regulations",
    url: "https://www.ugc.gov.in/e-book/UGC_Regulation/files/basic-html/page555.html",
  },
  aishe: {
    title: "All India Survey on Higher Education 2023-24",
    short: "AISHE 2023-24",
    date: "published 2026",
    kind: "Statistics",
    url: "https://cdnbbsr.s3waas.gov.in/s392049debbe566ca5782a3045cf300a3c/uploads/2026/07/202607131602421770.pdf",
  },
  aishetables: {
    title: "All India Survey on Higher Education 2023-24, statistical tables",
    short: "AISHE Tables",
    date: "2023-24",
    kind: "Statistical tables",
    url: "/aishe-2023-24-tables.xlsx",
  },
  nirf: {
    title: "NIRF India Rankings 2025",
    short: "NIRF Rankings",
    date: "2025",
    kind: "Institution rankings",
    url: "https://www.nirfindia.org/Rankings/2025/Ranking.html",
  },
  nirfmethod: {
    title: "NIRF 2025 ranking methodology for the Overall category",
    short: "NIRF Methodology",
    date: "2025",
    kind: "Ranking methodology",
    url: "/nirf-methodology-2025.pdf",
  },
  apaar: {
    title: "APAAR ID guides",
    short: "APAAR ID",
    date: "as published by December 2026",
    kind: "Ministry of Education guides",
    url: "https://apaar.education.gov.in/resource",
  },
  abcguide: {
    title: "Academic Bank of Credits user guides",
    short: "Credit Bank Guides",
    date: "as published by December 2026",
    kind: "Guides and UGC letters",
    url: "https://abc.digilocker.gov.in/resources",
  },
  committee: {
    title: "Rajya Sabha Education Committee reports on higher education",
    short: "Committee Reports",
    date: "2025 and 2026",
    kind: "Parliamentary committee reports",
    url: "https://sansad.in/rs/committees/16?departmentally-related-standing-committees",
  },
  parliament: {
    title: "Parliament answers from the Ministry of Education on higher education",
    short: "Parliament Answers",
    date: "2026 sessions",
    kind: "Lok Sabha and Rajya Sabha questions",
    url: "https://sansad.in/ls/questions/questions-and-answers",
  },
} as const;

export type DocKey = keyof typeof DOCUMENTS;

// Where a passage can be read in the original.
export function sourceLink(passage: { doc: DocKey; pdfPage: number; url?: string }): string {
  return passage.url ?? `${DOCUMENTS[passage.doc].url}#page=${passage.pdfPage}`;
}
