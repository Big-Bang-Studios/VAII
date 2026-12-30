const DEVELOPER_MODE_KEY = "vaii_developer_mode";
const MAPS_PREFERENCES_KEY = "vaii_maps_preferences_v1";
const MAPS_FAVORITES_KEY = "vaii_maps_favorite_places_v1";
const MAX_MAP_FAVORITES = 30;
const LEAFLET_VERSION = "1.9.4";
const DEFAULT_MAP_CENTER = [20, 0];
const MAX_PRINTABLE_ROUTE_STEPS = 10;
const NOMINATIM_MIN_REQUEST_INTERVAL_MS = 1000;
const CITY_LABEL_MIN_ZOOM = 3;
const CITY_LABEL_MAX_ZOOM = 15;

let overlay = null;
let mapElements = null;
let leafletPromise = null;
let mapInstance = null;
let locationMarker = null;
let accuracyCircle = null;
let destinationMarker = null;
let activeRoute = null;
let currentLocation = null;
let currentRoute = null;
let currentDestination = null;
let favoritePlaces = [];
let addressSuggestions = [];
let addressSuggestionTimer = null;
let addressSuggestionController = null;
let addressSuggestionRequestId = 0;
let contactLocationMarkers = new Map();
let contactLocationTimers = new Map();
let unsubscribeContactLocations = null;
let contactLocationsRequestId = 0;
let navigationWatchId = null;
let locationWatchId = null;
let followUserLocation = true;
let cityBoundaryRequestId = 0;
let cityBoundaryRequestQueue = Promise.resolve();
let lastNominatimRequestAt = 0;
let cityBoundaryLayer = null;
let cityNameMarkers = new Map();
let cityNamesRequestId = 0;
let cityNamesRefreshTimer = null;
let navigationStepIndex = 0;
let announcedNavigationStep = -1;
let notifiedNavigationStep = -1;
let closestNavigationStepDistance = Infinity;
let screenWakeLock = null;
let screenWakeLockRequestId = 0;
let contactSharing = null;
let mapNotificationHandler = () => {};

export function configureMapsContactSharing(services) {
    if (!services ||
        typeof services.getActiveContactLocationShares !== "function" ||
        typeof services.getSavedChatContacts !== "function" ||
        typeof services.requestContactLocationShare !== "function" ||
        typeof services.stopContactLocationShare !== "function" ||
        typeof services.subscribeToContactLocations !== "function") {
        throw new Error("VAII Maps requires the VAII Contact location-sharing services.");
    }
    contactSharing = services;
}

export function configureMapsNotifications(notify) {
    mapNotificationHandler = typeof notify === "function" ? notify : () => {};
}

export function getNavigationNotificationDistance(mode, speedMetersPerSecond) {
    const fallbackSpeed = mode === "driving" ? 13.9 : 1.4;
    const speed = Number.isFinite(speedMetersPerSecond) && speedMetersPerSecond > 0
        ? speedMetersPerSecond
        : fallbackSpeed;
    return speed * 5;
}

export function isDeveloperModeEnabled(storage = localStorage) {
    return storage.getItem(DEVELOPER_MODE_KEY) === "true";
}

export function getMapsPreferences(storage = localStorage) {
    let saved = {};
    try {
        const parsed = JSON.parse(storage.getItem(MAPS_PREFERENCES_KEY) || "{}");
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed;
    } catch {
        // Ignore invalid or outdated preferences and use safe defaults.
    }
    return {
        mode: saved.mode === "driving" ? "driving" : "walking",
        liveVoice: saved.liveVoice === true,
        autoPrint: saved.autoPrint === true
    };
}

export function saveMapsPreferences(preferences, storage = localStorage) {
    const saved = {
        mode: preferences.mode === "driving" ? "driving" : "walking",
        liveVoice: preferences.liveVoice === true,
        autoPrint: preferences.autoPrint === true
    };
    storage.setItem(MAPS_PREFERENCES_KEY, JSON.stringify(saved));
    return saved;
}

export function canPrintRoute(stepCount) {
    return Number.isInteger(stepCount) && stepCount >= 0 && stepCount <= MAX_PRINTABLE_ROUTE_STEPS;
}

export function getFavoritePlaces(storage = localStorage) {
    let saved;
    try {
        saved = JSON.parse(storage.getItem(MAPS_FAVORITES_KEY) || "[]");
    } catch {
        return [];
    }
    if (!Array.isArray(saved)) return [];
    return saved.filter(place =>
        place &&
        typeof place.label === "string" &&
        place.label.trim().length > 0 &&
        Number.isFinite(place.latitude) && place.latitude >= -90 && place.latitude <= 90 &&
        Number.isFinite(place.longitude) && place.longitude >= -180 && place.longitude <= 180
    ).slice(0, MAX_MAP_FAVORITES).map(place => ({
        label: place.label.trim().slice(0, 120),
        latitude: place.latitude,
        longitude: place.longitude
    }));
}

export function saveFavoritePlace(place, storage = localStorage) {
    if (!place || typeof place.label !== "string" || !place.label.trim() ||
        !Number.isFinite(place.latitude) || place.latitude < -90 || place.latitude > 90 ||
        !Number.isFinite(place.longitude) || place.longitude < -180 || place.longitude > 180) {
        throw new Error("Choose a valid destination before saving it.");
    }
    const saved = getFavoritePlaces(storage);
    const existingIndex = saved.findIndex(item =>
        item.latitude === place.latitude && item.longitude === place.longitude
    );
    const favorite = {
        label: place.label.trim().slice(0, 120),
        latitude: place.latitude,
        longitude: place.longitude
    };
    if (existingIndex >= 0) saved.splice(existingIndex, 1);
    saved.unshift(favorite);
    saved.splice(MAX_MAP_FAVORITES);
    storage.setItem(MAPS_FAVORITES_KEY, JSON.stringify(saved));
    return favorite;
}

export function removeFavoritePlace(place, storage = localStorage) {
    const saved = getFavoritePlaces(storage).filter(item =>
        item.latitude !== place.latitude || item.longitude !== place.longitude
    );
    storage.setItem(MAPS_FAVORITES_KEY, JSON.stringify(saved));
    return saved;
}

export function supportsScreenWakeLock(wakeLock = navigator.wakeLock) {
    return typeof wakeLock?.request === "function";
}

function isValidCoordinate(value) {
    return Number.isFinite(value) && value >= -180 && value <= 180;
}

export function buildDirectionsUrl(mode, start, destination) {
    if (!["walking", "driving"].includes(mode)) {
        throw new Error("Choose walking or driving directions.");
    }
    if (!start || !destination ||
        !isValidCoordinate(start.longitude) || !isValidCoordinate(destination.longitude) ||
        !Number.isFinite(start.latitude) || start.latitude < -90 || start.latitude > 90 ||
        !Number.isFinite(destination.latitude) || destination.latitude < -90 || destination.latitude > 90) {
        throw new Error("Valid start and destination coordinates are required.");
    }

    const service = mode === "walking"
        ? "https://routing.openstreetmap.de/routed-foot/route/v1/driving"
        : "https://router.project-osrm.org/route/v1/driving";
    const coordinates = `${start.longitude},${start.latitude};${destination.longitude},${destination.latitude}`;
    return `${service}/${coordinates}?overview=full&geometries=geojson&steps=true`;
}

async function fetchMapsJson(url, fetchImpl = fetch, serviceName = "Location service", { proxyFirst = false } = {}) {
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(url.toString())}`;
    const requests = proxyFirst
        ? [{ url: proxyUrl, source: "proxy" }, { url, source: "direct" }]
        : [{ url, source: "direct" }, { url: proxyUrl, source: "proxy" }];
    const errors = [];

    for (const request of requests) {
        const attempts = proxyFirst && request.source === "proxy" ? 2 : 1;
        let lastError;
        for (let attempt = 0; attempt < attempts; attempt++) {
            try {
                const response = await fetchImpl(request.url);
                if (!response.ok) {
                    const source = request.source === "proxy" ? "VAII proxy" : serviceName;
                    lastError = `${source} returned ${response.status}.`;
                    if (response.status < 500) break;
                } else {
                    return await response.json();
                }
            } catch (error) {
                lastError = error instanceof Error ? error.message : String(error);
            }
            if (attempt + 1 < attempts) {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
        }
        errors.push(lastError);
    }

    const [firstError, secondError] = errors;
    const failures = proxyFirst
        ? `through VAII's proxy (${firstError}) or directly (${secondError})`
        : `directly (${firstError}) or through VAII's proxy (${secondError})`;
    throw new Error(`${serviceName} could not be reached ${failures}.`);
}

function hasValidProximity(proximity) {
    return proximity &&
        Number.isFinite(proximity.latitude) && proximity.latitude >= -90 && proximity.latitude <= 90 &&
        Number.isFinite(proximity.longitude) && proximity.longitude >= -180 && proximity.longitude <= 180;
}

