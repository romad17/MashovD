/**
 * MashovD relay — a Cloudflare Worker that lets the hosted (GitHub Pages) copy
 * of the dashboard sign in to Mashov from any device, phone included.
 *
 * What it does: forwards a small allow-listed set of Mashov API calls and
 * relays Mashov's session cookie back and forth, rewritten so your browser
 * can hold it for this one relay's address. It reads nothing it doesn't pass
 * straight through, stores nothing, and logs nothing beyond Cloudflare's own
 * request metrics.
 *
 * What it changes about the trust model: your username and password, typed
 * into the page, pass through this Worker (running on Cloudflare's network,
 * under your own account) on their way to Mashov's real servers, instead of
 * staying only on your own computer the way the local server.py does.
 *
 * Setup (one-time, in the Cloudflare dashboard — no coding needed):
 *   1. Create a free Cloudflare account (no credit card required).
 *   2. Workers & Pages -> Create -> "Hello World" Worker -> deploy it.
 *   3. Open it, click Edit Code, replace everything with this whole file,
 *      change ALLOWED_ORIGIN below only if your Pages site is not
 *      romad17.github.io, then Save & Deploy.
 *   4. Copy the worker's *.workers.dev URL and paste it into the dashboard
 *      page the first time you open it on a new device (it's saved after
 *      that) — or open the dashboard once with ?api=<that URL> appended.
 */

const ALLOWED_ORIGIN = "https://romad17.github.io";
const UPSTREAM = "https://web.mashov.info/api/";

// Same allow-list as the local server.py — only these calls are ever relayed.
const ALLOWED = {
  GET: /^(schools|bells|students\/[0-9a-fA-F-]{36}\/(grades|behave|homework|timetable))$/,
  POST: /^(login|login\/mfa\/send|login\/mfa\/verify)$/,
};

function corsHeaders(extra) {
  const h = new Headers(extra);
  h.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  h.set("Access-Control-Allow-Credentials", "true");
  h.set("Access-Control-Expose-Headers", "Reason, X-Csrf-Token");
  h.set("Vary", "Origin");
  return h;
}

function json(obj, status, extra) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: corsHeaders({ "Content-Type": "application/json", ...extra }),
  });
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin");

    if (request.method === "OPTIONS") {
      // Preflight: answered before the origin check so browsers always get a
      // clean CORS response; the real request is still checked below.
      return new Response(null, {
        status: 204,
        headers: corsHeaders({
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-Csrf-Token",
          "Access-Control-Max-Age": "86400",
        }),
      });
    }

    if (origin !== ALLOWED_ORIGIN) {
      return new Response("Forbidden", { status: 403 });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/+/, "");
    const rule = ALLOWED[request.method];
    if (!rule || !rule.test(path)) {
      return json({ message: "Not found" }, 404);
    }

    const upstreamHeaders = new Headers({ Accept: "application/json" });
    const contentType = request.headers.get("Content-Type");
    if (contentType) upstreamHeaders.set("Content-Type", contentType);
    const cookie = request.headers.get("Cookie");
    if (cookie) upstreamHeaders.set("Cookie", cookie);
    const csrf = request.headers.get("X-Csrf-Token");
    if (csrf) upstreamHeaders.set("X-Csrf-Token", csrf);

    let upstream;
    try {
      upstream = await fetch(UPSTREAM + path, {
        method: request.method,
        headers: upstreamHeaders,
        body: request.method === "POST" ? await request.text() : undefined,
      });
    } catch (e) {
      return json({ message: "Could not reach Mashov: " + e.message }, 502);
    }

    const headers = corsHeaders({
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
    });
    const reason = upstream.headers.get("Reason");
    if (reason) headers.set("Reason", reason);
    const csrfOut = upstream.headers.get("X-Csrf-Token");
    if (csrfOut) headers.set("X-Csrf-Token", csrfOut);

    // Carry Mashov's session cookie back to the browser, rewritten so it is
    // scoped to this relay's own address instead of web.mashov.info.
    for (const [key, value] of upstream.headers) {
      if (key.toLowerCase() !== "set-cookie") continue;
      let cookieOut = value.replace(/;\s*domain=[^;]*/i, "");
      cookieOut = /;\s*samesite=/i.test(cookieOut)
        ? cookieOut.replace(/;\s*samesite=[^;]*/i, "; SameSite=None")
        : cookieOut + "; SameSite=None";
      if (!/;\s*secure/i.test(cookieOut)) cookieOut += "; Secure";
      headers.append("Set-Cookie", cookieOut);
    }

    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
  },
};
