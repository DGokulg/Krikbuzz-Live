// Cache the app shell only. Match data is recovered from the atomic checkpoint.
const name = "krikbuzz-shell-v2";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name);
      const page = await fetch("/", { cache: "no-store" });
      const html = await page.clone().text();
      const assets = [
        ...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
      ].map((x) => x[1]);
      await cache.addAll([
        ...assets,
        "/ball.svg",
        "/manifest.webmanifest",
        "/match-night.webp",
      ]);
      await cache.put("/", page);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== location.origin ||
    !(
      url.pathname === "/" ||
      url.pathname.startsWith("/assets/") ||
      ["/ball.svg", "/manifest.webmanifest", "/match-night.webp"].includes(
        url.pathname,
      )
    )
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(name);
      const key = url.pathname === "/" ? "/" : req;
      const cached = await cache.match(key, { ignoreVary: true });
      if (cached && key !== "/") return cached;
      try {
        const res = await fetch(req);
        if (res.ok) await cache.put(key, res.clone());
        return res;
      } catch (e) {
        if (cached) return cached;
        throw e;
      }
    })(),
  );
});
self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { seq, title, body } = event.data.json();
  if (
    !Number.isSafeInteger(seq) ||
    typeof title !== "string" ||
    typeof body !== "string"
  )
    return;
  event.waitUntil(
    self.registration
      .showNotification(title, {
        body,
        tag: "krikbuzz-demo-" + seq,
        icon: "/ball.svg",
        badge: "/ball.svg",
        data: { seq },
      })
      .then(async () => {
        // Browsers may dismiss notifications before a fan reopens the score.
        // Keep just the latest acknowledged delivery, without the push endpoint.
        const receipts = await caches.open("wicket-delivery");
        await receipts.put(
          "/latest-wicket",
          Response.json({ seq, shownAt: Date.now() }),
        );
      }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const page of pages)
        if (new URL(page.url).origin === self.location.origin)
          return page.focus();
      return self.clients.openWindow("/");
    })(),
  );
});
