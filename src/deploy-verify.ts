/**
 * Live verification after a deployment: is the URL answering, with which
 * status, where does it land, does the body carry the expected marker, and is
 * the TLS certificate one a browser would accept.
 *
 * Incident (P13): "deployed" was declared from a successful upload. The home
 * page answered 500 while /api/health answered 200, and a redirect still
 * pointed at the old host. A deployment is verified by observing the served
 * response, never by the transfer's exit code.
 *
 * The check is read-only: GET requests, no cookies, no writes. The body is only
 * read when the caller asks for a marker, so a huge page is not loaded for
 * nothing.
 */
import { connect } from "node:tls";

export type TlsCheck = {
  /** False for an http URL: there is no certificate to inspect. */
  checked: boolean;
  authorized?: boolean;
  validTo?: string;
  issuer?: string;
  error?: string;
};

export type LiveCheck = {
  url: string;
  ok: boolean;
  status?: number;
  expectedStatus: number[];
  finalUrl?: string;
  redirected: boolean;
  ms: number;
  expectedBody?: string;
  bodyMatched?: boolean;
  tls: TlsCheck;
  error?: string;
};

export type VerifyInput = {
  url: string;
  expectStatus?: number[];
  expectBody?: string;
  timeoutMs?: number;
};

const MIN_TIMEOUT = 1_000;
const MAX_TIMEOUT = 60_000;

/** One line for the report. Pure, so it is tested without a socket. */
export function describeTls(tls: TlsCheck): string {
  if (!tls.checked) return "TLS: not checked (http)";
  if (tls.authorized) return `TLS: trusted until ${tls.validTo ?? "?"}${tls.issuer ? ` (${tls.issuer})` : ""}`;
  return `TLS: NOT trusted${tls.error ? ` (${tls.error})` : ""}${tls.validTo ? `, certificate until ${tls.validTo}` : ""}`;
}

/**
 * Inspect the certificate the server presents. A failure resolves to
 * `authorized: false` with the reason; it never rejects and never throws, so a
 * bad certificate is reported instead of hiding the HTTP result.
 */
export function tlsInfo(url: URL, timeoutMs: number): Promise<TlsCheck> {
  if (url.protocol !== "https:") return Promise.resolve({ checked: false });
  return new Promise<TlsCheck>((resolve) => {
    let settled = false;
    const done = (value: TlsCheck): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const socket = connect(
      {
        host: url.hostname,
        port: Number(url.port) || 443,
        servername: url.hostname,
        timeout: timeoutMs,
        rejectUnauthorized: false
      },
      () => {
        const cert = socket.getPeerCertificate() as { valid_to?: string; issuer?: { O?: string; CN?: string } } | null;
        done({
          checked: true,
          authorized: socket.authorized,
          ...(cert?.valid_to ? { validTo: cert.valid_to } : {}),
          ...(cert?.issuer ? { issuer: cert.issuer.O ?? cert.issuer.CN } : {}),
          ...(socket.authorized ? {} : { error: String(socket.authorizationError ?? "certificate rejected") })
        });
        socket.end();
      }
    );
    socket.on("timeout", () => {
      socket.destroy();
      done({ checked: true, authorized: false, error: "TLS handshake timed out" });
    });
    socket.on("error", (error) => {
      done({ checked: true, authorized: false, error: String((error as Error).message ?? error).slice(0, 200) });
    });
  });
}

/** Observe one URL. Never throws: every failure becomes an `ok: false` result. */
export async function verifyDeployment(input: VerifyInput): Promise<LiveCheck> {
  const started = Date.now();
  const timeoutMs = Math.min(Math.max(Number(input.timeoutMs) || 10_000, MIN_TIMEOUT), MAX_TIMEOUT);
  const expectedStatus = input.expectStatus && input.expectStatus.length > 0 ? input.expectStatus : [200];
  const base = { url: input.url, expectedStatus, redirected: false, tls: { checked: false } as TlsCheck };
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    return { ...base, ok: false, ms: 0, error: "invalid URL" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ...base, ok: false, ms: 0, error: `unsupported protocol ${url.protocol}` };
  }
  const tlsPromise = tlsInfo(url, timeoutMs);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "novahiz-deploy-verify/1" }
    });
    const text = input.expectBody ? await response.text() : "";
    const tls = await tlsPromise;
    const statusOk = expectedStatus.includes(response.status);
    const bodyMatched = input.expectBody ? text.includes(input.expectBody) : undefined;
    return {
      url: input.url,
      ok: statusOk && bodyMatched !== false,
      status: response.status,
      expectedStatus,
      finalUrl: response.url,
      redirected: response.url !== url.toString(),
      ms: Date.now() - started,
      ...(input.expectBody ? { expectedBody: input.expectBody, bodyMatched } : {}),
      tls
    };
  } catch (error) {
    const tls = await tlsPromise;
    const name = (error as Error)?.name;
    const timedOut = name === "TimeoutError" || name === "AbortError";
    return {
      ...base,
      ok: false,
      ms: Date.now() - started,
      tls,
      error: timedOut ? `timed out after ${timeoutMs} ms` : String((error as Error).message ?? error).slice(0, 300)
    };
  }
}
