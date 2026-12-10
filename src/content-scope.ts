/**
 * Content scope: which skills may fire from a prompt category alone.
 *
 * Incident (P1): translating labels in three `lang/*.json` files demanded
 * novahiz-keyword-intent, novahiz-seo-technical, novahiz-seo-onpage and
 * novahiz-geo-aeo. Four unrelated skills, several turns lost. The category came
 * from the session; the target file was a translation catalogue, not a content
 * surface. A prompt category alone must never be enough for a content rule.
 *
 * The module answers three questions the gate asks on every call:
 *   1. Is this path a translation catalogue (data, never content)?
 *   2. Is this path something a UI/content skill can actually act on?
 *   3. Which content rules forgot to declare a file criterion at all?
 */

import type { Rule } from "./spec.ts";

/**
 * Categories whose skills describe content, search visibility, performance or
 * visual craft. They are the ones that used to fire on any file the prompt
 * touched. Domain categories (laravel, node, python, audit, ...) are not here:
 * their skills apply to the work whatever the file.
 */
export const CONTENT_CATEGORIES: ReadonlySet<string> = new Set([
  "research",
  "performance",
  "design-ui",
  "seo-geo",
  "content",
  "docs-writing",
  "browser",
]);

export function isContentCategory(id: string): boolean {
  return CONTENT_CATEGORIES.has(id);
}

const TRANSLATION_DIR =
  /(^|\/)(lang|langs|locale|locales|i18n|l10n|translations?|messages)\//i;
const TRANSLATION_EXT =
  /\.(json5?|ya?ml|php|po|pot|mo|xliff|xlf|properties|resx|arb)$/i;

/**
 * A translation catalogue is data. Laravel puts them in `lang/<locale>/*.php`
 * or `lang/<locale>.json`; Next.js and Vue in `messages/`, `locales/` or
 * `i18n/`. The directory and the extension must both agree, so an ordinary
 * `messages/README.md` is not mistaken for a catalogue.
 */
export function isTranslationCatalog(filePath: string): boolean {
  if (!filePath) return false;
  const normalized = filePath.replace(/\\/g, "/");
  return TRANSLATION_DIR.test(normalized) && TRANSLATION_EXT.test(normalized);
}

const UI_EXTENSION =
  /\.(css|scss|sass|less|styl|html?|vue|svelte|astro|jsx|tsx|swift|kt|kts|blade\.php|twig|liquid|njk|hbs|ejs|pug|haml|razor|cshtml)$/i;
const VIEW_DIR =
  /(^|\/)(resources\/views|views|templates|screens|wireframes)\//i;

/**
 * Files a design skill can act on. `.blade.php` and a PHP file under a views
 * tree are UI sources even though their extension classifies them as code.
 */
export function isUiSourcePath(filePath: string): boolean {
  if (!filePath) return false;
  const normalized = filePath.replace(/\\/g, "/");
  if (isTranslationCatalog(normalized)) return false;
  if (UI_EXTENSION.test(normalized)) return true;
  return VIEW_DIR.test(normalized) && /\.(php|blade\.php)$/i.test(normalized);
}

const CONTENT_EXTENSION =
  /\.(md|mdx|markdown|rst|adoc|txt|html?|vue|svelte|astro|jsx|tsx|blade\.php|twig|liquid|njk|hbs|ejs)$/i;
const CONTENT_DIR =
  /(^|\/)(resources\/views|views|templates|pages|content|posts|blog)\//i;

/** Files where a content/SEO skill has something to work with. */
export function isContentSurface(filePath: string): boolean {
  if (!filePath) return false;
  const normalized = filePath.replace(/\\/g, "/");
  if (isTranslationCatalog(normalized)) return false;
  return CONTENT_EXTENSION.test(normalized) || CONTENT_DIR.test(normalized);
}

/**
 * Rules that can fire from a prompt category with no file criterion at all.
 *
 * `design-ui` rules are exempt on purpose: the gate already applies a
 * UI-source guard to every design rule (see `selectorMatches`), so their file
 * criterion exists even when the catalogue entry carries none. Every other
 * content rule must name `fileClasses`, `pathGlobs` or `projectGlobs`.
 */
export function contentRulesWithoutFileCriteria(rules: Rule[]): string[] {
  const offenders: string[] = [];
  for (const rule of rules) {
    const categories = rule.when.promptCategories ?? [];
    if (!categories.some(isContentCategory)) continue;
    if (categories.includes("design-ui")) continue;
    const when = rule.when;
    if (
      (when.fileClasses?.length ?? 0) > 0 ||
      (when.pathGlobs?.length ?? 0) > 0 ||
      (when.projectGlobs?.length ?? 0) > 0
    ) {
      continue;
    }
    offenders.push(rule.id);
  }
  return offenders;
}

// One warning per rule per process: loadSpec runs on every gate call and a
// warning that repeats on each call is noise, not a diagnostic.
const warned = new Set<string>();

export function warnContentRulesWithoutFileCriteria(rules: Rule[]): void {
  for (const id of contentRulesWithoutFileCriteria(rules)) {
    if (warned.has(id)) continue;
    warned.add(id);
    console.error(
      `[Novahiz] rule "${id}" fires on a prompt category with no file criterion — ` +
        `add when.fileClasses, when.pathGlobs or when.projectGlobs; it will not match a content file until then.`,
    );
  }
}
