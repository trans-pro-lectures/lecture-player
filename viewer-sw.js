// PDF Viewer as an app: works without the internet after the first visit, and
// takes a PDF shared to it from another app (Android's Share menu).
// Registered with scope "./pdf_viewer.html" only - the Lecture Player beside it
// (index.html, ask.html) is never touched by this worker.
const CACHE = "pdf-viewer-v1";
const LIBS = [
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js",
];
const OWN = ["./pdf_viewer.html", "./viewer.webmanifest", "./viewer-icon-192.png", "./viewer-icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(OWN);
    // the libraries: kept as they come (no-cors), so a CDN hiccup does not block install
    await Promise.all(LIBS.map(u => fetch(u, { mode: "no-cors" }).then(r => c.put(u, r)).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  // a PDF shared from another app: kept for the page, then the page opens it
  if (req.method === "POST" && url.searchParams.has("share")) {
    e.respondWith((async () => {
      try {
        const file = (await req.formData()).get("pdf");
        if (file) await putShared(file);
      } catch (err) { console.warn("PDF Viewer: the shared file was not received -", err); }
      return Response.redirect("./pdf_viewer.html?shared=1", 303);
    })());
    return;
  }
  if (req.method !== "GET") return;
  if (LIBS.includes(req.url)) {                  // libraries: cache first, they never change
    e.respondWith(caches.match(req.url).then(r => r || fetch(req)));
    return;
  }
  if (url.origin === location.origin) {          // own files: network first, so updates arrive
    e.respondWith((async () => {
      try {
        const r = await fetch(req);
        if (r.ok) (await caches.open(CACHE)).put(req, r.clone());
        return r;
      } catch {
        return (await caches.match(req, { ignoreSearch: true })) || Response.error();
      }
    })());
  }
});

// the same IndexedDB the page uses ("pdf-viewer", store "kv")
function putShared(file) {
  return new Promise((res, rej) => {
    const o = indexedDB.open("pdf-viewer", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("kv");
    o.onerror = () => rej(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("kv", "readwrite");
      t.objectStore("kv").put(file, "shared");
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    };
  });
}
