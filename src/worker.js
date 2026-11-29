export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const ADMIN_PASSWORD = env.ADMIN_PASSWORD || "boba2026";

    // Redirect legacy /stream routes to /admin
    if (url.pathname === "/stream.html" || url.pathname === "/stream") {
      return Response.redirect(new URL("/admin", request.url), 302);
    }

    // Password-protect /admin and /admin.html at the Cloudflare Worker edge
    if (url.pathname === "/admin" || url.pathname === "/admin.html") {
      const authHeader = request.headers.get("Authorization") || "";
      let authorized = false;

      if (authHeader.startsWith("Basic ")) {
        try {
          const decoded = atob(authHeader.slice(6));
          const sepIndex = decoded.indexOf(":");
          const pass = sepIndex !== -1 ? decoded.slice(sepIndex + 1) : "";
          if (pass === ADMIN_PASSWORD) {
            authorized = true;
          }
        } catch (e) {
          authorized = false;
        }
      }

      if (!authorized) {
        return new Response("BobaStream Admin Access — Password Required", {
          status: 401,
          headers: {
            "WWW-Authenticate": 'Basic realm="BobaStream Admin Studio", charset="UTF-8"',
            "Content-Type": "text/plain; charset=utf-8"
          }
        });
      }

      return env.ASSETS.fetch(new Request(new URL("/admin.html", request.url)));
    }

    // Default route to public assets (index.html, gcash_qr.jpg, etc.)
    return env.ASSETS.fetch(request);
  }
};