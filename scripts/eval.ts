// Does search find the right passage? A smoke test on hand-written questions.
import { RESULTS, retrieve, type Mode } from "../lib/retrieve";
import type { Passage } from "../lib/types";

// A question, the document that answers it and a pattern the right passage contains.
const CASES: [string, Passage["doc"], RegExp][] = [
  // National Education Policy 2020
  ["How much of GDP should be spent on education?", "nep", /6% of GDP/],
  ["What is the enrolment target for higher education by 2035?", "nep", /50% by 2035/],
  ["Can someone who leaves a degree midway still get a certificate?", "nep", /certificate after completing 1 year/i],
  ["Who will regulate higher education?", "nep", /NHERC/],
  ["Can foreign universities open campuses in India?", "nep", /top 100 universities/i],
  ["What happens to standalone teacher training colleges?", "nep", /(substandard|stand-alone) .*teacher education|teacher education institutions/i],
  ["How will research be funded?", "nep", /National Research Foundation/],
  ["What qualification will a new teacher need by 2030?", "nep", /4-year integrated B\.Ed/],
  // National Credit Framework
  ["How many learning hours make one credit?", "ncrf", /30\) notional|30 notional|1200 (notional )?(learning )?hours/i],
  ["How many credits can a student earn in a year?", "ncrf", /40 credits/i],
  ["What NCrF level is a PhD?", "ncrf", /Doctoral degree 1200 40 8|PhD Level 8/i],
  ["Can work experience count towards credits?", "ncrf", /relevant experience/i],
  // PM-USHA
  ["How much money can a university get under PM-USHA?", "pmusha", /Unit Cost/],
  ["How are costs shared between the centre and states under PM-USHA?", "pmusha", /60:40/],
  ["Which colleges are eligible for PM-USHA grants?", "pmusha", /COLLEGES|colleges/],
  ["What is a MERU?", "pmusha", /MERU/],
  // PM-Vidyalaxmi
  ["Do I need collateral for an education loan?", "vidyalaxmi", /collateral/i],
  ["What family income qualifies for interest subvention?", "vidyalaxmi", /8 lakhs/i],
  ["How long is the moratorium on repayment?", "vidyalaxmi", /moratorium period/i],
  ["How large a loan gets a government credit guarantee?", "vidyalaxmi", /7\.5 lakhs/],
  // Academic Bank of Credits
  ["Which institutions can register with the Academic Bank of Credits?", "abc", /specially empowered/],
  ["How long are credits valid in the Academic Bank of Credits?", "abc", /seven years/],
  ["How does a student open an Academic Bank Account?", "abc", /Academic Bank Account/],
  // AISHE 2023-24
  ["What is the Gross Enrolment Ratio now?", "aishe", /30\.0/],
  ["How many students are enrolled in higher education?", "aishe", /4,50,01,123|4\.5 crore/i],
  ["How many universities are there in India?", "aishe", /1,289/],
  ["Which state has the most college students?", "aishe", /Uttar Pradesh/],
  ["What is the pupil teacher ratio?", "aishe", /Pupil.?Teacher Ratio|PTR/i],
  ["How many foreign students study in India?", "aishe", /58,134|foreign (students|nationals)/i],
  ["How many PhD students are there?", "aishe", /3\.44 lakh|Ph\.?D/i],
  // Guides, committee reports and Parliament answers
  ["Is an APAAR ID mandatory?", "apaar", /not mandatory|not compulsory/i],
  ["How can a college create student IDs in bulk?", "abcguide", /bulk/i],
  ["How much was allocated to the Department of Higher Education for 2026-27?", "committee", /55,727/],
  ["What did the committee recommend about priority sector lending for education loans?", "committee", /Priority Sector Lending/i],
  ["What did the committee say about strengthening the National Testing Agency?", "committee", /National Testing Agency|NTA/],
  ["Does reservation apply in private educational institutions?", "committee", /15\s?\(5\)/],
  ["How many universities are in rural areas?", "parliament", /545/],
  ["Has a bill for a single higher education regulator been introduced?", "parliament", /Viksit Bharat Shiksha Adhishthan/],
  ["How many APAAR IDs have been created in higher education?", "parliament", /crore APAAR IDs/i],
  ["What has the government said about caste discrimination on campuses?", "parliament", /caste/i],
  // AISHE statistical tables
  ["What is the pupil teacher ratio in Bihar?", "aishetables", /^Bihar\..*61\.08/],
  ["Which state has the highest Gross Enrolment Ratio?", "aishetables", /^Highest Gross Enrolment Ratio.*Puducherry/],
  ["How many foreign students come from Nepal?", "aishetables", /NEPAL.*13,999/],
  ["How many universities does Gujarat have?", "aishetables", /^Gujarat\b.*\b107\b|Gujarat 107/],
  ["What is the Gross Enrolment Ratio for Scheduled Tribe students in Jharkhand?", "aishetables", /^Jharkhand\..*ST/],
  ["How many women are enrolled in B.Tech?", "aishetables", /^B\.Tech.*901,816/],
  ["How many female students study MBBS?", "aishetables", /^M\.?B\.?B\.?S.*ALL: Male/],
  ["Which institutions top the NIRF 2025 Overall ranking?", "nirf", /^Top 10 of the NIRF 2025 Overall ranking/],
  ["How many private and government colleges are there in Karnataka?", "aishetables", /^Karnataka\..*Private/],
  // NIRF 2025 rankings and methodology
  ["What is the NIRF rank of Hindu College?", "nirf", /Hindu College.*(rank 1 in College|1\. Hindu College)|1\. Hindu College/],
  ["Which are the top law universities in the NIRF ranking?", "nirf", /National Law School of India University/],
  ["Where does IIT Madras rank in Engineering?", "nirf", /Indian Institute of Technology Madras.*(rank 1 in Engineering|Engineering)|Engineering ranking.*Indian Institute of Technology Madras/],
  ["Which are the best medical colleges according to NIRF?", "nirf", /Medical ranking.*All India Institute of Medical Sciences, Delhi/],
  ["Which engineering institutions in Kerala are ranked by NIRF?", "nirf", /in Kerala in the NIRF 2025 Engineering ranking/],
  ["What is the top state public university in the NIRF 2025 rankings?", "nirf", /Jadavpur University/],
  ["What weight does NIRF give to perception?", "nirfmethod", /Perception.*0\.1/],
  ["How is the faculty-student ratio scored in NIRF?", "nirfmethod", /FSR = 25/],
  ["Are open universities considered for NIRF ranking?", "nirfmethod", /Open Universities and Affiliating/],
];

