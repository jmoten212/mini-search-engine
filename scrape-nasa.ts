import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as cheerio from "cheerio";
import type { DocumentRecord } from "./indexer.js";

const ORIGIN = "https://science.nasa.gov";
const ROOT_URL = `${ORIGIN}/universe/stars/`;
const PATH_PREFIX = "/universe/stars/";
const OUTPUT_FOLDER = "./text-files";
const OUTPUT_FILE = "nasa-stars.json";
const REQUEST_DELAY_MS = 1000;

type ScrapedPage = {
  title: string;
  content: string;
  url: string;
  source: "NASA";
  links: string[];
};

async function fetchHtml(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "MiniSearchEngine/1.0 (educational project)",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status} for ${url}`);
  }

  return response.text();
}

export function parseNasaPage(html: string, url: string): ScrapedPage {
  const $ = cheerio.load(html);

  const title = $("h1").first().text().trim();

  const content = $("article p")
    .map((_, element) => $(element).text().trim())
    .get()
    .filter(Boolean)
    .join("\n\n");

  const links = new Set<string>();
  $("main a[href]").each((_, element) => {
    const link = new URL($(element).attr("href") ?? "", url);
    link.hash = "";
    link.search = "";

    if (link.origin === ORIGIN && link.pathname.startsWith(PATH_PREFIX)) {
      links.add(link.href);
    }
  });

  return { title, content, url, source: "NASA", links: [...links] };
}

export async function scrapeNasaStars(rootUrl = ROOT_URL): Promise<ScrapedPage[]> {
  const seen = new Set<string>();
  const queue = [rootUrl];
  const pages: ScrapedPage[] = [];

  while (queue.length > 0) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);

    try {
      const page = parseNasaPage(await fetchHtml(url), url);
      pages.push(page);
      queue.push(...page.links.filter((link) => !seen.has(link)));
    } catch (error) {
      console.error(error);
    }

    await new Promise((resolve) => setTimeout(resolve, REQUEST_DELAY_MS));
  }

  return pages;
}

async function nextFreeId(folderPath: string, ignoreFile: string): Promise<number> {
  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  let maxId = 0;

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json") || entry.name === ignoreFile) continue;
    const contents = await fs.readFile(path.join(folderPath, entry.name), "utf8");
    for (const document of JSON.parse(contents) as DocumentRecord[]) {
      maxId = Math.max(maxId, document.id);
    }
  }

  return maxId + 1;
}

async function main(): Promise<void> {
  const pages = await scrapeNasaStars();
  const firstId = await nextFreeId(OUTPUT_FOLDER, OUTPUT_FILE);

  const documents = pages
    .filter((page) => page.title && page.content)
    .map((page, index) => ({
      id: firstId + index,
      title: page.title,
      category: "stars",
      content: page.content,
      url: page.url,
    }));

  await fs.writeFile(
    path.join(OUTPUT_FOLDER, OUTPUT_FILE),
    JSON.stringify(documents, null, 2),
    "utf8",
  );
  console.log(`Wrote ${documents.length} documents to ${OUTPUT_FOLDER}/${OUTPUT_FILE}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
