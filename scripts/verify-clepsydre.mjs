// Verification locale des ajouts clepsydre : retry/backoff + alerte webhook.
import http from "node:http";
import os from "node:os";
import path from "node:path";

process.env.CLEPSYDRE_HOME = path.join(os.tmpdir(), `clepsydre-verify-${process.pid}`);
const { executeAndRecord } = await import("../mcp/clepsydre/src/executors.ts");

const baseTask = {
  name: "verification",
  type: "shell",
  schedule: null,
  enabled: true,
  command: "powershell",
  args: ["-NoProfile", "-Command", "exit 7"],
  timeoutMs: 10_000,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  runCount: 0,
  lastRunAt: null,
  nextRunAt: null,
  lastStatus: null
};
const context = { trigger: "manual", scheduledFor: null };

let alerts = 0;
const server = http.createServer((req, res) => {
  if (req.method === "POST") alerts += 1;
  res.writeHead(200, { "content-type": "application/json" });
  res.end("{}");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
process.env.CLEPSYDRE_ALERT_WEBHOOK = `http://127.0.0.1:${server.address().port}/alert`;

const retryExecution = await executeAndRecord(
  { ...baseTask, id: "verify-retry", retries: 2, retryDelayMs: 10 },
  context
);
if (!retryExecution.output.startsWith("tentatives=3")) {
  throw new Error(`retry KO: ${JSON.stringify(retryExecution)}`);
}
console.log("RETRY_OK tentatives=3");

const alertExecution = await executeAndRecord(
  { ...baseTask, id: "verify-alert", retries: 0 },
  context
);
if (alertExecution.status !== "failed") throw new Error("tache en echec non marquee failed");
if (alerts !== 2) throw new Error(`webhook KO: ${alerts} appels recus`);
console.log(`ALERT_OK appels=${alerts}`);
await new Promise((resolve) => server.close(resolve));
