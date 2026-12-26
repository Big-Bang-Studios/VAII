import assert from "node:assert/strict";
import test from "node:test";

import {
    getNotificationPreferences,
    initializeOfflineSupport,
    isNotificationSourceEnabled,
    requestNotificationPermission,
    saveNotificationPreferences
} from "../notifications.js";

function createStorage(initialValue = null) {
    return {
        value: initialValue,
        getItem() { return this.value; },
        setItem(_key, value) { this.value = value; }
    };
}

test("notification preferences default off and normalize each source", () => {
    const storage = createStorage();
    assert.deepEqual(getNotificationPreferences(storage), {
        enabled: false,
        chat: false,
        school: false,
        maps: false
    });
    assert.deepEqual(saveNotificationPreferences({ enabled: true, chat: true, school: "yes", maps: true }, storage), {
        enabled: true,
        chat: true,
        school: false,
        maps: true
    });
    assert.equal(isNotificationSourceEnabled("chat", getNotificationPreferences(storage)), true);
    assert.equal(isNotificationSourceEnabled("school", getNotificationPreferences(storage)), false);
    assert.equal(isNotificationSourceEnabled("unknown", getNotificationPreferences(storage)), false);
});

test("invalid notification preferences safely default off", () => {
    assert.deepEqual(getNotificationPreferences(createStorage("invalid")), {
        enabled: false,
        chat: false,
        school: false,
        maps: false
    });
});

test("notification permission is requested only when the browser supports it", async () => {
    assert.equal(await requestNotificationPermission(null), "unsupported");
    assert.equal(await requestNotificationPermission({ permission: "granted" }), "granted");
    let requested = 0;
    assert.equal(await requestNotificationPermission({
        permission: "default",
        async requestPermission() { requested++; return "granted"; }
    }), "granted");
    assert.equal(requested, 1);
});

test("offline support registers the root service worker when available", async () => {
    let registration;
    const result = await initializeOfflineSupport({
        serviceWorker: {
            async register(path, options) {
                registration = { path, options };
                return "registered";
            }
        }
    });
    assert.equal(result, "registered");
    assert.deepEqual(registration, { path: "/service-worker.js", options: { scope: "/" } });
    assert.equal(await initializeOfflineSupport({}), null);
});
