import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Json = Record<string, any>;

const GATE = join(process.cwd(), "mcp", "novahiz-gate", "index.mjs");
const CORE = join(process.cwd(), "mcp", "novahiz-tools", "index.mjs");

const init = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
const list = JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });

// Hermetique : l'etat du gate de l'operateur (`novahiz gate off` pose
// NOVAHIZ_GATE=off en env User) ne doit pas fausser la suite — un verdict
// "disabled" court-circuite les validations attendues plus bas. Les tests
// ciblent le comportement par defaut, gate actif.
const childEnv = { ...process.env };
delete childEnv.NOVAHIZ_GATE;

function rpcIn(server: string, lines: string[], extraEnv: Record<string, string>): Json[] {
  const run = spawnSync(process.execPath, [server], {
    encoding: "utf8",
    input: lines.join("\n") + "\n",
    env: { ...childEnv, ...extraEnv },
    timeout: 60_000
  });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim().split("\n").map((line) => JSON.parse(line) as Json);
}

function callIn(server: string, tool: string, input: string, env: Record<string, string>) {
  const responses = rpcIn(server, [init, JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: tool, arguments: JSON.parse(input) } })], env);
  return responses[responses.length - 1];
}

function rpc(server: string, lines: string[]): Json[] {
  const run = spawnSync(process.execPath, [server], {
    encoding: "utf8",
    input: lines.join("\n") + "\n",
    env: childEnv,
    timeout: 60_000
  });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Json);
}

function call(server: string, tool: string, input: string) {
  return spawnSync(process.execPath, [server, "--call", tool], {
    encoding: "utf8",
    input,
    env: childEnv,
    timeout: 60_000
  });
}

describe("mcp/novahiz-gate", () => {
  test("initialize: serverInfo novahiz-gate", () => {
    const [first] = rpc(GATE, [init]);
    assert.equal((first.result as Json).serverInfo.name, "novahiz-gate");
  });

  test("tools/list: exactement novahiz_gate", () => {
    const [, second] = rpc(GATE, [init, list]);
    const tools = (second.result as Json).tools as { name: string }[];
    assert.deepEqual(
      tools.map((entry) => entry.name),
      ["novahiz_gate"]
    );
  });

  test("--call novahiz_gate rend un verdict JSON", () => {
    const run = call(
      GATE,
      "novahiz_gate",
      JSON.stringify({ file: "README.md", tool: "write", content: "ligne de test", loaded: [] })
    );
    assert.equal(run.status, 0, run.stderr);
    const response = JSON.parse(run.stdout.trim()) as Json;
    const payload = ((response.result as Json).content as { text: string }[])[0].text;
    const verdict = JSON.parse(payload) as Json;
    assert.equal(typeof verdict.allow, "boolean");
    assert.equal(verdict.path, "README.md");
    assert.ok(Array.isArray(verdict.reasons));
  });

  test("--call sans file: -32602, exit 1", () => {
    const run = call(GATE, "novahiz_gate", "{}");
    assert.equal(run.status, 1, run.stdout);
    const response = JSON.parse(run.stdout.trim()) as Json;
    assert.equal((response.error as Json).code, -32602);
  });

  test("--call outil inconnu: -32601, exit 1", () => {
    const run = call(GATE, "novahiz_task", JSON.stringify({ file: "x" }));
    assert.equal(run.status, 1, run.stdout);
    const response = JSON.parse(run.stdout.trim()) as Json;
    assert.equal((response.error as Json).code, -32601);
  });

  test("parité CLI : un outil hors de gate.tools n'est pas évalué", () => {
    const run = call(GATE, "novahiz_gate", JSON.stringify({ file: "README.md", tool: "read", categories: ["general"] }));
    assert.equal(run.status, 0, run.stderr);
    const response = JSON.parse(run.stdout.trim()) as Json;
    const payload = ((response.result as Json).content as { text: string }[])[0].text;
    const verdict = JSON.parse(payload) as Json;
    assert.equal(verdict.allow, true);
    assert.match(String(verdict.reason ?? ""), /tool is not gated/);
  });

  test("parité CLI : un shell en lecture seule est exempté", () => {
    const run = call(GATE, "novahiz_gate", JSON.stringify({ file: "README.md", tool: "bash", command: "git status", categories: ["general"] }));
    assert.equal(run.status, 0, run.stderr);
    const response = JSON.parse(run.stdout.trim()) as Json;
    const payload = ((response.result as Json).content as { text: string }[])[0].text;
    const verdict = JSON.parse(payload) as Json;
    assert.equal(verdict.allow, true);
    assert.equal(verdict.readonly, true);
  });
});

