import { lacksCitations } from "@/lib/citations";
import { generateAnswer, hasKey } from "@/lib/llm";
import { retrieve } from "@/lib/retrieve";

export const runtime = "nodejs";

const MAX_QUESTION = 500;

function friendly(error: unknown): string {
  const status = (error as { status?: number })?.status;
  if (status === 429) {
    // The daily allowance does not come back in a minute.
    return /per day/i.test((error as Error).message)
      ? "Today's free Gemini allowance is used up. It resets at midnight Pacific time. The passages below are from the documents."
      : "The free-tier limit has been reached. Try again in a minute.";
  }
  if (status !== undefined && status >= 500) {
    return "Google's models are busy just now. Try again in a minute. The passages below are from the documents.";
  }
  if (status === 400 || status === 401 || status === 403) {
    return "Gemini rejected the request. Check the API key and model name. The passages below still apply.";
  }
  return "The answer could not be generated. The passages below are still from the documents.";
}

// Replies with one JSON object per line: sources first, then the answer as it arrives.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > MAX_QUESTION) {
    return Response.json({ error: `Ask a question of 1 to ${MAX_QUESTION} characters.` }, { status: 400 });
  }

  const sources = await retrieve(question);
  const encoder = new TextEncoder();
  let cancelled = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (message: object) => {
        if (!cancelled) controller.enqueue(encoder.encode(`${JSON.stringify(message)}\n`));
      };
      send({ type: "sources", sources });
      if (!hasKey()) {
        send({ type: "notice", message: "No Gemini API key is set, so only the matching passages are shown." });
      } else {
        let answer = "";
        let partial = false;
        try {
          for await (const text of generateAnswer(question, sources)) {
            if (cancelled) break;
            partial = text !== null;
            answer = text === null ? "" : answer + text;
            send(text === null ? { type: "restart" } : { type: "text", text });
          }
          if (lacksCitations(answer, sources.length)) {
            send({ type: "notice", message: "This answer came back without source numbers. Check it against the passages below." });
          }
        } catch (error) {
          console.error(error);
          const message = partial ? "The answer above is incomplete. Ask again for the full one." : friendly(error);
          send({ type: "error", message });
        }
      }
      if (!cancelled) controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
