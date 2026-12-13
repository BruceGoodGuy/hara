// hara-web: serves the prerendered site from Workers Static Assets and forwards
// /api/* to hara-api over a service binding, so the browser sees one origin
// (cookies stay first-party, CSP connect-src 'self' holds). Only /api/* runs this
// code (run_worker_first); every other request is served as a static asset.

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: Fetcher;
  API: Fetcher;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      // hara-api mounts its routes at /v1, without the /api prefix.
      url.pathname = url.pathname.slice("/api".length) || "/";
      return env.API.fetch(new Request(url, request));
    }
    return env.ASSETS.fetch(request);
  },
};
