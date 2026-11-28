import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import mediaHandler from "../api/media.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" }
});
const publicKeyPem = publicKey;
const certId = "test-key";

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

function createIdToken(uid) {
    const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
    const header = encode({ alg: "RS256", kid: certId, typ: "JWT" });
    const claims = encode({
        aud: "vaiinternet",
        iss: "https://securetoken.google.com/vaiinternet",
        sub: uid,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600
    });
    const signedContent = `${header}.${claims}`;
    return `${signedContent}.${sign("RSA-SHA256", Buffer.from(signedContent), privateKey).toString("base64url")}`;
}

function configureEnvironment() {
    const names = [
        "B2_KEY_ID",
        "B2_APPLICATION_KEY",
        "B2_BUCKET_NAME",
        "B2_ENDPOINT",
        "B2_REGION"
    ];
    const original = Object.fromEntries(names.map(name => [name, process.env[name]]));
    Object.assign(process.env, {
        B2_KEY_ID: "test-key-id",
        B2_APPLICATION_KEY: "test-application-key",
        B2_BUCKET_NAME: "vaii-chat-media",
        B2_ENDPOINT: "https://s3.us-east-005.backblazeb2.com",
        B2_REGION: "us-east-005"
    });
    return () => names.forEach(name => {
        if (original[name] === undefined) delete process.env[name];
        else process.env[name] = original[name];
    });
}

function configureFetch() {
    const originalFetch = globalThis.fetch;
    const requests = [];
    globalThis.fetch = async (input, options = {}) => {
        const url = new URL(input);
        requests.push({ url, options });
        if (url.hostname === "www.googleapis.com") {
            return {
                ok: true,
                headers: new Headers({ "cache-control": "max-age=300" }),
                json: async () => ({ [certId]: publicKeyPem })
            };
        }
        assert.equal(url.hostname, "firestore.googleapis.com");
        assert.match(options.headers.Authorization, /^Bearer /);
        return {
            ok: true,
            json: async () => ({
                fields: {
                    participants: {
                        arrayValue: {
                            values: [{ stringValue: "uid-a" }, { stringValue: "uid-b" }]
                        }
                    }
                }
            })
        };
    };
    return {
        requests,
        restore: () => { globalThis.fetch = originalFetch; }
    };
}

function createRequest(action, uid, objectKey, size) {
    return {
        method: "POST",
        headers: {
            origin: "https://vaii-two.vercel.app",
            authorization: `Bearer ${createIdToken(uid)}`
        },
        body: { action, roomId: "uid-a_uid-b", objectKey, size }
    };
}

test("authenticated room participants receive short-lived B2 PUT and GET URLs", async () => {
    const restoreEnvironment = configureEnvironment();
    const fetchMock = configureFetch();
    try {
        const objectKey = "chat/uid-a_uid-b/uid-a/abcdefghijklmnopqrstuvwxyzABCDEF.webp.enc";
        const putResponse = createResponse();
        await mediaHandler(
            createRequest("put", "uid-a", objectKey, 5 * 1024 * 1024 + 16),
            putResponse
        );
        assert.equal(putResponse.statusCode, 200);
        assert.equal(putResponse.body.expiresIn, 60);
        const signedPutUrl = new URL(putResponse.body.url);
        assert.equal(signedPutUrl.searchParams.get("X-Amz-Expires"), "60");
        assert.match(signedPutUrl.searchParams.get("X-Amz-SignedHeaders"), /content-length/);
        assert.ok(putResponse.body.url.includes("vaii-chat-media"));

        const getResponse = createResponse();
        await mediaHandler(createRequest("get", "uid-b", objectKey), getResponse);
        assert.equal(getResponse.statusCode, 200);
        assert.equal(getResponse.body.expiresIn, 60);

        const unauthorizedResponse = createResponse();
        await mediaHandler(createRequest("get", "uid-outsider", objectKey), unauthorizedResponse);
        assert.equal(unauthorizedResponse.statusCode, 403);
        assert.equal(fetchMock.requests.filter(request => request.url.hostname === "firestore.googleapis.com").length, 3);
    } finally {
        restoreEnvironment();
        fetchMock.restore();
    }
});

test("media URL endpoint rejects unauthorized origins and uploads above 5 MiB", async () => {
    const restoreEnvironment = configureEnvironment();
    const fetchMock = configureFetch();
    try {
        const originResponse = createResponse();
        await mediaHandler({
            method: "POST",
            headers: { origin: "https://attacker.example" },
            body: {}
        }, originResponse);
        assert.equal(originResponse.statusCode, 403);
        assert.equal(fetchMock.requests.length, 0);

        const objectKey = "chat/uid-a_uid-b/uid-a/abcdefghijklmnopqrstuvwxyzABCDEF.webp.enc";
        const oversizedResponse = createResponse();
        await mediaHandler(
            createRequest("put", "uid-a", objectKey, 5 * 1024 * 1024 + 17),
            oversizedResponse
        );
        assert.equal(oversizedResponse.statusCode, 400);
        assert.equal(fetchMock.requests.filter(request => request.url.hostname === "firestore.googleapis.com").length, 0);
    } finally {
        restoreEnvironment();
        fetchMock.restore();
    }
});
