// P13 — vérification d'un déploiement par ce que le site répond réellement.
//
// Incident : « déployé » avait été déclaré sur la réussite du transfert. La
// page d'accueil répondait 500 pendant que /api/health répondait 200, et une
// redirection pointait encore vers l'ancien hôte. Ces tests font tourner un
// vrai serveur HTTP local et observent les réponses réelles.
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describeTls, verifyDeployment } from "../src/deploy-verify.ts";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.ts");
let server: Server;
let base = "";

before(async () => {
  server = createServer((request, response) => {
    const url = request.url ?? "/";
    if (url === "/") {
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<h1>hello world</h1>");
      return;
    }
    if (url === "/redirect") {
      response.writeHead(302, { location: "/" });
      response.end();
      return;
    }
    if (url === "/boom") {
      response.writeHead(500, { "content-type": "text/plain" });
      response.end("server error");
      return;
    }
    if (url === "/slow") return; // never answers: the timeout is the test
    response.writeHead(404);
    response.end("not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  base = typeof address === "object" && address ? `http://127.0.0.1:${address.port}` : "";
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function runCli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    // execFile, not spawnSync: the test's own server must keep answering.
    execFile(
      process.execPath,
      ["--experimental-strip-types", cli, "deploy", ...args],
      { timeout: 60_000 },
      (error, stdout, stderr) => {
        const code = error ? Number((error as NodeJS.ErrnoException).code ?? 1) : 0;
        resolve({ code, stdout, stderr });
      }
    );
  });
}

describe("P13: deployment verification", () => {
  test("une page qui répond 200 passe, avec sa durée", async () => {
    const check = await verifyDeployment({ url: `${base}/` });
    assert.equal(check.ok, true, JSON.stringify(check));
    assert.equal(check.status, 200);
    assert.deepEqual(check.expectedStatus, [200]);
    assert.equal(check.redirected, false);
    assert.ok(check.ms >= 0);
    assert.equal(check.tls.checked, false);
  });

  test("une redirection est suivie et l'URL finale est rapportée", async () => {
    const check = await verifyDeployment({ url: `${base}/redirect` });
    assert.equal(check.ok, true, JSON.stringify(check));
    assert.equal(check.status, 200);
    assert.equal(check.redirected, true);
    assert.match(String(check.finalUrl), /\/$/);
  });

  test("un statut inattendu échoue, et le statut attendu peut être choisi", async () => {
    const failure = await verifyDeployment({ url: `${base}/boom` });
    assert.equal(failure.ok, false);
    assert.equal(failure.status, 500);

    const expected = await verifyDeployment({ url: `${base}/boom`, expectStatus: [500] });
    assert.equal(expected.ok, true, JSON.stringify(expected));
  });

  test("le marqueur de corps est vérifié, pas supposé", async () => {
    const present = await verifyDeployment({ url: `${base}/`, expectBody: "hello" });
    assert.equal(present.ok, true);
    assert.equal(present.bodyMatched, true);

    const absent = await verifyDeployment({ url: `${base}/`, expectBody: "version-42" });
    assert.equal(absent.ok, false);
    assert.equal(absent.bodyMatched, false);
  });

  test("une URL qui ne répond pas expire avec une raison claire", async () => {
    const check = await verifyDeployment({ url: `${base}/slow`, timeoutMs: 1000 });
    assert.equal(check.ok, false);
    assert.match(String(check.error), /timed out/);
  });

  test("une URL invalide ou un protocole non HTTP ne lève pas", async () => {
    const invalid = await verifyDeployment({ url: "pas une url" });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error, "invalid URL");

    const ftp = await verifyDeployment({ url: "ftp://example.com/x" });
    assert.equal(ftp.ok, false);
    assert.match(String(ftp.error), /unsupported protocol/);
  });

  test("describeTls dit l'état réel du certificat", () => {
    assert.equal(describeTls({ checked: false }), "TLS: not checked (http)");
    assert.match(describeTls({ checked: true, authorized: true, validTo: "Jan 1 2030", issuer: "R10" }), /trusted until Jan 1 2030 \(R10\)/);
    assert.match(
      describeTls({ checked: true, authorized: false, error: "SELF_SIGNED_CERT_IN_CHAIN", validTo: "Jan 1 2030" }),
      /NOT trusted \(SELF_SIGNED_CERT_IN_CHAIN\), certificate until Jan 1 2030/
    );
  });

  test("CLI : exit 0 sur une page saine, exit 1 sur une page en erreur, --json lisible", async () => {
    const good = await runCli(["verify", `${base}/`]);
    assert.equal(good.code, 0, good.stdout + good.stderr);
    assert.match(good.stdout, /OK/);

    const bad = await runCli(["verify", `${base}/boom`]);
    assert.equal(bad.code, 1, bad.stdout + bad.stderr);
    assert.match(bad.stdout, /NOT OK/);

    const json = await runCli(["verify", `${base}/`, "--json", "--expect-body", "hello"]);
    assert.equal(json.code, 0);
    const payload = JSON.parse(json.stdout) as { ok: boolean; checks: Array<{ status: number; bodyMatched: boolean }> };
    assert.equal(payload.ok, true);
    assert.equal(payload.checks[0].status, 200);
    assert.equal(payload.checks[0].bodyMatched, true);

    const none = await runCli(["verify"]);
    assert.equal(none.code, 2);
  });
});
