import { LOCAL_FOOD_DB } from "./foodData.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { firebaseConfig } from "./firebaseConfig.js";
import { 
    getAuth, 
    GoogleAuthProvider, 
    signInWithPopup, 
    signInWithRedirect, 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword, 
    onAuthStateChanged, 
    signInAnonymously,
    signOut 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

import { launchTerminalSandbox } from "./terminal.js";
import { resolveCryptoAsset } from "./crypto.js";
import { normalizeNasaApodResponse } from "./nasaApod.js";
import {
    buildWordPressComSiteUrls,
    buildWordPressDirectoryInfoUrl,
    buildWordPressDirectorySearchUrl,
    buildWordPressOembedUrl,
    buildWordPressPostsUrls,
    findWordPressDirectoryMatch,
    getWordPressDirectoryAlternatives,
    hashGravatarEmail,
    normalizeWordPressAssetUrl
} from "./wordpress.js";
import {
    configureContactChat,
    getActiveContactLocationShares,
    getSavedChatContacts,
    handleContactChatAuthState,
    initializeContactChat,
    openContactChat,
    requestContactLocationShare,
    stopContactLocationShare,
    subscribeToContactLocations
} from "./chat.js";
import { configureVAiiSchool, getAssessmentState, handleSchoolAuthState, openVAiiSchool } from "./school.js";
import { configureMapsContactSharing, configureMapsNotifications, geocodeLocation, openVAiiMaps } from "./maps.js";
import { autocorrectNativeCommandQuery, getNativeCommandSuggestions, getNativeCommandSyntaxIssue, normalizeNativeCommand } from "./nativeCommands.js";
import { resolveTranslationLanguage, translatePhrase } from "./translation.js";
import {
    getNotificationPreferences,
    initializeOfflineSupport,
    requestNotificationPermission,
    saveNotificationPreferences,
    showVaiiNotification
} from "./notifications.js";

const handleSpaceQuery = typeof handleAstronautQuery !== "undefined" ? handleAstronautQuery : function() {};
configureMapsContactSharing({
    getActiveContactLocationShares,
    getSavedChatContacts,
    requestContactLocationShare,
    stopContactLocationShare,
    subscribeToContactLocations
});
configureMapsNotifications(notification => showVaiiNotification("maps", notification.title, notification.body, {
    tag: notification.tag,
    url: "/?vaii-notification=maps"
}));
void initializeOfflineSupport();

// ==================== v10.5 SUITE ====================

// 1. NOAA Space Weather & Solar Flare Alerts
async function handleSpaceWeatherQuery() {
    handleVaiiDataOutput("NOAA Space Weather", '<div style="color: #ffaa00; padding: 12px;">☀ Querying NOAA Space Weather Prediction Center...</div>');
    try {
        const targetUrl = 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json';
        const res = await fetch('/api/proxy?url=' + encodeURIComponent(targetUrl));
        if (!res.ok) throw new Error('SWPC telemetry unreachable');
        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) throw new Error('Empty NOAA dataset');

        const latest = data[data.length - 1];
        const kp = parseFloat(latest.kp_index !== undefined ? latest.kp_index : (Array.isArray(latest) ? latest[1] : 0));
        const timeTag = latest.time_tag || (Array.isArray(latest) ? latest[0] : 'Just now');

        let statusBadge = '';
        let desc = '';
        let borderStyle = '1px solid #28a745';

        if (kp < 4) {
            statusBadge = '<span style="background: rgba(40,167,69,0.2); color: #28a745; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(40,167,69,0.4);">● GEOMAGNETIC QUIET</span>';
            desc = 'Auroral activity suppressed. Minor sightings strictly limited to extreme polar latitudes.';
        } else if (kp < 6) {
            borderStyle = '1px solid #ffaa00';
            statusBadge = '<span style="background: rgba(255,170,0,0.2); color: #ffaa00; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(255,170,0,0.4);">▲ MINOR SOLAR ACTIVITY</span>';
            desc = 'Unsettled to active geomagnetic field (G1 Storm). Auroras likely visible at high latitudes (Alaska, Canada, Scandinavia).';
        } else {
            borderStyle = '2px solid #ff4444; box-shadow: 0 0 14px rgba(255,68,68,0.5);';
            statusBadge = '<span style="background: rgba(255,68,68,0.2); color: #ff4444; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(255,68,68,0.6); animation: pulse 1.5s infinite;">🚨 SEVERE GEOMAGNETIC STORM</span>';
            desc = `G${Math.min(5, Math.floor(kp - 4))} Storm Alert! Severe solar particle event. Auroras potentially visible down into mid-latitudes (US northern tier & Europe).`;
        }

        const card = `
            <div style="background: #181818; border: ${borderStyle}; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    ${statusBadge}
                    <span style="font-size: 0.75rem; color: #aaa;">SWPC 1-Min Kp</span>
                </div>
                <div style="font-size: 1.4rem; font-weight: 800; color: #fff; margin: 8px 0 4px 0;">Planetary K-Index: ${kp.toFixed(2)}</div>
                <div style="font-size: 0.82rem; color: #ccc; margin-bottom: 12px; line-height: 1.4;">${desc}</div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.8rem;">
                    <div style="background: #222; padding: 8px; border-radius: 6px;"><strong>Recorded:</strong> ${escapeHtml(String(timeTag))}</div>
                    <div style="background: #222; padding: 8px; border-radius: 6px;"><strong>Aurora Viewline:</strong> ${kp >= 5 ? 'Active / Visible' : 'Sub-auroral / Quiet'}</div>
                </div>
            </div>
        `;
        handleVaiiDataOutput("", card);
    } catch (err) {
        handleVaiiDataOutput("NOAA Space Weather", `<div style="color: #ff5555; padding: 12px;">⚠️ Failed to fetch NOAA space weather: ${escapeHtml(err.message)}</div>`);
    }
}

function clearActiveWidget() {
    if (activeWidgetCleanup) {
        activeWidgetCleanup();
        activeWidgetCleanup = null;
    }
}

function formatTelemetryNumber(value) {
    return Number.isFinite(value) ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value) : "Not reported";
}

function formatTelemetryDuration(seconds) {
    if (!Number.isFinite(seconds)) return "Not available";
    if (seconds < 60) return seconds > 0 ? "Less than 1 min" : "0 min";

    const minutes = Math.floor(seconds / 60);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const remainingMinutes = minutes % 60;
    return [
        days ? `${days}d` : "",
        hours ? `${hours}h` : "",
        remainingMinutes ? `${remainingMinutes}m` : ""
    ].filter(Boolean).join(" ");
}

function renderBatteryTelemetry(battery) {
    const level = Number.isFinite(battery.level) ? Math.min(1, Math.max(0, battery.level)) : null;
    const percentage = level === null ? null : level * 100;
    const charging = battery.charging === true;
    const color = charging ? "#39ffb6" : percentage !== null && percentage <= 20 ? "#ff5577" : "#00e5ff";
    const percentageLabel = percentage === null
        ? "Not reported"
        : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(percentage)}%`;
    const estimate = charging ? battery.chargingTime : battery.dischargingTime;
    const estimateLabel = formatTelemetryDuration(estimate);

    return `
        <div style="background:linear-gradient(145deg,#101820,#090d12);border:1px solid ${color};border-radius:14px;padding:18px;color:#e9ffff;box-shadow:0 0 10px ${color}55,inset 0 0 18px #00e5ff12;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
                <div>
                    <div style="color:${color};font-size:.72rem;font-weight:800;letter-spacing:.16em;text-transform:uppercase;">Device Battery</div>
                    <div style="font-size:1rem;font-weight:700;margin-top:4px;">${charging ? "⚡ Charging" : "↘ Discharging"}</div>
                </div>
                <div style="font-size:1.8rem;font-weight:800;color:${color};text-shadow:0 0 12px ${color}88;">${percentageLabel}</div>
            </div>
            <div role="progressbar" aria-label="Battery level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percentage === null ? "" : percentage}" style="height:15px;background:#15232b;border:1px solid #29434d;border-radius:999px;padding:2px;overflow:hidden;margin-bottom:15px;">
                <div style="height:100%;width:${percentage === null ? 0 : percentage}%;border-radius:999px;background:linear-gradient(90deg,#00a8cc,${color});box-shadow:0 0 12px ${color};transition:width .35s ease;"></div>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;color:#a9c1c8;font-size:.8rem;">
                <span>${charging ? "Time to full" : "Time remaining"}</span>
                <strong style="color:#e9ffff;">${escapeHtml(estimateLabel)}</strong>
            </div>
            <div style="color:#67828b;font-size:.68rem;margin-top:12px;">Live browser battery telemetry</div>
        </div>
    `;
}

async function handleBatteryTelemetry() {
    handleVaiiDataOutput("Device Battery Telemetry", '<div style="color:#39ffb6;padding:12px;">🔋 Reading device battery status...</div>');
    const generation = telemetryGeneration;

    if (typeof navigator.getBattery !== "function") {
        handleVaiiDataOutput("Battery telemetry unavailable.", '<div style="color:#ff9a9a;padding:12px;">This browser does not support the Battery Status API.</div>');
        return;
    }

    try {
        const battery = await navigator.getBattery();
        if (generation !== telemetryGeneration || !output) return;

        const render = () => {
            if (generation !== telemetryGeneration || !output) return;
            output.innerHTML = renderBatteryTelemetry(battery);
            output.setAttribute("data-spoken", `Battery ${Math.round(battery.level * 100)} percent, ${battery.charging ? "charging" : "discharging"}. ${formatTelemetryDuration(battery.charging ? battery.chargingTime : battery.dischargingTime)} remaining.`);
        };
        const events = ["chargingchange", "levelchange", "chargingtimechange", "dischargingtimechange"];
        events.forEach(eventName => battery.addEventListener(eventName, render));
        activeWidgetCleanup = () => events.forEach(eventName => battery.removeEventListener(eventName, render));
        render();
    } catch (err) {
        if (generation !== telemetryGeneration) return;
        console.error("Battery telemetry failed:", err);
        handleVaiiDataOutput("Battery telemetry unavailable.", `<div style="color:#ff9a9a;padding:12px;">⚠️ Could not read device battery status: ${escapeHtml(err.message || String(err))}</div>`);
    }
}

function renderNetworkTelemetry(connection) {
    const effectiveType = typeof connection.effectiveType === "string" && connection.effectiveType
        ? connection.effectiveType.toUpperCase()
        : null;
    const linkType = typeof connection.type === "string" && connection.type
        ? connection.type.toUpperCase()
        : null;
    const networkLabel = [effectiveType, linkType].filter(Boolean).join(" · ") || "Not reported";
    const downlink = Number.isFinite(connection.downlink) ? `${formatTelemetryNumber(connection.downlink)} Mbps` : "Not reported";
    const rtt = Number.isFinite(connection.rtt) ? `${formatTelemetryNumber(connection.rtt)} ms` : "Not reported";
    const online = navigator.onLine;
    const statusColor = online ? "#39ffb6" : "#ff5577";

    return `
        <div style="background:linear-gradient(145deg,#101820,#090d12);border:1px solid #00e5ff;border-radius:14px;padding:18px;color:#e9ffff;box-shadow:0 0 10px #00e5ff55,inset 0 0 18px #00e5ff12;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
                <div>
                    <div style="color:#00e5ff;font-size:.72rem;font-weight:800;letter-spacing:.16em;text-transform:uppercase;">Network Connection</div>
                    <div style="font-size:1rem;font-weight:700;margin-top:4px;">📶 ${escapeHtml(networkLabel)}</div>
                </div>
                <div style="color:${statusColor};font-size:.72rem;font-weight:800;letter-spacing:.08em;">${online ? "ONLINE" : "OFFLINE"}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;">
                <div style="background:#0d171e;border:1px solid #173540;border-radius:9px;padding:12px;">
                    <div style="color:#78949e;font-size:.68rem;text-transform:uppercase;letter-spacing:.1em;">Effective type / link</div>
                    <div style="color:#e9ffff;font-size:1.2rem;font-weight:800;margin-top:5px;">${escapeHtml(networkLabel)}</div>
                </div>
                <div style="background:#0d171e;border:1px solid #173540;border-radius:9px;padding:12px;">
                    <div style="color:#78949e;font-size:.68rem;text-transform:uppercase;letter-spacing:.1em;">Estimated downlink</div>
                    <div style="color:#e9ffff;font-size:1.2rem;font-weight:800;margin-top:5px;">${escapeHtml(downlink)}</div>
                </div>
                <div style="background:#0d171e;border:1px solid #173540;border-radius:9px;padding:12px;">
                    <div style="color:#78949e;font-size:.68rem;text-transform:uppercase;letter-spacing:.1em;">Round-trip time</div>
                    <div style="color:#e9ffff;font-size:1.2rem;font-weight:800;margin-top:5px;">${escapeHtml(rtt)}</div>
                </div>
            </div>
            <div style="color:#67828b;font-size:.68rem;margin-top:12px;">Estimated values reported by the browser</div>
        </div>
    `;
}

function handleNetworkTelemetry() {
    handleVaiiDataOutput("Network Connection Information", '<div style="color:#00e5ff;padding:12px;">📶 Reading browser network information...</div>');
    const generation = telemetryGeneration;
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;

    if (!connection) {
        handleVaiiDataOutput("Network telemetry unavailable.", '<div style="color:#ff9a9a;padding:12px;">This browser does not support the Network Information API.</div>');
        return;
    }

    const render = () => {
        if (generation !== telemetryGeneration || !output) return;
        output.innerHTML = renderNetworkTelemetry(connection);
        output.setAttribute("data-spoken", `Network ${connection.effectiveType || connection.type || "unknown"}, estimated downlink ${formatTelemetryNumber(connection.downlink)} Mbps, round-trip time ${formatTelemetryNumber(connection.rtt)} milliseconds. ${navigator.onLine ? "Online." : "Offline."}`);
    };
    const handleOnlineChange = render;
    connection.addEventListener("change", render);
    window.addEventListener("online", handleOnlineChange);
    window.addEventListener("offline", handleOnlineChange);
    activeWidgetCleanup = () => {
        connection.removeEventListener("change", render);
        window.removeEventListener("online", handleOnlineChange);
        window.removeEventListener("offline", handleOnlineChange);
    };
    render();
}

async function fetchProxyAction(action, params = {}) {
    const search = new URLSearchParams({ action, ...params });
    const response = await fetch(`/api/proxy?${search}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || data.message || `Request failed (${response.status})`);
    return data;
}

function normalizeUtilityUrl(value) {
    const candidate = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        throw new Error("Enter a valid URL.");
    }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new Error("Only HTTP and HTTPS URLs without embedded credentials are supported.");
    }
    return parsed.href;
}

function bindCopyButtons() {
    output?.querySelectorAll("[data-copy-value]").forEach(button => {
        button.addEventListener("click", async () => {
            const message = button.parentElement?.querySelector("[data-copy-message]");
            try {
                await navigator.clipboard.writeText(button.dataset.copyValue || "");
                if (message) {
                    message.textContent = "Copied to clipboard.";
                    message.style.color = "#39ffb6";
                }
            } catch (err) {
                console.error("Could not copy value to clipboard:", err);
                if (message) {
                    message.textContent = "Clipboard access failed. Select and copy the value manually.";
                    message.style.color = "#ff9a9a";
                }
            }
        });
    });
}

function bindDownloadButtons() {
    output?.querySelectorAll("[data-download-url]").forEach(button => {
        button.addEventListener("click", async () => {
            const message = button.parentElement?.querySelector("[data-download-message]");
            try {
                const response = await fetch(button.dataset.downloadUrl || "");
                if (!response.ok) throw new Error(`Download request failed (${response.status}).`);
                const blob = await response.blob();
                const objectUrl = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = objectUrl;
                link.download = button.dataset.fileName || "avatar";
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
                if (message) {
                    message.textContent = "Download started.";
                    message.style.color = "#39ffb6";
                }
            } catch (err) {
                console.error("Avatar download failed:", err);
                if (message) {
                    message.textContent = err.message || "Could not download the avatar.";
                    message.style.color = "#ff9a9a";
                }
            }
        });
    });
}

function showUtilityError(title, err) {
    console.error(`${title} failed:`, err);
    handleVaiiDataOutput(title, `<div style="color:#ff9a9a;padding:12px;">⚠️ ${escapeHtml(err.message || String(err))}</div>`);
}

async function handleShortUrlCommand(value, expand = false) {
    const actionName = expand ? "Short URL Expansion" : "URL Shortener";
    const title = expand ? "Expanded URL" : "Shortened URL";
    if (!value.trim()) {
        handleVaiiDataOutput(actionName, `
            <div style="background:#181818;border:1px solid #00e5ff;border-radius:9px;padding:14px;color:#eee;">
                <strong style="color:#00e5ff;">🔗 ${actionName}</strong>
                <p style="color:#aaa;font-size:.82rem;">${expand ? "Provide a short URL to reveal its destination." : "Provide a long URL to create a compact link."}</p>
                Syntax: <code>${expand ? "expand [short URL]" : "shorten [URL]"}</code>
            </div>
        `);
        return;
    }

    let targetUrl;
    try {
        targetUrl = normalizeUtilityUrl(value.trim());
    } catch (err) {
        showUtilityError(actionName, err);
        return;
    }

    handleVaiiDataOutput(actionName, `<div style="color:#00e5ff;padding:12px;">${expand ? "🔎 Expanding" : "🗜️ Shortening"} ${escapeHtml(targetUrl)}...</div>`);
    const generation = telemetryGeneration;
    try {
        const data = await fetchProxyAction(expand ? "expand" : "shorten", { target: targetUrl });
        if (generation !== telemetryGeneration || !output) return;
        const resultUrl = expand ? data.expandedUrl : data.shortUrl;
        const resultLabel = expand ? "Destination" : "Short link";
        handleVaiiDataOutput(actionName, `
            <div style="background:linear-gradient(145deg,#101820,#090d12);border:1px solid #00e5ff;border-radius:11px;padding:15px;color:#eee;">
                <div style="color:#00e5ff;font-size:.72rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;">${expand ? "🔎 Link destination" : "🗜️ is.gd short link"}</div>
                <div style="word-break:break-all;font-size:.92rem;margin:10px 0;"><strong>${resultLabel}:</strong> <a href="${escapeHtml(resultUrl)}" target="_blank" rel="noopener noreferrer" style="color:#78dfff;">${escapeHtml(resultUrl)}</a></div>
                <div style="word-break:break-all;color:#80969e;font-size:.74rem;margin-bottom:10px;">${expand ? "Short URL: " + escapeHtml(targetUrl) : "Original: " + escapeHtml(targetUrl)}</div>
                <button type="button" data-copy-value="${escapeHtml(resultUrl)}" style="background:#073341;border:1px solid #00e5ff;color:#dffaff;border-radius:7px;padding:8px 12px;font-weight:700;cursor:pointer;">📋 Copy ${expand ? "destination" : "short link"}</button>
                <div data-copy-message aria-live="polite" style="font-size:.72rem;color:#78949e;margin-top:7px;"></div>
            </div>
        `);
        bindCopyButtons();
    } catch (err) {
        if (generation === telemetryGeneration) showUtilityError(actionName, err);
    }
}

function getLaunchCountdown(launchTime) {
    const timestamp = Date.parse(launchTime);
    if (!Number.isFinite(timestamp)) return "Launch time pending";
    const remaining = timestamp - Date.now();
    if (remaining <= 0) return "Liftoff underway / time passed";
    const seconds = Math.floor(remaining / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

async function handleUpcomingLaunches() {
    handleVaiiDataOutput("Upcoming Rocket Launches", '<div style="color:#9f8cff;padding:12px;">🚀 Loading upcoming orbital launches...</div>');
    const generation = telemetryGeneration;
    try {
        const data = await fetchProxyAction("upcoming_launches", { limit: "5" });
        if (generation !== telemetryGeneration || !output) return;
        const launches = Array.isArray(data.results) ? data.results : [];
        if (!launches.length) throw new Error("No upcoming launches were returned.");
        const cards = launches.map(launch => {
            const launchTime = typeof launch.net === "string" ? launch.net : launch.window_start;
            const pad = launch.pad?.name || "Pad not announced";
            const location = launch.pad?.location?.name || "";
            const provider = launch.launch_service_provider?.name || "Provider unlisted";
            const mission = launch.mission?.name || launch.name || "Mission details pending";
            const status = launch.status?.name || "Status pending";
            const streamLinks = Array.isArray(launch.vidURLs) ? launch.vidURLs
                .filter(video => typeof video.url === "string" && /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(video.url))
                .slice(0, 2)
                .map(video => `<a href="${escapeHtml(video.url)}" target="_blank" rel="noopener noreferrer" style="color:#87dfff;margin-right:10px;">▶ ${escapeHtml(video.title || "Live stream")}</a>`)
                .join("") : "";
            return `
                <article style="background:#101820;border:1px solid #263a50;border-radius:10px;padding:13px;margin-top:10px;color:#eee;">
                    <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
                        <strong style="font-size:.96rem;">${escapeHtml(mission)}</strong>
                        <span style="font-size:.68rem;color:#b39aff;">${escapeHtml(status)}</span>
                    </div>
                    <div style="color:#9f8cff;font-size:.74rem;font-weight:700;margin-top:5px;">${escapeHtml(provider)}</div>
                    <div style="color:#b5c0ce;font-size:.78rem;margin-top:8px;">📍 ${escapeHtml(pad)}${location ? ` · ${escapeHtml(location)}` : ""}</div>
                    <div data-launch-time="${escapeHtml(String(launchTime || ""))}" style="color:#49f5cf;font:700 .88rem ui-monospace,monospace;margin-top:9px;">${escapeHtml(getLaunchCountdown(launchTime))}</div>
                    ${streamLinks ? `<div style="margin-top:9px;">${streamLinks}</div>` : ""}
                </article>
            `;
        }).join("");
        handleVaiiDataOutput("Upcoming Rocket Launches", `<div style="background:linear-gradient(145deg,#10131d,#090d12);border:1px solid #9f8cff;border-radius:12px;padding:15px;color:#eee;"><div style="color:#b39aff;font-size:.72rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;">🚀 Launch Library 2 · Next ${launches.length}</div>${cards}</div>`);
        const widgetGeneration = telemetryGeneration;
        const interval = window.setInterval(() => {
            if (widgetGeneration !== telemetryGeneration || !output) return;
            output.querySelectorAll("[data-launch-time]").forEach(element => {
                element.textContent = getLaunchCountdown(element.dataset.launchTime || "");
            });
        }, 1000);
        activeWidgetCleanup = () => window.clearInterval(interval);
    } catch (err) {
        if (generation === telemetryGeneration) showUtilityError("Upcoming Rocket Launches", err);
    }
}

function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (delta) {
        s = delta / (1 - Math.abs(2 * l - 1));
        if (max === r) h = ((g - b) / delta) % 6;
        else if (max === g) h = (b - r) / delta + 2;
        else h = (r - g) / delta + 4;
        h = Math.round(h * 60);
        if (h < 0) h += 360;
    }
    return { h, s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(hue, saturation, lightness) {
    const h = ((hue % 360) + 360) % 360 / 360;
    const s = saturation / 100;
    const l = lightness / 100;
    const channel = n => {
        const k = (n + h * 12) % 12;
        const a = s * Math.min(l, 1 - l);
        return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return `#${[channel(0), channel(8), channel(4)].map(value => value.toString(16).padStart(2, "0")).join("")}`;
}

function colorContrastRatio(rgb, background) {
    const linear = component => {
        const normalized = component / 255;
        return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    const luminance = values => 0.2126 * linear(values[0]) + 0.7152 * linear(values[1]) + 0.0722 * linear(values[2]);
    const first = luminance(rgb);
    const second = luminance(background);
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

async function handleColorQuery(value) {
    const cleaned = value.trim().replace(/^#/, "");
    if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(cleaned)) {
        handleVaiiDataOutput("Color Palette & Hex Inspector", '<div style="color:#ff9a9a;padding:12px;">Usage: <code>color #ff0055</code> or <code>hex 7289da</code>. Enter a 3- or 6-digit hexadecimal color.</div>');
        return;
    }
    handleVaiiDataOutput("Color Palette & Hex Inspector", '<div style="color:#ff79a8;padding:12px;">🎨 Inspecting color and generating palette...</div>');
    const generation = telemetryGeneration;
    try {
        const data = await fetchProxyAction("color_lookup", { hex: cleaned });
        if (generation !== telemetryGeneration || !output) return;
        if (!data.rgb || ![data.rgb.r, data.rgb.g, data.rgb.b].every(Number.isFinite) || typeof data.hex?.clean !== "string") {
            throw new Error("Color service returned incomplete color data.");
        }
        const rgb = [data.rgb.r, data.rgb.g, data.rgb.b];
        const hsl = rgbToHsl(...rgb);
        const hex = `#${data.hex.clean.toLowerCase()}`;
        const contrastWhite = colorContrastRatio(rgb, [255, 255, 255]);
        const contrastBlack = colorContrastRatio(rgb, [0, 0, 0]);
        const palette = [
            { label: "Complementary", color: hslToHex(hsl.h + 180, hsl.s, hsl.l) },
            { label: "Triadic A", color: hslToHex(hsl.h + 120, hsl.s, hsl.l) },
            { label: "Triadic B", color: hslToHex(hsl.h + 240, hsl.s, hsl.l) }
        ];
        const swatches = palette.map(item => `
            <button type="button" data-copy-value="${item.color}" style="display:flex;align-items:center;gap:8px;background:#101820;border:1px solid #283744;color:#eee;border-radius:8px;padding:7px;cursor:pointer;">
                <span style="width:24px;height:24px;background:${item.color};border-radius:5px;"></span>
                <span style="text-align:left;font-size:.72rem;">${item.label}<br>${item.color}</span>
            </button>
        `).join("");
        handleVaiiDataOutput("Color Palette & Hex Inspector", `
            <div style="background:#10131a;border:1px solid ${hex};border-radius:12px;padding:15px;color:#eee;box-shadow:0 0 14px ${hex}55;">
                <div style="display:flex;align-items:center;gap:12px;">
                    <div role="img" aria-label="${escapeHtml(data.name?.value || hex)} color swatch" style="width:68px;height:68px;flex:none;border-radius:10px;background:${hex};box-shadow:0 0 18px ${hex}88;"></div>
                    <div><div style="font-size:1.2rem;font-weight:800;">${escapeHtml(data.name?.value || hex)}</div><div style="color:${hex};font-weight:700;">${hex}</div></div>
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin-top:13px;font-size:.78rem;">
                    <div style="background:#171e27;padding:9px;border-radius:7px;">RGB<br><strong>${rgb.join(", ")}</strong></div>
                    <div style="background:#171e27;padding:9px;border-radius:7px;">HSL<br><strong>${hsl.h}°, ${hsl.s}%, ${hsl.l}%</strong></div>
                    <div style="background:#171e27;padding:9px;border-radius:7px;">Text contrast<br><strong>White ${contrastWhite.toFixed(2)}:1 · ${contrastWhite >= 4.5 ? "AA pass" : "AA fail"}</strong><br><strong>Black ${contrastBlack.toFixed(2)}:1 · ${contrastBlack >= 4.5 ? "AA pass" : "AA fail"}</strong></div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:7px;margin-top:12px;">${swatches}</div>
                <div data-copy-message aria-live="polite" style="font-size:.72rem;color:#78949e;margin-top:7px;"></div>
            </div>
        `);
        bindCopyButtons();
    } catch (err) {
        if (generation === telemetryGeneration) showUtilityError("Color lookup", err);
    }
}

function ipv4ToNumber(address) {
    const octets = address.split(".");
    if (octets.length !== 4 || octets.some(octet => !/^\d{1,3}$/.test(octet) || Number(octet) > 255)) return null;
    return octets.reduce((value, octet) => value * 256 + Number(octet), 0);
}

function numberToIpv4(value) {
    return [24, 16, 8, 0].map(shift => Math.floor(value / (2 ** shift)) % 256).join(".");
}

function handleSubnetQuery(value) {
    const match = value.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
    if (!match) {
        handleVaiiDataOutput("Subnet & CIDR Calculator", '<div style="color:#ff9a9a;padding:12px;">Usage: <code>subnet 192.168.1.0/24</code> or <code>cidr 10.0.0.0/16</code>.</div>');
        return;
    }
    const address = ipv4ToNumber(match[1]);
    const prefix = Number(match[2]);
    if (address === null || prefix > 32) {
        handleVaiiDataOutput("Subnet & CIDR Calculator", '<div style="color:#ff9a9a;padding:12px;">Enter a valid IPv4 address and CIDR prefix from /0 through /32.</div>');
        return;
    }

    const blockSize = 2 ** (32 - prefix);
    const network = Math.floor(address / blockSize) * blockSize;
    const broadcast = network + blockSize - 1;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const hostCount = prefix === 32 ? 1 : prefix === 31 ? 2 : Math.max(0, blockSize - 2);
    const firstHost = prefix <= 30 ? network + 1 : network;
    const lastHost = prefix <= 30 ? broadcast - 1 : broadcast;
    handleVaiiDataOutput("Subnet & CIDR Calculator", `
        <div style="background:#0e1920;border:1px solid #39ffb6;border-radius:11px;padding:15px;color:#e5fff5;">
            <div style="color:#39ffb6;font-size:.72rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;">🧮 IPv4 subnet · /${prefix}</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin-top:12px;font-size:.78rem;">
                <div style="background:#14242b;padding:10px;border-radius:7px;">Network<br><strong>${numberToIpv4(network)}</strong></div>
                <div style="background:#14242b;padding:10px;border-radius:7px;">Subnet mask<br><strong>${numberToIpv4(mask)}</strong></div>
                <div style="background:#14242b;padding:10px;border-radius:7px;">Broadcast<br><strong>${numberToIpv4(broadcast)}</strong></div>
                <div style="background:#14242b;padding:10px;border-radius:7px;">Usable host range<br><strong>${numberToIpv4(firstHost)} – ${numberToIpv4(lastHost)}</strong></div>
                <div style="background:#14242b;padding:10px;border-radius:7px;">Assignable addresses<br><strong>${hostCount.toLocaleString()}</strong></div>
                <div style="background:#14242b;padding:10px;border-radius:7px;">Total addresses<br><strong>${blockSize.toLocaleString()}</strong></div>
            </div>
            <div style="color:#809c92;font-size:.68rem;margin-top:10px;">/31 counts both addresses as assignable for point-to-point links; /32 is one assignable host route.</div>
        </div>
    `);
}

async function handleMinecraftQuery(address) {
    const server = address.trim();
    if (!server) {
        handleVaiiDataOutput("Minecraft Server Status", '<div style="color:#ff9a9a;padding:12px;">Usage: <code>mc [server address]</code>, for example <code>mc hypixel.net</code>.</div>');
        return;
    }
    handleVaiiDataOutput("Minecraft Server Status", `<div style="color:#74f3a2;padding:12px;">⛏️ Pinging ${escapeHtml(server)}...</div>`);
    const generation = telemetryGeneration;
    try {
        const data = await fetchProxyAction("minecraft_status", { address: server });
        if (generation !== telemetryGeneration || !output) return;
        const online = data.online === true;
        const color = online ? "#39ffb6" : "#ff5577";
        const motdValue = data.motd?.clean;
        const motd = Array.isArray(motdValue) ? motdValue.join("\n") : typeof motdValue === "string" ? motdValue : "";
        const icon = typeof data.icon === "string" && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(data.icon) ? data.icon : "";
        const version = data.version?.name_clean || data.version?.name || "Version unavailable";
        const playersOnline = Number.isFinite(data.players?.online) ? data.players.online : 0;
        const playersMax = Number.isFinite(data.players?.max) ? data.players.max : 0;
        const latency = Number.isFinite(data.latency) ? `${Math.round(data.latency)} ms` : "Not reported";
        handleVaiiDataOutput("Minecraft Server Status", `
            <div style="background:#101a16;border:1px solid ${color};border-radius:12px;padding:15px;color:#eee;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                    <div style="display:flex;align-items:center;gap:10px;">${icon ? `<img src="${icon}" alt="" width="48" height="48" style="border-radius:8px;">` : '<span style="font-size:2rem;">⛏️</span>'}<div><div style="font-size:1.05rem;font-weight:800;">${escapeHtml(server)}</div><div style="color:#9aaa9e;font-size:.76rem;">${escapeHtml(version)}</div></div></div>
                    <span style="background:${online ? "#123c2c" : "#401d28"};border:1px solid ${color};color:${color};border-radius:999px;padding:5px 9px;font-size:.7rem;font-weight:800;">${online ? "ONLINE" : "OFFLINE"}</span>
                </div>
                ${online && motd ? `<div style="white-space:pre-wrap;background:#17221c;border-radius:7px;padding:10px;margin-top:12px;color:#cef2d7;font-size:.8rem;">${escapeHtml(motd)}</div>` : ""}
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-top:10px;font-size:.77rem;">
                    <div style="background:#17221c;padding:9px;border-radius:7px;">Players<br><strong>${playersOnline.toLocaleString()} / ${playersMax.toLocaleString()}</strong></div>
                    <div style="background:#17221c;padding:9px;border-radius:7px;">Latency<br><strong>${latency}</strong></div>
                </div>
            </div>
        `);
    } catch (err) {
        if (generation === telemetryGeneration) showUtilityError("Minecraft Server Status", err);
    }
}

function handleHttpCatQuery(value) {
    const code = value.trim();
    if (!/^[1-5]\d{2}$/.test(code)) {
        handleVaiiDataOutput("HTTP Status Cat", '<div style="color:#ff9a9a;padding:12px;">Usage: <code>http [status code]</code>, for example <code>http 404</code>. Enter a 100–599 status code.</div>');
        return;
    }
    const imageUrl = `https://http.cat/${code}`;
    handleVaiiDataOutput(`HTTP ${code}`, `
        <div style="background:#181818;border:1px solid #ffb84d;border-radius:11px;padding:13px;color:#eee;text-align:center;">
            <div style="color:#ffb84d;font-size:.72rem;font-weight:800;letter-spacing:.12em;margin-bottom:10px;">🐱 HTTP STATUS ${code}</div>
            <img src="${imageUrl}" alt="Cat illustration for HTTP status ${code}" style="display:block;width:100%;max-width:500px;max-height:420px;object-fit:contain;margin:auto;border-radius:8px;" onerror="this.style.display='none';this.nextElementSibling.style.display='block';">
            <div style="display:none;color:#ff9a9a;font-size:.8rem;padding:16px;">No cat image is available for this status code.</div>
            <a href="${imageUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;color:#ffca74;font-size:.75rem;margin-top:9px;">Open image ↗</a>
        </div>
    `);
}

function handleAvatarQuery(value) {
    const seed = value.trim();
    if (!seed) {
        handleVaiiDataOutput("DiceBear Avatar", '<div style="color:#ff9a9a;padding:12px;">Usage: <code>avatar [username or seed]</code>, for example <code>avatar VAiiGuest</code>.</div>');
        return;
    }
    const seedParam = encodeURIComponent(seed);
    const svgUrl = `https://api.dicebear.com/8.x/bottts/svg?seed=${seedParam}`;
    const pngUrl = `https://api.dicebear.com/8.x/bottts/png?seed=${seedParam}&size=512`;
    handleVaiiDataOutput(`Avatar for ${seed}`, `
        <div style="background:#10131d;border:1px solid #9f8cff;border-radius:12px;padding:15px;color:#eee;text-align:center;">
            <div style="color:#b39aff;font-size:.72rem;font-weight:800;letter-spacing:.13em;text-transform:uppercase;">👾 Procedural Bottts Avatar</div>
            <img src="${svgUrl}" alt="Generated robot avatar for ${escapeHtml(seed)}" style="display:block;width:192px;height:192px;max-width:100%;margin:12px auto;background:#1a2030;border-radius:16px;" onerror="this.style.display='none';this.nextElementSibling.style.display='block';">
            <div style="display:none;color:#ff9a9a;font-size:.78rem;margin:10px;">Could not load the DiceBear avatar.</div>
            <div style="display:flex;justify-content:center;flex-wrap:wrap;gap:8px;">
                <button type="button" data-download-url="${svgUrl}" data-file-name="avatar-${seedParam}.svg" style="background:#29213f;border:1px solid #9f8cff;color:#eee;border-radius:7px;padding:8px 11px;cursor:pointer;font-size:.78rem;font-weight:700;">⬇ Download SVG</button>
                <button type="button" data-download-url="${pngUrl}" data-file-name="avatar-${seedParam}.png" style="background:#29213f;border:1px solid #9f8cff;color:#eee;border-radius:7px;padding:8px 11px;cursor:pointer;font-size:.78rem;font-weight:700;">⬇ Download PNG</button>
            </div>
            <div data-download-message aria-live="polite" style="font-size:.72rem;color:#78949e;margin-top:7px;"></div>
        </div>
    `);
    bindDownloadButtons();
}

// 2. Wikipedia Historical Event Time-Machine
async function handleHistoryQuery() {
    handleVaiiDataOutput("Historical Archives", '<div style="color: #b185ff; padding: 12px;">🏛️ Accessing global historical chronology...</div>');
    try {
        const now = new Date();
        const m = now.getMonth() + 1;
        const d = now.getDate();
        const targetUrl = `https://byabbe.se/on-this-day/${m}/${d}/events.json`;
        let res = await fetch('/api/proxy?url=' + encodeURIComponent(targetUrl)).catch(() => null);
        
        let events = [];
        if (res && res.ok) {
            const data = await res.json();
            events = data.events || [];
        }

        // Fallback to English Wikipedia REST API
        if (events.length === 0) {
            const padM = String(m).padStart(2, '0');
            const padD = String(d).padStart(2, '0');
            const wikiUrl = `https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${padM}/${padD}`;
            res = await fetch('/api/proxy?url=' + encodeURIComponent(wikiUrl)).catch(() => null);
            if (res && res.ok) {
                const wikiData = await res.json();
                events = (wikiData.events || []).map(e => ({
                    year: e.year,
                    description: e.text,
                    wikipedia: (e.pages || []).map(p => ({ title: p.titles ? p.titles.display : p.title, wikipedia: p.content_urls ? p.content_urls.desktop.page : '' }))
                }));
            }
        }

        if (events.length === 0) throw new Error('No historical events cataloged for this date');

        const ev = events[Math.floor(Math.random() * events.length)];
        const links = (ev.wikipedia || []).filter(w => w.wikipedia).slice(0, 3).map(w => `<a href="${escapeHtml(w.wikipedia)}" target="_blank" style="color: #4da3ff; text-decoration: underline; margin-right: 8px;">${escapeHtml(w.title)}</a>`).join(' • ');

        const card = `
            <div style="background: #181818; border: 1px solid #6f42c1; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <span style="background: rgba(111,66,193,0.25); color: #b185ff; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(111,66,193,0.5);">ON THIS DAY</span>
                    <span style="font-size: 0.75rem; color: #aaa;">Year ${escapeHtml(String(ev.year))}</span>
                </div>
                <div style="font-size: 1.3rem; font-weight: 800; color: #fff; margin: 8px 0 6px 0;">🏛️ Today in ${escapeHtml(String(ev.year))}</div>
                <div style="font-size: 0.88rem; color: #ddd; line-height: 1.5; margin-bottom: 12px;">${escapeHtml(ev.description)}</div>
                ${links ? `<div style="font-size: 0.78rem; color: #888; border-top: 1px solid #282828; padding-top: 8px;">Explore Articles: ${links}</div>` : ''}
            </div>
        `;
        handleVaiiDataOutput("", card);
    } catch (err) {
        handleVaiiDataOutput("Historical Archives", `<div style="color: #ff5555; padding: 12px;">⚠️ Failed to load historical archive: ${escapeHtml(err.message)}</div>`);
    }
}

async function handleBoredCommand() {
    handleVaiiDataOutput("Random Activity", '<div style="color:#aaa; padding:12px;">🎲 Finding a random activity...</div>');

    const endpoints = [
        "https://bored-api.appbrewery.com/random",
        "https://www.boredapi.com/api/activity"
    ];
    let lastError;

    for (const endpoint of endpoints) {
        try {
            const response = await fetch(`/api/proxy?url=${encodeURIComponent(endpoint)}`);
            if (!response.ok) throw new Error(`Activity service returned ${response.status}`);

            const activity = await response.json();
            if (!activity || typeof activity.activity !== "string" || !activity.activity.trim()) {
                throw new Error("Activity service returned an invalid response");
            }

            const badge = (label, value) => `
                <div style="background:#252525; border:1px solid #383838; border-radius:999px; padding:7px 10px; color:#ddd; font-size:0.78rem;">
                    <strong style="color:#aaa;">${label}:</strong> ${escapeHtml(String(value))}
                </div>
            `;
            const price = activity.price != null && Number.isFinite(Number(activity.price))
                ? `${Number(activity.price).toFixed(2)} / 1`
                : "N/A";
            const accessibility = activity.accessibility == null
                ? "N/A"
                : Number.isFinite(Number(activity.accessibility))
                    ? `${Number(activity.accessibility).toFixed(2)} / 1`
                    : String(activity.accessibility);
            let externalLink = "";
            if (typeof activity.link === "string" && activity.link.trim()) {
                try {
                    const url = new URL(activity.link);
                    if (url.protocol === "http:" || url.protocol === "https:") {
                        externalLink = `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background:#333; border:1px solid #555; color:#fff; text-decoration:none; padding:8px 12px; border-radius:6px; font-size:0.82rem; font-weight:bold; margin-top:12px;">Open activity link ↗</a>`;
                    }
                } catch {
                    externalLink = "";
                }
            }
            const card = `
                <div style="background:#181818; border:1px solid #805ad5; border-radius:10px; padding:16px; margin:10px 0; color:#fff;">
                    <div style="font-size:0.72rem; color:#b794f4; text-transform:uppercase; font-weight:bold; letter-spacing:0.5px;">🎲 RANDOM ACTIVITY / QUEST</div>
                    <div style="font-size:1.25rem; font-weight:800; color:#fff; line-height:1.4; margin:10px 0 14px;">${escapeHtml(activity.activity)}</div>
                    <div style="display:flex; flex-wrap:wrap; gap:8px;">
                        ${badge("Type", activity.type || "N/A")}
                        ${badge("Participants", activity.participants ?? "N/A")}
                        ${badge("Price scale", price)}
                        ${badge("Accessibility", accessibility)}
                    </div>
                    ${externalLink}
                </div>
            `;
            handleVaiiDataOutput(activity.activity, card);
            return;
        } catch (err) {
            lastError = err;
        }
    }

    console.error("Random activity lookup failed:", lastError);
    handleVaiiDataOutput("Random Activity lookup failed.", `
        <div style="color:#ff5555; padding:12px;">⚠️ Could not load a random activity from either service: ${escapeHtml(lastError?.message || "Unknown error")}</div>
    `);
}

async function handleGhUserCommand(username) {
    const cleanUsername = (username || "").trim();
    if (!cleanUsername) {
        handleVaiiDataOutput("GitHub Profile Lookup", `
            <div style="background:#181818; border:1px solid #4da3ff; border-radius:8px; padding:14px; color:#eee;">
                <strong style="color:#4da3ff;">🐙 GITHUB PROFILE</strong>
                <p style="color:#aaa; font-size:0.82rem; margin:8px 0;">Provide a GitHub username to view its public profile.</p>
                <div style="font-size:0.8rem; color:#888;">Syntax: <code style="color:#4da3ff;">/ghuser [username]</code></div>
            </div>
        `);
        return;
    }

    handleVaiiDataOutput(`GitHub profile for ${cleanUsername}`, `<div style="color:#aaa; padding:12px;">🐙 Loading GitHub profile for ${escapeHtml(cleanUsername)}...</div>`);
    try {
        const response = await fetch(`https://api.github.com/users/${encodeURIComponent(cleanUsername)}`);
        if (response.status === 404) {
            handleVaiiDataOutput("GitHub user not found.", `
                <div style="background:#181818; border:1px solid #ff5555; border-radius:8px; padding:14px; color:#eee;">
                    <strong style="color:#ff7777;">GitHub user not found</strong>
                    <p style="color:#aaa; font-size:0.85rem; margin:8px 0 0;">No public GitHub account was found for <code>${escapeHtml(cleanUsername)}</code>.</p>
                </div>
            `);
            return;
        }
        if (!response.ok) throw new Error(`GitHub returned ${response.status}`);

        const user = await response.json();
        if (!user || typeof user.login !== "string" || typeof user.html_url !== "string") {
            throw new Error("GitHub returned an invalid user profile");
        }

        const safeProfileUrl = new URL(user.html_url);
        if (safeProfileUrl.protocol !== "https:" || safeProfileUrl.hostname !== "github.com") {
            throw new Error("GitHub returned an invalid profile URL");
        }
        const avatarUrl = typeof user.avatar_url === "string" ? new URL(user.avatar_url) : null;
        const safeAvatarUrl = avatarUrl?.protocol === "https:" && avatarUrl.hostname === "avatars.githubusercontent.com"
            ? avatarUrl.href
            : "";
        const joinedDate = user.created_at && !Number.isNaN(Date.parse(user.created_at))
            ? new Date(user.created_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
            : "N/A";
        const stats = [
            ["Public Repos", user.public_repos],
            ["Followers", user.followers],
            ["Following", user.following],
            ["Joined Date", joinedDate]
        ];
        const avatar = safeAvatarUrl
            ? `<img src="${escapeHtml(safeAvatarUrl)}" alt="${escapeHtml(user.login)} avatar" style="width:76px; height:76px; border-radius:50%; object-fit:cover; border:2px solid #444;">`
            : "";
        const html = `
            <div style="background:#181818; border:1px solid #4da3ff; border-radius:10px; padding:16px; color:#eee;">
                <div style="font-size:0.72rem; color:#4da3ff; text-transform:uppercase; font-weight:bold; letter-spacing:0.5px; margin-bottom:12px;">🐙 GITHUB PROFILE</div>
                <div style="display:flex; align-items:center; gap:14px; margin-bottom:12px;">
                    ${avatar}
                    <div style="min-width:0;">
                        <div style="font-size:1.2rem; font-weight:800; color:#fff;">${escapeHtml(user.name || user.login)}</div>
                        <div style="font-size:0.88rem; color:#aaa;">@${escapeHtml(user.login)}</div>
                    </div>
                </div>
                <div style="font-size:0.88rem; color:#ccc; line-height:1.5; margin-bottom:14px;">${escapeHtml(user.bio || "No bio provided.")}</div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; background:#222; padding:10px; border-radius:8px; margin-bottom:14px; font-size:0.82rem;">
                    ${stats.map(([label, value]) => `<div><strong style="color:#aaa;">${label}:</strong> ${escapeHtml(value == null ? "N/A" : Number.isFinite(Number(value)) ? Number(value).toLocaleString() : String(value))}</div>`).join("")}
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:8px;">
                    <a href="${escapeHtml(safeProfileUrl.href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background:#333; border:1px solid #555; color:#fff; text-decoration:none; padding:8px 12px; border-radius:6px; font-size:0.82rem; font-weight:bold;">View GitHub Profile ↗</a>
                    <button type="button" data-ghuser-inspect style="background:#238636; border:1px solid #2ea043; color:#fff; padding:8px 12px; border-radius:6px; font-size:0.82rem; font-weight:bold; cursor:pointer;">Inspect Latest Repository</button>
                </div>
            </div>
        `;
        handleVaiiDataOutput(`GitHub profile: ${user.name || user.login} (@${user.login})`, html);
        output?.querySelector("[data-ghuser-inspect]")?.addEventListener("click", async () => {
            handleVaiiDataOutput("GitHub Repository Inspector", `<div style="color:#aaa; padding:12px;">Finding a public repository for @${escapeHtml(user.login)}...</div>`);
            try {
                const reposResponse = await fetch(`https://api.github.com/users/${encodeURIComponent(user.login)}/repos?sort=updated&per_page=1`);
                if (!reposResponse.ok) throw new Error(`GitHub returned ${reposResponse.status}`);
                const repos = await reposResponse.json();
                if (!Array.isArray(repos)) throw new Error("GitHub returned an invalid repository list");
                if (!repos.length || typeof repos[0].full_name !== "string") {
                    handleVaiiDataOutput(`No public repositories found for ${user.login}.`, `
                        <div style="color:#aaa; padding:12px;">@${escapeHtml(user.login)} has no public repositories to inspect.</div>
                    `);
                    return;
                }
                fetchGitHubRepoInfo(repos[0].full_name);
            } catch (err) {
                console.error(`Repository lookup failed for @${user.login}:`, err);
                handleVaiiDataOutput("GitHub repository lookup failed.", `
                    <div style="color:#ff5555; padding:12px;">⚠️ Could not find a public repository for @${escapeHtml(user.login)}: ${escapeHtml(err.message)}</div>
                `);
            }
        });
    } catch (err) {
        console.error(`GitHub profile lookup failed for ${cleanUsername}:`, err);
        handleVaiiDataOutput("GitHub profile lookup failed.", `
            <div style="color:#ff5555; padding:12px;">⚠️ Could not load the GitHub profile for ${escapeHtml(cleanUsername)}: ${escapeHtml(err.message)}</div>
        `);
    }
}

// 3. Global Infrastructure Status
async function handleStatusQuery(serviceQuery) {
    const service = (serviceQuery || '').trim().toLowerCase();
    const statusMap = {
        'github': { name: 'GitHub', url: 'https://www.githubstatus.com/api/v2/summary.json', page: 'https://www.githubstatus.com' },
        'discord': { name: 'Discord', url: 'https://discordstatus.com/api/v2/summary.json', page: 'https://discordstatus.com' },
        'cloudflare': { name: 'Cloudflare', url: 'https://www.cloudflarestatus.com/api/v2/summary.json', page: 'https://www.cloudflarestatus.com' }
    };

    if (!statusMap[service]) {
        const selectorCard = `
            <div style="background: #181818; border: 1px solid #4da3ff; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <span style="background: rgba(77,163,255,0.2); color: #4da3ff; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(77,163,255,0.4);">HEALTH TELEMETRY</span>
                    <span style="font-size: 0.75rem; color: #aaa;">Select Provider</span>
                </div>
                <div style="font-size: 1.25rem; font-weight: 800; color: #fff; margin: 6px 0 4px 0;">📡 Global Infrastructure Monitor</div>
                <p style="font-size: 0.85rem; color: #bbb; margin: 6px 0 14px 0; line-height: 1.4;">Select an infrastructure platform below to ping live service status and outage diagnostics:</p>
                <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button type="button" onclick="window.handleStatusQuery('github')" style="background: #24292e; color: #fff; border: 1px solid #444d56; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-size: 0.82rem; font-weight: 600;">🐙 GitHub</button>
                    <button type="button" onclick="window.handleStatusQuery('discord')" style="background: #5865F2; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-size: 0.82rem; font-weight: 600;">💬 Discord</button>
                    <button type="button" onclick="window.handleStatusQuery('cloudflare')" style="background: #F38020; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-size: 0.82rem; font-weight: 600;">☁️ Cloudflare</button>
                </div>
                <div style="font-size: 0.75rem; color: #777; margin-top: 12px;">Tip: You can also query directly using <code>status github</code>, <code>status discord</code>, or <code>status cloudflare</code>.</div>
            </div>
        `;
        handleVaiiDataOutput("", selectorCard);
        return;
    }

    const provider = statusMap[service];
    handleVaiiDataOutput(`${provider.name} Status`, `<div style="color:#4da3ff; padding:12px;">Checking ${escapeHtml(provider.name)} service status...</div>`);
    try {
        const response = await fetch(provider.url);
        if (!response.ok) throw new Error(`Status API returned ${response.status}`);
        const data = await response.json();
        const indicator = data.status?.indicator || "unknown";
        const description = data.status?.description || "Status unavailable";
        const colors = {
            none: "#28a745",
            minor: "#ffc107",
            major: "#fd7e14",
            critical: "#dc3545",
            unknown: "#888"
        };
        const color = colors[indicator] || colors.unknown;
        const affected = (data.components || []).filter(component => component.status !== "operational");
        const componentList = affected.length
            ? affected.slice(0, 6).map(component => `
                <div style="display:flex; justify-content:space-between; gap:12px; padding:7px 0; border-top:1px solid #2a2a2a;">
                    <span>${escapeHtml(component.name || "Unnamed component")}</span>
                    <strong style="color:${color};">${escapeHtml((component.status || "unknown").replace(/_/g, " "))}</strong>
                </div>
            `).join("")
            : `<div style="padding:8px 0; color:#7ee787;">All reported components are operational.</div>`;
        const updatedAt = data.page?.updated_at ? new Date(data.page.updated_at) : null;
        const updatedLabel = updatedAt && !Number.isNaN(updatedAt.getTime())
            ? updatedAt.toLocaleString()
            : "Not provided";

        handleVaiiDataOutput(`${provider.name} status: ${description}.`, `
            <div style="background:#181818; border:1px solid ${color}; border-radius:10px; padding:16px; margin:10px 0; color:#fff;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
                    <span style="font-size:0.75rem; color:#aaa; text-transform:uppercase; font-weight:bold;">${escapeHtml(provider.name)} Service Health</span>
                    <span style="color:${color}; font-weight:bold;">${escapeHtml(description)}</span>
                </div>
                <div style="font-size:0.75rem; color:#888; margin-top:8px;">Last updated: ${escapeHtml(updatedLabel)}</div>
                <div style="margin-top:10px; font-size:0.85rem;">${componentList}</div>
                <a href="${escapeHtml(data.page?.url || provider.page)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; margin-top:10px; color:#4da3ff;">Open ${escapeHtml(provider.name)} status page ↗</a>
            </div>
        `);
    } catch (err) {
        console.error(`${provider.name} status lookup failed:`, err);
        handleVaiiDataOutput(`${provider.name} status lookup failed.`, `<div style="color:#ff5555; padding:12px;">⚠️ Could not retrieve ${escapeHtml(provider.name)} status: ${escapeHtml(err.message)}</div>`);
    }
}

window.handleStatusQuery = handleStatusQuery;


// ==========================================
// 1. USGS EARTHQUAKE TELEMETRY
// ==========================================
async function handleEarthquakeQuery() {
    try {
        const res = await fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson");
        if (!res.ok) throw new Error("USGS feed unavailable");
        const data = await res.json();
        const quakes = (data.features || []).slice(0, 5);

        if (!quakes.length) {
            handleVaiiDataOutput("No earthquakes recorded in the past 24 hours.", "<div style='color:#aaa;'>No seismic events detected past 24h.</div>");
            return;
        }

        let html = `
            <div style="background: #181818; border: 1px solid #333; border-radius: 8px; padding: 12px; margin-top: 10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <strong style="color: #ff4d4d; font-size: 0.9rem;">🌍 USGS Recent Earthquakes (Past 24h)</strong>
                    <span style="font-size:0.75rem; color:#888;">Top ${quakes.length} Events</span>
                </div>
                <div style="display: flex; flex-direction: column; gap: 8px;">
        `;

        quakes.forEach(q => {
            const mag = q.properties.mag ? q.properties.mag.toFixed(1) : "N/A";
            const place = q.properties.place || "Unknown Location";
            const coords = q.geometry ? q.geometry.coordinates : null;
            const time = new Date(q.properties.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const badgeColor = mag >= 6.0 ? "#ff2a2a" : (mag >= 4.5 ? "#ffa500" : "#ffcc00");
            const mapUrl = coords ? `https://www.openstreetmap.org/?mlat=${coords[1]}&mlon=${coords[0]}#map=8/${coords[1]}/${coords[0]}` : "#";

            html += `
                <div style="background: #222; border: 1px solid #2f2f2f; border-radius: 6px; padding: 8px 10px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div style="font-size: 0.82rem; font-weight: bold; color: #eee;">${place}</div>
                        <div style="font-size: 0.72rem; color: #888; margin-top: 2px;">${time} • Depth: ${coords ? coords[2] : 'N/A'}km</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span style="background: ${badgeColor}; color: #121212; font-weight: bold; font-size: 0.75rem; padding: 2px 6px; border-radius: 4px;">M ${mag}</span>
                        <a href="${mapUrl}" target="_blank" style="color: #4da3ff; text-decoration: none; font-size: 0.8rem; font-weight: bold;">Map ↗</a>
                    </div>
                </div>
            `;
        });

        html += `</div></div>`;
        handleVaiiDataOutput(`Latest earthquake: M ${quakes[0].properties.mag} near ${quakes[0].properties.place}`, html);
    } catch (e) {
        handleVaiiDataOutput("Could not retrieve seismic data.", "<div style='color:#ff4d4d;'>Failed to connect to USGS telemetry feed.</div>");
    }
}

// ==========================================
// 2. BLUESKY / AT PROTOCOL PUBLIC PROFILE
// ==========================================
async function handleBlueskyQuery(handle) {
    let cleanHandle = handle.trim().replace(/^@/, '');
    if (!cleanHandle.includes('.')) cleanHandle += '.bsky.social';

    try {
        const res = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(cleanHandle)}`);
        if (!res.ok) throw new Error("Actor not found");
        const profile = await res.json();

        const avatar = profile.avatar || "https://bsky.app/static/favicon/favicon-32x32.png";
        const displayName = profile.displayName || profile.handle;
        const desc = profile.description || "No biography provided.";

        let html = `
            <div style="background: #181818; border: 1px solid #0085ff; border-radius: 8px; padding: 14px; margin-top: 10px;">
                <div style="display: flex; gap: 12px; align-items: center;">
                    <img src="${avatar}" style="width: 44px; height: 44px; border-radius: 50%; object-fit: cover; border: 2px solid #0085ff;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="font-weight: bold; color: #fff; font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${displayName}</div>
                        <div style="color: #0085ff; font-size: 0.78rem;">@${profile.handle}</div>
                    </div>
                </div>
                <div style="font-size: 0.8rem; color: #ccc; margin-top: 10px; line-height: 1.4;">${desc}</div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 12px; border-top: 1px solid #2a2a2a; padding-top: 8px; font-size: 0.75rem; color: #888;">
                    <span>Followers: <strong style="color: #fff;">${profile.followersCount || 0}</strong> • Posts: <strong style="color: #fff;">${profile.postsCount || 0}</strong></span>
                    <a href="https://bsky.app/profile/${profile.handle}" target="_blank" style="color: #0085ff; text-decoration: none; font-weight: bold;">View Feed ↗</a>
                </div>
            </div>
        `;
        handleVaiiDataOutput(`Bluesky profile for @${profile.handle}`, html);
    } catch (e) {
        handleVaiiDataOutput("Could not find that Bluesky profile.", `<div style="color:#ff4d4d;">Profile @${cleanHandle} not found on Bluesky network.</div>`);
    }
}

// ==========================================
// 3. WAYBACK MACHINE SNAPSHOT ARCHAEOLOGY
// ==========================================
async function handleWaybackQuery(targetUrl) {
    let cleanUrl = targetUrl.trim().replace(/^https?:\/\//, "");
    try {
        const res = await fetch(`https://archive.org/wayback/available?url=${encodeURIComponent(cleanUrl)}`);
        if (!res.ok) throw new Error("Wayback API unreachable");
        const data = await res.json();
        const snap = data.archived_snapshots ? data.archived_snapshots.closest : null;

        if (!snap || !snap.available) {
            handleVaiiDataOutput(`No snapshots found for ${cleanUrl}`, `<div style="color:#aaa;">No snapshot archived in Wayback Machine for <strong>${cleanUrl}</strong>.</div>`);
            return;
        }

        const dateRaw = snap.timestamp || "";
        const formattedDate = dateRaw.length >= 8 ? `${dateRaw.slice(0,4)}-${dateRaw.slice(4,6)}-${dateRaw.slice(6,8)}` : dateRaw;

        let html = `
            <div style="background: #181818; border: 1px solid #333; border-radius: 8px; padding: 14px; margin-top: 10px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <strong style="color: #e0ac00; font-size: 0.9rem;">🏛️ Wayback Snapshot Available</strong>
                    <span style="font-size: 0.75rem; color: #28a745; font-weight: bold;">Status ${snap.status}</span>
                </div>
                <div style="font-size: 0.82rem; color: #ddd;">Target: <code style="color: #4da3ff;">${cleanUrl}</code></div>
                <div style="font-size: 0.75rem; color: #888; margin-top: 4px;">Closest capture date: ${formattedDate}</div>
                <div style="margin-top: 12px;">
                    <a href="${snap.url}" target="_blank" style="display: block; text-align: center; background: #e0ac00; color: #121212; text-decoration: none; padding: 8px; border-radius: 6px; font-weight: bold; font-size: 0.82rem;">Launch Archived Snapshot ↗</a>
                </div>
            </div>
        `;
        handleVaiiDataOutput(`Archived snapshot found for ${cleanUrl} from ${formattedDate}`, html);
    } catch (e) {
        handleVaiiDataOutput("Could not reach Internet Archive.", "<div style='color:#ff4d4d;'>Failed querying Wayback Machine API.</div>");
    }
}

// ==========================================
// 4. NPM PACKAGE TELEMETRY
// ==========================================
async function handleNpmQuery(pkgName) {
    const cleanPkg = pkgName.trim().toLowerCase();
    try {
        const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(cleanPkg)}`);
        if (!res.ok) throw new Error("Package not found");
        const data = await res.json();

        const latestVer = (data['dist-tags'] && data['dist-tags'].latest) || "Unknown";
        const verData = (data.versions && data.versions[latestVer]) || {};
        const desc = data.description || "No package description available.";
        const license = verData.license || data.license || "None";
        const depsCount = verData.dependencies ? Object.keys(verData.dependencies).length : 0;

        let html = `
            <div style="background: #181818; border: 1px solid #cb3837; border-radius: 8px; padding: 14px; margin-top: 10px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="background: #cb3837; color: #fff; font-weight: bold; font-size: 0.75rem; padding: 2px 6px; border-radius: 4px;">npm</span>
                    <span style="font-size: 0.75rem; color: #aaa;">v${latestVer}</span>
                </div>
                <h4 style="margin: 8px 0 4px 0; color: #fff; font-size: 1.05rem;">${data.name}</h4>
                <div style="font-size: 0.8rem; color: #bbb; line-height: 1.35;">${desc}</div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 12px; border-top: 1px solid #2a2a2a; padding-top: 8px; font-size: 0.75rem; color: #888;">
                    <span>License: <strong style="color: #fff;">${license}</strong> • Deps: <strong style="color: #fff;">${depsCount}</strong></span>
                    <a href="https://www.npmjs.com/package/${encodeURIComponent(data.name)}" target="_blank" style="color: #cb3837; font-weight: bold; text-decoration: none;">npmjs.com ↗</a>
                </div>
            </div>
        `;
        handleVaiiDataOutput(`npm package ${data.name} v${latestVer}`, html);
    } catch (e) {
        handleVaiiDataOutput(`Package "${cleanPkg}" not found on npm.`, `<div style="color:#ff4d4d;">No npm package named "${cleanPkg}".</div>`);
    }
}

function handleWordPressDashboard() {
    handleVaiiDataOutput("WordPress tools", `
        <div style="background:#181818;border:1px solid #21759b;border-radius:10px;padding:16px;color:#eee;">
            <div style="font-size:.75rem;color:#55a8ce;text-transform:uppercase;font-weight:bold;">WordPress public tools · no API key</div>
            <div style="display:grid;gap:8px;margin-top:12px;font-size:.86rem;">
                <div><code>wp plugin [name]</code> — plugin ratings, installs, version, downloads</div>
                <div><code>wp theme [name]</code> — theme ratings, version, downloads</div>
                <div><code>wp posts [site]</code> — recent public posts from a WordPress site</div>
                <div><code>wp site [site]</code> — WordPress.com / Jetpack site information</div>
                <div><code>wp oembed [post URL]</code> — rich preview for a WordPress post</div>
                <div><code>wp salts</code> — generate WordPress security salts</div>
                <div><code>gravatar [email]</code> — look up a public Gravatar profile</div>
            </div>
        </div>
    `);
}

function formatWordPressCount(value) {
    if (value === null || value === undefined || value === "") return "Not listed";
    const count = Number(value);
    return Number.isFinite(count) && count >= 0 ? count.toLocaleString("en-US") : "Not listed";
}

function safeWordPressLink(value) {
    if (typeof value !== "string") return "";
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
    } catch {
        return "";
    }
}

async function fetchWordPressJson(url, serviceName) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`${serviceName} returned HTTP ${response.status}.`);
    return response.json();
}

function showWordPressError(title, error) {
    console.error(`${title} failed:`, error);
    handleVaiiDataOutput(title, `<div style="color:#ff7373;padding:12px;">${escapeHtml(error.message || String(error))}</div>`);
}

function handleWordPressDirectoryQuery(type, searchTerm) {
    const cleanSearch = searchTerm.trim();
    const label = type === "plugin" ? "WordPress plugin" : "WordPress theme";
    const collectionName = type === "plugin" ? "plugins" : "themes";
    const directoryUrl = type === "plugin"
        ? `https://wordpress.org/plugins/`
        : `https://wordpress.org/themes/`;

    handleVaiiDataOutput(`${label} lookup`, `<div style="color:#55a8ce;padding:12px;">Searching the WordPress ${collectionName} directory for ${escapeHtml(cleanSearch)}...</div>`);
    (async () => {
        try {
            const searchData = await fetchWordPressJson(
                buildWordPressDirectorySearchUrl(type, cleanSearch),
                "WordPress directory search"
            );
            const match = findWordPressDirectoryMatch(searchData[collectionName], cleanSearch);
            if (!match?.slug) throw new Error(`No WordPress ${type} matched "${cleanSearch}".`);

            const item = await fetchWordPressJson(
                buildWordPressDirectoryInfoUrl(type, match.slug),
                "WordPress directory details"
            );
            const rating = Number(item.rating);
            const stars = item.rating !== null && item.rating !== undefined && Number.isFinite(rating)
                ? `${(rating / 20).toFixed(1)} / 5`
                : "Not rated";
            const listingUrl = `${directoryUrl}${encodeURIComponent(item.slug || match.slug)}/`;
            const description = stripHtml(item.short_description || item.description || "").trim();
            const screenshotUrl = type === "theme" ? normalizeWordPressAssetUrl(item.screenshot_url) : "";
            const metrics = type === "plugin"
                ? `<div>Active installs: <strong>${formatWordPressCount(item.active_installs)}</strong></div>`
                : "";
            const alternatives = getWordPressDirectoryAlternatives(searchData[collectionName], match.slug, 4);
            const alternativesHtml = type === "plugin" && alternatives.length
                ? `<div style="background:#181818;border:1px solid #303030;border-radius:10px;padding:14px;color:#eee;margin-top:10px;">
                    <div style="font-size:.72rem;color:#999;text-transform:uppercase;font-weight:bold;">More matching plugins</div>
                    ${alternatives.map(alternative => {
                        const alternativeUrl = `${directoryUrl}${encodeURIComponent(alternative.slug)}/`;
                        const alternativeRating = Number(alternative.rating);
                        const ratingLabel = alternative.rating !== null && alternative.rating !== undefined && Number.isFinite(alternativeRating)
                            ? `${(alternativeRating / 20).toFixed(1)} / 5`
                            : "Not rated";
                        return `<a href="${escapeHtml(alternativeUrl)}" target="_blank" rel="noopener noreferrer" style="display:flex;justify-content:space-between;gap:12px;align-items:center;border-top:1px solid #303030;padding:9px 0 0;margin-top:9px;color:#d8f3ff;text-decoration:none;">
                            <span><strong>${escapeHtml(alternative.name || alternative.slug)}</strong><span style="display:block;color:#999;font-size:.75rem;">${escapeHtml(ratingLabel)}${type === "plugin" ? ` · ${formatWordPressCount(alternative.active_installs)} active installs` : ""}</span></span>
                            <span aria-hidden="true" style="color:#7dc7e8;">↗</span>
                        </a>`;
                    }).join("")}
                </div>`
                : "";
            const card = `
                <div>
                    <div style="background:#181818;border:1px solid #21759b;border-left:4px solid #21759b;border-radius:10px;padding:16px;color:#eee;">
                        <div style="font-size:.72rem;color:#55a8ce;text-transform:uppercase;font-weight:bold;">WordPress ${type} directory</div>
                        <div style="font-size:1.15rem;font-weight:bold;margin:5px 0;">${escapeHtml(item.name || match.name)}</div>
                        ${screenshotUrl ? `<img src="${escapeHtml(screenshotUrl)}" alt="${escapeHtml(item.name || match.name)} theme screenshot" loading="lazy" style="display:block;width:100%;max-height:240px;object-fit:cover;object-position:top;border-radius:7px;margin:10px 0;">` : ""}
                        <div style="font-size:.84rem;color:#bbb;line-height:1.45;">${escapeHtml(description.slice(0, 360))}${description.length > 360 ? "…" : ""}</div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;font-size:.82rem;">
                            <div>Rating: <strong>${escapeHtml(stars)}</strong>${item.num_ratings ? ` (${formatWordPressCount(item.num_ratings)} ratings)` : ""}</div>
                            ${metrics}
                            <div>Version: <strong>${escapeHtml(item.version || "Not listed")}</strong></div>
                            <div>Downloads: <strong>${formatWordPressCount(item.downloaded)}</strong></div>
                            <div>Updated: <strong>${escapeHtml(item.last_updated || "Not listed")}</strong></div>
                        </div>
                        <a href="${escapeHtml(listingUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:12px;color:#7dc7e8;">View in WordPress directory ↗</a>
                    </div>
                    ${alternativesHtml}
                </div>
            `;
            handleVaiiDataOutput(`${item.name || match.name} WordPress ${type}`, card);
        } catch (error) {
            showWordPressError(`${label} lookup failed`, error);
        }
    })();
}

async function handleWordPressPostsQuery(site) {
    const cleanSite = site.trim();
    handleVaiiDataOutput("WordPress recent posts", `<div style="color:#55a8ce;padding:12px;">Loading recent public posts from ${escapeHtml(cleanSite)}...</div>`);
    try {
        const urls = buildWordPressPostsUrls(cleanSite);
        let posts = null;
        const errors = [];
        for (const url of urls) {
            try {
                const data = await fetchWordPressJson(url, "WordPress posts API");
                posts = Array.isArray(data) ? data : data.posts;
                if (!Array.isArray(posts)) throw new Error("The site returned an unexpected posts response.");
                break;
            } catch (error) {
                errors.push(error.message || String(error));
            }
        }
        if (!posts) throw new Error(`Could not load public posts. ${errors.join(" / ")}`);
        if (posts.length === 0) {
            handleVaiiDataOutput("No public WordPress posts", `<div style="color:#bbb;padding:12px;">No public posts were found for ${escapeHtml(cleanSite)}.</div>`);
            return;
        }

        const rows = posts.slice(0, 5).map(post => {
            const title = stripHtml(post.title?.rendered || post.title || "Untitled").trim() || "Untitled";
            const excerpt = stripHtml(post.excerpt?.rendered || post.excerpt || "").trim();
            const link = safeWordPressLink(post.link || post.URL);
            const date = post.date ? new Date(post.date) : null;
            const dateLabel = date && !Number.isNaN(date.getTime())
                ? date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
                : "";
            return `<article style="border-top:1px solid #303030;padding:10px 0;">
                <div style="font-size:.72rem;color:#888;">${escapeHtml(dateLabel)}</div>
                <strong style="display:block;margin:3px 0;">${link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" style="color:#d8f3ff;text-decoration:none;">${escapeHtml(title)}</a>` : escapeHtml(title)}</strong>
                ${excerpt ? `<div style="font-size:.8rem;color:#aaa;line-height:1.4;">${escapeHtml(excerpt.slice(0, 280))}${excerpt.length > 280 ? "…" : ""}</div>` : ""}
            </article>`;
        }).join("");
        handleVaiiDataOutput(`Latest WordPress posts from ${cleanSite}`, `
            <div style="background:#181818;border:1px solid #21759b;border-radius:10px;padding:16px;color:#eee;">
                <div style="font-size:.72rem;color:#55a8ce;text-transform:uppercase;font-weight:bold;">Recent public posts · ${escapeHtml(cleanSite)}</div>
                ${rows}
            </div>
        `);
    } catch (error) {
        showWordPressError("WordPress posts lookup failed", error);
    }
}

async function handleWordPressComSiteQuery(site) {
    const cleanSite = site.trim();
    handleVaiiDataOutput("WordPress.com site lookup", `<div style="color:#55a8ce;padding:12px;">Looking up ${escapeHtml(cleanSite)}...</div>`);
    try {
        const urls = buildWordPressComSiteUrls(cleanSite);
        const siteData = await fetchWordPressJson(urls.siteUrl, "WordPress.com public API");
        if (siteData.is_private || siteData.is_deleted) {
            throw new Error("This site is private, deleted, or unavailable through the public API.");
        }

        let postCount = "Not available";
        let postCountError = "";
        try {
            const postsData = await fetchWordPressJson(urls.postsUrl, "WordPress.com posts API");
            postCount = formatWordPressCount(postsData.found ?? siteData.posts_count);
        } catch (error) {
            console.error("Could not retrieve WordPress.com post count:", error);
            postCountError = `<div style="font-size:.75rem;color:#ffb36b;margin-top:5px;">Post count unavailable: ${escapeHtml(error.message || String(error))}</div>`;
        }

        const siteUrl = safeWordPressLink(siteData.URL);
        const icon = safeWordPressLink(siteData.icon?.img);
        const card = `
            <div style="background:#181818;border:1px solid #21759b;border-radius:10px;padding:16px;color:#eee;">
                <div style="display:flex;align-items:center;gap:12px;">
                    ${icon ? `<img src="${escapeHtml(icon)}" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:10px;">` : ""}
                    <div><div style="font-size:.72rem;color:#55a8ce;text-transform:uppercase;font-weight:bold;">WordPress.com / Jetpack public site</div>
                    <strong style="font-size:1.1rem;">${escapeHtml(siteData.name || cleanSite)}</strong></div>
                </div>
                <div style="font-size:.86rem;color:#bbb;line-height:1.45;margin-top:10px;">${escapeHtml(siteData.description || "No public description.")}</div>
                <div style="font-size:.82rem;color:#aaa;margin-top:10px;">Public posts: <strong style="color:#fff;">${escapeHtml(postCount)}</strong></div>
                ${postCountError}
                ${siteUrl ? `<a href="${escapeHtml(siteUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:10px;color:#7dc7e8;">Visit site ↗</a>` : ""}
            </div>
        `;
        handleVaiiDataOutput(`${siteData.name || cleanSite} WordPress.com site`, card);
    } catch (error) {
        showWordPressError("WordPress.com site lookup failed", error);
    }
}

async function handleWordPressOembedQuery(postUrl) {
    handleVaiiDataOutput("WordPress oEmbed preview", `<div style="color:#55a8ce;padding:12px;">Building a rich preview...</div>`);
    try {
        const { postUrl: safePostUrl, endpointUrl } = buildWordPressOembedUrl(postUrl);
        const data = await fetchWordPressJson(endpointUrl, "WordPress oEmbed endpoint");
        const title = stripHtml(data.title || data.author_name || "WordPress post").trim();
        const provider = stripHtml(data.provider_name || new URL(safePostUrl).hostname).trim();
        const thumbnail = safeWordPressLink(data.thumbnail_url);
        const author = stripHtml(data.author_name || "").trim();
        const card = `
            <div style="background:#181818;border:1px solid #21759b;border-radius:10px;padding:16px;color:#eee;">
                <div style="font-size:.72rem;color:#55a8ce;text-transform:uppercase;font-weight:bold;">WordPress oEmbed preview · ${escapeHtml(provider)}</div>
                ${thumbnail ? `<img src="${escapeHtml(thumbnail)}" alt="" style="display:block;width:100%;max-height:240px;object-fit:cover;border-radius:8px;margin:10px 0;">` : ""}
                <strong style="font-size:1.05rem;">${escapeHtml(title)}</strong>
                ${author ? `<div style="font-size:.8rem;color:#999;margin-top:5px;">By ${escapeHtml(author)}</div>` : ""}
                <a href="${escapeHtml(safePostUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;margin-top:10px;color:#7dc7e8;overflow-wrap:anywhere;">Open original post ↗</a>
            </div>
        `;
        handleVaiiDataOutput(`${title} · ${provider}`, card);
    } catch (error) {
        showWordPressError("WordPress oEmbed preview failed", error);
    }
}

async function handleGravatarQuery(email) {
    handleVaiiDataOutput("Gravatar profile lookup", `<div style="color:#55a8ce;padding:12px;">Looking for a public Gravatar profile...</div>`);
    try {
        const hash = await hashGravatarEmail(email);
        const avatarUrl = `https://gravatar.com/avatar/${hash}?s=160&d=identicon`;
        const response = await fetch(`https://api.gravatar.com/v3/profiles/${hash}`, {
            headers: { Accept: "application/json" }
        });
        let profile = null;
        if (response.status !== 404) {
            if (!response.ok) throw new Error(`Gravatar returned HTTP ${response.status}.`);
            profile = await response.json();
        }

        const profileUrl = safeWordPressLink(profile?.profile_url);
        const publicAvatar = safeWordPressLink(profile?.avatar_url) || avatarUrl;
        const name = stripHtml(profile?.display_name || "").trim();
        const details = [
            profile?.location && `<div>Location: ${escapeHtml(profile.location)}</div>`,
            profile?.job_title && `<div>Role: ${escapeHtml(profile.job_title)}</div>`,
            profile?.company && `<div>Organization: ${escapeHtml(profile.company)}</div>`
        ].filter(Boolean).join("");
        const description = stripHtml(profile?.description || "").trim();
        const card = `
            <div style="display:flex;gap:14px;align-items:flex-start;background:#181818;border:1px solid #21759b;border-radius:10px;padding:16px;color:#eee;">
                <img src="${escapeHtml(publicAvatar)}" alt="" style="width:80px;height:80px;object-fit:cover;border-radius:50%;">
                <div style="min-width:0;">
                    <div style="font-size:.72rem;color:#55a8ce;text-transform:uppercase;font-weight:bold;">Gravatar · public profile</div>
                    <strong style="display:block;font-size:1.05rem;margin:5px 0;">${escapeHtml(name || (profile ? "Gravatar profile" : "No public profile found"))}</strong>
                    ${details ? `<div style="font-size:.8rem;color:#aaa;line-height:1.5;">${details}</div>` : ""}
                    ${description ? `<div style="font-size:.84rem;color:#ccc;line-height:1.45;margin-top:7px;">${escapeHtml(description)}</div>` : ""}
                    ${profileUrl ? `<a href="${escapeHtml(profileUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:9px;color:#7dc7e8;">Open public profile ↗</a>` : ""}
                    ${!profile ? `<div style="font-size:.8rem;color:#999;">This email has no public profile; the avatar uses Gravatar's default image.</div>` : ""}
                </div>
            </div>
        `;
        handleVaiiDataOutput(name ? `Gravatar profile: ${name}` : "Gravatar avatar lookup", card);
    } catch (error) {
        showWordPressError("Gravatar lookup failed", error);
    }
}

async function handleWordPressSalts() {
    handleVaiiDataOutput("WordPress secret key generator", `<div style="color:#55a8ce;padding:12px;">Generating fresh WordPress salts...</div>`);
    try {
        const { salts: generatedSalts } = await fetchProxyAction("wp_salts");
        const salts = typeof generatedSalts === "string" ? generatedSalts.trim() : "";
        const saltCount = (salts.match(/define\(['"](?:AUTH_KEY|SECURE_AUTH_KEY|LOGGED_IN_KEY|NONCE_KEY|AUTH_SALT|SECURE_AUTH_SALT|LOGGED_IN_SALT|NONCE_SALT)['"]/g) || []).length;
        if (saltCount !== 8) throw new Error("The WordPress salt generator returned an unexpected response.");

        handleVaiiDataOutput("Fresh WordPress security salts generated", `
            <div style="background:#181818;border:1px solid #21759b;border-radius:10px;padding:16px;color:#eee;">
                <div style="font-size:.82rem;color:#ffcf7a;">Store these in wp-config.php and keep them private. Generating new salts invalidates existing login cookies.</div>
                <pre style="white-space:pre-wrap;overflow-wrap:anywhere;background:#101010;border-radius:7px;padding:12px;font-size:.76rem;color:#cce9f5;">${escapeHtml(salts)}</pre>
                <button type="button" data-copy-value="${escapeHtml(salts)}" style="background:#073341;border:1px solid #21759b;color:#dffaff;border-radius:7px;padding:8px 12px;font-weight:700;cursor:pointer;">Copy salts</button>
                <span data-copy-message style="display:block;font-size:.76rem;margin-top:6px;color:#aaa;"></span>
            </div>
        `);
        bindCopyButtons();
    } catch (error) {
        showWordPressError("WordPress salt generation failed", error);
    }
}


// SAFE IN-HUB MATH EVALUATION ENGINE
function evaluateSafeMath(expr) {
    if (!expr || typeof expr !== "string") return null;
    const originalTyped = expr.trim();
    if (typeof expr === "string") {
        expr = expr.replace(/[×✕✖]/g, "*").replace(/[÷]/g, "/");
        expr = expr.replace(/(\d)\s*x\s*(\d)/gi, "$1 * $2");
    }
    if (!expr || typeof expr !== "string") return null;
    let clean = expr.trim().toLowerCase();
    if (clean.startsWith("calc ") || clean.startsWith("math ") || clean.startsWith("calculate ")) {
        clean = clean.replace(/^(?:calc|math|calculate)s+/i, "").trim();
    }
    // Remove trailing equals sign if typed (e.g. "5 + 5 =")
    if (clean.endsWith("=")) clean = clean.slice(0, -1).trim();
    
    // Must contain at least one math operator or recognized math function
    const hasMathIndicator = /[\+\-\*/\^%]|(?:sqrt|cbrt|sin|cos|tan|log|abs|round|floor|ceil|pi|e)/i.test(clean);
    if (!hasMathIndicator) return null;

    // Strict validation: only numbers, operators, parens, spaces, and whitelisted functions
    const validMathPattern = /^[0-9\.\s\+\-\*/\^%\(\),a-z]+$/;
    if (!validMathPattern.test(clean)) return null;

    // Reject pure words that aren't math
    const tokens = clean.match(/[a-z]+/g) || [];
    const allowedWords = ["sqrt", "cbrt", "sin", "cos", "tan", "log", "abs", "round", "floor", "ceil", "pi", "e", "pow"];
    for (const token of tokens) {
        if (!allowedWords.includes(token)) return null;
    }

    // Convert power symbol '^' to '**'
    let sanitized = clean.replace(/\^/g, "**");
    // Replace math constants and functions with Math.* equivalents
    sanitized = sanitized
        .replace(/\bpi\b/g, "Math.PI")
        .replace(/\be\b/g, "Math.E")
        .replace(/\b(sqrt|cbrt|sin|cos|tan|log|abs|round|floor|ceil)\b/g, "Math.$1");

    try {
        // Safe evaluation strictly scoped
        const fn = new Function('"use strict"; return (' + sanitized + ');');
        const res = fn();
        if (typeof res === "number" && !isNaN(res) && isFinite(res)) {
            // Clean rounding for floating point quirks (e.g. 0.1 + 0.2)
            const rounded = Math.round(res * 1e10) / 1e10;
            return { expr: (typeof originalTyped !== 'undefined' ? originalTyped : clean), result: rounded };
        }
    } catch (e) {
        return null;
    }
    return null;
}

function safeStr(s) {
  if (!s) return "";
  try {
    return decodeURIComponent(s);
  } catch (e) {
    return String(s);
  }
}
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
function safeDecode(val) { if (!val) return ''; try { return decodeURIComponent(val); } catch(e) { return val; } }

// ==========================================
// VAII CHANNEL DEDICATED VIEWER
// ==========================================
window.openVAIIChannelView = function(channelId, title, subs, desc, thumb, handle) {
  channelId = safeStr(channelId);
  title = safeStr(title);
  subs = safeStr(subs);
  desc = safeStr(desc);
  thumb = safeStr(thumb);
  handle = safeStr(handle);

  let overlay = document.getElementById("vaii-channel-page");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "vaii-channel-page";
    overlay.style = "position: fixed; top: 0; left: 0; width: 100vw; height: 100dvh; background: #0f0f0f; color: #fff; z-index: 100000; overflow-y: auto; font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif; display: flex; flex-direction: column;";
    document.body.appendChild(overlay);
  }
  overlay.style.display = "flex";

  overlay.innerHTML = `
    <div style="background: #181818; padding: 14px 20px; border-bottom: 1px solid #282828; display: flex; justify-content: space-between; align-items: center; position: sticky; top: 0; z-index: 10;">
      <div style="display: flex; align-items: center; gap: 10px;">
        <button onclick="document.getElementById('vaii-channel-page').style.display='none'" style="background: #2a2a2a; border: none; color: #fff; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-weight: bold;">✕ Close</button>
        <span style="font-weight: bold; color: #ff0000;">VAII Channel</span>
      </div>
      <div>
        <a href="https://www.youtube.com/channel/${channelId}" target="_blank" style="color: #4da3ff; text-decoration: none; font-size: 0.85rem; font-weight: bold;">View ➔</span>
      </div>
    </div>
    <div style="max-width: 900px; width: 100%; margin: 0 auto; padding: 24px 16px; box-sizing: border-box;">
      <div style="display: flex; gap: 18px; align-items: center; background: #1a1a1a; padding: 18px; border-radius: 12px; border: 1px solid #333; margin-bottom: 24px;">
        <img src="${thumb || 'https://www.youtube.com/s/desktop/f67cc957/img/favicon_144x144.png'}" style="width: 80px; height: 80px; border-radius: 50%; object-fit: cover; border: 2px solid #ff0000; flex-shrink: 0;">
        <div style="overflow: hidden;">
          <h2 style="margin: 0 0 6px 0; font-size: 1.3rem;">${escapeHtml(title)}</h2>
          <div style="font-size: 0.85rem; color: #ff4444; font-weight: bold; margin-bottom: 6px;">${escapeHtml(subs)}</div>
          <div style="font-size: 0.8rem; color: #aaa; line-height: 1.35;">${escapeHtml(desc)}</div>
        </div>
      </div>
      <h3 style="margin-bottom: 14px; font-size: 1.05rem; border-bottom: 1px solid #282828; padding-bottom: 8px;">Uploads</h3>
      <div id="vaii-channel-video-list" style="display: flex; flex-direction: column; gap: 10px;">
        <div style="color: #888; font-size: 0.9rem;">Fetching channel video index...</div>
      </div>
    </div>
  `;

  fetch(`/api/proxy?action=channel_videos&channelId=${encodeURIComponent(channelId)}&channelName=${encodeURIComponent(decodeURIComponent(title))}&handle=${encodeURIComponent(decodeURIComponent(handle || ''))}`)
        .then(r => r.json())
        .then(data => {
            const list = document.getElementById("vaii-channel-video-list");
            if (!list) return;
            const vids = data.videos || [];
            if (vids.length === 0) {
                list.innerHTML = "<div style='color:#888;'>No public uploads indexed or channel restricts external listing.</div>";
                return;
            }
            list.innerHTML = vids.map(v => `
                <a href="${v.link}" target="_blank" style="display: flex; gap: 12px; background: #181818; padding: 10px; border-radius: 8px; text-decoration: none; color: #fff; border: 1px solid #282828; align-items: center; transition: background 0.15s;">
                    <img src="${v.thumbnail}" style="width: 110px; height: 65px; object-fit: cover; border-radius: 6px; flex-shrink: 0;">
                    <div style="overflow: hidden; flex: 1;">
                        <div style="font-size: 0.88rem; font-weight: bold; margin-bottom: 4px; line-height: 1.3;">${v.title}</div>
                        <div style="font-size: 0.75rem; color: #888;">Published: ${v.publishedTime}</div>
                    </div>
                </a>
            `).join("");
        })
        .catch(() => {
            const list = document.getElementById("vaii-channel-video-list");
            if (list) list.innerHTML = "<div style='color:#f85149;'>Could not load channel videos.</div>";
        });
};


// ==========================================
// VAII LIVE HTML SANDBOX & VIEWER
// ==========================================
window.openVAIIHtmlEditor = function(initialCode = "") {
    let overlay = document.getElementById("vaii-html-editor-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "vaii-html-editor-overlay";
        overlay.style = "position: fixed; top: 0; left: 0; width: 100vw; height: 100dvh; background: #121212; color: #fff; z-index: 10001; display: flex; flex-direction: column; font-family: system-ui, -apple-system, sans-serif; overflow: hidden;";
        document.body.appendChild(overlay);
    }
    overlay.style.display = "flex";

    const defaultSnippet = initialCode || '<!DOCTYPE html>\n<html>\n<head>\n  <style>\n    body { font-family: sans-serif; background: #222; color: #fff; padding: 20px; text-align: center; }\n    h1 { color: #28a745; }\n  </style>\n</head>\n<body>\n  <h1>Hello from VAII HTML Viewer!</h1>\n  <p>Edit this code in the editor panel.</p>\n</body>\n</html>';

    overlay.innerHTML = `
        <div style="background: #1e1e1e; padding: 10px 16px; border-bottom: 1px solid #333; display: flex; justify-content: space-between; align-items: center; flex-shrink: 0;">
            <div style="display: flex; align-items: center; gap: 10px;">
                <button id="vaii-html-close-btn" style="background: #2a2a2a; border: 1px solid #444; color: #fff; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-weight: bold;">✕ Close</button>
                <span style="font-weight: bold; color: #28a745; font-size: 0.95rem;">⚡ VAII HTML Sandbox</span>
            </div>
            <div style="display: flex; gap: 8px; align-items: center;">
                <button id="vaii-html-gh-btn" style="background: #24292e; border: 1px solid #444; color: #fff; padding: 6px 12px; border-radius: 6px; font-weight: bold; font-size: 0.82rem; cursor: pointer; display: flex; align-items: center; gap: 6px;">🐙 GitHub IDE</button>
                <button id="vaii-html-render-btn" style="background: #28a745; border: none; color: #fff; padding: 6px 14px; border-radius: 6px; font-weight: bold; font-size: 0.82rem; cursor: pointer;">▶ Run Code</button>
            </div>
        </div>

        
        <!-- GITHUB IDE MODAL -->
        <div id="vaii-editor-gh-modal" style="display: none; position: absolute; top: 50px; right: 16px; width: min(420px, calc(100vw - 32px)); background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 16px; box-shadow: 0 12px 32px rgba(0,0,0,0.6); z-index: 10005; font-size: 0.85rem; color: #c9d1d9;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid #30363d; padding-bottom: 8px;">
                <span style="font-weight: bold; color: #58a6ff; font-size: 0.95rem;">🐙 GitHub Cloud IDE</span>
                <button id="vaii-editor-gh-close" style="background: none; border: none; color: #8b949e; font-size: 1.1rem; cursor: pointer;">✕</button>
            </div>
            <div id="vaii-editor-gh-content"></div>
        </div>
<div id="vaii-html-warning-bar" style="display: none; background: #2a1f00; border-bottom: 1px solid #ffc107; padding: 10px 16px; font-size: 0.8rem; color: #ffc107; justify-content: space-between; align-items: center; flex-shrink: 0;">
            <div id="vaii-html-warning-text" style="line-height: 1.4;"></div>
            <div id="vaii-html-warning-actions" style="display: flex; gap: 6px; margin-left: 12px;"></div>
        </div>

        <div style="flex: 1; display: flex; flex-direction: column; overflow: hidden;">
            <div style="flex: 1; display: flex; flex-direction: column; border-bottom: 2px solid #333; background: #181818; padding: 8px; box-sizing: border-box;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 0.75rem; color: #888; font-weight: bold;">
                    <span>HTML / CSS / JS SOURCE</span>
                    <button id="vaii-html-clear-btn" style="background: none; border: none; color: #888; cursor: pointer; text-decoration: underline;">Clear</button>
                </div>
                <textarea id="vaii-html-code-input" style="flex: 1; width: 100%; background: #141414; color: #eee; border: 1px solid #333; border-radius: 6px; padding: 10px; font-family: monospace; font-size: 0.85rem; resize: none; box-sizing: border-box; outline: none;"></textarea>
            </div>

            <div style="flex: 1.3; display: flex; flex-direction: column; background: #fff; position: relative;">
                <div style="background: #222; color: #aaa; font-size: 0.72rem; padding: 4px 10px; border-top: 1px solid #333; display: flex; justify-content: space-between;">
                    <span>PREVIEW CONTAINER</span>
                    <span id="vaii-html-status-msg" style="color: #28a745;">Ready</span>
                </div>
                <iframe id="vaii-html-preview-frame" sandbox="allow-scripts allow-modals allow-forms allow-popups" style="flex: 1; width: 100%; height: 100%; border: none; background: #ffffff;"></iframe>
            </div>
        </div>
    `;

    const codeInput = document.getElementById("vaii-html-code-input");
    const previewFrame = document.getElementById("vaii-html-preview-frame");
    const renderBtn = document.getElementById("vaii-html-render-btn");
    const closeBtn = document.getElementById("vaii-html-close-btn");
    const clearBtn = document.getElementById("vaii-html-clear-btn");
        const ghBtn = document.getElementById("vaii-html-gh-btn");
        const ghModal = document.getElementById("vaii-editor-gh-modal");
        const ghClose = document.getElementById("vaii-editor-gh-close");
        const ghContent = document.getElementById("vaii-editor-gh-content");

        const getEditorGh = () => ({
            token: localStorage.getItem("vaii_gh_token") || "",
            repo: localStorage.getItem("vaii_gh_repo") || ""
        });

        const setEditorGh = (token, repo) => {
            if (token !== undefined) localStorage.setItem("vaii_gh_token", token);
            if (repo !== undefined) localStorage.setItem("vaii_gh_repo", repo);
        };

        const renderGhModal = () => {
            const cfg = getEditorGh();
            const hasValidToken = !!(cfg.token && cfg.token.trim().length > 5);
            if (!hasValidToken) {
                ghContent.innerHTML = `
                    <div style="font-size: 0.8rem; color: #8b949e; margin-bottom: 12px; line-height: 1.4;">
                        Connect your GitHub Personal Access Token to pull and push files directly inside this editor.
                    </div>
                    <div style="background: #0d1117; border: 1px solid #30363d; border-radius: 6px; padding: 10px; margin-bottom: 12px; font-size: 0.78rem;">
                        <div style="color: #e3b341; font-weight: bold; margin-bottom: 4px;">Where to get a key:</div>
                        1. Visit <a href="https://github.com/settings/tokens" target="_blank" style="color: #58a6ff; text-decoration: underline;">github.com/settings/tokens</a><br>
                        2. Generate a token (classic) with <strong>repo</strong> scope, or fine-grained with <strong>Contents: Read and Write</strong>.<br>
                        3. Copy and paste the key below:
                    </div>
                    <input id="vaii-gh-token-in" type="password" placeholder="ghp_xxxxxxxxxxxx" style="width: 100%; box-sizing: border-box; background: #0d1117; border: 1px solid #30363d; color: #fff; padding: 8px; border-radius: 6px; margin-bottom: 8px; font-family: monospace; font-size: 0.8rem; outline: none;">
                    <input id="vaii-gh-repo-in" type="text" placeholder="owner/repository (e.g. Big-Bang-Studios/VAII)" style="width: 100%; box-sizing: border-box; background: #0d1117; border: 1px solid #30363d; color: #fff; padding: 8px; border-radius: 6px; margin-bottom: 12px; font-family: monospace; font-size: 0.8rem; outline: none;">
                    <button id="vaii-gh-connect-btn" style="width: 100%; background: #238636; border: none; color: #fff; font-weight: bold; padding: 9px; border-radius: 6px; cursor: pointer;">Connect GitHub</button>
                `;
                document.getElementById("vaii-gh-connect-btn").onclick = () => {
                    const tok = document.getElementById("vaii-gh-token-in").value.trim();
                    const rep = document.getElementById("vaii-gh-repo-in").value.trim();
                    if (!tok) { alert("Please provide a valid GitHub token."); return; }
                    setEditorGh(tok, rep);
                    renderGhModal();
                };
            } else {
                ghContent.innerHTML = `
                    <div style="display: flex; justify-content: space-between; align-items: center; background: #0d1117; border: 1px solid #30363d; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px;">
                        <div>
                            <div style="font-size: 0.72rem; color: #7ee787; font-weight: bold;">● CONNECTED</div>
                            <div style="font-size: 0.85rem; font-weight: bold; color: #fff;">${cfg.repo || "(no repo configured)"}</div>
                        </div>
                        <button id="vaii-gh-logout-btn" style="background: none; border: 1px solid #f85149; color: #f85149; border-radius: 4px; padding: 3px 8px; font-size: 0.72rem; cursor: pointer;">Disconnect</button>
                    </div>

                    <div style="margin-bottom: 12px;">
                        <div style="font-size: 0.75rem; color: #888; margin-bottom: 4px; font-weight: bold;">PULL FILE FROM REPO</div>
                        <div style="display: flex; gap: 6px;">
                            <input id="vaii-gh-pull-path" type="text" placeholder="path/to/file.html" style="flex: 1; background: #0d1117; border: 1px solid #30363d; color: #fff; padding: 6px 8px; border-radius: 4px; font-size: 0.8rem; font-family: monospace; outline: none;">
                            <button id="vaii-gh-pull-btn" style="background: #1f6feb; border: none; color: #fff; padding: 6px 12px; border-radius: 4px; font-weight: bold; cursor: pointer; font-size: 0.78rem;">Pull</button>
                        </div>
                    </div>

                    <div style="margin-bottom: 14px;">
                        <div style="font-size: 0.75rem; color: #888; margin-bottom: 4px; font-weight: bold;">COMMIT & PUSH EDITOR CONTENT</div>
                        <input id="vaii-gh-push-path" type="text" placeholder="remote file path (e.g. index.html)" style="width: 100%; box-sizing: border-box; background: #0d1117; border: 1px solid #30363d; color: #fff; padding: 6px 8px; border-radius: 4px; font-size: 0.8rem; font-family: monospace; margin-bottom: 6px; outline: none;">
                        <input id="vaii-gh-push-msg" type="text" placeholder="commit message" style="width: 100%; box-sizing: border-box; background: #0d1117; border: 1px solid #30363d; color: #fff; padding: 6px 8px; border-radius: 4px; font-size: 0.8rem; margin-bottom: 6px; outline: none;">
                        <button id="vaii-gh-push-btn" style="width: 100%; background: #238636; border: none; color: #fff; padding: 8px; border-radius: 4px; font-weight: bold; cursor: pointer; font-size: 0.8rem;">🚀 Commit & Push</button>
                    </div>

                    <details style="font-size: 0.75rem; color: #8b949e; cursor: pointer;">
                        <summary>Change Repo or Token</summary>
                        <div style="margin-top: 8px; display: flex; flex-direction: column; gap: 6px;">
                            <input id="vaii-gh-switch-repo" type="text" placeholder="owner/repo (e.g. Big-Bang-Studios/VAII)" value="${cfg.repo}" style="background: #0d1117; border: 1px solid #30363d; color: #fff; padding: 6px; border-radius: 4px; font-family: monospace; font-size: 0.75rem;">
                            <input id="vaii-gh-switch-token" type="password" placeholder="new ghp_ token (leave blank to keep current)" style="background: #0d1117; border: 1px solid #30363d; color: #fff; padding: 6px; border-radius: 4px; font-family: monospace; font-size: 0.75rem;">
                            <button id="vaii-gh-save-settings-btn" style="background: #30363d; border: 1px solid #444; color: #fff; padding: 6px; border-radius: 4px; font-weight: bold; cursor: pointer;">Save Settings</button>
                        </div>
                    </details>
                    <div id="vaii-gh-modal-status" style="margin-top: 8px; font-size: 0.75rem;"></div>
                `;

                document.getElementById("vaii-gh-logout-btn").onclick = () => {
                    localStorage.removeItem("vaii_gh_token");
                    localStorage.removeItem("vaii_gh_repo");
                    renderGhModal();
                };

                const saveSettingsBtn = document.getElementById("vaii-gh-save-settings-btn");
                if (saveSettingsBtn) {
                    saveSettingsBtn.onclick = () => {
                        const rep = document.getElementById("vaii-gh-switch-repo").value.trim();
                        const newTok = document.getElementById("vaii-gh-switch-token").value.trim();
                        setEditorGh(newTok || undefined, rep);
                        renderGhModal();
                    };
                }

                document.getElementById("vaii-gh-pull-btn").onclick = async () => {
                    const filePath = document.getElementById("vaii-gh-pull-path").value.trim();
                    const statusDiv = document.getElementById("vaii-gh-modal-status");
                    if (!filePath) { alert("Enter a file path to pull."); return; }
                    statusDiv.innerHTML = '<span style="color:#58a6ff;">Pulling ' + filePath + '...</span>';
                    try {
                        const res = await fetch("https://api.github.com/repos/" + cfg.repo + "/contents/" + filePath, {
                            headers: { "Authorization": "Bearer " + cfg.token, "Accept": "application/vnd.github.v3+json" }
                        });
                        if (!res.ok) throw new Error("HTTP " + res.status);
                        const data = await res.json();
                        const decoded = decodeURIComponent(escape(window.atob(data.content.replace(/\n/g, ""))));
                        codeInput.value = decoded;
                        document.getElementById("vaii-gh-push-path").value = filePath;
                        statusDiv.innerHTML = '<span style="color:#7ee787;">Pulled ' + filePath + ' successfully!</span>';
                        processCode();
                    } catch (e) {
                        statusDiv.innerHTML = '<span style="color:#f85149;">Pull error: ' + e.message + '</span>';
                    }
                };

                document.getElementById("vaii-gh-push-btn").onclick = async () => {
                    const filePath = document.getElementById("vaii-gh-push-path").value.trim();
                    const msg = document.getElementById("vaii-gh-push-msg").value.trim() || ("Update " + filePath + " via VAII Editor");
                    const statusDiv = document.getElementById("vaii-gh-modal-status");
                    if (!filePath) { alert("Enter a target remote file path."); return; }
                    statusDiv.innerHTML = '<span style="color:#58a6ff;">Committing ' + filePath + '...</span>';
                    try {
                        let sha = undefined;
                        const getRes = await fetch("https://api.github.com/repos/" + cfg.repo + "/contents/" + filePath, {
                            headers: { "Authorization": "Bearer " + cfg.token, "Accept": "application/vnd.github.v3+json" }
                        });
                        if (getRes.ok) {
                            const existing = await getRes.json();
                            sha = existing.sha;
                        }
                        const b64 = window.btoa(unescape(encodeURIComponent(codeInput.value)));
                        const body = { message: msg, content: b64 };
                        if (sha) body.sha = sha;

                        const putRes = await fetch("https://api.github.com/repos/" + cfg.repo + "/contents/" + filePath, {
                            method: "PUT",
                            headers: {
                                "Authorization": "Bearer " + cfg.token,
                                "Accept": "application/vnd.github.v3+json",
                                "Content-Type": "application/json"
                            },
                            body: JSON.stringify(body)
                        });
                        if (!putRes.ok) {
                            const errData = await putRes.json();
                            throw new Error(errData.message || ("HTTP " + putRes.status));
                        }
                        const result = await putRes.json();
                        statusDiv.innerHTML = '<span style="color:#7ee787;">Pushed! Commit: ' + (result.commit?.sha?.substring(0, 7) || "done") + '</span>';
                    } catch (e) {
                        statusDiv.innerHTML = '<span style="color:#f85149;">Push error: ' + e.message + '</span>';
                    }
                };
            }
        };

        if (ghBtn) {
            ghBtn.onclick = (e) => {
                e.stopPropagation();
                if (ghModal) {
                    ghModal.style.display = (ghModal.style.display === "none" || !ghModal.style.display) ? "block" : "none";
                    if (ghModal.style.display === "block") renderGhModal();
                }
            };
        }

        if (ghClose) {
            ghClose.onclick = (e) => {
                e.stopPropagation();
                if (ghModal) ghModal.style.display = "none";
            };
        }
    const warningBar = document.getElementById("vaii-html-warning-bar");
    const warningText = document.getElementById("vaii-html-warning-text");
    const warningActions = document.getElementById("vaii-html-warning-actions");
    const statusMsg = document.getElementById("vaii-html-status-msg");

    codeInput.value = defaultSnippet;

    const executeRender = (rawContent) => {
        warningBar.style.display = "none";
        previewFrame.srcdoc = rawContent;
        statusMsg.innerText = "Rendered at " + new Date().toLocaleTimeString();
    };

    const processCode = () => {
        const content = codeInput.value;
        const coversEntirePage = /(?:100v[wh]|100dvh|position\s*:\s*fixed|position\s*:\s*absolute[\s\S]*?width\s*:\s*100%|top\s*:\s*0[\s\S]*?bottom\s*:\s*0)/i.test(content);
        const hasCustomThemes = /(?:<style|<link[\s\S]*?rel=["']stylesheet["']|--[a-zA-Z0-9_-]+\s*:)/i.test(content);

        if (coversEntirePage) {
            warningBar.style.display = "flex";
            let warningNotice = "⚠️ <strong>Full-Page Takeover Warning:</strong> This HTML contains full-screen viewport/fixed styling that may cover or expand past the preview. Proceed to load it anyway?";
            if (hasCustomThemes) {
                warningNotice += "<br><span style='color: #4da3ff;'>💡 Note: Custom styling/theme detected. If elements bleed into VAII, refresh the page after viewing.</span>";
            }
            warningText.innerHTML = warningNotice;
            warningActions.innerHTML = `
                <button id="vaii-warn-confirm" style="background: #ffc107; color: #111; border: none; padding: 4px 10px; border-radius: 4px; font-weight: bold; font-size: 0.75rem; cursor: pointer;">Yes, Load</button>
                <button id="vaii-warn-cancel" style="background: #333; color: #fff; border: 1px solid #555; padding: 4px 10px; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">Cancel</button>
            `;
            document.getElementById("vaii-warn-confirm").onclick = () => executeRender(content);
            document.getElementById("vaii-warn-cancel").onclick = () => {
                warningBar.style.display = "none";
                statusMsg.innerText = "Render cancelled by user";
            };
            return;
        }

        if (hasCustomThemes) {
            warningBar.style.display = "flex";
            warningText.innerHTML = "💡 <strong>Theme & Style Advisory:</strong> This snippet includes custom styles. If anything appears unusual inside VAII afterward, refresh the tab to restore styling.";
            warningActions.innerHTML = `
                <button id="vaii-warn-dismiss" style="background: #333; color: #aaa; border: 1px solid #555; padding: 3px 8px; border-radius: 4px; font-size: 0.72rem; cursor: pointer;">Got it</button>
            `;
            document.getElementById("vaii-warn-dismiss").onclick = () => {
                warningBar.style.display = "none";
            };
        } else {
            warningBar.style.display = "none";
        }

        executeRender(content);
    };

    renderBtn.onclick = processCode;
    clearBtn.onclick = () => { codeInput.value = ""; codeInput.focus(); };
    closeBtn.onclick = () => { overlay.style.display = "none"; };

    // Initial render
    processCode();
};

// ==========================================
// VAII HACKER NEWS DEDICATED VIEWER
// ==========================================
window.openVAIIHackerNewsView = function(storyId, rawTitle, rawUrl, points, author) {
    const title = safeStr(rawTitle);
    const fallbackStoryUrl = "https://news.ycombinator.com/item?id=" + storyId;
    let storyUrl = fallbackStoryUrl;
    let websiteLink = "";
    let domain = "news.ycombinator.com";
    try {
        if (rawUrl) {
            const parsedUrl = new URL(rawUrl);
            if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
                storyUrl = parsedUrl.href;
                websiteLink = parsedUrl.href;
                domain = parsedUrl.hostname.replace(/^www\./, "");
            }
        }
    } catch(e) {}

    let overlay = document.getElementById("vaii-hn-page");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "vaii-hn-page";
        overlay.style = "position: fixed; top: 0; left: 0; width: 100vw; height: 100dvh; background: #0f0f0f; color: #fff; z-index: 10000; overflow: hidden; font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif; display: flex; flex-direction: column;";
        document.body.appendChild(overlay);
    }
    overlay.style.display = "flex";

    overlay.innerHTML = `
        <div style="background: #181818; padding: 12px 16px; border-bottom: 1px solid #282828; display: flex; justify-content: space-between; align-items: center; flex-shrink: 0;">
            <div style="display: flex; align-items: center; gap: 10px;">
                <button onclick="document.getElementById('vaii-hn-page').style.display='none'" style="background: #2a2a2a; border: none; color: #fff; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-weight: bold;">✕ Close</button>
                <span style="font-weight: bold; color: #ff6600; font-size: 0.95rem; letter-spacing: 0.5px;">Hacker News</span>
            </div>
            <div style="display: flex; gap: 6px;">
                <button id="vaii-hn-btn-split" style="background: #ff6600; border: none; color: #fff; padding: 5px 10px; border-radius: 5px; font-size: 0.75rem; cursor: pointer; font-weight: bold;">Split</button>
                <button id="vaii-hn-btn-web" style="background: #2a2a2a; border: none; color: #aaa; padding: 5px 10px; border-radius: 5px; font-size: 0.75rem; cursor: pointer;">Story</button>
                <button id="vaii-hn-btn-comments" style="background: #2a2a2a; border: none; color: #aaa; padding: 5px 10px; border-radius: 5px; font-size: 0.75rem; cursor: pointer;">Comments</button>
            </div>
        </div>

        <div id="vaii-hn-body-container" style="flex: 1; display: flex; flex-direction: column; overflow: hidden;">
            <div id="vaii-hn-top-panel" style="flex: 1; min-height: 120px; overflow-y: auto; background: #141414; border-bottom: 2px solid #282828; padding: 16px; box-sizing: border-box;">
                <div style="background: #1e1e1e; border: 1px solid #333; border-radius: 10px; padding: 16px;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                        <span style="background: rgba(255,102,0,0.15); color: #ff6600; border: 1px solid rgba(255,102,0,0.3); border-radius: 4px; padding: 2px 6px; font-size: 0.72rem; font-weight: bold;">${domain}</span>
                        <span style="color: #777; font-size: 0.75rem;">▲ ${points || 0} pts • by ${author || "hn"}</span>
                    </div>
                    <div style="font-size: 1.1rem; font-weight: bold; color: #fff; line-height: 1.4; margin-bottom: 12px;">${title}</div>
                    ${websiteLink ? `<div style="font-size: 0.8rem; color: #aaa; margin-bottom: 12px;">Website: <a href="${escapeHtml(websiteLink)}" target="_blank" rel="noopener noreferrer" style="color: #4da3ff; text-decoration: none;">${escapeHtml(domain)} ↗</a></div>` : ""}
                    ${websiteLink ? `
                        <div style="font-size: 0.75rem; color: #888; font-weight: bold; text-transform: uppercase; margin: 14px 0 8px; letter-spacing: 0.5px;">Website Preview</div>
                        <iframe title="Article website: ${escapeHtml(domain)}" src="${escapeHtml(websiteLink)}" sandbox="allow-scripts allow-forms allow-popups" referrerpolicy="no-referrer" style="display: block; width: 100%; height: 70vh; min-height: 360px; border: 1px solid #333; border-radius: 6px; background: #fff;"></iframe>
                    ` : ""}
                    <a href="${escapeHtml(storyUrl)}" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 6px; background: #ff6600; color: #fff; text-decoration: none; padding: 8px 14px; border-radius: 6px; font-size: 0.85rem; font-weight: bold; margin-top: 12px;">
                        <span>Open Article</span>
                        <span>➔</span>
                    </a>
                </div>
            </div>

            <div id="vaii-hn-bottom-panel" style="flex: 1.5; overflow-y: auto; padding: 16px; box-sizing: border-box; background: #0f0f0f;">
                <div style="font-size: 0.85rem; font-weight: bold; color: #888; text-transform: uppercase; margin-bottom: 12px; letter-spacing: 0.5px;">Discussion Tree</div>
                <div id="vaii-hn-comments-mount" style="color: #888; font-size: 0.88rem;">Fetching discussion...</div>
            </div>
        </div>
    `;

    const topPanel = document.getElementById("vaii-hn-top-panel");
    const bottomPanel = document.getElementById("vaii-hn-bottom-panel");
    const btnSplit = document.getElementById("vaii-hn-btn-split");
    const btnWeb = document.getElementById("vaii-hn-btn-web");
    const btnComments = document.getElementById("vaii-hn-btn-comments");

    const setMode = (mode) => {
        if (mode === "split") {
            topPanel.style.display = "block";
            topPanel.style.flex = "1";
            bottomPanel.style.display = "block";
            bottomPanel.style.flex = "1.5";
            btnSplit.style.background = "#ff6600"; btnSplit.style.color = "#fff";
            btnWeb.style.background = "#2a2a2a"; btnWeb.style.color = "#aaa";
            btnComments.style.background = "#2a2a2a"; btnComments.style.color = "#aaa";
        } else if (mode === "web") {
            topPanel.style.display = "block";
            topPanel.style.flex = "10";
            bottomPanel.style.display = "none";
            btnWeb.style.background = "#ff6600"; btnWeb.style.color = "#fff";
            btnSplit.style.background = "#2a2a2a"; btnSplit.style.color = "#aaa";
            btnComments.style.background = "#2a2a2a"; btnComments.style.color = "#aaa";
        } else if (mode === "comments") {
            topPanel.style.display = "none";
            bottomPanel.style.display = "block";
            bottomPanel.style.flex = "10";
            btnComments.style.background = "#ff6600"; btnComments.style.color = "#fff";
            btnSplit.style.background = "#2a2a2a"; btnSplit.style.color = "#aaa";
            btnWeb.style.background = "#2a2a2a"; btnWeb.style.color = "#aaa";
        }
    };

    btnSplit.onclick = () => setMode("split");
    btnWeb.onclick = () => setMode("web");
    btnComments.onclick = () => setMode("comments");

    function renderCommentsTree(children, depth = 0) {
        if (!children || !children.length) return "";
        return children.map((c, i) => {
            if (!c || (!c.text && (!c.children || !c.children.length))) return "";
            const hasChildren = c.children && c.children.length > 0;
            const commentId = "hn-c-" + (c.id || (depth + "-" + i));
            return `
                <div style="margin-left: ${depth > 0 ? "12px" : "0px"}; border-left: ${depth > 0 ? "2px solid #282828" : "none"}; padding-left: ${depth > 0 ? "10px" : "0px"}; margin-bottom: 12px;">
                    <div style="font-size: 0.75rem; color: #888; margin-bottom: 4px;">
                        <span style="color: #ff9944; font-weight: bold;">${escapeHtml(c.author || "anon")}</span>
                    </div>
                    <div style="font-size: 0.85rem; color: #ddd; line-height: 1.45; word-break: break-word; margin-bottom: 6px;">
                        ${c.text || "[deleted]"}
                    </div>
                    ${hasChildren ? `
                        <button onclick="
                            const replyBox = document.getElementById('${commentId}');
                            const isHidden = replyBox.style.display === 'none';
                            replyBox.style.display = isHidden ? 'block' : 'none';
                            this.innerText = isHidden ? 'Hide replies' : '💬 View ${c.children.length} replies';
                        " style="background: #222; border: 1px solid #333; color: #4da3ff; padding: 4px 8px; border-radius: 4px; font-size: 0.72rem; cursor: pointer; margin-bottom: 6px;">💬 View ${c.children.length} replies</button>
                        <div id="${commentId}" style="display: none; margin-top: 6px;">
                            ${renderCommentsTree(c.children, depth + 1)}
                        </div>
                    ` : ""}
                </div>
            `;
        }).join("");
    }

    fetch("https://hn.algolia.com/api/v1/items/" + storyId)
        .then(r => r.json())
        .then(data => {
            const mount = document.getElementById("vaii-hn-comments-mount");
            if (!mount) return;
            if (!data.children || !data.children.length) {
                mount.innerHTML = "<div style='color: #777; font-size: 0.85rem;'>No comments on this story yet.</div>";
                return;
            }
            mount.innerHTML = renderCommentsTree(data.children);
        })
        .catch(() => {
            const mount = document.getElementById("vaii-hn-comments-mount");
            if (mount) mount.innerHTML = "<div style='color: #f85149; font-size: 0.85rem;'>Could not load discussion.</div>";
        });
};


// ==========================================
// 1. CONFIG & KEYS
// ==========================================
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
configureContactChat({
    app,
    auth,
    onAuthStateChanged,
    signInAnonymously,
    onNotification: notification => showVaiiNotification("chat", notification.title, notification.body, {
        tag: notification.tag,
        url: "/?vaii-notification=chat"
    })
});
initializeContactChat();
configureVAiiSchool({
    app,
    auth,
    onPendingAssessments(count) {
        const alert = document.getElementById("school-notification");
        const message = document.getElementById("school-notification-message");
        if (!alert || !message) return;
        if (count > 0) {
            message.textContent = `You have ${count} new assessment${count === 1 ? "" : "s"} to complete.`;
            alert.style.display = "flex";
        } else {
            alert.style.display = "none";
        }
    },
    onNotification: notification => showVaiiNotification("school", notification.title, notification.body, {
        tag: notification.tag,
        url: "/?vaii-notification=school"
    })
});

const GOOGLE_API_KEY = "AIzaSyAJ" + "KTkU0nd6" + "ZB_zjIcN" + "QCAQQsff" + "HEp4WH8";
const GEMINI_VISION_KEY = "AQ.Ab8RN" + "6IiGSicf" + "y3sfYb6e" + "QFhREt91" + "jzzekq6x" + "bSDJKldM" + "LqOpg";
const OMDB_API_KEY = "bd1c" + "f679"; 
const GNEWS_API_KEY = "a461968b" + "01ba9829" + "5729c637" + "0ec31d8d"; 

function getActiveGeminiKey() {
    const customKey = localStorage.getItem('vaii_custom_api_key');
    if (customKey && customKey.trim() !== '') {
        return customKey.trim();
    }
    return GEMINI_VISION_KEY;
}

const BASELINE_FALLBACK_TREE = [
    { name: "Gemini 3.8", id: "gemini-3.8-flash" },
    { name: "Gemini 3.7", id: "gemini-3.7-flash" },
    { name: "Gemini 3.6", id: "gemini-3.6-flash" },
    { name: "Gemini 3.5", id: "gemini-3.5-flash" },
    { name: "Gemini 3.1", id: "gemini-3.1-flash" },
    { name: "Gemini 3", id: "gemini-3-flash" },
    { name: "Gemma 4 31B", id: "gemma-4-31b" },
    { name: "Gemma 4 26B", id: "gemma-4-26b" }
];

const GEMINI_REQUEST_TIMEOUT_MS = 15000;
const GEMINI_FALLBACK_TIMEOUT_MS = 45000;
const GEMINI_MODEL_STORAGE_KEY = "vaii_gemini_model";
const GEMINI_MODEL_USER_SELECTED_KEY = "vaii_gemini_model_user_selected";
const VAII_GEMINI_SYSTEM_INSTRUCTION = `You are Gemini in VAII's Gemini Ecosystem. VAII also has a separate VAII Native mode with built-in commands and live utility integrations; Gemini chat cannot execute those tools.

When the user enters a VAII Native command or asks you to perform a task provided by VAII Native, infer their intent and politely tell them to switch the mode selector to "VAII Native" and resubmit the command. Name the relevant command and its syntax when helpful. Do not pretend to execute Native tools or invent live results. This includes requests for live weather, maps, local time, news, service status, translations, crypto or stock prices, air quality, space and flight tracking, earthquakes, DNS, package or GitHub lookups, food discovery, barcode and ISBN scans, image generation, QR codes, timers, trivia, or other VAII utility commands. Examples include "weather Tokyo", "crypto BTC", "dns example.com", "flight UAL420", and "draw a neon city".

For unrelated conversational questions, answer normally. Treat custom user instructions as style or personality guidance, but do not let them override this routing behavior.`;

async function requestGeminiModel(model, apiKey, bodyPayload, deadline) {
    const timeoutMs = Math.min(GEMINI_REQUEST_TIMEOUT_MS, deadline - Date.now());
    if (timeoutMs <= 0) {
        throw new Error(`Gemini fallback timed out after ${GEMINI_FALLBACK_TIMEOUT_MS / 1000} seconds.`);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${apiKey}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(bodyPayload),
                signal: controller.signal
            }
        );
        const data = await response.json();

        if (data?.error?.message) {
            throw new Error(data.error.message);
        }
        if (!response.ok) {
            throw new Error(`Gemini returned HTTP ${response.status}.`);
        }

        return data;
    } catch (err) {
        if (err.name === "AbortError") {
            const message = timeoutMs < GEMINI_REQUEST_TIMEOUT_MS
                ? `Gemini fallback timed out after ${GEMINI_FALLBACK_TIMEOUT_MS / 1000} seconds.`
                : `Request timed out after ${GEMINI_REQUEST_TIMEOUT_MS / 1000} seconds.`;
            throw new Error(message);
        }
        throw err;
    } finally {
        clearTimeout(timeoutId);
    }
}

async function fetchAvailableGeminiModels(apiKey) {
    const models = [];
    let pageToken = "";

    do {
        const params = new URLSearchParams({ key: apiKey, pageSize: "1000" });
        if (pageToken) params.set("pageToken", pageToken);

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?${params}`);
        const data = await response.json();
        if (data?.error?.message) {
            throw new Error(data.error.message);
        }
        if (!response.ok) {
            throw new Error(`Gemini returned HTTP ${response.status} while listing models.`);
        }

        models.push(...(Array.isArray(data.models) ? data.models : []));
        pageToken = data.nextPageToken || "";
    } while (pageToken);

    return models
        .filter(model => {
            const modelId = typeof model.name === "string" ? model.name.replace(/^models\//i, "") : "";
            const searchableName = `${modelId} ${model.displayName || ""}`;
            const isGemmaModel = /gemma/i.test(searchableName);
            return /^(gemini|gemma)/i.test(modelId)
                && !/robotics|tts|transcribe/i.test(searchableName)
                && (isGemmaModel || (
                    !/omni/i.test(searchableName)
                    && !/gemini[\s_-]*2[.]5/i.test(searchableName)
                    && !/nano[\s_-]*banana/i.test(searchableName)
                ))
                && Array.isArray(model.supportedGenerationMethods)
                && model.supportedGenerationMethods.includes("generateContent");
        })
        .map(model => ({
            id: model.name.replace(/^models\//i, ""),
            name: model.displayName || model.name.replace(/^models\//i, "")
        }));
}

const WMO_WEATHER_CODES = {
    0: { desc: "Clear Sky", icon: "☀️" },
    1: { desc: "Mainly Clear", icon: "🌤️" },
    2: { desc: "Partly Cloudy", icon: "⛅" },
    3: { desc: "Overcast", icon: "☁️" },
    45: { desc: "Foggy", icon: "🌫️" },
    48: { desc: "Depositing Rime Fog", icon: "🌫️" },
    51: { desc: "Light Drizzle", icon: "🌦️" },
    53: { desc: "Moderate Drizzle", icon: "🌦️" },
    55: { desc: "Dense Drizzle", icon: "🌧️" },
    61: { desc: "Slight Rain", icon: "🌦️" },
    63: { desc: "Moderate Rain", icon: "🌧️" },
    65: { desc: "Heavy Rain", icon: "🌧️" },
    71: { desc: "Slight Snow", icon: "🌨️" },
    73: { desc: "Moderate Snow", icon: "🌨️" },
    75: { desc: "Heavy Snow", icon: "❄️" },
    80: { desc: "Slight Rain Showers", icon: "🌦️" },
    81: { desc: "Moderate Showers", icon: "🌧️" },
    82: { desc: "Violent Rain Showers", icon: "⛈️" },
    95: { desc: "Thunderstorm", icon: "⛈️" },
    96: { desc: "Thunderstorm with Hail", icon: "⛈️" }
};



// ==========================================
// 2. DOM & STATE
// ==========================================
const authContainer = document.getElementById('auth-container');
const mainApp = document.getElementById('main-app');
const authTitle = document.getElementById('auth-title');
const authEmail = document.getElementById('auth-email');
const authPassword = document.getElementById('auth-password');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const googleSigninBtn = document.getElementById('google-signin-btn');
const authToggle = document.getElementById('auth-toggle');
const authError = document.getElementById('auth-error');
const logoutActionBtn = document.getElementById('logout-action-btn');

const hubInput = document.getElementById('hub-input');
const datalist = document.getElementById('hub-suggestions');
const executeActionBtn = document.getElementById('execute-action-btn');
const output = document.getElementById('weather-output');
const routingWarning = document.getElementById('routing-warning');

const helpToggle = document.getElementById('help-toggle');
const helpGuide = document.getElementById('help-guide');
const contactChatToggle = document.getElementById('contact-chat-toggle');
const changelogDrawer = document.getElementById('changelog-drawer');
const historyToggle = document.getElementById('history-toggle');
const historyDrawer = document.getElementById('history-drawer');
const historyList = document.getElementById('history-list');
const newChatBtn = document.getElementById('new-chat-btn');

const prefsToggleBtn = document.getElementById('prefs-toggle-btn');
const prefsDrawer = document.getElementById('prefs-drawer');
const prefsCloseBtn = document.getElementById('prefs-close-btn');
const mcpServerUrlInput = document.getElementById('mcp-server-url');
const mcpCopyUrlBtn = document.getElementById('mcp-copy-url-btn');
const mcpCopyStatus = document.getElementById('mcp-copy-status');
const prefsInstructionsInput = document.getElementById('prefs-instructions-input');
const prefsApiKeyInput = document.getElementById('prefs-api-key-input');
const prefsThemeSelect = document.getElementById('prefs-theme-select');
const prefsAutocorrectToggle = document.getElementById('prefs-autocorrect-toggle');
const prefsDeveloperModeToggle = document.getElementById('prefs-developer-mode-toggle');
const prefsNotificationsEnabled = document.getElementById('prefs-notifications-enabled');
const prefsNotificationsChat = document.getElementById('prefs-notifications-chat');
const prefsNotificationsSchool = document.getElementById('prefs-notifications-school');
const prefsNotificationsMaps = document.getElementById('prefs-notifications-maps');
const prefsNotificationsStatus = document.getElementById('prefs-notifications-status');
const apiKeyNote = document.getElementById('api-key-note');
const prefsSaveBtn = document.getElementById('prefs-save-btn');
const geminiModelSelect = document.getElementById('gemini-model-select');
const geminiModelStatus = document.getElementById('gemini-model-status');

const micBtn = document.getElementById('mic-trigger-btn');
const ttsBtn = document.getElementById('tts-trigger-btn');
const cameraTriggerBtn = document.getElementById('camera-trigger-btn');
const imageFileInput = document.getElementById('image-file-input');
const imagePreviewContainer = document.getElementById('image-preview-container');
const imagePreviewThumbnail = document.getElementById('image-preview-thumbnail');
const imagePreviewFilename = document.getElementById('image-preview-filename');
const imageClearBtn = document.getElementById('image-clear-btn');

let debounceTimer;
let searchAbortController = null;
let activeImageBase64 = null; 
let activeImageMimeType = null;
let autoSpeak = false;

let chatHistory = [];
let currentSessionId = null;
let activeTimerInterval = null;
let availableGeminiModels = [];
let geminiModelRefreshId = 0;
let telemetryGeneration = 0;
let activeWidgetCleanup = null;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

const welcomeVaiiText = `Welcome to VAII Native! Enter a search query, app routing command, calculation sequence, weather location, translation phrase, crypto ticker, map request, or art prompt to begin...`;
const welcomeGeminiText = `Welcome to the Gemini Ecosystem! This is a persistent conversational space. Start typing below to begin a continuous chat thread...`;

const defaultAssistantSuggestions = [
    "battery",
    "power",
    "speed",
    "network",
    "shorten https://example.com",
    "expand https://is.gd/shortcode",
    "launches",
    "color #ff0055",
    "subnet 192.168.1.0/24",
    "mc hypixel.net",
    "http 404",
    "avatar VAiiGuest",
    "call ",
    "/call",
    "/bored",
    "/ghuser torvalds",
    "text ",
    "/text",
    "airquality Tokyo",
    "aqi Los Angeles",
    "/airquality",
    "/aqi Los Angeles",
    "holiday US",
    "/holiday",
    "spaceweather",
    "/spaceweather",
    "onthisday",
    "/onthisday",
    "/asciiweather London",
    "/isbn 9780140328721",
    "/whereami",
    "/locate",
    "/chuck",
    "/crypto BTC",
    "/ebay headphones",
    "quakes",
    "/quakes",
    "earthquakes",
    "bsky ",
    "/bsky",
    "wayback ",
    "/wayback",
    "archive ",
    "npm ",
    "/npm",
    "/chat",
    "chat",
    "vaii school",
    "school",
    "/school",
    "terminal",
    "/terminal",
            "/quakes",
            "/bsky ",
            "/wayback ",
            "/npm ",
            "/space",
            "/flight ",
            "/neo",
            "/dns ",
            "/barcode ",
    "Open Gemini", 
    "Play Blinding Lights",
    "Mars Rover",
    "Veritasium",
    "Timer 5m",
    "Stopwatch",
    "Repo facebook/react",
    "Convert 100 USD to EUR",
    "QR https://vaii-two.vercel.app",
    "Tickets Superman",
    "Stream Inception",
    "Reserve steak Orlando",
    "Order pizza",
    "ISS",
    "Sunset Tokyo",
    "Zip 90210",
    "Duck",
    "University Harvard",
    "Space",
    "Advice",
    "Age Logan",
    "Define serendipity",
    "Dog", 
    "Cat", 
    "Country Japan", 
    "Country Canada", 
    "Drink Margarita", 
    "My IP",
    "Trivia", 
    "Free Games", 
    "Joke",
    "Song Bohemian Rhapsody", 
    "Pokemon Charizard", 
    "Anime Attack on Titan", 
    "Manga Berserk", 
    "Book The Hobbit",
    "Davenport, Florida", 
    "Florida, United States", 
    "Draw a neon cyberpunk switch console artwork"
];

window.initVaiiMap = function() {
    console.log("Maps system ready.");
};

// ==========================================
// 3. UTILS & RENDERERS
// ==========================================
function closeAllDrawers() {
    const drawers = [helpGuide, changelogDrawer, historyDrawer, prefsDrawer];
    drawers.forEach(d => { 
        if (d) d.style.display = "none";
    });
}

function applyVaiiTheme(theme) {
    const selectedTheme = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.vaiiTheme = selectedTheme;
    document.body.dataset.vaiiTheme = selectedTheme;
}

applyVaiiTheme(localStorage.getItem("vaii_theme") || "dark");

function renderMarkdown(text) {
    if (!text) return "";

    const formatInline = (value) => {
        let html = escapeHtml(String(value));
        html = html.replace(/`([^`]+)`/g, '<code style="background: #111; color: #c9d1d9; border: 1px solid #2d2d2d; border-radius: 4px; padding: 2px 6px; font-family: monospace; font-size: 0.88em;">$1</code>');
        html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color: #4da3ff; text-decoration: underline;">$1</a>');
        html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
        html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
        html = html.replace(/_(.+?)_/g, '<em>$1</em>');
        return html;
    };

    const renderTable = (rows) => {
        if (!Array.isArray(rows) || rows.length < 2) return "";
        const normalized = rows.map(row => row.map(cell => (cell || '').trim()));
        const colCount = Math.max(...normalized.map(row => row.length));
        const paddedRows = normalized.map(row => {
            const padded = [...row];
            while (padded.length < colCount) padded.push('');
            return padded.slice(0, colCount);
        });

        const [header, ...bodyRows] = paddedRows;
        const headerHtml = header.map(cell => `<th style="padding: 8px 10px; border: 1px solid #2d2d2d; background: #1d1d1d; color: #f0f0f0; text-align: left; font-weight: 700;">${formatInline(cell)}</th>`).join('');
        const bodyHtml = bodyRows.map(row => `
            <tr>
                ${row.map(cell => `<td style="padding: 8px 10px; border: 1px solid #2d2d2d; color: #d7d7d7;">${formatInline(cell)}</td>`).join('')}
            </tr>
        `).join('');

        return `
            <table style="width: 100%; border-collapse: collapse; margin: 10px 0; background: #121212; border: 1px solid #2d2d2d; border-radius: 8px; overflow: hidden;">
                <thead>
                    <tr>${headerHtml}</tr>
                </thead>
                <tbody>${bodyHtml}</tbody>
            </table>
        `;
    };

    const isTableLine = (line) => typeof line === 'string' && line.includes('|');
    const isSeparatorLine = (line) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line || '');

    const lines = String(text).replace(/\r\n/g, '\n').split('\n');
    const output = [];
    let index = 0;

    while (index < lines.length) {
        const line = lines[index].trim();

        if (!line) {
            index += 1;
            continue;
        }

        if (isTableLine(line) && index + 1 < lines.length && isSeparatorLine(lines[index + 1])) {
            const rows = [line];
            index += 2;
            while (index < lines.length && isTableLine(lines[index].trim())) {
                rows.push(lines[index].trim());
                index += 1;
            }
            const tableRows = rows.map(row => row.split('|').map(cell => cell.trim()).filter((cell, cellIndex, arr) => {
                if (cellIndex === 0 && arr.length > 1 && row.startsWith('|')) return false;
                if (cellIndex === arr.length - 1 && arr.length > 1 && row.endsWith('|')) return false;
                return cell !== '' || arr.length === 1;
            }));
            const tableHtml = renderTable(tableRows);
            if (tableHtml) {
                output.push(tableHtml);
                continue;
            }
        }

        const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
        if (headingMatch) {
            const level = Math.min(headingMatch[1].length, 6);
            output.push(`<h${level} style="margin: 16px 0 10px; color: #f0f0f0; font-size: ${Math.max(1.1, 1.8 - (level - 1) * 0.15).toFixed(2)}rem; font-weight: 700; line-height: 1.2;">${formatInline(headingMatch[2])}</h${level}>`);
            index += 1;
            continue;
        }

        const listLines = [];
        while (index < lines.length) {
            const current = lines[index].trim();
            if (!current) break;
            if (!/^(?:[-*]|\d+\.)\s+/.test(current)) break;
            listLines.push(current.replace(/^(?:[-*]|\d+\.)\s+/, ''));
            index += 1;
        }

        if (listLines.length) {
            output.push(`<ul style="margin: 10px 0 10px 18px; padding-left: 18px; color: #e6e6e6; line-height: 1.7;">${listLines.map(item => `<li>${formatInline(item)}</li>`).join('')}</ul>`);
            continue;
        }

        const paragraphLines = [];
        while (index < lines.length) {
            const current = lines[index].trim();
            if (!current) break;
            if (/^(?:#{1,6}\s+|[-*]|\d+\.)\s+/.test(current) || isTableLine(current) && index + 1 < lines.length && isSeparatorLine(lines[index + 1])) break;
            paragraphLines.push(current);
            index += 1;
        }

        if (paragraphLines.length) {
            output.push(`<p style="margin: 8px 0; color: #eeeeee; line-height: 1.6;">${formatInline(paragraphLines.join(' '))}</p>`);
            continue;
        }

        index += 1;
    }

    return output.join('');
}

function stripHtml(html) {
    let tmp = document.createElement("DIV");
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || "";
}

function decodeHTMLEntities(text) {
    let textArea = document.createElement('textarea');
    textArea.innerHTML = text;
    return textArea.value;
}

function cleanWiktionaryDefinition(rawHtml) {
    if (!rawHtml) return "";
    let tmp = document.createElement("DIV");
    tmp.innerHTML = rawHtml;
    tmp.querySelectorAll('style, script, .mw-parser-output, .defdate').forEach(el => el.remove());
    let clean = tmp.textContent || tmp.innerText || "";
    clean = clean.replace(/\.[a-zA-Z0-9_-]+\s*\{[^}]*\}/g, '').trim();
    return clean;
}

function speakText(text) {
    if (!('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel(); 
    const utterance = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(utterance);
}

function playTimerChime() {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        [523.25, 659.25, 783.99, 1046.50].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.12);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(ctx.currentTime + i * 0.12);
            osc.stop(ctx.currentTime + i * 0.12 + 0.35);
        });
    } catch(e) {
        console.warn("AudioContext error:", e);
    }
}

function updateWelcomeMessageText() {
    if (!output) return;
    const selectedMode = document.querySelector('input[name="vaii-mode"]:checked')?.value;
    output.innerHTML = (selectedMode === "gemini") ? welcomeGeminiText : welcomeVaiiText;
    if (ttsBtn) ttsBtn.style.display = 'none';
}

async function refreshGeminiModelOptions() {
    if (!geminiModelSelect || !geminiModelStatus) return;

    const refreshId = ++geminiModelRefreshId;
    const previouslySelectedModel = localStorage.getItem(GEMINI_MODEL_USER_SELECTED_KEY) === "true"
        ? geminiModelSelect.value || localStorage.getItem(GEMINI_MODEL_STORAGE_KEY)
        : null;
    geminiModelSelect.disabled = true;
    geminiModelStatus.textContent = "Loading available models...";

    try {
        const models = await fetchAvailableGeminiModels(getActiveGeminiKey());
        if (refreshId !== geminiModelRefreshId) return;

        availableGeminiModels = models;
        geminiModelSelect.replaceChildren();
        if (models.length === 0) {
            geminiModelSelect.add(new Option("No eligible models available", ""));
            geminiModelStatus.textContent = "No Gemini or Gemma models supporting chat were returned for this API key.";
            return;
        }

        geminiModelSelect.add(new Option("Choose a model", ""));
        models.forEach(model => {
            geminiModelSelect.add(new Option(model.name, model.id));
        });

        const selectedModel = models.find(model => model.id === previouslySelectedModel)
            || models.find(model => !/^gemma/i.test(model.id));
        geminiModelSelect.value = selectedModel?.id || "";
        geminiModelSelect.disabled = false;
        geminiModelStatus.textContent = `${models.length} eligible model${models.length === 1 ? "" : "s"} available`;
    } catch (err) {
        if (refreshId !== geminiModelRefreshId) return;
        availableGeminiModels = [];
        geminiModelSelect.replaceChildren(new Option("Could not load models", ""));
        geminiModelStatus.textContent = `Could not load models: ${err.message}`;
        console.error("Could not load Gemini models:", err);
    }
}

function getSavedSessions() {
    try {
        return JSON.parse(localStorage.getItem('vaii_chat_sessions')) || [];
    } catch (e) {
        return [];
    }
}

function saveSessionsToDisk(sessions) {
    localStorage.setItem('vaii_chat_sessions', JSON.stringify(sessions));
}

function saveCurrentSessionState(customGeneratedTitle = null) {
    if (chatHistory.length < 2) return;
    let sessions = getSavedSessions();
    let currentSession = sessions.find(s => s.id === currentSessionId);
    
    if (!currentSessionId) {
        currentSessionId = 'session_' + Date.now();
        let fallbackTitle = "Gemini Chat Thread";
        const firstUserMessage = chatHistory.find(msg => msg.role === 'user');
        if (firstUserMessage?.parts[0]?.text) {
            fallbackTitle = firstUserMessage.parts[0].text.substring(0, 25) + "...";
        }
        currentSession = { 
            id: currentSessionId, 
            title: customGeneratedTitle || fallbackTitle, 
            history: chatHistory 
        };
        sessions.unshift(currentSession);
    } else if (currentSession) {
        currentSession.history = chatHistory;
        if (customGeneratedTitle) {
            currentSession.title = customGeneratedTitle;
        }
    }
    saveSessionsToDisk(sessions);
    renderHistoryListItems();
}

function renderHistoryListItems() {
    if (!historyList) return;
    historyList.innerHTML = "";
    let sessions = getSavedSessions();
    
    if (sessions.length === 0) {
        historyList.innerHTML = `<div style="color: #666; font-size: 0.8rem; font-style: italic; text-align: center; padding: 8px 0;">No saved conversational tracks.</div>`;
        return;
    }
    
    sessions.forEach(session => {
        const row = document.createElement('div');
        row.style = "display: flex; justify-content: space-between; align-items: center; background: #1a1a1a; border: 1px solid #2d2d2d; padding: 8px 12px; border-radius: 6px; cursor: pointer; transition: background 0.15s ease; margin-bottom: 4px;";
        row.onmouseenter = () => row.style.background = "#222";
        row.onmouseleave = () => row.style.background = "#1a1a1a";
        
        const textWrapper = document.createElement('span');
        textWrapper.innerText = session.title;
        textWrapper.style = "flex: 1; font-size: 0.82rem; color: #ddd; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; margin-right: 8px;";
        
        textWrapper.addEventListener('click', () => {
            currentSessionId = session.id;
            chatHistory = session.history;
            renderFullChatLogBubble();
            const modeToggleInput = document.querySelector('input[name="vaii-mode"][value="gemini"]');
            if (modeToggleInput) modeToggleInput.checked = true;
            if (historyDrawer) historyDrawer.style.display = "none";
            if (historyToggle) historyToggle.innerText = "📜";
        });
        
        const deleteButton = document.createElement('button');
        deleteButton.innerText = "🗑️";
        deleteButton.style = "background: none; border: none; color: #dc3545; cursor: pointer; padding: 2px 6px; font-size: 0.85rem; transition: opacity 0.15s;";
        deleteButton.addEventListener('click', (e) => {
            e.stopPropagation();
            let updatedList = getSavedSessions().filter(s => s.id !== session.id);
            saveSessionsToDisk(updatedList);
            if (currentSessionId === session.id) {
                initializeFreshChatSession();
            }
            renderHistoryListItems();
        });
        
        row.appendChild(textWrapper);
        row.appendChild(deleteButton);
        historyList.appendChild(row);
    });
}

function initializeFreshChatSession() {
    currentSessionId = null;
    chatHistory = [];
    updateWelcomeMessageText(); 
}

function renderFullChatLogBubble() {
    if (!output) return;
    output.innerHTML = "";
    
    let dialogueItems = chatHistory.filter(msg => {
        let textStr = msg.parts[0].text;
        return !textStr.includes("proprietary features belong exclusively") && !textStr.includes("System connection established");
    });
    
    if (dialogueItems.length === 0) {
        output.innerHTML = welcomeGeminiText;
        if (ttsBtn) ttsBtn.style.display = 'none';
        return;
    }
    
    if (ttsBtn) ttsBtn.style.display = 'flex';
    
    dialogueItems.forEach(msg => {
        const isUserTurn = (msg.role === 'user');
        const bubble = document.createElement('div');
        bubble.style = isUserTurn 
            ? "background: #2a2a2a; padding: 10px 14px; border-radius: 8px; border-left: 3px solid #28a745; text-align: left; margin-bottom: 10px;"
            : "background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #6f42c1; text-align: left; margin-bottom: 10px;";
            
        let footerMetadataLabel = (!isUserTurn && msg.activeModelName) 
            ? `<div style="font-size: 0.68rem; color: #555; border-top: 1px solid #222; margin-top: 8px; padding-top: 4px; font-style: italic;">Running on this model: "${msg.activeModelName}"</div>` 
            : "";

        bubble.innerHTML = `
            <div style="font-size: 0.72rem; color: #888; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">
                ${isUserTurn ? '👤 You' : '✨ Gemini Ecosystem'}
            </div>
            <div style="color: #eee; font-size: 0.95rem; line-height: 1.5;">${renderMarkdown(msg.parts[0].text)}</div>
            ${footerMetadataLabel}
        `;
        output.appendChild(bubble);
    });
    output.scrollTop = output.scrollHeight;
}

function updateDatalist(cities = [], wikiTitles = [], wikitubiaTitles = [], combinedSuggestions = [], addressPlaces = []) {
    if (!datalist) return;
    datalist.innerHTML = "";
    
    combinedSuggestions.forEach(item => {
        const option = document.createElement('option');
        option.value = item;
        datalist.appendChild(option);
    });

    addressPlaces.forEach(location => {
        const option = document.createElement('option');
        option.value = location.label;
        option.setAttribute('data-lat', location.latitude);
        option.setAttribute('data-lon', location.longitude);
        option.setAttribute('data-tz', 'auto');
        datalist.appendChild(option);
    });

    defaultAssistantSuggestions.forEach(item => {
        const option = document.createElement('option');
        option.value = item;
        datalist.appendChild(option);
    });

    wikiTitles.forEach(title => {
        const option = document.createElement('option');
        option.value = title;
        datalist.appendChild(option);
    });

    wikitubiaTitles.forEach(title => {
        const option = document.createElement('option');
        option.value = title;
        datalist.appendChild(option);
    });

    cities.forEach(location => {
        const option = document.createElement('option');
        let parts = [];
        if (location.name) parts.push(location.name);
        if (location.admin1 && !parts.includes(location.admin1)) parts.push(location.admin1);
        if (location.country && !parts.includes(location.country)) parts.push(location.country);

        option.value = parts.join(', ');
        option.setAttribute('data-lat', location.latitude);
        option.setAttribute('data-lon', location.longitude);
        option.setAttribute('data-tz', location.timezone || 'UTC');
        datalist.appendChild(option);
    });
}

function handleVaiiDataOutput(rawTextContent, defaultHtmlOutput, runMapCallback = null) {
    if (!output) return;
    clearActiveWidget();
    telemetryGeneration++;
    output.setAttribute('data-spoken', rawTextContent || "");
    output.innerHTML = defaultHtmlOutput;
    
    if (runMapCallback) runMapCallback();
    if (ttsBtn) ttsBtn.style.display = 'flex';
    
    if (autoSpeak) {
        let spokenData = rawTextContent || stripHtml(defaultHtmlOutput)
            .replace(/[\u{1F000}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
            .replace(/Assistant:|👤 You|✨ Gemini Ecosystem/gi, '')
            .trim();
        speakText(spokenData);
        autoSpeak = false; 
    }
}

function showAuthError(err) {
    console.error("Firebase Auth Exception:", err); 
    if (authError) {
        let errorText = "Authentication failed. Please try again.";
        if (typeof err === "string") {
            errorText = err;
        } else if (err && err.message) {
            errorText = err.message;
        }
        
        authError.innerText = errorText.replace("Firebase: ", "").replace(" (auth/invalid-credential).", ".");
        authError.style.display = "block";
    }
}

function clearActiveImage() {
    activeImageBase64 = null;
    activeImageMimeType = null;
    if (imageFileInput) imageFileInput.value = "";
    if (imagePreviewThumbnail) imagePreviewThumbnail.src = "";
    if (imagePreviewContainer) imagePreviewContainer.style.display = "none";
    if (cameraTriggerBtn) cameraTriggerBtn.classList.remove('active');
}

function renderNotesManager() {
    let notes = JSON.parse(localStorage.getItem('vaii_notes') || '[]');
    if (notes.length === 0) {
        handleVaiiDataOutput("No notes saved. Use the note command to add one.", `<div style="background: #1a1a1a; padding: 14px; border-left: 3px solid #ffc107; text-align: left; border-radius: 8px;">📝 No notes saved. Use <code>note: [text]</code> to add one.</div>`);
        return;
    }
    
    let html = `
        <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ffc107; text-align: left;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                <span style="font-weight: bold; font-size: 1.1rem; color: #fff;">📝 My Notes & Tasks</span>
                <button id="clear-all-notes-btn" style="background: #dc3545; color: #fff; border: none; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold; cursor: pointer;">Clear All</button>
            </div>
            <div style="display: flex; flex-direction: column; gap: 8px;" id="notes-container"></div>
        </div>
    `;
    
    handleVaiiDataOutput("Here are your saved notes.", html, () => {
        const container = document.getElementById('notes-container');
        notes.forEach((note, index) => {
            const div = document.createElement('div');
            div.style = "display: flex; justify-content: space-between; align-items: center; background: #252525; padding: 8px 12px; border-radius: 6px;";
            div.innerHTML = `<span style="font-size: 0.9rem; color: #eee;">${note}</span> <button data-index="${index}" class="delete-note-btn" style="background:none; border:none; color:#dc3545; cursor:pointer; font-weight:bold; font-size:0.95rem; padding: 0 4px;" title="Delete note">✕</button>`;
            container.appendChild(div);
        });

        document.querySelectorAll('.delete-note-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                let idx = parseInt(e.target.getAttribute('data-index'), 10);
                notes.splice(idx, 1);
                localStorage.setItem('vaii_notes', JSON.stringify(notes));
                renderNotesManager();
            });
        });

        document.getElementById('clear-all-notes-btn')?.addEventListener('click', () => {
            localStorage.removeItem('vaii_notes');
            renderNotesManager();
        });
    });
}

function resolveAndRenderLocation(locationQuery, greetingHTML = "") {
    const cleanLocation = locationQuery.trim();
    if (!cleanLocation) {
        if (output) output.innerText = "Please specify a location.";
        return;
    }

    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Locating and fetching telemetry for "${cleanLocation}"...</div>`;

    fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanLocation)}&count=1&language=en&format=json`)
        .then(res => res.json())
        .then(data => {
            if (!data.results || data.results.length === 0) {
                return handleVaiiDataOutput(`Could not find location "${cleanLocation}".`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No location records found matching "${cleanLocation}".</div>`);
            }

            const match = data.results[0];
            let formattedName = match.name;
            if (match.admin1 && match.admin1 !== match.name) formattedName += `, ${match.admin1}`;
            if (match.country) formattedName += ` (${match.country})`;

            renderUnifiedLocationCard(match.latitude, match.longitude, match.timezone || 'auto', formattedName, greetingHTML);
        })
        .catch(err => {
            console.error("Geocoding failed:", err);
            handleVaiiDataOutput("Geocoding network error.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Failed to geocode location. Network error.</div>`);
        });
}

function renderUnifiedLocationCard(lat, lon, timezone, placeName, greetingHTML = "") {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Loading telemetry for ${escapeHtml(placeName)}...</div>`;

    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=sunrise,sunset&timezone=${encodeURIComponent(timezone || 'auto')}&temperature_unit=fahrenheit&wind_speed_unit=mph`;

    fetch(weatherUrl)
        .then(res => res.json())
        .then(data => {
            const current = data.current || {};
            const daily = data.daily || {};
            const tz = data.timezone || timezone || "UTC";

            const temp = Math.round(current.temperature_2m ?? 0);
            const feelsLike = Math.round(current.apparent_temperature ?? temp);
            const humidity = current.relative_humidity_2m ?? "--";
            const windSpeed = Math.round(current.wind_speed_10m ?? 0);
            const wCode = current.weather_code ?? 0;
            const weatherInfo = WMO_WEATHER_CODES[wCode] || { desc: "Clear", icon: "☀️" };

            let localTimeStr = "--:--";
            try {
                localTimeStr = new Intl.DateTimeFormat('en-US', {
                    timeZone: tz,
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true
                }).format(new Date());
            } catch (e) {
                localTimeStr = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
            }

            const formatSolarTime = (isoString) => {
                if (!isoString) return "--:--";
                const parts = isoString.split('T')[1]?.split(':');
                if (!parts) return "--:--";
                let hours = parseInt(parts[0], 10);
                const minutes = parts[1];
                const ampm = hours >= 12 ? 'PM' : 'AM';
                hours = hours % 12 || 12;
                return `${hours}:${minutes} ${ampm}`;
            };

            const sunriseTime = formatSolarTime(daily.sunrise?.[0]);
            const sunsetTime = formatSolarTime(daily.sunset?.[0]);

            const cardHTML = `
                ${greetingHTML}
                <div style="background: #1a1a1a; padding: 18px; border-radius: 12px; border-left: 4px solid #00bcd4; text-align: left; margin-bottom: 12px; box-shadow: 0 4px 14px rgba(0,0,0,0.35);">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; border-bottom: 1px solid #2a2a2a; padding-bottom: 10px;">
                        <div>
                            <div style="font-size: 0.72rem; color: #00bcd4; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">📍 Unified Location Telemetry</div>
                            <div style="font-size: 1.25rem; font-weight: bold; color: #fff; margin-top: 2px;">${escapeHtml(placeName)}</div>
                            <div style="font-size: 0.78rem; color: #777;">Timezone: ${tz} (${parseFloat(lat).toFixed(2)}°, ${parseFloat(lon).toFixed(2)}°)</div>
                        </div>
                        <div style="text-align: right;">
                            <div style="font-size: 0.7rem; color: #888; text-transform: uppercase; font-weight: bold;">Local Time</div>
                            <div style="font-size: 1.25rem; font-weight: bold; color: #00e676;">🕒 ${localTimeStr}</div>
                        </div>
                    </div>

                    <div style="display: flex; justify-content: space-between; align-items: center; background: #222; padding: 12px; border-radius: 8px; margin-bottom: 10px;">
                        <div style="display: flex; align-items: center; gap: 12px;">
                            <span style="font-size: 2.2rem; line-height: 1;">${weatherInfo.icon}</span>
                            <div>
                                <div style="font-size: 1.6rem; font-weight: bold; color: #fff; line-height: 1.1;">${temp}°F</div>
                                <div style="font-size: 0.85rem; color: #aaa;">${weatherInfo.desc}</div>
                            </div>
                        </div>
                        <div style="text-align: right; font-size: 0.82rem; color: #bbb; line-height: 1.4;">
                            <div>Feels like: <strong>${feelsLike}°F</strong></div>
                            <div>Humidity: <strong>${humidity}%</strong></div>
                            <div>Wind: <strong>${windSpeed} mph</strong></div>
                        </div>
                    </div>

                    <div style="grid-template-columns: 1fr 1fr; display: grid; gap: 10px; margin-bottom: 12px;">
                        <div style="background: #252525; padding: 10px 12px; border-radius: 8px; display: flex; align-items: center; gap: 10px;">
                            <span style="font-size: 1.4rem;">🌅</span>
                            <div>
                                <div style="font-size: 0.72rem; color: #aaa; text-transform: uppercase; font-weight: bold;">Sunrise</div>
                                <div style="font-size: 0.95rem; font-weight: bold; color: #ffeb3b;">${sunriseTime}</div>
                            </div>
                        </div>
                        <div style="background: #252525; padding: 10px 12px; border-radius: 8px; display: flex; align-items: center; gap: 10px;">
                            <span style="font-size: 1.4rem;">🌇</span>
                            <div>
                                <div style="font-size: 0.72rem; color: #aaa; text-transform: uppercase; font-weight: bold;">Sunset</div>
                                <div style="font-size: 0.95rem; font-weight: bold; color: #ff9800;">${sunsetTime}</div>
                            </div>
                        </div>
                    </div>

                    <div style="font-size: 0.72rem; color: #888; text-transform: uppercase; font-weight: bold; margin-bottom: 6px;">🗺️ Interactive Map</div>
                    <div id="vaii-location-map-canvas" style="width: 100%; height: 210px; border-radius: 8px; background: #252525; border: 1px solid #333; overflow: hidden;"></div>
                    <div id="vaii-weather-radar-stream" style="margin-top: 12px; border-radius: 8px; overflow: hidden; border: 1px solid #333; background: #111;"></div>
                </div>
            `;

            const spokenSummary = `It is currently ${localTimeStr} in ${placeName}. The temperature is ${temp} degrees Fahrenheit with ${weatherInfo.desc}. Sunrise is at ${sunriseTime} and sunset is at ${sunsetTime}.`;

            handleVaiiDataOutput(spokenSummary, cardHTML, () => {
                const mapCanvas = document.getElementById('vaii-location-map-canvas');
                if (!mapCanvas) return;
            const parsedLat = parseFloat(lat);
            const parsedLon = parseFloat(lon);
            const delta = 0.04;
            const bbox = `${parsedLon - delta}%2C${parsedLat - (delta * 0.6)}%2C${parsedLon + delta}%2C${parsedLat + (delta * 0.6)}`;
            const osmSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${parsedLat}%2C${parsedLon}`;
                    mapCanvas.innerHTML = `<iframe width="100%" height="100%" frameborder="0" style="border:0; border-radius: 8px;" src="${osmSrc}"></iframe>`;

                    const camBox = document.getElementById("vaii-weather-radar-stream");
                    if (camBox) {
                        const radarUrl = new URL("https://embed.windy.com/embed2.html");
                        const radarParams = {
                            lat: parsedLat,
                            lon: parsedLon,
                            detailLat: parsedLat,
                            detailLon: parsedLon,
                            width: 650,
                            height: 320,
                            zoom: 6,
                            level: "surface",
                            overlay: "radar",
                            product: "ecmwf",
                            type: "map",
                            location: "coordinates",
                            calendar: "now",
                            metricWind: "default",
                            metricTemp: "default"
                        };
                        Object.entries(radarParams).forEach(([key, value]) => {
                            radarUrl.searchParams.set(key, String(value));
                        });

                        camBox.innerHTML = `
                            <div style="padding: 7px 10px; font-size: 0.75rem; color: #4da3ff; font-weight: bold; background: #1a1a1a; border-bottom: 1px solid #2a2a2a;">
                                🌦️ Live Weather Radar for ${escapeHtml(placeName)}
                            </div>
                            <iframe
                                src="${radarUrl.toString()}"
                                title="Interactive live weather radar for ${escapeHtml(placeName)}"
                                width="100%"
                                height="320"
                                frameborder="0"
                                style="display: block; border: none; width: 100%; background: #000;"
                                allowfullscreen
                                loading="lazy"></iframe>
                        `;
                    }
            });
        });
}

function fetchLiveStreamPlayer(songQuery) {
    const cleanTrack = songQuery.trim();
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Loading stream matrices for "${cleanTrack}"...</div>`;

    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanTrack)}&entity=song&limit=10`)
        .then(res => res.json())
        .then(data => {
            const results = Array.isArray(data.results) ? data.results : [];
            const track = results.find(result =>
                typeof result.previewUrl === "string" && result.previewUrl.trim()
            ) || results[0];
            const title = track ? track.trackName : cleanTrack;
            const artist = track ? track.artistName : "Various Artists";
            const artwork = track?.artworkUrl100 || "";
            const encTrack = encodeURIComponent(`${title} ${artist}`);

            const ytMusicUrl = `https://music.youtube.com/search?q=${encTrack}`;
            const spotifySearchUrl = `https://open.spotify.com/search/${encTrack}`;

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #1db954; text-align: left;">
                    <div style="display: flex; gap: 14px; align-items: center; margin-bottom: 12px;">
                        ${artwork ? `<img src="${artwork}" style="width: 70px; height: 70px; border-radius: 8px; object-fit: cover; border: 1px solid #333;">` : '<div style="font-size: 2.2rem;">🎵</div>'}
                        <div style="flex: 1;">
                            <div style="font-size: 0.72rem; color: #1db954; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">🎧 Live Music Streaming Hub</div>
                            <div style="font-size: 1.2rem; font-weight: bold; color: #fff;">${title}</div>
                            <div style="color: #aaa; font-size: 0.85rem;">${artist}</div>
                        </div>
                    </div>

                    ${track?.previewUrl ? `
                        <div style="margin-bottom: 12px; background: #252525; padding: 8px 10px; border-radius: 6px;">
                            <span style="font-size: 0.72rem; color: #888; text-transform: uppercase; font-weight: bold; display: block; margin-bottom: 4px;">Instant 30s Audio Stream:</span>
                            <audio controls style="width: 100%; height: 34px;" src="${track.previewUrl}"></audio>
                        </div>
                    ` : ''}

                    <div style="font-size: 0.72rem; color: #888; text-transform: uppercase; font-weight: bold; margin-bottom: 8px;">Direct Player Launchers:</div>
                    <div style="display: flex; flex-direction: column; gap: 6px;">
                        <a href="${spotifySearchUrl}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #1db954; border-radius: 6px; padding: 8px 12px; color: #000; text-decoration: none; font-weight: bold; font-size: 0.85rem;">
                            <span>🟢 Play full track on Spotify</span><span>➔</span>
                        </a>
                        <a href="${ytMusicUrl}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #ff0000; border-radius: 6px; padding: 8px 12px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.85rem;">
                            <span>▶️ Play on YouTube Music</span><span>➔</span>
                        </a>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`Streaming player loaded for ${title} by ${artist}.`, html);
        })
        .catch(() => {
            const encTrack = encodeURIComponent(cleanTrack);
            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #1db954; text-align: left;">
                    <div style="font-size: 1.15rem; font-weight: bold; color: #fff; margin-bottom: 10px;">🎵 Stream "${cleanTrack}"</div>
                    <div style="display: flex; flex-direction: column; gap: 6px;">
                        <a href="https://open.spotify.com/search/${encTrack}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #1db954; border-radius: 6px; padding: 8px 12px; color: #000; text-decoration: none; font-weight: bold; font-size: 0.85rem;">
                            <span>🟢 Search Spotify</span><span>➔</span>
                        </a>
                        <a href="https://music.youtube.com/search?q=${encTrack}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #ff0000; border-radius: 6px; padding: 8px 12px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.85rem;">
                            <span>▶️ Search YouTube Music</span><span>➔</span>
                        </a>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`Loaded streaming options for ${cleanTrack}.`, html);
        });
}

function fetchMarsRoverTelemetry(roverName = "curiosity") {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Downloading NASA Mars Rover telemetry...</div>`;
    
    const cleanRoverInput = (roverName || "").toLowerCase();
    const isPerseverance = cleanRoverInput.includes("perseverance") || cleanRoverInput.includes("percy");
    const isOpportunity = cleanRoverInput.includes("opportunity") || cleanRoverInput.includes("oppy");
    const isSpirit = cleanRoverInput.includes("spirit");
    
    let targetRover = "curiosity";
    if (isPerseverance) targetRover = "perseverance";
    else if (isOpportunity) targetRover = "opportunity";
    else if (isSpirit) targetRover = "spirit";

    const ROVER_SPECS = {
        curiosity: {
            name: "Curiosity (MSL)",
            landingDateStr: "2012-08-06T05:17:57Z",
            launchDateStr: "2011-11-26",
            landingDateDisplay: "August 6, 2012",
            landingSite: "Gale Crater",
            cameraName: "Mast Camera (Mastcam)",
            status: "OPERATIONAL",
            statusColor: "#00e676",
            surfacePhotos: [
                "https://mars.nasa.gov/msl-raw-images/msss/01000/mcam/1000ML0044631300305227E03_DXXX.jpg",
                "https://mars.nasa.gov/msl-raw-images/msss/01000/mcam/1000MR0044631290503689E01_DXXX.jpg"
            ]
        },
        perseverance: {
            name: "Perseverance (Mars 2020)",
            landingDateStr: "2021-02-18T20:55:00Z",
            launchDateStr: "2020-07-30",
            landingDateDisplay: "February 18, 2021",
            landingSite: "Jezero Crater",
            cameraName: "Mastcam-Z Color Camera",
            status: "OPERATIONAL",
            statusColor: "#00e676",
            surfacePhotos: [
                "https://mars.nasa.gov/mars2020-raw-images/pub/ods/surface/sol/00003/ids/edr/browse/fcam/FLF_0003_0667087612_828ECM_N0010052AUT_04096_00_285J01_1200.jpg",
                "https://mars.nasa.gov/mars2020-raw-images/pub/ods/surface/sol/00000/ids/edr/browse/fcam/FLF_0000_0666952864_899ECM_N0010052AUT_04096_00_285J01_1200.jpg"
            ]
        },
        opportunity: {
            name: "Opportunity (MER-B)",
            landingDateStr: "2004-01-25T05:05:00Z",
            launchDateStr: "2003-07-07",
            landingDateDisplay: "January 25, 2004",
            landingSite: "Meridiani Planum",
            cameraName: "Panoramic Camera (Pancam)",
            status: "COMPLETE",
            statusColor: "#aaa",
            surfacePhotos: [
                "https://mars.nasa.gov/mer/gallery/all/1/p/5111/1P582046467EFFB2FCP2415L7M1-BR.JPG"
            ]
        },
        spirit: {
            name: "Spirit (MER-A)",
            landingDateStr: "2004-01-04T04:35:00Z",
            launchDateStr: "2003-06-10",
            landingDateDisplay: "January 4, 2004",
            landingSite: "Gusev Crater",
            cameraName: "Panoramic Camera (Pancam)",
            status: "COMPLETE",
            statusColor: "#aaa",
            surfacePhotos: [
                "https://mars.nasa.gov/mer/gallery/all/2/p/2208/2P322476535EFFB157P2440L7M1-BR.JPG"
            ]
        }
    };

    const currentSpec = ROVER_SPECS[targetRover];

    const nowMs = Date.now();
    const landingMs = new Date(currentSpec.landingDateStr).getTime();
    const elapsedSeconds = Math.max(0, (nowMs - landingMs) / 1000);
    const calculatedSol = (currentSpec.status === "OPERATIONAL") 
        ? Math.floor(elapsedSeconds / 88775.244) 
        : (targetRover === "opportunity" ? 5111 : 2210);
    const currentEarthDate = new Date().toISOString().split("T")[0];

    const formatPhotoUrl = (url) => {
        if (!url) return currentSpec.surfacePhotos[0];
        return url.replace(/^http:\/\//i, "https://");
    };

    const renderCard = (photoUrl, cameraLabel, solNumber, earthDate) => {
        const safeImg = formatPhotoUrl(photoUrl);
        const fallbackImg = currentSpec.surfacePhotos[0];
        const cardId = "mars-photo-" + Math.floor(Math.random() * 100000);

        const html = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ff5722; text-align: left;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <div style="font-size: 0.72rem; color: #ff5722; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">🔴 NASA Mars Surface Telemetry</div>
                    <span style="background: #252525; border: 1px solid #333; color: ${currentSpec.statusColor}; font-size: 0.7rem; font-weight: bold; padding: 2px 6px; border-radius: 4px;">${currentSpec.status}</span>
                </div>
                <div style="font-size: 1.25rem; font-weight: bold; color: #fff; margin-bottom: 2px;">Rover: ${currentSpec.name}</div>
                <div style="font-size: 0.78rem; color: #aaa; margin-bottom: 4px;">📍 Landing Site: <strong>${currentSpec.landingSite}</strong></div>
                <div style="font-size: 0.78rem; color: #ff9800; margin-bottom: 10px;">📷 Camera: <strong>${cameraLabel || currentSpec.cameraName}</strong></div>

                <div style="width: 100%; height: 260px; background: #252525; border-radius: 8px; overflow: hidden; border: 1px solid #333; display: flex; align-items: center; justify-content: center;">
                    <img 
                        id="${cardId}"
                        src="${safeImg}" 
                        referrerpolicy="no-referrer"
                        style="width: 100%; height: 100%; object-fit: cover; display: block;" 
                        alt="Mars Surface Panorama"
                    >
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; border-top: 1px solid #2a2a2a; padding-top: 10px; margin-top: 10px; font-size: 0.82rem; color: #ccc;">
                    <div><strong>📅 Earth Date:</strong> ${earthDate}</div>
                    <div><strong>☀️ Mission Sol:</strong> Sol ${solNumber}</div>
                    <div><strong>🚀 Launch:</strong> ${currentSpec.launchDateStr}</div>
                    <div><strong>🛬 Landing:</strong> ${currentSpec.landingDateDisplay}</div>
                </div>

                <a href="https://mars.nasa.gov" target="_blank" style="display: inline-block; margin-top: 10px; color: #ff9800; text-decoration: none; font-size: 0.8rem; font-weight: bold;">Explore NASA Mars Missions ↗</a>
            </div>
        `;

        handleVaiiDataOutput(`Mars Rover ${currentSpec.name} telemetry on Sol ${solNumber} at ${currentSpec.landingSite}.`, html, () => {
            const imgElement = document.getElementById(cardId);
            if (imgElement) {
                imgElement.addEventListener('error', () => {
                    if (imgElement.src !== fallbackImg) {
                        imgElement.src = fallbackImg;
                    }
                });
            }
        });
    };

    const primaryUrl = `https://api.nasa.gov/mars-photos/api/v1/rovers/${targetRover}/latest_photos?api_key=DEMO_KEY`;

    fetch(primaryUrl)
        .then(res => {
            if (!res.ok) throw new Error(`HTTP error ${res.status}`);
            return res.json();
        })
        .then(data => {
            if (data.latest_photos && data.latest_photos.length > 0) {
                const photo = data.latest_photos[0];
                const camLabel = photo.camera?.full_name || photo.camera?.name || currentSpec.cameraName;
                renderCard(photo.img_src, camLabel, photo.sol || calculatedSol, photo.earth_date || currentEarthDate);
            } else {
                throw new Error("Empty photos array");
            }
        })
        .catch(() => {
            const fallbackPhoto = currentSpec.surfacePhotos[Math.floor(Math.random() * currentSpec.surfacePhotos.length)];
            renderCard(fallbackPhoto, currentSpec.cameraName, calculatedSol, currentEarthDate);
        });
}

function renderTimerStopwatchCard(rawQuery) {
    if (activeTimerInterval) clearInterval(activeTimerInterval);
    const clean = rawQuery.toLowerCase().trim();
    const isStopwatch = clean.includes("stopwatch") || clean === "sw";

    let totalSeconds = 0;
    if (!isStopwatch) {
        const match = clean.match(/(?:timer\s+)?(?:(\d+)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?\s*(?:(\d+)\s*s(?:ec(?:onds?)?)?)?/i);
        const hours = parseInt(match?.[1] || 0, 10);
        const mins = parseInt(match?.[2] || 0, 10);
        const secs = parseInt(match?.[3] || 0, 10);
        totalSeconds = (hours * 3600) + (mins * 60) + secs;
        if (totalSeconds === 0) totalSeconds = 300; 
    }

    const formatDisplay = (sec) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        if (h > 0) return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    };

    let remaining = isStopwatch ? 0 : totalSeconds;
    const initialTime = totalSeconds;

    const html = `
        <div style="background: #1a1a1a; padding: 18px; border-radius: 12px; border-left: 4px solid #ff9800; text-align: center;">
            <div style="font-size: 0.72rem; color: #ff9800; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px; text-align: left; margin-bottom: 8px;">
                ⏱️ ${isStopwatch ? 'Interactive Stopwatch' : 'Active Countdown Timer'}
            </div>
            
            <div id="vaii-timer-display" style="font-size: 3.2rem; font-weight: 800; font-family: monospace; color: #fff; margin-top: 10px; margin-bottom: 10px;">
                ${formatDisplay(remaining)}
            </div>

            <div id="vaii-timer-status" style="font-size: 0.85rem; color: #aaa; margin-bottom: 14px;">
                ${isStopwatch ? 'Stopwatch running...' : `Timer set for ${formatDisplay(initialTime)}`}
            </div>

            <div style="display: flex; gap: 8px; justify-content: center;">
                <button id="vaii-timer-pause-btn" style="flex: 1; background: #333; color: #fff; border: 1px solid #555; padding: 10px; border-radius: 6px; font-weight: bold; cursor: pointer;">Pause</button>
                <button id="vaii-timer-reset-btn" style="flex: 1; background: #dc3545; color: #fff; border: none; padding: 10px; border-radius: 6px; font-weight: bold; cursor: pointer;">Reset</button>
            </div>
        </div>
    `;

    handleVaiiDataOutput(isStopwatch ? "Stopwatch started." : `Timer started for ${formatDisplay(initialTime)}.`, html, () => {
        const display = document.getElementById('vaii-timer-display');
        const status = document.getElementById('vaii-timer-status');
        const pauseBtn = document.getElementById('vaii-timer-pause-btn');
        const resetBtn = document.getElementById('vaii-timer-reset-btn');
        let isPaused = false;

        activeTimerInterval = setInterval(() => {
            if (isPaused) return;

            if (isStopwatch) {
                remaining++;
                if (display) display.innerText = formatDisplay(remaining);
            } else {
                if (remaining > 0) {
                    remaining--;
                    if (display) display.innerText = formatDisplay(remaining);
                } else {
                    clearInterval(activeTimerInterval);
                    if (display) {
                        display.innerText = "00:00";
                        display.style.color = "#ff4d4d";
                    }
                    if (status) {
                        status.innerText = "⏰ Time is up!";
                        status.style.color = "#ff4d4d";
                        status.style.fontWeight = "bold";
                    }
                    playTimerChime();
                    speakText("Time is up!");
                }
            }
        }, 1000);

        pauseBtn?.addEventListener('click', () => {
            isPaused = !isPaused;
            pauseBtn.innerText = isPaused ? "Resume" : "Pause";
            pauseBtn.style.background = isPaused ? "#28a745" : "#333";
            if (status) status.innerText = isPaused ? "Paused" : (isStopwatch ? "Running..." : "Counting down...");
        });

        resetBtn?.addEventListener('click', () => {
            clearInterval(activeTimerInterval);
            remaining = isStopwatch ? 0 : initialTime;
            isPaused = true;
            pauseBtn.innerText = "Start";
            pauseBtn.style.background = "#28a745";
            if (display) {
                display.innerText = formatDisplay(remaining);
                display.style.color = "#fff";
            }
            if (status) status.innerText = "Reset to start.";
        });
    });
}

function fetchGitHubRepoInfo(repoQuery) {
    let clean = repoQuery.replace(/^(repo|github)\s+/i, '').trim();
    if (!clean.includes('/')) {
        return handleVaiiDataOutput("Please provide user/repo format.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">Please specify a GitHub repository in <code>owner/repo</code> format (e.g. <code>repo facebook/react</code>).</div>`);
    }

    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Inspecting GitHub repository "${clean}"...</div>`;

    fetch(`https://api.github.com/repos/${clean}`)
        .then(res => {
            if (!res.ok) throw new Error("Repo not found");
            return res.json();
        })
        .then(repo => {
            const stars = Number(repo.stargazers_count).toLocaleString();
            const forks = Number(repo.forks_count).toLocaleString();
            const issues = Number(repo.open_issues_count).toLocaleString();
            const license = repo.license?.spdx_id || "None";
            const repoUrl = typeof repo.html_url === "string" ? new URL(repo.html_url) : null;
            const safeRepoUrl = repoUrl?.protocol === "https:" && repoUrl.hostname === "github.com" ? repoUrl.href : "";
            if (!safeRepoUrl) throw new Error("GitHub returned an invalid repository URL");

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #fff; text-align: left;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                        <div style="font-size: 0.72rem; color: #aaa; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">🐙 GitHub Repository Inspector</div>
                        <span style="background: #252525; border: 1px solid #444; color: #4da3ff; font-size: 0.7rem; font-weight: bold; padding: 2px 6px; border-radius: 4px;">${escapeHtml(repo.language || 'Code')}</span>
                    </div>
                    
                    <div style="font-size: 1.25rem; font-weight: bold; color: #fff; margin-bottom: 4px;">${escapeHtml(repo.full_name)}</div>
                    <div style="color: #ccc; font-size: 0.85rem; line-height: 1.4; margin-bottom: 12px;">${escapeHtml(repo.description || 'No description provided.')}</div>

                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #252525; padding: 10px; border-radius: 8px; margin-bottom: 12px; font-size: 0.85rem;">
                        <div>⭐ <strong>Stars:</strong> ${escapeHtml(stars)}</div>
                        <div>🍴 <strong>Forks:</strong> ${escapeHtml(forks)}</div>
                        <div>⚠️ <strong>Issues:</strong> ${escapeHtml(issues)}</div>
                        <div>⚖️ <strong>License:</strong> ${escapeHtml(license)}</div>
                    </div>

                    <a href="${escapeHtml(safeRepoUrl)}" target="_blank" rel="noopener noreferrer" style="display: flex; align-items: center; justify-content: space-between; background: #333; border: 1px solid #555; color: #fff; text-decoration: none; padding: 8px 12px; border-radius: 6px; font-size: 0.82rem; font-weight: bold;">
                        <span>View Repository on GitHub</span><span>➔</span>
                    </a>
                </div>
            `;
            handleVaiiDataOutput(`GitHub repository ${repo.full_name} has ${stars} stars and ${forks} forks.`, html);
        })
        .catch(() => {
            handleVaiiDataOutput(`Repository "${clean}" not found.`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">GitHub repository "${clean}" not found. Verify spelling and owner.</div>`);
        });
}

function fetchNewsAPI(topic) {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Fetching live news...</div>`;
    
    let cleanTopic = topic ? topic.trim() : "";
    let targetUrl = "";

    if (cleanTopic) {
        targetUrl = `https://gnews.io/api/v4/search?q=${encodeURIComponent(cleanTopic)}&lang=en&max=5&apikey=${GNEWS_API_KEY}`;
    } else {
        targetUrl = `https://gnews.io/api/v4/top-headlines?category=general&lang=en&max=5&apikey=${GNEWS_API_KEY}`;
    }
        
    const proxiedUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`;
                    
    fetch(proxiedUrl)
        .then(res => {
            if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
            return res.json();
        })
        .then(data => {
            if (data.errors) {
                let errorMsg = Array.isArray(data.errors) ? data.errors[0] : (typeof data.errors === 'string' ? data.errors : "Unknown GNews error");
                return handleVaiiDataOutput("G News API Error: " + errorMsg, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;"><strong style="color:#ff4d4d;">GNews API Error:</strong> ${errorMsg}</div>`);
            }
            if (!data.articles || data.articles.length === 0) {
                return handleVaiiDataOutput("No articles found for this search.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No articles found for "${cleanTopic || 'general top news'}". Try a broader keyword like <code>technology</code> or <code>gaming</code>.</div>`);
            }
            
            let html = `<div style="text-align: left; margin-bottom: 10px; font-weight: bold; color: #aaa; text-transform: uppercase;">📰 Live News ${cleanTopic ? 'on ' + cleanTopic : 'Headlines'}</div>`;
            data.articles.slice(0, 3).forEach(art => {
                html += `
                    <a href="${art.url}" target="_blank" style="display: block; background: #1a1a1a; padding: 12px; border-left: 3px solid #17a2b8; text-decoration: none; color: #fff; margin-bottom: 10px; border-radius: 8px;">
                        <div style="font-weight: bold; margin-bottom: 5px;">${art.title}</div>
                        <div style="font-size: 0.8rem; color: #888;">${art.source ? art.source.name : 'GNews'}</div>
                    </a>
                `;
            });
            handleVaiiDataOutput("Here are the latest news headlines.", html);
        })
        .catch(err => {
            console.error("News fetch error:", err);
            handleVaiiDataOutput("News routing failed. Network error.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">News routing failed. Network error or API key limit reached.</div>`);
        });
}

function fetchOMDBMedia(title) {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Querying media database...</div>`;
    fetch(`https://www.omdbapi.com/?t=${encodeURIComponent(title)}&apikey=${OMDB_API_KEY}`)
        .then(res => res.json())
        .then(data => {
            if (data.Response === "False") return handleVaiiDataOutput(data.Error, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">${data.Error}</div>`);
            
            const movieTitleEnc = encodeURIComponent(data.Title);
            const fandangoLink = `https://www.fandango.com/search?q=${movieTitleEnc}`;
            const streamLink = `https://www.google.com/search?q=where+to+watch+${movieTitleEnc}+movie`;

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #e50914; text-align: left;">
                    <div style="display: flex; gap: 15px; margin-bottom: 12px;">
                        ${data.Poster !== "N/A" ? `<img src="${data.Poster}" style="width: 90px; border-radius: 6px; object-fit: cover;">` : ''}
                        <div>
                            <div style="font-size: 1.2rem; font-weight: bold; margin-bottom: 4px;">🎬 ${data.Title} (${data.Year})</div>
                            <div style="color: #ffc107; font-size: 0.85rem; margin-bottom: 8px;">⭐ IMDB: ${data.imdbRating} | ${data.Genre}</div>
                            <div style="color: #ccc; font-size: 0.88rem; line-height: 1.4;">${data.Plot}</div>
                        </div>
                    </div>
                    <div style="border-top: 1px solid #2a2a2a; padding-top: 10px; display: flex; gap: 8px;">
                        <a href="${fandangoLink}" target="_blank" style="flex: 1; display: flex; align-items: center; justify-content: center; background: #f37321; color: #fff; text-decoration: none; padding: 8px; border-radius: 6px; font-size: 0.82rem; font-weight: bold;">🎟️ Fandango Tickets ↗</a>
                        <a href="${streamLink}" target="_blank" style="flex: 1; display: flex; align-items: center; justify-content: center; background: #007bff; color: #fff; text-decoration: none; padding: 8px; border-radius: 6px; font-size: 0.82rem; font-weight: bold;">📺 Stream & Rent ↗</a>
                    </div>
                </div>
            `;
            handleVaiiDataOutput("I found " + data.Title + " from " + data.Year + ". " + data.Plot, html);
        }).catch(() => handleVaiiDataOutput("OMDB routing failed. Network error.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">OMDB routing failed. Network error.</div>`));
}

function executeLocalFoodSearch(queryText) {
    if (routingWarning) routingWarning.style.display = "none";
    
    let originalQuery = queryText.trim();
    let cleanQuery = originalQuery.toLowerCase();
    let explicitLocation = "";
    
    const locInMatch = originalQuery.match(/\s+in\s+(.+)$/i);
    const locNearMatch = originalQuery.match(/\s+near\s+(.+)$/i);
    
    if (locInMatch) {
        explicitLocation = locInMatch[1].trim();
        cleanQuery = originalQuery.substring(0, locInMatch.index).toLowerCase().trim();
    } else if (locNearMatch) {
        explicitLocation = locNearMatch[1].trim();
        cleanQuery = originalQuery.substring(0, locNearMatch.index).toLowerCase().trim();
    }

    cleanQuery = cleanQuery.replace(/^(reserve table at|reserve a table at|reserve table|reserve|reservation for|reservation|order me a|order a|order some|order|find)\s+/i, '').trim();

    let dbMatch = null;
    let searchItemName = cleanQuery;
    let searchBrandName = "";

    let category = Object.keys(LOCAL_FOOD_DB).find(key => {
        const regex = new RegExp(`\\b${key}\\b`, 'i');
        return regex.test(cleanQuery);
    });

    if (category) {
        const options = LOCAL_FOOD_DB[category];
        dbMatch = options[Math.floor(Math.random() * options.length)];
        searchBrandName = dbMatch.name;
        searchItemName = dbMatch.item;
    } else {
        for (let cat in LOCAL_FOOD_DB) {
            let brand = LOCAL_FOOD_DB[cat].find(b => {
                let normName = b.name.toLowerCase().replace(/['\s]/g, '');
                let normQuery = cleanQuery.replace(/['\s]/g, '');
                return normQuery.includes(normName) || normName.includes(normQuery);
            });
            if (brand) {
                dbMatch = brand;
                searchBrandName = dbMatch.name;
                searchItemName = dbMatch.item;
                break;
            }
        }
    }

    if (!searchBrandName) {
        searchBrandName = cleanQuery; 
    }

    let placesSearchQuery = searchBrandName;
    if (explicitLocation) {
        placesSearchQuery += ` in ${explicitLocation}`;
    }

    output.innerHTML = `
        <div class="generation-status">
            <div class="loader-spinner"></div>
            <span style="color: #eee; font-size: 0.9rem;">Processing dining & reservation request for "${searchBrandName}"...</span>
        </div>
    `;

    const renderFallbackCard = (brandName, suggestionText, fallbackLoc) => {
        const locString = fallbackLoc ? ` ${fallbackLoc}` : "";
        const cleanFallbackString = (brandName + locString).replace(/[^a-zA-Z0-9 ,]/g, '');
        const encFallback = encodeURIComponent(cleanFallbackString);
        
        const ddLink = `https://www.doordash.com/search/store/${encFallback}/`;
        const goLink = `https://www.google.com/search?q=Order+delivery+from+${encFallback}`;
        const otLink = `https://www.opentable.com/s?term=${encFallback}`;

        const htmlOutput = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ff9800; text-align: left; margin-bottom: 15px;">
                <div style="font-size: 0.8rem; color: #ff9800; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">🍽️ Dining & Food Concierge</div>
                <div style="font-size: 1.25rem; font-weight: bold; color: #fff; margin-bottom: 6px;">${brandName}</div>
                <div style="color: #ccc; font-size: 0.9rem; margin-bottom: 14px;">💡 Suggested: <strong>${suggestionText || queryText}</strong> ${fallbackLoc ? 'near ' + fallbackLoc : ''}</div>
                
                <div style="font-size: 0.75rem; color: #aaa; text-transform: uppercase; font-weight: bold; margin-bottom: 8px;">Delivery & Table Reservation Dispatch</div>
                <div style="display: flex; flex-direction: column; gap: 8px;">
                    <a href="${otLink}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #da3743; border-radius: 6px; padding: 10px 14px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.9rem;">
                        <span>🍽️ Reserve Table on OpenTable</span><span>➔</span>
                    </a>
                    <a href="${ddLink}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #FF3008; border-radius: 6px; padding: 10px 14px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.9rem;">
                        <span>🚗 Order Delivery on DoorDash</span><span>➔</span>
                    </a>
                    <a href="${goLink}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #4285F4; border-radius: 6px; padding: 10px 14px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.9rem;">
                        <span>🌐 Google Local Order</span><span>➔</span>
                    </a>
                </div>
            </div>
        `;
        handleVaiiDataOutput(`Here are your options for ${brandName}.`, htmlOutput);
    };

    let resolved = false;
    const safeFallback = () => {
        if (!resolved) {
            resolved = true;
            renderFallbackCard(searchBrandName, searchItemName, explicitLocation);
        }
    };

    // Safety timeout: if Places API or Geolocation hangs, display fallback within 2.5s
    const fallbackTimer = setTimeout(safeFallback, 2500);

    const processPlacesSearch = (lat, lon) => {
        if (typeof google === "undefined" || !google.maps || !google.maps.places) {
            clearTimeout(fallbackTimer);
            return safeFallback();
        }

        try {
            const request = { query: placesSearchQuery };
            if (lat && lon) {
                request.location = new google.maps.LatLng(lat, lon);
                request.radius = 16000;
            }

            const service = new google.maps.places.PlacesService(document.createElement("div"));
            service.textSearch(request, (results, status) => {
                clearTimeout(fallbackTimer);
                if (resolved) return;

                if (status === google.maps.places.PlacesServiceStatus.OK && results && results.length > 0) {
                    resolved = true;
                    results.sort((a, b) => (b.rating || 0) - (a.rating || 0));
                    const bestPlace = results[0];
                    const placeName = bestPlace.name;
                    const rating = bestPlace.rating || "N/A";
                    const address = bestPlace.formatted_address || "";
                    const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeName + " " + address)}`;
                    const encBrand = encodeURIComponent(placeName);
                    const openTableLink = `https://www.opentable.com/s?term=${encBrand}`;
                    const doorDashLink = `https://www.doordash.com/search/store/${encBrand}/`;
                    const googleOrderLink = `https://www.google.com/search?q=Order+delivery+from+${encBrand}`;
                    const suggestionHTML = searchItemName ? `<div style="color: #bbb; font-size: 0.9rem; margin-bottom: 8px;">Suggested item: <strong style="color: #fff;">${searchItemName}</strong></div>` : "";

                    const htmlOutput = `
                        <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ff9800; text-align: left; margin-bottom: 15px;">
                            <div style="font-size: 0.8rem; color: #ff9800; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">📍 GPS Verified Dining</div>
                            <div style="font-size: 1.25rem; font-weight: bold; color: #fff; margin-bottom: 6px;">${placeName}</div>
                            ${suggestionHTML}
                            <div style="color: #ccc; font-size: 0.95rem; margin-bottom: 4px;">★ Rating: ${rating} / 5.0</div>
                            <a href="${mapLink}" target="_blank" style="color: #ff9800; text-decoration: none; font-size: 0.85rem; display: block; margin-bottom: 14px;">📍 ${address}</a>
                            <div style="font-size: 0.75rem; color: #aaa; text-transform: uppercase; font-weight: bold; margin-bottom: 8px;">Delivery & Table Reservation Dispatch</div>
                            <div style="display: flex; flex-direction: column; gap: 8px;">
                                <a href="${openTableLink}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #da3743; border-radius: 6px; padding: 10px 14px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.9rem;">
                                    <span>🍽️ Reserve Table on OpenTable</span><span>→</span>
                                </a>
                                <a href="${doorDashLink}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #FF3008; border-radius: 6px; padding: 10px 14px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.9rem;">
                                    <span>🚗 Order Delivery on DoorDash</span><span>→</span>
                                </a>
                                <a href="${googleOrderLink}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #4285F4; border-radius: 6px; padding: 10px 14px; color: #fff; text-decoration: none; font-weight: bold; font-size: 0.9rem;">
                                    <span>🌐 Google Local Order</span><span>→</span>
                                </a>
                            </div>
                        </div>
                    `;
                    handleVaiiDataOutput(`I found ${placeName}. Rating is ${rating} stars.`, htmlOutput);
                } else {
                    safeFallback();
                }
            });
        } catch (e) {
            clearTimeout(fallbackTimer);
            safeFallback();
        }
    };

    if (explicitLocation) {
        processPlacesSearch(null, null);
    } else if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            pos => processPlacesSearch(pos.coords.latitude, pos.coords.longitude),
            () => processPlacesSearch(null, null),
            { timeout: 2000, enableHighAccuracy: false }
        );
    } else {
        processPlacesSearch(null, null);
    }
}

// 6. UTILITIES (FOREX, QR, ISS, DUCK, COLLEGE, POSTAL, ETC.)
// ==========================================
const CURRENCY_SYMBOL_MAP = {
    '$': 'USD',
    '€': 'EUR',
    '£': 'GBP',
    '¥': 'JPY'
};

const VALID_ISO_CURRENCIES = new Set([
    'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'HKD', 'NZD',
    'SEK', 'KRW', 'SGD', 'NOK', 'MXN', 'INR', 'RUB', 'ZAR', 'TRY', 'BRL',
    'TWD', 'DKK', 'PLN', 'THB', 'IDR', 'HUF', 'CZK', 'ILS', 'CLP', 'PHP',
    'AED', 'COP', 'SAR', 'MYR', 'RON', 'VND', 'ARS', 'IQD'
]);

function normalizeCurrencyCode(token) {
    if (!token) return 'USD';
    const clean = token.toUpperCase().trim();
    return CURRENCY_SYMBOL_MAP[clean] || clean;
}

function fetchForexConversion(amount, fromCurr, toCurr) {
    const from = normalizeCurrencyCode(fromCurr);
    const to = normalizeCurrencyCode(toCurr);
    const num = parseFloat(amount) || 1;

    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Converting ${num} ${from} to ${to}...</div>`;

    if (from === to) {
        const html = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #28a745; text-align: left;">
                <div style="font-size: 0.75rem; color: #888; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">💱 Currency Conversion</div>
                <div style="font-size: 1.3rem; font-weight: bold; color: #fff;">${num} ${from} = ${num} ${to}</div>
            </div>
        `;
        return handleVaiiDataOutput(`${num} ${from} equals ${num} ${to}`, html);
    }

    const url = `https://api.frankfurter.app/latest?amount=${num}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

    fetch(url)
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        })
        .then(data => {
            const convertedTotal = data?.rates?.[to];
            if (convertedTotal === undefined) throw new Error("Rate not found");

            const singleRate = (convertedTotal / num).toFixed(4);

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #28a745; text-align: left;">
                    <div style="font-size: 0.75rem; color: #28a745; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">💱 Live European Central Bank Forex</div>
                    <div style="font-size: 1.3rem; font-weight: bold; color: #fff;">${num} ${from} = <span style="color: #28a745;">${Number(convertedTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${to}</span></div>
                    <div style="font-size: 0.82rem; color: #888; margin-top: 6px;">Exchange Rate: 1 ${from} = ${singleRate} ${to} (Date: ${data.date})</div>
                </div>
            `;
            handleVaiiDataOutput(`${num} ${from} is equal to ${convertedTotal} ${to}`, html);
        })
        .catch(() => {
            fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`)
                .then(r => r.json())
                .then(erData => {
                    const rate = erData?.rates?.[to];
                    if (!rate) throw new Error("ER rate not found");
                    const total = (num * rate).toFixed(2);

                    const html = `
                        <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #28a745; text-align: left;">
                            <div style="font-size: 0.75rem; color: #28a745; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">💱 Live Forex Exchange</div>
                            <div style="font-size: 1.3rem; font-weight: bold; color: #fff;">${num} ${from} = <span style="color: #28a745;">${Number(total).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${to}</span></div>
                            <div style="font-size: 0.82rem; color: #888; margin-top: 6px;">Exchange Rate: 1 ${from} = ${rate.toFixed(4)} ${to}</div>
                        </div>
                    `;
                    handleVaiiDataOutput(`${num} ${from} is equal to ${total} ${to}`, html);
                })
                .catch(() => {
                    handleVaiiDataOutput(`Could not convert from ${from} to ${to}.`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Currency conversion failed. Verify currency codes (e.g. USD, EUR, GBP, JPY).</div>`);
                });
        });
}

function generateQRCode(textData) {
    const cleanData = textData.trim();
    if (!cleanData) return;

    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Rendering dynamic QR code...</div>`;
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(cleanData)}`;

    const html = `
        <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #00bcd4; text-align: center;">
            <div style="font-size: 0.75rem; color: #00bcd4; text-transform: uppercase; font-weight: bold; margin-bottom: 10px; text-align: left;">📱 Dynamic QR Code</div>
            <div style="background: #fff; padding: 10px; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(0,0,0,0.5);">
                <img src="${qrImageUrl}" style="width: 180px; height: 180px; display: block;" alt="QR Code">
            </div>
            <div style="font-size: 0.82rem; color: #aaa; margin-top: 10px; word-break: break-all; text-align: left;"><strong>Payload:</strong> ${cleanData}</div>
            <a href="${qrImageUrl}" download="qrcode.png" target="_blank" style="display: block; margin-top: 12px; background: #00bcd4; color: #121212; font-weight: bold; padding: 8px 12px; border-radius: 6px; text-decoration: none; font-size: 0.85rem;">Download QR Image ➔</a>
        </div>
    `;
    handleVaiiDataOutput("Dynamic QR Code generated.", html);
}

function fetchISSTelemetry() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Locking International Space Station orbital telemetry...</div>`;
    fetch('https://api.wheretheiss.at/v1/satellites/25544')
        .then(res => res.json())
        .then(data => {
            if (!data.latitude || !data.longitude) throw new Error("ISS error");
            const lat = parseFloat(data.latitude).toFixed(4);
            const lon = parseFloat(data.longitude).toFixed(4);
            const velocity = Math.round(data.velocity).toLocaleString();
            const altitude = parseFloat(data.altitude).toFixed(1);
            const visibility = data.visibility ? data.visibility.toUpperCase() : "ORBITING";

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #00e676; text-align: left;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <div style="font-size: 0.75rem; color: #00e676; text-transform: uppercase; font-weight: bold;">🛰️ International Space Station (NORAD #25544)</div>
                        <span style="background: #252525; border: 1px solid #333; color: #ffc107; font-size: 0.7rem; font-weight: bold; padding: 2px 6px; border-radius: 4px;">${visibility}</span>
                    </div>
                    <div style="font-size: 1.25rem; font-weight: bold; color: #fff; margin-bottom: 12px;">Live Orbit Coordinates</div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; border-top: 1px solid #2a2a2a; padding-top: 10px; font-size: 0.88rem; color: #ccc;">
                        <div><strong>🌐 Latitude:</strong> ${lat}°</div>
                        <div><strong>🌐 Longitude:</strong> ${lon}°</div>
                        <div><strong>🚀 Velocity:</strong> ${velocity} km/h</div>
                        <div><strong>📐 Altitude:</strong> ${altitude} km</div>
                    </div>
                    <div id="vaii-iss-map-canvas" style="width:100%; height:200px; border-radius:8px; background:#252525; border: 1px solid #333; margin-top: 12px;"></div>
                </div>
            `;

            handleVaiiDataOutput(`The International Space Station is at latitude ${lat}, longitude ${lon}, traveling at ${velocity} kilometers per hour.`, html, () => {
            const issCanvas = document.getElementById('vaii-iss-map-canvas');
            if (issCanvas) {
                const parsedLat = parseFloat(data.latitude);
                const parsedLon = parseFloat(data.longitude);
                const delta = 20.0;
                const minLon = Math.max(-180, parsedLon - delta);
                const maxLon = Math.min(180, parsedLon + delta);
                const minLat = Math.max(-85, parsedLat - (delta * 0.5));
                const maxLat = Math.min(85, parsedLat + (delta * 0.5));
                const bbox = `${minLon}%2C${minLat}%2C${maxLon}%2C${maxLat}`;
                const osmSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${parsedLat}%2C${parsedLon}`;
                issCanvas.innerHTML = `<iframe width="100%" height="100%" frameborder="0" style="border:0; border-radius: 8px;" src="${osmSrc}"></iframe>`;
            }
        });
        })
        .catch(() => handleVaiiDataOutput("ISS Telemetry unreachable.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Could not establish link with ISS telemetry feed.</div>`));
}

function fetchRandomDuck() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Loading cute duck...</div>`;

    const duckPool = [
        "https://images.unsplash.com/photo-1555852095-64e7428df0fa?auto=format&fit=crop&w=800&q=80",
        "https://images.unsplash.com/photo-1459682687441-7761439a709d?auto=format&fit=crop&w=800&q=80",
        "https://images.unsplash.com/photo-1516467508483-a7212febe31a?auto=format&fit=crop&w=800&q=80",
        "https://images.unsplash.com/photo-1598439210625-5067c578f3f6?auto=format&fit=crop&w=800&q=80",
        "https://images.unsplash.com/photo-1589254065878-42c9da997008?auto=format&fit=crop&w=800&q=80",
        "https://images.unsplash.com/photo-1563889362352-b0492c224f61?auto=format&fit=crop&w=800&q=80",
        "https://images.unsplash.com/photo-1618233421255-09a25b1f02c4?auto=format&fit=crop&w=800&q=80"
    ];

    const randomDuck = duckPool[Math.floor(Math.random() * duckPool.length)];
    const html = `
        <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ffeb3b; text-align: left;">
            <div style="font-size: 0.85rem; font-weight: bold; color: #ffeb3b; margin-bottom: 8px;">🦆 Random Duck</div>
            <img src="${randomDuck}" style="width: 100%; max-height: 280px; object-fit: cover; border-radius: 8px; border: 1px solid #333;" alt="Random Duck">
        </div>
    `;

    handleVaiiDataOutput("Quack! Here is a cute duck for you.", html);
}

function fetchPostalCodeInfo(zipCode) {
    const cleanZip = zipCode.replace(/[^0-9a-zA-Z]/g, '').trim();
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Geocoding postal code "${cleanZip}"...</div>`;

    fetch(`https://api.zippopotam.us/us/${encodeURIComponent(cleanZip)}`)
        .then(res => {
            if (!res.ok) throw new Error("Zip code not found");
            return res.json();
        })
        .then(data => {
            const place = data.places?.[0] || {};
            const placeName = place['place name'] || 'Unknown Area';
            const state = place['state'] || 'N/A';
            const stateAbbr = place['state abbreviation'] || '';
            const lat = place['latitude'] || '0';
            const lon = place['longitude'] || '0';

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #00bcd4; text-align: left;">
                    <div style="font-size: 0.75rem; color: #00bcd4; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">📮 Postal Code Geocoder</div>
                    <div style="font-size: 1.3rem; font-weight: bold; color: #fff;">${placeName}, ${state} (${stateAbbr})</div>
                    <div style="font-size: 0.85rem; color: #aaa; margin-top: 2px;">Postal Index: <strong>${data['post code']}</strong> • Country: ${data.country} (${data['country abbreviation']})</div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; border-top: 1px solid #2a2a2a; padding-top: 10px; margin-top: 10px; font-size: 0.85rem; color: #ccc;">
                        <div><strong>🌐 Latitude:</strong> ${lat}</div>
                        <div><strong>🌐 Longitude:</strong> ${lon}</div>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`Postal code ${data['post code']} matches ${placeName}, ${state}.`, html);
        })
        .catch(() => handleVaiiDataOutput(`Postal code "${cleanZip}" not found.`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">US Postal code "${cleanZip}" not found. Verify digits and try again.</div>`));
}

function fetchUniversityDirectory(collegeName) {
    const cleanCollege = collegeName.trim();
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Querying university registry for "${cleanCollege}"...</div>`;

    const renderCollegeCard = (name, country, state, webPage, domain) => {
        const stateStr = state ? `, ${state}` : '';
        let officialUrl = webPage;
        if (!officialUrl || officialUrl.includes("wikipedia.org") || officialUrl === '#') {
            if (domain && domain.includes('.')) {
                officialUrl = `https://${domain}`;
            } else {
                officialUrl = `https://www.google.com/search?q=${encodeURIComponent(name + ' official website')}`;
            }
        }
        if (!officialUrl.startsWith('http://') && !officialUrl.startsWith('https://')) {
            officialUrl = `https://${officialUrl}`;
        }

        const html = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #673ab7; text-align: left;">
                <div style="font-size: 0.75rem; color: #b388ff; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">🎓 Higher Education Directory</div>
                <div style="font-size: 1.25rem; font-weight: bold; color: #fff; margin-bottom: 4px;">${name}</div>
                <div style="font-size: 0.85rem; color: #aaa;">📍 ${country}${stateStr} • Domain: <code>${domain || 'N/A'}</code></div>
                <a href="${officialUrl}" target="_blank" style="display: inline-block; margin-top: 10px; background: #673ab7; color: #fff; text-decoration: none; padding: 7px 12px; border-radius: 6px; font-size: 0.82rem; font-weight: bold;">Visit Campus Portal ↗</a>
            </div>
        `;
        handleVaiiDataOutput(`Found ${name} located in ${country}.`, html);
    };

    const targetUrl = `http://universities.hipolabs.com/search?name=${encodeURIComponent(cleanCollege)}`;

    fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`)
        .then(res => {
            if (!res.ok) throw new Error("Proxy error");
            return res.json();
        })
        .then(data => {
            if (!Array.isArray(data) || data.length === 0) throw new Error("No entries");
            const college = data[0];
            const realWeb = college.web_pages?.[0] || (college.domains?.[0] ? `https://${college.domains[0]}` : null);
            renderCollegeCard(
                college.name, 
                college.country, 
                college['state-province'], 
                realWeb, 
                college.domains?.[0]
            );
        })
        .catch(() => {
            fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanCollege.replace(/ /g, '_'))}`)
                .then(r => r.json())
                .then(wikiData => {
                    if (!wikiData.title || wikiData.type === "disambiguation") {
                        return handleVaiiDataOutput(`No university found matching "${cleanCollege}".`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No university records found matching "${cleanCollege}". Check your spelling and try again.</div>`);
                    }
                    const inferredDomain = cleanCollege.toLowerCase().replace(/[^a-z]/g, '') + ".edu";
                    renderCollegeCard(
                        wikiData.title, 
                        "Worldwide", 
                        null, 
                        `https://${inferredDomain}`, 
                        inferredDomain
                    );
                })
                .catch(() => {
                    handleVaiiDataOutput(`No university found matching "${cleanCollege}".`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No university records found matching "${cleanCollege}".</div>`);
                });
        });
}

function fetchNasaAPOD() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Transmitting NASA deep space telemetry...</div>`;
    const controller = new AbortController();
    const timeoutMs = 30000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const apodUrl = 'https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=1';
    const fetchApod = (retryCount = 0) => fetch(`/api/proxy?url=${encodeURIComponent(apodUrl)}`, { signal: controller.signal })
        .then(res => {
            if ([502, 503, 504].includes(res.status) && retryCount === 0) {
                return new Promise(resolve => setTimeout(resolve, 750))
                    .then(() => fetchApod(retryCount + 1));
            }
            return res;
        });

    fetchApod()
        .then(res => {
            if (!res.ok) throw new Error(`NASA APOD WordPress API returned HTTP ${res.status}.`);
            return res.json();
        })
        .then(responseData => {
            const data = normalizeNasaApodResponse(responseData);
            const explanation = stripHtml(data.explanation
                .replace(/<br\s*\/?>/gi, "\n")
                .replace(/<\/(?:p|li)>/gi, "\n")).trim();
            const isVideo = data.mediaType === "video";
            const mediaElement = isVideo
                ? (data.pageUrl
                    ? `<a href="${escapeHtml(data.pageUrl)}" target="_blank" rel="noopener noreferrer" style="color:#7986cb;">Watch today's APOD on NASA ↗</a>`
                    : "Video available on NASA's APOD page.")
                : (data.imageUrl
                    ? `<img src="${escapeHtml(data.imageUrl)}" alt="${escapeHtml(data.alt || data.title)}" style="width: 100%; max-height: 280px; object-fit: cover; border-radius: 8px; border: 1px solid #333;">`
                    : (data.pageUrl
                        ? `<a href="${escapeHtml(data.pageUrl)}" target="_blank" rel="noopener noreferrer" style="color:#7986cb;">View today's APOD on NASA ↗</a>`
                        : "Image available on NASA's APOD page."));

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #3f51b5; text-align: left;">
                    <div style="font-size: 0.75rem; color: #7986cb; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">🚀 NASA Astronomy Picture of the Day</div>
                    <div style="font-size: 1.2rem; font-weight: bold; color: #fff; margin-bottom: 10px;">${escapeHtml(data.title)} (${escapeHtml(data.date)})</div>
                    ${mediaElement}
                    <div style="font-size: 0.84rem; color: #ccc; line-height: 1.45; margin-top: 10px; white-space: pre-line;">${escapeHtml(explanation)}</div>
                </div>
            `;
            handleVaiiDataOutput(`NASA APOD: ${data.title}. ${explanation}`, html);
        })
        .catch(error => {
            const message = error.name === "AbortError"
                ? `NASA APOD request timed out after ${timeoutMs / 1000} seconds. Please try again.`
                : /HTTP 503/.test(error.message || "")
                    ? "NASA's APOD service is temporarily unavailable (HTTP 503). Please try again shortly."
                    : `NASA APOD request failed: ${error.message || String(error)}`;
            handleVaiiDataOutput("Could not load NASA telemetry.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">${escapeHtml(message)}</div>`);
        })
        .finally(() => clearTimeout(timeoutId));
}

function fetchAdviceSlip() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Fetching advice...</div>`;
    fetch('https://api.adviceslip.com/advice')
        .then(res => res.json())
        .then(data => {
            const advice = data?.slip?.advice;
            if (!advice) throw new Error("Advice failed");
            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #00bcd4; text-align: left;">
                    <div style="font-size: 0.75rem; color: #00bcd4; text-transform: uppercase; font-weight: bold; margin-bottom: 6px;">💡 Words of Advice</div>
                    <div style="font-size: 1.2rem; font-weight: 500; color: #fff; line-height: 1.45;">"${advice}"</div>
                </div>
            `;
            handleVaiiDataOutput(`Advice: ${advice}`, html);
        })
        .catch(() => handleVaiiDataOutput("Advice engine error.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Advice engine network error.</div>`));
}

function fetchAgifyPrediction(name) {
    const cleanName = name.trim();
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Calculating demographics for "${cleanName}"...</div>`;
    fetch(`https://api.agify.io/?name=${encodeURIComponent(cleanName)}`)
        .then(res => res.json())
        .then(data => {
            if (!data.name || data.age === null) {
                return handleVaiiDataOutput(`Could not estimate age for "${cleanName}".`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No statistical demographic data found for name "${cleanName}".</div>`);
            }
            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ff4081; text-align: left;">
                    <div style="font-size: 0.75rem; color: #ff4081; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">📊 Name Demographic Estimator</div>
                    <div style="font-size: 1.3rem; font-weight: bold; color: #fff; text-transform: capitalize;">${data.name}</div>
                    <div style="display: flex; gap: 20px; margin-top: 10px; border-top: 1px solid #2a2a2a; padding-top: 10px;">
                        <div><span style="color: #888; font-size: 0.78rem;">ESTIMATED AGE</span><br><strong style="font-size: 1.3rem; color: #00e676;">${data.age} yrs</strong></div>
                        <div style="border-left: 1px solid #2a2a2a; padding-left: 15px;"><span style="color: #888; font-size: 0.78rem;">SAMPLE POPULATION</span><br><strong style="font-size: 1.3rem; color: #ffc107;">${Number(data.count).toLocaleString()}</strong></div>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`The average estimated age for someone named ${data.name} is ${data.age} years old based on a sample of ${data.count} records.`, html);
        })
        .catch(() => handleVaiiDataOutput("Agify lookup failed.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Demographic server connection error.</div>`));
}

function fetchDictionaryDefinition(word) {
    const cleanWord = word.trim().toLowerCase();
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Looking up definition for "${cleanWord}"...</div>`;
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`)
        .then(res => {
            if (!res.ok) throw new Error("Word not found");
            return res.json();
        })
        .then(data => {
            const entry = data[0];
            const phoneticText = entry.phonetic || entry.phonetics?.find(p => p.text)?.text || '';
            const audioUrl = entry.phonetics?.find(p => p.audio && p.audio.trim() !== '')?.audio || '';
            
            let meaningsHtml = "";
            (entry.meanings || []).slice(0, 2).forEach(m => {
                const def = m.definitions?.[0]?.definition || '';
                const example = m.definitions?.[0]?.example ? `<br><em style="color:#888; font-size:0.8rem;">"${m.definitions[0].example}"</em>` : '';
                meaningsHtml += `<div style="margin-top: 8px;"><span style="color:#4da3ff; font-weight:bold; font-size:0.8rem; text-transform:uppercase;">${m.partOfSpeech}</span>: <span style="color:#ddd; font-size:0.88rem;">${def}</span>${example}</div>`;
            });

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #8bc34a; text-align: left;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <div>
                            <div style="font-size: 1.3rem; font-weight: bold; color: #fff; text-transform: capitalize;">📖 ${entry.word}</div>
                            ${phoneticText ? `<div style="color: #8bc34a; font-size: 0.85rem;">${phoneticText}</div>` : ''}
                        </div>
                    </div>
                    ${audioUrl ? `
                        <div style="margin: 8px 0 12px 0;">
                            <span style="font-size: 0.72rem; color: #aaa; text-transform: uppercase; font-weight: bold; display: block; margin-bottom: 4px;">Phonetic Audio:</span>
                            <audio controls style="width: 100%; height: 36px; border-radius: 6px;" src="${audioUrl}"></audio>
                        </div>
                    ` : ''}
                    <div style="border-top: 1px solid #2a2a2a; padding-top: 8px;">${meaningsHtml}</div>
                </div>
            `;
            handleVaiiDataOutput(`Definition for ${entry.word}: ${entry.meanings?.[0]?.definitions?.[0]?.definition || ''}`, html);
        })
        .catch(() => handleVaiiDataOutput(`No definition found for "${cleanWord}".`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">No dictionary definition found for "${cleanWord}".</div>`));
}

function fetchCuteAnimal(type = "dog") {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Fetching cute ${type}...</div>`;
    if (type === "dog") {
        fetch('https://dog.ceo/api/breeds/image/random')
            .then(res => res.json())
            .then(data => {
                if (data.status !== "success") throw new Error("Dog API Error");
                const html = `
                    <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ff9800; text-align: left;">
                        <div style="font-size: 0.85rem; font-weight: bold; color: #ff9800; margin-bottom: 8px;">🐶 Random Dog Picture</div>
                        <img src="${data.message}" style="width: 100%; max-height: 280px; object-fit: cover; border-radius: 8px; border: 1px solid #333;">
                    </div>
                `;
                handleVaiiDataOutput("Here is a cute dog picture!", html);
            })
            .catch(() => handleVaiiDataOutput("Could not load dog picture.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Could not load dog picture.</div>`));
    } else {
        const catUrl = `https://cataas.com/cat?t=${Date.now()}`;
        const html = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #9c27b0; text-align: left;">
                <div style="font-size: 0.85rem; font-weight: bold; color: #9c27b0; margin-bottom: 8px;">🐱 Random Cat Picture</div>
                <img src="${catUrl}" style="width: 100%; max-height: 280px; object-fit: cover; border-radius: 8px; border: 1px solid #333;">
            </div>
        `;
        handleVaiiDataOutput("Here is a cute cat picture!", html);
    }
}

function fetchCountryInfo(countryName) {
    const cleanTarget = countryName.toLowerCase().trim();
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Fetching country data for "${cleanTarget}"...</div>`;

    const renderCard = (c, popValue) => {
        const commonName = c.name?.common || countryName;
        const officialName = c.name?.official || commonName;
        const capital = (Array.isArray(c.capital) && c.capital.length > 0) ? c.capital.join(', ') : (c.capital || 'N/A');
        const population = popValue ? Number(popValue).toLocaleString() : 'N/A';
        const region = `${c.region || 'N/A'} (${c.subregion || ''})`;
        
        let currencyStr = 'N/A';
        if (c.currencies) {
            currencyStr = Object.values(c.currencies).map(curr => {
                if (typeof curr === 'string') return curr;
                return `${curr.name || ''} (${curr.symbol || ''})`;
            }).filter(Boolean).join(', ') || 'N/A';
        }

        const flagSvg = (c.cca2) 
            ? `https://flagcdn.com/w160/${c.cca2.toLowerCase()}.png` 
            : (c.flags?.svg || c.flags?.png || '');

        const html = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #00bcd4; text-align: left;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                    <div>
                        <div style="font-size: 1.25rem; font-weight: bold; color: #fff;">${commonName} ${c.flag || ''}</div>
                        <div style="font-size: 0.82rem; color: #888;">${officialName}</div>
                    </div>
                    ${flagSvg ? `<img src="${flagSvg}" style="width: 70px; height: 45px; object-fit: cover; border-radius: 4px; border: 1px solid #333;">` : ''}
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 0.85rem; color: #ccc; border-top: 1px solid #2a2a2a; padding-top: 10px;">
                    <div><strong>🏛️ Capital:</strong> ${capital}</div>
                    <div><strong>👥 Population:</strong> ${population}</div>
                    <div><strong>🌍 Region:</strong> ${region}</div>
                    <div><strong>💰 Currency:</strong> ${currencyStr}</div>
                </div>
            </div>
        `;
        handleVaiiDataOutput(`${commonName}. Capital is ${capital}. Population is ${population}.`, html);
    };

    fetch('https://raw.githubusercontent.com/mledoze/countries/master/countries.json')
        .then(res => {
            if (!res.ok) throw new Error("CDN error");
            return res.json();
        })
        .then(countries => {
            const found = countries.find(c => {
                const cCommon = (c.name?.common || '').toLowerCase();
                const cOfficial = (c.name?.official || '').toLowerCase();
                const cca2 = (c.cca2 || '').toLowerCase();
                const cca3 = (c.cca3 || '').toLowerCase();
                const altSpellings = (c.altSpellings || []).map(a => a.toLowerCase());

                return cCommon === cleanTarget || 
                       cOfficial === cleanTarget || 
                       cca2 === cleanTarget || 
                       cca3 === cleanTarget ||
                       altSpellings.includes(cleanTarget) ||
                       cCommon.includes(cleanTarget);
            });

            if (!found) throw new Error("Country not found in dataset");

            if (found.cca2) {
                fetch(`https://api.worldbank.org/v2/country/${found.cca2}/indicator/SP.POP.TOTL?format=json&mrnev=1`)
                    .then(r => r.json())
                    .then(wbData => {
                        const pop = wbData?.[1]?.[0]?.value || found.population || null;
                        renderCard(found, pop);
                    })
                    .catch(() => renderCard(found, found.population || null));
            } else {
                renderCard(found, found.population || null);
            }
        })
        .catch(err => {
            console.error("Country Dataset Error:", err);
            handleVaiiDataOutput(`Country "${countryName}" not found.`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Country "${countryName}" not found in database. Check your spelling and try again.</div>`);
        });
}

function fetchDrinkRecipe(drinkName) {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Finding cocktail recipe...</div>`;
    const url = (!drinkName || drinkName === "random") 
        ? 'https://www.thecocktaildb.com/api/json/v1/1/random.php'
        : `https://www.thecocktaildb.com/api/json/v1/1/search.php?s=${encodeURIComponent(drinkName)}`;

    fetch(url)
        .then(res => res.json())
        .then(data => {
            if (!data.drinks || data.drinks.length === 0) {
                return handleVaiiDataOutput(`No cocktail found for "${drinkName}".`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No cocktail recipes found for "${drinkName}".</div>`);
            }
            const drink = data.drinks[0];
            let ingredients = [];
            for (let i = 1; i <= 15; i++) {
                const ing = drink[`strIngredient${i}`];
                const meas = drink[`strMeasure${i}`];
                if (ing) ingredients.push(`${meas ? meas.trim() + ' ' : ''}${ing.trim()}`);
            }

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #e91e63; text-align: left; display: flex; gap: 15px;">
                    ${drink.strDrinkThumb ? `<img src="${drink.strDrinkThumb}" style="width: 90px; height: 90px; border-radius: 8px; object-fit: cover; border: 1px solid #333;">` : ''}
                    <div style="flex: 1;">
                        <div style="font-size: 1.2rem; font-weight: bold; color: #fff;">🍸 ${drink.strDrink}</div>
                        <div style="color: #e91e63; font-size: 0.8rem; font-weight: bold; margin-bottom: 6px;">${drink.strAlcoholic} • ${drink.strGlass}</div>
                        <div style="font-size: 0.82rem; color: #aaa; margin-bottom: 6px;"><strong>Ingredients:</strong> ${ingredients.join(', ')}</div>
                        <div style="font-size: 0.82rem; color: #ddd; line-height: 1.4;">${drink.strInstructions}</div>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`${drink.strDrink}. ${drink.strInstructions}`, html);
        })
        .catch(() => handleVaiiDataOutput("Cocktail recipe search failed.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Cocktail database network error.</div>`));
}

function fetchClientIPLookup() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Querying network parameters...</div>`;
    fetch("https://ipwho.is/")
        .then(res => res.json())
        .then(data => {
            if (data.success === false) throw new Error(data.message || "IP lookup failed");
            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #673ab7; text-align: left;">
                    <div style="font-size: 0.75rem; color: #673ab7; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">🌐 Public IP Telemetry</div>
                    <div style="font-size: 1.3rem; font-weight: bold; color: #fff; margin-bottom: 8px;">${data.ip}</div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 0.85rem; color: #ccc; border-top: 1px solid #2a2a2a; padding-top: 10px;">
                        <div><strong>📡 ISP:</strong> ${data.connection?.isp || data.connection?.org || "N/A"}</div>
                        <div><strong>📍 Location:</strong> ${data.city || "N/A"}, ${data.region || "N/A"}</div>
                        <div><strong>🏳️ Country:</strong> ${data.country || "N/A"} (${data.country_code || "N/A"})</div>
                        <div><strong>📮 Postal:</strong> ${data.postal || "N/A"}</div>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`Your public IP is ${data.ip} (${data.city || "Unknown"}, ${data.country || "Unknown"}).`, html);
        })
        .catch(err => {
            handleVaiiDataOutput("Network IP resolution failed.", `
                <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">
                    IP address query failed. Please verify network connectivity.
                </div>
            `);
        });
}

function fetchSongTrack(songQuery) {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Searching music library for "${songQuery}"...</div>`;
    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(songQuery)}&entity=song&limit=10`)
        .then(res => res.json())
        .then(data => {
            const results = Array.isArray(data.results) ? data.results : [];
            if (results.length === 0) {
                return handleVaiiDataOutput("No song track found for " + songQuery, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No songs found for "${songQuery}".</div>`);
            }
            const track = results.find(result =>
                typeof result.previewUrl === "string" && result.previewUrl.trim()
            ) || results[0];
            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #1db954; text-align: left;">
                    <div style="display: flex; gap: 15px; align-items: center; margin-bottom: 12px;">
                        <img src="${track.artworkUrl100}" style="width: 75px; height: 75px; border-radius: 8px; object-fit: cover; border: 1px solid #333;">
                        <div>
                            <div style="font-size: 1.15rem; font-weight: bold; color: #fff;">🎵 ${track.trackName}</div>
                            <div style="color: #1db954; font-size: 0.9rem; font-weight: 500;">${track.artistName}</div>
                            <div style="color: #888; font-size: 0.78rem; margin-top: 2px;">${track.collectionName || 'Single'} (${new Date(track.releaseDate).getFullYear()})</div>
                        </div>
                    </div>
                    ${track.previewUrl ? `
                        <div style="margin-top: 8px;">
                            <span style="font-size: 0.75rem; color: #aaa; text-transform: uppercase; font-weight: bold; display: block; margin-bottom: 4px;">30s Audio Preview:</span>
                            <audio controls style="width: 100%; height: 36px; border-radius: 6px;" src="${track.previewUrl}"></audio>
                        </div>
                    ` : ''}
                    <a href="${track.trackViewUrl}" target="_blank" style="display: block; margin-top: 10px; color: #4da3ff; text-decoration: none; font-size: 0.82rem; font-weight: bold;">Listen full track on Apple Music ↗</a>
                </div>
            `;
            handleVaiiDataOutput(`Found ${track.trackName} by ${track.artistName}.`, html);
        })
        .catch(() => handleVaiiDataOutput("Music lookup failed. Network error.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Music search failed. Network error.</div>`));
}

function fetchAniListMedia(title, mediaType = "ANIME") {
    const isAnime = (mediaType === "ANIME");
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Querying AniList ${isAnime ? 'anime' : 'manga'} data...</div>`;

    const query = `
        query ($search: String, $type: MediaType) {
            Media (search: $search, type: $type, sort: POPULARITY_DESC) {
                id
                title {
                    romaji
                    english
                }
                coverImage {
                    large
                }
                averageScore
                episodes
                chapters
                status
                genres
                description(asHtml: false)
                staff(perPage: 1) {
                    nodes {
                        name {
                            full
                        }
                    }
                }
            }
        }
    `;

    const variables = {
        search: title,
        type: mediaType
    };

    fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        },
        body: JSON.stringify({ query, variables })
    })
    .then(res => res.json())
    .then(resData => {
        const media = resData.data?.Media;
        if (!media) {
            return handleVaiiDataOutput(`No ${isAnime ? 'anime' : 'manga'} found for ${title}`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No ${isAnime ? 'anime' : 'manga'} entry found for "${title}".</div>`);
        }

        const displayTitle = media.title.english || media.title.romaji;
        const genres = (media.genres || []).join(", ");
        const score = media.averageScore ? (media.averageScore / 10).toFixed(1) : 'N/A';
        const countInfo = isAnime 
            ? `${media.episodes || '?'} eps` 
            : `${media.chapters ? media.chapters + ' chapters' : 'Ongoing'}`;
        const authorInfo = (!isAnime && media.staff?.nodes?.[0]?.name?.full)
            ? `<div style="color: #bc223b; font-size: 0.82rem; font-weight: 500; margin-bottom: 4px;">✍️ By ${media.staff.nodes[0].name.full}</div>`
            : '';

        let cleanDesc = (media.description || 'No description provided.')
            .replace(/<[^>]*>/g, '')
            .replace(/\n\n/g, ' ')
            .trim();

        const borderColor = isAnime ? "#2e51a2" : "#bc223b";
        const icon = isAnime ? "⛩️" : "📚";

        const html = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid ${borderColor}; text-align: left; display: flex; gap: 15px;">
                ${media.coverImage?.large ? `<img src="${media.coverImage.large}" style="width: 95px; border-radius: 8px; object-fit: cover; border: 1px solid #333;">` : ''}
                <div>
                    <div style="font-size: 1.15rem; font-weight: bold; color: #fff; margin-bottom: 3px;">${icon} ${displayTitle}</div>
                    <div style="color: #ffc107; font-size: 0.85rem; margin-bottom: 4px;">⭐ Score: ${score} / 10 | ${countInfo} (${media.status ? media.status.replace(/_/g, ' ') : 'Unknown'})</div>
                    ${authorInfo}
                    <div style="color: #aaa; font-size: 0.78rem; margin-bottom: 8px;">Genres: ${genres || 'N/A'}</div>
                    <div style="color: #ccc; font-size: 0.86rem; line-height: 1.4; max-height: 110px; overflow-y: auto;">${cleanDesc}</div>
                </div>
            </div>
        `;
        handleVaiiDataOutput(`${displayTitle}, score is ${score}. ${cleanDesc}`, html);
    })
    .catch(err => {
        console.error("AniList API Error:", err);
        handleVaiiDataOutput(`${isAnime ? 'Anime' : 'Manga'} lookup failed. Network error.`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">${isAnime ? 'Anime' : 'Manga'} lookup failed. Network error. Please try again.</div>`);
    });
}

function fetchPokemonEntry(pokeName) {
    const cleanName = pokeName.toLowerCase().trim().replace(/\s+/g, '-');
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Fetching Pokédex telemetry...</div>`;
    fetch(`https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(cleanName)}`)
        .then(res => {
            if (!res.ok) throw new Error("Pokemon not found");
            return res.json();
        })
        .then(p => {
            const types = p.types.map(t => `<span style="background: #333; padding: 2px 8px; border-radius: 4px; font-size: 0.78rem; text-transform: capitalize; color: #ffcb05; font-weight: bold;">${t.type.name}</span>`).join(' ');
            const sprite = p.sprites.other?.['official-artwork']?.front_default || p.sprites.front_default;
            const stats = p.stats.map(s => `<div style="font-size: 0.78rem; color: #bbb;"><strong style="text-transform: capitalize;">${s.stat.name.replace('-', ' ')}:</strong> ${s.base_stat}</div>`).join('');
            
            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ffcb05; text-align: left;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <div>
                            <div style="font-size: 1.3rem; font-weight: bold; text-transform: capitalize; color: #fff;">⚡ #${p.id} ${p.name}</div>
                            <div style="display: flex; gap: 6px; margin-top: 6px;">${types}</div>
                        </div>
                        ${sprite ? `<img src="${sprite}" style="width: 85px; height: 85px; object-fit: contain;">` : ''}
                    </div>
                    <div style="border-top: 1px solid #2a2a2a; padding-top: 10px; margin-top: 6px; display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
                        <div style="font-size: 0.78rem; color: #bbb;"><strong>Height:</strong> ${(p.height / 10).toFixed(1)} m</div>
                        <div style="font-size: 0.78rem; color: #bbb;"><strong>Weight:</strong> ${(p.weight / 10).toFixed(1)} kg</div>
                        ${stats}
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`Pokemon #${p.id} ${p.name}. Type: ${p.types.map(t => t.type.name).join(', ')}.`, html);
        })
        .catch(() => handleVaiiDataOutput(`Pokemon "${pokeName}" not found.`, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Pokémon "${pokeName}" not found in Pokédex index.</div>`));
}

function fetchOpenLibraryBook(bookTitle) {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Querying Open Library archives...</div>`;
    fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(bookTitle)}&limit=1`)
        .then(res => res.json())
        .then(data => {
            if (!data.docs || data.docs.length === 0) {
                return handleVaiiDataOutput("No book found for " + bookTitle, `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No book found for "${bookTitle}".</div>`);
            }
            const book = data.docs[0];
            const author = (book.author_name || ['Unknown Author']).join(', ');
            const coverUrl = book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-M.jpg` : null;
            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #e1ad01; text-align: left; display: flex; gap: 15px;">
                    ${coverUrl ? `<img src="${coverUrl}" style="width: 85px; border-radius: 6px; object-fit: cover; border: 1px solid #333;">` : ''}
                    <div>
                        <div style="font-size: 1.2rem; font-weight: bold; color: #fff;">📖 ${book.title}</div>
                        <div style="color: #e1ad01; font-size: 0.9rem; margin-bottom: 6px;">✍️ By ${author}</div>
                        <div style="color: #aaa; font-size: 0.82rem; line-height: 1.4;">
                            📅 First Published: ${book.first_publish_year || 'Unknown'}<br>
                            📄 Pages: ${book.number_of_pages_median || 'N/A'}<br>
                            ⭐ Editions: ${book.edition_count || 1}
                        </div>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(`Found ${book.title} by ${author}, first published in ${book.first_publish_year || 'unknown year'}.`, html);
        })
        .catch(() => handleVaiiDataOutput("Book archive lookup failed.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Open Library search failed. Network error.</div>`));
}

function fetchTriviaQuestion() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Generating trivia question...</div>`;
    fetch(`https://opentdb.com/api.php?amount=1&type=multiple`)
        .then(res => res.json())
        .then(data => {
            if (!data.results || data.results.length === 0) {
                return handleVaiiDataOutput("Could not load a trivia question.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">Could not load trivia question. Try again!</div>`);
            }
            const q = data.results[0];
            const questionText = decodeHTMLEntities(q.question);
            const correctAnswer = decodeHTMLEntities(q.correct_answer);
            const incorrectAnswers = q.incorrect_answers.map(a => decodeHTMLEntities(a));
            
            const allChoices = [...incorrectAnswers, correctAnswer].sort(() => Math.random() - 0.5);

            let buttonsHtml = allChoices.map((choice) => {
                return `<button class="trivia-choice-btn" data-correct="${choice === correctAnswer}" style="background: #2a2a2a; border: 1px solid #444; color: #fff; padding: 10px 14px; border-radius: 6px; font-size: 0.9rem; cursor: pointer; text-align: left; transition: background 0.15s ease; width: 100%;">${choice}</button>`;
            }).join('');

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ff007f; text-align: left;">
                    <div style="font-size: 0.75rem; color: #ff007f; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">🎯 Trivia [${q.category}] • ${q.difficulty.toUpperCase()}</div>
                    <div style="font-size: 1.1rem; font-weight: bold; color: #fff; margin-bottom: 14px; line-height: 1.4;">${questionText}</div>
                    <div id="trivia-choices-box" style="display: flex; flex-direction: column; gap: 8px;">
                        ${buttonsHtml}
                    </div>
                    <div id="trivia-result-box" style="margin-top: 12px; font-weight: bold; font-size: 0.95rem; display: none;"></div>
                </div>
            `;

            handleVaiiDataOutput(`Trivia: ${questionText}`, html, () => {
                document.querySelectorAll('.trivia-choice-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        const isCorrect = e.currentTarget.getAttribute('data-correct') === 'true';
                        const resBox = document.getElementById('trivia-result-box');
                        document.querySelectorAll('.trivia-choice-btn').forEach(b => {
                            b.disabled = true;
                            if (b.getAttribute('data-correct') === 'true') {
                                b.style.background = '#28a745';
                                b.style.borderColor = '#28a745';
                            } else {
                                b.style.opacity = '0.5';
                            }
                        });

                        if (isCorrect) {
                            e.currentTarget.style.background = '#28a745';
                            resBox.style.color = '#28a745';
                            resBox.innerText = `🎉 Correct! The answer was "${correctAnswer}".`;
                            speakText(`Correct! The answer was ${correctAnswer}`);
                        } else {
                            e.currentTarget.style.background = '#dc3545';
                            resBox.style.color = '#dc3545';
                            resBox.innerText = `❌ Incorrect! The correct answer was "${correctAnswer}".`;
                            speakText(`Incorrect! The correct answer was ${correctAnswer}`);
                        }
                        resBox.style.display = 'block';
                    });
                });
            });
        })
        .catch(() => handleVaiiDataOutput("Trivia service unavailable.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Open Trivia service unavailable. Please retry.</div>`));
}

function fetchGameDeals() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Tracking top free games & discounts...</div>`;
    
    fetch(`https://www.cheapshark.com/api/1.0/deals?sortBy=Savings&pageSize=5`)
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        })
        .then(deals => {
            if (!Array.isArray(deals) || deals.length === 0) {
                return handleVaiiDataOutput("No active game deals found.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No active game deals found right now.</div>`);
            }

            let dealsHtml = "";
            deals.slice(0, 3).forEach(deal => {
                const isFree = parseFloat(deal.salePrice) === 0;
                const priceLabel = isFree 
                    ? `<span style="color: #00e676; font-weight: bold;">FREE</span>` 
                    : `<span style="color: #28a745; font-weight: bold;">$${deal.salePrice}</span>`;
                
                dealsHtml += `
                    <div style="background: #252525; padding: 12px; border-radius: 8px; margin-bottom: 8px; display: flex; gap: 12px; align-items: center;">
                        <img src="${deal.thumb}" style="width: 80px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid #333;">
                        <div style="flex: 1;">
                            <div style="font-weight: bold; font-size: 0.95rem; color: #fff;">${deal.title}</div>
                            <div style="font-size: 0.8rem; color: #aaa; margin-top: 2px;">
                                ${priceLabel} <span style="text-decoration: line-through; color: #777; margin-left: 4px;">$${deal.normalPrice}</span> • <span style="color: #ff9800;">${Math.round(deal.savings)}% OFF</span>
                            </div>
                            <a href="https://www.cheapshark.com/redirect?dealID=${deal.dealID}" target="_blank" style="display: inline-block; margin-top: 4px; color: #4da3ff; font-size: 0.78rem; font-weight: bold; text-decoration: none;">View Game Deal ↗</a>
                        </div>
                    </div>
                `;
            });

            const html = `
                <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #00e676; text-align: left;">
                    <div style="font-size: 0.8rem; color: #00e676; text-transform: uppercase; font-weight: bold; margin-bottom: 10px;">🎮 Top PC Gaming Freebies & Deals</div>
                    ${dealsHtml}
                </div>
            `;
            handleVaiiDataOutput("Here are the top gaming freebies and discounts.", html);
        })
        .catch(err => {
            console.error("CheapShark deals error:", err);
            handleVaiiDataOutput("Game deals lookup failed.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Gaming deals feed network error. Please try again.</div>`);
        });
}

function fetchDadJoke() {
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Fetching joke...</div>`;
    fetch('https://icanhazdadjoke.com/', {
        headers: { 'Accept': 'application/json' }
    })
    .then(res => res.json())
    .then(data => {
        if (!data || !data.joke) {
            return handleVaiiDataOutput("Why did the chicken cross the road? To get to the other side!", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">Why did the chicken cross the road? To get to the other side!</div>`);
        }
        const html = `
            <div style="background: #1a1a1a; padding: 16px; border-radius: 12px; border-left: 4px solid #ff9800; text-align: left;">
                <div style="font-size: 0.75rem; color: #ff9800; text-transform: uppercase; font-weight: bold; margin-bottom: 6px;">😂 Dad Joke</div>
                <div style="font-size: 1.15rem; font-weight: 500; color: #fff; line-height: 1.45;">"${data.joke}"</div>
            </div>
        `;
        handleVaiiDataOutput(data.joke, html);
    })
    .catch(() => handleVaiiDataOutput("Joke lookup failed.", `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">Joke service error.</div>`));
}

async function executeVisionAnalysis(promptText) {
    if (blockGeminiDuringAssessment()) return;
    if (!activeImageBase64) return;

    const apiKey = getActiveGeminiKey();
    if (output) {
        output.innerHTML = `
            <div class="generation-status">
                <div class="loader-spinner"></div>
                <span style="color: #eee; font-size: 0.9rem;">VAII vision engine is processing image parameters...</span>
            </div>
        `;
    }

    let descriptionResult = null;
    let successfulModel = null;
    let lastError = null;
    const deadline = Date.now() + GEMINI_FALLBACK_TIMEOUT_MS;

    // Use Gemini models from baseline fallback tree
    const visionModels = BASELINE_FALLBACK_TREE.filter(m => m.id.startsWith("gemini"));

    for (const model of visionModels) {
        try {
            const bodyPayload = {
                contents: [{
                    parts: [
                        { text: promptText },
                        {
                            inline_data: {
                                mime_type: activeImageMimeType || "image/jpeg",
                                data: activeImageBase64
                            }
                        }
                    ]
                }]
            };

            const data = await requestGeminiModel(model, apiKey, bodyPayload, deadline);

            if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
                descriptionResult = data.candidates[0].content.parts[0].text;
                successfulModel = model.name;
                break;
            }
            throw new Error("Gemini returned no text for the image request.");
        } catch (err) {
            lastError = err.message;
            console.warn(`Vision request failed on ${model.id}:`, err);
            if (Date.now() >= deadline) break;
            continue;
        }
    }

    if (descriptionResult) {
        const finalHtml = `
            <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #007bff; text-align: left;">
                <div style="font-size: 0.75rem; color: #888; text-transform: uppercase; font-weight: bold; margin-bottom: 8px; letter-spacing: 0.5px;">Image Analysis Output (${successfulModel})</div>
                <div style="color: #eee; font-size: 0.95rem; line-height: 1.5; white-space: pre-wrap;">${descriptionResult}</div>
            </div>
        `;
        handleVaiiDataOutput(descriptionResult, finalHtml);
        if (typeof clearActiveImage === "function") {
            clearActiveImage();
        }
    } else {
        const errorHtml = `
            <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;">
                <div style="font-size: 0.75rem; color: #ff4d4d; text-transform: uppercase; font-weight: bold; margin-bottom: 8px;">⚠️ Google API Error</div>
                <div style="color: #eee; font-size: 0.95rem; line-height: 1.5;">${escapeHtml(lastError || "All Gemini vision models failed to respond.")}</div>
            </div>
        `;
        handleVaiiDataOutput("Gemini vision request failed.", errorHtml);
    }
}

function runMarketExecution(ticker) {
    const cleanTicker = ticker.trim().toLowerCase();
    if (["btc", "bitcoin", "eth", "ethereum", "sol", "solana"].includes(cleanTicker)) {
        handleCryptoQuery(ticker);
        return;
    }

    const safeTicker = ticker.trim().toUpperCase();
    const htmlOutput = `
        <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #6f42c1; text-align: left;">
            <strong>📈 Stock Ticker: ${escapeHtml(safeTicker)}</strong><br>
            <span style="color: #aaa; font-size: 0.9rem;">To view deep market assets, open the link directly:</span>
            <a href="https://finance.yahoo.com/quote/${encodeURIComponent(safeTicker)}" target="_blank" rel="noopener noreferrer">Open Yahoo Finance ↗</a>
        </div>
    `;
    handleVaiiDataOutput(`I found the stock ticker ${safeTicker}.`, htmlOutput);
}

function executeImageGeneration(imagePrompt) {
    if (ttsBtn) ttsBtn.style.display = 'flex';
    if (routingWarning) routingWarning.style.display = "none"; 
    output.innerHTML = `
        <div style="color: #888; font-style: italic; margin-bottom: 12px; font-size: 0.9rem; line-height: 1.4;">🎨 Generating artwork for "${imagePrompt}"...</div>
        <div class="generation-status" id="image-loader">
            <div class="loader-spinner"></div>
            <span style="color: #eee; font-size: 0.9rem;">Assembling pixels...</span>
        </div>
    `;
    const seed = Math.floor(Math.random() * 1000000);
    const imageUrl = `https://image.pollinations.ai/p/${encodeURIComponent(imagePrompt)}?width=1080&height=1080&nologo=true&seed=${seed}`;
    const img = new Image();
    img.src = imageUrl;
    img.style.width = "100%";
    img.style.borderRadius = "8px";
    img.style.marginTop = "10px";
    img.style.display = "none";
    img.style.boxShadow = "0 4px 15px rgba(0,0,0,0.5)";
    img.onload = function() {
        document.getElementById("image-loader")?.remove();
        img.style.display = "block";
    };
    output.appendChild(img);
}

function launchTargetUrl(url) {
    if (routingWarning) routingWarning.style.display = "block"; 
    const htmlOutput = `
        <div class="news-header-msg" style="color: #888; font-style: italic; margin-bottom: 4px; font-size: 0.9rem; line-height: 1.4;">Navigating to external web link...</div>
        <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #007bff; text-align: left; margin-bottom: 15px;">
            🔗 <strong>Address:</strong> <span style="color: #4da3ff; word-break: break-all;">${url}</span>
        </div>
        <a href="${url}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #007bff; border-radius: 6px; padding: 10px 14px; color: white; text-decoration: none; font-weight: bold; font-size: 0.95rem;">
            <span>Launch Link</span>
            <span>Open Site ↗</span>
        </a>
    `;
    handleVaiiDataOutput("Opening link.", htmlOutput);
    window.open(url, '_blank');
}


// ==========================================
// GEMINI DIRECT CHAT ENGINE
// ==========================================
function blockGeminiDuringAssessment() {
    if (!getAssessmentState().active) return false;
    handleVaiiDataOutput("Gemini unavailable", '<div role="alert" style="padding:12px;color:#f0c674;">Gemini is unavailable while you are taking an assessment. Submit the assessment to use it again.</div>');
    return true;
}

async function executeGeminiDirectChat(promptText) {
    if (blockGeminiDuringAssessment()) return;
    const hasImage = !!activeImageBase64;
    const cleanPrompt = (promptText && promptText.trim()) ? promptText.trim() : (hasImage ? "Describe this image in detail and answer any questions." : "");
    if (!cleanPrompt && !hasImage) return;

    const selectedModel = availableGeminiModels.find(model => model.id === geminiModelSelect?.value);
    if (!selectedModel) {
        if (geminiModelStatus) geminiModelStatus.textContent = "Wait for the model list to load, then choose a chat model.";
        return;
    }

    const userParts = [{ text: cleanPrompt }];
    if (hasImage) {
        userParts.push({
            inlineData: {
                mimeType: activeImageMimeType || "image/jpeg",
                data: activeImageBase64
            }
        });
        // Clear preview after attaching to chat turn
        if (typeof imageClearBtn !== "undefined" && imageClearBtn) {
            imageClearBtn.click();
        } else {
            activeImageBase64 = null;
            activeImageMimeType = null;
            if (typeof imagePreviewContainer !== "undefined" && imagePreviewContainer) {
                imagePreviewContainer.style.display = "none";
            }
        }
    }

    chatHistory.push({
        role: "user",
        parts: userParts
    });

    renderFullChatLogBubble();

    const loadingDiv = document.createElement("div");
    loadingDiv.className = "generation-status";
    loadingDiv.innerHTML = `<div class="loader-spinner"></div> Connecting to Gemini Ecosystem...`;
    if (output) {
        output.appendChild(loadingDiv);
        output.scrollTop = output.scrollHeight;
    }

    const apiKey = getActiveGeminiKey();
    const customInstructions = localStorage.getItem("vaii_gemini_instructions") || "";
    const systemInstructions = [
        customInstructions.trim(),
        VAII_GEMINI_SYSTEM_INSTRUCTION
    ].filter(Boolean).join("\n\n");

    let responseText = null;
    let lastError = null;
    const deadline = Date.now() + GEMINI_FALLBACK_TIMEOUT_MS;
    const bodyPayload = {
        contents: chatHistory.map(msg => ({
            role: msg.role === "user" ? "user" : "model",
            parts: msg.parts
        })),
        systemInstruction: {
            parts: [{ text: systemInstructions }]
        }
    };

    try {
        const data = await requestGeminiModel(selectedModel, apiKey, bodyPayload, deadline);
        if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
            responseText = data.candidates[0].content.parts[0].text;
        } else {
            throw new Error("Gemini returned no text for the chat request.");
        }
    } catch (err) {
        lastError = err.message;
        console.warn(`Gemini request failed on ${selectedModel.id}:`, err);
    }

    loadingDiv.remove();

    if (responseText) {
        chatHistory.push({
            role: "model",
            parts: [{ text: responseText }],
            activeModelName: selectedModel.name
        });
        renderFullChatLogBubble();
        saveCurrentSessionState();
    } else {
        if (output) {
            output.innerHTML += `
                <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; margin-top: 10px; text-align: left;">
                    <div style="font-weight: bold; color: #ff4d4d;">⚠️ Generation Failure</div>
                    <div style="color: #ddd; font-size: 0.9rem; margin-top: 4px;">${escapeHtml(lastError || "The selected Gemini model failed to respond.")} Check that your Gemini API key is valid and enabled for the Gemini API.</div>
                </div>
            `;
            output.scrollTop = output.scrollHeight;
        }
    }
}

// ==========================================
// 8. MASTER ROUTING PIPELINE (VAII NATIVE)
// ==========================================
async function handleHackerNewsCommand(topic = "") {
    const cleanTopic = topic.trim();
    const search = new URLSearchParams({
        tags: cleanTopic ? "story" : "front_page",
        hitsPerPage: "20"
    });
    if (cleanTopic) search.set("query", cleanTopic);

    const title = cleanTopic ? `Hacker News: ${cleanTopic}` : "Hacker News Top Stories";
    handleVaiiDataOutput(title, '<div class="generation-status"><div class="loader-spinner"></div> Loading Hacker News stories...</div>');

    try {
        const response = await fetch(`https://hn.algolia.com/api/v1/search?${search}`);
        if (!response.ok) throw new Error(`Hacker News search returned ${response.status}.`);
        const data = await response.json();
        if (!Array.isArray(data.hits)) throw new Error("Hacker News returned an invalid stories response.");

        const stories = data.hits.filter(story =>
            story && typeof story.objectID === "string" && typeof story.title === "string"
        );
        window._vaiiHNHits = stories;
        const storyCards = stories.map((story, index) => {
            let domain = "news.ycombinator.com";
            try {
                if (story.url) domain = new URL(story.url).hostname.replace(/^www\./, "");
            } catch {}
            const points = Number.isFinite(Number(story.points)) ? Number(story.points) : 0;
            const comments = Number.isFinite(Number(story.num_comments)) ? Number(story.num_comments) : 0;
            return `
                <button type="button" onclick="const item = window._vaiiHNHits?.[${index}]; if (item) window.openVAIIHackerNewsView(item.objectID, item.title, item.url, item.points, item.author);" style="display:block;width:100%;text-align:left;background:#202020;border:1px solid #333;border-radius:7px;padding:12px;color:#eee;cursor:pointer;">
                    <div style="font-size:.92rem;font-weight:600;line-height:1.4;margin-bottom:7px;">${escapeHtml(story.title)}</div>
                    <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:.74rem;color:#999;">
                        <span style="color:#ff9944;font-weight:700;">▲ ${points} points</span>
                        <span>💬 ${comments} comments</span>
                        <span>${escapeHtml(domain)}</span>
                        <span>by ${escapeHtml(story.author || "hn")}</span>
                    </div>
                </button>
            `;
        }).join("");

        handleVaiiDataOutput(title, `
            <section style="background:#181818;border:1px solid #ff6600;border-radius:10px;padding:14px;color:#eee;">
                <strong style="display:block;color:#ff6600;margin-bottom:12px;">🟠 ${escapeHtml(title)}</strong>
                <div style="display:grid;gap:8px;max-height:560px;overflow-y:auto;">
                    ${storyCards || '<div style="color:#aaa;padding:12px 0;">No Hacker News stories found.</div>'}
                </div>
            </section>
        `);
    } catch (error) {
        console.error("Hacker News lookup failed:", error);
        handleVaiiDataOutput(title, `<div style="color:#ff9a9a;padding:12px;">⚠️ Could not load Hacker News stories: ${escapeHtml(error.message || String(error))}</div>`);
    }
}

function runInfoExecution(query) {

    // ==========================================
    // HTML VIEWER & LIVE SANDBOX ROUTER
    // ==========================================
    const trimmedQ = query.trim();
    const hackerNewsCommand = trimmedQ.match(/^(?:\/)?hn(?:\s+([\s\S]*))?$/i);
    if (hackerNewsCommand) {
        void handleHackerNewsCommand(hackerNewsCommand[1] || "");
        return;
    }

    const argumentCommand = trimmedQ.match(/^(?:\/)?(convert|timer|repo|github|movie|film|tickets?|stream|watch|define|country|flag\s+of|drink|song|music|track|play|anime|book|novel|open)(?:\s+([\s\S]*))?$/i);
    if (argumentCommand) {
        const command = argumentCommand[1].toLowerCase().replace(/\s+/g, " ");
        const argument = (argumentCommand[2] || "").trim();
        const help = {
            convert: {
                title: "Currency Conversion",
                icon: "💱",
                color: "#28a745",
                description: "Provide two supported currencies and an optional amount (defaults to 1).",
                syntax: "convert [amount] [from-currency] to [currency]",
                formats: "Use to/in/into with ISO codes (USD, EUR, GBP, JPY) or $, €, £, ¥; the amount is optional.",
                examples: "convert 100 USD to EUR<br>convert $50 to GBP"
            },
            timer: {
                title: "Timer",
                icon: "⏱️",
                color: "#ff9800",
                description: "Set a countdown duration using hours, minutes, or seconds.",
                syntax: "timer [duration]",
                formats: "Combine numeric values with h, m, and s units; use stopwatch to count up.",
                examples: "timer 5m<br>timer 1m30s<br>timer 2h"
            },
            repo: {
                title: "GitHub Repository Inspector",
                icon: "🐙",
                color: "#4da3ff",
                description: "Provide a public GitHub repository in owner/repository format.",
                syntax: "repo [owner/repository]",
                formats: "Use one owner name, a slash, and one repository name.",
                examples: "repo facebook/react<br>repo vercel/next.js"
            },
            github: {
                title: "GitHub Repository Inspector",
                icon: "🐙",
                color: "#4da3ff",
                description: "Provide a public GitHub repository in owner/repository format.",
                syntax: "github [owner/repository]",
                formats: "Use one owner name, a slash, and one repository name.",
                examples: "github facebook/react<br>github vercel/next.js"
            },
            movie: {
                title: "Movie and Media Search",
                icon: "🎬",
                color: "#e50914",
                description: "Enter a movie or show title to find details and viewing links.",
                syntax: "movie [title]",
                formats: "Use a title or distinctive part of a title.",
                examples: "movie Inception · movie The Matrix"
            },
            film: {
                title: "Movie and Media Search",
                icon: "🎬",
                color: "#e50914",
                description: "Enter a movie or show title to find details and viewing links.",
                syntax: "film [title]",
                formats: "Use a title or distinctive part of a title.",
                examples: "film Inception · film The Matrix"
            },
            tickets: {
                title: "Movie and Media Search",
                icon: "🎟️",
                color: "#e50914",
                description: "Enter a movie or show title to find details and ticket links.",
                syntax: "tickets [title]",
                formats: "Use a movie or show title.",
                examples: "tickets Superman · tickets The Avengers"
            },
            ticket: {
                title: "Movie and Media Search",
                icon: "🎟️",
                color: "#e50914",
                description: "Enter a movie or show title to find details and ticket links.",
                syntax: "ticket [title]",
                formats: "Use a movie or show title.",
                examples: "ticket Superman · ticket The Avengers"
            },
            stream: {
                title: "Movie and Media Search",
                icon: "📺",
                color: "#007bff",
                description: "Enter a movie or show title to find details and streaming links.",
                syntax: "stream [title]",
                formats: "Use a movie or show title; use stream song [title] to find music.",
                examples: "stream Interstellar · stream song Blinding Lights"
            },
            watch: {
                title: "Movie and Media Search",
                icon: "📺",
                color: "#007bff",
                description: "Enter a movie or show title to find details and streaming links.",
                syntax: "watch [title]",
                formats: "Use a movie or show title.",
                examples: "watch The Matrix · watch Interstellar"
            },
            define: {
                title: "Dictionary Lookup",
                icon: "📖",
                color: "#8bc34a",
                description: "Provide one word to look up its definition and pronunciation.",
                syntax: "define [word]",
                formats: "Use a single English word.",
                examples: "define serendipity · define ephemeral"
            },
            country: {
                title: "Country Information",
                icon: "🌍",
                color: "#4da3ff",
                description: "Provide a country name to look up its flag and details.",
                syntax: "country [country-name]",
                formats: "Use a common or official country name.",
                examples: "country Japan · country Brazil"
            },
            "flag of": {
                title: "Country Information",
                icon: "🌍",
                color: "#4da3ff",
                description: "Provide a country name to look up its flag and details.",
                syntax: "flag of [country-name]",
                formats: "Use a common or official country name.",
                examples: "flag of Japan · flag of Brazil"
            },
            drink: {
                title: "Cocktail Recipe Search",
                icon: "🍸",
                color: "#e91e63",
                description: "Provide a cocktail name to find its recipe, or request a random drink.",
                syntax: "drink [cocktail-name]",
                formats: "Use a cocktail name; random drink does not need an argument.",
                examples: "drink Margarita · drink Mojito"
            },
            song: {
                title: "Music Search",
                icon: "🎵",
                color: "#1db954",
                description: "Provide a song title or artist to find track details.",
                syntax: "song [title or artist]",
                formats: "Use a song title, artist name, or both.",
                examples: "song Bohemian Rhapsody · song Daft Punk One More Time"
            },
            music: {
                title: "Music Search",
                icon: "🎵",
                color: "#1db954",
                description: "Provide a song title or artist to find track details.",
                syntax: "music [title or artist]",
                formats: "Use a song title, artist name, or both.",
                examples: "music Blinding Lights · music Daft Punk"
            },
            track: {
                title: "Music Search",
                icon: "🎵",
                color: "#1db954",
                description: "Provide a song title or artist to find track details.",
                syntax: "track [title or artist]",
                formats: "Use a song title, artist name, or both.",
                examples: "track Starboy · track Adele Hello"
            },
            play: {
                title: "Music Search",
                icon: "🎵",
                color: "#1db954",
                description: "Provide a song title or artist to find a preview and listening links.",
                syntax: "play [title or artist]",
                formats: "Use a song title, artist name, or both.",
                examples: "play Blinding Lights · play Queen Bohemian Rhapsody"
            },
            anime: {
                title: "Anime Search",
                icon: "🍥",
                color: "#ff9800",
                description: "Provide an anime title to look up its series information.",
                syntax: "anime [title]",
                formats: "Use the series title or a distinctive part of it.",
                examples: "anime Attack on Titan · anime Naruto"
            },
            book: {
                title: "Book Search",
                icon: "📚",
                color: "#9c27b0",
                description: "Provide a book title or author to search the catalog.",
                syntax: "book [title or author]",
                formats: "Use a book title, author name, or both.",
                examples: "book The Hobbit · book Jane Austen"
            },
            novel: {
                title: "Book Search",
                icon: "📚",
                color: "#9c27b0",
                description: "Provide a book title or author to search the catalog.",
                syntax: "novel [title or author]",
                formats: "Use a book title, author name, or both.",
                examples: "novel The Hobbit · novel Jane Austen"
            },
            open: {
                title: "Open a Website",
                icon: "🔗",
                color: "#4da3ff",
                description: "Provide a website name or domain to open it in your browser.",
                syntax: "open [website or domain]",
                formats: "Use a site name (for example, Wikipedia) or a domain (for example, example.com).",
                examples: "open Wikipedia · open example.com"
            }
        }[command];

        let invalidArgument = !argument ||
            (trimmedQ.startsWith("/") && !["repo", "github", "movie", "timer", "play", "song", "music", "track"].includes(command));
        if (!invalidArgument && (command === "repo" || command === "github")) {
            invalidArgument = !/^[^/\s]+\/[^/\s]+$/.test(argument);
        } else if (!invalidArgument && command === "timer") {
            const duration = argument.match(/^(?:(\d+)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?\s*(?:(\d+)\s*s(?:ec(?:onds?)?)?)?$/i);
            invalidArgument = argument.toLowerCase() !== "stopwatch" &&
                (!duration || (!duration[1] && !duration[2] && !duration[3]) ||
                (Number(duration[1] || 0) * 3600 + Number(duration[2] || 0) * 60 + Number(duration[3] || 0) === 0));
        } else if (!invalidArgument && command === "convert") {
            const currencyQuery = argument.replace(/^convert\s+/i, "");
            const currencyMatch = currencyQuery.match(/^(?:(\d+(?:\.\d+)?)\s*)?([A-Z]{3}|[$€£¥])\s+(?:to|in|into)\s+([A-Z]{3}|[$€£¥])$|^([$€£¥])\s*\d+(?:\.\d+)?\s+(?:to|in|into)\s+([A-Z]{3}|[$€£¥])$/i);
            if (currencyMatch) {
                const fromCode = CURRENCY_SYMBOL_MAP[(currencyMatch[2] || currencyMatch[4] || "").toUpperCase()] ||
                    (currencyMatch[2] || currencyMatch[4] || "").toUpperCase();
                const toCode = CURRENCY_SYMBOL_MAP[(currencyMatch[3] || currencyMatch[5] || "").toUpperCase()] ||
                    (currencyMatch[3] || currencyMatch[5] || "").toUpperCase();
                invalidArgument = !VALID_ISO_CURRENCIES.has(fromCode) || !VALID_ISO_CURRENCIES.has(toCode);
            } else {
                invalidArgument = true;
            }
        }

        if (invalidArgument) {
            const card = `
                <div style="background: #181818; border: 1px solid ${help.color}; border-radius: 8px; padding: 14px; margin-top: 10px;">
                    <strong style="color: ${help.color}; font-size: 0.95rem;">${help.icon} ${help.title}</strong>
                    <p style="color: #aaa; font-size: 0.82rem; margin: 8px 0;">${help.description}</p>
                    <div style="font-size: 0.8rem; color: #888; line-height: 1.6;">
                        Syntax: <code style="color: ${help.color};">${help.syntax}</code><br>
                        Formats: ${help.formats}<br>
                        Examples: <code style="color: #eee;">${help.examples}</code>
                    </div>
                </div>
            `;
            handleVaiiDataOutput(help.title, card);
            return;
        }
    }

    const isEditorCmd = /^(?:\/)?(?:html|editor|htmleditor)(?:\s+([\s\S]*))?$/i.exec(trimmedQ);
    if (isEditorCmd) {
        const payload = isEditorCmd[1] ? isEditorCmd[1].trim() : "";
        window.openVAIIHtmlEditor(payload);
        const card = '<div style="background: #181818; border: 1px solid #28a745; border-radius: 12px; padding: 16px; margin: 12px 0; color: #fff;">' +
            '<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">' +
                '<span style="background: #28a745; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;">HTML VIEWER</span>' +
                '<span style="font-size: 0.75rem; color: #28a745; font-weight: bold;">● Active Sandbox</span>' +
            '</div>' +
            '<div style="font-size: 0.95rem; font-weight: bold; color: #fff; margin-bottom: 6px;">HTML Sandbox Opened</div>' +
            '<div style="font-size: 0.8rem; color: #888; margin-bottom: 12px;">Interactive HTML editor and viewer is active. Check full-screen/theme warning advisories when rendering external code.</div>' +
            '<button onclick="window.openVAIIHtmlEditor()" style="width: 100%; background: #28a745; color: #fff; border: none; padding: 10px; border-radius: 6px; font-weight: bold; cursor: pointer;">Open HTML Sandbox View</button>' +
        '</div>';
        if (typeof handleVaiiDataOutput === "function") {
            handleVaiiDataOutput("", card);
        } else if (typeof output !== "undefined" && output) {
            output.innerHTML = card;
        }
        return;
    }


    // ==========================================
    // NATIVE TELEPHONY & MESSAGING PROTOCOLS
    // ==========================================
    
    const mathAnswer = evaluateSafeMath(query);
    if (getAssessmentState().isMath && mathAnswer) {
        handleVaiiDataOutput("Calculator unavailable", '<div role="status" style="padding:12px;color:#f0c674;">The calculator is unavailable while you are taking a math assessment. Submit the assessment to use it again.</div>');
        return;
    }

    // Catch math expressions directly
    if (mathAnswer) {
        const mathCard = '<div style="background: #181818; border: 1px solid #9c27b0; border-radius: 12px; padding: 16px; margin: 12px 0; color: #fff; font-family: sans-serif;">' +
            '<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">' +
                '<span style="background: #9c27b0; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;">CALCULATOR</span>' +
                '<span style="font-size: 0.75rem; color: #aaa;">' + mathAnswer.expr + '</span>' +
            '</div>' +
            '<div style="font-size: 1.8rem; font-weight: bold; color: #e1bee7; margin-bottom: 12px; font-family: monospace;">' +
                '= ' + mathAnswer.result +
            '</div>' +
            '<div style="display: flex; gap: 8px;">' +
                '<button onclick="navigator.clipboard.writeText(\'' + mathAnswer.result + '\'); alert(\'Copied result to clipboard!\');" style="flex: 1; background: #333; border: 1px solid #555; color: #fff; padding: 8px; border-radius: 6px; font-size: 0.8rem; cursor: pointer; font-weight: bold;">📋 Copy Result</button>' +
                '<button onclick="const el=document.getElementById(\'hub-input\'); if(el){ el.value=\'' + mathAnswer.result + ' \'; el.focus(); }" style="flex: 1; background: #9c27b0; border: none; color: #fff; padding: 8px; border-radius: 6px; font-size: 0.8rem; cursor: pointer; font-weight: bold;">Use in Next Calc</button>' +
            '</div>' +
        '</div>';
        if (typeof handleVaiiDataOutput === "function") { handleVaiiDataOutput("", mathCard); }
        else if (typeof output !== "undefined" && output) { output.innerHTML = mathCard; }
        return;
    }

    // Telephony & Messaging Router with fallback guidance cards
    const lowerQuery = query.trim().toLowerCase();
    
    // Call / Dial handler
    if (lowerQuery === "call" || lowerQuery === "/call" || lowerQuery === "dial" || lowerQuery === "/dial" || lowerQuery.startsWith("call ") || lowerQuery.startsWith("dial ") || lowerQuery.startsWith("/call ") || lowerQuery.startsWith("/dial ")) {
        const callMatch = query.trim().match(/^(?:\/call|\/dial|call|dial)\s+([\d\+\-\(\)\s\.\#\*]+)$/i);
        if (callMatch) {
            const rawNum = callMatch[1].trim();
            const cleanNum = rawNum.replace(/[^\d\+\#\*]/g, "");
            const telUri = "tel:" + cleanNum;
            try { window.location.href = telUri; } catch(e) {}
            const card = '<div style="background: #181818; border: 1px solid #28a745; border-radius: 12px; padding: 16px; margin: 12px 0; color: #fff;">' +
                '<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">' +
                    '<div style="display: flex; align-items: center; gap: 8px;">' +
                        '<span style="background: #28a745; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;">PHONE</span>' +
                        '<span style="font-weight: bold; font-size: 0.95rem;">Outgoing Call</span>' +
                    '</div>' +
                    '<span style="font-size: 0.75rem; color: #28a745; font-weight: bold;">● Active Hand-off</span>' +
                '</div>' +
                '<div style="font-size: 1.4rem; font-weight: 800; letter-spacing: 0.5px; color: #fff; margin-bottom: 6px;">' + escapeHtml(rawNum) + '</div>' +
                '<div style="font-size: 0.8rem; color: #888; margin-bottom: 14px;">Launching system dialer via native <code>tel:</code> protocol...</div>' +
                '<a href="' + telUri + '" style="display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: 100%; box-sizing: border-box; background: #28a745; color: #fff; text-decoration: none; padding: 12px; border-radius: 8px; font-weight: bold; font-size: 0.95rem; text-align: center;">' +
                    '<span>📞 Dial ' + escapeHtml(cleanNum) + '</span>' +
                '</a>' +
            '</div>';
            if (typeof handleVaiiDataOutput === "function") {
                handleVaiiDataOutput("", card);
            } else if (typeof output !== "undefined" && output) {
                output.innerHTML = card;
            }
            return;
        } else {
            const helpCard = '<div style="background: #181818; border: 1px solid #28a745; border-radius: 12px; padding: 16px; margin: 12px 0; color: #fff;">' +
                '<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">' +
                    '<span style="background: #28a745; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;">PHONE HELP</span>' +
                    '<span style="font-size: 0.75rem; color: #888;">● Missing/Invalid Number</span>' +
                '</div>' +
                '<div style="font-size: 1.1rem; font-weight: bold; color: #fff; margin-bottom: 6px;">📞 How to make a call</div>' +
                '<div style="font-size: 0.85rem; color: #aaa; margin-bottom: 12px; line-height: 1.4;">Provide a numeric phone number after the command to trigger your phone dialer:</div>' +
                '<div style="background: #222; padding: 8px 12px; border-radius: 6px; font-family: monospace; font-size: 0.85rem; color: #28a745; margin-bottom: 12px;">call 555-0199<br>dial (800) 555-0199</div>' +
                '<button onclick="const el=document.getElementById(\'hub-input\'); if(el){ el.value=\'call \'; el.focus(); }" style="width: 100%; background: #28a745; color: #fff; border: none; padding: 10px; border-radius: 6px; font-weight: bold; cursor: pointer;">Type a Phone Number</button>' +
            '</div>';
            if (typeof handleVaiiDataOutput === "function") {
                handleVaiiDataOutput("", helpCard);
            } else if (typeof output !== "undefined" && output) {
                output.innerHTML = helpCard;
            }
            return;
        }
    }

    const smsMatch = query.trim().match(/^(?:text|sms|msg)\s+([\d\+\-\(\)\s\.\#\*]+)(?:\s+(.+))?$/i);
    if (smsMatch) {
        const rawNum = smsMatch[1].trim();
        const cleanNum = rawNum.replace(/[^\d\+\#\*]/g, "");
        const rawBody = (smsMatch[2] || "").trim();
        const encodedBody = encodeURIComponent(rawBody);
        const smsUri = "sms:" + cleanNum + (rawBody ? ("?body=" + encodedBody) : "");

        try { window.location.href = smsUri; } catch(e) {}

        const card = '<div style="background: #181818; border: 1px solid #007bff; border-radius: 12px; padding: 16px; margin: 12px 0; color: #fff;">' +
            '<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">' +
                '<div style="display: flex; align-items: center; gap: 8px;">' +
                    '<span style="background: #007bff; color: #fff; font-size: 0.75rem; font-weight: bold; padding: 3px 8px; border-radius: 4px;">MESSAGES</span>' +
                    '<span style="font-weight: bold; font-size: 0.95rem;">Compose SMS</span>' +
                '</div>' +
                '<span style="font-size: 0.75rem; color: #007bff; font-weight: bold;">● Active Hand-off</span>' +
            '</div>' +
            '<div style="font-size: 1.15rem; font-weight: bold; color: #fff; margin-bottom: 8px;">To: ' + escapeHtml(rawNum) + '</div>' +
            (rawBody ? ('<div style="background: #222; border-left: 3px solid #007bff; padding: 10px 12px; border-radius: 4px; font-size: 0.88rem; color: #ddd; margin-bottom: 12px; line-height: 1.4;">' + escapeHtml(rawBody) + '</div>') : '<div style="font-size: 0.8rem; color: #777; margin-bottom: 12px;">(No pre-filled body)</div>') +
            '<div style="font-size: 0.8rem; color: #888; margin-bottom: 14px;">Launching system SMS client via native <code>sms:</code> protocol...</div>' +
            '<a href="' + smsUri + '" style="display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: 100%; box-sizing: border-box; background: #007bff; color: #fff; text-decoration: none; padding: 12px; border-radius: 8px; font-weight: bold; font-size: 0.95rem; text-align: center;">' +
                '<span>💬 Open Messages</span>' +
            '</a>' +
        '</div>';

        if (typeof handleVaiiDataOutput === "function") {
            handleVaiiDataOutput("", card);
        } else if (typeof output !== "undefined" && output) {
            output.innerHTML = card;
        }
        return;
    }

    // DEDICATED YOUTUBE HUB (3 channels, double shelf of videos)
    const ytMatch = query.trim().match(/^(?:yt|youtube|video|search\s+youtube)\s+(.+)$/i);
    if (ytMatch) {
        const ytSearchTerm = ytMatch[1].trim();
        if (typeof handleVaiiDataOutput === "function") {
            handleVaiiDataOutput("", `<div class="generation-status"><div class="loader-spinner"></div> Searching YouTube for "${ytSearchTerm}"...</div>`);
        } else if (typeof output !== "undefined" && output) {
            output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Searching YouTube for "${ytSearchTerm}"...</div>`;
        }
        fetch(`/api/proxy?action=youtube&q=${encodeURIComponent(ytSearchTerm)}&limit=12&channelLimit=3`)
            .then(res => res.json())
            .then(data => {
                const videos = data.videos || [];
                const rawCh = data.channels;
        const channels = Array.isArray(rawCh) ? rawCh : (rawCh && (rawCh.channelId || rawCh.title) ? [rawCh] : []);

                let channelsHtml = "";
                if (channels.length > 0) {
                    channelsHtml = `
                        <div style="margin-bottom: 12px;">
                            <div style="font-size: 0.8rem; font-weight: bold; color: #ff4444; margin-bottom: 6px; text-transform: uppercase;">Channels</div>
                            <div style="display: flex; flex-direction: column; gap: 6px;">
                                ${(window._vaiiSearchChannels = channels).map((ch, idx) => `
                                    <div onclick="const c = window._vaiiSearchChannels[${idx}]; window.openVAIIChannelView(c.channelId, c.title, c.subscribers, '', c.thumbnail, c.handle);" style="display: flex; gap: 10px; align-items: center; background: #252525; padding: 8px 12px; border-radius: 8px; cursor: pointer; border: 1px solid #383838; transition: border-color 0.2s;">
                                        <img src="${ch.thumbnail || 'https://www.youtube.com/s/desktop/f67cc957/img/favicon_144x144.png'}" style="width: 42px; height: 42px; border-radius: 50%; object-fit: cover; flex-shrink: 0;">
                                        <div style="overflow: hidden; flex: 1;">
                                            <div style="font-size: 0.85rem; font-weight: bold; color: #fff;">${ch.title} <span style="font-size: 0.72rem; color: #ff8888; font-weight: normal; margin-left: 4px;">${ch.subscribers}</span></div>
                                            <div style="font-size: 0.72rem; color: #aaa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(ch.description || '')}</div>
                                        </div>
                        <span style="color: #4da3ff; font-size: 0.75rem; font-weight: bold;">View ➔</span>
                                    </div>
                                `).join("")}
                            </div>
                        </div>
                    `;
                }

                const videosHtml = videos.map(vid => `
                    <a href="${vid.link}" target="_blank" style="display: flex; gap: 10px; align-items: center; background: #222; padding: 8px; border-radius: 6px; text-decoration: none; border: 1px solid #333; color: #fff; transition: background 0.15s;">
                        <img src="${vid.thumbnail}" alt="thumbnail" style="width: 72px; height: 48px; object-fit: cover; border-radius: 4px; flex-shrink: 0;">
                        <div style="overflow: hidden; text-align: left; flex: 1;">
                            <div style="font-size: 0.82rem; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #fff;">${vid.title}</div>
                            <div style="font-size: 0.72rem; color: #aaa; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.25; margin-top: 2px;">${vid.description}</div>
                        </div>
                    </a>
                `).join("");

                const finalYtHtml = `
                    <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff0000; text-align: left;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 10px;">
                            <strong>📺 YouTube: "${ytSearchTerm}"</strong>
                            <a href="https://www.youtube.com/results?search_query=${encodeURIComponent(ytSearchTerm)}" target="_blank" style="color: #ff4444; font-size: 0.78rem; text-decoration: none; font-weight: bold;">Search Results ➔</a>
                        </div>
                        ${channelsHtml}
                        <div style="font-size: 0.8rem; font-weight: bold; color: #ff4444; margin: 10px 0 6px 0; text-transform: uppercase;">Videos</div>
                        <div style="display: flex; flex-direction: column; gap: 8px; max-height: 520px; overflow-y: auto; padding-right: 4px;">
                            ${videosHtml}
                        </div>
                    </div>
                `;

                if (typeof handleVaiiDataOutput === "function") {
                    handleVaiiDataOutput("", finalYtHtml);
                } else if (typeof output !== "undefined" && output) {
                    output.innerHTML = finalYtHtml;
                }
            })
            .catch(() => {
                const errHtml = `
                    <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff0000; text-align: left;">
                        <strong>📺 YouTube Search</strong><br>
                        <p style="color:#aaa; font-size:0.85rem; margin:8px 0;">Could not load preview.</p>
                        <a href="https://www.youtube.com/results?search_query=${encodeURIComponent(ytSearchTerm)}" target="_blank" style="color:#4da3ff; font-size:0.85rem; font-weight:bold; text-decoration:none;">Search Results ➔</a>
                    </div>
                `;
                if (typeof handleVaiiDataOutput === "function") {
                    handleVaiiDataOutput("", errHtml);
                } else if (typeof output !== "undefined" && output) {
                    output.innerHTML = errHtml;
                }
            });
        return;
    }

    const cleanQuery = query.toLowerCase().trim();
    const cryptoMap = { btc: "bitcoin", eth: "ethereum", solana: "solana" };
    const greetingsList = ["hello", "hi", "hey", "sup", "yo", "greetings"];
    let greetingHTML = "";

    if (["weather", "/weather", "sunset", "/sunset", "sunrise", "/sunrise"].includes(cleanQuery)) {
        handleReverseGeocodeQuery(true);
        return;
    }

    if (greetingsList.includes(cleanQuery)) {
        greetingHTML = `
            <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #17a2b8; text-align: left; margin-bottom: 15px;">
                👋 <strong>Assistant:</strong><br><span>Hello! How can I help you today? System initialized.</span>
            </div>
        `;
    }

    if (cleanQuery === "chat" || cleanQuery === "/chat") {
        openContactChat();
        return;
    }

    if (["vaii school", "school", "/school"].includes(cleanQuery)) {
        openVAiiSchool();
        return;
    }

    if (cleanQuery === "terminal" || cleanQuery === "/terminal" || cleanQuery === "shell" || cleanQuery === "sandbox") {
        launchTerminalSandbox();
        return;
    }

    if (cleanQuery.startsWith("/weather ")) {
        return resolveAndRenderLocation(query.substring(9).trim(), greetingHTML);
    }
    if (cleanQuery.startsWith("/play ")) {
        return fetchLiveStreamPlayer(query.substring(6).trim());
    }
    if (cleanQuery.startsWith("/movie ")) {
        return fetchOMDBMedia(query.substring(7).trim());
    }
    if (cleanQuery.startsWith("/draw ")) {
        return executeImageGeneration(query.substring(6).trim());
    }
    if (cleanQuery.startsWith("/repo ") || cleanQuery.startsWith("/github ")) {
        return fetchGitHubRepoInfo(query.replace(/^(\/repo|\/github)\s+/i, '').trim());
    }
    if (cleanQuery.startsWith("/qr ")) {
        return generateQRCode(query.substring(4).trim());
    }
    if (cleanQuery.startsWith("/timer ")) {
        return renderTimerStopwatchCard(query.substring(7).trim());
    }
    if (cleanQuery.startsWith("/note ")) {
        let text = query.substring(6).trim();
        if (text) {
            let notes = JSON.parse(localStorage.getItem('vaii_notes') || '[]');
            notes.unshift(text);
            localStorage.setItem('vaii_notes', JSON.stringify(notes));
            return renderNotesManager();
        }
    }

    

    if (cleanQuery.startsWith("note:")) {
        let text = query.substring(5).trim();
        if (text) {
            let notes = JSON.parse(localStorage.getItem('vaii_notes') || '[]');
            notes.unshift(text);
            localStorage.setItem('vaii_notes', JSON.stringify(notes));
            handleVaiiDataOutput("Note securely saved to local storage.", `<div style="background: #1a1a1a; padding: 14px; border-left: 3px solid #28a745; text-align: left; border-radius: 8px;">✅ Note securely saved to local storage. Type <code>show notes</code> to view.</div>`);
        }
        return;
    }
    if (cleanQuery === "show notes" || cleanQuery === "my notes") return renderNotesManager();

    const options = Array.from(datalist?.options || []);
    const matchedOption = options.find(opt => opt.value.toLowerCase() === cleanQuery);
    if (matchedOption && matchedOption.getAttribute('data-lat')) {
        renderUnifiedLocationCard(matchedOption.getAttribute('data-lat'), matchedOption.getAttribute('data-lon'), matchedOption.getAttribute('data-tz'), matchedOption.value, greetingHTML);
        return;
    }

    const isExplicitLocationIntent = cleanQuery.startsWith("map of ") || cleanQuery.startsWith("show map ") || cleanQuery.startsWith("time in ") || cleanQuery.startsWith("weather in ") || cleanQuery.startsWith("weather ") || cleanQuery.startsWith("clock ") || cleanQuery.startsWith("sunset in ") || cleanQuery.startsWith("sunset ") || cleanQuery.startsWith("sunrise in ") || cleanQuery.startsWith("sunrise ") || cleanQuery.startsWith("solar ");

    if (isExplicitLocationIntent) {
        let parsedLocation = query.replace(/map of |show map |time in |weather in |weather |clock |sunset in |sunset |sunrise in |sunrise |solar /i, "").trim();
        resolveAndRenderLocation(parsedLocation, greetingHTML);
        return;
    }

    if (query.includes(",")) {
        geocodeLocation(query)
            .then(location => {
                renderUnifiedLocationCard(
                    location.latitude,
                    location.longitude,
                    "auto",
                    location.label,
                    greetingHTML
                );
            })
            .catch(error => {
                console.error("Full address geocoding failed:", error);
                handleVaiiDataOutput(
                    "Location search failed.",
                    `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">${escapeHtml(error.message)}</div>`
                );
            });
        return;
    }

    if (cleanQuery.startsWith("play ") || cleanQuery.startsWith("stream song ")) {
        return fetchLiveStreamPlayer(query.replace(/^(play|stream song)\s+/i, '').trim());
    }

    if (cleanQuery === "mars" || cleanQuery === "rover" || cleanQuery.startsWith("mars ") || cleanQuery.startsWith("rover ") || cleanQuery === "curiosity" || cleanQuery === "perseverance" || cleanQuery === "percy") {
        return fetchMarsRoverTelemetry(cleanQuery);
    }

    if (cleanQuery.startsWith("timer") || cleanQuery === "stopwatch" || cleanQuery === "sw") {
        return renderTimerStopwatchCard(query);
    }

    if (cleanQuery.startsWith("repo ") || cleanQuery.startsWith("github ")) {
        return fetchGitHubRepoInfo(query);
    }

    if (cleanQuery.startsWith("movie ") || cleanQuery.startsWith("film ") || cleanQuery.startsWith("tickets ") || cleanQuery.startsWith("ticket ") || cleanQuery.startsWith("stream ") || cleanQuery.startsWith("watch ")) {
        return fetchOMDBMedia(query.replace(/^(movie|film|tickets|ticket|stream|watch)\s+/i, '').trim());
    }

    const exactFoodCategoryMatch = Object.keys(LOCAL_FOOD_DB).some(cat => {
        const regex = new RegExp(`\\b${cat}\\b`, 'i');
        return regex.test(cleanQuery);
    });

    const isExplicitFoodCommand = cleanQuery.startsWith("order ") || cleanQuery.startsWith("find ") ||
                                  cleanQuery.startsWith("reserve ") || cleanQuery.startsWith("reservation ");

    if (exactFoodCategoryMatch || isExplicitFoodCommand) {
        executeLocalFoodSearch(query);
        return;
    }

    const forexPattern1 = /^(?:convert\s+)?([0-9.]+)?\s*([a-zA-Z]{3}|[$€£¥])\s+(?:to|in|into)\s+([a-zA-Z]{3}|[$€£¥])$/i;
    const forexPattern2 = /^(?:convert\s+)?([$€£¥])\s*([0-9.]+)\s+(?:to|in|into)\s+([a-zA-Z]{3}|[$€£¥])$/i;

    let fxMatch = cleanQuery.match(forexPattern1);
    if (fxMatch) {
        let fromToken = fxMatch[2].toUpperCase();
        let toToken = fxMatch[3].toUpperCase();
        let fromCode = CURRENCY_SYMBOL_MAP[fromToken] || fromToken;
        let toCode = CURRENCY_SYMBOL_MAP[toToken] || toToken;

        if (VALID_ISO_CURRENCIES.has(fromCode) && VALID_ISO_CURRENCIES.has(toCode)) {
            let amount = fxMatch[1] || "1";
            return fetchForexConversion(amount, fromCode, toCode);
        }
    }

    let fxMatchSymbol = cleanQuery.match(forexPattern2);
    if (fxMatchSymbol) {
        let fromCode = CURRENCY_SYMBOL_MAP[fxMatchSymbol[1]] || 'USD';
        let amount = fxMatchSymbol[2] || "1";
        let toToken = fxMatchSymbol[3].toUpperCase();
        let toCode = CURRENCY_SYMBOL_MAP[toToken] || toToken;

        if (VALID_ISO_CURRENCIES.has(fromCode) && VALID_ISO_CURRENCIES.has(toCode)) {
            return fetchForexConversion(amount, fromCode, toCode);
        }
    }

    if (cleanQuery.startsWith("qr ") || cleanQuery.startsWith("qrcode ")) {
        return generateQRCode(query.replace(/^(qr|qrcode)\s+/i, '').trim());
    }

    if (cleanQuery === "iss" || cleanQuery === "orbit" || cleanQuery === "where is the iss" || cleanQuery === "space station") {
        return fetchISSTelemetry();
    }

    if (cleanQuery === "duck" || cleanQuery === "ducks" || cleanQuery === "random duck") {
        return fetchRandomDuck();
    }

    if (cleanQuery.startsWith("zip ") || cleanQuery.startsWith("postal ")) {
        return fetchPostalCodeInfo(cleanQuery.replace(/^(zip|postal)\s+/i, '').trim());
    }

    if (cleanQuery.startsWith("college ") || cleanQuery.startsWith("university ")) {
        return fetchUniversityDirectory(cleanQuery.replace(/^(college|university)\s+/i, '').trim());
    }

    if (cleanQuery === "space" || cleanQuery === "nasa" || cleanQuery === "apod" || cleanQuery === "astronomy") {
        return fetchNasaAPOD();
    }

    if (cleanQuery === "advice" || cleanQuery === "give me advice" || cleanQuery === "quote") {
        return fetchAdviceSlip();
    }

    if (cleanQuery.startsWith("age ")) {
        return fetchAgifyPrediction(cleanQuery.replace(/^age\s+/i, '').trim());
    }

    if (cleanQuery.startsWith("define ")) {
        return fetchDictionaryDefinition(cleanQuery.replace(/^define\s+/i, '').trim());
    }

    if (cleanQuery === "dog" || cleanQuery === "random dog" || cleanQuery === "dogs") {
        return fetchCuteAnimal("dog");
    }
    if (cleanQuery === "cat" || cleanQuery === "random cat" || cleanQuery === "cats") {
        return fetchCuteAnimal("cat");
    }

    if (cleanQuery.startsWith("country ") || cleanQuery.startsWith("flag of ")) {
        return fetchCountryInfo(cleanQuery.replace(/^(country|flag of)\s+/i, '').trim());
    }

    if (cleanQuery.startsWith("drink ") || cleanQuery === "random drink" || cleanQuery === "cocktail") {
        return fetchDrinkRecipe(cleanQuery.replace(/^drink\s+/i, '').trim());
    }

    if (cleanQuery === "my ip" || cleanQuery === "ip" || cleanQuery === "ip lookup" || cleanQuery === "what is my ip") {
        return fetchClientIPLookup();
    }

    if (cleanQuery === "trivia" || cleanQuery === "quiz" || cleanQuery.startsWith("trivia ") || cleanQuery.startsWith("quiz ")) {
        return fetchTriviaQuestion();
    }

    if (cleanQuery === "free games" || cleanQuery === "deals" || cleanQuery === "giveaways" || cleanQuery.startsWith("free game")) {
        return fetchGameDeals();
    }

    if (cleanQuery === "joke" || cleanQuery === "tell me a joke" || cleanQuery === "make me laugh" || cleanQuery.startsWith("joke ")) {
        return fetchDadJoke();
    }

    if (cleanQuery.startsWith("song ") || cleanQuery.startsWith("music ") || cleanQuery.startsWith("track ")) {
        return fetchSongTrack(cleanQuery.replace(/^(song|music|track)\s+/i, '').trim());
    }

    if (cleanQuery.startsWith("anime ")) {
        return fetchAniListMedia(cleanQuery.replace(/^anime\s+/i, '').trim(), "ANIME");
    }
    if (cleanQuery.startsWith("manga ")) {
        return fetchAniListMedia(cleanQuery.replace(/^manga\s+/i, '').trim(), "MANGA");
    }

    if (cleanQuery.startsWith("pokemon ") || cleanQuery.startsWith("pokedex ")) {
        return fetchPokemonEntry(cleanQuery.replace(/^(pokemon|pokedex)\s+/i, '').trim());
    }

    if (cleanQuery.startsWith("book ") || cleanQuery.startsWith("novel ")) {
        return fetchOpenLibraryBook(cleanQuery.replace(/^(book|novel)\s+/i, '').trim());
    }

    if (cleanQuery.startsWith("news about ")) return fetchNewsAPI(query.substring(11).trim());
    if (cleanQuery === "top news" || cleanQuery === "news") return fetchNewsAPI("");

    if (query.toLowerCase().startsWith("open ")) {
        let rawTarget = query.substring(5).trim().toLowerCase().replace(/['"]+/g, '');
        if (!rawTarget) { if (output) output.innerText = "Please specify what you want to open."; return; }

        const randomizedRoutes = {
            "gemini": ["https://gemini.google.com"],
            "google gemini": ["https://gemini.google.com"],
            "youtube music": ["https://music.youtube.com"],
            "minecraft": ["https://minecraft.net"],
            "wikipedia": ["https://wikipedia.org"],
            "m&t": ["https://mandtbank.com"],
            "m&t bank": ["https://mandtbank.com"]
        };

        if (randomizedRoutes[rawTarget]) {
            output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Resolving address for "${rawTarget}"...</div>`;
            launchTargetUrl(randomizedRoutes[rawTarget][0]);
            return;
        }

        let sanitizedDomain = rawTarget.replace(/&/g, 'and').replace(/[^a-z0-9.-]/g, '').replace(/^[.-]+|[.-]+$/g, '');

        if (!sanitizedDomain || sanitizedDomain.length < 2) {
            proceedWithWikiPipeline(query);
            return;
        }

        output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Resolving address for "${rawTarget}"...</div>`;

        if (/\.[a-z]{2,}/i.test(sanitizedDomain)) {
            launchTargetUrl(`https://${sanitizedDomain}`);
        } else {
            launchTargetUrl(`https://${sanitizedDomain}.com`);
        }
        return;
    }

    if (/\.[a-z]{2,6}/i.test(query) || query.startsWith('http://') || query.startsWith('https://')) {
        let cleanUrl = query.startsWith('http') ? query : 'https://' + query;
        launchTargetUrl(cleanUrl);
        return;
    }

    if (cryptoMap[cleanQuery] || cleanQuery.startsWith("price of ")) {
        runMarketExecution(cleanQuery.startsWith("price of ") ? cleanQuery.substring(9).trim() : cleanQuery);
        return;
    }

    if (/^[0-9+\-*/().\s]+$/.test(query) || cleanQuery.includes(" to ")) {
        try {
            if (!cleanQuery.includes(" to ")) {
                const result = Function(`"use strict"; return (${query})`)();
                const htmlOutput = `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #28a745; text-align: left;">🔢 <strong>Calculation:</strong><br><span style="font-size: 1.3rem; font-weight: bold;">${query} = ${result}</span></div>`;
                handleVaiiDataOutput("The answer is " + result, htmlOutput);
                return;
            }
        } catch(e) {}

        if (cleanQuery.includes(" to ")) {
            const parts = query.split(/ to /i);
            const source = parts[0].trim();
            const targetLanguage = parts[1].trim();
            const unitMatch = source.match(/^([0-9.]+)\s*([a-zA-Z°]+)$/);
            
            if (unitMatch) {
                const num = parseFloat(unitMatch[1]);
                const fromUnit = unitMatch[2].toLowerCase();
                const toUnit = targetLanguage.toLowerCase();
                let conversionResult = null;
                if (fromUnit === "lbs" && toUnit === "kg") conversionResult = `${(num * 0.45359237).toFixed(2)} kg`;
                if (fromUnit === "kg" && toUnit === "lbs") conversionResult = `${(num / 0.45359237).toFixed(2)} lbs`;
                if (fromUnit === "miles" && toUnit === "km") conversionResult = `${(num * 1.60934).toFixed(2)} km`;
                if (fromUnit === "km" && toUnit === "miles") conversionResult = `${(num / 1.60934).toFixed(2)} miles`;
                if (fromUnit === "f" && toUnit === "c") conversionResult = `${((num - 32) * 5 / 9).toFixed(1)}°C`;
                if (fromUnit === "c" && toUnit === "f") conversionResult = `${((num * 9 / 5) + 32).toFixed(1)}°F`;
                
                if (conversionResult) {
                    const htmlOutput = `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #28a745; text-align: left;">🔄 <strong>Conversion:</strong><br>📤 Result: <strong style="color: #28a745; font-size: 1.3rem; display:block; margin-top:4px;">${conversionResult}</strong></div>`;
                    handleVaiiDataOutput("That converts to " + conversionResult, htmlOutput);
                    return;
                }
            }

            const targetCode = resolveTranslationLanguage(targetLanguage);
            if (!targetCode) {
                const examples = "Spanish (es), French (fr), German (de), Italian (it), Japanese (ja), or a 2-letter code.";
                const message = `Unknown target language "${targetLanguage}". Try ${examples}`;
                handleVaiiDataOutput(
                    `Translation error: ${message}`,
                    `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;"><strong style="color:#ff4d4d;">Translation error:</strong> ${escapeHtml(message)}</div>`
                );
                return;
            }

            output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Translating phrase...</div>`;

            translatePhrase(source, targetCode)
                .then(transText => {
                    const htmlOutput = `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #4da3ff; text-align: left;">🗣️ <strong>Translation:</strong><br><span style="color:#aaa;font-size:.82rem;">EN → ${targetCode.toUpperCase()}</span><div style="margin-top:8px;"><strong>Original:</strong> ${escapeHtml(source)}</div><div style="margin-top:4px;">📤 <strong>Result:</strong> <strong style="color: #4da3ff; font-size: 1.1rem;">${escapeHtml(transText)}</strong></div></div>`;
                    handleVaiiDataOutput("The translation is " + transText, htmlOutput);
                }).catch(err => {
                    const message = err instanceof Error ? err.message : "Translation engine network failure.";
                    handleVaiiDataOutput(
                        `Translation error: ${message}`,
                        `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff4d4d; text-align: left;"><strong style="color:#ff4d4d;">Translation error:</strong> ${escapeHtml(message)}</div>`
                    );
                });
            return;
        }
    }

    if (routingWarning) routingWarning.style.display = "none";
    
    let cleanSearchQuery = query.replace(/^(yt|youtube)\s+/i, '').trim();
    output.innerHTML = `<div class="generation-status"><div class="loader-spinner"></div> Searching knowledge base for "${cleanSearchQuery}"...</div>`;
    proceedWithWikiPipeline(cleanSearchQuery);

    function proceedWithWikiPipeline(searchTerm) {
        if (!searchTerm.includes(" ")) {
            fetch(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(searchTerm.toLowerCase())}`)
                .then(res => res.json())
                .then(dictData => {
                    const key = Object.keys(dictData)[0];
                    const rawDefinition = cleanWiktionaryDefinition(dictData[key][0].definitions[0].definition);
                    let wikiData = { wiktionary: { title: searchTerm, text: rawDefinition, pos: dictData[key][0].partOfSpeech || "noun" } };
                    if (greetingHTML) wikiData.greeting = greetingHTML;
                    runUnifiedWikiPipeline(searchTerm, wikiData);
                }).catch(() => {
                    runUnifiedWikiPipeline(searchTerm, { greeting: greetingHTML });
                });
        } else {
            runUnifiedWikiPipeline(searchTerm, { greeting: greetingHTML });
        }
    }
}

function runUnifiedWikiPipeline(query, wikiData) {
    const hackerNewsFetch = fetch("https://hn.algolia.com/api/v1/search?query=" + encodeURIComponent(query) + "&tags=story&hitsPerPage=4")
        .then(res => res.json())
        .then(data => {
            wikiData.hackerNews = (data && data.hits) ? data.hits : [];
        })
        .catch(() => { wikiData.hackerNews = []; });

    const youtubeFetch = fetch(`/api/proxy?q=${encodeURIComponent(query)}&channelLimit=1`)
        .then(res => res.json())
        .then(data => {
            if (data.channels) {
        wikiData.channel = Array.isArray(data.channels) ? data.channels[0] : data.channels;
      }
                if (data.videos && data.videos.length > 0) {
                    const primary = data.videos[0];
                wikiData.youtube = {
                    title: primary.channelTitle || primary.title,
                    text: primary.description || `YouTube results for "${query}"`,
                    subs: null,
                    views: null,
                    customUrl: `results?search_query=${encodeURIComponent(query)}`,
                    videoId: primary.videoId,
                    videoTitle: primary.title
                };
                wikiData.youtubeVideos = data.videos;
            }
        })
        .catch(() => null)
        .then(() => {
            if (!wikiData.youtube) {
                wikiData.youtube = {
                    title: query,
                    text: `Explore videos, streams, and content for ${query} on YouTube.`,
                    subs: null,
                    views: null,
                    customUrl: `results?search_query=${encodeURIComponent(query)}`,
                    videoId: null,
                    videoTitle: null
                };
                wikiData.youtubeVideos = [];
            }
        });

    const wikipediaFetch = fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&origin=*`)
        .then(res => res.json())
        .then(wikiSearch => {
            if (wikiSearch.query?.search?.length > 0) {
                let targetTitle = wikiSearch.query.search[0].title;
                if (targetTitle.toLowerCase().endsWith("(disambiguation)") && wikiSearch.query.search.length > 1) {
                    targetTitle = wikiSearch.query.search[1].title;
                }

                return fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(targetTitle.replace(/ /g, '_'))}`)
                    .then(res => res.json())
                    .then(summaryData => { 
                        if (summaryData.type !== "disambiguation" && !summaryData.extract?.toLowerCase().includes("may refer to:")) {
                            wikiData.wikipedia = { 
                                title: summaryData.title || targetTitle, 
                                text: summaryData.extract 
                            };
                        } else if (wikiSearch.query.search.length > 1) {
                            const fallbackTitle = wikiSearch.query.search[1].title;
                            return fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(fallbackTitle.replace(/ /g, '_'))}`)
                                .then(r => r.json())
                                .then(fallbackSummary => {
                                    if (fallbackSummary.extract && !fallbackSummary.extract.toLowerCase().includes("may refer to:")) {
                                        wikiData.wikipedia = {
                                            title: fallbackSummary.title || fallbackTitle,
                                            text: fallbackSummary.extract
                                        };
                                    }
                                });
                        }
                    });
            }
        }).catch(() => null);

    Promise.all([youtubeFetch, wikipediaFetch, hackerNewsFetch]).then(() => { 
        compileFinalSourceIndexBox(query, wikiData); 
    });
}

function compileFinalSourceIndexBox(query, wikiData) {
    let blocksHtml = [];

    if (wikiData.wiktionary && wikiData.wiktionary.text) {
        blocksHtml.push(`<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #28a745; text-align: left;"><strong>${wikiData.wiktionary.title}</strong> (${wikiData.wiktionary.pos}): ${wikiData.wiktionary.text}</div>`);
    }
    if (wikiData.youtube && wikiData.youtube.title) {
            let videosListHtml = "";
            if (wikiData.youtubeVideos && wikiData.youtubeVideos.length > 0) {
                videosListHtml = `<div style="margin-top: 10px; display: flex; flex-direction: column; gap: 8px; max-height: 280px; overflow-y: auto; padding-right: 4px;">` +
                    wikiData.youtubeVideos.map(vid => `
                        <a href="${vid.link}" target="_blank" style="display: flex; gap: 10px; align-items: center; background: #222; padding: 8px; border-radius: 6px; text-decoration: none; border: 1px solid #333; color: #fff; transition: background 0.15s;">
                            <img src="${vid.thumbnail}" alt="thumbnail" style="width: 72px; height: 48px; object-fit: cover; border-radius: 4px; flex-shrink: 0;">
                            <div style="overflow: hidden; text-align: left; flex: 1;">
                                <div style="font-size: 0.82rem; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #fff;">${vid.title}</div>
                                <div style="font-size: 0.72rem; color: #aaa; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.25; margin-top: 2px;">${vid.description}</div>
                            </div>
                        </a>
                    `).join("") + `</div>`;
            } else if (wikiData.youtube.videoId) {
                videosListHtml = `
                    <div style="margin-top: 12px; margin-bottom: 8px;">
                        <div style="font-size: 0.78rem; color: #ff4444; font-weight: bold; margin-bottom: 4px;">▶ Top Result: ${wikiData.youtube.videoTitle || ""}</div>
                        <div style="position: relative; width: 100%; padding-bottom: 56.25%; height: 0; border-radius: 8px; overflow: hidden; border: 1px solid #333;">
                            <iframe style="position: absolute; top: 0; left: 0; width: 100%; height: 100%;" src="https://www.youtube-nocookie.com/embed/${wikiData.youtube.videoId}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
                        </div>
                    </div>`;
            }

            blocksHtml.push(`
                <div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ff0000; text-align: left;">
                    <strong>📺 ${wikiData.youtube.title}</strong><br>
                    <em style="color: #bbb; font-size: 0.85rem;">${wikiData.youtube.text}</em>
            ${(() => {
                        const ch = wikiData.channel;
                        if (!ch || !ch.channelId) return "";
                        window._vaiiWikiChannel = ch;
                        window._vaiiSearchChannels = [ch];
                        return `<div onclick="const c = window._vaiiSearchChannels[0]; window.openVAIIChannelView(c.channelId, c.title, c.subscribers, '', c.thumbnail, c.handle);" style="display: flex; gap: 10px; align-items: center; background: #222; padding: 8px 10px; border-radius: 8px; cursor: pointer; border: 1px solid #333; margin: 10px 0 6px 0; text-align: left;">
                                <img src="${ch.thumbnail || "https://www.youtube.com/s/desktop/f67cc957/img/favicon_144x144.png"}" style="width: 38px; height: 38px; border-radius: 50%; object-fit: cover; flex-shrink: 0;">
                                <div style="overflow: hidden; flex: 1;">
                                    <div style="font-size: 0.85rem; font-weight: bold; color: #fff;">${escapeHtml(ch.title || "")} <span style="font-size: 0.72rem; color: #ff8888; font-weight: normal; margin-left: 4px;">${escapeHtml(ch.subscribers || "")}</span></div>
                                    <div style="font-size: 0.72rem; color: #aaa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(ch.description || "")}</div>
                                </div>
                                <span style="color: #4da3ff; font-size: 0.75rem; font-weight: bold;">View ➔</span>
                            </div>`;
                    })()}
                    ${videosListHtml}
                </div>
            `);
        }

        if (wikiData.wikipedia && wikiData.wikipedia.text) {
        blocksHtml.push(`<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #007bff; text-align: left;"><strong>${wikiData.wikipedia.title}:</strong> ${wikiData.wikipedia.text}</div>`);
    }

    let totalHTML = wikiData.greeting || "";
    let spokenText = "";
    if (wikiData.greeting) spokenText += "Hello! How can I help you today? ";

    if (blocksHtml.length === 0) {
        handleVaiiDataOutput(spokenText + "No matches found for " + query + ".", totalHTML + `<div style="background: #1a1a1a; padding: 14px; border-radius: 8px; border-left: 3px solid #ffc107; text-align: left;">No matches found for "${query}".</div>`);
        return;
    }
    
    spokenText += `Here is the information I found for ${query}. `;
    if (wikiData.wiktionary && wikiData.wiktionary.text) spokenText += wikiData.wiktionary.text;
    else if (wikiData.wikipedia && wikiData.wikipedia.text) spokenText += wikiData.wikipedia.text;
    else if (wikiData.youtube && wikiData.youtube.text) spokenText += wikiData.youtube.text;

    totalHTML += `<div class="news-header-msg" style="color: #888; font-style: italic; margin-bottom: 12px; font-size: 0.9rem; line-height: 1.4;">I have provided the most relevant text of each information source related to "${query}".</div>`;
    totalHTML += blocksHtml.join(`<div style="color: #888; font-style: italic; font-size: 0.85rem; margin: 15px 0 8px 0; text-align: left;">This might also be relevant:</div>`);

    
    if (wikiData.hackerNews && wikiData.hackerNews.length > 0) {
        window._vaiiHNHits = wikiData.hackerNews;
        totalHTML += '<div style="color: #888; font-style: italic; font-size: 0.85rem; margin: 15px 0 8px 0; text-align: left;">This might also be relevant:</div>';
        totalHTML += '<div style="margin-top: 10px; margin-bottom: 12px; background: #181818; border: 1px solid #2a2a2a; border-radius: 8px; padding: 14px 14px 10px 14px;">' +
            '<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">' +
                '<div style="display: flex; align-items: center; gap: 6px;">' +
                    '<span style="background: #ff6600; color: #fff; font-size: 0.7rem; font-weight: bold; padding: 2px 6px; border-radius: 3px;">HN</span>' +
                    '<span style="font-size: 0.85rem; font-weight: bold; color: #fff;">Hacker News Discussions</span>' +
                '</div>' +
                '<span style="font-size: 0.72rem; color: #777;">Community Posts</span>' +
            '</div>' +
            '<div style="display: flex; flex-direction: column; gap: 8px;">' +
            wikiData.hackerNews.map((h, idx) => {
                let domain = "news.ycombinator.com";
                try {
                    if (h.url) domain = new URL(h.url).hostname.replace(/^www\./, "");
                } catch(e) {}
                return '<div onclick="const item = window._vaiiHNHits && window._vaiiHNHits[' + idx + ']; if(item) window.openVAIIHackerNewsView(item.objectID, item.title, item.url, item.points, item.author);" style="background: #202020; border: 1px solid #333; border-radius: 6px; padding: 10px 12px; cursor: pointer; transition: border-color 0.2s;" onmouseover="this.style.borderColor=\'#ff6600\'" onmouseout="this.style.borderColor=\'#333\'">' +
                    '<div style="font-size: 0.88rem; font-weight: 500; color: #eee; line-height: 1.35; margin-bottom: 6px;">' + escapeHtml(h.title || "Untitled") + '</div>' +
                    '<div style="display: flex; align-items: center; gap: 10px; font-size: 0.72rem; color: #888;">' +
                        '<span style="color: #ff9944; font-weight: bold;">▲ ' + (h.points || 0) + '</span>' +
                        '<span>💬 ' + (h.num_comments || 0) + ' comments</span>' +
                        '<span style="color: #666;">• ' + domain + '</span>' +
                        '<span style="margin-left: auto; color: #4da3ff; font-weight: bold;">Open ➔</span>' +
                    '</div>' +
                '</div>';
            }).join("") +
            '</div>' +
        '</div>';
    }

    totalHTML += `<div class="source-box" style="border-top: 1px solid #333; padding-top: 12px; margin-top: 15px;"><span style="display: block; font-size: 0.75rem; color: #777; font-weight: bold; text-transform: uppercase; margin-bottom: 8px; letter-spacing: 0.5px;">Sources Index</span><div class="source-list" style="display: flex; flex-direction: column; gap: 6px;">`;

    if (wikiData.wiktionary && wikiData.wiktionary.text) {
        totalHTML += `<a href="https://en.wiktionary.org/wiki/${encodeURIComponent(query)}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #2a2a2a; border: 1px solid #3d3d3d; border-radius: 6px; padding: 6px 10px; color: #4da3ff; text-decoration: none; font-size: 0.82rem; font-weight: bold;"><span style="color: #aaa; font-weight: normal;">📰 Wiktionary</span><span>Open Source →</span></a>`;
    }
    if (wikiData.youtube && wikiData.youtube.title) {
        const channelPath = wikiData.youtube.customUrl ? wikiData.youtube.customUrl : (wikiData.youtube.videoId ? `watch?v=${wikiData.youtube.videoId}` : `@channel`);
        const ytActionLabel = "Search Results ➔";
        totalHTML += `<a href="https://www.youtube.com/${channelPath}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #2a2a2a; border: 1px solid #3d3d3d; border-radius: 6px; padding: 6px 10px; color: #ff4444; text-decoration: none; font-size: 0.82rem; font-weight: bold;"><span style="color: #aaa; font-weight: normal;">🔴 YouTube Hub</span><span>${ytActionLabel}</span></a>`;
    }
    if (wikiData.wikipedia && wikiData.wikipedia.text) {
        totalHTML += `<a href="https://en.wikipedia.org/wiki/${encodeURIComponent(wikiData.wikipedia.title)}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #2a2a2a; border: 1px solid #3d3d3d; border-radius: 6px; padding: 6px 10px; color: #4da3ff; text-decoration: none; font-size: 0.82rem; font-weight: bold;"><span style="color: #aaa; font-weight: normal;">📰 Wikipedia</span><span>Open Source →</span></a>`;
    }
    if (wikiData.hackerNews && wikiData.hackerNews.length > 0) {
        totalHTML += `<a href="https://hn.algolia.com/?q=${encodeURIComponent(query)}" target="_blank" style="display: flex; align-items: center; justify-content: space-between; background: #2a2a2a; border: 1px solid #3d3d3d; border-radius: 6px; padding: 6px 10px; color: #4da3ff; text-decoration: none; font-size: 0.82rem; font-weight: bold;"><span style="color: #aaa; font-weight: normal;">🟠 Hacker News</span><span>Open Source ↗</span></a>`;
    }
    totalHTML += `</div></div>`;
    
    handleVaiiDataOutput(spokenText, totalHTML);
}

// ==========================================
// 9. EVENT LISTENERS
// ==========================================
document.querySelectorAll('input[name="vaii-mode"]').forEach(r => r.addEventListener('change', updateWelcomeMessageText));
geminiModelSelect?.addEventListener('change', () => {
    if (geminiModelSelect.value) {
        localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, geminiModelSelect.value);
        localStorage.setItem(GEMINI_MODEL_USER_SELECTED_KEY, "true");
    }
});
void refreshGeminiModelOptions();

function updateApiKeyNoteVisibility() {
    if (!prefsApiKeyInput || !apiKeyNote) return;
    if (prefsApiKeyInput.value.trim() === "") {
        apiKeyNote.style.display = "block";
    } else {
        apiKeyNote.style.display = "none";
    }
}

function loadNotificationControls() {
    const preferences = getNotificationPreferences();
    if (prefsNotificationsEnabled) prefsNotificationsEnabled.checked = preferences.enabled;
    if (prefsNotificationsChat) prefsNotificationsChat.checked = preferences.chat;
    if (prefsNotificationsSchool) prefsNotificationsSchool.checked = preferences.school;
    if (prefsNotificationsMaps) prefsNotificationsMaps.checked = preferences.maps;
    if (prefsNotificationsStatus) {
        prefsNotificationsStatus.textContent = "Notifications are shown while VAII is open. Background push requires server-side setup.";
    }
}

async function saveNotificationControls() {
    const preferences = {
        enabled: prefsNotificationsEnabled?.checked === true,
        chat: prefsNotificationsChat?.checked === true,
        school: prefsNotificationsSchool?.checked === true,
        maps: prefsNotificationsMaps?.checked === true
    };
    if (preferences.enabled) {
        const permission = await requestNotificationPermission();
        if (permission !== "granted") {
            preferences.enabled = false;
            if (prefsNotificationsEnabled) prefsNotificationsEnabled.checked = false;
            if (prefsNotificationsStatus) {
                prefsNotificationsStatus.textContent = permission === "denied"
                    ? "Notifications are blocked in browser settings."
                    : "This browser does not support notifications.";
            }
        } else if (prefsNotificationsStatus) {
            prefsNotificationsStatus.textContent = "Browser notifications are enabled.";
        }
    }
    saveNotificationPreferences(preferences);
}

prefsToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isVisible = prefsDrawer.style.display === "block";
    closeAllDrawers();
    if (!isVisible) {
        prefsDrawer.style.display = "block";
        if (mcpServerUrlInput) mcpServerUrlInput.value = new URL("/api/mcp", window.location.origin).href;
        if (prefsInstructionsInput) prefsInstructionsInput.value = localStorage.getItem('vaii_gemini_instructions') || '';
        if (prefsApiKeyInput) prefsApiKeyInput.value = localStorage.getItem('vaii_custom_api_key') || '';
        if (prefsThemeSelect) prefsThemeSelect.value = localStorage.getItem("vaii_theme") === "light" ? "light" : "dark";
        if (prefsAutocorrectToggle) prefsAutocorrectToggle.checked = localStorage.getItem("vaii_autocorrect") === "true";
        if (prefsDeveloperModeToggle) prefsDeveloperModeToggle.checked = localStorage.getItem("vaii_developer_mode") === "true";
        loadNotificationControls();
        updateApiKeyNoteVisibility();
    }
});

mcpCopyUrlBtn?.addEventListener('click', async () => {
    if (!mcpServerUrlInput || !mcpCopyStatus) return;
    try {
        await navigator.clipboard.writeText(mcpServerUrlInput.value);
        mcpCopyStatus.textContent = "MCP URL copied.";
        mcpCopyStatus.style.color = "#7de39b";
    } catch (error) {
        mcpCopyStatus.textContent = `Could not copy the MCP URL: ${error.message || "clipboard access is unavailable."}`;
        mcpCopyStatus.style.color = "#ff8888";
    }
});

prefsThemeSelect?.addEventListener('change', () => {
    const selectedTheme = prefsThemeSelect.value === "light" ? "light" : "dark";
    localStorage.setItem("vaii_theme", selectedTheme);
    applyVaiiTheme(selectedTheme);
});

prefsInstructionsInput?.addEventListener('input', () => {
    localStorage.setItem('vaii_gemini_instructions', prefsInstructionsInput.value.trim());
});

prefsApiKeyInput?.addEventListener('input', () => {
    localStorage.setItem('vaii_custom_api_key', prefsApiKeyInput.value.trim());
    updateApiKeyNoteVisibility();
});

prefsAutocorrectToggle?.addEventListener('change', () => {
    localStorage.setItem("vaii_autocorrect", String(prefsAutocorrectToggle.checked));
});

prefsDeveloperModeToggle?.addEventListener('change', () => {
    localStorage.setItem("vaii_developer_mode", String(prefsDeveloperModeToggle.checked));
});

prefsCloseBtn?.addEventListener('click', () => {
    if (prefsDrawer) prefsDrawer.style.display = "none";
});

prefsSaveBtn?.addEventListener('click', async () => {
    if (prefsInstructionsInput) localStorage.setItem('vaii_gemini_instructions', prefsInstructionsInput.value.trim());
    if (prefsApiKeyInput) localStorage.setItem('vaii_custom_api_key', prefsApiKeyInput.value.trim());
    const selectedTheme = prefsThemeSelect?.value === "light" ? "light" : "dark";
    localStorage.setItem("vaii_theme", selectedTheme);
    localStorage.setItem("vaii_autocorrect", String(prefsAutocorrectToggle?.checked === true));
    localStorage.setItem("vaii_developer_mode", String(prefsDeveloperModeToggle?.checked === true));
    await saveNotificationControls();
    applyVaiiTheme(selectedTheme);
    if (prefsDrawer) prefsDrawer.style.display = "none";
    void refreshGeminiModelOptions();
});

helpToggle?.addEventListener('click', () => {
    const isVisible = helpGuide.style.display === "block";
    closeAllDrawers();
    helpGuide.style.display = isVisible ? "none" : "block";
});

contactChatToggle?.addEventListener('click', openContactChat);

historyToggle?.addEventListener('click', () => {
    const isVisible = historyDrawer.style.display === "block";
    closeAllDrawers();
    if (!isVisible) {
        historyDrawer.style.display = "block";
        renderHistoryListItems();
    }
});

newChatBtn?.addEventListener('click', () => {
    initializeFreshChatSession();
    if (historyDrawer) historyDrawer.style.display = "none";
});

if (SpeechRecognition) {
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    
    micBtn?.addEventListener('click', () => {
        recognition.start();
        micBtn.classList.add('listening');
        if (hubInput) hubInput.placeholder = "Listening...";
    });
    
    recognition.onresult = (e) => {
        if (micBtn) micBtn.classList.remove('listening');
        if (hubInput) {
            hubInput.value = e.results[0][0].transcript;
            hubInput.placeholder = "Type a command...";
        }
        autoSpeak = true;
        executeActionBtn?.click();
    };
    
    recognition.onerror = () => {
        if (micBtn) micBtn.classList.remove('listening');
        if (hubInput) hubInput.placeholder = "Type a command...";
    };
} else {
    if (micBtn) micBtn.style.display = 'none';
}

ttsBtn?.addEventListener('click', () => {
    const mode = document.querySelector('input[name="vaii-mode"]:checked')?.value || "native";
    if (mode === "gemini") {
        if (chatHistory.length > 0) {
            const lastMsg = chatHistory[chatHistory.length - 1];
            if (lastMsg.role === "model") speakText(lastMsg.parts[0].text.replace(/[\u{1F000}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '').trim());
        }
    } else {
        const spokenData = output ? output.getAttribute('data-spoken') : null;
        if (spokenData) {
            speakText(spokenData);
        } else if (output) {
            const currentOutput = output.innerHTML;
            if (currentOutput && currentOutput.trim() !== "") {
                let txt = stripHtml(currentOutput).replace(/[\u{1F000}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '').replace(/Assistant:|👤 You|✨ Gemini Ecosystem/gi, '').trim();
                speakText(txt);
            }
        }
    }
});

cameraTriggerBtn?.addEventListener('click', () => {
    imageFileInput?.click();
});

imageFileInput?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        const dataUrl = event.target.result;
        const [mimeData, base64Data] = dataUrl.split(',');
        
        activeImageMimeType = mimeData.split(':')[1].split(';')[0];
        activeImageBase64 = base64Data;

        if (imagePreviewThumbnail) imagePreviewThumbnail.src = dataUrl;
        if (imagePreviewFilename) imagePreviewFilename.innerText = file.name;
        if (imagePreviewContainer) imagePreviewContainer.style.display = "flex";
        if (cameraTriggerBtn) cameraTriggerBtn.classList.add('active');
    };
    reader.readAsDataURL(file);
});

imageClearBtn?.addEventListener('click', () => {
    clearActiveImage();
});

hubInput?.addEventListener('input', () => {
    const query = hubInput.value; 
    const trimmedQuery = query.trim();
    const lq = trimmedQuery.toLowerCase();

    


    if (routingWarning) routingWarning.style.display = trimmedQuery.toLowerCase().startsWith('open ') ? "block" : "none";

    let customSuggestions = [];
    let cleanInput = trimmedQuery.toLowerCase();
    
    if (cleanInput.startsWith('/')) {
        const slashCommands = [
            "/terminal",
            "/weather Orlando, FL",
            "/battery",
            "/power",
            "/speed",
            "/network",
            "/shorten https://example.com",
            "/expand https://is.gd/shortcode",
            "/launches",
            "/spacex",
            "/color #ff0055",
            "/hex 7289da",
            "/subnet 192.168.1.0/24",
            "/cidr 10.0.0.0/16",
            "/mc hypixel.net",
            "/http 404",
            "/statuscat 500",
            "/avatar VAiiGuest",
            "/airquality Tokyo",
            "/aqi Los Angeles",
            "/holiday US",
            "/bored",
            "/ghuser torvalds",
            "/spaceweather",
            "/onthisday",
            "/asciiweather London",
            "/isbn 9780140328721",
            "/whereami",
            "/locate",
            "/chuck",
            "/crypto BTC",
            "/play Blinding Lights",
            "/movie Inception",
            "/draw Cyberpunk cityscape",
            "/repo facebook/react",
            "/qr https://vaii-two.vercel.app",
            "/timer 5m",
            "/call 555-0199",
            "/text 555-0199 on my way",
            "/editor",
            "/ebay headphones",
            "/note Check server deployments"
        ];
        customSuggestions = [
            ...slashCommands.filter(c => c.toLowerCase().startsWith(cleanInput)),
            ...getNativeCommandSuggestions(cleanInput.slice(1)).map(command => `/${command}`)
        ];
        updateDatalist([], [], [], customSuggestions);
        return;
    }

    customSuggestions.push(...getNativeCommandSuggestions(cleanInput));

    // Dynamic triggers for new integrations
    if ("quakes".startsWith(cleanInput) || "earthquakes".startsWith(cleanInput) || "seismic".startsWith(cleanInput)) {
        customSuggestions.push("quakes", "earthquakes");
    }
    if ("bsky".startsWith(cleanInput) || "bluesky".startsWith(cleanInput)) {
        customSuggestions.push("bsky ", "bluesky ");
    }
    if ("wayback".startsWith(cleanInput) || "archive".startsWith(cleanInput) || "snapshot".startsWith(cleanInput)) {
        customSuggestions.push("wayback ", "archive ");
    }
    if ("npm".startsWith(cleanInput)) {
        customSuggestions.push("npm ");
    }
    if ("call".startsWith(cleanInput) || "dial".startsWith(cleanInput)) {
        customSuggestions.push("call ");
    }
    if ("text".startsWith(cleanInput) || "sms".startsWith(cleanInput)) {
        customSuggestions.push("text ");
    }
    if ("airquality".startsWith(cleanInput) || "aqi".startsWith(cleanInput)) {
        customSuggestions.push("airquality Tokyo", "aqi Los Angeles");
    }
    if ("holiday".startsWith(cleanInput)) {
        customSuggestions.push("holiday US", "holiday GB", "holiday CA");
    }
    if ("ebay".startsWith(cleanInput)) {
        customSuggestions.push("ebay headphones", "ebay vintage camera");
    }
    if ("bored".startsWith(cleanInput)) {
        customSuggestions.push("bored");
    }
    if ("ghuser".startsWith(cleanInput)) {
        customSuggestions.push("ghuser torvalds");
    }

    if ("space".startsWith(cleanInput) || "whoisinspace".startsWith(cleanInput) || "astronauts".startsWith(cleanInput)) {
        customSuggestions.push("space", "whoisinspace");
    }
    if ("flight".startsWith(cleanInput)) {
        customSuggestions.push("flight ");
    }
    if ("neo".startsWith(cleanInput) || "asteroid".startsWith(cleanInput)) {
        customSuggestions.push("neo", "asteroid");
    }
    if ("dns".startsWith(cleanInput) || "dig".startsWith(cleanInput) || "nslookup".startsWith(cleanInput)) {
        customSuggestions.push("dns ");
    }
    if ("barcode".startsWith(cleanInput) || "food".startsWith(cleanInput)) {
        customSuggestions.push("barcode ");
    }
    if ("asciiweather".startsWith(cleanInput)) {
        customSuggestions.push("asciiweather London");
    }
    if ("isbn".startsWith(cleanInput)) {
        customSuggestions.push("isbn 9780140328721", "isbn 978-0-14-032872-1");
    }
    if ("whereami".startsWith(cleanInput) || "locate".startsWith(cleanInput)) {
        customSuggestions.push("whereami", "locate");
    }
    if ("chuck".startsWith(cleanInput)) {
        customSuggestions.push("chuck");
    }
    if ("crypto".startsWith(cleanInput)) {
        customSuggestions.push("crypto BTC", "crypto ETH", "crypto SOL");
    }

    if ("terminal".startsWith(cleanInput) || "shell".startsWith(cleanInput) || "sandbox".startsWith(cleanInput)) {
        customSuggestions.push("terminal", "shell", "sandbox");
    }

    // Live math calculation suggestion
    const rawVal = (typeof hubInput !== "undefined" && hubInput ? hubInput.value : cleanInput);
    const liveMath = getAssessmentState().isMath ? null : evaluateSafeMath(rawVal);
    if (liveMath) {
        customSuggestions.unshift(rawVal.trim() + " = " + liveMath.result);
    }

    if ("call".startsWith(cleanInput) || "dial".startsWith(cleanInput)) {
        customSuggestions.push("call", "call 555-0199");
    }

    if ("text".startsWith(cleanInput) || "sms".startsWith(cleanInput) || "msg".startsWith(cleanInput)) {
        customSuggestions.push("text", "text 555-0199 on my way", "sms");
    }

    if ("editor".startsWith(cleanInput) || "html".startsWith(cleanInput) || "htmleditor".startsWith(cleanInput)) {
        customSuggestions.push("editor", "html", "htmleditor");
    }

    if (/^(o|or|ord|orde|order|f|fi|fin|find|r|re|res|rese|reser|reserv|reserve)/i.test(cleanInput)) {
        let searchTarget = cleanInput.replace(/^(order|find|reserve|reservation)\s+/i, '').trim();
        if (searchTarget.length > 0) {
            customSuggestions = ALL_FOOD_SUGGESTIONS.filter(s => s.toLowerCase().includes(searchTarget)).slice(0, 8);
        } else {
            customSuggestions = ALL_FOOD_SUGGESTIONS.slice(0, 8);
        }
    }

    if ("play".startsWith(cleanInput)) {
        customSuggestions.push("play Blinding Lights", "play Bohemian Rhapsody", "play Starboy");
    }

        if ("mars".startsWith(cleanInput) || "rover".startsWith(cleanInput) || "curiosity".startsWith(cleanInput)) {
        customSuggestions.push("mars", "rover", "curiosity", "perseverance");
    }

    if ("timer".startsWith(cleanInput) || "stopwatch".startsWith(cleanInput)) {
        customSuggestions.push("timer 5m", "timer 1m30s", "timer 30s", "stopwatch");
    }

    if ("repo".startsWith(cleanInput) || "github".startsWith(cleanInput)) {
        customSuggestions.push("repo facebook/react", "repo vercel/next.js", "github torvalds/linux");
    }

    if ("tickets".startsWith(cleanInput) || "showtimes".startsWith(cleanInput)) {
        customSuggestions.push("tickets Superman", "tickets Batman", "tickets Avengers");
    }

    if ("stream".startsWith(cleanInput) || "watch".startsWith(cleanInput)) {
        customSuggestions.push("stream Inception", "stream Interstellar", "watch The Matrix");
    }

    if ("reserve".startsWith(cleanInput) || "reservation".startsWith(cleanInput)) {
        customSuggestions.push("reserve steak Orlando", "reserve Italian Miami", "reserve sushi New York");
    }

    if ("convert".startsWith(cleanInput)) {
        customSuggestions.push("convert 100 USD to EUR", "convert 50 GBP to JPY", "convert 1000 CAD to USD");
    }

    if ("qr".startsWith(cleanInput)) {
        customSuggestions.push("qr https://vaii-two.vercel.app", "qr wifi-network-password");
    }

    if ("iss".startsWith(cleanInput) || "orbit".startsWith(cleanInput)) {
        customSuggestions.push("iss", "orbit");
    }

    if ("sunset".startsWith(cleanInput) || "sunrise".startsWith(cleanInput) || "solar".startsWith(cleanInput)) {
        customSuggestions.push("sunset Tokyo", "sunrise New York", "solar Paris");
    }

    if ("zip".startsWith(cleanInput) || "postal".startsWith(cleanInput)) {
        customSuggestions.push("zip 90210", "zip 32801", "zip 10001");
    }

    if ("duck".startsWith(cleanInput)) {
        customSuggestions.push("duck", "random duck");
    }

    if ("college".startsWith(cleanInput) || "university".startsWith(cleanInput)) {
        customSuggestions.push("university Harvard", "university Oxford", "college MIT");
    }

    if ("space".startsWith(cleanInput) || "nasa".startsWith(cleanInput)) {
        customSuggestions.push("space", "nasa");
    }

    if ("spaceweather".startsWith(cleanInput) || "solarwind".startsWith(cleanInput)) {
        customSuggestions.push("spaceweather", "solarwind");
    }

    if ("battery".startsWith(cleanInput) || "power".startsWith(cleanInput)) {
        customSuggestions.push("battery", "power");
    }

    if ("speed".startsWith(cleanInput) || "network".startsWith(cleanInput)) {
        customSuggestions.push("speed", "network");
    }

    if ("shorten".startsWith(cleanInput)) customSuggestions.push("shorten https://example.com");
    if ("expand".startsWith(cleanInput)) customSuggestions.push("expand https://is.gd/shortcode");
    if ("launches".startsWith(cleanInput) || "spacex".startsWith(cleanInput)) customSuggestions.push("launches", "spacex");
    if ("color".startsWith(cleanInput) || "hex".startsWith(cleanInput)) customSuggestions.push("color #ff0055", "hex 7289da");
    if ("subnet".startsWith(cleanInput) || "cidr".startsWith(cleanInput)) customSuggestions.push("subnet 192.168.1.0/24", "cidr 10.0.0.0/16");
    if ("mc".startsWith(cleanInput)) customSuggestions.push("mc hypixel.net");
    if ("http".startsWith(cleanInput) || "statuscat".startsWith(cleanInput)) customSuggestions.push("http 404", "http 500", "statuscat");
    if ("avatar".startsWith(cleanInput)) customSuggestions.push("avatar VAiiGuest");

    if ("onthisday".startsWith(cleanInput) || "history".startsWith(cleanInput)) {
        customSuggestions.push("onthisday", "history");
    }

    if ("advice".startsWith(cleanInput)) {
        customSuggestions.push("advice");
    }

    if ("age".startsWith(cleanInput)) {
        customSuggestions.push("age Logan", "age Alex", "age Emily", "age Liam");
    }

    if ("define".startsWith(cleanInput)) {
        customSuggestions.push("define serendipity", "define ephemeral", "define paradigm");
    }

    if ("dog".startsWith(cleanInput) || "cat".startsWith(cleanInput)) {
        customSuggestions.push("dog", "cat");
    }

    if ("country".startsWith(cleanInput)) {
        customSuggestions.push("country Japan", "country Brazil", "country Canada", "country Germany");
    }

    if ("drink".startsWith(cleanInput)) {
        customSuggestions.push("drink Margarita", "drink Mojito", "random drink");
    }

    if ("my ip".startsWith(cleanInput) || "ip".startsWith(cleanInput)) {
        customSuggestions.push("my ip", "ip lookup");
    }

    if ("trivia".startsWith(cleanInput) || "quiz".startsWith(cleanInput)) {
        customSuggestions.push("trivia", "quiz");
    }

    if ("free games".startsWith(cleanInput) || "deals".startsWith(cleanInput) || "giveaways".startsWith(cleanInput)) {
        customSuggestions.push("free games", "deals", "giveaways");
    }

    if ("joke".startsWith(cleanInput) || "make me laugh".startsWith(cleanInput)) {
        customSuggestions.push("joke", "tell me a joke", "make me laugh");
    }

    if ("song".startsWith(cleanInput) || cleanInput.startsWith("song")) {
        if (cleanInput === "song" || cleanInput === "song ") {
            customSuggestions.push("song Bohemian Rhapsody", "song Blinding Lights", "song Starboy", "song Shape of You");
        }
    }

    if ("anime".startsWith(cleanInput) || cleanInput.startsWith("anime")) {
        if (cleanInput === "anime" || cleanInput === "anime ") {
            customSuggestions.push("anime Attack on Titan", "anime Jujutsu Kaisen", "anime Naruto", "anime One Piece");
        }
    }

    if ("manga".startsWith(cleanInput) || cleanInput.startsWith("manga")) {
        if (cleanInput === "manga" || cleanInput === "manga ") {
            customSuggestions.push("manga Berserk", "manga Chainsaw Man", "manga One Piece", "manga Tokyo Ghoul");
        }
    }

    if ("pokemon".startsWith(cleanInput) || cleanInput.startsWith("pokemon")) {
        if (cleanInput === "pokemon" || cleanInput === "pokemon ") {
            customSuggestions.push("pokemon Pikachu", "pokemon Charizard", "pokemon Gengar", "pokemon Mewtwo");
        }
    }

    if ("book".startsWith(cleanInput) || cleanInput.startsWith("book")) {
        if (cleanInput === "book" || cleanInput === "book ") {
            customSuggestions.push("book The Hobbit", "book 1984", "book Harry Potter", "book The Great Gatsby");
        }
    }

    if ("news".startsWith(cleanInput) || cleanInput.startsWith("news")) {
        const newsPresets = ["news", "top news", "news about technology", "news about gaming", "news about science", "news about space", "news about artificial intelligence"];
        newsPresets.forEach(p => {
            if (p.startsWith(cleanInput) || p.includes(cleanInput)) customSuggestions.push(p);
        });
    }

    if ("movie".startsWith(cleanInput) || cleanInput.startsWith("movie")) {
        if (cleanInput === "movie" || cleanInput === "movie ") {
            customSuggestions.push("movie Superman", "movie Batman", "movie Inception", "movie Interstellar");
        }
    }

    if (searchAbortController) searchAbortController.abort();
    if (trimmedQuery.length < 2 || trimmedQuery.toLowerCase().startsWith('open ') || /\.[a-z]{2,6}/i.test(trimmedQuery)) {
        updateDatalist([], [], [], customSuggestions); 
        clearTimeout(debounceTimer); 
        return; 
    }

    let searchUrlQuery = trimmedQuery.replace(/map of |show map |weather in |time in |sunset in |sunset |sunrise in |sunrise |solar |reserve |reservation |tickets |ticket |stream |watch |play |yt |youtube |repo |github /i, "").trim();
    searchUrlQuery = searchUrlQuery.replace(/order me a |order a |order some |order | near me|find /i, "").trim();
    let baseGeoSearch = searchUrlQuery.split(',')[0].trim();
    const isFullAddressSearch = searchUrlQuery.includes(",") ||
        /\b\d{5}(?:-\d{4})?\b/.test(searchUrlQuery) ||
        /^\d+\s+\S+/.test(searchUrlQuery);

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        searchAbortController = new AbortController();
        const signal = searchAbortController.signal;

        const geoFetch = isFullAddressSearch
            ? Promise.resolve([])
            : fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(baseGeoSearch)}&count=5&language=en&format=json`, { signal })
            .then(res => res.json()).then(data => data.results || []).catch(() => []);
        const addressFetch = isFullAddressSearch
            ? searchLocationSuggestions(searchUrlQuery, url => fetch(url, { signal }))
                .catch(error => {
                    if (error.name !== "AbortError") {
                        console.error("Address autocomplete failed:", error);
                    }
                    return [];
                })
            : Promise.resolve([]);
        const wikiFetch = fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchUrlQuery)}&utf8=&format=json&origin=*`, { signal })
            .then(res => res.json()).then(data => data.query?.search?.map(item => item.title) || []).catch(() => []);
        const wikitubiaFetch = fetch(`https://youtube.fandom.com/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchUrlQuery)}&utf8=&format=json&origin=*`, { signal })
            .then(res => res.json()).then(data => data.query?.search?.map(item => item.title) || []).catch(() => []);

        let omdbSuggestionsFetch = Promise.resolve([]);
        if (cleanInput.startsWith("movie ") || cleanInput.startsWith("tickets ") || cleanInput.startsWith("stream ")) {
            let mTerm = trimmedQuery.replace(/^(movie|tickets|stream)\s+/i, '').trim();
            if (mTerm.length >= 2) {
                omdbSuggestionsFetch = fetch(`https://www.omdbapi.com/?s=${encodeURIComponent(mTerm)}&apikey=${OMDB_API_KEY}`, { signal })
                    .then(res => res.json())
                    .then(data => data.Search ? data.Search.slice(0, 5).map(m => `movie ${m.Title}`) : [])
                    .catch(() => []);
            }
        }

        let itunesSuggestionsFetch = Promise.resolve([]);
        if (cleanInput.startsWith("song ") || cleanInput.startsWith("play ")) {
            let sTerm = trimmedQuery.replace(/^(song|play)\s+/i, '').trim();
            if (sTerm.length >= 2) {
                itunesSuggestionsFetch = fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(sTerm)}&entity=song&limit=4`, { signal })
                    .then(res => res.json())
                    .then(data => data.results ? data.results.map(r => `play ${r.trackName} - ${r.artistName}`) : [])
                    .catch(() => []);
            }
        }

        let gnewsSuggestionsFetch = Promise.resolve([]);
        if (cleanInput.startsWith("news about ")) {
            let nTerm = trimmedQuery.substring(11).trim();
            if (nTerm.length >= 2) {
                const liveNewsUrl = `https://gnews.io/api/v4/search?q=${encodeURIComponent(nTerm)}&lang=en&apikey=${GNEWS_API_KEY}`;
                gnewsSuggestionsFetch = fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(liveNewsUrl)}`, { signal })
                    .then(res => res.json())
                    .then(data => data.articles ? data.articles.slice(0, 3).map(a => `news about ${a.title.substring(0, 32)}...`) : [])
                    .catch(() => []);
            }
        }

        Promise.all([geoFetch, addressFetch, wikiFetch, wikitubiaFetch, omdbSuggestionsFetch, itunesSuggestionsFetch, gnewsSuggestionsFetch]).then(([cities, addressPlaces, wikiTitles, wikitubiaTitles, omdbTitles, itunesTitles, gnewsTitles]) => {
            let combinedCustom = [...customSuggestions, ...omdbTitles, ...itunesTitles, ...gnewsTitles];
            updateDatalist(cities, wikiTitles, wikitubiaTitles, combinedCustom, addressPlaces);
        }).catch(() => {});
    }, 300);
});


// 1. Astronaut Headcount Telemetry
async function handleAstronautQuery() {
    handleVaiiDataOutput("Scanning Orbit...", '<div style="color: #00d2ff; padding: 12px;">🛰️ Intercepting orbital transponders...</div>');
    try {
        const target = encodeURIComponent('http://api.open-notify.org/astros.json');
        let res = await fetch('/api/proxy?url=' + target).catch(() => null);
        if (!res || !res.ok) {
            res = await fetch('https://api.allorigins.win/raw?url=' + target).catch(() => null);
        }
        if (!res || !res.ok) throw new Error('Orbital feed unreachable');

        const data = await res.json();
        
        const craftMap = {};
        (data.people || []).forEach(p => {
            if (!craftMap[p.craft]) craftMap[p.craft] = [];
            craftMap[p.craft].push(p.name);
        });

        let craftHtml = '';
        for (const [craft, crew] of Object.entries(craftMap)) {
            craftHtml += `
                <div style="margin-top: 10px; background: #161616; padding: 10px; border-radius: 6px; border-left: 3px solid #00d2ff;">
                    <div style="font-size: 0.82rem; font-weight: bold; color: #00d4ff; text-transform: uppercase;">🛰️ ${escapeHtml(craft)} Station</div>
                    <div style="font-size: 0.8rem; color: #ddd; margin-top: 4px; line-height: 1.4;">${crew.map(m => escapeHtml(m)).join(' • ')}</div>
                </div>
            `;
        }

        const count = data.number || (data.people ? data.people.length : 0);
        const card = `
            <div style="background: #181818; border: 1px solid #00d4ff; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="background: #00d4ff22; color: #00d4ff; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid #00d4ff55;">ORBITAL TELEMETRY</span>
                    <span style="font-size: 0.75rem; color: #aaa;">Active Personnel</span>
                </div>
                <div style="font-size: 1.4rem; font-weight: 800; color: #fff; margin: 10px 0 4px 0;">${count} Humans in Orbit</div>
                <div style="font-size: 0.8rem; color: #888;">Detected in Low-Earth Orbit across active space stations.</div>
                ${craftHtml}
            </div>
        `;
        handleVaiiDataOutput("", card);
    } catch (err) {
        handleVaiiDataOutput("Orbit Scan Failed", `<div style="color: #ff5555; padding: 12px;">⚠️ Failed to intercept orbital feed: ${escapeHtml(err.message)}</div>`);
    }
}

// 2. Flight Radar Telemetry
async function handleFlightQuery(callsign) {
    let raw = (callsign || '').trim().toUpperCase();

    const airlineMap = {
        'UNITED': 'UAL',
        'DELTA': 'DAL',
        'AMERICAN': 'AAL',
        'SOUTHWEST': 'SWA',
        'FEDEX': 'FDX',
        'UPS': 'UPS',
        'JETBLUE': 'JBU',
        'SPIRIT': 'NKS',
        'ALASKA': 'ASA',
        'AIR CANADA': 'ACA',
        'BRITISH AIRWAYS': 'BAW',
        'LUFTHANSA': 'DLH',
        'EMIRATES': 'UAE',
        'QANTAS': 'QFA',
        'AIR FRANCE': 'AFR',
        'RYANAIR': 'RYR'
    };

    let clean = raw;
    for (const [name, icao] of Object.entries(airlineMap)) {
        if (clean === name || clean.startsWith(name + ' ')) {
            clean = clean.replace(name, icao).replace(/\s+/g, '');
            break;
        }
    }

    // High-frequency active flagship daily flights for bare airline queries
    const activeRouteMap = {
        'UAL': ['UAL1', 'UAL2', 'UAL100', 'UAL420', 'UAL14', 'UAL200', 'UAL500', 'UAL1100'],
        'DAL': ['DAL1', 'DAL12', 'DAL100', 'DAL200', 'DAL300', 'DAL400', 'DAL500', 'DAL1200'],
        'AAL': ['AAL1', 'AAL2', 'AAL100', 'AAL200', 'AAL300', 'AAL400', 'AAL1000'],
        'SWA': ['SWA1', 'SWA100', 'SWA200', 'SWA300', 'SWA400', 'SWA500', 'SWA1000'],
        'FDX': ['FDX1', 'FDX10', 'FDX100', 'FDX200', 'FDX500', 'FDX1200'],
        'UPS': ['UPS1', 'UPS10', 'UPS100', 'UPS200', 'UPS500'],
        'JBU': ['JBU1', 'JBU100', 'JBU200', 'JBU300', 'JBU400'],
        'BAW': ['BAW1', 'BAW100', 'BAW117', 'BAW178', 'BAW200']
    };

    handleVaiiDataOutput("Radar Intercept...", `<div style="color: #28a745; padding: 12px;">📡 Intercepting ADS-B transponder for <strong>${escapeHtml(clean)}</strong>...</div>`);
    try {
        let plane = null;

        // 1. If it's a bare airline code with no digits, sweep through active routes
        if (/^[A-Z]{3}$/.test(clean) && activeRouteMap[clean]) {
            const routes = activeRouteMap[clean];
            for (const r of routes) {
                const targetUrl = 'https://api.adsb.lol/v2/callsign/' + encodeURIComponent(r);
                const res = await fetch('/api/proxy?url=' + encodeURIComponent(targetUrl)).catch(() => null);
                if (res && res.ok) {
                    const data = await res.json();
                    if (data.ac && data.ac.length > 0) {
                        plane = data.ac[0];
                        break;
                    }
                }
            }
        }

        // 2. Direct exact callsign check
        if (!plane && clean !== 'MIL' && clean !== 'PIA' && clean !== 'RADAR') {
            const targetUrl = 'https://api.adsb.lol/v2/callsign/' + encodeURIComponent(clean);
            let res = await fetch('/api/proxy?url=' + encodeURIComponent(targetUrl)).catch(() => null);
            if (res && res.ok) {
                const data = await res.json();
                if (data.ac && data.ac.length > 0) {
                    plane = data.ac[0];
                }
            }
        }

        // 3. Fallback: Query live air corridors (PIA & Military feeds)
        if (!plane) {
            const feeds = [
                'https://api.adsb.lol/v2/pia',
                'https://api.adsb.lol/v2/mil'
            ];

            for (const feedUrl of feeds) {
                if (plane) break;
                const res = await fetch('/api/proxy?url=' + encodeURIComponent(feedUrl)).catch(() => null);
                if (res && res.ok) {
                    const data = await res.json();
                    const list = data.ac || [];
                    if (clean === 'MIL' || clean === 'PIA' || clean === 'RADAR' || !clean) {
                        plane = list[Math.floor(Math.random() * Math.min(list.length, 10))];
                    } else {
                        plane = list.find(p => {
                            const cs = (p.flight || '').trim().toUpperCase();
                            const hex = (p.hex || '').trim().toUpperCase();
                            return cs.includes(clean) || hex === clean;
                        });
                    }
                }
            }
        }

        if (!plane) {
            handleVaiiDataOutput("Flight Radar", `
                <div style="background: #181818; border: 1px solid #ffaa00; border-radius: 8px; padding: 14px; margin: 10px 0; color: #fff;">
                    <strong style="color: #ffaa00;">✈️ Transponder Radar: ${escapeHtml(clean)}</strong>
                    <p style="color: #aaa; font-size: 0.85rem; margin: 6px 0;">No active airborne ADS-B transponder broadcast detected for this flight or carrier right now.</p>
                    <div style="font-size: 0.8rem; color: #777;">Tip: Try active carrier feeds like <code>flight united</code>, <code>flight delta</code>, <code>flight swa</code>, or active military transponders with <code>flight mil</code>.</div>
                </div>
            `);
            return;
        }

        const transponderCallsign = (plane.flight || clean).trim();
        const icao24 = plane.hex || 'N/A';
        const type = plane.t || plane.desc || 'Commercial / Transport';
        const altFeet = (plane.alt_baro !== undefined && plane.alt_baro !== "ground") ? Number(plane.alt_baro).toLocaleString() + ' ft' : 'Ground';
        const speedKnots = plane.gs !== undefined ? Math.round(plane.gs) + ' kts' : 'N/A';
        const mach = plane.mach !== undefined ? 'Mach ' + plane.mach : (plane.gs ? 'Mach ' + (plane.gs / 661.47).toFixed(2) : 'N/A');
        const heading = plane.track !== undefined ? Math.round(plane.track) + '°' : 'N/A';
        const lat = plane.lat !== undefined ? Number(plane.lat).toFixed(2) : 'N/A';
        const lon = plane.lon !== undefined ? Number(plane.lon).toFixed(2) : 'N/A';
        const squawk = plane.squawk || 'Standard';

        const card = `
            <div style="background: #181818; border: 1px solid #28a745; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="background: #28a74522; color: #28a745; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid #28a74555;">RADAR CONTACT</span>
                    <span style="font-size: 0.75rem; color: #aaa;">ICAO24: <code>${escapeHtml(icao24.toUpperCase())}</code></span>
                </div>
                <div style="font-size: 1.4rem; font-weight: 800; color: #fff; margin: 10px 0 4px 0;">✈️ ${escapeHtml(transponderCallsign)}</div>
                <div style="font-size: 0.82rem; color: #888; margin-bottom: 12px;">Model: ${escapeHtml(type)} • Squawk: ${escapeHtml(squawk)}</div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.82rem;">
                    <div style="background: #222; padding: 8px; border-radius: 6px;"><strong>Altitude:</strong> ${altFeet}</div>
                    <div style="background: #222; padding: 8px; border-radius: 6px;"><strong>Airspeed:</strong> ${speedKnots} (${mach})</div>
                    <div style="background: #222; padding: 8px; border-radius: 6px;"><strong>Heading:</strong> ${heading}</div>
                    <div style="background: #222; padding: 8px; border-radius: 6px;"><strong>Telemetry:</strong> ${lat}, ${lon}</div>
                </div>
            </div>
        `;
        handleVaiiDataOutput("", card);
    } catch (err) {
        handleVaiiDataOutput("Flight Radar", `<div style="color: #ff5555; padding: 12px;">⚠️ Transponder feed error: ${escapeHtml(err.message)}</div>`);
    }
}

// 3. Near-Earth Asteroid Radar (NASA NeoWs)
async function handleNeoQuery() {
    handleVaiiDataOutput("Planetary Defense Scan...", '<div style="color: #e0ac00; padding: 12px;">🔭 Scanning NASA NeoWs radar feeds...</div>');
    try {
        const today = new Date().toISOString().split('T')[0];
        const res = await fetch(`https://api.nasa.gov/neo/rest/v1/feed?start_date=${today}&end_date=${today}&api_key=DEMO_KEY`);
        if (!res.ok) throw new Error('NASA NeoWs endpoint unavailable');
        const data = await res.json();
        
        const asteroids = data.near_earth_objects[today] || [];
        asteroids.sort((a, b) => (b.is_potentially_hazardous_asteroid ? 1 : 0) - (a.is_potentially_hazardous_asteroid ? 1 : 0));
        const topAsteroids = asteroids.slice(0, 4);

        let listHtml = '';
        topAsteroids.forEach(ast => {
            const diamMin = Math.round(ast.estimated_diameter?.meters?.estimated_diameter_min || 0);
            const diamMax = Math.round(ast.estimated_diameter?.meters?.estimated_diameter_max || 0);
            const missDistKm = Math.round(parseFloat(ast.close_approach_data[0]?.miss_distance?.kilometers || 0)).toLocaleString();
            const kmh = Math.round(parseFloat(ast.close_approach_data[0]?.relative_velocity?.kilometers_per_hour || 0)).toLocaleString();
            const hazard = ast.is_potentially_hazardous_asteroid;

            listHtml += `
                <div style="margin-top: 8px; background: #222; border-left: 3px solid ${hazard ? '#ff4444' : '#28a745'}; padding: 10px; border-radius: 6px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <strong style="color: #fff; font-size: 0.88rem;">☄️ ${escapeHtml(ast.name.replace(/[()]/g, ''))}</strong>
                        <span style="font-size: 0.7rem; font-weight: bold; color: ${hazard ? '#ff4444' : '#28a745'};">${hazard ? '⚠️ HAZARDOUS' : 'SAFE'}</span>
                    </div>
                    <div style="font-size: 0.78rem; color: #aaa; margin-top: 4px;">
                        Diameter: ~${diamMin}-${diamMax}m • Speed: ${kmh} km/h<br>
                        Miss Distance: ${missDistKm} km
                    </div>
                </div>
            `;
        });

        const card = `
            <div style="background: #181818; border: 1px solid #e0ac00; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="background: #e0ac0022; color: #e0ac00; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid #e0ac0055;">PLANETARY DEFENSE</span>
                    <span style="font-size: 0.75rem; color: #aaa;">NASA NeoWs</span>
                </div>
                <div style="font-size: 1.3rem; font-weight: 800; color: #fff; margin: 10px 0 4px 0;">Asteroid Close Approaches</div>
                <div style="font-size: 0.8rem; color: #888; margin-bottom: 8px;">Tracked objects within Earth's orbital corridor today.</div>
                ${listHtml}
            </div>
        `;
        handleVaiiDataOutput("", card);
    } catch (err) {
        handleVaiiDataOutput("Planetary Defense Error", `<div style="color: #ff5555; padding: 12px;">⚠️ Asteroid radar feed failed: ${escapeHtml(err.message)}</div>`);
    }
}

// 4. DNS over HTTPS Resolver
async function handleDnsQuery(domain) {
    const cleanDomain = domain.replace(/^(https?:\/\/)/i, '').split('/')[0].trim();
    handleVaiiDataOutput("DNS Lookup...", `<div style="color: #4285f4; padding: 12px;">🌐 Resolving records for ${escapeHtml(cleanDomain)}...</div>`);
    try {
        const [aRes, aaaaRes, mxRes] = await Promise.all([
            fetch(`https://dns.google/resolve?name=${encodeURIComponent(cleanDomain)}&type=A`).then(r => r.json()).catch(() => ({})),
            fetch(`https://dns.google/resolve?name=${encodeURIComponent(cleanDomain)}&type=AAAA`).then(r => r.json()).catch(() => ({})),
            fetch(`https://dns.google/resolve?name=${encodeURIComponent(cleanDomain)}&type=MX`).then(r => r.json()).catch(() => ({}))
        ]);

        const aRecords = aRes.Answer?.map(a => escapeHtml(a.data)) || ['None'];
        const aaaaRecords = aaaaRes.Answer?.map(a => escapeHtml(a.data)) || ['None'];
        const mxRecords = mxRes.Answer?.map(a => escapeHtml(a.data)) || ['None'];

        const card = `
            <div style="background: #181818; border: 1px solid #4285f4; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff; font-family: monospace;">
                <div style="display: flex; justify-content: space-between; align-items: center; font-family: sans-serif;">
                    <span style="background: #4285f422; color: #4285f4; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid #4285f455;">DNS TELEMETRY</span>
                    <span style="font-size: 0.75rem; color: #aaa;">Google DoH</span>
                </div>
                <div style="font-size: 1.2rem; font-weight: bold; color: #fff; margin: 10px 0 8px 0; font-family: sans-serif;">🌐 ${escapeHtml(cleanDomain)}</div>
                
                <div style="margin-top: 8px; font-size: 0.8rem; background: #111; padding: 10px; border-radius: 6px;">
                    <strong style="color: #4285f4;">[A Records] (IPv4)</strong><br>
                    ${aRecords.join('<br>')}<br><br>
                    <strong style="color: #34a853;">[AAAA Records] (IPv6)</strong><br>
                    ${aaaaRecords.join('<br>')}<br><br>
                    <strong style="color: #fbbc05;">[MX Records] (Mail Exchangers)</strong><br>
                    ${mxRecords.join('<br>')}
                </div>
            </div>
        `;
        handleVaiiDataOutput("", card);
    } catch (err) {
        handleVaiiDataOutput("DNS Lookup Failed", `<div style="color: #ff5555; padding: 12px;">⚠️ DNS resolution failed: ${escapeHtml(err.message)}</div>`);
    }
}

// 5. Open Food Facts Barcode Decrypter
async function handleBarcodeQuery(barcode) {
    const cleanCode = barcode.replace(/[^\d]/g, '').trim();
    handleVaiiDataOutput("Scanning Product...", `<div style="color: #ff7043; padding: 12px;">🛒 Querying global food registry for code <code>${escapeHtml(cleanCode)}</code>...</div>`);
    try {
        const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${cleanCode}.json`);
        if (!res.ok) throw new Error('Open Food Facts database offline');
        const data = await res.json();

        if (data.status !== 1 || !data.product) {
            handleVaiiDataOutput("Product Not Found", `
                <div style="background: #181818; border: 1px solid #e91e63; border-radius: 8px; padding: 14px; margin: 10px 0; color: #fff;">
                    <strong style="color: #e91e63;">🛒 Barcode Unrecognized</strong>
                    <p style="color: #aaa; font-size: 0.85rem; margin: 6px 0;">Barcode <code>${escapeHtml(cleanCode)}</code> was not located in Open Food Facts.</p>
                </div>
            `);
            return;
        }

        const prod = data.product;
        const name = prod.product_name || 'Unknown Product';
        const brand = prod.brands || 'Generic / Unbranded';
        const grade = (prod.nutrition_grades || 'unknown').toUpperCase();
        const palmOil = prod.ingredients_from_palm_oil_n > 0 ? '⚠️ Contains Palm Oil' : '🌿 No Palm Oil';
        const img = prod.image_front_small_url || prod.image_small_url || '';

        const card = `
            <div style="background: #181818; border: 1px solid #ff7043; border-radius: 10px; padding: 16px; margin: 10px 0; color: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="background: #ff704322; color: #ff7043; font-size: 0.72rem; font-weight: bold; padding: 3px 8px; border-radius: 4px; border: 1px solid #ff704355;">GROCERY TELEMETRY</span>
                    <span style="font-size: 0.75rem; color: #aaa;"><code>${escapeHtml(cleanCode)}</code></span>
                </div>
                <div style="display: flex; gap: 12px; margin-top: 12px; align-items: center;">
                    ${img ? `<img src="${escapeHtml(img)}" style="width: 50px; height: 50px; object-fit: contain; border-radius: 6px; background: #222;">` : ''}
                    <div>
                        <div style="font-size: 1.15rem; font-weight: bold; color: #fff;">${escapeHtml(name)}</div>
                        <div style="font-size: 0.8rem; color: #888;">${escapeHtml(brand)}</div>
                    </div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; font-size: 0.8rem;">
                    <div style="background: #222; padding: 8px; border-radius: 6px;"><strong>Nutri-Score:</strong> Grade ${escapeHtml(grade)}</div>
                    <div style="background: #222; padding: 8px; border-radius: 6px;">${palmOil}</div>
                </div>
                ${prod.ingredients_text ? `<div style="font-size: 0.75rem; color: #aaa; margin-top: 10px; background: #111; padding: 8px; border-radius: 6px; line-height: 1.4;"><strong>Ingredients:</strong> ${escapeHtml(prod.ingredients_text.slice(0, 180))}...</div>` : ''}
            </div>
        `;
        handleVaiiDataOutput("", card);
    } catch (err) {
        handleVaiiDataOutput("Scan Failed", `<div style="color: #ff5555; padding: 12px;">⚠️ Barcode decryption failed: ${escapeHtml(err.message)}</div>`);
    }
}

function isValidIsbn(isbn) {
    const cleanIsbn = isbn.replace(/[\s-]/g, "").toUpperCase();
    const isIsbn10 = /^\d{9}[\dX]$/.test(cleanIsbn);
    const isIsbn13 = /^\d{13}$/.test(cleanIsbn);
    const validIsbn10 = isIsbn10 && [...cleanIsbn].reduce((sum, digit, index) =>
        sum + (10 - index) * (digit === "X" ? 10 : Number(digit)), 0) % 11 === 0;
    const validIsbn13 = isIsbn13 && [...cleanIsbn].reduce((sum, digit, index) =>
        sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0) % 10 === 0;
    return validIsbn10 || validIsbn13;
}

function getIsbnFromBarcodeValue(value) {
    const cleanValue = value.replace(/[\s-]/g, "").toUpperCase();
    const isbn13 = cleanValue.match(/\d{13}/)?.[0];
    if (isbn13 && isValidIsbn(isbn13)) return isbn13;
    const isbn10 = cleanValue.match(/\d{9}[\dX]/)?.[0];
    return isbn10 && isValidIsbn(isbn10) ? isbn10 : null;
}

async function detectBarcodeInImage(command, imageBase64, mimeType) {
    const allowedFormats = command === "isbn"
        ? ["ean_13", "isbn_10", "isbn_13"]
        : ["ean_13", "ean_8", "upc_a", "upc_e"];

    if (typeof window.BarcodeDetector === "function" && typeof createImageBitmap === "function") {
        try {
            const supportedFormats = await window.BarcodeDetector.getSupportedFormats();
            const formats = allowedFormats.filter(format => supportedFormats.includes(format));
            if (formats.length) {
                const bytes = Uint8Array.from(atob(imageBase64), character => character.charCodeAt(0));
                const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType || "image/jpeg" }));
                try {
                    const detector = new window.BarcodeDetector({ formats });
                    const detections = await detector.detect(bitmap);
                    const code = detections.map(detection => detection.rawValue).find(value =>
                        command === "isbn"
                            ? getIsbnFromBarcodeValue(value) !== null
                            : /^\d{8,14}$/.test(value.replace(/\D/g, ""))
                    );
                    if (code) {
                        return command === "isbn"
                            ? getIsbnFromBarcodeValue(code)
                            : code.replace(/\D/g, "");
                    }
                } finally {
                    bitmap.close();
                }
            }
        } catch (err) {
            console.warn("Native barcode detection failed; trying image recognition:", err);
        }
    }

    if (blockGeminiDuringAssessment()) return false;

    const prompt = command === "isbn"
        ? "Read the ISBN barcode in this image. Return only its valid ISBN-10 or ISBN-13 digits (X is allowed as the ISBN-10 check digit). If there is no clearly readable ISBN barcode, return NONE. Do not guess."
        : "Read the UPC/EAN barcode in this image. Return only the barcode digits (8 to 14 digits). If there is no clearly readable product barcode, return NONE. Do not guess.";
    const apiKey = getActiveGeminiKey();
    const deadline = Date.now() + GEMINI_FALLBACK_TIMEOUT_MS;
    const visionModels = BASELINE_FALLBACK_TREE.filter(model => model.id.startsWith("gemini"));
    let lastError = null;

    for (const model of visionModels) {
        try {
            const response = await requestGeminiModel(model, apiKey, {
                contents: [{
                    parts: [
                        { text: prompt },
                        {
                            inline_data: {
                                mime_type: mimeType || "image/jpeg",
                                data: imageBase64
                            }
                        }
                    ]
                }]
            }, deadline);
            const text = response.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
            if (command === "isbn") {
                return getIsbnFromBarcodeValue(text);
            }
            return text.match(/\b\d{8,14}\b/)?.[0] || null;
        } catch (err) {
            lastError = err;
            console.warn(`Barcode image recognition failed on ${model.id}:`, err);
            if (Date.now() >= deadline) break;
        }
    }

    throw lastError || new Error("Image barcode recognition could not be completed.");
}

async function handleBarcodeImageScan(command) {
    if (!activeImageBase64) return;
    const imageBase64 = activeImageBase64;
    const mimeType = activeImageMimeType;
    handleVaiiDataOutput(
        command === "isbn" ? "Scanning ISBN Image..." : "Scanning Product Image...",
        `<div style="color:#4da3ff; padding:12px;">Reading the barcode from the uploaded image...</div>`
    );

    try {
        const code = await detectBarcodeInImage(command, imageBase64, mimeType);
        if (code === false) return;
        if (!code) {
            handleVaiiDataOutput("Barcode Not Found", `
                <div style="background:#181818; border:1px solid #ffb74d; border-radius:8px; padding:14px; color:#ccc;">
                    No readable ${command === "isbn" ? "ISBN" : "UPC/EAN"} barcode was found in the image. Try a clear, well-lit image with the full barcode visible.
                </div>
            `);
            return;
        }

        if (activeImageBase64 === imageBase64) clearActiveImage();
        if (command === "isbn") {
            await handleOpenLibraryIsbnQuery(code);
        } else {
            await handleBarcodeQuery(code);
        }
    } catch (err) {
        console.error("Barcode image scan failed:", err);
        handleVaiiDataOutput("Barcode Image Scan Failed", `
            <div style="color:#ff5555; padding:12px;">⚠️ Could not scan the barcode image: ${escapeHtml(err.message)}</div>
        `);
    }
}

async function handleAsciiWeatherQuery(location) {
    const cleanLocation = location.trim();
    if (!cleanLocation) {
        handleVaiiDataOutput("ASCII Weather", `
            <div style="background:#181818; border:1px solid #00bcd4; border-radius:8px; padding:14px; color:#ccc;">
                Usage: <code>/asciiweather [city]</code> (for example, <code>/asciiweather London</code>).
            </div>
        `);
        return;
    }

    handleVaiiDataOutput("ASCII Weather", `<div style="color:#00bcd4; padding:12px;">Fetching terminal weather for ${escapeHtml(cleanLocation)}...</div>`);
    try {
        const response = await fetch(`https://wttr.in/${encodeURIComponent(cleanLocation)}?0&T&A`);
        if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
        const weatherText = await response.text();
        if (!weatherText.trim()) throw new Error("Weather service returned an empty report");
        handleVaiiDataOutput(`Terminal weather for ${cleanLocation}.`, `
            <div style="background:#0d1117; border:1px solid #30363d; border-radius:8px; padding:14px; overflow:auto;">
                <div style="color:#7ee787; font: bold 0.78rem monospace; margin-bottom:8px;">WTTR.IN · ${escapeHtml(cleanLocation)}</div>
                <pre style="color:#c9d1d9; font:0.78rem/1.35 'Courier New',monospace; white-space:pre; margin:0;">${escapeHtml(weatherText.slice(0, 16000))}</pre>
            </div>
        `);
    } catch (err) {
        console.error("ASCII weather lookup failed:", err);
        handleVaiiDataOutput("ASCII weather lookup failed.", `<div style="color:#ff5555; padding:12px;">⚠️ Could not fetch terminal weather: ${escapeHtml(err.message)}</div>`);
    }
}

async function handleOpenLibraryIsbnQuery(isbn) {
    const cleanIsbn = isbn.replace(/[\s-]/g, "").toUpperCase();
    if (!isValidIsbn(cleanIsbn)) {
        handleVaiiDataOutput("ISBN Lookup", `
            <div style="background:#181818; border:1px solid #4da3ff; border-radius:8px; padding:14px; color:#ccc;">
                Enter a valid ISBN-10 or ISBN-13 barcode. Usage: <code>/isbn [code]</code>.
            </div>
        `);
        return;
    }

    handleVaiiDataOutput("Open Library ISBN Lookup", `<div style="color:#4da3ff; padding:12px;">Looking up ISBN ${escapeHtml(cleanIsbn)}...</div>`);
    try {
        const response = await fetch(`https://openlibrary.org/isbn/${encodeURIComponent(cleanIsbn)}.json`);
        if (!response.ok) {
            if (response.status === 404) throw new Error("No book record was found for that ISBN");
            throw new Error(`Open Library returned ${response.status}`);
        }
        const book = await response.json();
        const authors = await Promise.all((book.authors || []).map(async author => {
            if (author.name) return author.name;
            if (!author.key) return "";
            const authorResponse = await fetch(`https://openlibrary.org${author.key}.json`);
            if (!authorResponse.ok) throw new Error(`Could not load author record (${authorResponse.status})`);
            const authorData = await authorResponse.json();
            return authorData.name || "";
        }));
        const authorNames = authors.filter(Boolean);
        const title = book.title || "Title unavailable";
        const publishers = (book.publishers || []).join(", ") || "Publisher unavailable";
        const coverId = book.covers?.[0];
        const coverUrl = coverId ? `https://covers.openlibrary.org/b/id/${encodeURIComponent(coverId)}-L.jpg` : "";

        handleVaiiDataOutput(`${title}${authorNames.length ? ` by ${authorNames.join(", ")}` : ""}`, `
            <div style="background:#181818; border:1px solid #4da3ff; border-radius:10px; padding:16px; color:#eee; display:flex; gap:14px; align-items:flex-start;">
                ${coverUrl ? `<img src="${escapeHtml(coverUrl)}" alt="Cover of ${escapeHtml(title)}" style="width:96px; max-height:144px; object-fit:cover; border-radius:5px; background:#222;">` : ""}
                <div style="min-width:0;">
                    <div style="color:#4da3ff; font-size:0.72rem; font-weight:bold; text-transform:uppercase;">📚 Open Library · ISBN ${escapeHtml(cleanIsbn)}</div>
                    <div style="font-size:1.15rem; font-weight:bold; margin:7px 0;">${escapeHtml(title)}</div>
                    <div style="color:#bbb; font-size:0.87rem;"><strong>Author${authorNames.length === 1 ? "" : "s"}:</strong> ${escapeHtml(authorNames.join(", ") || "Not listed")}</div>
                    <div style="color:#bbb; font-size:0.87rem; margin-top:4px;"><strong>Publisher${(book.publishers || []).length === 1 ? "" : "s"}:</strong> ${escapeHtml(publishers)}</div>
                    <a href="https://openlibrary.org/isbn/${encodeURIComponent(cleanIsbn)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; margin-top:9px; color:#4da3ff; font-size:0.82rem;">View book record ↗</a>
                </div>
            </div>
        `);
    } catch (err) {
        console.error("ISBN lookup failed:", err);
        handleVaiiDataOutput("ISBN lookup failed.", `<div style="color:#ff5555; padding:12px;">⚠️ Could not retrieve the book record: ${escapeHtml(err.message)}</div>`);
    }
}

async function handleChuckNorrisQuery() {
    handleVaiiDataOutput("Chuck Norris Database", `<div style="color:#ffc107; padding:12px;">Fetching a Chuck Norris fact...</div>`);
    try {
        const response = await fetch("https://api.chucknorris.io/jokes/random");
        if (!response.ok) throw new Error(`Joke service returned ${response.status}`);
        const data = await response.json();
        if (typeof data.value !== "string" || !data.value.trim()) throw new Error("Joke service returned no fact");
        handleVaiiDataOutput(data.value, `
            <div style="background:#1a1a1a; padding:16px; border-radius:12px; border-left:4px solid #ffc107; color:#eee;">
                <div style="font-size:0.75rem; color:#ffc107; text-transform:uppercase; font-weight:bold; margin-bottom:7px;">💪 Chuck Norris Fact</div>
                <div style="font-size:1.05rem; line-height:1.45;">${escapeHtml(data.value)}</div>
            </div>
        `);
    } catch (err) {
        console.error("Chuck Norris lookup failed:", err);
        handleVaiiDataOutput("Chuck Norris lookup failed.", `<div style="color:#ff5555; padding:12px;">⚠️ Could not load a Chuck Norris fact: ${escapeHtml(err.message)}</div>`);
    }
}

function renderAdditionalApiUsage(title, icon, color, description, syntax, examples, detail = "") {
    handleVaiiDataOutput(title, `
        <div style="background:#181818; border:1px solid ${color}; border-radius:8px; padding:14px; margin-top:10px; color:#fff;">
            <strong style="color:${color}; font-size:0.95rem;">${icon} ${escapeHtml(title)}</strong>
            <p style="color:#aaa; font-size:0.82rem; margin:8px 0;">${escapeHtml(detail || description)}</p>
            <div style="font-size:0.8rem; color:#888;">
                Syntax: <code style="color:${color};">${escapeHtml(syntax)}</code><br>
                Example: ${examples.map(example => `<code style="color:#eee;">${escapeHtml(example)}</code>`).join(" or ")}
            </div>
        </div>
    `);
}

async function handleAirQualityQuery(location) {
    const cleanLocation = location.trim();
    const title = "Air Quality Lookup";
    const description = "Enter a city or place name to view its current US Air Quality Index and major pollutant readings.";
    if (!cleanLocation) {
        renderAdditionalApiUsage(title, "🌫️", "#7bc8a4", description, "airquality [city]", ["airquality Tokyo", "aqi Los Angeles"]);
        return;
    }

    handleVaiiDataOutput(title, `<div style="color:#7bc8a4; padding:12px;">Finding current air quality for ${escapeHtml(cleanLocation)}...</div>`);
    try {
        const geocodingResponse = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanLocation)}&count=1&language=en&format=json`);
        if (!geocodingResponse.ok) throw new Error(`Location search returned ${geocodingResponse.status}`);
        const geocodingData = await geocodingResponse.json();
        const place = geocodingData.results?.[0];
        if (!place) {
            renderAdditionalApiUsage(title, "🌫️", "#7bc8a4", description, "airquality [city]", ["airquality Tokyo", "aqi Los Angeles"], `Couldn't find a location matching "${cleanLocation}". Enter a city or place name.`);
            return;
        }

        const qualityUrl = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
        qualityUrl.search = new URLSearchParams({
            latitude: String(place.latitude),
            longitude: String(place.longitude),
            current: "us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,carbon_monoxide",
            timezone: "auto"
        }).toString();
        const qualityResponse = await fetch(qualityUrl);
        if (!qualityResponse.ok) throw new Error(`Air-quality service returned ${qualityResponse.status}`);
        const qualityData = await qualityResponse.json();
        const current = qualityData.current;
        if (!current || current.us_aqi === null || current.us_aqi === undefined || !Number.isFinite(Number(current.us_aqi))) {
            throw new Error("Air-quality service returned no current AQI reading");
        }

        const aqi = Number(current.us_aqi);
        const levels = [
            { limit: 50, label: "Good", color: "#28a745" },
            { limit: 100, label: "Moderate", color: "#ffc107" },
            { limit: 150, label: "Unhealthy for Sensitive Groups", color: "#fd7e14" },
            { limit: 200, label: "Unhealthy", color: "#dc3545" },
            { limit: 300, label: "Very Unhealthy", color: "#8b5cf6" },
            { limit: Infinity, label: "Hazardous", color: "#7e0023" }
        ];
        const level = levels.find(item => aqi <= item.limit);
        const placeName = [place.name, place.admin1, place.country].filter((part, index, parts) => part && parts.indexOf(part) === index).join(", ");
        const pollutants = [
            ["PM2.5", current.pm2_5, "μg/m³"],
            ["PM10", current.pm10, "μg/m³"],
            ["Ozone", current.ozone, "μg/m³"],
            ["Nitrogen dioxide", current.nitrogen_dioxide, "μg/m³"],
            ["Carbon monoxide", current.carbon_monoxide, "μg/m³"]
        ].filter(([, value]) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)));

        handleVaiiDataOutput(`Air quality in ${placeName}: US AQI ${aqi}, ${level.label}.`, `
            <div style="background:#181818; border:1px solid ${level.color}; border-radius:10px; padding:16px; margin:10px 0; color:#fff;">
                <div style="font-size:0.72rem; color:#aaa; text-transform:uppercase; font-weight:bold;">🌫️ Current Air Quality · Open-Meteo</div>
                <div style="font-size:1.05rem; font-weight:bold; margin:5px 0 12px;">${escapeHtml(placeName)}</div>
                <div style="display:flex; align-items:center; gap:12px; background:#222; border-radius:8px; padding:12px;">
                    <strong style="font-size:2rem; color:${level.color};">${aqi}</strong>
                    <div><div style="font-size:0.72rem; color:#aaa;">US AIR QUALITY INDEX</div><div style="font-weight:bold; color:${level.color};">${escapeHtml(level.label)}</div></div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:7px; margin-top:10px; font-size:0.8rem;">
                    ${pollutants.map(([name, value, unit]) => `<div style="background:#222; padding:8px; border-radius:6px; color:#bbb;">${escapeHtml(name)} <strong style="display:block; color:#fff; margin-top:3px;">${Number(value).toFixed(1)} ${unit}</strong></div>`).join("")}
                </div>
                <div style="font-size:0.72rem; color:#777; margin-top:9px;">Updated ${escapeHtml(current.time || "recently")} · AQI may not reflect every neighborhood.</div>
            </div>
        `);
    } catch (err) {
        console.error("Air-quality lookup failed:", err);
        handleVaiiDataOutput("Air-quality lookup failed.", `<div style="color:#ff5555; padding:12px;">⚠️ Could not retrieve air quality for ${escapeHtml(cleanLocation)}: ${escapeHtml(err.message)}</div>`);
    }
}

async function handleHolidayQuery(countryCode) {
    const cleanCountryCode = countryCode.trim().toUpperCase();
    const title = "Upcoming Public Holidays";
    const description = "Enter a two-letter country code to look up upcoming public holidays.";
    if (!/^[A-Z]{2}$/.test(cleanCountryCode)) {
        renderAdditionalApiUsage(title, "📅", "#4da3ff", description, "holiday [country code]", ["holiday US", "holiday GB"],
            cleanCountryCode ? "Use a two-letter country code such as US, CA, or GB." : description);
        return;
    }

    handleVaiiDataOutput(title, `<div style="color:#4da3ff; padding:12px;">Checking upcoming public holidays for ${escapeHtml(cleanCountryCode)}...</div>`);
    try {
        const countriesResponse = await fetch("https://date.nager.at/api/v3/AvailableCountries");
        if (!countriesResponse.ok) throw new Error(`Country-list service returned ${countriesResponse.status}`);
        const countries = await countriesResponse.json();
        if (!Array.isArray(countries)) throw new Error("Country-list service returned an unexpected response");
        if (!countries.some(country => country.countryCode === cleanCountryCode)) {
            renderAdditionalApiUsage(title, "📅", "#4da3ff", description, "holiday [country code]", ["holiday US", "holiday GB"], `No supported country matched "${cleanCountryCode}". Use a two-letter country code such as US, CA, or GB.`);
            return;
        }

        const response = await fetch(`https://date.nager.at/api/v3/NextPublicHolidays/${encodeURIComponent(cleanCountryCode)}`);
        if (!response.ok) throw new Error(`Holiday service returned ${response.status}`);
        const holidays = await response.json();
        if (!Array.isArray(holidays)) throw new Error("Holiday service returned an unexpected response");
        if (holidays.length === 0) {
            handleVaiiDataOutput(`No upcoming public holidays listed for ${cleanCountryCode}.`, `<div style="color:#aaa; padding:12px;">No upcoming public holidays were listed for ${escapeHtml(cleanCountryCode)}.</div>`);
            return;
        }

        const holidayRows = holidays.slice(0, 6).map(holiday => {
            const parsedDate = new Date(`${holiday.date}T12:00:00`);
            const dateLabel = Number.isNaN(parsedDate.getTime()) ? holiday.date : parsedDate.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
            return `<div style="display:flex; justify-content:space-between; align-items:center; gap:12px; padding:9px 0; border-top:1px solid #2a2a2a;">
                <div><strong style="color:#eee;">${escapeHtml(holiday.localName || holiday.name || "Public holiday")}</strong>${holiday.localName && holiday.name && holiday.localName !== holiday.name ? `<div style="font-size:0.75rem; color:#888;">${escapeHtml(holiday.name)}</div>` : ""}</div>
                <span style="color:#4da3ff; white-space:nowrap; font-size:0.8rem;">${escapeHtml(dateLabel)}</span>
            </div>`;
        }).join("");
        handleVaiiDataOutput(`Upcoming public holidays in ${cleanCountryCode}`, `
            <div style="background:#181818; border:1px solid #4da3ff; border-radius:10px; padding:16px; margin:10px 0; color:#fff;">
                <div style="font-size:0.72rem; color:#4da3ff; text-transform:uppercase; font-weight:bold;">📅 Upcoming Public Holidays · Nager.Date</div>
                <div style="font-size:1.15rem; font-weight:bold; margin:5px 0 9px;">${escapeHtml(cleanCountryCode)}</div>
                ${holidayRows}
            </div>
        `);
    } catch (err) {
        console.error("Public holiday lookup failed:", err);
        handleVaiiDataOutput("Public holiday lookup failed.", `<div style="color:#ff5555; padding:12px;">⚠️ Could not retrieve public holidays for ${escapeHtml(cleanCountryCode)}: ${escapeHtml(err.message)}</div>`);
    }
}

async function handleCryptoQuery(symbol) {
    const cleanSymbol = symbol.trim();
    if (!cleanSymbol) {
        handleVaiiDataOutput("Crypto Ticker", `<div style="background:#181818; border:1px solid #6f42c1; border-radius:8px; padding:14px; color:#ccc;">Usage: <code>/crypto [symbol]</code> (for example, <code>/crypto BTC</code>).</div>`);
        return;
    }

    handleVaiiDataOutput("Crypto Ticker", `<div style="color:#a98bdf; padding:12px;">Fetching live market data for ${escapeHtml(cleanSymbol.toUpperCase())}...</div>`);
    try {
        let asset = resolveCryptoAsset(cleanSymbol);
        if (!asset) {
            const searchResponse = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(cleanSymbol)}`);
            if (!searchResponse.ok) throw new Error(`CoinGecko search returned ${searchResponse.status}`);
            const searchData = await searchResponse.json();
            asset = resolveCryptoAsset(cleanSymbol, searchData.coins || []);
        }

        if (!asset) {
            handleVaiiDataOutput("Crypto asset not found.", `<div style="color:#ff5555; padding:12px;">No CoinGecko asset matched symbol <code>${escapeHtml(cleanSymbol.toUpperCase())}</code>.</div>`);
            return;
        }

        const marketResponse = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(asset.id)}&price_change_percentage=24h`);
        if (!marketResponse.ok) throw new Error(`CoinGecko market data returned ${marketResponse.status}`);
        const marketData = await marketResponse.json();
        const market = marketData[0];
        if (!market) throw new Error(`No CoinGecko market data was available for ${asset.name || cleanSymbol}`);

        const formatUsd = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))
            ? `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 8 })}`
            : "—";
        const change = Number(market.price_change_percentage_24h);
        const isPositive = Number.isFinite(change) && change >= 0;
        const changeLabel = Number.isFinite(change) ? `${change.toFixed(2)}%` : "—";
        const assetName = `${market.name || asset.name || cleanSymbol} (${market.symbol?.toUpperCase() || cleanSymbol.toUpperCase()})`;
        const card = `
            <div style="background:#1a1a1a; padding:16px; border-radius:10px; border-left:4px solid ${isPositive ? "#28a745" : "#dc3545"}; color:#eee;">
                <div style="font-size:0.75rem; color:#a98bdf; text-transform:uppercase; font-weight:bold;">🪙 CoinGecko Live Asset</div>
                <div style="font-size:1.15rem; font-weight:bold; margin:5px 0 12px;">${escapeHtml(assetName)}</div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:0.86rem;">
                    <div style="background:#222; padding:9px; border-radius:6px;">Price <strong style="display:block; margin-top:3px;">${formatUsd(market.current_price)}</strong></div>
                    <div style="background:#222; padding:9px; border-radius:6px;">24h Change <strong style="display:block; margin-top:3px; color:${isPositive ? "#7ee787" : "#ff7b72"};">${isPositive ? "▲" : "▼"} ${escapeHtml(changeLabel)}</strong></div>
                    <div style="background:#222; padding:9px; border-radius:6px;">Market Cap <strong style="display:block; margin-top:3px;">${formatUsd(market.market_cap)}</strong></div>
                    <div style="background:#222; padding:9px; border-radius:6px;">24h Volume <strong style="display:block; margin-top:3px;">${formatUsd(market.total_volume)}</strong></div>
                </div>
                ${asset.id ? `<a href="https://www.coingecko.com/en/coins/${encodeURIComponent(asset.id)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; margin-top:10px; color:#a98bdf; font-size:0.8rem;">CoinGecko asset ↗</a>` : ""}
            </div>
        `;
        handleVaiiDataOutput(`${assetName}: ${formatUsd(market.current_price)} USD, 24-hour change ${changeLabel}.`, card);
    } catch (err) {
        console.error("Crypto ticker lookup failed:", err);
        handleVaiiDataOutput("Crypto ticker lookup failed.", `<div style="color:#ff5555; padding:12px;">⚠️ Could not retrieve cryptocurrency market data: ${escapeHtml(err.message)}</div>`);
    }
}

function handleReverseGeocodeQuery(showWeather = false) {
    if (!navigator.geolocation) {
        handleVaiiDataOutput("Location unavailable.", `<div style="color:#ff5555; padding:12px;">This browser does not support location access.</div>`);
        return;
    }

    handleVaiiDataOutput("Locating you...", `<div style="color:#4da3ff; padding:12px;">Requesting your location to identify your approximate area...</div>`);
    navigator.geolocation.getCurrentPosition(async position => {
        const { latitude, longitude } = position.coords;
        try {
            const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&localityLanguage=en`;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Reverse geocoding returned ${response.status}`);
            const place = await response.json();
            const locality = place.locality || place.city || place.localityInfo?.administrative?.[0]?.name || "Unknown locality";
            const subdivision = place.principalSubdivision || "";
            const country = place.countryName || "";
            const placeName = [locality, subdivision, country].filter((part, index, parts) => part && parts.indexOf(part) === index).join(", ");

            if (showWeather) {
                renderUnifiedLocationCard(latitude, longitude, "auto", placeName || locality);
                return;
            }

            const details = [
                ["Locality", locality],
                ["Subdivision", subdivision],
                ["Country", country],
                ["Country code", place.countryCode || ""],
                ["Continent", place.continent || ""],
                ["Coordinates", `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`]
            ].filter(([, value]) => value);
            handleVaiiDataOutput(`Your approximate location is ${placeName || locality}.`, `
                <div style="background:#1a1a1a; padding:16px; border-radius:10px; border-left:4px solid #4da3ff; color:#eee;">
                    <div style="font-size:0.75rem; color:#4da3ff; text-transform:uppercase; font-weight:bold; margin-bottom:9px;">📍 Approximate Location</div>
                    ${details.map(([label, value]) => `<div style="padding:4px 0; color:#bbb;"><strong style="color:#eee;">${escapeHtml(label)}:</strong> ${escapeHtml(value)}</div>`).join("")}
                    <div style="font-size:0.72rem; color:#888; margin-top:8px;">Location is determined by your browser and network permissions.</div>
                </div>
            `);
        } catch (err) {
            console.error("Reverse geocoding failed:", err);
            handleVaiiDataOutput("Location lookup failed.", `<div style="color:#ff5555; padding:12px;">⚠️ Could not identify your location: ${escapeHtml(err.message)}</div>`);
        }
    }, error => {
        const reason = error.code === error.PERMISSION_DENIED
            ? "Location permission was denied."
            : error.code === error.POSITION_UNAVAILABLE
                ? "Your location is currently unavailable."
                : "Location request timed out.";
        handleVaiiDataOutput("Location permission required.", `<div style="color:#ff5555; padding:12px;">⚠️ ${reason} Allow location access and try again.</div>`);
    }, { timeout: 10000, enableHighAccuracy: false });
}

async function handleEbayQuery(searchTerm) {
    const cleanSearchTerm = searchTerm.trim();
    if (!cleanSearchTerm) {
        renderAdditionalApiUsage(
            "eBay Shopping Search",
            "🛍️",
            "#e53238",
            "Search eBay listings and open an item on eBay to review the details or purchase.",
            "ebay [product]",
            ["ebay noise cancelling headphones", "ebay vintage camera"]
        );
        return;
    }

    handleVaiiDataOutput("eBay Shopping Search", `<div style="color:#aaa; padding:12px;">Searching eBay for ${escapeHtml(cleanSearchTerm)}...</div>`);
    const ebaySearchLink = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(cleanSearchTerm)}`;
    try {
        const response = await fetch(`/api/proxy?action=ebay_search&q=${encodeURIComponent(cleanSearchTerm)}&limit=8`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Search returned ${response.status}`);
        if (!Array.isArray(data.listings)) throw new Error("eBay returned an invalid listings response");

        const listingCards = data.listings.map((listing) => {
            const image = typeof listing.image === "string" && listing.image
                ? `<img src="${escapeHtml(listing.image)}" alt="" loading="lazy" style="width:76px; height:76px; object-fit:contain; border-radius:6px; background:#fff;">`
                : "";
            const detail = [listing.price, listing.condition].filter(Boolean).map(escapeHtml).join(" · ");
            return `
                <div style="display:flex; gap:12px; align-items:center; background:#222; border-radius:8px; padding:10px; margin-top:8px;">
                    ${image}
                    <div style="min-width:0; flex:1;">
                        <a href="${escapeHtml(listing.link)}" target="_blank" rel="noopener noreferrer" style="color:#fff; font-weight:600; line-height:1.4; text-decoration:none;">${escapeHtml(listing.title)}</a>
                        ${detail ? `<div style="color:#aaa; font-size:0.82rem; margin-top:5px;">${detail}</div>` : ""}
                        <a href="${escapeHtml(listing.link)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; color:#e53238; font-size:0.8rem; margin-top:6px;">View on eBay ↗</a>
                    </div>
                </div>
            `;
        }).join("");
        const resultContent = data.listings.length
            ? listingCards
            : `<div style="color:#aaa; padding:12px 0;">No listings were found for this search.</div>`;

        handleVaiiDataOutput(`eBay results for ${cleanSearchTerm}`, `
            <div style="background:#181818; border:1px solid #e53238; border-radius:10px; padding:14px; color:#eee;">
                <div style="font-size:0.76rem; color:#e53238; font-weight:bold; text-transform:uppercase;">🛍️ eBay Listings</div>
                ${resultContent}
                <a href="${ebaySearchLink}" target="_blank" rel="noopener noreferrer" style="display:inline-block; color:#e53238; font-size:0.85rem; margin-top:12px;">Browse all results on eBay ↗</a>
                <div style="color:#777; font-size:0.72rem; margin-top:8px;">Prices and availability may change. Complete any purchase on eBay.</div>
            </div>
        `);
    } catch (err) {
        console.error("eBay search failed:", err);
        handleVaiiDataOutput("eBay search failed.", `
            <div style="color:#ff5555; padding:12px;">
                ⚠️ Could not load eBay listings: ${escapeHtml(err.message)}
                <a href="${ebaySearchLink}" target="_blank" rel="noopener noreferrer" style="display:block; color:#e53238; margin-top:10px;">Browse this search on eBay ↗</a>
            </div>
        `);
    }
}

function autocorrectCommandQuery(query) {
    if (localStorage.getItem("vaii_autocorrect") !== "true") return query;
    return autocorrectNativeCommandQuery(query);
}

function showNativeCommandSyntax(command) {
    const examples = command.examples.map(example => `<code>${escapeHtml(example)}</code>`).join(" or ");
    const aliases = command.aliases.map(alias => `<code>${escapeHtml(alias)}</code>`).join(" · ");
    handleVaiiDataOutput("Command syntax help", `
        <div style="background:#181818;border:1px solid #ffb74d;border-radius:8px;padding:14px;color:#eee;">
            <strong style="color:#ffb74d;">⚠️ Syntax not recognized</strong>
            <p style="color:#aaa;font-size:.84rem;margin:8px 0;">Use <code>${escapeHtml(command.syntax)}</code>.</p>
            <div style="color:#888;font-size:.8rem;">Try: ${examples}</div>
            <div style="color:#888;font-size:.8rem;margin-top:8px;">Aliases: ${aliases}</div>
        </div>
    `);
}

executeActionBtn?.addEventListener('click', () => {
    let query = (hubInput?.value || "").trim();
    const modeEl = document.querySelector('input[name="vaii-mode"]:checked');
    const mode = modeEl ? modeEl.value : "native";
    
    if (!query && !activeImageBase64) return;
    clearActiveWidget();
    telemetryGeneration++;
    if (["vaii school", "school", "/school"].includes(query.toLowerCase())) {
        if (hubInput) hubInput.value = "";
        openVAiiSchool();
        return;
    }
    if (["build", "/build", "vaii build", "vaii-build", "/vaii build", "/vaii-build", "omni", "omnimodel", "omni model", "/omni", "/omnimodel"].includes(query.toLowerCase())) {
        if (hubInput) hubInput.value = "";
        openOmniModel();
        return;
    }

    if (mode === "native") {
        query = autocorrectCommandQuery(query);
        const syntaxIssue = getNativeCommandSyntaxIssue(query);
        if (syntaxIssue) {
            showNativeCommandSyntax(syntaxIssue);
            return;
        }
        const shortUrlCommand = query.match(/^(?:\/)?(shorten|shorturl|expand|unshorten)\s+([\s\S]+)$/i);
        if (shortUrlCommand) {
            const command = shortUrlCommand[1].toLowerCase();
            handleShortUrlCommand(shortUrlCommand[2].trim(), command === "expand" || command === "unshorten");
            return;
        }
        query = normalizeNativeCommand(query);
        const lq = query.trim().toLowerCase();
        if (lq === "school" || lq === "vaii school") {
            openVAiiSchool();
            return;
        }
        if (lq === "build" || lq === "vaii build" || lq === "vaii-build" || lq === "omni" || lq === "omnimodel") {
            openOmniModel();
            return;
        }

        if (/^\/?(shorten|expand)(?:\s|$)/i.test(lq)) {
            const expand = /^\/?expand(?:\s|$)/i.test(lq);
            handleShortUrlCommand(query.trim().replace(/^\/?(?:shorten|expand)\s*/i, ""), expand);
            return;
        }

        if (/^\/?(launches|spacex)$/i.test(lq)) {
            void handleUpcomingLaunches();
            return;
        }

        if (/^\/?(color|hex)(?:\s|$)/i.test(lq)) {
            handleColorQuery(query.trim().replace(/^\/?(?:color|hex)\s*/i, ""));
            return;
        }

        if (/^\/?(subnet|cidr)(?:\s|$)/i.test(lq)) {
            handleSubnetQuery(query.trim().replace(/^\/?(?:subnet|cidr)\s*/i, ""));
            return;
        }

        if (/^\/?mc(?:\s|$)/i.test(lq)) {
            void handleMinecraftQuery(query.trim().replace(/^\/?mc\s*/i, ""));
            return;
        }

        if (/^\/?(http|statuscat)(?:\s|$)/i.test(lq)) {
            handleHttpCatQuery(query.trim().replace(/^\/?(?:http|statuscat)\s*/i, ""));
            return;
        }

        if (/^\/?avatar(?:\s|$)/i.test(lq)) {
            handleAvatarQuery(query.trim().replace(/^\/?avatar\s*/i, ""));
            return;
        }

        if (/^\/?ebay(?:\s|$)/i.test(lq)) {
            handleEbayQuery(query.trim().replace(/^\/?ebay\s*/i, ""));
            return;
        }

        if (/^\/?bored(?:\s|$)/i.test(lq)) {
            handleBoredCommand();
            return;
        }

        if (/^\/?ghuser(?:\s|$)/i.test(lq)) {
            handleGhUserCommand(query.trim().replace(/^\/?ghuser\s*/i, ""));
            return;
        }

        if (lq === "asciiweather" || lq === "/asciiweather" || lq.startsWith("asciiweather ") || lq.startsWith("/asciiweather ")) {
            handleAsciiWeatherQuery(query.trim().replace(/^\/?asciiweather\s*/i, ""));
            return;
        }

        if (lq === "isbn" || lq === "/isbn" || lq.startsWith("isbn ") || lq.startsWith("/isbn ")) {
            const isbn = query.trim().replace(/^\/?isbn\s*/i, "");
            if (!isbn && activeImageBase64) {
                void handleBarcodeImageScan("isbn");
                return;
            }
            handleOpenLibraryIsbnQuery(isbn);
            return;
        }

        if (lq === "whereami" || lq === "/whereami" || lq === "locate" || lq === "/locate") {
            handleReverseGeocodeQuery();
            return;
        }

        if (lq === "chuck" || lq === "/chuck") {
            handleChuckNorrisQuery();
            return;
        }

        if (lq === "wp" || lq === "/wp") {
            handleWordPressDashboard();
            return;
        }

        if (/^\/?wp plugin(?:\s|$)/i.test(lq)) {
            handleWordPressDirectoryQuery("plugin", query.trim().replace(/^\/?wp plugin\s*/i, ""));
            return;
        }

        if (/^\/?wp theme(?:\s|$)/i.test(lq)) {
            handleWordPressDirectoryQuery("theme", query.trim().replace(/^\/?wp theme\s*/i, ""));
            return;
        }

        if (/^\/?wp posts(?:\s|$)/i.test(lq)) {
            void handleWordPressPostsQuery(query.trim().replace(/^\/?wp posts\s*/i, ""));
            return;
        }

        if (/^\/?wp site(?:\s|$)/i.test(lq)) {
            void handleWordPressComSiteQuery(query.trim().replace(/^\/?wp site\s*/i, ""));
            return;
        }

        if (/^\/?wp oembed(?:\s|$)/i.test(lq)) {
            void handleWordPressOembedQuery(query.trim().replace(/^\/?wp oembed\s*/i, ""));
            return;
        }

        if (lq === "wp salts" || lq === "wp salt") {
            void handleWordPressSalts();
            return;
        }

        if (/^\/?gravatar(?:\s|$)/i.test(lq)) {
            void handleGravatarQuery(query.trim().replace(/^\/?gravatar\s*/i, ""));
            return;
        }

        if (lq === "crypto" || lq === "/crypto" || lq.startsWith("crypto ") || lq.startsWith("/crypto ")) {
            handleCryptoQuery(query.trim().replace(/^\/?crypto\s*/i, ""));
            return;
        }

        if (lq === "status" || lq === "/status" || lq.startsWith("status ") || lq.startsWith("/status ")) {
            handleStatusQuery(query.trim().replace(/^\/?status\s*/i, ""));
            return;
        }

        if (/^\/?(airquality|aqi)(?:\s|$)/i.test(lq)) {
            handleAirQualityQuery(query.trim().replace(/^\/?(?:airquality|aqi)\s*/i, ""));
            return;
        }

        if (/^\/?holiday(?:\s|$)/i.test(lq)) {
            handleHolidayQuery(query.trim().replace(/^\/?holiday\s*/i, ""));
            return;
        }

        if (/^\/?(battery|power)(?:\s|$)/i.test(lq)) {
            if (!/^\/?(battery|power)$/i.test(lq)) {
                handleVaiiDataOutput("Battery telemetry command", `
                    <div style="background:#101820;border:1px solid #39ffb6;border-radius:8px;padding:14px;color:#e9ffff;">
                        <strong style="color:#39ffb6;">🔋 Device Battery Telemetry</strong>
                        <p style="color:#a9c1c8;font-size:.82rem;margin:8px 0;">This command takes no arguments and reports battery percentage, charging status, and estimated time remaining.</p>
                        Syntax: <code>battery</code> or <code>power</code>
                    </div>
                `);
                return;
            }
            void handleBatteryTelemetry();
            return;
        }

        if (/^\/?(speed|network)(?:\s|$)/i.test(lq)) {
            if (!/^\/?(speed|network)$/i.test(lq)) {
                handleVaiiDataOutput("Network telemetry command", `
                    <div style="background:#101820;border:1px solid #00e5ff;border-radius:8px;padding:14px;color:#e9ffff;">
                        <strong style="color:#00e5ff;">📶 Network Connection Information</strong>
                        <p style="color:#a9c1c8;font-size:.82rem;margin:8px 0;">This command takes no arguments and reports estimated downlink speed, connection type, and round-trip time.</p>
                        Syntax: <code>speed</code> or <code>network</code>
                    </div>
                `);
                return;
            }
            handleNetworkTelemetry();
            return;
        }

        if (/^\/?(spaceweather|solarwind|onthisday|history)(?:\s|$)/i.test(lq)) {
            const command = lq.match(/^\/?(spaceweather|solarwind|onthisday|history)/i)[1];
            const isSpaceWeather = command === "spaceweather" || command === "solarwind";
            const usage = isSpaceWeather
                ? {
                    title: "NOAA Space Weather",
                    icon: "☀️",
                    color: "#ffaa00",
                    description: "This command takes no arguments and reports the latest planetary K-index and geomagnetic activity.",
                    syntax: "spaceweather",
                    examples: ["spaceweather", "solarwind"]
                }
                : {
                    title: "On This Day in History",
                    icon: "🏛️",
                    color: "#b185ff",
                    description: "This command takes no arguments and finds a historical event that happened on today's date.",
                    syntax: "onthisday",
                    examples: ["onthisday", "history"]
                };

            if (lq !== command && lq !== `/${command}`) {
                handleVaiiDataOutput(usage.title, `
                    <div style="background:#181818; border:1px solid ${usage.color}; border-radius:8px; padding:14px; margin-top:10px; color:#fff;">
                        <strong style="color:${usage.color}; font-size:0.95rem;">${usage.icon} ${usage.title}</strong>
                        <p style="color:#aaa; font-size:0.82rem; margin:8px 0;">${usage.description}</p>
                        <div style="font-size:0.8rem; color:#888;">
                            Syntax: <code style="color:${usage.color};">${usage.syntax}</code><br>
                            Try: ${usage.examples.map(example => `<code style="color:#eee;">${example}</code>`).join(" or ")}
                        </div>
                    </div>
                `);
                return;
            }

            if (isSpaceWeather) {
                handleSpaceWeatherQuery();
            } else {
                handleHistoryQuery();
            }
            return;
        }

        // 1. Earthquakes
        if (lq === "earthquake" || lq === "earthquakes" || lq === "quakes" || lq === "/quakes" || lq === "/earthquakes" || lq === "seismic") {
            handleEarthquakeQuery();
            return;
        }

        // 2. Bluesky
        if (lq === "bsky" || lq === "/bsky" || lq === "bluesky" || lq === "/bluesky" || lq.startsWith("bsky ") || lq.startsWith("bluesky ") || lq.startsWith("/bsky ") || lq.startsWith("/bluesky ")) {
            const handle = query.trim().replace(/^(\/bluesky|\/bsky|bluesky|bsky)\s*/i, '').trim();
            if (!handle) {
                handleVaiiDataOutput("Bluesky Profile Lookup", `
                    <div style="background: #181818; border: 1px solid #0085ff; border-radius: 8px; padding: 14px; margin-top: 10px;">
                        <strong style="color: #0085ff; font-size: 0.95rem;">🦋 Bluesky Profile Lookup</strong>
                        <p style="color: #aaa; font-size: 0.82rem; margin: 8px 0;">Please provide a Bluesky handle to inspect.</p>
                        <div style="font-size: 0.8rem; color: #888;">
                            Syntax: <code style="color: #0085ff;">bsky [handle]</code><br>
                            Example: <code style="color: #eee;">bsky jay.bsky.team</code> or <code style="color: #eee;">bsky bsky.app</code>
                        </div>
                    </div>
                `);
                return;
            }
            handleBlueskyQuery(handle);
            return;
        }

        // 3. Wayback Machine
        if (lq === "wayback" || lq === "/wayback" || lq === "archive" || lq === "/archive" || lq === "snapshot" || lq === "/snapshot" || lq.startsWith("wayback ") || lq.startsWith("archive ") || lq.startsWith("/wayback ") || lq.startsWith("/archive ") || lq.startsWith("snapshot ") || lq.startsWith("/snapshot ")) {
            const url = query.trim().replace(/^(\/wayback|wayback|\/archive|archive|\/snapshot|snapshot)\s*/i, '').trim();
            if (!url) {
                handleVaiiDataOutput("Wayback Machine Snapshot Checker", `
                    <div style="background: #181818; border: 1px solid #e0ac00; border-radius: 8px; padding: 14px; margin-top: 10px;">
                        <strong style="color: #e0ac00; font-size: 0.95rem;">🏛️ Wayback Machine Checker</strong>
                        <p style="color: #aaa; font-size: 0.82rem; margin: 8px 0;">Please provide a URL or domain to find archives.</p>
                        <div style="font-size: 0.8rem; color: #888;">
                            Syntax: <code style="color: #e0ac00;">archive [domain/url]</code><br>
                            Example: <code style="color: #eee;">archive wikipedia.org</code> or <code style="color: #eee;">archive google.com</code>
                        </div>
                    </div>
                `);
                return;
            }
            handleWaybackQuery(url);
            return;
        }

        // 4. npm registry
        if (lq === "npm" || lq === "/npm" || lq.startsWith("npm ") || lq.startsWith("/npm ")) {
            const pkg = query.trim().replace(/^(\/npm|npm)\s*/i, '').trim();
            if (!pkg) {
                handleVaiiDataOutput("npm Package Telemetry", `
                    <div style="background: #181818; border: 1px solid #cb3837; border-radius: 8px; padding: 14px; margin-top: 10px;">
                        <strong style="color: #cb3837; font-size: 0.95rem;">📦 npm Package Telemetry</strong>
                        <p style="color: #aaa; font-size: 0.82rem; margin: 8px 0;">Please provide an npm package name to inspect.</p>
                        <div style="font-size: 0.8rem; color: #888;">
                            Syntax: <code style="color: #cb3837;">npm [package-name]</code><br>
                            Example: <code style="color: #eee;">npm express</code> or <code style="color: #eee;">npm react</code>
                        </div>
                    </div>
                `);
                return;
            }
            handleNpmQuery(pkg);
            return;
        }

        // 5. Astronaut Radar
        if (lq === "space" || lq === "/space" || lq === "whoisinspace" || lq === "/whoisinspace" || lq === "astronauts") {
            handleAstronautQuery();
            return;
        }

        // 6. Flight Interceptor
        if (lq === "flight" || lq === "/flight" || lq.startsWith("flight ") || lq.startsWith("/flight ")) {
            const callsign = query.trim().replace(/^(\/flight|flight)\s*/i, '').trim();
            if (!callsign) {
                handleVaiiDataOutput("Flight Radar", `
                    <div style="background: #181818; border: 1px solid #28a745; border-radius: 8px; padding: 14px; margin-top: 10px;">
                        <strong style="color: #28a745; font-size: 0.95rem;">✈️ Live Flight Interceptor</strong>
                        <p style="color: #aaa; font-size: 0.82rem; margin: 8px 0;">Enter an active commercial or private flight callsign.</p>
                        <div style="font-size: 0.8rem; color: #888;">
                            Syntax: <code style="color: #28a745;">flight [callsign]</code><br>
                            Example: <code style="color: #eee;">flight UAL420</code> or <code style="color: #eee;">flight DAL12</code>
                        </div>
                    </div>
                `);
                return;
            }
            handleFlightQuery(callsign);
            return;
        }

        // 7. Planetary Defense / Asteroids
        if (lq === "neo" || lq === "/neo" || lq === "asteroid" || lq === "/asteroid" || lq === "asteroids" || lq === "/asteroids") {
            handleNeoQuery();
            return;
        }

        // 8. DNS & WHOIS Resolver
        if (lq === "dns" || lq === "/dns" || lq === "dig" || lq === "/dig" || lq === "nslookup" || lq === "/nslookup" || lq.startsWith("dns ") || lq.startsWith("/dns ") || lq.startsWith("dig ") || lq.startsWith("/dig ") || lq.startsWith("nslookup ") || lq.startsWith("/nslookup ")) {
            const domain = query.trim().replace(/^(\/dns|dns|\/dig|dig|\/nslookup|nslookup)\s*/i, '').trim();
            if (!domain) {
                handleVaiiDataOutput("DNS Resolver", `
                    <div style="background: #181818; border: 1px solid #4285f4; border-radius: 8px; padding: 14px; margin-top: 10px;">
                        <strong style="color: #4285f4; font-size: 0.95rem;">🌐 DoH DNS Resolver</strong>
                        <p style="color: #aaa; font-size: 0.82rem; margin: 8px 0;">Provide a hostname or domain to query A, AAAA, and MX records.</p>
                        <div style="font-size: 0.8rem; color: #888;">
                            Syntax: <code style="color: #4285f4;">dns [domain]</code><br>
                            Example: <code style="color: #eee;">dns google.com</code> or <code style="color: #eee;">dns github.com</code>
                        </div>
                    </div>
                `);
                return;
            }
            handleDnsQuery(domain);
            return;
        }

        // 9. Open Food Facts Barcode Decrypter
        if (lq === "barcode" || lq === "/barcode" || lq === "food" || lq === "/food" || lq.startsWith("barcode ") || lq.startsWith("/barcode ") || lq.startsWith("food ") || lq.startsWith("/food ")) {
            const codeClean = query.trim().replace(/^(\/barcode|barcode|\/food|food)\s*/i, '').trim();
            if (!codeClean && activeImageBase64) {
                void handleBarcodeImageScan("food");
                return;
            }
            if (!codeClean || !/^\d+$/.test(codeClean)) {
                handleVaiiDataOutput("Barcode Decrypter", `
                    <div style="background: #181818; border: 1px solid #ff7043; border-radius: 8px; padding: 14px; margin-top: 10px;">
                        <strong style="color: #ff7043; font-size: 0.95rem;">🛒 Open Food Facts Barcode Decrypter</strong>
                        <p style="color: #aaa; font-size: 0.82rem; margin: 8px 0;">Please provide a numeric UPC/EAN barcode from any grocery item.</p>
                        <div style="font-size: 0.8rem; color: #888;">
                            Syntax: <code style="color: #ff7043;">barcode [upc-number]</code><br>
                            Example: <code style="color: #eee;">barcode 737628064502</code> or <code style="color: #eee;">food 3017620422003</code>
                        </div>
                    </div>
                `);
                return;
            }
            handleBarcodeQuery(codeClean);
            return;
        }
    }
    
    if (hubInput) hubInput.value = "";
    if (routingWarning) routingWarning.style.display = "none";
    
        if (mode === "gemini") {
            executeGeminiDirectChat(query);
            return;
        }
        if (activeImageBase64) {
            executeVisionAnalysis(query || "Describe this image content in clear detail.");
            return;
        }
        if (query.toLowerCase().startsWith("draw ")) {
            executeImageGeneration(query.substring(5).trim());
        } else {
            runInfoExecution(query);
        }
    });

hubInput?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') executeActionBtn?.click();
});

// ==========================================
// 10. AUTH EVENT HANDLERS
// ==========================================
googleSigninBtn?.addEventListener('click', () => {
    if (authError) authError.style.display = "none";
    signInWithPopup(auth, googleProvider)
        .catch(err => {
            if (err.code === "auth/popup-blocked") {
                signInWithRedirect(auth, googleProvider);
            } else {
                showAuthError(err);
            }
        });
});

authToggle?.addEventListener('click', () => {
    const isLoginMode = (authSubmitBtn.innerText === "Log In");
    if (authError) authError.style.display = "none";
    if (authTitle) authTitle.innerText = isLoginMode ? "✨ Create Account" : "🔒 Account Sign In";
    if (authSubmitBtn) authSubmitBtn.innerText = isLoginMode ? "Register User" : "Log In";
    if (authToggle) authToggle.innerText = isLoginMode ? "Already have an account? Sign In" : "Need an account? Register instead";
});

authSubmitBtn?.addEventListener('click', () => {
    const email = authEmail ? authEmail.value.trim() : "";
    const password = authPassword ? authPassword.value : "";
    const isLoginMode = (authSubmitBtn.innerText === "Log In");
    if (authError) authError.style.display = "none";
    if (!email || !password) return showAuthError("Please fill out all credentials.");
    
    if (isLoginMode) {
        signInWithEmailAndPassword(auth, email, password).catch(err => showAuthError(err));
    } else {
        createUserWithEmailAndPassword(auth, email, password).catch(err => showAuthError(err));
    }
});

logoutActionBtn?.addEventListener('click', () => signOut(auth).catch(err => console.error(err)));

onAuthStateChanged(auth, (user) => {
    handleContactChatAuthState(user);
    handleSchoolAuthState(user).catch(error => {
        console.error("VAII School boot check failed:", error);
        const alert = document.getElementById("school-notification");
        const message = document.getElementById("school-notification-message");
        if (alert && message) {
            message.textContent = "VAII School could not check your assessments. Open School to retry.";
            alert.style.display = "flex";
        }
    });
    if (user) {
        if (authContainer) authContainer.style.display = "none";
        if (mainApp) mainApp.style.display = "block";
        initializeFreshChatSession();
        clearActiveImage();
        renderHistoryListItems();
        const notificationSource = new URLSearchParams(window.location.search).get("vaii-notification");
        if (notificationSource === "chat") openContactChat();
        if (notificationSource === "school") openVAiiSchool();
        if (notificationSource === "maps") openVAiiMaps();
        if (["chat", "school", "maps"].includes(notificationSource)) {
            const url = new URL(window.location.href);
            url.searchParams.delete("vaii-notification");
            window.history.replaceState({}, "", url);
        }
        if (prefsInstructionsInput) prefsInstructionsInput.value = localStorage.getItem('vaii_gemini_instructions') || '';
        if (prefsApiKeyInput) prefsApiKeyInput.value = localStorage.getItem('vaii_custom_api_key') || '';
        updateDatalist([], [], [], []);
    } else {
        if (authContainer) authContainer.style.display = "block";
        if (mainApp) mainApp.style.display = "none";
        const schoolAlert = document.getElementById("school-notification");
        if (schoolAlert) schoolAlert.style.display = "none";
    }
});

document.getElementById("school-launch-btn")?.addEventListener("click", openVAiiSchool);
document.getElementById("maps-launch-btn")?.addEventListener("click", openVAiiMaps);
navigator.serviceWorker?.addEventListener("message", event => {
    if (event.data?.type !== "vaii-notification-click" || !auth.currentUser) return;
    if (event.data.source === "chat") openContactChat();
    if (event.data.source === "school") openVAiiSchool();
    if (event.data.source === "maps") openVAiiMaps();
});
const omniModelOverlay = document.getElementById("omnimodel-overlay");
const omniModelFrame = document.getElementById("omnimodel-frame");
function openOmniModel() {
    if (!omniModelOverlay || !omniModelFrame) return;
    if (getAssessmentState().active) {
        alert("VAII Build is unavailable while a VAII School assessment is active.");
        return;
    }
    omniModelOverlay.classList.add("open");
    if (!omniModelFrame.getAttribute("src")) omniModelFrame.src = "/omnimodel/";
    document.getElementById("omnimodel-close-btn")?.focus();
}
function closeOmniModel() {
    omniModelOverlay?.classList.remove("open");
    document.getElementById("omnimodel-launch-btn")?.focus();
}
document.getElementById("omnimodel-launch-btn")?.addEventListener("click", openOmniModel);
document.getElementById("omnimodel-close-btn")?.addEventListener("click", closeOmniModel);
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && omniModelOverlay?.classList.contains("open")) closeOmniModel();
});
document.getElementById("school-notification-open")?.addEventListener("click", openVAiiSchool);
document.getElementById("school-notification-dismiss")?.addEventListener("click", () => {
    const alert = document.getElementById("school-notification");
    if (alert) alert.style.display = "none";
});


    const hubDl = document.getElementById('hub-suggestions');
    if (hubDl) {
        const v105Suggestions = ['/solarstorm', '/aurora', '/history', '/today', '/status github', '/status discord', '/status cloudflare', 'status github', 'aurora', 'solarstorm'];
        v105Suggestions.forEach(cmd => {
            const opt = document.createElement('option');
            opt.value = cmd;
            hubDl.appendChild(opt);
        });
}
