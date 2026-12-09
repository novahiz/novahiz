// Declaration file for the novahiz-crawl MCP entry point (plain ESM, no build step).
// Keeps the TypeScript test importing the real module instead of silencing it with any.

export type RobotsGroup = { agents: string[]; rules: { type: string; path: string }[] };

export type ParsedRobots = { groups: RobotsGroup[]; sitemaps: string[] };

export type ParsedPage = {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  lang: string;
  h1: string[];
  h2Count: number;
  links: string[];
  images: number;
  imagesMissingAlt: number;
  words: number;
};

export function parsePage(html: string, baseUrl: string): ParsedPage;
export function attr(tag: string, name: string): string;
export function parseRobots(text: string): ParsedRobots;
export function robotsAllows(robots: ParsedRobots, path: string, agent?: string): boolean;
export function handle(message: unknown): Promise<unknown>;
