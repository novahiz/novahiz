// Le déclencheur d'auto-compaction lit l'usage PAR ÉTAPE, jamais le cumul de
// session.
//
// `session.usage.updated` est cumulatif : il ne fait que monter, cache compris
// (observé 2026-12-15 : « Contexte avant 829049700 / 4194304 (19766.1%) »).
// Le lire déclenchait sur la dépense totale de la session et ne réarmait plus
// jamais après une compaction, puisque le cumul ne redescend pas.
// `session.step.ended` porte, lui, l'usage de la requête courante.
//
// Ce test alimente les deux événements au vrai setup() du plugin : le cumul ne
// doit demander aucune compaction, l'étape à 70 % de la fenêtre doit en
// demander une. Les deux sessions sont distinctes pour que l'assertion négative
// soit déterministe (les événements sont traités dans l'ordre).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Context } from "@opencode/plugin/promise/plugin";

// Le plugin fige son HOME en constantes de module au chargement : sans cela le
// test viserait l'installation de la machine, pas cet arbre (même raison que
// plugin-warmstart.test.ts). L'import est donc différé.
const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
process.env.NOVAHIZ_HOME = REPO_ROOT;
// La mémoire automatique (recherche post-compaction) sort du périmètre de ce
// test et lancerait une recherche réelle à chaque handover.
process.env.NOVAHIZ_MEM_AUTO = "off";
const { default: novahizPlugin } = await import("../adapters/opencode/novahiz-plugin.ts");

const LIMIT = 200_000;
const SESSION_CUMUL = "ses_compaction_cumul";
const SESSION_STEP = "ses_compaction_step";
const SESSION_SWITCH = "ses_compaction_switch";

