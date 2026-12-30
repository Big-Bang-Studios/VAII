import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const mapsSource = await readFile(fileURLToPath(new URL("../maps.js", import.meta.url)), "utf8");
const {
    buildDirectionsUrl,
    canPrintRoute,
    geocodeLocation,
    getCityBoundary,
    getFavoritePlaces,
    getMapsPreferences,
    getNavigationNotificationDistance,
    getPreciseLocation,
    isDeveloperModeEnabled,
    parseDirectionsResponse,
    removeFavoritePlace,
    searchCitiesInBounds,
    searchLocationSuggestions,
    saveFavoritePlace,
    saveMapsPreferences,
    supportsScreenWakeLock,
    watchPreciseLocation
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

test("map turn notifications use five seconds of travel at current or fallback speed", () => {
    assert.equal(getNavigationNotificationDistance("walking", 2), 10);
    assert.equal(getNavigationNotificationDistance("driving", 10), 50);
    assert.equal(getNavigationNotificationDistance("walking", 0), 7);
    assert.equal(getNavigationNotificationDistance("driving", null), 69.5);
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

test("live map location watches for fresh high-accuracy position updates", () => {
    let update;
    let locationError;
    let locationErrorCallback;
    let requestOptions;
    let locationSuccess;
    const watchId = watchPreciseLocation(
        location => { update = location; },
        error => { locationError = error; },
        {
            watchPosition(success, error, options) {
                locationSuccess = success;
                locationErrorCallback = error;
                assert.equal(typeof error, "function");
                requestOptions = options;
                return 42;
            }
        }
    );

    assert.equal(watchId, 42);
    assert.equal(requestOptions.enableHighAccuracy, true);
    assert.equal(requestOptions.maximumAge, 0);
    assert.equal(requestOptions.timeout, 15000);
    const position = { coords: { latitude: 40.7, longitude: -74, accuracy: 8 } };
    locationSuccess(position);
    assert.deepEqual(update, { latitude: 40.7, longitude: -74, accuracy: 8 });
    const error = new Error("Location unavailable.");
    locationErrorCallback(error);
    assert.equal(locationError, error);
});

test("city boundary lookup uses current OSM administrative geometry for the city at a map point", async () => {
    const requests = [];
    const boundaryFeature = {
        type: "Feature",
        properties: {
            name: "New York",
            category: "boundary",
            type: "administrative",
            osm_type: "relation",
            osm_id: 175905
        },
        geometry: { type: "MultiPolygon", coordinates: [[[[ -74, 40 ], [ -73, 40 ], [ -73, 41 ], [ -74, 40 ]]]] }
    };
    const boundary = await getCityBoundary(40.7128, -74.006, async url => {
        const requestUrl = new URL(url);
        requests.push(requestUrl);
        return {
            ok: true,
            async json() {
                if (requestUrl.pathname.endsWith("/reverse")) {
                    return {
                        type: "FeatureCollection",
                        features: [{
                            type: "Feature",
                            properties: {
                                name: "Manhattan",
                                addresstype: "suburb",
                                address: {
                                    city: "New York",
                                    state: "New York",
                                    country: "United States"
                                }
                            },
                            geometry: { type: "MultiPolygon", coordinates: [] }
                        }]
                    };
                }
                return {
                    type: "FeatureCollection",
                    features: [
                        {
                            ...boundaryFeature,
                            properties: { ...boundaryFeature.properties, name: "Newark" }
                        },
                        {
                            ...boundaryFeature,
                            geometry: { type: "Point", coordinates: [-74, 40.7] }
                        },
                        boundaryFeature
                    ]
                };
            }
        };
    });

    assert.equal(requests.length, 2);
    assert.equal(requests[0].searchParams.get("format"), "geojson");
    assert.equal(requests[0].searchParams.get("polygon_geojson"), "1");
    assert.equal(requests[0].searchParams.get("zoom"), "10");
    assert.equal(requests[1].searchParams.get("q"), "New York, New York, United States");
    assert.equal(requests[1].searchParams.get("polygon_geojson"), "1");
    assert.deepEqual(boundary, { name: "New York", feature: boundaryFeature });
});

test("city boundary lookup rejects locations without a valid administrative polygon", async () => {
    await assert.rejects(getCityBoundary(91, 0), /valid map location/);
    await assert.rejects(
        getCityBoundary(40.7, -74, async () => ({
            ok: true,
            async json() {
                return {
                    type: "FeatureCollection",
                    features: [{
                        type: "Feature",
                        properties: { name: "Nowhere", addresstype: "suburb", address: {} },
                        geometry: { type: "Point", coordinates: [0, 0] }
                    }]
                };
            }
        })),
        /No city was found/
    );
});

test("city names are loaded as clickable OSM city and town locations inside the map view", async () => {
    let requestedUrl;
    const cities = await searchCitiesInBounds({
        west: -74.1,
        south: 40.5,
        east: -73.7,
        north: 40.9
    }, async url => {
        const proxyUrl = new URL(url, "https://vaii.test");
        assert.equal(proxyUrl.pathname, "/api/proxy");
        requestedUrl = new URL(proxyUrl.searchParams.get("url"));
        return {
            ok: true,
            async json() {
                return {
                    features: [
                        {
                            properties: {
                                name: "New York",
                                osm_key: "place",
                                osm_value: "city",
                                osm_id: 1,
                                state: "New York",
                                country: "United States"
                            },
                            geometry: { type: "Point", coordinates: [-74.006, 40.7128] }
                        },
                        {
                            properties: {
                                name: "Union City",
                                osm_key: "place",
                                osm_value: "town",
                                osm_id: 2
                            },
                            geometry: { type: "Point", coordinates: [-74.02, 40.78] }
                        },
                        {
                            properties: {
                                name: "Not a city",
                                osm_key: "amenity",
                                osm_value: "school",
                                osm_id: 3
                            },
                            geometry: { type: "Point", coordinates: [-74, 40.7] }
                        },
                        {
                            properties: {
                                name: "Invalid coordinates",
                                osm_key: "place",
                                osm_value: "city",
                                osm_id: 4
                            },
                            geometry: { type: "Point", coordinates: [181, 40.7] }
                        }
                    ]
                };
            }
        };
    });

    assert.equal(requestedUrl.searchParams.get("q"), "city");
    assert.deepEqual(requestedUrl.searchParams.getAll("osm_tag"), ["place:city", "place:town"]);
    assert.equal(requestedUrl.searchParams.get("bbox"), "-74.1,40.5,-73.7,40.9");
    assert.deepEqual(cities, [
        {
            id: "place/1",
            name: "New York",
            latitude: 40.7128,
            longitude: -74.006,
            location: "New York, United States"
        },
        {
            id: "place/2",
            name: "Union City",
            latitude: 40.78,
            longitude: -74.02,
            location: ""
        }
    ]);
    await assert.rejects(searchCitiesInBounds({ west: -181, south: -90, east: 180, north: 90 }), /valid map view/);
});

test("city labels fall back to the direct provider if VAII's proxy is unavailable", async () => {
    const requestedUrls = [];
    const cities = await searchCitiesInBounds({
        west: -74.1,
        south: 40.5,
        east: -73.7,
        north: 40.9
    }, async url => {
        requestedUrls.push(url);
        if (typeof url === "string" && url.startsWith("/api/proxy?")) {
            return { ok: false, status: 502 };
        }
        return {
            ok: true,
            async json() {
                return { features: [] };
            }
        };
    });

    assert.equal(requestedUrls.length, 3);
    assert.equal(new URL(requestedUrls[2]).hostname, "photon.komoot.io");
    assert.deepEqual(cities, []);
});

test("city labels retry the VAII proxy after a transient server error", async () => {
    let proxyAttempts = 0;
    const cities = await searchCitiesInBounds({
        west: -74.1,
        south: 40.5,
        east: -73.7,
        north: 40.9
    }, async url => {
        assert.equal(typeof url, "string");
        assert.match(url, /^\/api\/proxy\?/);
        proxyAttempts++;
        if (proxyAttempts === 1) return { ok: false, status: 503 };
        return {
            ok: true,
            async json() {
                return { features: [] };
            }
        };
    });

    assert.equal(proxyAttempts, 2);
    assert.deepEqual(cities, []);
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
            assert.match(proxyRequest.get("url"), /^https:\/\/geocode\.arcgis\.com\/.*SingleLine=123\+Main\+Street/);
            return {
                ok: true,
                async json() {
                    return {
                        candidates: [{
                            address: "123 Main Street, Springfield, Illinois, 62704",
                            score: 100,
                            location: { x: -89.6501, y: 39.7817 },
                            attributes: {
                                Addr_type: "PointAddress",
                                AddNum: "123",
                                Postal: "62704",
                                LongLabel: "123 Main Street, Springfield, Illinois, 62704, USA"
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

test("numbered addresses use verified house points and current-location bias", async () => {
    let requestedUrl;
    const location = await geocodeLocation(
        "948 Benjamin",
        async url => {
            requestedUrl = new URL(url);
            return {
                ok: true,
                async json() {
                    return {
                        candidates: [
                            {
                                address: "948 Benjamin Avenue, Winter Park, Florida",
                                score: 97,
                                location: { x: -81.366, y: 28.607 },
                                attributes: {
                                    Addr_type: "PointAddress",
                                    AddNum: "948",
                                    LongLabel: "948 Benjamin Avenue, Winter Park, Florida"
                                }
                            },
                            {
                                address: "948 Benjamin Trail, Davenport, Florida",
                                score: 92,
                                location: { x: -81.577576, y: 28.224413 },
                                attributes: {
                                    Addr_type: "PointAddress",
                                    AddNum: "948",
                                    LongLabel: "948 Benjamin Trail, Davenport, Florida"
                                }
                            }
                        ]
                    };
                }
            };
        },
        { latitude: 28.2241, longitude: -81.5754 }
    );

    assert.equal(requestedUrl.searchParams.get("location"), "-81.5754,28.2241");
    assert.equal(location.label, "948 Benjamin Trail, Davenport, Florida");
    assert.equal(location.latitude, 28.224413);
    assert.equal(location.longitude, -81.577576);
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

test("numbered destination searches never substitute a nearby street for a missing house", async () => {
    const requests = [];
    await assert.rejects(
        geocodeLocation(
            "948 Benjamin",
            async url => {
                requests.push(url);
                if (url.hostname === "geocode.arcgis.com") {
                    return { ok: true, async json() { return { candidates: [] }; } };
                }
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
                return {
                    ok: true,
                    async json() {
                        return [{
                            lat: "28.2241896",
                            lon: "-81.5751409",
                            display_name: "Benjamin Trail, Loughman, Florida",
                            address: { road: "Benjamin Trail" },
                            geojson: {
                                type: "LineString",
                                coordinates: [[-81.576, 28.224], [-81.575, 28.2241]]
                            }
                        }];
                    }
                };
            },
            { latitude: 28.2241, longitude: -81.5754 }
        ),
        /No exact map entry was found for house number 948/
    );

    assert.equal(requests.length, 3);
});

test("exact mapped house coordinates are not shifted to the nearby street centerline", async () => {
    let houseLookupUrl;
    const location = await geocodeLocation(
        "948 Benjamin Trail, Loughman, Florida 33858",
        async url => {
            houseLookupUrl = url;
            return {
                ok: true,
                async json() {
                    return {
                        candidates: [{
                            address: "948 Benjamin Trail, Loughman, Florida 33858",
                            score: 100,
                            location: { x: -81.5754, y: 28.2241 },
                            attributes: {
                                Addr_type: "PointAddress",
                                AddNum: "948",
                                Postal: "33858",
                                LongLabel: "948 Benjamin Trail, Loughman, Florida 33858"
                            }
                        }
                        ]
                    };
                }
            };
        },
        { latitude: 28.2244, longitude: -81.57651 }
    );

    assert.equal(houseLookupUrl.hostname, "geocode.arcgis.com");
    assert.deepEqual(location, {
        latitude: 28.2241,
        longitude: -81.5754,
        label: "948 Benjamin Trail, Loughman, Florida 33858"
    });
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
