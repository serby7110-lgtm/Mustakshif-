// Mustakshif Offline-First Service Worker

try {
  importScripts('https://storage.googleapis.com/workbox-cdn/releases/5.1.2/workbox-sw.js');
} catch (error) {
  // Continue with native Cache API offline strategy when Workbox CDN is unavailable
}

const SW_CACHE_VERSION = "v2";
const CACHE = "pwabuilder-page-" + SW_CACHE_VERSION;
const RUNTIME_CACHE = "mustakshif-runtime-" + SW_CACHE_VERSION;
const OFFLINE_AUDIO_CACHE = "mustakshif-offline-audio-v1";
const offlineFallbackPage = "/offline.html";

const PRECACHE_URLS = [
  "/",
  offlineFallbackPage,
  "/manifest.json",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/apple-touch-icon.png",
];

function isDevOrUncacheableUrl(urlString) {
  try {
    const reqUrl = new URL(urlString, self.location.origin);
    if (reqUrl.origin !== self.location.origin) {
      return false;
    }
    return (
      reqUrl.pathname.startsWith("/@vite") ||
      reqUrl.pathname.startsWith("/@react-refresh") ||
      reqUrl.pathname.startsWith("/@fs/") ||
      reqUrl.pathname.startsWith("/@id/") ||
      reqUrl.pathname.startsWith("/src/") ||
      reqUrl.pathname.startsWith("/node_modules/.vite") ||
      reqUrl.pathname.startsWith("/node_modules/") ||
      reqUrl.pathname.startsWith("/api/") ||
      reqUrl.searchParams.has("v") ||
      reqUrl.searchParams.has("t") ||
      reqUrl.searchParams.has("import") ||
      reqUrl.search.includes("?v=") ||
      reqUrl.search.includes("&v=")
    );
  } catch {
    return false;
  }
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.add(offlineFallbackPage);
      await Promise.allSettled(
        PRECACHE_URLS.filter((url) => url !== offlineFallbackPage).map(async (url) => {
          try {
            const response = await fetch(url, { cache: "no-cache" });
            if (response && response.ok) {
              if (url === "/") {
                const htmlText = await response.clone().text().catch(() => "");
                if (htmlText.includes("/src/main.tsx") || htmlText.includes("/@vite/client")) {
                  return;
                }
              }
              await cache.put(url, response);
            }
          } catch {
            // Skip individual optional precache failure without aborting SW install
          }
        })
      );
    })()
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== CACHE && k !== RUNTIME_CACHE && k !== OFFLINE_AUDIO_CACHE)
          .map((k) => caches.delete(k))
      );
      try {
        const runtimeCache = await caches.open(RUNTIME_CACHE);
        const cachedRequests = await runtimeCache.keys();
        for (const req of cachedRequests) {
          if (isDevOrUncacheableUrl(req.url)) {
            await runtimeCache.delete(req);
            continue;
          }
          const reqUrl = new URL(req.url);
          if (reqUrl.pathname === "/") {
            const matched = await runtimeCache.match(req);
            if (matched) {
              const htmlText = await matched.clone().text().catch(() => "");
              if (htmlText.includes("/src/main.tsx") || htmlText.includes("/@vite/client")) {
                await runtimeCache.delete(req);
              }
            }
          }
        }
      } catch {
        // Ignore runtime cache cleanup failure
      }
      await self.clients.claim();
    })()
  );
});

if (typeof workbox !== "undefined" && workbox.navigationPreload && workbox.navigationPreload.isSupported()) {
  try {
    workbox.navigationPreload.enable();
  } catch {
    // Ignore navigation preload errors
  }
}

