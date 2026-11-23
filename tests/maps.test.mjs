import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const mapsSource = await readFile(fileURLToPath(new URL("../maps.js", import.meta.url)), "utf8");
const { buildDirectionsUrl, getPreciseLocation, isDeveloperModeEnabled, parseDirectionsResponse } =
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
                    { name: "Main Street", maneuver: { type: "turn", modifier: "left" } }
                ]
            }]
        }]
    });

    assert.deepEqual(route.coordinates, [[-74.006, 40.7128], [-73.9352, 40.7306]]);
    assert.deepEqual(route.steps, ["depart onto Broadway", "turn left onto Main Street"]);
    assert.throws(() => parseDirectionsResponse({ code: "NoRoute", routes: [] }), /No route was found/);
    assert.throws(() => parseDirectionsResponse({
        code: "Ok",
        routes: [{ distance: 1, duration: 1, geometry: { coordinates: [[181, 40]] } }]
    }), /No route was found/);
});
