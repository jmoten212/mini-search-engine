import { generateAnswer } from "./answer.js";
import { buildIndexFromFolderBm25, loadDocumentsFromFolder, rankDocumentsBm25 } from "./indexer.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const debug = args.includes("--debug");
  const answer = args.includes("--answer");
  const query = args.filter((arg) => arg !== "--debug" && arg !== "--answer").join(" ").trim();

  if (!query) {
    console.log("Usage: npm run search -- [--debug] [--answer] <query>");
    process.exitCode = 1;
    return;
  }

  const folderPath = "./text-files";
  const [documents, stats] = await Promise.all([
    loadDocumentsFromFolder(folderPath),
    buildIndexFromFolderBm25(folderPath),
  ]);

  const rankedDocuments = rankDocumentsBm25(stats, query);
  const matchingDocuments = rankedDocuments
    .map(({ documentId, score }) => {
      const document = documents.find((entry) => entry.id === documentId);
      return document ? { ...document, score } : null;
    })
    .filter((document): document is NonNullable<typeof document> => Boolean(document));

  if (matchingDocuments.length === 0) {
    console.log(`No results for: ${query}`);
    return;
  }

  for (const document of matchingDocuments) {
    if (debug) {
      console.log(`${document.id}: ${document.title} (score: ${document.score.toFixed(3)})`);
    } else {
      console.log(`${document.id}: ${document.title}`);
    }
  }

  if (answer) {
    const { text, sources } = await generateAnswer(query, matchingDocuments);
    console.log(`\n${text}\n`);
    for (const source of sources) {
      console.log(`[${source.number}] ${source.title}${source.url ? ` - ${source.url}` : ""}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});