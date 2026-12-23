import assert from "node:assert/strict";
import test from "node:test";
import proxyHandler from "../api/proxy.js";

function createResponse() {
    return {
        statusCode: null,
        body: null,
        headers: {},
        setHeader(name, value) {
            this.headers[name] = value;
        },
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
        end() {}
    };
}

test("URL expansion returns the final URL from Microlink", async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl;
    globalThis.fetch = async (url) => {
        requestedUrl = new URL(url);
        return {
            ok: true,
            json: async () => ({
                status: "success",
                data: { url: "https://example.com/" }
            })
        };
    };

    try {
        const response = createResponse();
        await proxyHandler({
            method: "GET",
            headers: { origin: "https://vaii-two.vercel.app" },
            query: { action: "expand", target: "https://is.gd/AG3Hwv" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.deepEqual(response.body, {
            shortUrl: "https://is.gd/AG3Hwv",
            expandedUrl: "https://example.com/"
        });
        assert.equal(requestedUrl.origin, "https://api.microlink.io");
        assert.equal(requestedUrl.searchParams.get("url"), "https://is.gd/AG3Hwv");
        assert.equal(requestedUrl.searchParams.get("meta"), "false");
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("Nominatim proxy requests identify VAII Maps", async () => {
    const originalFetch = globalThis.fetch;
    let requestOptions;
    globalThis.fetch = async (_url, options) => {
        requestOptions = options;
        return { ok: true, json: async () => ({ type: "FeatureCollection", features: [] }) };
    };

    try {
        const response = createResponse();
        await proxyHandler({
            method: "GET",
            headers: { origin: "https://vaii-two.vercel.app" },
            query: { url: "https://nominatim.openstreetmap.org/reverse?format=geojson" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(requestOptions.headers["User-Agent"], "VAII Maps/1.0 (https://vaii-two.vercel.app)");
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("generic proxy returns HTML pages as contents for web search", async () => {
    const originalFetch = globalThis.fetch;
    const html = "<html><body><h1>Search result</h1></body></html>";
    globalThis.fetch = async () => ({
        ok: true,
        headers: { get: name => name === "content-type" ? "text/html; charset=utf-8" : null },
        text: async () => html
    });

    try {
        const response = createResponse();
        await proxyHandler({
            method: "GET",
            headers: { origin: "https://vaii-two.vercel.app" },
            query: { url: "https://www.google.com/search?q=example" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.deepEqual(response.body, { contents: html });
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("WordPress salts proxy uses the fixed upstream and disables caching", async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl;
    let requestOptions;
    const salts = [
        "AUTH_KEY", "SECURE_AUTH_KEY", "LOGGED_IN_KEY", "NONCE_KEY",
        "AUTH_SALT", "SECURE_AUTH_SALT", "LOGGED_IN_SALT", "NONCE_SALT"
    ].map(name => `define('${name}', 'test-value');`).join("\n");
    globalThis.fetch = async (url, options) => {
        requestedUrl = String(url);
        requestOptions = options;
        return { ok: true, text: async () => salts };
    };

    try {
        const response = createResponse();
        await proxyHandler({
            method: "GET",
            headers: { origin: "https://vaii-two.vercel.app" },
            query: { action: "wp_salts" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.deepEqual(response.body, { salts });
        assert.equal(requestedUrl, "https://api.wordpress.org/secret-key/1.1/salt/");
        assert.equal(requestOptions.cache, "no-store");
        assert.equal(response.headers["Cache-Control"], "no-store, private");
    } finally {
        globalThis.fetch = originalFetch;
    }
});
