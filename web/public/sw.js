// Minimal service worker: makes Kavach installable and keeps the app shell available offline.
// Checks always go to the network; we never cache API answers.
const CACHE = "kavach-shell-v2";
const SHARE = "kavach-share";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== SHARE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Share target: Android posts the shared text / files here. Keep an image in a cache for the page,
// put text in the URL, and open the check screen.
async function handleShare(req) {
  const form = await req.formData();
  const parts = [form.get("title"), form.get("text"), form.get("url")].filter((v) => typeof v === "string" && v.trim());
  let image = false;
  for (const f of form.getAll("media")) {
    if (!(f instanceof File)) continue;
    if (f.type.startsWith("image/") && !image) {
      const c = await caches.open(SHARE);
      await c.put("/shared-image", new Response(f, { headers: { "content-type": f.type } }));
      image = true;
    } else if (f.type.startsWith("text/") || /\.txt$/i.test(f.name)) {
      parts.push((await f.text()).slice(0, 4000));
    }
  }
  const q = new URLSearchParams();
  const text = parts.join("\n").trim().slice(0, 4000);
  if (text) q.set("text", text);
  if (image) q.set("image", "1");
  return Response.redirect("/?" + q.toString(), 303);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method === "POST" && new URL(req.url).pathname === "/share-target") {
    e.respondWith(handleShare(req).catch(() => Response.redirect("/", 303)));
    return;
  }
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/")));
  }
});
