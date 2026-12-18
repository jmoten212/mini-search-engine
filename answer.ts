import { removeStopWords, tokenize } from "./indexer.js";
import type { DocumentRecord } from "./indexer.js";

export type LlmConfig = {
  baseUrl: string;
  model: string;
  apiKey?: string | undefined;
  timeoutMs?: number | undefined;
};

export type Source = {
  number: number;
  title: string;
  url?: string | undefined;
  passages: string[];
};

export type Answer = {
  text: string;
  sources: Source[];
};

const DEFAULT_BASE_URL = "http://localhost:11434/v1";
const DEFAULT_MODEL = "gpt-oss:20b";
const DEFAULT_TOP_DOCUMENTS = 3;
const DEFAULT_CHARS_PER_DOCUMENT = 2000;
// generous amount due to local models sometimes taking minutes to load into memory on first request
const DEFAULT_TIMEOUT_MS = 300_000;

export class LlmRateLimitError extends Error {
  constructor(
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "LlmRateLimitError";
  }
}

export class LlmTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmTimeoutError";
  }
}

function rethrowTimeout(error: unknown, config: LlmConfig): never {
  if (error instanceof Error && error.name === "TimeoutError") {
    throw new LlmTimeoutError(`LLM did not respond within ${(config.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000}s at ${config.baseUrl}`);
  }
  throw error;
}

const SYSTEM_PROMPT = [
  "You answer questions using only the numbered sources provided.",
  "Cite sources inline like [1] or [2].",
  "If the sources do not contain the answer, say so instead of guessing.",
].join(" ");

export function llmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  return {
    baseUrl: env.LLM_BASE_URL ?? DEFAULT_BASE_URL,
    model: env.LLM_MODEL ?? DEFAULT_MODEL,
    apiKey: env.LLM_API_KEY,
    timeoutMs: Number(env.LLM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  };
}

export function selectPassages(content: string, query: string, maxChars: number): string[] {
  const queryTerms = new Set(removeStopWords(tokenize(query)));
  const paragraphs = content
    .split(/\n{2,}/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text, position) => ({
      text,
      position,
      overlap: tokenize(text).filter((term) => queryTerms.has(term)).length,
    }));

  const chosen: typeof paragraphs = [];
  let used = 0;

  for (const paragraph of [...paragraphs].sort((a, b) => b.overlap - a.overlap || a.position - b.position)) {
    if (chosen.length > 0 && used + paragraph.text.length > maxChars) continue;
    chosen.push(paragraph);
    used += paragraph.text.length;
  }

  return chosen.sort((a, b) => a.position - b.position).map(({ text }) => text.slice(0, maxChars));
}

export function buildSources(
  rankedDocuments: DocumentRecord[],
  query: string,
  topDocuments = DEFAULT_TOP_DOCUMENTS,
  charsPerDocument = DEFAULT_CHARS_PER_DOCUMENT,
): Source[] {
  return rankedDocuments
    .filter((document) => document.content)
    .slice(0, topDocuments)
    .map((document, index) => ({
      number: index + 1,
      title: document.title ?? `Document ${document.id}`,
      url: document.url,
      passages: selectPassages(document.content ?? "", query, charsPerDocument),
    }));
}

export function buildPrompt(query: string, sources: Source[]): string {
  const context = sources
    .map((source) => `[${source.number}] ${source.title}\n${source.passages.join("\n\n")}`)
    .join("\n\n---\n\n");

  return `Sources:\n\n${context}\n\nQuestion: ${query}`;
}

// Talks to any OpenAI-compatible chat endpoint (Ollama, llama.cpp, LM Studio, vLLM).
export async function generateAnswer(
  query: string,
  rankedDocuments: DocumentRecord[],
  config: LlmConfig = llmConfigFromEnv(),
): Promise<Answer> {
  const sources = buildSources(rankedDocuments, query);

  if (sources.length === 0) {
    return { text: "No sources with content were found to answer from.", sources };
  }

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    },
    signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildPrompt(query, sources) },
      ],
    }),
  }).catch((error) => rethrowTimeout(error, config));

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new LlmRateLimitError(
      `LLM rate limit hit at ${config.baseUrl}`,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    );
  }

  if (!response.ok) {
    throw new Error(`LLM request failed: HTTP ${response.status} from ${config.baseUrl}`);
  }

  const body = (await response.json().catch((error) => rethrowTimeout(error, config))) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = body.choices?.[0]?.message?.content?.trim();

  if (!text) {
    throw new Error("LLM response contained no answer text");
  }

  return { text, sources };
}
