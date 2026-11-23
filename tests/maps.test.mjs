import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const mapsSource = await readFile(fileURLToPath(new URL("../maps.js", import.meta.url)), "utf8");
const {
    buildDirectionsUrl,
    canPrintRoute,
    getFavoritePlaces,
    getMapsPreferences,
    getPreciseLocation,
    isDeveloperModeEnabled,
    parseDirectionsResponse,
    removeFavoritePlace,
    saveFavoritePlace,
    saveMapsPreferences,
    supportsScreenWakeLock
} =
    await import(`data:text/javascript;base64,${Buffer.from(mapsSource).toString("base64")}`);

const start = { latitude: 40.7128, longitude: -74.006 };
const destination = { latitude: 40.7306, longitude: -73.9352 };

test("experimental navigation requires developer mode", () => {
    const storage = { value: null, getItem() { return this.value; } };
    assert.equal(isDeveloperModeEnabled(storage), false);
    storage.value = "true";
    assert.equal(isDeveloperModeEnabled(storage), true);
    storage.value = "false";
    assert.equal(isDeveloperModeEnabled(storage), false);
});

test("screen wake lock support is detected without assuming browser support", () => {
    assert.equal(supportsScreenWakeLock({ request() {} }), true);
    assert.equal(supportsScreenWakeLock({}), false);
    assert.equal(supportsScreenWakeLock(null), false);
});

test("maps mode, automatic voice navigation, and auto-print preferences persist safely", () => {
    const storage = {
        value: null,
        getItem() { return this.value; },
        setItem(_key, value) { this.value = value; }
    };

    assert.deepEqual(getMapsPreferences(storage), {
        mode: "walking",
        liveVoice: false,
        autoPrint: false
    });
    saveMapsPreferences({ mode: "driving", liveVoice: true, autoPrint: true }, storage);
    assert.deepEqual(getMapsPreferences(storage), {
        mode: "driving",
        liveVoice: true,
        autoPrint: true
    });

    storage.value = "not valid json";
    assert.deepEqual(getMapsPreferences(storage), {
        mode: "walking",
        liveVoice: false,
        autoPrint: false
    });
    assert.deepEqual(saveMapsPreferences({ mode: "invalid", liveVoice: 1, autoPrint: true }, storage), {
        mode: "walking",
        liveVoice: false,
        autoPrint: true
    });
});

test("favorite places validate, persist as direction suggestions, and can be removed", () => {
    const storage = {
        value: null,
        getItem() { return this.value; },
        setItem(_key, value) { this.value = value; }
    };
    const home = { label: "Home", latitude: 40.7, longitude: -74 };

    assert.deepEqual(getFavoritePlaces(storage), []);
    assert.deepEqual(saveFavoritePlace(home, storage), home);
    assert.deepEqual(getFavoritePlaces(storage), [home]);
    saveFavoritePlace({ ...home, label: "Home address" }, storage);
    assert.deepEqual(getFavoritePlaces(storage), [{ ...home, label: "Home address" }]);
    assert.deepEqual(removeFavoritePlace(home, storage), []);
    assert.throws(() => saveFavoritePlace({ label: "Nowhere", latitude: 100, longitude: 0 }, storage), /valid destination/);
});

test("printable directions are limited to ten steps", () => {
    assert.equal(canPrintRoute(0), true);
    assert.equal(canPrintRoute(10), true);
    assert.equal(canPrintRoute(11), false);
    assert.equal(canPrintRoute(-1), false);
});

test("map location permission requests a fresh high-accuracy position", async () => {
    let requestOptions;
    const location = await getPreciseLocation({
        getCurrentPosition(success, _failure, options) {
            requestOptions = options;
            success({ coords: { latitude: 40.7, longitude: -74, accuracy: 8 } });
        }
    });

    assert.equal(requestOptions.enableHighAccuracy, true);
    assert.equal(requestOptions.maximumAge, 0);
    assert.deepEqual(location, { latitude: 40.7, longitude: -74, accuracy: 8 });
});

test("directions use OpenStreetMap walking and driving routers", () => {
    const walking = buildDirectionsUrl("walking", start, destination);
    const driving = buildDirectionsUrl("driving", start, destination);

    assert.match(walking, /^https:\/\/routing\.openstreetmap\.de\/routed-foot\//);
    assert.match(driving, /^https:\/\/router\.project-osrm\.org\//);
    assert.match(walking, /-74\.006,40\.7128;-73\.9352,40\.7306/);
    assert.match(driving, /steps=true/);
    assert.throws(() => buildDirectionsUrl("cycling", start, destination), /walking or driving/);
    assert.throws(() => buildDirectionsUrl("driving", { ...start, longitude: 181 }, destination), /coordinates/);
});

test("route responses expose geometry and readable turn steps", () => {
    const route = parseDirectionsResponse({
        code: "Ok",
        routes: [{
            distance: 1200,
            duration: 600,
            geometry: { coordinates: [[-74.006, 40.7128], [-73.9352, 40.7306]] },
            legs: [{
                steps: [
                    { name: "Broadway", maneuver: { type: "depart" } },
                    {
                        name: "Main Street",
                        distance: 300,
                        maneuver: { type: "turn", modifier: "left", location: [-73.99, 40.72] }
                    }
                ]
            }]
        }]
    });

    assert.deepEqual(route.coordinates, [[-74.006, 40.7128], [-73.9352, 40.7306]]);
    assert.deepEqual(route.steps, [
        { instruction: "Head out onto Broadway", distance: 0, location: null },
        { instruction: "turn left onto Main Street", distance: 300, location: [-73.99, 40.72] }
    ]);
    assert.throws(() => parseDirectionsResponse({ code: "NoRoute", routes: [] }), /No route was found/);
    assert.throws(() => parseDirectionsResponse({
        code: "Ok",
        routes: [{ distance: 1, duration: 1, geometry: { coordinates: [[181, 40]] } }]
    }), /No route was found/);
});
