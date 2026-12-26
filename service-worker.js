const CACHE_NAME = "vaii-shell-v1";
const APP_SHELL = [
    "/",
    "/index.html",
    "/style.css",
    "/manifest.json",
    "/script.js",
    "/firebaseConfig.js",
    "/foodData.js",
    "/crypto.js",
    "/nasaApod.js",
    "/wordpress.js",
    "/chat.js",
    "/school.js",
    "/maps.js",
    "/nativeCommands.js",
    "/translation.js",
    "/terminal.js",
    "/notifications.js",
    "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js",
    "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js",
    "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js"
];

self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await Promise.allSettled(APP_SHELL.map(asset => cache.add(asset)));
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames
            .filter(cacheName => cacheName.startsWith("vaii-shell-") && cacheName !== CACHE_NAME)
            .map(cacheName => caches.delete(cacheName)));
        await self.clients.claim();
    })());
});

function isCacheableRequest(request, url) {
    if (request.method !== "GET") return false;
    if (url.origin === self.location.origin) return !url.pathname.startsWith("/api/");
    return url.origin === "https://www.gstatic.com" && /\/firebase-[^/]+\.js$/.test(url.pathname);
}

async function refreshCache(request, cache) {
    try {
        const response = await fetch(request);
        if (response.ok && response.type !== "opaque") await cache.put(request, response.clone());
        return response;
    } catch {
        return null;
    }
}

self.addEventListener("fetch", event => {
    const request = event.request;
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname.startsWith("/api/")) return;

    if (request.mode === "navigate" && url.origin === self.location.origin) {
        event.respondWith((async () => {
            const cache = await caches.open(CACHE_NAME);
            const response = await refreshCache(request, cache);
            return response || await cache.match("/index.html") || Response.error();
        })());
        return;
    }

    if (!isCacheableRequest(request, url)) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedResponse = await cache.match(request);
        const update = refreshCache(request, cache);
        if (cachedResponse) {
            event.waitUntil(update);
            return cachedResponse;
        }
        return await update || Response.error();
    })());
});

self.addEventListener("notificationclick", event => {
    event.notification.close();
    const source = event.notification.data?.source;
    const targetUrl = new URL(event.notification.data?.url || "/", self.location.origin).href;
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const client of windows) {
            if (new URL(client.url).origin !== self.location.origin) continue;
            await client.focus();
            client.postMessage({ type: "vaii-notification-click", source });
            return;
        }
        await self.clients.openWindow(targetUrl);
    })());
});
