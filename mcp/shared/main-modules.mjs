// Les modules du coeur, charges depuis la source TS quand ce Node sait la lire,
// depuis dist/ sinon.
//
// Mesure 2026-12-12 (Kali, Node 24.19 compile sans support TypeScript,
// process.features.typescript === false) : les cinq serveurs MCP qui importent
// du .ts mouraient au demarrage sur ERR_UNKNOWN_FILE_EXTENSION. Le paquet livre
// deja dist/ (JS compile), donc le choix se fait une fois, au chargement :
//
//   Node avec support TS  -> ../../src/<name>.ts   (comportement historique)
//   Node sans support TS  -> ../../dist/<name>.js  (le meme code, compile)
//
// Ce n'est pas un cache : chaque module est charge une fois par le loader ESM,
// et les deux chemins ne sont jamais melanges dans un meme processus.
const supportsTypescript = process.features?.typescript !== false;
const base = new URL(supportsTypescript ? "../../src/" : "../../dist/", import.meta.url);

export function loadMain(name) {
  return import(new URL(`${name}${supportsTypescript ? ".ts" : ".js"}`, base));
}