function isNearbyStreetSearch(query, proximity) {
    return hasValidProximity(proximity) &&
        !query.includes(",") &&
        !/\b\d{5}(?:-\d{4})?\b/.test(query) &&
        /^\d+\s+\S/.test(query);
}

function getRequestedHouseNumber(query) {
    return query.match(/^\s*(\d+[a-z]?(?:-\d+[a-z]?)?)\s+/i)?.[1]?.toLowerCase() || null;
}

function isRequestedHouseNumber(query, candidateNumber) {
    const requestedNumber = getRequestedHouseNumber(query);
    return !requestedNumber ||
        (typeof candidateNumber === "string" && candidateNumber.trim().toLowerCase() === requestedNumber);
}

function getRequestedPostalCode(query) {
    return query.match(/\b\d{5}(?:-\d{4})?\b/)?.[0] || null;
}

function matchesRequestedPostalCode(query, candidatePostalCode) {
    const requestedPostalCode = getRequestedPostalCode(query);
    return !requestedPostalCode ||
        (typeof candidatePostalCode === "string" &&
            candidatePostalCode.startsWith(requestedPostalCode.slice(0, 5)));
}

function chooseNearestLocation(locations, proximity, query) {
    const hasExplicitContext = query.includes(",") ||
        /\b\d{5}(?:-\d{4})?\b/.test(query) ||
        query.split(/\s+/).length >= 4;
    if (!hasValidProximity(proximity) || locations.length < 2 || hasExplicitContext) {
        return locations[0];
    }
    return locations.reduce((nearest, location) => {
        const distance = distanceBetweenCoordinates(location, proximity);
        const nearestDistance = distanceBetweenCoordinates(nearest, proximity);
        return distance < nearestDistance ? location : nearest;
    });
}

async function searchExactAddressCandidates(query, fetchImpl, proximity) {
    if (!getRequestedHouseNumber(query)) return [];

    const url = new URL("https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates");
    const params = new URLSearchParams({
        SingleLine: query,
        f: "json",
        outFields: "*",
        maxLocations: "20"
    });
    if (hasValidProximity(proximity)) {
        params.set("location", `${proximity.longitude},${proximity.latitude}`);
    }
    url.search = params;
    const data = await fetchMapsJson(url, fetchImpl, "The address search service");
    if (!Array.isArray(data?.candidates)) {
        throw new Error("The address search service returned an invalid response.");
    }

    return data.candidates.flatMap(candidate => {
        const attributes = candidate?.attributes;
        const latitude = Number(candidate?.location?.y);
        const longitude = Number(candidate?.location?.x);
        const label = typeof attributes?.LongLabel === "string"
            ? attributes.LongLabel
            : typeof candidate?.address === "string"
                ? candidate.address
                : "";
        if (attributes?.Addr_type !== "PointAddress" ||
            !isRequestedHouseNumber(query, String(attributes.AddNum ?? "")) ||
            !matchesRequestedPostalCode(query, String(attributes.Postal ?? "")) ||
            !label.trim() || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
            !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return [];
        return [{ latitude, longitude, label: label.trim() }];
    });
}

function distanceBetweenCoordinates(first, second) {
    const radians = degrees => degrees * Math.PI / 180;
    const latitudeDelta = radians(second.latitude - first.latitude);
    const longitudeDelta = radians(second.longitude - first.longitude);
    const haversine = Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(first.latitude)) * Math.cos(radians(second.latitude)) *
        Math.sin(longitudeDelta / 2) ** 2;
    return 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export async function geocodeLocation(query, fetchImpl = fetch, proximity = null) {
    const cleanQuery = typeof query === "string" ? query.trim() : "";
    if (!cleanQuery) throw new Error("Enter a destination to search.");

    try {
        const suggestions = await searchLocationSuggestions(cleanQuery, fetchImpl, proximity);
        if (suggestions.length) return chooseNearestLocation(suggestions, proximity, cleanQuery);
    } catch {
        // Use the secondary geocoder if address suggestions are unavailable.
    }

    const url = new URL("https://nominatim.openstreetmap.org/search");
    const params = new URLSearchParams({
        q: cleanQuery,
        format: "jsonv2",
        limit: "10"
    });
    const nearbySearch = isNearbyStreetSearch(cleanQuery, proximity);
    if (nearbySearch) {
        const latitudeDelta = 0.5;
        const longitudeDelta = Math.min(1.5, 0.5 / Math.max(0.1, Math.cos(proximity.latitude * Math.PI / 180)));
        params.set("viewbox", [
            Math.max(-180, proximity.longitude - longitudeDelta),
            Math.min(90, proximity.latitude + latitudeDelta),
            Math.min(180, proximity.longitude + longitudeDelta),
            Math.max(-90, proximity.latitude - latitudeDelta)
        ].join(","));
        params.set("bounded", "1");
    }
    url.search = params;
    const results = await fetchMapsJson(url, fetchImpl, "The destination search service");
    const locations = (Array.isArray(results) ? results : []).flatMap(result => {
        const latitude = Number(result?.lat);
        const longitude = Number(result?.lon);
        const label = typeof result?.display_name === "string" ? result.display_name.trim() : "";
        if (!label || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
            !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
            !isRequestedHouseNumber(cleanQuery, result.address?.house_number)) return [];
        return [{ latitude, longitude, label }];
    });
    if (!locations.length) {
        if (getRequestedHouseNumber(cleanQuery)) {
            throw new Error(
                `No exact map entry was found for house number ${getRequestedHouseNumber(cleanQuery)}. ` +
                "The map only has nearby street data, so it would be unsafe to guess. " +
                "Choose a numbered address suggestion, tap the exact destination on the map, or enter its coordinates."
            );
        }
        if (nearbySearch) {
            throw new Error("No nearby match was found. Add the city, state, or ZIP code to search farther away.");
        }
        throw new Error("No matching location was found. Try a nearby street, city, or ZIP code.");
    }
    return chooseNearestLocation(locations, proximity, cleanQuery);
}

export async function searchLocationSuggestions(query, fetchImpl = fetch, proximity = null) {
    const cleanQuery = typeof query === "string" ? query.trim() : "";
    if (cleanQuery.length < 3) return [];

    if (getRequestedHouseNumber(cleanQuery)) {
        try {
            const exactAddresses = await searchExactAddressCandidates(cleanQuery, fetchImpl, proximity);
            if (exactAddresses.length) {
                return exactAddresses.slice(0, 5);
            }
        } catch {
            // Use Photon suggestions if the address-point service is unavailable.
        }
    }

    const url = new URL("https://photon.komoot.io/api/");
    const params = new URLSearchParams({ q: cleanQuery, limit: "20", lang: "en" });
    if (hasValidProximity(proximity)) {
        params.set("lat", String(proximity.latitude));
        params.set("lon", String(proximity.longitude));
    }
    url.search = params;
    const data = await fetchMapsJson(url, fetchImpl, "The address suggestion service");
    if (!Array.isArray(data?.features)) {
        throw new Error("The address suggestion service returned an invalid response.");
    }

    const locations = data.features.flatMap(feature => {
        const coordinates = feature?.geometry?.coordinates;
        const properties = feature?.properties;
        if (!Array.isArray(coordinates) || coordinates.length < 2 ||
            !Number.isFinite(coordinates[0]) || coordinates[0] < -180 || coordinates[0] > 180 ||
            !Number.isFinite(coordinates[1]) || coordinates[1] < -90 || coordinates[1] > 90 ||
            !properties || typeof properties !== "object") {
            return [];
        }

        const streetAddress = [properties.housenumber, properties.street].filter(Boolean).join(" ");
        const primary = properties.name && properties.name !== properties.street
            ? properties.name
            : streetAddress || properties.name || properties.street;
        const parts = [
            primary,
            properties.city || properties.locality || properties.district,
            properties.state,
            properties.postcode,
            properties.country
        ].filter(part => typeof part === "string" && part.trim());
        const uniqueParts = parts.filter((part, index) =>
            parts.findIndex(candidate => candidate.toLowerCase() === part.toLowerCase()) === index
        );
        if (!uniqueParts.length ||
            !isRequestedHouseNumber(cleanQuery, properties.housenumber) ||
            !matchesRequestedPostalCode(cleanQuery, properties.postcode)) return [];
        return [{
            latitude: coordinates[1],
            longitude: coordinates[0],
            label: uniqueParts.join(", ")
        }];
    });
    if (!isNearbyStreetSearch(cleanQuery, proximity)) return locations.slice(0, 5);

    return locations
        .filter(location => distanceBetweenCoordinates(location, proximity) <= 50 / 6371)
        .sort((first, second) =>
            distanceBetweenCoordinates(first, proximity) - distanceBetweenCoordinates(second, proximity)
        )
        .slice(0, 5);
}

function isPolygonGeometry(geometry) {
    return geometry &&
        (geometry.type === "Polygon" || geometry.type === "MultiPolygon") &&
        Array.isArray(geometry.coordinates) &&
        geometry.coordinates.length > 0;
}

function getCityNameFromReverseResult(feature) {
    const properties = feature?.properties;
    const address = properties?.address;
    if (!properties || !address || typeof address !== "object") return null;
    const cityName = address.city || address.town || address.municipality || address.village ||
        (["city", "town", "village", "municipality"].includes(properties.addresstype) ? properties.name : "");
    return typeof cityName === "string" && cityName.trim()
        ? {
            name: cityName.trim(),
            query: [cityName, address.state, address.country]
                .filter(value => typeof value === "string" && value.trim())
                .join(", ")
        }
        : null;
}

function createRateLimitedNominatimFetch(fetchImpl) {
    return request => {
        const scheduledRequest = cityBoundaryRequestQueue.then(async () => {
            const waitMs = Math.max(
                0,
                NOMINATIM_MIN_REQUEST_INTERVAL_MS - (Date.now() - lastNominatimRequestAt)
            );
            if (waitMs > 0) {
                await new Promise(resolve => setTimeout(resolve, waitMs));
            }
            lastNominatimRequestAt = Date.now();
            return fetchImpl(request);
        });
        cityBoundaryRequestQueue = scheduledRequest.then(() => undefined, () => undefined);
        return scheduledRequest;
    };
}

export async function getCityBoundary(latitude, longitude, fetchImpl = fetch) {
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new Error("Choose a valid map location to find its city boundary.");
    }

    const rateLimitedFetch = createRateLimitedNominatimFetch(fetchImpl);
    const reverseUrl = new URL("https://nominatim.openstreetmap.org/reverse");
    reverseUrl.search = new URLSearchParams({
        lat: String(latitude),
        lon: String(longitude),
        zoom: "10",
        addressdetails: "1",
        format: "geojson",
        polygon_geojson: "1",
        polygon_threshold: "0.005"
    });
    const reverseResult = await fetchMapsJson(reverseUrl, rateLimitedFetch, "The city lookup service");
    const reverseFeature = reverseResult?.features?.[0];
    const city = getCityNameFromReverseResult(reverseFeature);
    if (!city) {
        throw new Error("No city was found at that map location. Try clicking closer to a city name.");
    }

    const reverseProperties = reverseFeature.properties;
    const reverseName = typeof reverseProperties.name === "string"
        ? reverseProperties.name.trim().toLocaleLowerCase()
        : "";
    if (isPolygonGeometry(reverseFeature.geometry) &&
        ["city", "town"].includes(reverseProperties.addresstype) &&
        reverseName === city.name.toLocaleLowerCase()) {
        return { name: city.name, feature: reverseFeature };
    }

    const boundaryUrl = new URL("https://nominatim.openstreetmap.org/search");
    boundaryUrl.search = new URLSearchParams({
        q: city.query,
        format: "geojson",
        polygon_geojson: "1",
        polygon_threshold: "0.005",
        limit: "10"
    });
    const boundaryResult = await fetchMapsJson(boundaryUrl, rateLimitedFetch, "The city boundary service");
    const cityName = city.name.toLocaleLowerCase();
    const matchingBoundaries = (Array.isArray(boundaryResult?.features) ? boundaryResult.features : [])
        .filter(feature =>
            feature?.properties?.category === "boundary" &&
            feature.properties.type === "administrative" &&
            typeof feature.properties.name === "string" &&
            feature.properties.name.trim().toLocaleLowerCase() === cityName &&
            isPolygonGeometry(feature.geometry)
        );
    if (!matchingBoundaries.length) {
        throw new Error(`No current OpenStreetMap administrative boundary was found for ${city.name}.`);
    }

    return { name: city.name, feature: matchingBoundaries[0] };
}

