import { pathToFileURL } from "node:url";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { generateAnswer, LlmRateLimitError, LlmTimeoutError } from "./answer.js";
import type { LlmConfig } from "./answer.js";
import { buildIndexBm25, loadDocumentsFromFolder, rankDocumentsBm25 } from "./indexer.js";
import type { DocumentRecord, IndexStats } from "./indexer.js";

const DOCUMENTS_FOLDER = "./text-files";
const DEFAULT_PORT = 3000;
const DEFAULT_CORS_ORIGIN = "http://localhost:5173";
const MAX_QUERY_LENGTH = 300;
const SNIPPET_LENGTH = 200;
const RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_ANSWER_RATE_LIMIT = 8;
const DEFAULT_SEARCH_RATE_LIMIT = 60;

type SearchResult = {
  id: number;
  title: string | undefined;
  category: string | undefined;
  url: string | undefined;
  snippet: string;
  score: number;
};

export function createApp(
  documents: DocumentRecord[],
  stats: IndexStats,
  {
    corsOrigin = DEFAULT_CORS_ORIGIN,
    llmConfig,
    answerRateLimit = DEFAULT_ANSWER_RATE_LIMIT,
    searchRateLimit = DEFAULT_SEARCH_RATE_LIMIT,
    trustProxy = false,
  }: {
    corsOrigin?: string;
    llmConfig?: LlmConfig;
    answerRateLimit?: number;
    searchRateLimit?: number;
    trustProxy?: boolean | number;
  } = {},
) {
  const documentsById = new Map(documents.map((document) => [document.id, document]));

  function search(query: string): (DocumentRecord & { score: number })[] {
    return rankDocumentsBm25(stats, query).flatMap(({ documentId, score }) => {
      const document = documentsById.get(documentId);
      return document ? [{ ...document, score }] : [];
    });
  }

  function toResult({ id, title, category, url, content, score }: DocumentRecord & { score: number }): SearchResult {
    return { id, title, category, url, snippet: (content ?? "").slice(0, SNIPPET_LENGTH), score };
  }

  // Per-IP limits; /answer is stricter because every request costs an LLM call.
  function limiter(max: number) {
    return rateLimit({
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: max,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests. Please wait a moment and try again." },
    });
  }

  const app = express();
  // Behind a platform proxy (e.g. Render) req.ip is the proxy's unless this is set.
  app.set("trust proxy", trustProxy);
  app.use(cors({ origin: corsOrigin.split(",") }));

  app.get("/health", (_request, response) => {
    response.json({ status: "ok", documents: documents.length });
  });

  app.get("/search", limiter(searchRateLimit), (request, response) => {
    const query = parseQuery(request.query.q);
    if (query === null) {
      response.status(400).json({ error: `Provide a query with ?q= (max ${MAX_QUERY_LENGTH} characters).` });
      return;
    }

    response.json({ query, results: search(query).map(toResult) });
  });

  // Always returns the ranked results; the answer is null if the model is unavailable.
  app.get("/answer", limiter(answerRateLimit), async (request, response) => {
    const query = parseQuery(request.query.q);
    if (query === null) {
      response.status(400).json({ error: `Provide a query with ?q= (max ${MAX_QUERY_LENGTH} characters).` });
      return;
    }

    const ranked = search(query);
    const results = ranked.map(toResult);

    try {
      const answer = await generateAnswer(query, ranked, llmConfig);
      response.json({ query, results, answer });
    } catch (error) {
      if (error instanceof LlmRateLimitError) {
        console.warn(error.message, error.retryAfterSeconds ? `(retry after ${error.retryAfterSeconds}s)` : "");
        response.json({ query, results, answer: null, answerError: "The answer service is busy right now. Please try again in a moment." });
        return;
      }
      if (error instanceof LlmTimeoutError) {
        console.warn(error.message);
        response.json({ query, results, answer: null, answerError: "The model took too long to respond. It may still be loading, so please try again in a minute." });
        return;
      }
      console.error(error);
      response.json({ query, results, answer: null, answerError: "An answer to this question within the documents available could not be found." });
    }
  });

  return app;
}

function parseQuery(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const query = value.trim();
  return query && query.length <= MAX_QUERY_LENGTH ? query : null;
}

async function main(): Promise<void> {
  const documents = await loadDocumentsFromFolder(DOCUMENTS_FOLDER);
  const stats = buildIndexBm25(documents);
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  const app = createApp(documents, stats, {
    corsOrigin: process.env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN,
    answerRateLimit: Number(process.env.ANSWER_RATE_LIMIT ?? DEFAULT_ANSWER_RATE_LIMIT),
    searchRateLimit: Number(process.env.SEARCH_RATE_LIMIT ?? DEFAULT_SEARCH_RATE_LIMIT),
    // Set TRUST_PROXY=1 when deployed behind a single proxy such as Render's.
    trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  });

  app.listen(port, () => {
    console.log(`Indexed ${documents.length} documents. Listening on port ${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
