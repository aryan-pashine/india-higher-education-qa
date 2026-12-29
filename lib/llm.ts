// The only file that knows which model writes the answers.
import { GoogleGenAI } from "@google/genai";
import { lacksCitations } from "./citations";
import { DOCUMENTS } from "./documents";
import type { Passage } from "./types";

const PRIMARY = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const FALLBACK = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";
// Tried in order when a model is busy or out of quota. The fallback gets two goes.
const ATTEMPTS = [PRIMARY, FALLBACK, FALLBACK];
const TIMEOUT_MS = 20_000; // for the whole answer: a normal one takes well under 10 seconds
// The first choice is often out of quota or busy, and can then hang. The backup is quick,
// so it gets less time to start answering and, once it has failed, is left alone for a while.
const PRIMARY_START_MS = 10_000;
const PRIMARY_REST_MS = 10 * 60_000;
let primaryRestsUntil = 0; // per server instance, which is enough to spare most visitors the wait

const SYSTEM = `You answer questions about education in India, mainly higher education, from official documents: ${Object.values(DOCUMENTS)
  .map((d) => `${d.title} (${d.date})`)
  .join("; ")}.
Use only the numbered excerpts in the user message. After each claim, cite the excerpt that supports it, like [2] or [1][3].
If the excerpts do not answer the question, say that the retrieved passages do not cover it. Do not fill the gap from memory.
Keep plans apart from facts. The National Education Policy, the credit framework and the scheme guidelines state targets and rules as of their dates. AISHE 2023-24 reports figures for that academic year. Name the document or year whenever it affects what a claim means, and if two excerpts disagree, say so.
Parliament answers are what the government told Parliament on the date shown. Committee reports give a parliamentary committee's findings and recommendations, which are not government policy unless the government says it has accepted them; in reports on action taken, keep the committee's recommendation apart from the government's reply.
The National Education Policy is covered in full, including school education. The other sources are covered for higher education only.
AISHE table excerpts are single rows of larger tables, and NIRF excerpts are parts of the 2025 rankings. Do not call something the highest, lowest or top unless an excerpt ranks it that way, and do not add up or compare rows you have not been given as if they were the whole table. A NIRF rank always belongs to one category, so name the category. Institutions in a rank band have no individual rank.
Write plain British English in at most 200 words unless the question needs a longer list. Do not use em dashes.`;

// Repeated after the question, because the smaller model sometimes forgets the rule above.
const REMINDER = "Put the excerpt number, like [2], after every statement you take from the excerpts, the first one included.";

export function hasKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

// A bad key or request fails the same way on any model, so only these are worth a second try.
// Errors without a status are timeouts, dropped connections and errors inside the stream.
function isTemporary(error: unknown): boolean {
  const status = (error as { status?: number })?.status;
  return status === undefined || status === 429 || status >= 500;
}

// Passes a stream's events on, giving up if none that counts has arrived within ms.
// A request given up on is left to run into its own time limit.
async function* startingWithin<T>(
  opening: PromiseLike<AsyncIterable<T>>,
  ms: number,
  counts: (event: T) => boolean,
): AsyncGenerator<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer started within ${ms / 1000} seconds`)), ms);
  });
  try {
    const events = (await Promise.race([opening, late]))[Symbol.asyncIterator]();
    let begun = false;
    for (;;) {
      const next = await (begun ? events.next() : Promise.race([events.next(), late]));
      if (next.done) return;
      if (!begun && counts(next.value)) {
        begun = true;
        clearTimeout(timer);
      }
      yield next.value;
    }
  } finally {
    clearTimeout(timer);
  }
}

// Yields the answer piece by piece. A null means: discard what you have, it is starting again.
export async function* generateAnswer(question: string, passages: Passage[]): AsyncGenerator<string | null> {
  const excerpts = passages
    .map((p, i) => {
      const doc = DOCUMENTS[p.doc];
      const heading = p.section ? `${p.chapter}, ${p.section}` : p.chapter;
      return `[${i + 1}] ${doc.title} (${doc.date}), ${heading}, ${p.label}${p.page ? `, page ${p.page}` : ""}\n${p.text}`;
    })
    .join("\n\n");
  const input = `Excerpts:\n\n${excerpts}\n\nQuestion: ${question}\n\n${REMINDER}`;

  let answer = "";
  for await (const piece of write(input)) {
    answer = piece === null ? "" : answer + piece;
    yield piece;
  }
  if (!lacksCitations(answer, passages.length)) return;

  // One more try, held back until it is known to be better, so the first answer stays on screen.
  console.warn("The answer had no citations. Asking again.");
  let second = "";
  try {
    for await (const piece of write(`${input} Readers cannot check an answer that has no numbers.`)) {
      second = piece === null ? "" : second + piece;
    }
  } catch (error) {
    console.warn(`Asking again failed (${error instanceof Error ? error.message : "unknown error"}). Keeping the first answer.`);
    return;
  }
  if (second.trim() && !lacksCitations(second, passages.length)) {
    yield null;
    yield second;
  }
}

// One answer from the first model that can give it.
async function* write(input: string): AsyncGenerator<string | null> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const attempts = Date.now() < primaryRestsUntil ? ATTEMPTS.slice(1) : ATTEMPTS;
  for (const [attempt, model] of attempts.entries()) {
    let started = false;
    try {
      const request = ai.interactions.create(
        {
          model,
          system_instruction: SYSTEM,
          input,
          // The limit covers thinking as well as the visible answer.
          generation_config: { thinking_level: "low", max_output_tokens: 4096 },
          store: false, // do not keep the exchange on Google's side for replay
          stream: true,
        },
        // No SDK retries: they wait 30 seconds or more, and the next model is quicker.
        { maxRetries: 0, timeout: TIMEOUT_MS },
      );
      const startWithin = model === PRIMARY ? PRIMARY_START_MS : TIMEOUT_MS;

      for await (const event of startingWithin(request, startWithin, (e) => e.event_type === "step.delta" && e.delta.type === "text")) {
        if (event.event_type === "step.delta" && event.delta.type === "text") {
          started = true;
          yield event.delta.text;
        } else if (event.event_type === "error") {
          throw new Error(event.error?.message ?? "Gemini returned a stream error");
        } else if (event.event_type === "interaction.completed" && event.interaction.status !== "completed") {
          throw new Error(`Gemini stopped with status "${event.interaction.status}"`);
        }
      }
      if (!started) throw new Error("Gemini sent no answer text");
      return;
    } catch (error) {
      if (attempt === attempts.length - 1 || !isTemporary(error)) throw error;
      if (model === PRIMARY) primaryRestsUntil = Date.now() + PRIMARY_REST_MS;
      const reason = error instanceof Error ? error.message : "unknown error";
      console.warn(`${model} failed (${reason}). Trying ${attempts[attempt + 1]}.`);
      // Never splice two answers together: the caller drops the partial one.
      if (started) yield null;
    }
  }
}
