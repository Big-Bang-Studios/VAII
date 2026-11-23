const DEVELOPER_MODE_KEY = "vaii_developer_mode";
const LEAFLET_VERSION = "1.9.4";
const DEFAULT_MAP_CENTER = [20, 0];

let overlay = null;
let mapElements = null;
let leafletPromise = null;
let mapInstance = null;
let locationMarker = null;
let accuracyCircle = null;
let destinationMarker = null;
let activeRoute = null;
let currentLocation = null;

export function isDeveloperModeEnabled(storage = localStorage) {
    return storage.getItem(DEVELOPER_MODE_KEY) === "true";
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
        const direction = [maneuver.type, maneuver.modifier].filter(Boolean).join(" ");
        const road = step.name ? ` onto ${step.name}` : "";
        return `${direction || "Continue"}${road}`;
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
            #vaii-maps-overlay { position:fixed; inset:0; z-index:30000; display:flex; flex-direction:column; gap:10px; padding:14px; overflow-y:auto; background:#101820; color:#f3f6f8; font:14px system-ui,sans-serif; }
            #vaii-maps-overlay[hidden] { display:none; }
            #vaii-maps-overlay * { box-sizing:border-box; }
            #vaii-maps-overlay button,#vaii-maps-overlay input,#vaii-maps-overlay select { font:inherit; }
            #vaii-maps-overlay button { border:1px solid #536a7c; border-radius:6px; padding:8px 11px; background:#20303d; color:#fff; cursor:pointer; }
            #vaii-maps-overlay button:disabled { opacity:.55; cursor:wait; }
            .vaii-maps-header,.vaii-maps-controls,.vaii-maps-search { display:flex; align-items:center; gap:8px; }
            .vaii-maps-header { justify-content:space-between; }
            .vaii-maps-controls { flex-wrap:wrap; }
            .vaii-maps-search input { flex:1; min-width:90px; border:1px solid #536a7c; border-radius:6px; padding:9px; background:#17232c; color:#fff; }
            #vaii-maps-map { flex:1; min-height:180px; border-radius:8px; background:#1b2933; }
            #vaii-maps-status { min-height:1.3em; color:#b9c9d6; }
            #vaii-maps-warning { padding:9px; border:1px solid #9a6b22; border-radius:6px; color:#ffd58b; background:#382b18; line-height:1.4; }
            #vaii-maps-steps { overflow:auto; max-height:22vh; margin:0; padding-left:25px; color:#d5dde3; }
            @media (max-width:520px) { #vaii-maps-overlay { padding:9px; } .vaii-maps-controls > * { flex:1; } }
        </style>
        <header class="vaii-maps-header">
            <strong>🗺️ VAII Maps</strong>
            <button type="button" id="vaii-maps-close" aria-label="Close VAII Maps">Close</button>
        </header>
        <div class="vaii-maps-controls">
            <button type="button" id="vaii-maps-locate">Locate me</button>
            <label id="vaii-maps-nav-label" hidden><input type="checkbox" id="vaii-maps-nav-toggle"> Experimental navigation</label>
            <select id="vaii-maps-mode" aria-label="Travel mode" hidden>
                <option value="walking">Walking</option>
                <option value="driving">Driving</option>
            </select>
        </div>
        <div class="vaii-maps-search" id="vaii-maps-search" hidden>
            <input id="vaii-maps-destination" type="search" placeholder="Enter a destination" autocomplete="street-address">
            <button type="button" id="vaii-maps-route">Get directions</button>
        </div>
        <div id="vaii-maps-warning" hidden>
            Experimental routes can be inaccurate, incomplete, or out of date. You are responsible for how you use them. Follow signs and local laws; never interact with the app while driving.
        </div>
        <div id="vaii-maps-status" role="status" aria-live="polite">Allow precise location when prompted to show your location dot.</div>
        <small style="color:#9eabb5;">Map tiles load from OpenStreetMap. When you request directions, your current coordinates and destination are sent to public OpenStreetMap-based search and routing services.</small>
        <div id="vaii-maps-map" aria-label="OpenStreetMap"></div>
        <ol id="vaii-maps-steps" hidden></ol>
    `;
    document.body.append(overlay);
    mapElements = {
        close: overlay.querySelector("#vaii-maps-close"),
        locate: overlay.querySelector("#vaii-maps-locate"),
        navLabel: overlay.querySelector("#vaii-maps-nav-label"),
        navToggle: overlay.querySelector("#vaii-maps-nav-toggle"),
        mode: overlay.querySelector("#vaii-maps-mode"),
        search: overlay.querySelector("#vaii-maps-search"),
        destination: overlay.querySelector("#vaii-maps-destination"),
        route: overlay.querySelector("#vaii-maps-route"),
        warning: overlay.querySelector("#vaii-maps-warning"),
        status: overlay.querySelector("#vaii-maps-status"),
        map: overlay.querySelector("#vaii-maps-map"),
        steps: overlay.querySelector("#vaii-maps-steps")
    };

    mapElements.close.addEventListener("click", closeVAiiMaps);
    mapElements.locate.addEventListener("click", locateUser);
    mapElements.navToggle.addEventListener("change", () => {
        if (!isDeveloperModeEnabled()) {
            mapElements.navToggle.checked = false;
            setMapStatus("Turn on Developer mode in System Preferences to use experimental navigation.", true);
            return;
        }
        if (mapElements.navToggle.checked && !window.confirm(
            "Experimental navigation may be inaccurate or incomplete. Follow signs and local laws, and do not use this app while driving. Continue?"
        )) {
            mapElements.navToggle.checked = false;
            return;
        }
        const enabled = mapElements.navToggle.checked;
        mapElements.mode.hidden = !enabled;
        mapElements.search.hidden = !enabled;
        mapElements.warning.hidden = !enabled;
        mapElements.steps.hidden = !enabled || !mapElements.steps.childElementCount;
        setMapStatus(enabled ? "Experimental navigation enabled. Enter a destination to request a route." : "Navigation stopped.");
    });
    mapElements.route.addEventListener("click", requestDirections);
    mapElements.destination.addEventListener("keydown", event => {
        if (event.key === "Enter") requestDirections();
    });
    return overlay;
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

function updateLocationMarker(location, leaflet) {
    currentLocation = location;
    const point = [location.latitude, location.longitude];
    if (locationMarker) locationMarker.remove();
    if (accuracyCircle) accuracyCircle.remove();
    locationMarker = leaflet.circleMarker(point, {
        radius: 8,
        color: "#fff",
        weight: 3,
        fillColor: "#1687ff",
        fillOpacity: 1
    }).addTo(mapInstance).bindPopup("Your current location");
    accuracyCircle = leaflet.circle(point, {
        radius: location.accuracy,
        color: "#1687ff",
        weight: 1,
        fillColor: "#1687ff",
        fillOpacity: 0.12
    }).addTo(mapInstance);
    mapInstance.setView(point, 15);
    setMapStatus(`Location found (reported accuracy ±${Math.round(location.accuracy)} m).`);
}

async function locateUser() {
    mapElements.locate.disabled = true;
    setMapStatus("Requesting precise location permission…");
    try {
        const location = await getPreciseLocation();
        if (!mapInstance) return;
        updateLocationMarker(location, window.L);
    } catch (error) {
        setMapStatus(error.message, true);
    } finally {
        mapElements.locate.disabled = false;
    }
}

async function geocodeDestination(query) {
    const coordinates = query.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordinates) {
        return {
            latitude: Number(coordinates[1]),
            longitude: Number(coordinates[2]),
            label: "Selected map location"
        };
    }
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams({ q: query, format: "jsonv2", limit: "1" });
    const response = await fetch(url);
    if (!response.ok) throw new Error("The destination search service is unavailable.");
    const results = await response.json();
    const result = Array.isArray(results) ? results[0] : null;
    const latitude = Number(result?.lat);
    const longitude = Number(result?.lon);
    if (!result || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        throw new Error("No matching destination was found.");
    }
    return { latitude, longitude, label: result.display_name };
}

function formatRouteDistance(meters) {
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.round(meters)} m`;
}

async function requestDirections() {
    if (!isDeveloperModeEnabled() || !mapElements.navToggle.checked) {
        setMapStatus("Enable Developer mode and experimental navigation first.", true);
        return;
    }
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
    mapElements.steps.replaceChildren();
    mapElements.steps.hidden = true;
    setMapStatus("Finding the destination and calculating a route…");
    try {
        const destination = await geocodeDestination(query);
        const mode = mapElements.mode.value;
        const url = buildDirectionsUrl(mode, currentLocation, destination);
        const response = await fetch(url);
        if (!response.ok) throw new Error("The directions service is unavailable.");
        const route = parseDirectionsResponse(await response.json());

        if (destinationMarker) destinationMarker.remove();
        if (activeRoute) activeRoute.remove();
        const leaflet = window.L;
        destinationMarker = leaflet.marker([destination.latitude, destination.longitude])
            .addTo(mapInstance).bindPopup(destination.label);
        activeRoute = leaflet.geoJSON({ type: "LineString", coordinates: route.coordinates }, {
            style: { color: "#21a5ff", weight: 6, opacity: 0.85 }
        }).addTo(mapInstance);
        mapInstance.fitBounds(activeRoute.getBounds(), { padding: [24, 24] });

        const durationMinutes = Math.max(1, Math.round(route.duration / 60));
        setMapStatus(`${mode === "walking" ? "Walking" : "Driving"} route: ${formatRouteDistance(route.distance)}, about ${durationMinutes} min.`);
        const fragment = document.createDocumentFragment();
        route.steps.forEach(step => {
            const item = document.createElement("li");
            item.textContent = step;
            fragment.append(item);
        });
        if (!route.steps.length) {
            const item = document.createElement("li");
            item.textContent = "Follow the route shown on the map.";
            fragment.append(item);
        }
        mapElements.steps.replaceChildren(fragment);
        mapElements.steps.hidden = false;
    } catch (error) {
        setMapStatus(`Could not get directions: ${error.message}`, true);
    } finally {
        mapElements.route.disabled = false;
    }
}

export function closeVAiiMaps() {
    if (overlay) overlay.hidden = true;
}

export async function openVAiiMaps() {
    if (!overlay) createOverlay();
    overlay.hidden = false;
    mapElements.locate.disabled = true;
    mapElements.destination.value = "";
    mapElements.navToggle.checked = false;
    mapElements.navLabel.hidden = !isDeveloperModeEnabled();
    mapElements.mode.hidden = true;
    mapElements.search.hidden = true;
    mapElements.warning.hidden = true;
    mapElements.steps.hidden = true;
    mapElements.steps.replaceChildren();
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
        setMapStatus("Allow precise location when prompted to show your location dot.");
    } else {
        setMapStatus("Allow precise location when prompted. Experimental navigation is available in Developer mode.");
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
                if (!mapElements.navToggle.checked || !isDeveloperModeEnabled()) return;
                mapElements.destination.value = `${event.latlng.lat.toFixed(5)}, ${event.latlng.lng.toFixed(5)}`;
                setMapStatus("Map point selected as the destination. Get directions to calculate a route.");
            });
        }
        setTimeout(() => mapInstance?.invalidateSize(), 0);

        const result = await locationPromise;
        if (overlay.hidden) return;
        if (result.location) {
            updateLocationMarker(result.location, leaflet);
        } else {
            setMapStatus(result.error.message, true);
        }
    } catch (error) {
        setMapStatus(error.message, true);
    } finally {
        mapElements.locate.disabled = false;
    }
}
