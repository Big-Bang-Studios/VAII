import { verify as verifySignature } from "node:crypto";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { firebaseConfig } from "../firebaseConfig.js";

const PROJECT_ID = "vaiinternet";
const MAX_MEDIA_BYTES = 5 * 1024 * 1024 + 16;
const OBJECT_ID_PATTERN = /^[A-Za-z0-9_-]{32}\.webp\.enc$/;
const PRODUCTION_ORIGIN = "https://vaii-two.vercel.app";
const FIREBASE_CERT_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
let cachedCertificates = null;
let certificatesExpireAt = 0;

function isAllowedOrigin(origin) {
    if (origin === PRODUCTION_ORIGIN) return true;
    try {
        const parsed = new URL(origin);
        return parsed.origin === origin &&
            ["http:", "https:"].includes(parsed.protocol) &&
            ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    } catch {
        return false;
    }
}

function sendError(res, status, error) {
    return res.status(status).json({ error });
}

function getRequestBody(req) {
    if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) return req.body;
    if (typeof req.body === "string") {
        try {
            const body = JSON.parse(req.body);
            return body && typeof body === "object" && !Array.isArray(body) ? body : null;
        } catch {
            return null;
        }
    }
    return null;
}

async function getFirebaseCertificates() {
    if (cachedCertificates && Date.now() < certificatesExpireAt) return cachedCertificates;
    const response = await fetch(FIREBASE_CERT_URL, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error("Could not verify Firebase credentials.");
    const certificates = await response.json();
    if (!certificates || typeof certificates !== "object") {
        throw new Error("Could not verify Firebase credentials.");
    }
    const maxAge = Number(response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1]) || 300;
    cachedCertificates = certificates;
    certificatesExpireAt = Date.now() + Math.min(maxAge, 21_600) * 1000;
    return certificates;
}

async function verifyFirebaseIdToken(token) {
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("Unauthorized.");
    let header;
    let claims;
    try {
        header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
        claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
        throw new Error("Unauthorized.");
    }
    if (header.alg !== "RS256" || typeof header.kid !== "string" ||
        typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128 ||
        claims.aud !== PROJECT_ID || claims.iss !== `https://securetoken.google.com/${PROJECT_ID}` ||
        !Number.isInteger(claims.exp) || claims.exp <= Date.now() / 1000 ||
        !Number.isInteger(claims.iat) || claims.iat > Date.now() / 1000 + 60) {
        throw new Error("Unauthorized.");
    }
    const certificates = await getFirebaseCertificates();
    const certificate = certificates[header.kid];
    if (!certificate || !verifySignature(
        "RSA-SHA256",
        Buffer.from(`${parts[0]}.${parts[1]}`),
        certificate,
        Buffer.from(parts[2], "base64url")
    )) {
        throw new Error("Unauthorized.");
    }
    return { uid: claims.sub, token };
}

async function getRoomParticipants(roomId, token) {
    const url = new URL(
        `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/vaii_rooms/${encodeURIComponent(roomId)}`
    );
    url.searchParams.set("key", firebaseConfig.apiKey);
    const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
        if (response.status === 401 || response.status === 403 || response.status === 404) return null;
        throw new Error("Could not verify chat room membership.");
    }
    const document = await response.json();
    const participants = document?.fields?.participants?.arrayValue?.values
        ?.map(value => value.stringValue)
        .filter(value => typeof value === "string");
    if (!Array.isArray(participants) || participants.length !== 2 ||
        participants[0] === participants[1] ||
        participants.slice().sort().join("_") !== roomId) return null;
    return participants;
}

function parseObjectKey(objectKey, roomId) {
    if (typeof objectKey !== "string" || objectKey.length > 512) return null;
    const parts = objectKey.split("/");
    if (parts.length !== 4 || parts[0] !== "chat" || parts[1] !== roomId ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(parts[2]) || !OBJECT_ID_PATTERN.test(parts[3])) return null;
    return { ownerUid: parts[2] };
}

function getB2Config() {
    const { B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET_NAME, B2_ENDPOINT, B2_REGION } = process.env;
    if (!B2_KEY_ID || !B2_APPLICATION_KEY ||
        B2_BUCKET_NAME !== "vaii-chat-media" ||
        B2_REGION !== "us-east-005" ||
        B2_ENDPOINT !== "https://s3.us-east-005.backblazeb2.com") {
        throw new Error("Backblaze B2 media storage is not configured correctly.");
    }
    return {
        bucket: B2_BUCKET_NAME,
        client: new S3Client({
            region: B2_REGION,
            endpoint: B2_ENDPOINT,
            credentials: { accessKeyId: B2_KEY_ID, secretAccessKey: B2_APPLICATION_KEY }
        })
    };
}

export default async function handler(req, res) {
    const origin = req.headers.origin;
    const allowedOrigin = typeof origin === "string" && isAllowedOrigin(origin);
    const sameOriginRequest = !origin && req.headers["sec-fetch-site"] === "same-origin";

    res.setHeader("Vary", "Origin, Sec-Fetch-Site");
    if (!allowedOrigin && !sameOriginRequest) return sendError(res, 403, "Origin not allowed.");
    if (allowedOrigin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    }
    if (req.method === "OPTIONS") return res.status(200).end();
    if (req.method !== "POST") return sendError(res, 405, "Method not allowed.");

    const authorization = req.headers.authorization;
    const tokenMatch = typeof authorization === "string" && authorization.match(/^Bearer ([^\s]+)$/);
    if (!tokenMatch) return sendError(res, 401, "A Firebase sign-in is required.");
    let identity;
    try {
        identity = await verifyFirebaseIdToken(tokenMatch[1]);
    } catch (error) {
        const status = error.message === "Unauthorized." ? 401 : 503;
        return sendError(
            res,
            status,
            status === 401
                ? "Firebase sign-in could not be verified."
                : "Firebase sign-in verification is temporarily unavailable."
        );
    }

    const body = getRequestBody(req);
    if (!body || !["put", "get"].includes(body.action) ||
        typeof body.roomId !== "string" || !/^[A-Za-z0-9_-]{1,128}_[A-Za-z0-9_-]{1,128}$/.test(body.roomId)) {
        return sendError(res, 400, "Invalid media request.");
    }
    const key = parseObjectKey(body.objectKey, body.roomId);
    if (!key) return sendError(res, 400, "Invalid media object key.");
    if (body.action === "put" &&
        (key.ownerUid !== identity.uid ||
            !Number.isInteger(body.size) || body.size < 17 || body.size > MAX_MEDIA_BYTES)) {
        return sendError(res, 400, "Invalid upload request.");
    }

    let participants;
    try {
        participants = await getRoomParticipants(body.roomId, identity.token);
    } catch {
        return sendError(res, 502, "Could not verify chat room membership.");
    }
    if (!participants || !participants.includes(identity.uid) || !participants.includes(key.ownerUid)) {
        return sendError(res, 403, "You are not a participant in this chat room.");
    }

    try {
        const { bucket, client } = getB2Config();
        const command = body.action === "put"
            ? new PutObjectCommand({
                Bucket: bucket,
                Key: body.objectKey,
                ContentType: "application/octet-stream",
                ContentLength: body.size
            })
            : new GetObjectCommand({ Bucket: bucket, Key: body.objectKey });
        const url = await getSignedUrl(client, command, { expiresIn: 60 });
        return res.status(200).json({ url, expiresIn: 60 });
    } catch {
        return sendError(res, 500, "Could not create a temporary media link.");
    }
}