/** File d'événements minimale : pousse depuis le test, consomme dans le plugin. */
function makeQueue(signal: AbortSignal) {
  const items: unknown[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  const close = () => {
    closed = true;
    wake?.();
    wake = null;
  };
  if (signal.aborted) closed = true;
  else signal.addEventListener("abort", close, { once: true });
  return {
    push(event: unknown) {
      if (closed) return;
      items.push(event);
      wake?.();
      wake = null;
    },
    async *[Symbol.asyncIterator]() {
      while (!closed) {
        const next = items.shift();
        if (next !== undefined) {
          yield next;
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
    }
  };
}

async function waitFor(probe: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (probe()) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

test("compaction : déclencheur sur l'usage par étape, pas sur le cumul de session", async () => {
  let pushEvent: (event: unknown) => void = () => undefined;
  const compactedSessions: string[] = [];
  const getCalls: string[] = [];
  // Le modèle courant par session : changer d'entrée doit invalider la limite
  // de contexte mémorisée par le plugin.
  const modelBySession = new Map<string, string>([
    [SESSION_CUMUL, "model"],
    [SESSION_STEP, "model"],
    [SESSION_SWITCH, "model"]
  ]);
  const context = {
    mcp: {
      transform: async (callback: (target: { get: () => undefined; set: () => undefined }) => void) => {
        callback({ get: () => undefined, set: () => undefined });
      }
    },
    event: {
      subscribe: ({ signal }: { signal: AbortSignal }) => {
        const queue = makeQueue(signal);
        pushEvent = queue.push;
        return queue;
      }
    },
    session: {
      hook: async () => undefined,
      get: async ({ sessionID }: { sessionID: string }) => {
        getCalls.push(sessionID);
        return { model: { providerID: "provider", id: modelBySession.get(sessionID) ?? "model" } };
      },
      compact: async (input: { sessionID: string }) => {
        compactedSessions.push(input.sessionID);
      }
    },
    model: {
      list: async () => ({
        data: [
          { providerID: "provider", id: "model", limit: { context: LIMIT } },
          { providerID: "provider", id: "small", limit: { context: LIMIT / 2 } }
        ]
      })
    },
    tool: { hook: async () => undefined }
  } as unknown as Context;

  const cleanup = await novahizPlugin.setup(context);
  try {
    // Cumul de session bien au-delà de toute fenêtre possible : 1.8M tokens.
    pushEvent({
      type: "session.usage.updated",
      data: {
        sessionID: SESSION_CUMUL,
        tokens: { input: 900_000, output: 10_000, reasoning: 0, cache: { read: 900_000, write: 0 } }
      }
    });
    // Étape courante à 70 % de la fenêtre (130k + 10k de cache sur 200k).
    pushEvent({
      type: "session.step.ended",
      data: {
        sessionID: SESSION_STEP,
        tokens: { input: 130_000, output: 500, reasoning: 0, cache: { read: 10_000, write: 0 } }
      }
    });

    assert.ok(
      await waitFor(() => compactedSessions.includes(SESSION_STEP), 5_000),
      "70 % de la fenêtre doit déclencher une compaction"
    );
    assert.ok(
      !compactedSessions.includes(SESSION_CUMUL),
      "la consommation cumulée de la session ne doit jamais déclencher de compaction"
    );

    // Changement de modèle : 70k sur une fenêtre de 200k (35 %) ne compacte
    // pas ; la même occupation sur une fenêtre de 100k (70 %) doit compacter.
    // Sans invalidation de la limite mémorisée, le plugin garde 200k et ne
    // compacte jamais.
    pushEvent({
      type: "session.step.ended",
      data: {
        sessionID: SESSION_SWITCH,
        tokens: { input: 70_000, output: 100, reasoning: 0, cache: { read: 0, write: 0 } }
      }
    });
    // La limite de la session doit être résolue (donc mémorisée) avant le
    // changement de modèle, sinon le test ne prouverait rien sur le cache.
    assert.ok(
      await waitFor(() => getCalls.includes(SESSION_SWITCH), 5_000),
      "la limite de la session doit être résolue avant le changement de modèle"
    );
    modelBySession.set(SESSION_SWITCH, "small");
    pushEvent({
      type: "session.model.selected",
      data: { sessionID: SESSION_SWITCH, model: { providerID: "provider", id: "small" } }
    });
    assert.ok(
      await waitFor(() => compactedSessions.includes(SESSION_SWITCH), 5_000),
      "après un changement de modèle, le seuil doit être calculé sur la nouvelle fenêtre"
    );
  } finally {
    await cleanup?.();
  }
});

const SESSION_BOUNDARY = "ses_compaction_boundary";
const SESSION_CEILING = "ses_compaction_ceiling";

type HookEvent = Record<string, unknown>;

test("compaction : frontière de tour, plafond, raison réelle et bloc de reprise éphémère", async () => {
  const directory = mkdtempSync(join(tmpdir(), "novahiz-compaction-plugin-"));
  let pushEvent: (event: unknown) => void = () => undefined;
  const hooks = new Map<string, (event: HookEvent) => Promise<void> | void>();
  const compactedSessions: string[] = [];
  const promptCalls: Array<{ sessionID: string; delivery?: string; text?: string }> = [];
  const context = {
    location: { directory },
    mcp: {
      transform: async (callback: (target: { get: () => undefined; set: () => undefined }) => void) => {
        callback({ get: () => undefined, set: () => undefined });
      }
    },
    event: {
      subscribe: ({ signal }: { signal: AbortSignal }) => {
        const queue = makeQueue(signal);
        pushEvent = queue.push;
        return queue;
      }
    },
    session: {
      hook: async (name: string, handler: (event: HookEvent) => Promise<void> | void) => {
        hooks.set(name, handler);
      },
      get: async () => ({ model: { providerID: "provider", id: "model" } }),
      compact: async (input: { sessionID: string }) => {
        compactedSessions.push(input.sessionID);
        // Comme le harnais réel : la demande de compaction déclenche le hook.
        await hooks.get("compaction")?.({ sessionID: input.sessionID, messages: [] });
      },
      prompt: async (input: { sessionID: string; delivery?: string; text?: string }) => {
        promptCalls.push(input);
      }
    },
    model: {
      list: async () => ({
        data: [{ providerID: "provider", id: "model", limit: { context: LIMIT } }]
      })
    },
    tool: { hook: async () => undefined }
  } as unknown as Context;

  const systemText = async (sessionID: string): Promise<string> => {
    const event = { sessionID, system: [] as Array<{ type: string; text?: string }> };
    await hooks.get("context")?.(event);
    return event.system.map((entry) => entry.text ?? "").join("\n");
  };

  const cleanup = await novahizPlugin.setup(context);
  try {
    // 1. Au-dessus du seuil (70 %) mais l'étape vient de poser un appel
    // d'outil (`finish: "tool-calls"`) : pas de frontière, on attend.
    pushEvent({
      type: "session.step.ended",
      data: {
        sessionID: SESSION_BOUNDARY,
        finish: "tool-calls",
        tokens: { input: 140_000, output: 100, reasoning: 0, cache: { read: 0, write: 0 } }
      }
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.ok(
      !compactedSessions.includes(SESSION_BOUNDARY),
      "sous le plafond, un tour en appel d'outil ne doit pas compacter"
    );

    // 2. Même occupation, le tour vient de finir : frontière, compaction.
    pushEvent({
      type: "session.step.ended",
      data: {
        sessionID: SESSION_BOUNDARY,
        finish: "stop",
        tokens: { input: 140_000, output: 100, reasoning: 0, cache: { read: 0, write: 0 } }
      }
    });
    assert.ok(
      await waitFor(() => compactedSessions.includes(SESSION_BOUNDARY), 5_000),
      "une frontière au-dessus du seuil doit compacter"
    );

    // 3. Le handover porte la raison réelle du déclencheur, pas une phrase fixe.
    const dir = join(directory, ".novahiz", "compactions");
    const handoverFiles = () =>
      readdirSync(dir).filter((name) => name.endsWith(".md") && name !== "INDEX.md");
    assert.ok(await waitFor(() => handoverFiles().length === 1, 2_000), "un handover doit être écrit");
    const handover = readFileSync(join(dir, handoverFiles()[0]), "utf8");
    assert.match(handover, /\| Raison \| 70% ≥ seuil 65% \(140000\/200000 tokens\) \|/);

    // Le prompt de reprise est injecté dans le tour en cours (`steer`), pas
    // laissé en attente jusqu'à la fin de la tâche (`queue`).
    assert.ok(await waitFor(() => promptCalls.length > 0, 2_000), "un prompt de reprise doit être envoyé");
    assert.equal(promptCalls[0].delivery, "steer");
    assert.match(promptCalls[0].text ?? "", /^\[Novahiz resume\]/);

    // 4. Le bloc de reprise est injecté dans la requête suivante…
    let firstRequest = await systemText(SESSION_BOUNDARY);
    const injectedBy = Date.now() + 2_500;
    while (!firstRequest.includes("[Compaction ") && Date.now() < injectedBy) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      firstRequest = await systemText(SESSION_BOUNDARY);
    }
    assert.match(firstRequest, /\[Compaction cmp-/);
    assert.match(firstRequest, /Handover complet:/);

    // 5. … puis retiré dès que l'étape suivante se termine (vu une seule fois).
    pushEvent({
      type: "session.step.ended",
      data: {
        sessionID: SESSION_BOUNDARY,
        finish: "stop",
        tokens: { input: 60_000, output: 100, reasoning: 0, cache: { read: 0, write: 0 } }
      }
    });
    const deadline = Date.now() + 2_500;
    let afterStep = await systemText(SESSION_BOUNDARY);
    while (afterStep.includes("[Compaction ") && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      afterStep = await systemText(SESSION_BOUNDARY);
    }
    assert.doesNotMatch(afterStep, /\[Compaction /);
    assert.match(afterStep, /\[Novahiz enforcement\]/);

    // 6. Au plafond (82.5 %), la compaction n'attend plus de frontière : elle
    // passe même sur un appel d'outil en cours.
    pushEvent({
      type: "session.step.ended",
      data: {
        sessionID: SESSION_CEILING,
        finish: "tool-calls",
        tokens: { input: 165_000, output: 100, reasoning: 0, cache: { read: 0, write: 0 } }
      }
    });
    assert.ok(
      await waitFor(() => compactedSessions.includes(SESSION_CEILING), 5_000),
      "au plafond, la compaction ne doit plus attendre de frontière"
    );
  } finally {
    await cleanup?.();
    rmSync(directory, { recursive: true, force: true });
  }
});
