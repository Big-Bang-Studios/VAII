const NOTIFICATION_PREFERENCES_KEY = "vaii_notification_preferences_v1";
const NOTIFICATION_SOURCES = ["chat", "school", "maps"];

function normalizePreferences(preferences = {}) {
    return {
        enabled: preferences.enabled === true,
        chat: preferences.chat === true,
        school: preferences.school === true,
        maps: preferences.maps === true
    };
}

export function getNotificationPreferences(storage = localStorage) {
    try {
        return normalizePreferences(JSON.parse(storage.getItem(NOTIFICATION_PREFERENCES_KEY) || "{}"));
    } catch {
        return normalizePreferences();
    }
}

export function saveNotificationPreferences(preferences, storage = localStorage) {
    const normalized = normalizePreferences(preferences);
    storage.setItem(NOTIFICATION_PREFERENCES_KEY, JSON.stringify(normalized));
    return normalized;
}

export function isNotificationSourceEnabled(source, preferences = getNotificationPreferences()) {
    return NOTIFICATION_SOURCES.includes(source) && preferences.enabled && preferences[source];
}

export async function requestNotificationPermission(notificationApi = globalThis.Notification) {
    if (!notificationApi) return "unsupported";
    if (notificationApi.permission === "granted" || notificationApi.permission === "denied") {
        return notificationApi.permission;
    }
    if (typeof notificationApi.requestPermission !== "function") return "unsupported";
    return notificationApi.requestPermission();
}

export async function showVaiiNotification(source, title, body, options = {}) {
    const preferences = getNotificationPreferences();
    if (!isNotificationSourceEnabled(source, preferences) || globalThis.Notification?.permission !== "granted") {
        return false;
    }

    const notificationOptions = {
        body: String(body || "").slice(0, 240),
        tag: options.tag || `vaii-${source}-${Date.now()}`,
        data: { source, url: options.url || "/" }
    };

    try {
        const registration = await navigator.serviceWorker?.ready;
        if (registration?.showNotification) {
            await registration.showNotification(String(title || "VAII"), notificationOptions);
        } else {
            new Notification(String(title || "VAII"), notificationOptions);
        }
        return true;
    } catch (error) {
        console.warn("Could not show VAII notification:", error);
        return false;
    }
}

export function initializeOfflineSupport(navigatorApi = globalThis.navigator) {
    if (!navigatorApi?.serviceWorker) return Promise.resolve(null);
    return navigatorApi.serviceWorker.register("/service-worker.js", { scope: "/" }).catch(error => {
        console.warn("VAII offline support could not start:", error);
        return null;
    });
}
