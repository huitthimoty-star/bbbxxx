const json = (o, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });

const CAMS = ["cam1", "cam2", "cam3", "cam4", "cam5", "twitch"];
const imgKey = cam => (cam === "default" ? "offline-image" : `offline-image:${cam}`);

function parseCam(urlObj) {
  const cam = (urlObj.searchParams.get("cam") || "default").trim().toLowerCase();
  if (cam === "default") return "default";
  return CAMS.includes(cam) ? cam : null;
}

export async function handleApi(req, env) {
  const u = new URL(req.url);
  const p = u.pathname;
  if (!p.startsWith("/api/")) return null;
  const authed = !!env.ADMIN_TOKEN && req.headers.get("authorization") === "Bearer " + env.ADMIN_TOKEN;

  if (p === "/api/verify") {
    return authed ? json({ ok: true }) : json({ error: "unauthorized" }, 401);
  }

  if (p === "/api/config") {
    if (req.method === "GET") {
      const v = (await env.BOBA_KV.get("config")) || "{}";
      return new Response(v, {
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }
    if (req.method === "PUT") {
      if (!authed) return json({ error: "unauthorized" }, 401);
      let body;
      try {
        body = await req.json();
      } catch {
        return json({ error: "bad json" }, 400);
      }
      const cameras = {};
      const offlineImages = {};
      for (const k of CAMS) {
        const c = (body.cameras || {})[k];
        if (!c) continue;
        const url = String(c.url || "").trim();
        if (url && !/^https:\/\//i.test(url)) {
          return json({ error: k + ": link must start with https://" }, 400);
        }
        cameras[k] = {
          name: String(c.name || "").slice(0, 60),
          url: url.slice(0, 500),
          online: c.online !== false
        };
        offlineImages[k] = !!(body.offlineImages && body.offlineImages[k]);
      }
      const cfg = {
        cameras,
        offlineImage: !!body.offlineImage,
        offlineImages,
        updated: Date.now()
      };
      await env.BOBA_KV.put("config", JSON.stringify(cfg));
      return json({ ok: true, updated: cfg.updated });
    }
  }

  if (p === "/api/offline-image") {
    const cam = parseCam(u);
    if (!cam) return json({ error: "invalid camera" }, 400);
    const key = imgKey(cam);

    if (req.method === "GET") {
      let buf = await env.BOBA_KV.get(key, "arrayBuffer");
      if (!buf && cam !== "default") {
        buf = await env.BOBA_KV.get("offline-image", "arrayBuffer");
      }
      return buf
        ? new Response(buf, { headers: { "content-type": "image/jpeg", "cache-control": "no-store" } })
        : new Response("", { status: 404 });
    }
    if (!authed) return json({ error: "unauthorized" }, 401);
    if (req.method === "PUT") {
      const buf = await req.arrayBuffer();
      const b = new Uint8Array(buf);
      if (!b.length || b.length > 5_000_000) return json({ error: "image must be under 5 MB" }, 413);
      if (b[0] !== 0xff || b[1] !== 0xd8) return json({ error: "image must be a JPEG" }, 415);
      await env.BOBA_KV.put(key, buf);
      return json({ ok: true, cam });
    }
    if (req.method === "DELETE") {
      await env.BOBA_KV.delete(key);
      return json({ ok: true, cam });
    }
  }

  return json({ error: "not found" }, 404);
}

export default {
  async fetch(req, env) {
    return (
      (await handleApi(req, env)) ||
      (env.ASSETS ? env.ASSETS.fetch(req) : new Response("Not found", { status: 404 }))
    );
  }
};
