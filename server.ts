import { pathToFileURL } from "node:url";
import cors from "cors";
import express from "express";
import { generateAnswer } from "./answer.js";
import type { LlmConfig } from "./answer.js";
import { buildIndexBm25, loadDocumentsFromFolder, rankDocumentsBm25 } from "./indexer.js";
import type { DocumentRecord, IndexStats } from "./indexer.js";

const DOCUMENTS_FOLDER = "./text-files";
const DEFAULT_PORT = 3000;
const DEFAULT_CORS_ORIGIN = "http://localhost:5173";
const MAX_QUERY_LENGTH = 300;
const SNIPPET_LENGTH = 200;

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
  { corsOrigin = DEFAULT_CORS_ORIGIN, llmConfig }: { corsOrigin?: string; llmConfig?: LlmConfig } = {},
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

  const app = express();
  app.use(cors({ origin: corsOrigin.split(",") }));

  app.get("/health", (_request, response) => {
    response.json({ status: "ok", documents: documents.length });
  });

  app.get("/search", (request, response) => {
    const query = parseQuery(request.query.q);
    if (query === null) {
      response.status(400).json({ error: `Provide a query with ?q= (max ${MAX_QUERY_LENGTH} characters).` });
      return;
    }

    response.json({ query, results: search(query).map(toResult) });
  });

  // Always returns the ranked results; the answer is null if the model is unavailable.
  app.get("/answer", async (request, response) => {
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
  const app = createApp(documents, stats, { corsOrigin: process.env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN });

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