describe("novahiz-core sans le gate", () => {
  test("serverInfo novahiz-core, tools/list sans novahiz_gate", () => {
    const [first, second] = rpc(CORE, [init, list]);
    assert.equal((first.result as Json).serverInfo.name, "novahiz-core");
    const tools = (second.result as Json).tools as { name: string }[];
    assert.ok(
      !tools.some((entry) => entry.name === "novahiz_gate"),
      "novahiz_gate ne doit plus etre expose par novahiz-tools"
    );
  });

  test("--call novahiz_gate: unknown tool, exit 1", () => {
    const run = call(CORE, "novahiz_gate", JSON.stringify({ file: "README.md", tool: "write" }));
    assert.equal(run.status, 1, run.stdout);
    const response = JSON.parse(run.stdout.trim()) as Json;
    assert.equal((response.error as Json).code, -32601);
  });

  test("P11 : novahiz_exec_php est exposé et exécute une sonde", () => {
    const [, listed] = rpc(CORE, [init, list]);
    const tools = (listed.result as Json).tools as { name: string }[];
    assert.ok(
      tools.some((entry) => entry.name === "novahiz_exec_php"),
      "novahiz_exec_php doit être exposé par novahiz-core"
    );

    const available = spawnSync("php", ["-v"], { encoding: "utf8" }).status === 0;
    if (!available) return;
    const response = call(CORE, "novahiz_exec_php", JSON.stringify({ code: "echo 7;" }));
    assert.equal(response.status, 0, response.stderr);
    const payload = JSON.parse(response.stdout.trim()) as Json;
    const result = JSON.parse(((payload.result as Json).content as { text: string }[])[0].text) as Json;
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.stdout, "7");
    assert.ok(Array.isArray(result.noise));
  });

  test("sélection advisory : status, commit, puis gate allégé", () => {
    const home = mkdtempSync(join(tmpdir(), "novahiz-core-commit-"));
    const env: Record<string, string> = {};
    try {
      const prompt = "prompt réécrit de test pour la sélection de skills";
      const status = callIn(CORE, "novahiz_skills_status", JSON.stringify({ prompt, category: "general", home }), env);
      assert.ok(status.result, `status error: ${JSON.stringify(status)}`);
      const statusPayload = JSON.parse(((status.result as Json).content as { text: string }[])[0].text) as Json;
      assert.match(String(statusPayload.fingerprint), /^[0-9a-f]{20}$/);
      assert.ok(Array.isArray(statusPayload.mandatory));

      const commit = callIn(
        CORE,
        "novahiz_skills_commit",
        JSON.stringify({
          fingerprint: statusPayload.fingerprint,
          session: "test-session",
          home,
          selected: ["novahiz-supabase"],
          dropped: ["novahiz-plan", "novahiz-clarify", "novahiz-implement", "novahiz-converge"].map((skill) => ({
            skill,
            reason: "étape advisory sans rapport avec ce test"
          })),
          categories: ["general"]
        }),
        env
      );
      const commitPayload = JSON.parse(((commit.result as Json).content as { text: string }[])[0].text) as Json;
      assert.equal(commitPayload.ok, true, JSON.stringify(commitPayload));

      const lines = [
        init,
        JSON.stringify({
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: {
            name: "novahiz_gate",
            arguments: {
              file: "README.md",
              tool: "edit",
              prompt,
              session: "test-session",
              categories: ["general"],
              content: "x".repeat(400),
              home
            }
          }
        })
      ];
      const responses = rpcIn(GATE, lines, env);
      const verdict = JSON.parse(((responses[1].result as Json).content as { text: string }[])[0].text) as Json;
      assert.ok(
        (verdict.reasons as string[]).some((reason) => reason.includes("skill selection applied")),
        JSON.stringify(verdict.reasons)
      );
      assert.ok(!(verdict.requiredSkills as string[]).includes("novahiz-plan"));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("P3 : avec un fichier, seules les skills proposees doivent etre justifiees", () => {
    const home = mkdtempSync(join(tmpdir(), "novahiz-core-proposed-"));
    const env: Record<string, string> = {};
    try {
      const prompt = "corriger le rendu du composant";
      const file = join(process.cwd(), "src", "probe.ts");
      const status = callIn(CORE, "novahiz_skills_status", JSON.stringify({ prompt, category: "code", file, home }), env);
      const statusPayload = JSON.parse(((status.result as Json).content as { text: string }[])[0].text) as Json;
      const proposed = statusPayload.proposed as string[];
      assert.ok(Array.isArray(proposed), JSON.stringify(statusPayload));
      assert.ok(proposed.length > 0, "le gate doit proposer au moins une skill advisory pour src/probe.ts en code");

      // Rien n'est ecarte : le commit doit etre refuse, la raison manque pour
      // chacune des skills que ce fichier exige reellement.
      const missing = callIn(
        CORE,
        "novahiz_skills_commit",
        JSON.stringify({
          fingerprint: statusPayload.fingerprint,
          file,
          prompt,
          home,
          selected: [proposed[0]],
          dropped: [],
          categories: ["code"]
        }),
        env
      );
      const missingPayload = JSON.parse(((missing.result as Json).content as { text: string }[])[0].text) as Json;
      assert.equal(missingPayload.ok, false);
      assert.ok(
        (missingPayload.errors as string[]).some((error) => proposed.some((skill) => error.includes(skill))),
        JSON.stringify(missingPayload.errors)
      );

      const commit = callIn(
        CORE,
        "novahiz_skills_commit",
        JSON.stringify({
          fingerprint: statusPayload.fingerprint,
          file,
          prompt,
          home,
          selected: [proposed[0]],
          dropped: proposed.slice(1).map((skill) => ({ skill, reason: "étape sans rapport avec ce correctif" })),
          categories: ["code"]
        }),
        env
      );
      const commitPayload = JSON.parse(((commit.result as Json).content as { text: string }[])[0].text) as Json;
      assert.equal(commitPayload.ok, true, JSON.stringify(commitPayload));
      assert.deepEqual(commitPayload.proposed, proposed);
      assert.deepEqual((commitPayload.commit as Json).proposed, proposed);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