// School questions, answered by numbered paragraphs of the policy.
const SCHOOL: [string, string[]][] = [
  ["What is the 5+3+3+4 school structure?", ["4.1", "4.2", "intro-10"]],
  ["Which language should young children be taught in?", ["4.11"]],
  ["What changes for Class 10 and 12 board exams?", ["4.37", "4.38"]],
  ["Will students learn coding at school?", ["4.23", "4.25"]],
  ["What is PARAKH?", ["4.41"]],
  ["How will children with disabilities be supported?", ["6.10", "6.11", "6.12"]],
  ["Will pupils get breakfast as well as lunch?", ["2.9"]],
  ["How will adults who cannot read be taught?", ["21.4", "21.5"]],
  ["By when must every child be able to read and do basic sums?", ["2.2"]],
  ["Is Sanskrit compulsory?", ["4.17"]],
  ["What stops private schools overcharging parents?", ["8.3", "8.5", "8.7"]],
  ["What is a school complex?", ["7.5", "7.6"]],
];

type Case = [string, (p: Passage) => boolean];
const ALL: Case[] = [
  ...CASES.map(([q, doc, pattern]): Case => [q, (p) => p.doc === doc && pattern.test(p.text)]),
  ...SCHOOL.map(([q, ids]): Case => [q, (p) => ids.includes(p.id)]),
];

for (const mode of ["bm25", "dense", "hybrid"] as Mode[]) {
  let hit3 = 0;
  let hitAll = 0;
  let reciprocal = 0;
  const misses: string[] = [];
  for (const [question, answers] of ALL) {
    const found = await retrieve(question, RESULTS, mode);
    const rank = found.findIndex(answers);
    if (rank < 0) misses.push(`${question} (got ${found.slice(0, 4).map((p) => p.id).join(", ")})`);
    else {
      hitAll++;
      if (rank < 3) hit3++;
      reciprocal += 1 / (rank + 1);
    }
  }
  const n = ALL.length;
  console.log(`${mode.padEnd(7)} top3 ${hit3}/${n}  top${RESULTS} ${hitAll}/${n}  MRR ${(reciprocal / n).toFixed(2)}`);
  for (const miss of misses) console.log(`  missed: ${miss}`);
}
