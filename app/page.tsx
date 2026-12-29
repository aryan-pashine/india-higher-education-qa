"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { citedNumbers } from "@/lib/citations";
import { DOCUMENTS, sourceLink } from "@/lib/documents";
import type { Passage } from "@/lib/types";

// Short enough to sit in a few lines under the question box.
const EXAMPLES = [
  "What is the Gross Enrolment Ratio and its target?",
  "Who tops the NIRF 2025 Overall ranking?",
  "What is the pupil teacher ratio in Bihar?",
  "Who gets help with education loan interest?",
  "Is an APAAR ID compulsory?",
  "What did a parliamentary committee say about the National Testing Agency?",
];

// Sources whose label says more than a page number.
const LABELLED = new Set(["nep", "abc", "aishetables", "nirf", "committee", "parliament"]);

// Renders bold text and citation links. Builds elements, never raw HTML.
function inline(text: string, sources: Passage[]): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[\d+(?:\s*,\s*\d+)*\])/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{inline(part.slice(2, -2), sources)}</strong>;
    }
    if (/^\[\d/.test(part)) {
      return (
        <span key={i} className="cites">
          {(part.match(/\d+/g) ?? []).map((n) => {
            const source = sources[Number(n) - 1];
            return source ? (
              <a key={n} className="cite" href={`#source-${n}`} title={`${DOCUMENTS[source.doc].short}, ${source.page ? `page ${source.page}` : source.label}`}>
                {n}
              </a>
            ) : null;
          })}
        </span>
      );
    }
    return part;
  });
}

