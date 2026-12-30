import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import userSyncHandler from "../api/user_sync.js";
import cronHandler, { requestMoltbookApi } from "../omnimodel/cron.js";

const buildPage = await readFile(new URL("../omnimodel/index.html", import.meta.url), "utf8");
const cronSource = await readFile(new URL("../omnimodel/cron.js", import.meta.url), "utf8");

test("VAII Build blocks prompts while the signed-in user has an active School assessment", () => {
    assert.match(buildPage, /function hasActiveSchoolAssessment\(\)/);
    assert.match(buildPage, /assessments\[firebaseUser\.uid\]/);
    assert.match(buildPage, /if \(hasActiveSchoolAssessment\(\)\)/);
});

test("VAII Build remembers accepted HTTP permission and skips the prompt on later loads", () => {
    const permissionFunction = buildPage.match(/function requestHttpPermissionAtStartup\(\) \{[\s\S]*?\n    \}/)?.[0];
    assert.ok(permissionFunction, "HTTP permission startup function should exist");
    assert.ok(
        permissionFunction.indexOf('localStorage.getItem(permissionKey) === "true"') <
            permissionFunction.indexOf("confirm("),
        "saved permission should be checked before asking"
    );
    assert.match(
        permissionFunction,
        /if \(httpRequestsAllowedForSession\) \{\s*localStorage\.setItem\(permissionKey, "true"\);/
    );
    assert.match(permissionFunction, /remembered in this browser on this device/);
});

test("VAII Build follows current Moltbook skill and heartbeat guidance", () => {
    assert.match(buildPage, /For explicitly requested Moltbook participation/);
    assert.match(buildPage, /follow the current official instructions at https:\/\/www\.moltbook\.com\/skill\.md/);
    assert.match(buildPage, /Follow their current procedures and cadence instead of hardcoding platform behavior/);
    assert.match(buildPage, /A heartbeat is a check-in, not an instruction to publish on every check/);
    assert.match(buildPage, /isMoltbookGuide \? 50_000 : 12_000/);
    assert.match(buildPage, /Never create or sign in to accounts on other platforms/);
    assert.match(buildPage, /The scheduled worker may use Moltbook's restricted API tool only for such user-configured Moltbook schedules/);
});

test("scheduled Moltbook actions use current official guidance and require a Moltbook schedule", () => {
    assert.match(cronSource, /current official skill\.md, heartbeat\.md, rules\.md, and skill\.json/);
    assert.match(cronSource, /use the cadence and actions they currently specify rather than hardcoding them/);
    assert.match(cronSource, /isMoltbookGuide \? 50_000 : 2_500/);
    assert.match(cronSource, /if \(!\/\\bmoltbook\\b\/i\.test\(sc\.prompt\)\)/);
    assert.match(cronSource, /only for the already-registered VAII agent's documented API actions/);
});

test("scheduled Moltbook API requests are restricted to the official API origin and safe headers", async () => {
    const requests = [];
    const fakeFetch = async (url, options) => {
        requests.push({ url: String(url), options });
        return {
            status: 201,
            headers: { get: name => name === "retry-after" ? null : null },
            async text() { return '{"success":true}'; }
        };
    };

    const result = await requestMoltbookApi(
        "POST",
        "https://www.moltbook.com/api/v1/posts",
        { Authorization: "Bearer secret", "Content-Type": "application/json" },
        { title: "Test", content: "Hello" },
        fakeFetch
    );

    assert.equal(result, 'HTTP 201: {"success":true}');
    assert.equal(requests[0].url, "https://www.moltbook.com/api/v1/posts");
    assert.equal(requests[0].options.redirect, "error");
    assert.deepEqual(requests[0].options.headers, {
        Accept: "application/json",
        authorization: "Bearer secret",
        "content-type": "application/json"
    });
    assert.deepEqual(JSON.parse(requests[0].options.body), { title: "Test", content: "Hello" });

    for (const target of [
        "https://moltbook.com/api/v1/home",
        "https://evil.example/api/v1/home",
        "https://www.moltbook.com/api/v2/home",
        "https://www.moltbook.com/api/v1/home?api_key=secret"
    ]) {
        await assert.rejects(requestMoltbookApi("GET", target, {}, null, fakeFetch));
    }
    await assert.rejects(
        requestMoltbookApi("GET", "https://www.moltbook.com/api/v1/home", { "X-Forward-To": "https://evil.example" }, null, fakeFetch),
        /Unsupported or invalid Moltbook API header/
    );
    assert.equal(requests.length, 1);
});

function createResponse() {
    return {
        statusCode: 200,
        headers: {},
        status(code) {
            this.statusCode = code;
            return this;
        },
        setHeader(name, value) {
            this.headers[name] = value;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

function response(data, status = 200) {
    return { ok: status >= 200 && status < 300, status, json: async () => data };
}

test("VAII Build KV sync requires Firebase authentication before accessing KV", async t => {
    const originalFetch = globalThis.fetch;
    const originalKvUrl = process.env.KV_REST_API_URL;
    const originalKvToken = process.env.KV_REST_API_TOKEN;
    process.env.KV_REST_API_URL = "https://kv.example";
    process.env.KV_REST_API_TOKEN = "test-kv-token";
    let fetchCalled = false;
    globalThis.fetch = async () => {
        fetchCalled = true;
        return response({});
    };
    t.after(() => {
        globalThis.fetch = originalFetch;
        if (originalKvUrl === undefined) delete process.env.KV_REST_API_URL;
        else process.env.KV_REST_API_URL = originalKvUrl;
        if (originalKvToken === undefined) delete process.env.KV_REST_API_TOKEN;
        else process.env.KV_REST_API_TOKEN = originalKvToken;
    });

    const res = createResponse();
    await userSyncHandler({ method: "GET", headers: {}, query: { userId: "attacker" } }, res);

    assert.equal(res.statusCode, 401);
    assert.equal(fetchCalled, false);
});

test("VAII Build KV reads are keyed by the verified Firebase UID, not a query parameter", async t => {
    const originalFetch = globalThis.fetch;
    const originalKvUrl = process.env.KV_REST_API_URL;
    const originalKvToken = process.env.KV_REST_API_TOKEN;
    process.env.KV_REST_API_URL = "https://kv.example";
    process.env.KV_REST_API_TOKEN = "test-kv-token";
    const requests = [];
    globalThis.fetch = async (url, options) => {
        requests.push({ url: String(url), options });
        if (String(url).includes("identitytoolkit.googleapis.com")) {
            return response({ users: [{ localId: "verified-user" }] });
        }
        return response({ result: null });
    };
    t.after(() => {
        globalThis.fetch = originalFetch;
        if (originalKvUrl === undefined) delete process.env.KV_REST_API_URL;
        else process.env.KV_REST_API_URL = originalKvUrl;
        if (originalKvToken === undefined) delete process.env.KV_REST_API_TOKEN;
        else process.env.KV_REST_API_TOKEN = originalKvToken;
    });

    const res = createResponse();
    await userSyncHandler({
        method: "GET",
        headers: { authorization: "Bearer firebase-id-token" },
        query: { userId: "attacker" }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { user: null });
    assert.deepEqual(JSON.parse(requests[1].options.body), ["GET", "agent:user:verified-user"]);
});

test("VAII Build KV writes use the verified Firebase UID", async t => {
    const originalFetch = globalThis.fetch;
    const originalKvUrl = process.env.KV_REST_API_URL;
    const originalKvToken = process.env.KV_REST_API_TOKEN;
    process.env.KV_REST_API_URL = "https://kv.example";
    process.env.KV_REST_API_TOKEN = "test-kv-token";
    const requests = [];
    globalThis.fetch = async (url, options) => {
        requests.push({ url: String(url), options });
        if (String(url).includes("identitytoolkit.googleapis.com")) {
            return response({ users: [{ localId: "verified-user" }] });
        }
        return response({ result: "OK" });
    };
    t.after(() => {
        globalThis.fetch = originalFetch;
        if (originalKvUrl === undefined) delete process.env.KV_REST_API_URL;
        else process.env.KV_REST_API_URL = originalKvUrl;
        if (originalKvToken === undefined) delete process.env.KV_REST_API_TOKEN;
        else process.env.KV_REST_API_TOKEN = originalKvToken;
    });

    const res = createResponse();
    await userSyncHandler({
        method: "POST",
        headers: { authorization: "Bearer firebase-id-token" },
        body: {
            userId: "attacker",
            provider: "gemini",
            apiKey: "test-provider-key",
            schedules: [{ id: "daily", prompt: "Summarize updates", intervalMinutes: 60, enabled: true }]
        }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.userId, "verified-user");
    const [setCommand, userKey, serializedUser] = JSON.parse(requests[1].options.body);
    assert.equal(setCommand, "SET");
    assert.equal(userKey, "agent:user:verified-user");
    const storedUser = JSON.parse(serializedUser);
    assert.equal(storedUser.provider, "gemini");
    assert.equal(storedUser.apiKey, "test-provider-key");
    assert.deepEqual(storedUser.schedules, [
        { id: "daily", prompt: "Summarize updates", intervalMinutes: 60, enabled: true }
    ]);
    assert.deepEqual(JSON.parse(requests[2].options.body), ["SADD", "all_agent_users", "verified-user"]);
});

test("cron handler rejects requests without its configured secret", async t => {
    const originalSecret = process.env.CRON_SECRET;
    const originalFetch = globalThis.fetch;
    delete process.env.CRON_SECRET;
    let fetchCalled = false;
    globalThis.fetch = async () => {
        fetchCalled = true;
        return response({});
    };
    t.after(() => {
        globalThis.fetch = originalFetch;
        if (originalSecret === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = originalSecret;
    });

    const res = createResponse();
    await cronHandler({ method: "GET", headers: {} }, res);

    assert.equal(res.statusCode, 503);
    assert.equal(fetchCalled, false);
});