async function handleNavigationRequest(event) {
  try {
    const preloadResp = await event.preloadResponse;
    if (preloadResp && preloadResp.ok) {
      const preloadText = await preloadResp.clone().text().catch(() => "");
      if (!preloadText.includes("/src/main.tsx") && !preloadText.includes("/@vite/client")) {
        const runtimeCache = await caches.open(RUNTIME_CACHE);
        runtimeCache.put(event.request, preloadResp.clone()).catch(() => {});
      }
      return preloadResp;
    }

    const networkResp = await fetch(event.request);
    if (networkResp && networkResp.ok) {
      const respClone = networkResp.clone();
      respClone
        .text()
        .then(async (htmlText) => {
          // Do not cache Vite dev HTML documents containing /src/main.tsx or /@vite/client
          if (htmlText.includes("/src/main.tsx") || htmlText.includes("/@vite/client")) {
            return;
          }
          const runtimeCache = await caches.open(RUNTIME_CACHE);
          await runtimeCache.put(event.request, networkResp.clone()).catch(() => {});
          const reqUrl = new URL(event.request.url);
          if (reqUrl.pathname === "/") {
            await runtimeCache.put("/", networkResp.clone()).catch(() => {});
          }
        })
        .catch(() => {});
    }
    return networkResp;
  } catch {
    const runtimeCache = await caches.open(RUNTIME_CACHE);
    const cachedRoute = await runtimeCache.match(event.request);
    if (cachedRoute) return cachedRoute;

    const cachedAppShell =
      (await runtimeCache.match("/")) ||
      (await caches.match("/"));
    if (cachedAppShell) return cachedAppShell;

    const offlineCache = await caches.open(CACHE);
    const cachedResp = await offlineCache.match(offlineFallbackPage);
    return cachedResp || Response.error();
  }
}

async function handleStaticAssetRequest(request) {
  if (isDevOrUncacheableUrl(request.url)) {
    return fetch(request);
  }

  const cached = await caches.match(request);
  const fetchPromise = fetch(request)
    .then(async (networkResp) => {
      if (networkResp && (networkResp.ok || networkResp.type === "opaque") && !isDevOrUncacheableUrl(request.url)) {
        const runtimeCache = await caches.open(RUNTIME_CACHE);
        runtimeCache.put(request, networkResp.clone()).catch(() => {});
      }
      return networkResp;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const fresh = await fetchPromise;
  if (fresh) return fresh;
  return new Response("", { status: 503, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  if (isDevOrUncacheableUrl(request.url)) {
    return;
  }

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigationRequest(event));
    return;
  }

  if (
    isSameOrigin &&
    (url.pathname.startsWith("/images/entities/full/") ||
      url.pathname.startsWith("/images/stories/full/"))
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).catch(
          () => new Response("", { status: 503, statusText: "Offline" })
        );
      })
    );
    return;
  }

  const isGoogleFont =
    url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";

  if (isSameOrigin || isGoogleFont) {
    const dest = request.destination;
    const isStaticAsset =
      dest === "script" ||
      dest === "style" ||
      dest === "image" ||
      dest === "font" ||
      dest === "manifest" ||
      url.pathname.startsWith("/assets/") ||
      url.pathname.startsWith("/images/") ||
      url.pathname.startsWith("/icons/");

    if (isStaticAsset || isGoogleFont) {
      event.respondWith(handleStaticAssetRequest(request));
    }
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification && event.notification.data ? event.notification.data : {};
  const mythId = typeof data.mythId === "string" ? data.mythId : "";
  const targetUrl =
    typeof data.url === "string" && data.url
      ? data.url
      : mythId
      ? "/?myth=" + encodeURIComponent(mythId) + "&autostart=1"
      : "/?autostart=1";

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if ("focus" in client) {
          await client.focus();
        }
        client.postMessage({
          type: "OPEN_MYTH",
          mythId,
          url: targetUrl,
        });
        if ("navigate" in client && typeof client.navigate === "function") {
          try {
            await client.navigate(targetUrl);
          } catch {
            // PostMessage already handles SPA deep-link routing if navigate is blocked
          }
        }
        return;
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