function Answer({ text, sources, live }: { text: string; sources: Passage[]; live: boolean }) {
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  const endList = () => {
    if (!items.length) return;
    blocks.push(
      <ul key={blocks.length}>
        {items.map((item, i) => (
          <li key={i}>{inline(item, sources)}</li>
        ))}
      </ul>,
    );
    items = [];
  };
  for (const line of text.split("\n")) {
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    if (bullet) {
      items.push(bullet[1]);
    } else if (line.trim()) {
      endList();
      blocks.push(<p key={blocks.length}>{inline(line.replace(/^#+\s*/, ""), sources)}</p>);
    }
  }
  endList();
  return <div className={live ? "answer live" : "answer"}>{blocks}</div>;
}

// What is happening while there is no answer yet. Both steps follow real events from
// the server: the passages arriving, then the first words of the answer.
function Progress({ passages, seconds }: { passages: number; seconds: number }) {
  const steps = [
    passages
      ? { state: "done", label: `Found ${passages} passages` }
      : { state: "active", label: `Searching ${Object.keys(DOCUMENTS).length} sources` },
    { state: passages ? "active" : "waiting", label: "Writing the answer" },
  ];
  return (
    <>
      <div className="progress">
        <ol>
          {steps.map((step, i) => (
            <li key={i} className={step.state}>
              <span className="mark" aria-hidden="true">
                {step.state === "done" && (
                  <svg viewBox="0 0 16 16">
                    <path d="M3 8.5 6.5 12 13 4.5" />
                  </svg>
                )}
              </span>
              <span key={step.label} className="label">
                {step.label}
              </span>
            </li>
          ))}
        </ol>
        <span className="clock" aria-hidden="true">
          <span key={seconds}>{seconds}</span>s
        </span>
        <p>{seconds < 12 ? "This can take up to half a minute." : "Still working. The model may be busy."}</p>
      </div>
      <div className="skeleton" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
    </>
  );
}

function Suggestions({ label, questions, onAsk }: { label: string; questions: string[]; onAsk: (q: string) => void }) {
  return (
    <div className="tries">
      <span>{label}</span>
      <ul>
        {questions.map((q) => (
          <li key={q}>
            <button type="button" onClick={() => onAsk(q)}>
              {q}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Home() {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState(""); // the question being answered; empty on the front page
  const [seconds, setSeconds] = useState(0);
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Passage[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250);
    return () => clearInterval(timer);
  }, [busy]);

  // Back to the front page, dropping any answer still on its way.
  function startOver() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setAsked("");
    setQuestion("");
    setAnswer("");
    setSources([]);
    setMessage("");
    window.scrollTo({ top: 0 });
  }

  async function ask(text: string) {
    if (!text.trim() || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setQuestion(text);
    setAsked(text);
    setSeconds(0);
    // Closes a phone's keyboard, and brings the result into view from wherever the click was.
    input.current?.blur();
    window.scrollTo({ top: 0 });
    setAnswer("");
    setSources([]);
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: text }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const failed = await response.json().catch(() => null);
        throw new Error(failed?.error ?? "Something went wrong. Please try again.");
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        pending += value;
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          const event = JSON.parse(line);
          if (event.type === "sources") setSources(event.sources);
          else if (event.type === "text") setAnswer((a) => a + event.text);
          else if (event.type === "restart") setAnswer("");
          else setMessage(event.message);
        }
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      if (request.current === controller) setBusy(false);
    }
  }

  const cited = citedNumbers(answer);

  return (
    <main className={asked ? "asked" : undefined}>
      <div className="mast">
        <span className="hindi" lang="hi">
          उच्च शिक्षा
        </span>
        <span>Unofficial question and answer tool</span>
      </div>

      {asked ? (
        <header className="slim">
          <h1>
            Ask about <span className="accent">Higher Education</span> in India
          </h1>
          <button type="button" onClick={startOver}>
            Start over
          </button>
        </header>
      ) : (
          <header className="hero">
            <div className="title">
              <h1>
                <span className="line">
                  <span>Ask about</span>
                </span>
                <span className="line">
                  <span>Higher Education</span>
                </span>
                <span className="line">
                  <span className="accent">in India</span>
                </span>
              </h1>
              <p className="lede">
                Answers come only from official sources, from the whole National Education Policy to this year&apos;s answers
                in Parliament, with the source and page for each claim.
              </p>
            </div>
            <div className="poster">
              {/* "Shiksha", education. Decorative: "higher education" is in the masthead. */}
              <span className="glyph" lang="hi" aria-hidden="true">
                शिक्षा
              </span>
              <dl>
                <div>
                  <dt>Sources</dt>
                  <dd>{Object.keys(DOCUMENTS).length}</dd>
                </div>
                <div>
                  <dt>Dated</dt>
                  <dd>2020 to 2026</dd>
                </div>
                <div>
                  <dt>Statistics</dt>
                  <dd>2023-24</dd>
                </div>
              </dl>
            </div>
          </header>
      )}

      <form
        className={busy ? "band ask-band busy" : "band ask-band"}
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) ask(question);
          else input.current?.focus();
        }}
      >
        <label className="side" htmlFor="question">
          {asked ? "Your question" : "Ask your question"}
        </label>
        <div>
          <div className="row">
            <div className="field">
              <svg className="lens" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10" cy="10" r="6.5" />
                <path d="M15 15l6 6" />
              </svg>
              <input
                id="question"
                ref={input}
                value={question}
                placeholder={asked ? "Ask another question" : "Type your question here"}
                maxLength={500}
                autoComplete="off"
                enterKeyHint="search"
                onChange={(e) => setQuestion(e.target.value)}
              />
              {question && !busy && (
                <button
                  type="button"
                  className="clear"
                  aria-label="Clear the question"
                  onClick={() => {
                    setQuestion("");
                    input.current?.focus();
                  }}
                >
                  ×
                </button>
              )}
            </div>
            <button type="submit" className="ask" disabled={busy}>
              <span key={busy ? "busy" : "idle"} className="swap">
                {busy && <i className="spinner" aria-hidden="true" />}
                {busy ? "Working" : "Ask"}
              </span>
            </button>
          </div>
          {!asked && <Suggestions label="Try" questions={EXAMPLES} onAsk={ask} />}
        </div>
      </form>

      <div aria-live="polite">
        {asked && (
          <section className="band">
            <h2 className="side">Answer</h2>
            <div>
              {message && <p className="notice">{message}</p>}
              {answer ? (
                <Answer text={answer} sources={sources} live={busy} />
              ) : (
                busy && <Progress passages={sources.length} seconds={seconds} />
              )}
              {!busy && (
                <Suggestions label="Try next" questions={EXAMPLES.filter((q) => q !== asked).slice(0, 3)} onAsk={ask} />
              )}
            </div>
          </section>
        )}
      </div>

      {sources.length > 0 && (
        <section className="band">
          <h2 className="side">
            Passages searched
            {cited.size > 0 && (
              <small>
                {cited.size} of {sources.length} cited
              </small>
            )}
          </h2>
          <ol className="sources">
            {sources.map((source, i) => (
              <li key={source.id} id={`source-${i + 1}`} className={cited.has(i + 1) ? "cited" : ""}>
                <span className="number">{i + 1}</span>
                <div>
                  <h3>
                    {DOCUMENTS[source.doc].short}
                    {LABELLED.has(source.doc) ? `, ${source.label}` : ""}
                  </h3>
                  <div className="chapter">
                    {source.chapter}
                    {source.section ? ` / ${source.section}` : ""}
                  </div>
                  <details>
                    <summary>{source.text.slice(0, 140)}...</summary>
                    <p>{source.text}</p>
                  </details>
                </div>
                <a className="page" href={sourceLink(source)} target="_blank" rel="noreferrer">
                  {source.page ? `Open page ${source.page}` : source.doc === "nirf" ? "Open rankings" : "Get spreadsheet"}
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}

      <footer className="band">
        <h2 className="side">The sources</h2>
        <div>
          <ul className="documents">
            {Object.values(DOCUMENTS).map((doc) => (
              <li key={doc.title}>
                <a href={doc.url} target="_blank" rel="noreferrer">
                  {doc.title}
                </a>
                <span>
                  {doc.kind}, {doc.date}
                </span>
              </li>
            ))}
          </ul>
          <p>
            Unofficial project. The National Education Policy is covered in full, schools included. Everything else is
            covered for higher education, mostly without tables and blank forms, apart from the AISHE statistical tables and
            the NIRF 2025 rankings. Parliament answers and committee reports are as of their dates. Rules change, so check the original before relying on an answer. Questions are sent to Google&apos;s Gemini API, which on its free tier
            may use them to improve its products. Do not enter personal information.
          </p>
        </div>
      </footer>
    </main>
  );
}