export async function searchCitiesInBounds(bounds, fetchImpl = fetch) {
    const west = Number(bounds?.west);
    const south = Number(bounds?.south);
    const east = Number(bounds?.east);
    const north = Number(bounds?.north);
    if (![west, south, east, north].every(Number.isFinite) ||
        west < -180 || east > 180 || west >= east ||
        south < -90 || north > 90 || south >= north) {
        throw new Error("A valid map view is required to find visible cities.");
    }

    const url = new URL("https://photon.komoot.io/api/");
    url.searchParams.set("q", "city");
    url.searchParams.append("osm_tag", "place:city");
    url.searchParams.append("osm_tag", "place:town");
    url.searchParams.set("bbox", [west, south, east, north].join(","));
    url.searchParams.set("limit", "50");
    url.searchParams.set("lang", "en");
    const data = await fetchMapsJson(url, fetchImpl, "The city label service", { proxyFirst: true });
    if (!Array.isArray(data?.features)) {
        throw new Error("The city label service returned an invalid response.");
    }
    const seen = new Set();
    return data.features.flatMap(feature => {
        const coordinates = feature?.geometry?.coordinates;
        const properties = feature?.properties;
        const name = typeof properties?.name === "string" ? properties.name.trim() : "";
        const longitude = coordinates?.[0];
        const latitude = coordinates?.[1];
        if (!name || properties.osm_key !== "place" ||
            !["city", "town"].includes(properties.osm_value) ||
            !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
            !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return [];
        const key = properties.osm_id
            ? `${properties.osm_key}/${properties.osm_id}`
            : `${name.toLocaleLowerCase()}/${latitude}/${longitude}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [{
            id: key,
            name,
            latitude,
            longitude,
            location: [properties.state, properties.country]
                .filter(value => typeof value === "string" && value.trim())
                .join(", ")
        }];
    });
}

export function parseDirectionsResponse(data) {
    const route = Array.isArray(data?.routes) ? data.routes[0] : null;
    const coordinates = route?.geometry?.coordinates;
    if (data?.code !== "Ok" || !route || !Array.isArray(coordinates) ||
        !coordinates.length || coordinates.some(point =>
            !Array.isArray(point) || point.length < 2 ||
            !isValidCoordinate(point[0]) || !Number.isFinite(point[1]) || point[1] < -90 || point[1] > 90
        ) ||
        !Number.isFinite(route.distance) || route.distance < 0 ||
        !Number.isFinite(route.duration) || route.duration < 0) {
        throw new Error("No route was found. Try a nearby destination.");
    }
    const steps = (route.legs || []).flatMap(leg => (leg.steps || []).map(step => {
        const maneuver = step.maneuver || {};
        const type = maneuver.type || "continue";
        const modifier = maneuver.modifier ? ` ${maneuver.modifier}` : "";
        const direction = type === "depart"
            ? "Head out"
            : type === "arrive"
                ? "Arrive at your destination"
                : `${type}${modifier}`;
        const road = step.name && type !== "arrive" ? ` onto ${step.name}` : "";
        return {
            instruction: `${direction}${road}`,
            distance: Number.isFinite(step.distance) ? step.distance : 0,
            location: Array.isArray(maneuver.location) ? maneuver.location : null
        };
    }));
    return {
        coordinates,
        distance: route.distance,
        duration: route.duration,
        steps
    };
}

function setMapStatus(message, isError = false) {
    if (!mapElements) return;
    mapElements.status.textContent = message;
    mapElements.status.style.color = isError ? "#ff8f8f" : "#b9c9d6";
}

function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;
    document.head.append(stylesheet);

    leafletPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
        script.onload = () => window.L
            ? resolve(window.L)
            : reject(new Error("The map library did not initialize."));
        script.onerror = () => reject(new Error("Could not load the map library. Check your internet connection."));
        document.head.append(script);
    }).catch(error => {
        leafletPromise = null;
        throw error;
    });
    return leafletPromise;
}

function createOverlay() {
    overlay = document.createElement("section");
    overlay.id = "vaii-maps-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "VAII Maps");
    overlay.hidden = true;
    overlay.innerHTML = `
        <style>
            #vaii-maps-overlay { position:fixed; inset:0; z-index:30000; display:flex; flex-direction:column; gap:10px; padding:14px; overflow-x:hidden; overflow-y:auto; background:#101820; color:#f3f6f8; font:14px system-ui,sans-serif; }
            #vaii-maps-overlay[hidden] { display:none; }
            #vaii-maps-overlay * { box-sizing:border-box; }
            #vaii-maps-overlay button,#vaii-maps-overlay input,#vaii-maps-overlay select { font:inherit; }
            #vaii-maps-overlay button { border:1px solid #536a7c; border-radius:6px; padding:8px 11px; background:#20303d; color:#fff; cursor:pointer; }
            #vaii-maps-overlay button:disabled { opacity:.55; cursor:wait; }
            .vaii-maps-header,.vaii-maps-controls,.vaii-maps-search,.vaii-maps-actions { display:flex; align-items:center; gap:8px; }
            .vaii-maps-header { justify-content:space-between; }
            .vaii-maps-controls,.vaii-maps-actions { flex-wrap:wrap; }
            .vaii-maps-nav-control { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:40px; }
            .vaii-maps-nav-control input { flex:0 0 auto; margin:0; }
            .vaii-maps-preferences { display:flex; flex-wrap:wrap; gap:12px; }
            .vaii-maps-preferences label { display:flex; align-items:center; gap:6px; }
            .vaii-maps-preferences select { max-width:100%; border:1px solid #536a7c; border-radius:6px; padding:7px; background:#17232c; color:#fff; }
            .vaii-maps-search input { flex:1; min-width:90px; border:1px solid #536a7c; border-radius:6px; padding:9px; background:#17232c; color:#fff; }
            #vaii-maps-map { flex:0 0 auto; height:clamp(240px, 42vh, 480px); min-height:240px; border-radius:8px; background:#1b2933; }
            #vaii-maps-status { min-height:1.3em; color:#b9c9d6; }
            #vaii-maps-wake-lock-status { min-height:1em; margin-top:5px; color:#91c9a5; font-size:12px; }
            #vaii-maps-warning { padding:9px; border:1px solid #9a6b22; border-radius:6px; color:#ffd58b; background:#382b18; line-height:1.4; }
            #vaii-maps-steps { overflow:visible; margin:0; padding-left:25px; color:#d5dde3; line-height:1.5; }
            #vaii-maps-steps li { padding:3px 0; overflow-wrap:anywhere; }
            .vaii-city-name-icon { background:transparent; border:0; }
            .vaii-city-name-button {
                min-width:44px; min-height:44px; padding:8px 10px; transform:translate(-50%,-50%);
                border:0 !important; border-radius:4px !important;
                background:transparent !important; color:#51483d !important;
                font:600 13px/1.2 Arial,sans-serif !important;
                text-align:center; white-space:nowrap;
                text-shadow:-1px -1px #fff,1px -1px #fff,-1px 1px #fff,1px 1px #fff,0 0 3px #fff;
                box-shadow:none !important;
            }
            .vaii-city-name-button:hover,.vaii-city-name-button:focus-visible {
                background:#ffffff88 !important; outline:1px solid #51483d; outline-offset:-2px;
            }
            @media (max-width:520px) {
                #vaii-maps-overlay { gap:8px; padding:9px; padding-bottom:max(9px, env(safe-area-inset-bottom)); }
                .vaii-maps-controls > *, .vaii-maps-actions > *, .vaii-maps-search > * { flex:1; min-width:0; }
                .vaii-maps-controls label { flex-basis:100%; }
                .vaii-maps-controls .vaii-maps-nav-control { width:100%; }
                #vaii-maps-map { height:38vh; min-height:210px; }
            }
            @media print {
                html, body { position:static !important; height:auto !important; width:auto !important; overflow:visible !important; background:#fff !important; color:#111 !important; }
                body > *:not(#vaii-maps-overlay) { display:none !important; }
                #vaii-maps-overlay { position:static !important; inset:auto !important; display:block !important; width:100% !important; height:auto !important; overflow:visible !important; padding:0 !important; background:#fff !important; color:#111 !important; }
                #vaii-maps-overlay .vaii-maps-header button, #vaii-maps-overlay .vaii-maps-controls,
                #vaii-maps-overlay .vaii-maps-search, #vaii-maps-overlay .vaii-maps-actions, #vaii-maps-overlay .vaii-maps-preferences, #vaii-maps-overlay #vaii-maps-warning,
                #vaii-maps-overlay #vaii-maps-status, #vaii-maps-overlay .vaii-maps-privacy { display:none !important; }
                #vaii-maps-overlay #vaii-maps-print-summary { display:block !important; }
                #vaii-maps-overlay #vaii-maps-map { height:52vh !important; min-height:0 !important; margin:10px 0; break-inside:avoid; }
                #vaii-maps-overlay #vaii-maps-steps { display:block !important; max-height:none !important; color:#111 !important; }
                #vaii-maps-overlay #vaii-maps-steps li { break-inside:avoid; }
            }
        </style>
        <header class="vaii-maps-header">
            <strong>🗺️ VAII Maps</strong>
            <button type="button" id="vaii-maps-close" aria-label="Close VAII Maps">Close</button>
        </header>
        <div class="vaii-maps-controls">
            <button type="button" id="vaii-maps-locate">Locate me</button>
            <button type="button" id="vaii-maps-follow" aria-pressed="true">Disable follow</button>
            <label id="vaii-maps-nav-label" class="vaii-maps-nav-control" hidden>
                <span>Voice-guided live navigation</span>
                <input type="checkbox" id="vaii-maps-nav-toggle">
            </label>
            <select id="vaii-maps-mode" aria-label="Travel mode">
                <option value="walking">Walking</option>
                <option value="driving">Driving</option>
            </select>
        </div>
        <div class="vaii-maps-preferences">
            <label id="vaii-maps-auto-print-label"><input type="checkbox" id="vaii-maps-auto-print"> Automatically print / save PDF after directions</label>
        </div>
        <div class="vaii-maps-search" id="vaii-maps-search">
            <input id="vaii-maps-destination" type="search" placeholder="Street address, city, state, or ZIP code" autocomplete="street-address">
            <datalist id="vaii-maps-favorite-suggestions"></datalist>
            <button type="button" id="vaii-maps-route">Get directions</button>
            <button type="button" id="vaii-maps-save-favorite" hidden>☆ Save place</button>
        </div>
        <div class="vaii-maps-preferences">
            <label for="vaii-maps-share-contact">Share requests go through encrypted VAII Contact Chat. Contacts must accept before sharing.</label>
            <select id="vaii-maps-share-contact" aria-label="Contact to request location from">
                <option value="">Select a VAII contact</option>
            </select>
            <button type="button" id="vaii-maps-request-location">Request contact location</button>
            <button type="button" id="vaii-maps-stop-sharing" hidden>Stop sharing my location</button>
        </div>
        <div id="vaii-maps-warning" hidden>
            Experimental voice guidance can be inaccurate, incomplete, or out of date. You are responsible for how you use it. Follow signs and local laws; never interact with the app while driving.
        </div>
        <div id="vaii-maps-status" role="status" aria-live="polite">Allow precise location when prompted to show your location dot.</div>
        <div id="vaii-maps-wake-lock-status" role="status" aria-live="polite"></div>
        <small class="vaii-maps-privacy" style="color:#9eabb5;">Map tiles, clickable city names, and city administrative boundaries use current OpenStreetMap data, not census estimates. Zoom to city scale and tap a city name to show its boundary. Your blue location dot updates live only while VAII Maps is open and is not shared. When you request directions, your current coordinates and destination are sent to public OpenStreetMap-based search and routing services. A contact's red location dot updates live only after they accept a request; shared coordinates are temporarily stored in VAII Firebase and access expires within 15 minutes.</small>
        <div id="vaii-maps-map" aria-label="OpenStreetMap"></div>
        <p id="vaii-maps-print-summary" hidden></p>
        <div class="vaii-maps-actions">
            <button type="button" id="vaii-maps-print" disabled>Print / Save PDF</button>
            <button type="button" id="vaii-maps-start-navigation" hidden disabled>Start live navigation</button>
            <button type="button" id="vaii-maps-stop-navigation" hidden>Stop navigation</button>
        </div>
        <ol id="vaii-maps-steps" hidden></ol>
    `;
    document.body.append(overlay);
    mapElements = {
        close: overlay.querySelector("#vaii-maps-close"),
        locate: overlay.querySelector("#vaii-maps-locate"),
        follow: overlay.querySelector("#vaii-maps-follow"),
        navLabel: overlay.querySelector("#vaii-maps-nav-label"),
        navToggle: overlay.querySelector("#vaii-maps-nav-toggle"),
        autoPrint: overlay.querySelector("#vaii-maps-auto-print"),
        mode: overlay.querySelector("#vaii-maps-mode"),
        search: overlay.querySelector("#vaii-maps-search"),
        destination: overlay.querySelector("#vaii-maps-destination"),
        favoriteSuggestions: overlay.querySelector("#vaii-maps-favorite-suggestions"),
        saveFavorite: overlay.querySelector("#vaii-maps-save-favorite"),
        route: overlay.querySelector("#vaii-maps-route"),
        shareContact: overlay.querySelector("#vaii-maps-share-contact"),
        requestLocation: overlay.querySelector("#vaii-maps-request-location"),
        stopSharing: overlay.querySelector("#vaii-maps-stop-sharing"),
        print: overlay.querySelector("#vaii-maps-print"),
        printSummary: overlay.querySelector("#vaii-maps-print-summary"),
        startNavigation: overlay.querySelector("#vaii-maps-start-navigation"),
        stopNavigation: overlay.querySelector("#vaii-maps-stop-navigation"),
        warning: overlay.querySelector("#vaii-maps-warning"),
        status: overlay.querySelector("#vaii-maps-status"),
        wakeLockStatus: overlay.querySelector("#vaii-maps-wake-lock-status"),
        map: overlay.querySelector("#vaii-maps-map"),
        steps: overlay.querySelector("#vaii-maps-steps")
    };

    mapElements.close.addEventListener("click", closeVAiiMaps);
    mapElements.locate.addEventListener("click", locateUser);
    mapElements.follow.addEventListener("click", () => {
        followUserLocation = !followUserLocation;
        updateFollowButton();
        setMapStatus(followUserLocation
            ? "Map will follow your live location."
            : "Map follow is off. Your blue dot will keep updating.");
    });
    mapElements.saveFavorite.addEventListener("click", toggleFavorite);
    mapElements.destination.setAttribute("list", "vaii-maps-favorite-suggestions");
    mapElements.destination.addEventListener("input", handleDestinationInput);
    mapElements.requestLocation.addEventListener("click", sendLocationShareRequest);
    mapElements.stopSharing.addEventListener("click", stopSelectedContactSharing);
    mapElements.shareContact.addEventListener("change", () => {
        updateLocationSharingControls();
    });
    window.addEventListener("vaii-location-share-changed", updateLocationSharingControls);
    document.addEventListener("visibilitychange", handleMapsVisibilityChange);
    mapElements.mode.addEventListener("change", () => {
        saveMapsPreferences({
            mode: mapElements.mode.value,
            liveVoice: isDeveloperModeEnabled()
                ? mapElements.navToggle.checked
                : getMapsPreferences().liveVoice,
            autoPrint: mapElements.autoPrint.checked
        });
    });
    mapElements.autoPrint.addEventListener("change", () => {
        saveMapsPreferences({
            mode: mapElements.mode.value,
            liveVoice: isDeveloperModeEnabled()
                ? mapElements.navToggle.checked
                : getMapsPreferences().liveVoice,
            autoPrint: mapElements.autoPrint.checked
        });
    });
    mapElements.navToggle.addEventListener("change", () => {
        const enabled = mapElements.navToggle.checked;
        if (enabled && !window.confirm(
            "Voice-guided navigation is experimental and may be inaccurate or incomplete. Follow signs and local laws, and do not use this app while driving. Continue?"
        )) {
            mapElements.navToggle.checked = false;
            saveMapsPreferences({
                mode: mapElements.mode.value,
                liveVoice: false,
                autoPrint: mapElements.autoPrint.checked
            });
            mapElements.warning.hidden = true;
            mapElements.startNavigation.hidden = true;
            return;
        }
        mapElements.warning.hidden = !enabled;
        if (!enabled) stopLiveNavigation();
        mapElements.startNavigation.hidden = !enabled || !currentRoute;
        saveMapsPreferences({
            mode: mapElements.mode.value,
            liveVoice: enabled,
            autoPrint: mapElements.autoPrint.checked
        });
        setMapStatus(enabled
            ? currentRoute
                ? "Experimental voice guidance is ready. Start live navigation when you are ready."
                : "Experimental voice guidance is on. Request a route, then start navigation."
            : "Live navigation stopped.");
    });
    mapElements.route.addEventListener("click", requestDirections);
    mapElements.print.addEventListener("click", () => window.print());
    mapElements.startNavigation.addEventListener("click", startLiveNavigation);
    mapElements.stopNavigation.addEventListener("click", stopLiveNavigation);
    mapElements.destination.addEventListener("keydown", event => {
        if (event.key === "Enter") requestDirections();
    });
    return overlay;
}

function updateFollowButton() {
    if (!mapElements?.follow) return;
    mapElements.follow.textContent = followUserLocation ? "Disable follow" : "Enable follow";
    mapElements.follow.setAttribute("aria-pressed", String(followUserLocation));
}

function clearCityBoundary() {
    cityBoundaryLayer?.remove();
    cityBoundaryLayer = null;
}

function clearCityNameMarkers() {
    cityNameMarkers.forEach(marker => marker.remove());
    cityNameMarkers.clear();
}

async function updateCityNameMarkers() {
    if (!mapInstance || !window.L || !overlay || overlay.hidden) return;
    const zoom = mapInstance.getZoom();
    const requestId = ++cityNamesRequestId;
    if (zoom < CITY_LABEL_MIN_ZOOM || zoom > CITY_LABEL_MAX_ZOOM) {
        clearCityNameMarkers();
        return;
    }

    const bounds = mapInstance.getBounds();
    const requestBounds = {
        west: Math.max(-180, bounds.getWest()),
        south: Math.max(-90, bounds.getSouth()),
        east: Math.min(180, bounds.getEast()),
        north: Math.min(90, bounds.getNorth())
    };
    if (requestBounds.west >= requestBounds.east || requestBounds.south >= requestBounds.north) {
        clearCityNameMarkers();
        return;
    }

    clearCityNameMarkers();
    try {
        const cities = await searchCitiesInBounds(requestBounds);
        if (requestId !== cityNamesRequestId || overlay.hidden || !mapInstance ||
            mapInstance.getZoom() < CITY_LABEL_MIN_ZOOM ||
            mapInstance.getZoom() > CITY_LABEL_MAX_ZOOM) return;
        cities.forEach(city => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "vaii-city-name-button";
            button.textContent = city.name;
            button.setAttribute("aria-label", `Show ${city.name} city boundary`);
            if (city.location) button.title = `${city.name}, ${city.location}`;
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                window.L.DomEvent.stopPropagation(event);
                void showCityBoundaryAt(city.latitude, city.longitude);
            });
            const icon = window.L.divIcon({
                className: "vaii-city-name-icon",
                html: button,
                iconSize: [1, 1],
                iconAnchor: [0, 0]
            });
            const marker = window.L.marker([city.latitude, city.longitude], {
                icon,
                keyboard: true,
                title: city.name
            }).addTo(mapInstance);
            cityNameMarkers.set(city.id, marker);
        });
    } catch (error) {
        if (requestId === cityNamesRequestId && !overlay.hidden) {
            setMapStatus(`Could not load clickable city names: ${error.message}`, true);
        }
    }
}

function scheduleCityNameRefresh() {
    window.clearTimeout(cityNamesRefreshTimer);
    cityNamesRefreshTimer = window.setTimeout(() => {
        void updateCityNameMarkers();
    }, 250);
}

async function showCityBoundaryAt(latitude, longitude) {
    const requestId = ++cityBoundaryRequestId;
    clearCityBoundary();
    setMapStatus("Finding the current city boundary from OpenStreetMap…");
    try {
        const boundary = await getCityBoundary(latitude, longitude);
        if (requestId !== cityBoundaryRequestId || overlay.hidden || !mapInstance) return;
        const touchTarget = window.L.geoJSON(boundary.feature, {
            style: {
                color: "#ffc857",
                weight: 24,
                opacity: 0.01,
                fillColor: "#ffc857",
                fillOpacity: 0.01
            }
        });
        touchTarget.on("click", event => {
            window.L.DomEvent.stopPropagation(event.originalEvent);
            void showCityBoundaryAt(event.latlng.lat, event.latlng.lng);
        });
        const visibleBoundary = window.L.geoJSON(boundary.feature, {
            style: {
                color: "#ffc857",
                weight: 3,
                opacity: 0.95,
                fillColor: "#ffc857",
                fillOpacity: 0.12
            },
            interactive: false
        });
        cityBoundaryLayer = window.L.featureGroup([touchTarget, visibleBoundary]).addTo(mapInstance);
        mapInstance.panTo(cityBoundaryLayer.getBounds().getCenter());
        setMapStatus(`Showing the current OpenStreetMap administrative boundary for ${boundary.name}.`);
    } catch (error) {
        if (requestId === cityBoundaryRequestId && !overlay.hidden) {
            setMapStatus(`Could not show the city boundary: ${error.message}`, true);
        }
    }
}

function refreshFavoriteSuggestions() {
    favoritePlaces = getFavoritePlaces();
    mapElements.favoriteSuggestions.replaceChildren();
    const seenLabels = new Set();
    [...addressSuggestions, ...favoritePlaces].forEach(place => {
        const normalizedLabel = place.label.toLowerCase();
        if (seenLabels.has(normalizedLabel)) return;
        seenLabels.add(normalizedLabel);
        const option = document.createElement("option");
        option.value = place.label;
        mapElements.favoriteSuggestions.append(option);
    });
}

function updateFavoriteButton() {
    if (!currentDestination) {
        mapElements.saveFavorite.hidden = true;
        return;
    }
    const isSaved = favoritePlaces.some(place =>
        place.latitude === currentDestination.latitude && place.longitude === currentDestination.longitude
    );
    mapElements.saveFavorite.hidden = false;
    mapElements.saveFavorite.textContent = isSaved ? "★ Remove favorite" : "☆ Save place";
}

function cancelAddressSuggestionSearch() {
    window.clearTimeout(addressSuggestionTimer);
    addressSuggestionTimer = null;
    addressSuggestionController?.abort();
    addressSuggestionController = null;
    addressSuggestionRequestId++;
}

function handleDestinationInput() {
    const entered = mapElements.destination.value.trim();
    const matchingFavorite = favoritePlaces.find(place => place.label === entered);
    const matchingSuggestion = addressSuggestions.find(place => place.label === entered);
    if (matchingFavorite || matchingSuggestion) {
        currentDestination = matchingSuggestion || matchingFavorite;
    } else if (currentDestination &&
        entered !== currentDestination.label &&
        entered !== currentDestination.input &&
        entered !== `${currentDestination.latitude}, ${currentDestination.longitude}`) {
        currentDestination = null;
    }
    updateFavoriteButton();

    cancelAddressSuggestionSearch();
    const requestId = addressSuggestionRequestId;
    if (matchingFavorite || matchingSuggestion) return;

    addressSuggestions = [];
    refreshFavoriteSuggestions();
    if (entered.length < 3) return;

    addressSuggestionTimer = window.setTimeout(async () => {
        const controller = new AbortController();
        addressSuggestionController = controller;
        try {
            const suggestions = await searchLocationSuggestions(
                entered,
                (url) => fetch(url, { signal: controller.signal }),
                currentLocation
            );
            if (requestId !== addressSuggestionRequestId ||
                mapElements.destination.value.trim() !== entered) return;
            addressSuggestions = suggestions;
            refreshFavoriteSuggestions();
        } catch (error) {
            if (error.name === "AbortError" || requestId !== addressSuggestionRequestId) return;
            setMapStatus(`Address suggestions unavailable: ${error.message}`, true);
        } finally {
            if (addressSuggestionController === controller) addressSuggestionController = null;
        }
    }, 350);
}

function toggleFavorite() {
    if (!currentDestination) return;
    const isSaved = favoritePlaces.some(place =>
        place.latitude === currentDestination.latitude && place.longitude === currentDestination.longitude
    );
    try {
        if (isSaved) {
            favoritePlaces = removeFavoritePlace(currentDestination);
        } else {
            favoritePlaces = getFavoritePlaces();
            favoritePlaces = [
                saveFavoritePlace(currentDestination),
                ...favoritePlaces.filter(place =>
                    place.latitude !== currentDestination.latitude || place.longitude !== currentDestination.longitude
                )
            ];
        }
        refreshFavoriteSuggestions();
        updateFavoriteButton();
        setMapStatus(isSaved ? "Favorite removed." : "Place saved to your directions suggestions.");
    } catch (error) {
        setMapStatus(`Could not update favorite places: ${error.message}`, true);
    }
}

function setSelectedDestination(place) {
    currentDestination = place;
    mapElements.destination.value = place.input || `${place.latitude}, ${place.longitude}`;
    updateFavoriteButton();
}

function renderContactLocation({ contactId, contactName, location }) {
    const existing = contactLocationMarkers.get(contactId);
    const existingTimer = contactLocationTimers.get(contactId);
    if (existingTimer) window.clearTimeout(existingTimer);
    contactLocationTimers.delete(contactId);
    if (!location) {
        existing?.remove();
        contactLocationMarkers.delete(contactId);
        return;
    }

    if (existing) existing.remove();
    const popup = document.createElement("span");
    popup.textContent = `${contactName} · shared location`;
    const marker = window.L.circleMarker([location.latitude, location.longitude], {
        radius: 9,
        color: "#fff",
        weight: 2,
        fillColor: "#f04444",
        fillOpacity: 1
    }).addTo(mapInstance).bindPopup(popup);
    marker.on("click", () => {
        setSelectedDestination({
            label: `${contactName}'s location`,
            latitude: location.latitude,
            longitude: location.longitude,
            input: `${location.latitude}, ${location.longitude}`
        });
        void requestDirections();
    });
    contactLocationMarkers.set(contactId, marker);
    contactLocationTimers.set(contactId, window.setTimeout(() => {
        marker.remove();
        contactLocationMarkers.delete(contactId);
        contactLocationTimers.delete(contactId);
    }, Math.max(0, location.expiresAt - Date.now())));
}

async function loadContactLocations() {
    const requestId = ++contactLocationsRequestId;
    unsubscribeContactLocations?.();
    unsubscribeContactLocations = null;
    contactLocationMarkers.forEach(marker => marker.remove());
    contactLocationMarkers.clear();
    contactLocationTimers.forEach(timer => window.clearTimeout(timer));
    contactLocationTimers.clear();
    mapElements.shareContact.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select a VAII contact";
    mapElements.shareContact.append(placeholder);

    try {
        if (!contactSharing) throw new Error("VAII Contact location sharing is not configured.");
        const contacts = contactSharing.getSavedChatContacts();
        contacts.forEach(contact => {
            const option = document.createElement("option");
            option.value = contact.id;
            option.textContent = contact.name;
            mapElements.shareContact.append(option);
        });
        updateLocationSharingControls();

        const unsubscribe = await contactSharing.subscribeToContactLocations(
            update => {
                if (requestId !== contactLocationsRequestId || overlay.hidden || !mapInstance) return;
                renderContactLocation(update);
            },
            error => {
                if (requestId === contactLocationsRequestId && !overlay.hidden) {
                    setMapStatus(`Could not load contact locations: ${error.message}`, true);
                }
            }
        );
        if (requestId !== contactLocationsRequestId || overlay.hidden) {
            unsubscribe();
        } else {
            unsubscribeContactLocations = unsubscribe;
        }
    } catch (error) {
        if (requestId === contactLocationsRequestId) {
            setMapStatus(`Could not load VAII contacts: ${error.message}`, true);
        }
    }
}

function updateLocationSharingControls() {
    const activeContactIds = new Set(contactSharing.getActiveContactLocationShares().map(share => share.contactId));
    mapElements.stopSharing.hidden = !activeContactIds.has(mapElements.shareContact.value);
    mapElements.requestLocation.hidden = activeContactIds.has(mapElements.shareContact.value);
    mapElements.requestLocation.disabled = !mapElements.shareContact.value ||
        activeContactIds.has(mapElements.shareContact.value);
}

async function stopSelectedContactSharing() {
    const contactId = mapElements.shareContact.value;
    if (!contactId) return;
    mapElements.stopSharing.disabled = true;
    try {
        await contactSharing.stopContactLocationShare(contactId);
        setMapStatus("Your live location is no longer shared with that contact.");
    } catch (error) {
        setMapStatus(`Could not revoke location sharing: ${error.message}`, true);
    } finally {
        mapElements.stopSharing.disabled = false;
        updateLocationSharingControls();
    }
}

async function sendLocationShareRequest() {
    const contactId = mapElements.shareContact.value;
    if (!contactId) {
        setMapStatus("Select a VAII contact before requesting their location.", true);
        return;
    }
    mapElements.requestLocation.disabled = true;
    try {
        const contactName = await contactSharing.requestContactLocationShare(contactId);
        setMapStatus(`Encrypted request sent to ${contactName}. They must accept it in VAII Contact Chat before their location is shared.`);
    } catch (error) {
        setMapStatus(`Could not request contact location: ${error.message}`, true);
    } finally {
        updateLocationSharingControls();
    }
}

async function requestScreenWakeLock() {
    if (!overlay || overlay.hidden || document.visibilityState === "hidden") return;
    if (screenWakeLock && !screenWakeLock.released) return;
    if (!supportsScreenWakeLock()) {
        mapElements.wakeLockStatus.textContent = "This browser does not support keeping the screen awake. Adjust your device screen timeout if needed.";
        return;
    }

    const requestId = ++screenWakeLockRequestId;
    mapElements.wakeLockStatus.textContent = "Requesting screen wake lock…";
    try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (requestId !== screenWakeLockRequestId || !overlay || overlay.hidden || document.visibilityState === "hidden") {
            await sentinel.release();
            return;
        }
        screenWakeLock = sentinel;
        mapElements.wakeLockStatus.textContent = "Screen will stay awake while VAII Maps is open.";
        sentinel.addEventListener("release", () => {
            if (screenWakeLock !== sentinel) return;
            screenWakeLock = null;
            if (overlay && !overlay.hidden && document.visibilityState !== "hidden") {
                void requestScreenWakeLock();
            }
        });
    } catch (error) {
        if (requestId !== screenWakeLockRequestId || !overlay || overlay.hidden) return;
        mapElements.wakeLockStatus.textContent =
            `Could not keep the screen awake${error?.message ? `: ${error.message}` : "."} Your device may turn off the screen based on its timeout settings.`;
    }
}

function releaseScreenWakeLock() {
    screenWakeLockRequestId++;
    const activeWakeLock = screenWakeLock;
    screenWakeLock = null;
    if (activeWakeLock && !activeWakeLock.released) {
        activeWakeLock.release().catch(error => {
            console.error("Could not release the VAII Maps screen wake lock:", error);
        });
    }
}

function handleMapsVisibilityChange() {
    if (!overlay || overlay.hidden) return;
    if (document.visibilityState === "hidden") {
        releaseScreenWakeLock();
        mapElements.wakeLockStatus.textContent = "Screen wake lock pauses while VAII Maps is in the background.";
    } else {
        void requestScreenWakeLock();
    }
}

function stopLiveNavigation() {
    if (navigationWatchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(navigationWatchId);
        navigationWatchId = null;
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (mapElements) {
        mapElements.stopNavigation.hidden = true;
        mapElements.startNavigation.hidden = !mapElements.navToggle.checked || !currentRoute;
    }
}

function formatVoiceDistance(meters) {
    if (meters >= 1000) {
        const kilometers = Math.round(meters / 100) / 10;
        return `${kilometers} kilometer${kilometers === 1 ? "" : "s"}`;
    }
    const rounded = Math.max(10, Math.round(meters / 10) * 10);
    return `${rounded} meters`;
}

function distanceBetween(first, second) {
    const radians = degrees => degrees * Math.PI / 180;
    const latitudeDelta = radians(second.latitude - first.latitude);
    const longitudeDelta = radians(second.longitude - first.longitude);
    const latitude1 = radians(first.latitude);
    const latitude2 = radians(second.latitude);
    const value = Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function speakNavigationInstruction(text) {
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== "function") return false;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new window.SpeechSynthesisUtterance(text));
    return true;
}

function updateNavigationPosition(position) {
    const location = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy
    };
    updateLocationMarker(location, window.L);
    if (!currentRoute || navigationStepIndex >= currentRoute.steps.length) return;

    let step = currentRoute.steps[navigationStepIndex];
    while (step && !step.location) {
        navigationStepIndex++;
        step = currentRoute.steps[navigationStepIndex];
    }
    if (!step) {
        setMapStatus("You have reached the end of the route.");
        stopLiveNavigation();
        speakNavigationInstruction("You have reached the end of the route.");
        return;
    }

    const metersToManeuver = distanceBetween(location, {
        longitude: step.location[0],
        latitude: step.location[1]
    });
    const isWalking = mapElements.mode.value === "walking";
    const announceWithin = isWalking ? 180 : 700;
    const reachedWithin = Math.max(isWalking ? 15 : 30, location.accuracy || 0);
    if (isDeveloperModeEnabled() && notifiedNavigationStep !== navigationStepIndex &&
        metersToManeuver <= getNavigationNotificationDistance(mapElements.mode.value, position.coords.speed)) {
        mapNotificationHandler({
            title: "VAII Maps next step",
            body: `In about 5 seconds: ${step.instruction}`,
            tag: `vaii-maps-step-${navigationStepIndex}`
        });
        notifiedNavigationStep = navigationStepIndex;
    }
    if (metersToManeuver <= announceWithin && announcedNavigationStep !== navigationStepIndex) {
        const announcement = `In ${formatVoiceDistance(metersToManeuver)}, ${step.instruction}.`;
        setMapStatus(announcement);
        speakNavigationInstruction(announcement);
        announcedNavigationStep = navigationStepIndex;
        closestNavigationStepDistance = metersToManeuver;
    }
    if (metersToManeuver <= reachedWithin) {
        navigationStepIndex++;
        announcedNavigationStep = -1;
        notifiedNavigationStep = -1;
        closestNavigationStepDistance = Infinity;
        return;
    }
    if (announcedNavigationStep === navigationStepIndex) {
        if (metersToManeuver < closestNavigationStepDistance) {
            closestNavigationStepDistance = metersToManeuver;
        } else if (metersToManeuver > closestNavigationStepDistance + Math.max(50, location.accuracy || 0)) {
            navigationStepIndex++;
            announcedNavigationStep = -1;
            notifiedNavigationStep = -1;
            closestNavigationStepDistance = Infinity;
            const message = "You may have passed that turn. Continue carefully and follow road signs.";
            setMapStatus(message, true);
            speakNavigationInstruction(message);
        }
    }
}

function startLiveNavigation() {
    if (!isDeveloperModeEnabled()) {
        setMapStatus("Turn on Developer mode in System Preferences to use voice-guided live navigation.", true);
        return;
    }
    if (!mapElements.navToggle.checked || !currentRoute || !currentLocation) {
        setMapStatus("Enable voice guidance and calculate a route before starting navigation.", true);
        return;
    }
    if (!navigator.geolocation?.watchPosition) {
        setMapStatus("This browser does not support live location tracking.", true);
        return;
    }
    if (navigationWatchId !== null) stopLiveNavigation();
    navigationStepIndex = 0;
    announcedNavigationStep = -1;
    notifiedNavigationStep = -1;
    closestNavigationStepDistance = Infinity;
    const announce = currentRoute.steps.find(step =>
        step.location && !step.instruction.startsWith("Arrive at")
    );
    if (announce) {
        const message = `Navigation started. ${announce.instruction}.`;
        speakNavigationInstruction(message);
        setMapStatus(message);
    }
    mapElements.startNavigation.hidden = true;
    mapElements.stopNavigation.hidden = false;
    navigationWatchId = navigator.geolocation.watchPosition(
        updateNavigationPosition,
        error => {
            const message = error.code === 1
                ? "Live location permission was denied. Allow location access to continue navigation."
                : "Live location was interrupted. Check your device location settings.";
            setMapStatus(message, true);
            stopLiveNavigation();
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
}

export function getPreciseLocation(geolocation = navigator.geolocation) {
    if (!geolocation) {
        return Promise.reject(new Error("This browser does not support location access."));
    }
    return new Promise((resolve, reject) => {
        geolocation.getCurrentPosition(
            position => resolve({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy
            }),
            error => {
                const message = error.code === 1
                    ? "Location permission was denied. Allow precise location in your browser settings, then tap Locate me."
                    : error.code === 3
                        ? "Precise location timed out. Tap Locate me to try again."
                        : "Could not determine your precise location. Check your device location settings.";
                reject(new Error(message));
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
        );
    });
}

export function watchPreciseLocation(onLocation, onError, geolocation = navigator.geolocation) {
    if (!geolocation?.watchPosition) {
        throw new Error("This browser does not support live location tracking.");
    }
    if (typeof onLocation !== "function" || typeof onError !== "function") {
        throw new Error("Live location tracking requires location and error callbacks.");
    }
    return geolocation.watchPosition(
        position => onLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy
        }),
        onError,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
}

function stopLiveLocationTracking() {
    if (locationWatchId === null) return;
    const watchId = locationWatchId;
    locationWatchId = null;
    navigator.geolocation?.clearWatch(watchId);
}

function startLiveLocationTracking(leaflet) {
    if (locationWatchId !== null) return;
    try {
        locationWatchId = watchPreciseLocation(
            location => {
                if (!overlay || overlay.hidden || !mapInstance) return;
                updateLocationMarker(location, leaflet, false, false);
                if (followUserLocation) {
                    mapInstance.panTo([location.latitude, location.longitude], { animate: true });
                }
            },
            error => {
                if (error.code === 1) stopLiveLocationTracking();
                const message = error.code === 1
                    ? "Live location permission was denied. Your location dot will not update."
                    : "Live location was interrupted. Check your device location settings.";
                setMapStatus(message, true);
            }
        );
        setMapStatus("Live location tracking is on while VAII Maps is open.");
    } catch (error) {
        setMapStatus(error.message, true);
    }
}

function updateLocationMarker(location, leaflet, center = true, announce = true) {
    currentLocation = location;
    const point = [location.latitude, location.longitude];
    if (locationMarker) {
        locationMarker.setLatLng(point);
    } else {
        locationMarker = leaflet.circleMarker(point, {
            radius: 8,
            color: "#fff",
            weight: 3,
            fillColor: "#1687ff",
            fillOpacity: 1
        }).addTo(mapInstance).bindPopup("Your current location");
    }
    if (accuracyCircle) {
        accuracyCircle.setLatLng(point);
        accuracyCircle.setRadius(location.accuracy);
    } else {
        accuracyCircle = leaflet.circle(point, {
            radius: location.accuracy,
            color: "#1687ff",
            weight: 1,
            fillColor: "#1687ff",
            fillOpacity: 0.12
        }).addTo(mapInstance);
    }
    if (center) mapInstance.setView(point, 15);
    if (announce) setMapStatus(`Location found (reported accuracy ±${Math.round(location.accuracy)} m).`);
}

async function locateUser() {
    mapElements.locate.disabled = true;
    setMapStatus("Requesting precise location permission…");
    try {
        const location = await getPreciseLocation();
        if (!mapInstance) return;
        followUserLocation = true;
        updateFollowButton();
        updateLocationMarker(location, window.L);
        startLiveLocationTracking(window.L);
    } catch (error) {
        setMapStatus(error.message, true);
    } finally {
        mapElements.locate.disabled = false;
    }
}

async function geocodeDestination(query) {
    if (currentDestination &&
        (query === currentDestination.label ||
            query === `${currentDestination.latitude}, ${currentDestination.longitude}`)) {
        return currentDestination;
    }
    const coordinates = query.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordinates) {
        const latitude = Number(coordinates[1]);
        const longitude = Number(coordinates[2]);
        if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            throw new Error("Enter valid latitude and longitude coordinates.");
        }
        return {
            latitude,
            longitude,
            label: currentDestination?.latitude === latitude && currentDestination?.longitude === longitude
                ? currentDestination.label
                : "Selected map location"
        };
    }
    return geocodeLocation(query, fetch, currentLocation);
}

function formatRouteDistance(meters) {
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.round(meters)} m`;
}

async function requestDirections() {
    if (!currentLocation) {
        setMapStatus("Precise location is required. Tap Locate me and allow location access.", true);
        return;
    }
    const query = mapElements.destination.value.trim();
    if (!query) {
        setMapStatus("Enter a destination to get directions.", true);
        mapElements.destination.focus();
        return;
    }

    mapElements.route.disabled = true;
    mapElements.print.disabled = true;
    mapElements.startNavigation.disabled = true;
    currentRoute = null;
    mapElements.steps.replaceChildren();
    mapElements.steps.hidden = true;
    setMapStatus("Finding the destination and calculating a route…");
    try {
        const destination = await geocodeDestination(query);
        currentDestination = destination;
        updateFavoriteButton();
        const mode = mapElements.mode.value;
        const url = buildDirectionsUrl(mode, currentLocation, destination);
        const route = parseDirectionsResponse(
            await fetchMapsJson(url, fetch, "The directions service")
        );
        currentRoute = route;

        if (destinationMarker) destinationMarker.remove();
        if (activeRoute) activeRoute.remove();
        const leaflet = window.L;
        const destinationPopup = document.createElement("span");
        destinationPopup.textContent = destination.label;
        destinationMarker = leaflet.marker([destination.latitude, destination.longitude])
            .addTo(mapInstance).bindPopup(destinationPopup);
        activeRoute = leaflet.geoJSON({ type: "LineString", coordinates: route.coordinates }, {
            style: { color: "#21a5ff", weight: 6, opacity: 0.85 }
        }).addTo(mapInstance);
        mapInstance.fitBounds(activeRoute.getBounds(), { padding: [24, 24] });

        const durationMinutes = Math.max(1, Math.round(route.duration / 60));
        const routeSummary = `${mode === "walking" ? "Walking" : "Driving"} route: ${formatRouteDistance(route.distance)}, about ${durationMinutes} min.`;
        const printable = canPrintRoute(route.steps.length);
        mapElements.printSummary.textContent =
            `${mode === "walking" ? "Walking" : "Driving"} directions to ${destination.label}. ` +
            `${formatRouteDistance(route.distance)}, about ${durationMinutes} minutes, ${route.steps.length} steps.`;
        mapElements.print.disabled = !printable;
        mapElements.startNavigation.hidden = !mapElements.navToggle.checked || !isDeveloperModeEnabled();
        mapElements.startNavigation.disabled = false;
        if (printable) {
            setMapStatus(`${routeSummary} ${route.steps.length} steps; you can print or save this route as PDF.`);
        } else {
            setMapStatus(`${routeSummary} This route has ${route.steps.length} steps, so it cannot be printed here. Enable Developer mode and use live navigation.`);
        }
        const fragment = document.createDocumentFragment();
        (printable ? route.steps : []).forEach(step => {
            const item = document.createElement("li");
            item.textContent = `${step.instruction}${step.distance ? ` (${formatRouteDistance(step.distance)})` : ""}`;
            fragment.append(item);
        });
        if (!printable) {
            const item = document.createElement("li");
            item.textContent = "More than 10 steps: use Developer mode voice-guided live navigation. This route cannot be printed.";
            fragment.append(item);
        } else if (!route.steps.length) {
            const item = document.createElement("li");
            item.textContent = "Follow the route shown on the map.";
            fragment.append(item);
        }
        mapElements.steps.replaceChildren(fragment);
        mapElements.steps.hidden = false;
        if (printable && mapElements.autoPrint.checked) {
            window.setTimeout(() => {
                if (!overlay.hidden && currentRoute === route) window.print();
            }, 150);
        }
        if (mapElements.navToggle.checked && isDeveloperModeEnabled()) {
            startLiveNavigation();
        }
    } catch (error) {
        currentRoute = null;
        mapElements.printSummary.textContent = "";
        mapElements.print.disabled = true;
        mapElements.startNavigation.hidden = true;
        setMapStatus(`Could not get directions: ${error.message}`, true);
    } finally {
        mapElements.route.disabled = false;
        mapElements.startNavigation.disabled = false;
    }
}

export function closeVAiiMaps() {
    cancelAddressSuggestionSearch();
    addressSuggestions = [];
    releaseScreenWakeLock();
    stopLiveLocationTracking();
    window.clearTimeout(cityNamesRefreshTimer);
    cityNamesRequestId++;
    clearCityNameMarkers();
    cityBoundaryRequestId++;
    clearCityBoundary();
    contactLocationsRequestId++;
    unsubscribeContactLocations?.();
    unsubscribeContactLocations = null;
    contactLocationMarkers.forEach(marker => marker.remove());
    contactLocationMarkers.clear();
    contactLocationTimers.forEach(timer => window.clearTimeout(timer));
    contactLocationTimers.clear();
    stopLiveNavigation();
    if (overlay) overlay.hidden = true;
}

export async function openVAiiMaps() {
    if (!overlay) createOverlay();
    cancelAddressSuggestionSearch();
    addressSuggestions = [];
    overlay.hidden = false;
    void requestScreenWakeLock();
    mapElements.locate.disabled = true;
    const preferences = getMapsPreferences();
    mapElements.destination.value = "";
    currentDestination = null;
    mapElements.saveFavorite.hidden = true;
    refreshFavoriteSuggestions();
    mapElements.shareContact.value = "";
    mapElements.requestLocation.disabled = true;
    followUserLocation = true;
    updateFollowButton();
    cityBoundaryRequestId++;
    clearCityBoundary();
    mapElements.mode.value = preferences.mode;
    mapElements.autoPrint.checked = preferences.autoPrint;
    mapElements.navToggle.checked = preferences.liveVoice && isDeveloperModeEnabled();
    mapElements.navLabel.hidden = !isDeveloperModeEnabled();
    mapElements.warning.hidden = !mapElements.navToggle.checked;
    mapElements.startNavigation.hidden = true;
    mapElements.startNavigation.disabled = true;
    mapElements.stopNavigation.hidden = true;
    mapElements.print.disabled = true;
    mapElements.steps.hidden = true;
    mapElements.steps.replaceChildren();
    currentRoute = null;
    mapElements.printSummary.textContent = "";
    stopLiveLocationTracking();
    stopLiveNavigation();
    currentLocation = null;
    locationMarker?.remove();
    accuracyCircle?.remove();
    destinationMarker?.remove();
    activeRoute?.remove();
    locationMarker = null;
    accuracyCircle = null;
    destinationMarker = null;
    activeRoute = null;
    if (!isDeveloperModeEnabled()) {
        mapElements.navLabel.hidden = true;
        mapElements.navToggle.checked = false;
        setMapStatus("Allow precise location when prompted to show your location dot. Directions and printable routes are available without Developer mode.");
    } else {
        mapElements.navLabel.hidden = false;
        setMapStatus("Allow precise location when prompted. Directions are available now; Developer mode also enables experimental voice navigation.");
    }

    const locationPromise = getPreciseLocation().then(location => ({ location }), error => ({ error }));
    try {
        const leaflet = await loadLeaflet();
        if (!mapInstance) {
            mapInstance = leaflet.map(mapElements.map).setView(DEFAULT_MAP_CENTER, 2);
            leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                maxZoom: 19,
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            }).addTo(mapInstance);
            mapInstance.on("click", event => {
                setSelectedDestination({
                    label: "Selected map location",
                    latitude: event.latlng.lat,
                    longitude: event.latlng.lng,
                    input: `${event.latlng.lat.toFixed(5)}, ${event.latlng.lng.toFixed(5)}`
                });
                setMapStatus("Map point selected as the destination. Save it as a favorite or get directions.");
            });
            mapInstance.on("moveend", scheduleCityNameRefresh);
        }
        setTimeout(() => mapInstance?.invalidateSize(), 0);
        scheduleCityNameRefresh();
        void loadContactLocations();

        const result = await locationPromise;
        if (overlay.hidden) return;
        if (result.location) {
            updateLocationMarker(result.location, leaflet);
            startLiveLocationTracking(leaflet);
        } else {
            setMapStatus(result.error.message, true);
        }
    } catch (error) {
        setMapStatus(error.message, true);
    } finally {
        mapElements.locate.disabled = false;
    }
}
