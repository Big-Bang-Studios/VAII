import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const mapsSource = await readFile(fileURLToPath(new URL("../maps.js", import.meta.url)), "utf8");
const {
    buildDirectionsUrl,
    canPrintRoute,
    geocodeLocation,
    getFavoritePlaces,
    getMapsPreferences,
    getPreciseLocation,
    isDeveloperModeEnabled,
    parseDirectionsResponse,
    removeFavoritePlace,
    searchLocationSuggestions,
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

test("full pasted addresses are geocoded as one query, including city, state, and ZIP", async () => {
    let requestedUrl;
    const location = await geocodeLocation(
        "123 Main Street, Springfield, Illinois 62704",
        async url => {
            requestedUrl = new URL(url);
            return {
                ok: true,
                async json() {
                    return {
                        features: [{
                            geometry: { coordinates: [-89.6501, 39.7817] },
                            properties: {
                                housenumber: "123",
                                street: "Main Street",
                                city: "Springfield",
                                state: "Illinois",
                                postcode: "62704",
                                country: "USA"
                            }
                        }]
                    };
                }
            };
        }
    );

    assert.equal(requestedUrl.searchParams.get("q"), "123 Main Street, Springfield, Illinois 62704");
    assert.deepEqual(location, {
        latitude: 39.7817,
        longitude: -89.6501,
        label: "123 Main Street, Springfield, Illinois, 62704, USA"
    });
});

test("address geocoding retries through the VAII proxy after a browser fetch failure", async () => {
    const requests = [];
    const location = await geocodeLocation(
        "123 Main Street, Springfield, Illinois 62704",
        async request => {
            requests.push(request);
            if (request instanceof URL) throw new TypeError("Failed to fetch");
            const proxyRequest = new URLSearchParams(request.split("?")[1]);
            assert.match(proxyRequest.get("url"), /^https:\/\/photon\.komoot\.io\/api\/\?q=123\+Main\+Street/);
            return {
                ok: true,
                async json() {
                    return {
                        features: [{
                            geometry: { coordinates: [-89.6501, 39.7817] },
                            properties: {
                                housenumber: "123",
                                street: "Main Street",
                                city: "Springfield",
                                state: "Illinois",
                                postcode: "62704",
                                country: "USA"
                            }
                        }]
                    };
                }
            };
        }
    );

    assert.equal(requests.length, 2);
    assert.deepEqual(location, {
        latitude: 39.7817,
        longitude: -89.6501,
        label: "123 Main Street, Springfield, Illinois, 62704, USA"
    });
});

test("full address geocoding reports a useful error when no result exists", async () => {
    await assert.rejects(
        geocodeLocation("Springfield, Illinois, 62704", async () => ({
            ok: true,
            async json() { return []; }
        })),
        /No matching location was found/
    );
});

test("ambiguous street numbers prefer the result nearest to the current location", async () => {
    let requestedUrl;
    const location = await geocodeLocation(
        "948 Benjamin",
        async url => {
            requestedUrl = new URL(url);
            return {
                ok: true,
                async json() {
                    return {
                        features: [
                            {
                                geometry: { coordinates: [-73.9, 40.7] },
                                properties: {
                                    housenumber: "948",
                                    street: "Benjamin Street",
                                    city: "New York",
                                    state: "New York",
                                    postcode: "10001"
                                }
                            },
                            {
                                geometry: { coordinates: [-122.4, 37.8] },
                                properties: {
                                    housenumber: "948",
                                    street: "Benjamin Avenue",
                                    city: "San Francisco",
                                    state: "California",
                                    postcode: "94103"
                                }
                            }
                        ]
                    };
                }
            };
        },
        { latitude: 37.81, longitude: -122.41 }
    );

    assert.equal(requestedUrl.searchParams.get("lat"), "37.81");
    assert.equal(requestedUrl.searchParams.get("lon"), "-122.41");
    assert.equal(location.label, "948 Benjamin Avenue, San Francisco, California, 94103");
});

test("nearby street searches ignore remote house-number matches and snap to the local road", async () => {
    const requests = [];
    const location = await geocodeLocation(
        "948 Benjamin",
        async url => {
            requests.push(url);
            if (url.hostname === "photon.komoot.io") {
                return {
                    ok: true,
                    async json() {
                        return {
                            features: [{
                                geometry: { coordinates: [-80.608332, 43.497632] },
                                properties: {
                                    housenumber: "948",
                                    street: "Benjamin Road",
                                    city: "Woolwich",
                                    state: "Ontario",
                                    country: "Canada"
                                }
                            }]
                        };
                    }
                };
            }
            assert.equal(url.hostname, "nominatim.openstreetmap.org");
            assert.equal(url.searchParams.get("bounded"), "1");
            assert.ok(url.searchParams.has("viewbox"));
            return {
                ok: true,
                async json() {
                    return [
                        {
                            lat: "28.3164817",
                            lon: "-81.3755439",
                            display_name: "Benjamin Drive, Kissimmee, Florida",
                            geojson: {
                                type: "LineString",
                                coordinates: [[-81.376, 28.316], [-81.375, 28.317]]
                            }
                        },
                        {
                            lat: "28.2241896",
                            lon: "-81.5751409",
                            display_name: "Benjamin Trail, Loughman, Florida",
                            geojson: {
                                type: "LineString",
                                coordinates: [[-81.576, 28.224], [-81.575, 28.2241], [-81.574, 28.2242]]
                            }
                        }
                    ];
                }
            };
        },
        { latitude: 28.2241, longitude: -81.5754 }
    );

    assert.equal(requests.length, 2);
    assert.equal(location.label, "Benjamin Trail, Loughman, Florida");
    assert.ok(Math.abs(location.latitude - 28.2241) < 0.0001);
    assert.ok(Math.abs(location.longitude - -81.5754) < 0.0001);
});

test("full city and ZIP details take priority over proximity", async () => {
    const location = await geocodeLocation(
        "948 Benjamin Street, New York, NY 10001",
        async () => ({
            ok: true,
            async json() {
                return {
                    features: [
                        {
                            geometry: { coordinates: [-73.9, 40.7] },
                            properties: {
                                housenumber: "948",
                                street: "Benjamin Street",
                                city: "New York",
                                state: "New York",
                                postcode: "10001"
                            }
                        },
                        {
                            geometry: { coordinates: [-122.4, 37.8] },
                            properties: {
                                housenumber: "948",
                                street: "Benjamin Avenue",
                                city: "San Francisco",
                                state: "California",
                                postcode: "94103"
                            }
                        }
                    ]
                };
            }
        }),
        { latitude: 37.81, longitude: -122.41 }
    );

    assert.equal(location.label, "948 Benjamin Street, New York, 10001");
});

test("address suggestions search the entire typed query and include ZIP context", async () => {
    let requestedUrl;
    const suggestions = await searchLocationSuggestions(
        "123 Main Street, Springfield, Illinois 62704",
        async url => {
            requestedUrl = new URL(url);
            return {
                ok: true,
                async json() {
                    return {
                        features: [{
                            geometry: { coordinates: [-89.6501, 39.7817] },
                            properties: {
                                housenumber: "123",
                                street: "Main Street",
                                city: "Springfield",
                                state: "Illinois",
                                postcode: "62704",
                                country: "United States"
                            }
                        }]
                    };
                }
            };
        }
    );

    assert.equal(requestedUrl.searchParams.get("q"), "123 Main Street, Springfield, Illinois 62704");
    assert.deepEqual(suggestions, [{
        latitude: 39.7817,
        longitude: -89.6501,
        label: "123 Main Street, Springfield, Illinois, 62704, United States"
    }]);
});

test("address suggestions wait for at least three characters", async () => {
    let fetchCalled = false;
    assert.deepEqual(await searchLocationSuggestions("NY", async () => {
        fetchCalled = true;
        throw new Error("Should not fetch.");
    }), []);
    assert.equal(fetchCalled, false);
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
