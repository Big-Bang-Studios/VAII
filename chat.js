const FIREBASE_VERSION = "10.8.0";
const USERNAME_KEY = "vaii_chat_username";
const CONTACTS_KEY = "vaii_chat_contacts_v2";
const CHAT_KEYS_KEY = "vaii_chat_e2ee_keys_v1";
const PENDING_INVITES_KEY = "vaii_chat_e2ee_invites_v1";
const FIRESTORE_URL = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`;
const MAX_CHAT_IMAGE_BYTES = 5 * 1024 * 1024;
const CHAT_IMAGE_MAX_DIMENSION = 4096;
const CHAT_IMAGE_WEBP_QUALITY = 0.92;
const MAX_CHAT_PAYLOAD_BYTES = 710_000;
const CHAT_IMAGE_PREFIX = "VAII_CHAT_IMAGE_V1:";
const CHAT_MEDIA_PREFIX = "VAII_CHAT_MEDIA_V2:";
const LOCATION_SHARE_REQUEST_PREFIX = "VAII_LOCATION_SHARE_REQUEST_V1:";
const LOCATION_SHARE_DURATION_MS = 15 * 60 * 1000;
const CHAT_IMAGE_TYPES = new Set(["image/gif", "image/jpeg", "image/png", "image/webp"]);
const MAX_AUTO_RECALL_ATTEMPTS = 3;

let firebaseModulesPromise = null;
let firebaseApp = null;
let firebaseAuth = null;
let observeAuthState = null;
let signInAnonymously = null;
let authStatePromise = null;
let anonymousSignInPromise = null;
let unsubscribeRoomDiscovery = null;
let discoveredRoomsUid = null;
let observedAuthUid;
let overlay = null;
let elements = null;
let activeContact = null;
let selectedImageFile = null;
let activeRoomKey = null;
let activeInviteMaterial = null;
const activeLocationShares = new Map();
const chatMediaObjectUrls = new Map();
let mediaImageObserver = null;
let activeRoomKeyContactId = null;
let activeRoomId = null;
let activeRoomEnded = false;
const endedRoomIds = new Set();
let messageSnapshotSequence = 0;
let unsubscribeMessages = null;
let unsubscribeRoomCall = null;
let unsubscribeActiveRoom = null;
let unsubscribeCallCandidates = null;
let activeCall = null;
let incomingCall = null;
let callSetupInProgress = false;
let currentFacingMode = "user";
let callWakeLock = null;
let autoRecallTimer = null;
let autoRecallAttempts = 0;
let messageNotificationUnsubscribers = new Map();
let onChatNotification = () => {};
let returnFocusToTerminal = false;
let previousFocus = null;

function getDisplayName() {
    let username = localStorage.getItem(USERNAME_KEY);
    if (!username) {
        username = `Guest_${Math.floor(1000 + Math.random() * 9000)}`;
        localStorage.setItem(USERNAME_KEY, username);
    }
    return username.slice(0, 30);
}

function readContacts() {
    const storedContacts = localStorage.getItem(CONTACTS_KEY);
    if (!storedContacts) return [];

    const contacts = JSON.parse(storedContacts);
    if (!Array.isArray(contacts)) {
        throw new Error("Saved chat contacts have an invalid format.");
    }
    return contacts.filter(contact =>
        contact &&
        typeof contact.id === "string" &&
        typeof contact.name === "string"
    );
}

function saveContacts(contacts) {
    localStorage.setItem(CONTACTS_KEY, JSON.stringify(contacts));
}

function isValidUserId(userId) {
    return typeof userId === "string" &&
        userId.length > 0 &&
        userId.length <= 128 &&
        !userId.includes("/");
}

export function normalizeChatUserId(userId) {
    const userIdValue = typeof userId === "string"
        ? userId
        : typeof userId?.uid === "string"
            ? userId.uid
            : "";
    return userIdValue.trim();
}

export function buildChatRoomId(firstUid, secondUid) {
    if (!isValidUserId(firstUid) || !isValidUserId(secondUid) || firstUid === secondUid) {
        throw new Error("A chat room requires two different valid Firebase UIDs.");
    }
    return [firstUid, secondUid].sort().join("_");
}

export function hasExpectedRoomParticipants(participants, firstUid, secondUid) {
    if (!isValidUserId(firstUid) || !isValidUserId(secondUid) || firstUid === secondUid) return false;
    const expected = [firstUid, secondUid].sort();
    return Array.isArray(participants) &&
        participants.length === 2 &&
        new Set(participants).size === 2 &&
        participants[0] === expected[0] &&
        participants[1] === expected[1];
}

export function isValidRoomCallData(callData, currentUid, contactUid) {
    if (!callData ||
        !hasExpectedRoomParticipants(callData.participants, currentUid, contactUid) ||
        typeof callData.callId !== "string" ||
        !/^[A-Za-z0-9_-]{22}$/.test(callData.callId) ||
        !["voice", "video"].includes(callData.type) ||
        !["ringing", "accepted", "rejected", "ended"].includes(callData.status) ||
        !callData.participants.includes(callData.fromUid) ||
        !callData.participants.includes(callData.toUid) ||
        callData.fromUid === callData.toUid) {
        return false;
    }

    if (callData.status === "ringing") {
        return callData.offer?.type === "offer" &&
            typeof callData.offer.sdp === "string" &&
            callData.offer.sdp.length > 0 &&
            callData.offer.sdp.length <= 200000;
    }
    if (callData.status === "accepted") {
        return callData.answer?.type === "answer" &&
            typeof callData.answer.sdp === "string" &&
            callData.answer.sdp.length > 0 &&
            callData.answer.sdp.length <= 200000;
    }
    return true;
}

export function getOtherRoomParticipant(participants, currentUid) {
    if (!isValidUserId(currentUid) ||
        !Array.isArray(participants) ||
        participants.length !== 2 ||
        new Set(participants).size !== 2 ||
        !participants.every(isValidUserId) ||
        !participants.includes(currentUid)) {
        return null;
    }
    return participants.find(uid => uid !== currentUid) || null;
}

export function getContactDisplayName(contact) {
    const savedName = typeof contact?.name === "string" ? contact.name.trim() : "";
    return savedName && savedName !== contact.id ? savedName : contact?.id || "Unknown contact";
}

export function mergeDiscoveredRoomContacts(roomDataList, currentUid, contacts = []) {
    const merged = new Map(
        contacts
            .filter(contact => contact && isValidUserId(contact.id) && typeof contact.name === "string")
            .map(contact => [contact.id, { id: contact.id, name: contact.name }])
    );
    const discovered = [];

    roomDataList.forEach(roomData => {
        const peerUid = getOtherRoomParticipant(roomData?.participants, currentUid);
        if (!peerUid) return;

        const savedContact = merged.get(peerUid);
        const roomName = typeof roomData.participantNames?.[peerUid] === "string"
            ? roomData.participantNames[peerUid].trim().slice(0, 30)
            : "";
        const contactName = roomName || savedContact?.name || peerUid;
        const contact = { id: peerUid, name: contactName };
        if (!savedContact) {
            discovered.push(contact);
            merged.set(peerUid, contact);
        } else if (savedContact.name === peerUid && roomName) {
            merged.set(peerUid, contact);
            discovered.push(contact);
        }
    });

    return { contacts: Array.from(merged.values()), discovered };
}

export function mergeMessageDisplayName(contacts, contactUid, senderId, senderName) {
    const normalizedName = typeof senderName === "string" ? senderName.trim().slice(0, 30) : "";
    if (!normalizedName || senderId !== contactUid) return contacts;

    return contacts.map(contact =>
        contact.id === contactUid &&
        (!contact.name || contact.name === contactUid || /^Guest_\d+$/.test(contact.name))
            ? { ...contact, name: normalizedName }
            : contact
    );
}

function getWebCrypto() {
    const cryptoApi = typeof window !== "undefined" ? window.crypto : globalThis.crypto;
    if (!cryptoApi?.subtle || !cryptoApi.getRandomValues) {
        throw new Error("This browser does not support the Web Cryptography API required for encrypted chat.");
    }
    return cryptoApi;
}

function bytesToBase64(bytes) {
    let binary = "";
    bytes.forEach(byte => { binary += String.fromCharCode(byte); });
    return btoa(binary);
}

function base64ToBytes(encoded) {
    if (typeof encoded !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
        throw new Error("Invalid base64 chat data.");
    }
    const binary = atob(encoded);
    return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function bytesToBase64Url(bytes) {
    return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(encoded) {
    if (typeof encoded !== "string" || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
        throw new Error("Invalid invite key encoding.");
    }
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    return base64ToBytes(base64 + "=".repeat((4 - base64.length % 4) % 4));
}

function isValidInviteMaterial(inviteId, secret) {
    try {
        return isValidInviteId(inviteId) && isValidChatSecret(secret);
    } catch {
        return false;
    }
}

function isValidInviteId(inviteId) {
    try {
        return base64UrlToBytes(inviteId).length === 16;
    } catch {
        return false;
    }
}

function isValidChatSecret(secret) {
    try {
        return base64UrlToBytes(secret).length === 32;
    } catch {
        return false;
    }
}

export async function deriveChatRoomKey(sharedSecret, firstUid, secondUid) {
    if (!isValidChatSecret(sharedSecret)) {
        throw new Error("A valid 256-bit shared invite secret is required.");
    }
    if (!isValidUserId(firstUid) || !isValidUserId(secondUid) || firstUid === secondUid) {
        throw new Error("A room key requires two different valid Firebase UIDs.");
    }
    const cryptoApi = getWebCrypto();
    const secretBytes = base64UrlToBytes(sharedSecret);
    const passwordKey = await cryptoApi.subtle.importKey("raw", secretBytes, "PBKDF2", false, ["deriveKey"]);
    const salt = new TextEncoder().encode(
        `VAII contact chat E2EE v1:${[firstUid, secondUid].sort().join(":")}`
    );
    return cryptoApi.subtle.deriveKey(
        { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
        passwordKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
    );
}

export async function encryptChatMessage(plaintext, key) {
    if (typeof plaintext !== "string" || !plaintext.trim() || plaintext.length > 500) {
        throw new Error("Message must contain 1–500 characters of text.");
    }
    return encryptChatPayload(plaintext.trim(), key);
}

async function encryptChatPayload(plaintext, key) {
    const plaintextBytes = new TextEncoder().encode(plaintext);
    if (!plaintextBytes.length || plaintextBytes.length > MAX_CHAT_PAYLOAD_BYTES) {
        throw new Error("Image message exceeds the encrypted chat size limit.");
    }
    const cryptoApi = getWebCrypto();
    const iv = cryptoApi.getRandomValues(new Uint8Array(12));
    const ciphertext = await cryptoApi.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        plaintextBytes
    );
    return {
        ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
        iv: bytesToBase64(iv)
    };
}

function canvasToBlob(canvas, quality) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob?.type === "image/webp") {
                resolve(blob);
            } else if (blob) {
                reject(new Error("This browser cannot encode WebP images."));
            } else {
                reject(new Error("The browser could not encode this image."));
            }
        }, "image/webp", quality);
    });
}

export async function optimizeChatImage(file) {
    if (!file || !CHAT_IMAGE_TYPES.has(file.type) || file.size < 1) {
        throw new Error("Choose a JPEG, PNG, GIF, or WebP image.");
    }
    if (file.size <= MAX_CHAT_IMAGE_BYTES) return file;
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
        throw new Error("This browser cannot resize large chat images.");
    }

    const bitmap = await createImageBitmap(file);
    try {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) throw new Error("The browser could not prepare this image for resizing.");

        const baseName = typeof file.name === "string" ? file.name : "Image";
        const optimizedName = `${baseName.replace(/\.[^.]+$/, "") || "image"}.webp`;
        const dimensionScale = Math.min(1, CHAT_IMAGE_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
        let width = Math.max(1, Math.floor(bitmap.width * dimensionScale));
        let height = Math.max(1, Math.floor(bitmap.height * dimensionScale));
        const maxQuality = CHAT_IMAGE_WEBP_QUALITY;
        const minQuality = 0.4;

        for (let attempt = 0; attempt < 20; attempt++) {
            canvas.width = width;
            canvas.height = height;
            context.drawImage(bitmap, 0, 0, width, height);

            const highestQualityBlob = await canvasToBlob(canvas, maxQuality);
            if (highestQualityBlob.size <= MAX_CHAT_IMAGE_BYTES) {
                return new File([highestQualityBlob], optimizedName, {
                    type: "image/webp",
                    lastModified: file.lastModified
                });
            }

            let low = minQuality;
            let high = maxQuality;
            let bestBlob = null;
            for (let qualityAttempt = 0; qualityAttempt < 10; qualityAttempt++) {
                const quality = (low + high) / 2;
                const blob = await canvasToBlob(canvas, quality);
                if (blob.size <= MAX_CHAT_IMAGE_BYTES) {
                    bestBlob = blob;
                    low = quality;
                } else {
                    high = quality;
                }
            }
            if (bestBlob) {
                return new File([bestBlob], optimizedName, {
                    type: "image/webp",
                    lastModified: file.lastModified
                });
            }

            const scale = Math.sqrt(MAX_CHAT_IMAGE_BYTES / highestQualityBlob.size) * 0.9;
            const nextWidth = Math.max(1, Math.floor(width * scale));
            const nextHeight = Math.max(1, Math.floor(height * scale));
            if (nextWidth === width && nextHeight === height) break;
            width = nextWidth;
            height = nextHeight;
        }
    } finally {
        bitmap.close();
    }

    throw new Error("This image could not be resized below 5 MB. Try a smaller image.");
}

export async function encryptChatImage(file, caption, key) {
    if (!file || typeof file.arrayBuffer !== "function" || !CHAT_IMAGE_TYPES.has(file.type)) {
        throw new Error("Choose a JPEG, PNG, GIF, or WebP image.");
    }
    const normalizedCaption = String(caption ?? "").trim();
    if (normalizedCaption.length > 500) {
        throw new Error("Image captions must be no longer than 500 characters.");
    }
    if (file.size > MAX_CHAT_IMAGE_BYTES) {
        throw new Error("Images must be 5 MB or smaller.");
    }
    const imageBytes = new Uint8Array(await file.arrayBuffer());
    if (!imageBytes.length || imageBytes.length > MAX_CHAT_IMAGE_BYTES) {
        throw new Error("Images must be between 1 byte and 5 MB.");
    }
    const cryptoApi = getWebCrypto();
    const mediaIv = cryptoApi.getRandomValues(new Uint8Array(12));
    const encryptedMedia = await cryptoApi.subtle.encrypt(
        { name: "AES-GCM", iv: mediaIv },
        key,
        imageBytes
    );
    const metadata = await encryptChatPayload(CHAT_MEDIA_PREFIX + JSON.stringify({
        mimeType: file.type,
        name: String(file.name || "Image").slice(0, 255),
        caption: normalizedCaption
    }), key);
    return {
        ...metadata,
        mediaBytes: new Uint8Array(encryptedMedia),
        mediaIv: bytesToBase64(mediaIv)
    };
}

export async function decryptChatImageBytes(encryptedBytes, mediaIv, key) {
    if (!(encryptedBytes instanceof Uint8Array) ||
        encryptedBytes.length < 17 || encryptedBytes.length > MAX_CHAT_IMAGE_BYTES + 16) {
        throw new Error("Invalid encrypted chat image.");
    }
    const ivBytes = base64ToBytes(mediaIv);
    if (ivBytes.length !== 12) throw new Error("Invalid encrypted chat image IV.");
    const imageBytes = await getWebCrypto().subtle.decrypt(
        { name: "AES-GCM", iv: ivBytes },
        key,
        encryptedBytes
    );
    if (!imageBytes.byteLength || imageBytes.byteLength > MAX_CHAT_IMAGE_BYTES) {
        throw new Error("Decrypted chat image exceeds the 5 MB limit.");
    }
    return new Uint8Array(imageBytes);
}

async function requestChatMediaUrl(action, roomId, objectKey, size) {
    const user = await getAuthenticatedUser();
    const idToken = await user.getIdToken();
    const response = await fetch("/api/media", {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${idToken}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ action, roomId, objectKey, size })
    });
    const result = await response.json();
    if (!response.ok || typeof result.url !== "string") {
        throw new Error(result.error || "Could not authorize chat media access.");
    }
    return result.url;
}

async function uploadChatMedia(mediaBytes, roomId, userId) {
    const objectId = bytesToBase64Url(getWebCrypto().getRandomValues(new Uint8Array(24)));
    const objectKey = `chat/${roomId}/${userId}/${objectId}.webp.enc`;
    const url = await requestChatMediaUrl("put", roomId, objectKey, mediaBytes.byteLength);
    const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: mediaBytes
    });
    if (!response.ok) throw new Error(`Encrypted image upload failed (${response.status}).`);
    return objectKey;
}

async function loadChatMediaImage(message, content, key, roomId) {
    if (typeof message.mediaObjectKey !== "string" ||
        typeof message.mediaIv !== "string") {
        throw new Error("Encrypted chat image is missing its storage pointer.");
    }
    let imagePromise = chatMediaObjectUrls.get(message.mediaObjectKey);
    if (!imagePromise) {
        imagePromise = (async () => {
            const url = await requestChatMediaUrl("get", roomId, message.mediaObjectKey);
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Encrypted image download failed (${response.status}).`);
            const contentLength = Number(response.headers.get("content-length"));
            if (Number.isFinite(contentLength) && contentLength > MAX_CHAT_IMAGE_BYTES + 16) {
                throw new Error("Encrypted chat image exceeds the 5 MB limit.");
            }
            const encryptedBytes = new Uint8Array(await response.arrayBuffer());
            const imageBytes = await decryptChatImageBytes(encryptedBytes, message.mediaIv, key);
            return URL.createObjectURL(new Blob([imageBytes], { type: content.mimeType }));
        })();
        chatMediaObjectUrls.set(message.mediaObjectKey, imagePromise);
    }
    try {
        return { ...content, type: "image", objectUrl: await imagePromise };
    } catch (error) {
        if (chatMediaObjectUrls.get(message.mediaObjectKey) === imagePromise) {
            chatMediaObjectUrls.delete(message.mediaObjectKey);
        }
        throw error;
    }
}

export async function decryptChatMessage(ciphertext, iv, key) {
    const ivBytes = base64ToBytes(iv);
    if (ivBytes.length !== 12) throw new Error("Invalid AES-GCM initialization vector.");
    const encryptedBytes = base64ToBytes(ciphertext);
    const plaintext = await getWebCrypto().subtle.decrypt(
        { name: "AES-GCM", iv: ivBytes },
        key,
        encryptedBytes
    );
    return new TextDecoder().decode(plaintext);
}

export function parseChatMessageContent(content) {
    if (typeof content === "string" && content.startsWith(LOCATION_SHARE_REQUEST_PREFIX)) {
        let request;
        try {
            request = JSON.parse(content.slice(LOCATION_SHARE_REQUEST_PREFIX.length));
        } catch {
            throw new Error("Invalid location-sharing request.");
        }
        if (!request || request.version !== 1) throw new Error("Invalid location-sharing request.");
        return { type: "locationShareRequest" };
    }
    if (typeof content === "string" && content.startsWith(CHAT_MEDIA_PREFIX)) {
        let image;
        try {
            image = JSON.parse(content.slice(CHAT_MEDIA_PREFIX.length));
        } catch {
            throw new Error("Invalid encrypted chat image.");
        }
        if (!image || !CHAT_IMAGE_TYPES.has(image.mimeType) ||
            typeof image.name !== "string" || image.name.length > 255 ||
            typeof image.caption !== "string" || image.caption.length > 500) {
            throw new Error("Invalid encrypted chat image.");
        }
        return { type: "mediaImage", mimeType: image.mimeType, name: image.name, caption: image.caption };
    }
    if (typeof content !== "string" || !content.startsWith(CHAT_IMAGE_PREFIX)) {
        return { type: "text", text: typeof content === "string" ? content : "" };
    }
    let image;
    try {
        image = JSON.parse(content.slice(CHAT_IMAGE_PREFIX.length));
    } catch {
        throw new Error("Invalid encrypted chat image.");
    }
    if (!image || typeof image !== "object" || !CHAT_IMAGE_TYPES.has(image.mimeType) ||
        typeof image.name !== "string" || image.name.length > 255 ||
        typeof image.data !== "string" || typeof image.caption !== "string" || image.caption.length > 500) {
        throw new Error("Invalid encrypted chat image.");
    }
    let imageBytes;
    try {
        imageBytes = base64ToBytes(image.data);
    } catch {
        throw new Error("Invalid encrypted chat image.");
    }
    if (!imageBytes.length || imageBytes.length > MAX_CHAT_IMAGE_BYTES) {
        throw new Error("Invalid encrypted chat image.");
    }
    return { type: "image", mimeType: image.mimeType, name: image.name, data: image.data, caption: image.caption };
}

export function createChatMessage(senderId, senderName, ciphertext, iv, createdAt, media = null) {
    const normalizedName = typeof senderName === "string" ? senderName.trim().slice(0, 30) : "";
    let validCiphertext = false;
    let validIv = false;
    try {
        validCiphertext = base64ToBytes(ciphertext).length > 16;
        validIv = base64ToBytes(iv).length === 12;
    } catch {
        validCiphertext = false;
    }
    if (!isValidUserId(senderId) || !normalizedName || !validCiphertext || !validIv) {
        throw new Error("Message must include a valid sender, display name, ciphertext, and AES-GCM IV.");
    }
    const message = { senderId, senderName: normalizedName, ciphertext, iv, createdAt };
    if (media !== null) {
        const keyParts = typeof media?.objectKey === "string" ? media.objectKey.split("/") : [];
        if (!media || typeof media.objectKey !== "string" ||
            keyParts.length !== 4 || keyParts[0] !== "chat" ||
            !/^[A-Za-z0-9_-]{1,128}_[A-Za-z0-9_-]{1,128}$/.test(keyParts[1]) ||
            keyParts[2] !== senderId ||
            !/^[A-Za-z0-9_-]{32}\.webp\.enc$/.test(keyParts[3]) ||
            typeof media.iv !== "string" || !/^[A-Za-z0-9+/]{16}$/.test(media.iv)) {
            throw new Error("Image messages must include a valid encrypted media key and IV.");
        }
        message.mediaObjectKey = media.objectKey;
        message.mediaIv = media.iv;
    }
    return message;
}

function readStoredSecretMap(storageKey) {
    const value = localStorage.getItem(storageKey);
    if (!value) return Object.create(null);
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Saved chat encryption keys have an invalid format.");
    }
    return Object.assign(Object.create(null), parsed);
}

function persistIncomingInvite(contactUid, inviteId, secret, replaceExisting = false) {
    if (!isValidInviteMaterial(inviteId, secret)) {
        throw new Error("This invite does not contain a valid chat encryption key.");
    }
    const keys = readStoredSecretMap(CHAT_KEYS_KEY);
    const existing = keys[contactUid];
    if (existing && existing.inviteId !== inviteId && !replaceExisting) {
        storePendingInvite(inviteId, secret);
        return false;
    }
    keys[contactUid] = { inviteId, secret };
    localStorage.setItem(CHAT_KEYS_KEY, JSON.stringify(keys));
    return true;
}

function getContactInviteKey(contactUid) {
    const stored = readStoredSecretMap(CHAT_KEYS_KEY)[contactUid];
    return stored && isValidInviteMaterial(stored.inviteId, stored.secret) ? stored : null;
}

function storePendingInvite(inviteId, secret) {
    const invites = readStoredSecretMap(PENDING_INVITES_KEY);
    invites[inviteId] = secret;
    localStorage.setItem(PENDING_INVITES_KEY, JSON.stringify(invites));
}

export function adoptDiscoveredInviteKeys(roomDataList, currentUid) {
    const invites = readStoredSecretMap(PENDING_INVITES_KEY);
    const keys = readStoredSecretMap(CHAT_KEYS_KEY);
    const adopted = [];
    let consumedInvite = false;
    roomDataList.forEach(roomData => {
        const peerUid = getOtherRoomParticipant(roomData?.participants, currentUid);
        const secret = invites[roomData?.keyId];
        if (!peerUid || !secret || !isValidInviteMaterial(roomData.keyId, secret)) return;
        if (keys[peerUid]?.inviteId !== roomData.keyId) {
            keys[peerUid] = { inviteId: roomData.keyId, secret };
            adopted.push(peerUid);
        }
        delete invites[roomData.keyId];
        consumedInvite = true;
    });
    if (adopted.length) localStorage.setItem(CHAT_KEYS_KEY, JSON.stringify(keys));
    if (consumedInvite) localStorage.setItem(PENDING_INVITES_KEY, JSON.stringify(invites));
    return adopted;
}

export function configureContactChat({ app, auth, onAuthStateChanged, signInAnonymously: anonymousSignIn, onNotification = () => {} }) {
    if (!app || !auth || auth.app !== app || !onAuthStateChanged || !anonymousSignIn) {
        throw new Error("Contact chat requires the VAII Firebase app and its Auth methods.");
    }
    firebaseApp = app;
    firebaseAuth = auth;
    observeAuthState = onAuthStateChanged;
    signInAnonymously = anonymousSignIn;
    onChatNotification = onNotification;
    authStatePromise = null;
    anonymousSignInPromise = null;
    firebaseModulesPromise = null;
    unsubscribeRoomDiscovery?.();
    unsubscribeRoomDiscovery = null;
    clearMessageNotificationListeners();
    discoveredRoomsUid = null;
    observedAuthUid = undefined;
}

export function handleContactChatAuthState(user) {
    const nextUid = user?.uid || null;
    if (observedAuthUid !== undefined && observedAuthUid !== null && observedAuthUid !== nextUid) {
        [...activeLocationShares.keys()].forEach(contactId => {
            stopContactLocationShare(contactId).catch(error => {
                console.error("Could not clear location sharing after the account changed:", error);
            });
        });
        unsubscribeRoomDiscovery?.();
        unsubscribeRoomDiscovery = null;
        clearMessageNotificationListeners();
        discoveredRoomsUid = null;
        if (unsubscribeMessages) {
            unsubscribeMessages();
            unsubscribeMessages = null;
        }
        activeContact = null;
        closeContactChat();
    }
    if (!user) anonymousSignInPromise = null;
    observedAuthUid = nextUid;
    if (user) startRoomDiscovery(user).catch(error => {
        console.error("Chat room discovery failed:", error);
        setStatus(`Could not discover chats: ${error.message}`, true);
    });
}

export async function getAuthenticatedUser() {
    if (!firebaseAuth || !observeAuthState || !signInAnonymously) {
        throw new Error("Firebase Authentication is not configured for chat.");
    }
    if (firebaseAuth.currentUser) return firebaseAuth.currentUser;

    if (!authStatePromise) {
        authStatePromise = new Promise((resolve, reject) => {
            let unsubscribe;
            unsubscribe = observeAuthState(firebaseAuth, user => {
                unsubscribe();
                resolve(user);
            }, error => {
                unsubscribe?.();
                reject(error);
            });
        }).catch(error => {
            authStatePromise = null;
            throw error;
        });
    }

    await authStatePromise;
    if (firebaseAuth.currentUser) return firebaseAuth.currentUser;
    if (!anonymousSignInPromise) {
        anonymousSignInPromise = signInAnonymously(firebaseAuth)
            .then(credential => {
                anonymousSignInPromise = null;
                return credential.user;
            })
            .catch(error => {
                anonymousSignInPromise = null;
                throw error;
            });
    }
    return anonymousSignInPromise;
}

function setStatus(message, isError = false) {
    if (!elements) return;
    elements.status.textContent = message;
    elements.status.dataset.error = String(isError);
}

async function getFirebaseModules() {
    if (!firebaseModulesPromise) {
        firebaseModulesPromise = import(FIRESTORE_URL).then(firestoreModule => {
            if (!firebaseApp) {
                throw new Error("Firebase is not configured for chat.");
            }
            return {
                db: firestoreModule.getFirestore(firebaseApp),
                doc: firestoreModule.doc,
                getDoc: firestoreModule.getDoc,
                setDoc: firestoreModule.setDoc,
                deleteDoc: firestoreModule.deleteDoc,
                collection: firestoreModule.collection,
                where: firestoreModule.where,
                addDoc: firestoreModule.addDoc,
                updateDoc: firestoreModule.updateDoc,
                deleteField: firestoreModule.deleteField,
                onSnapshot: firestoreModule.onSnapshot,
                query: firestoreModule.query,
                orderBy: firestoreModule.orderBy,
                limit: firestoreModule.limit,
                serverTimestamp: firestoreModule.serverTimestamp
            };
        }).catch(error => {
            firebaseModulesPromise = null;
            throw error;
        });
    }
    return firebaseModulesPromise;
}

async function acquireCallWakeLock() {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    if (callWakeLock) return;
    try {
        callWakeLock = await navigator.wakeLock.request("screen");
        callWakeLock.addEventListener("release", () => {
            callWakeLock = null;
        });
    } catch (error) {
        console.warn("Could not acquire screen wake lock:", error);
    }
}

async function releaseCallWakeLock() {
    if (!callWakeLock) return;
    const lock = callWakeLock;
    callWakeLock = null;
    try {
        await lock.release();
    } catch (error) {
        console.warn("Could not release screen wake lock:", error);
    }
}

function clearAutoRecallTimer() {
    if (autoRecallTimer !== null) {
        window.clearTimeout(autoRecallTimer);
        autoRecallTimer = null;
    }
}

function scheduleAutoRecall(session) {
    if (!session || session.manualHangup || session.role !== "caller") return;
    if (overlay.hidden || activeRoomEnded || activeContact?.id !== session.contactId || activeRoomId !== session.roomId) return;
    if (autoRecallAttempts >= MAX_AUTO_RECALL_ATTEMPTS) {
        setStatus("Call disconnected repeatedly. Auto-reconnect stopped.", true);
        return;
    }
    autoRecallAttempts += 1;
    const attempt = autoRecallAttempts;
    clearAutoRecallTimer();
    setStatus(`Call dropped. Sending a new ${session.type} call request (${attempt}/${MAX_AUTO_RECALL_ATTEMPTS})…`);
    autoRecallTimer = window.setTimeout(() => {
        autoRecallTimer = null;
        if (overlay.hidden || activeRoomEnded || activeCall || incomingCall || callSetupInProgress) return;
        if (activeContact?.id !== session.contactId || activeRoomId !== session.roomId) return;
        startCall(session.type, true);
    }, 1500);
}

function getRoomCallRef(firebase, roomId) {
    return firebase.doc(firebase.db, "vaii_rooms", roomId, "calls", "active");
}

function getCallCandidatesRef(firebase, session) {
    return firebase.collection(
        firebase.db,
        "vaii_rooms", session.roomId, "calls", "active",
        "sessions", session.callId, "candidates"
    );
}

function showIncomingCall(callData) {
    incomingCall = callData;
    elements.incomingCall.hidden = false;
    elements.incomingCallLabel.textContent = `${getContactDisplayName(activeContact)} is calling (${callData.type}).`;
    elements.acceptCall.disabled = false;
    elements.rejectCall.disabled = false;
    setStatus(`Incoming ${callData.type} call…`);
}

function clearIncomingCall() {
    incomingCall = null;
    if (!elements) return;
    elements.incomingCall.hidden = true;
    elements.incomingCallLabel.textContent = "";
    elements.acceptCall.disabled = true;
    elements.rejectCall.disabled = true;
}

function setCallPanel(session) {
    elements.callPanel.hidden = false;
    elements.callLabel.textContent = `${session.type === "video" ? "Video" : "Voice"} call`;
    elements.videos.hidden = session.type !== "video";
    elements.localVideo.hidden = session.type !== "video";
    elements.remoteVideo.hidden = session.type !== "video";
    elements.flipCamera.hidden = session.type !== "video";
    elements.flipCamera.disabled = session.type !== "video";
    elements.callAudio.hidden = session.type === "video";
    elements.callAudio.muted = session.type === "video";
    elements.remoteVideo.muted = session.type !== "video";
    elements.localVideo.srcObject = session.localStream;
    elements.callAudio.srcObject = session.remoteStream;
    elements.remoteVideo.srcObject = session.remoteStream;
    elements.voiceCall.disabled = true;
    elements.videoCall.disabled = true;
    elements.hangupCall.disabled = false;
    acquireCallWakeLock();
}

async function flipCamera() {
    if (!activeCall || activeCall.type !== "video") return;
    const session = activeCall;
    const nextMode = currentFacingMode === "user" ? "environment" : "user";
    elements.flipCamera.disabled = true;
    try {
        const newStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { exact: nextMode } }
        });
        if (activeCall !== session) {
            newStream.getTracks().forEach(track => track.stop());
            return;
        }
        const newVideoTrack = newStream.getVideoTracks()[0];
        const videoSender = session.peerConnection
            .getSenders()
            .find(sender => sender.track?.kind === "video");
        if (videoSender) await videoSender.replaceTrack(newVideoTrack);

        session.localStream.getVideoTracks().forEach(track => {
            track.stop();
            session.localStream.removeTrack(track);
        });
        session.localStream.addTrack(newVideoTrack);
        elements.localVideo.srcObject = session.localStream;
        currentFacingMode = nextMode;
    } catch (error) {
        setStatus(`Could not switch camera: ${error.message}`, true);
    } finally {
        if (activeCall === session) {
            elements.flipCamera.disabled = false;
        }
    }
}

function finishCallLocally(session, message = "") {
    if (activeCall !== session) return;
    activeCall = null;
    currentFacingMode = "user";
    releaseCallWakeLock();
    unsubscribeCallCandidates?.();
    unsubscribeCallCandidates = null;
    session.peerConnection.onicecandidate = null;
    session.peerConnection.ontrack = null;
    session.peerConnection.onconnectionstatechange = null;
    session.peerConnection.close();
    session.localStream.getTracks().forEach(track => track.stop());
    elements.localVideo.srcObject = null;
    elements.remoteVideo.srcObject = null;
    elements.callAudio.srcObject = null;
    elements.videos.hidden = true;
    elements.flipCamera.hidden = true;
    elements.flipCamera.disabled = true;
    elements.callPanel.hidden = true;
    elements.voiceCall.disabled = !activeRoomId || activeRoomEnded;
    elements.videoCall.disabled = !activeRoomId || activeRoomEnded;
    elements.hangupCall.disabled = true;
    if (message && !overlay.hidden) setStatus(message);
}

async function addRemoteCallCandidate(session, candidateData) {
    if (activeCall !== session || candidateData.callId !== session.callId) return;
    const candidate = new RTCIceCandidate({
        candidate: candidateData.candidate,
        sdpMid: candidateData.sdpMid,
        sdpMLineIndex: candidateData.sdpMLineIndex
    });
    if (!session.remoteDescriptionSet) {
        session.pendingRemoteCandidates.push(candidate);
        return;
    }
    await session.peerConnection.addIceCandidate(candidate);
}

async function flushRemoteCallCandidates(session) {
    session.remoteDescriptionSet = true;
    for (const candidate of session.pendingRemoteCandidates.splice(0)) {
        await session.peerConnection.addIceCandidate(candidate);
    }
}

function subscribeToCallCandidates(session, firebase) {
    const candidates = getCallCandidatesRef(firebase, session);
    unsubscribeCallCandidates = firebase.onSnapshot(candidates, snapshot => {
        snapshot.docChanges().forEach(change => {
            if (change.type !== "added") return;
            const candidateData = change.doc.data();
            if (candidateData.uid === session.uid || candidateData.callId !== session.callId) return;
            addRemoteCallCandidate(session, candidateData).catch(error => {
                if (activeCall === session) setStatus(`Could not connect call media: ${error.message}`, true);
            });
        });
    }, error => {
        if (activeCall === session) setStatus(`Could not load call signaling: ${error.message}`, true);
    });
}

function listenForLocalCallCandidates(session, firebase) {
    const candidates = getCallCandidatesRef(firebase, session);
    session.peerConnection.onicecandidate = event => {
        if (!event.candidate || activeCall !== session) return;
        const candidateData = {
            uid: session.uid,
            callId: session.callId,
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
            createdAt: firebase.serverTimestamp()
        };
        if (!session.signalReady) {
            session.pendingLocalCandidates.push(candidateData);
            return;
        }
        firebase.addDoc(candidates, candidateData).catch(error => {
            if (activeCall === session) setStatus(`Could not send call signaling: ${error.message}`, true);
        });
    };
}

async function flushLocalCallCandidates(session, firebase) {
    session.signalReady = true;
    const candidates = getCallCandidatesRef(firebase, session);
    for (const candidate of session.pendingLocalCandidates.splice(0)) {
        await firebase.addDoc(candidates, candidate);
    }
}

async function createCallSession({ firebase, user, contact, roomId, type, role, callId }) {
    if (typeof RTCPeerConnection !== "function" || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser does not support WebRTC calls. Use a current browser on HTTPS.");
    }
    const localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === "video" ? { facingMode: currentFacingMode } : false
    });
    let peerConnection;
    try {
        peerConnection = new RTCPeerConnection({
            iceServers: [
                { urls: "stun:stun.l.google.com:19302" },
                { urls: "stun:stun1.l.google.com:19302" }
            ]
        });
    } catch (error) {
        localStream.getTracks().forEach(track => track.stop());
        throw error;
    }
    const session = {
        firebase,
        uid: user.uid,
        contactId: contact.id,
        roomId,
        type,
        role,
        callId: callId || bytesToBase64Url(getWebCrypto().getRandomValues(new Uint8Array(16))),
        ref: getRoomCallRef(firebase, roomId),
        localStream,
        remoteStream: new MediaStream(),
        peerConnection,
        remoteDescriptionSet: false,
        answerApplied: false,
        callPublished: false,
        accepted: false,
        signalReady: false,
        manualHangup: false,
        pendingLocalCandidates: [],
        pendingRemoteCandidates: []
    };
    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    peerConnection.ontrack = event => {
        const stream = event.streams[0];
        if (stream) {
            session.remoteStream = stream;
        } else {
            session.remoteStream.addTrack(event.track);
        }
        if (activeCall === session) {
            elements.callAudio.srcObject = session.remoteStream;
            elements.remoteVideo.srcObject = session.remoteStream;
            elements.callAudio.play().catch(() => {});
            elements.remoteVideo.play().catch(() => {});
        }
    };
    peerConnection.onconnectionstatechange = () => {
        if (activeCall !== session) return;
        if (peerConnection.connectionState === "connected") {
            autoRecallAttempts = 0;
            clearAutoRecallTimer();
            setStatus("Call connected peer-to-peer.");
        } else if (peerConnection.connectionState === "failed") {
            setStatus("The peer-to-peer connection failed. Reconnecting…", true);
            endCall(session, true, false)
                .catch(error => console.error("Could not end failed call:", error))
                .finally(() => scheduleAutoRecall(session));
        }
    };
    return session;
}

function subscribeToRoomCall(firebase, user, contact, roomId) {
    unsubscribeRoomCall?.();
    unsubscribeRoomCall = firebase.onSnapshot(
        getRoomCallRef(firebase, roomId),
        snapshot => {
            if (overlay.hidden || activeRoomId !== roomId || activeContact?.id !== contact.id) return;
            if (!snapshot.exists()) {
                clearIncomingCall();
                return;
            }
            const callData = snapshot.data();
            if (!isValidRoomCallData(callData, user.uid, contact.id)) {
                setStatus("Ignoring invalid call signaling data.", true);
                return;
            }

            if (activeCall?.roomId === roomId) {
                if (callData.callId !== activeCall.callId) return;
                if (callData.status === "rejected" || callData.status === "ended") {
                    const session = activeCall;
                    session.manualHangup = true;
                    clearAutoRecallTimer();
                    autoRecallAttempts = 0;
                    finishCallLocally(session, callData.status === "rejected" ? "Call declined." : "Call ended.");
                    return;
                }
                if (activeCall.role === "caller" &&
                    callData.status === "accepted" &&
                    callData.answer &&
                    !activeCall.answerApplied) {
                    const session = activeCall;
                    session.answerApplied = true;
                    session.peerConnection.setRemoteDescription(callData.answer)
                        .then(() => flushRemoteCallCandidates(session))
                        .catch(error => {
                            if (activeCall === session) setStatus(`Could not establish call: ${error.message}`, true);
                        });
                }
                return;
            }

            if (callData.status === "ringing" &&
                callData.toUid === user.uid &&
                callData.fromUid === contact.id &&
                !incomingCall) {
                showIncomingCall(callData);
            } else if (incomingCall?.callId === callData.callId && callData.status !== "ringing") {
                clearIncomingCall();
            }
        },
        error => setStatus(`Could not listen for calls: ${error.message}`, true)
    );
}

async function startCall(type, isAutoRecall = false) {
    if (!activeContact || !activeRoomId || activeRoomEnded || activeCall || incomingCall || callSetupInProgress) return;
    if (!isAutoRecall) {
        autoRecallAttempts = 0;
        clearAutoRecallTimer();
    }
    callSetupInProgress = true;
    elements.voiceCall.disabled = true;
    elements.videoCall.disabled = true;
    const contact = activeContact;
    const roomId = activeRoomId;
    let session;
    try {
        const user = await getAuthenticatedUser();
        const firebase = await getFirebaseModules();
        const ref = getRoomCallRef(firebase, roomId);
        const previousCall = await firebase.getDoc(ref);
        if (previousCall.exists() && ["ringing", "accepted"].includes(previousCall.data().status)) {
            throw new Error("There is already an active call in this chat.");
        }
        setStatus(`Requesting ${type === "video" ? "camera and microphone" : "microphone"} access…`);
        session = await createCallSession({ firebase, user, contact, roomId, type, role: "caller" });
        if (overlay.hidden || activeContact?.id !== contact.id || activeRoomId !== roomId) {
            session.localStream.getTracks().forEach(track => track.stop());
            session.peerConnection.close();
            return;
        }
        activeCall = session;
        setCallPanel(session);
        listenForLocalCallCandidates(session, firebase);
        const offer = await session.peerConnection.createOffer();
        await session.peerConnection.setLocalDescription(offer);
        const participants = [user.uid, contact.id].sort();
        await firebase.setDoc(session.ref, {
            callId: session.callId,
            fromUid: user.uid,
            toUid: contact.id,
            participants,
            type,
            offer: { type: offer.type, sdp: offer.sdp },
            status: "ringing",
            createdAt: firebase.serverTimestamp()
        });
        session.callPublished = true;
        subscribeToCallCandidates(session, firebase);
        await flushLocalCallCandidates(session, firebase);
        setStatus(`Calling ${getContactDisplayName(contact)}…`);
    } catch (error) {
        if (session && activeCall === session) {
            if (session.callPublished) await endCall(session, true, true);
            else finishCallLocally(session);
        }
        setStatus(`Could not start call: ${error.message}`, true);
    } finally {
        callSetupInProgress = false;
        if (!activeCall) {
            elements.voiceCall.disabled = !activeRoomId || activeRoomEnded;
            elements.videoCall.disabled = !activeRoomId || activeRoomEnded;
        }
    }
}

async function acceptIncomingCall() {
    const callData = incomingCall;
    if (!callData || !activeContact || !activeRoomId || activeCall) return;
    autoRecallAttempts = 0;
    clearAutoRecallTimer();
    const contact = activeContact;
    const roomId = activeRoomId;
    elements.acceptCall.disabled = true;
    elements.rejectCall.disabled = true;
    let session;
    try {
        const user = await getAuthenticatedUser();
        const firebase = await getFirebaseModules();
        setStatus(`Requesting ${callData.type === "video" ? "camera and microphone" : "microphone"} access…`);
        session = await createCallSession({
            firebase,
            user,
            contact,
            roomId,
            type: callData.type,
            role: "callee",
            callId: callData.callId
        });
        if (overlay.hidden || activeContact?.id !== contact.id || activeRoomId !== roomId) {
            session.localStream.getTracks().forEach(track => track.stop());
            session.peerConnection.close();
            return;
        }
        activeCall = session;
        clearIncomingCall();
        setCallPanel(session);
        listenForLocalCallCandidates(session, firebase);
        subscribeToCallCandidates(session, firebase);
        await session.peerConnection.setRemoteDescription(callData.offer);
        await flushRemoteCallCandidates(session);
        const answer = await session.peerConnection.createAnswer();
        await session.peerConnection.setLocalDescription(answer);
        await firebase.updateDoc(session.ref, {
            answer: { type: answer.type, sdp: answer.sdp },
            status: "accepted",
            acceptedAt: firebase.serverTimestamp()
        });
        session.accepted = true;
        await flushLocalCallCandidates(session, firebase);
        setStatus(`Joining ${getContactDisplayName(contact)}…`);
    } catch (error) {
        if (session && activeCall === session) {
            if (session.accepted) await endCall(session, true, true);
            else finishCallLocally(session);
        }
        if (!session?.accepted && !overlay.hidden && activeContact?.id === contact.id && activeRoomId === roomId) {
            showIncomingCall(callData);
        }
        setStatus(`Could not accept call: ${error.message}`, true);
    }
}

async function rejectIncomingCall() {
    const callData = incomingCall;
    if (!callData) return;
    clearIncomingCall();
    try {
        const firebase = await getFirebaseModules();
        await firebase.updateDoc(getRoomCallRef(firebase, activeRoomId), {
            status: "rejected",
            rejectedAt: firebase.serverTimestamp()
        });
    } catch (error) {
        if (!overlay.hidden && incomingCall !== callData) showIncomingCall(callData);
        setStatus(`Could not decline call: ${error.message}`, true);
    }
}

async function endCall(session = activeCall, quietly = false, isManual = true) {
    if (!session || activeCall !== session) return;
    session.manualHangup = isManual;
    if (isManual) {
        clearAutoRecallTimer();
        autoRecallAttempts = 0;
    }
    finishCallLocally(session, quietly ? "" : "Call ended.");
    try {
        await session.firebase.updateDoc(session.ref, {
            status: "ended",
            endedAt: session.firebase.serverTimestamp()
        });
    } catch (error) {
        if (!quietly) setStatus(`Could not signal call end: ${error.message}`, true);
        else console.error("Could not signal call end:", error);
    }
}

function getSavedContact(contactId) {
    return readContacts().find(contact => contact.id === contactId) || null;
}

async function getContactRoomContext(contactId) {
    const user = await getAuthenticatedUser();
    if (!isValidUserId(contactId) || contactId === user.uid) {
        throw new Error("Choose a valid contact to share your location with.");
    }
    const contact = getSavedContact(contactId);
    if (!contact) throw new Error("This contact is not in your saved contacts.");
    const inviteKey = getContactInviteKey(contact.id);
    if (!inviteKey) throw new Error("This contact does not have a secure chat invite key.");

    const key = await deriveChatRoomKey(inviteKey.secret, user.uid, contact.id);
    const firebase = await getFirebaseModules();
    const { roomId } = await ensureChatRoom(firebase, user.uid, contact.id, {
        [user.uid]: getDisplayName(),
        [contact.id]: contact.name
    }, inviteKey.inviteId);
    return { user, contact, key, firebase, roomId };
}

export function getSavedChatContacts() {
    return readContacts().map(contact => ({
        id: contact.id,
        name: getContactDisplayName(contact)
    }));
}

export async function requestContactLocationShare(contactId) {
    const { user, contact, key, firebase, roomId } = await getContactRoomContext(contactId);
    const encrypted = await encryptChatPayload(
        LOCATION_SHARE_REQUEST_PREFIX + JSON.stringify({ version: 1 }),
        key
    );
    const message = createChatMessage(
        user.uid,
        getDisplayName(),
        encrypted.ciphertext,
        encrypted.iv,
        firebase.serverTimestamp()
    );
    await firebase.addDoc(
        firebase.collection(firebase.db, "vaii_rooms", roomId, "messages"),
        message
    );
    return contact.name;
}

export async function subscribeToContactLocations(onLocation, onError = console.error) {
    if (typeof onLocation !== "function") throw new Error("A location update callback is required.");
    const user = await getAuthenticatedUser();
    const firebase = await getFirebaseModules();
    const contacts = readContacts();
    const unsubscribers = [];
    for (const contact of contacts) {
        const inviteKey = getContactInviteKey(contact.id);
        if (!inviteKey || contact.id === user.uid) continue;
        let roomId;
        try {
            ({ roomId } = await ensureChatRoom(firebase, user.uid, contact.id, {
                [user.uid]: getDisplayName(),
                [contact.id]: contact.name
            }, inviteKey.inviteId));
        } catch (error) {
            onError(new Error(`Could not check location sharing with ${getContactDisplayName(contact)}: ${error.message}`));
            continue;
        }
        const shareRef = firebase.doc(firebase.db, "vaii_rooms", roomId, "locationShares", contact.id);
        const unsubscribe = firebase.onSnapshot(shareRef, snapshot => {
            if (!snapshot.exists()) {
                onLocation({ contactId: contact.id, contactName: getContactDisplayName(contact), location: null });
                return;
            }
            const share = snapshot.data();
            const expiresAt = share.expiresAt?.toDate?.().getTime();
            const validLocation = share.ownerUid === contact.id &&
                share.sharedWithUid === user.uid &&
                Number.isFinite(share.latitude) && share.latitude >= -90 && share.latitude <= 90 &&
                Number.isFinite(share.longitude) && share.longitude >= -180 && share.longitude <= 180 &&
                Number.isFinite(expiresAt) && expiresAt > Date.now();
            onLocation({
                contactId: contact.id,
                contactName: getContactDisplayName(contact),
                location: validLocation ? {
                    latitude: share.latitude,
                    longitude: share.longitude,
                    accuracy: Number.isFinite(share.accuracy) ? share.accuracy : null,
                    expiresAt
                } : null
            });
        }, onError);
        unsubscribers.push(unsubscribe);
    }
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
}

async function updateSharedLocation(session, position) {
    if (session.stopped) return;
    const { latitude, longitude, accuracy } = position.coords;
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new Error("The browser returned invalid location coordinates.");
    }
    const shareRef = session.firebase.doc(
        session.firebase.db,
        "vaii_rooms",
        session.roomId,
        "locationShares",
        session.user.uid
    );
    await session.firebase.setDoc(shareRef, {
        ownerUid: session.user.uid,
        sharedWithUid: session.contact.id,
        latitude,
        longitude,
        accuracy: Number.isFinite(accuracy) ? accuracy : 0,
        expiresAt: new Date(session.expiresAt),
        updatedAt: session.firebase.serverTimestamp()
    });
}

export async function startContactLocationShare(contactId) {
    if (!navigator.geolocation?.watchPosition) {
        throw new Error("This browser does not support live location sharing.");
    }
    const { user, contact, firebase, roomId } = await getContactRoomContext(contactId);
    await stopContactLocationShare(contactId);
    await firebase.deleteDoc(firebase.doc(
        firebase.db,
        "vaii_rooms",
        roomId,
        "locationShares",
        user.uid
    ));
    const session = {
        user,
        contact,
        firebase,
        roomId,
        expiresAt: Date.now() + LOCATION_SHARE_DURATION_MS,
        stopped: false,
        watchId: null,
        expiryTimer: null,
        writeQueue: Promise.resolve()
    };
    activeLocationShares.set(contactId, session);

    session.expiryTimer = window.setTimeout(() => {
        stopContactLocationShare(contactId).catch(error => {
            console.error("Could not expire contact location sharing:", error);
        });
    }, LOCATION_SHARE_DURATION_MS);
    try {
        session.watchId = navigator.geolocation.watchPosition(
            position => {
                session.writeQueue = session.writeQueue
                    .then(() => updateSharedLocation(session, position))
                    .catch(error => {
                        setStatus(`Could not share your live location: ${error.message}`, true);
                        window.setTimeout(() => {
                            stopContactLocationShare(contactId).catch(stopError => {
                                console.error("Could not stop sharing after a location update failed:", stopError);
                            });
                        }, 0);
                    });
                setStatus(`Sharing your location with ${getContactDisplayName(contact)} for up to 15 minutes.`);
                updateLocationShareButton();
            },
            error => {
                const message = error.code === 1
                    ? "Location permission was denied. Your location was not shared."
                    : "Live location stopped because the browser could not determine your position.";
                setStatus(message, true);
                stopContactLocationShare(contactId).catch(stopError => {
                    console.error("Could not stop contact location sharing:", stopError);
                });
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
        );
    } catch (error) {
        activeLocationShares.delete(contactId);
        window.clearTimeout(session.expiryTimer);
        session.stopped = true;
        throw new Error(`Could not start live location: ${error.message}`);
    }
    setStatus(`Waiting for precise location to share with ${getContactDisplayName(contact)}…`);
    updateLocationShareButton();
    window.dispatchEvent(new CustomEvent("vaii-location-share-changed"));
}

export function getActiveContactLocationShares() {
    return [...activeLocationShares.values()].map(session => ({
        contactId: session.contact.id,
        contactName: getContactDisplayName(session.contact)
    }));
}

export async function stopContactLocationShare(contactId) {
    const session = activeLocationShares.get(contactId);
    if (!session) return;
    session.stopped = true;
    activeLocationShares.delete(contactId);
    if (session.expiryTimer !== null) window.clearTimeout(session.expiryTimer);
    if (session.watchId !== null) navigator.geolocation?.clearWatch(session.watchId);
    await session.writeQueue.catch(error => {
        console.error("A pending location update failed before sharing stopped:", error);
    });
    try {
        await session.firebase.deleteDoc(session.firebase.doc(
            session.firebase.db,
            "vaii_rooms",
            session.roomId,
            "locationShares",
            session.user.uid
        ));
    } catch (error) {
        setStatus(`Location sharing stopped on this device, but its last shared point could not be cleared: ${error.message}`, true);
        throw error;
    } finally {
        updateLocationShareButton();
        window.dispatchEvent(new CustomEvent("vaii-location-share-changed"));
    }
}

function updateLocationShareButton() {
    if (!elements?.stopLocationShare) return;
    const isSharing = activeLocationShares.has(activeContact?.id);
    elements.stopLocationShare.hidden = !isSharing;
    elements.stopLocationShare.disabled = !isSharing;
    elements.messages.querySelectorAll("[data-location-share-contact]").forEach(button => {
        const sharing = activeLocationShares.has(button.dataset.locationShareContact);
        button.textContent = sharing
            ? "Sharing location (15-minute limit)"
            : "Share my location for 15 minutes";
        button.disabled = sharing;
    });
}

async function startRoomDiscovery(user) {
    if (discoveredRoomsUid === user.uid && unsubscribeRoomDiscovery) return;

    unsubscribeRoomDiscovery?.();
    unsubscribeRoomDiscovery = null;
    discoveredRoomsUid = user.uid;

    const firebase = await getFirebaseModules();
    if (firebaseAuth?.currentUser?.uid !== user.uid || discoveredRoomsUid !== user.uid) return;

    const userRoomsQuery = firebase.query(
        firebase.collection(firebase.db, "vaii_rooms"),
        firebase.where("participants", "array-contains", user.uid)
    );
    unsubscribeRoomDiscovery = firebase.onSnapshot(userRoomsQuery, snapshot => {
        if (firebaseAuth?.currentUser?.uid !== user.uid || discoveredRoomsUid !== user.uid) return;

        try {
            void syncMessageNotificationListeners(snapshot.docs, user, firebase);
            const roomDataList = snapshot.docs.map(document => document.data());
            snapshot.docs.forEach(document => {
                if (document.data()?.endedAt) endedRoomIds.add(document.id);
                else endedRoomIds.delete(document.id);
            });
            const selectedRoomId = activeRoomId || (
                activeContact && activeContact.id !== user.uid && isValidUserId(activeContact.id)
                    ? buildChatRoomId(user.uid, activeContact.id)
                    : null
            );
            const selectedRoom = selectedRoomId && snapshot.docs.find(document => document.id === selectedRoomId);
            if (selectedRoom) {
                const selectedRoomEnded = Boolean(selectedRoom.data()?.endedAt);
                if (selectedRoomEnded) endedRoomIds.add(selectedRoomId);
                else endedRoomIds.delete(selectedRoomId);
                if (selectedRoomEnded && !activeRoomEnded) {
                    endActiveRoomLocally("This chat room has been ended.");
                }
            }
            const result = mergeDiscoveredRoomContacts(
                roomDataList,
                user.uid,
                readContacts()
            );
            const adoptedKeyPeers = adoptDiscoveredInviteKeys(roomDataList, user.uid);
            if (result.discovered.length) {
                saveContacts(result.contacts);
                renderContacts();
                if (activeContact) {
                    const refreshedActiveContact = result.contacts.find(contact => contact.id === activeContact.id);
                    if (refreshedActiveContact) {
                        activeContact = refreshedActiveContact;
                        elements.contactName.textContent = getContactDisplayName(activeContact);
                    }
                }
            }
            if (!activeContact && result.discovered.length) {
                activeContact = result.discovered[result.discovered.length - 1];
                if (overlay && !overlay.hidden) selectContact(activeContact);
            } else if (overlay && !overlay.hidden && adoptedKeyPeers.includes(activeContact?.id)) {
                selectContact(activeContact);
            }
        } catch (error) {
            setStatus(`Could not save discovered contacts: ${error.message}`, true);
        }
    }, error => {
        console.error("Chat room discovery listener failed:", error);
        setStatus(`Could not discover chats: ${error.message}`, true);
    });
}

function clearMessageNotificationListeners() {
    messageNotificationUnsubscribers.forEach(unsubscribe => unsubscribe());
    messageNotificationUnsubscribers.clear();
}

async function syncMessageNotificationListeners(roomDocuments, user, firebase) {
    const eligibleRooms = roomDocuments.filter(document => {
        const room = document.data();
        return Array.isArray(room?.participants) && room.participants.includes(user.uid) && !room.endedAt;
    });
    const activeRoomIds = new Set(eligibleRooms.map(document => document.id));
    messageNotificationUnsubscribers.forEach((unsubscribe, roomId) => {
        if (!activeRoomIds.has(roomId)) {
            unsubscribe();
            messageNotificationUnsubscribers.delete(roomId);
        }
    });

    eligibleRooms.forEach(document => {
        if (messageNotificationUnsubscribers.has(document.id)) return;
        const room = document.data();
        const contactId = room.participants.find(participantId => participantId !== user.uid);
        if (!contactId) return;
        const latestMessageQuery = firebase.query(
            firebase.collection(firebase.db, "vaii_rooms", document.id, "messages"),
            firebase.orderBy("createdAt", "desc"),
            firebase.limit(1)
        );
        let isInitialSnapshot = true;
        const unsubscribe = firebase.onSnapshot(latestMessageQuery, snapshot => {
            if (isInitialSnapshot) {
                isInitialSnapshot = false;
                return;
            }
            snapshot.docChanges().forEach(change => {
                if (change.type !== "added") return;
                const message = change.doc.data();
                if (message.senderId === user.uid) return;
                const contact = readContacts().find(savedContact => savedContact.id === contactId);
                const senderName = message.senderName || room.names?.[contactId] || contact?.name || "your contact";
                onChatNotification({
                    title: "New Contact Chat message",
                    body: `New encrypted message from ${senderName}.`,
                    tag: `vaii-chat-${document.id}-${change.doc.id}`
                });
            });
        }, error => console.error("Contact Chat notification listener failed:", error));
        messageNotificationUnsubscribers.set(document.id, unsubscribe);
    });
}

function renderContacts() {
    if (!elements) return;
    let contacts;
    try {
        contacts = readContacts();
    } catch (error) {
        setStatus(`Could not load saved contacts: ${error.message}`, true);
        return;
    }
    elements.contacts.replaceChildren();

    if (contacts.length === 0) {
        const empty = document.createElement("p");
        empty.className = "vaii-chat-empty";
        empty.textContent = "No contacts yet. Add a user ID or share your invite link.";
        elements.contacts.append(empty);
        return;
    }

    contacts.forEach(contact => {
        const button = document.createElement("button");
        button.className = "vaii-chat-contact";
        button.type = "button";
        button.dataset.contactId = contact.id;
        button.setAttribute("aria-current", String(activeContact?.id === contact.id));

        const name = document.createElement("strong");
        name.textContent = contact.name || contact.id;
        const id = document.createElement("span");
        id.textContent = contact.id;
        button.append(name, id);
        button.addEventListener("click", () => selectContact(contact));
        elements.contacts.append(button);
    });
}

function clearRenderedMessages() {
    mediaImageObserver?.disconnect();
    mediaImageObserver = null;
    elements.messages.replaceChildren();
}

function releaseChatMediaUrls() {
    chatMediaObjectUrls.forEach(imagePromise => {
        imagePromise.then(url => URL.revokeObjectURL(url), () => {});
    });
    chatMediaObjectUrls.clear();
}

function renderMessages(messages) {
    clearRenderedMessages();
    if (typeof IntersectionObserver === "function") {
        mediaImageObserver = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                mediaImageObserver?.unobserve(entry.target);
                entry.target.loadMediaImage?.();
            });
        }, { root: elements.messages, rootMargin: "400px" });
    }
    if (messages.length === 0) {
        const empty = document.createElement("p");
        empty.className = "vaii-chat-empty";
        empty.textContent = "No messages yet. Say hello!";
        elements.messages.append(empty);
    } else {
        const userId = firebaseAuth?.currentUser?.uid;
        messages.forEach(message => {
            const item = document.createElement("article");
            item.className = `vaii-chat-message${message.senderId === userId ? " vaii-chat-message-own" : ""}`;

            const heading = document.createElement("div");
            heading.className = "vaii-chat-message-heading";
            const sender = document.createElement("strong");
            sender.textContent = message.senderName || message.senderId || "Unknown";
            const time = document.createElement("time");
            if (message.createdAt?.toDate) {
                time.dateTime = message.createdAt.toDate().toISOString();
                time.textContent = message.createdAt.toDate().toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                });
            } else {
                time.textContent = "Sending…";
            }
            heading.append(sender, time);

            item.append(heading);
            const content = message.content || { type: "text", text: message.text };
            if (content.type === "image" || content.type === "mediaImage") {
                const image = document.createElement("img");
                image.className = "vaii-chat-image";
                image.alt = content.name || "Shared image";
                image.loading = "lazy";
                if (content.type === "image") {
                    image.src = `data:${content.mimeType};base64,${content.data}`;
                } else {
                    image.loadMediaImage = async () => {
                        try {
                            const loaded = await loadChatMediaImage(
                                message,
                                content,
                                activeRoomKey,
                                activeRoomId
                            );
                            if (image.isConnected) image.src = loaded.objectUrl;
                        } catch (error) {
                            image.alt = "Could not load encrypted image";
                            image.title = error.message;
                            if (image.isConnected) setStatus(`Could not load image: ${error.message}`, true);
                        }
                    };
                    if (mediaImageObserver) mediaImageObserver.observe(image);
                    else image.loadMediaImage();
                }
                item.append(image);
                if (content.caption) {
                    const caption = document.createElement("p");
                    caption.textContent = content.caption;
                    item.append(caption);
                }
            } else if (content.text) {
                const text = document.createElement("p");
                text.textContent = content.text;
                item.append(text);
            } else if (content.type === "locationShareRequest") {
                const request = document.createElement("p");
                request.textContent = message.senderId === userId
                    ? "VAII Maps location-sharing request sent. Your contact must explicitly accept before any location is shared."
                    : `${message.senderName || "Your contact"} is requesting to see your live location in VAII Maps. Sharing is optional, visible only to this contact, and automatically expires after 15 minutes.`;
                item.append(request);
                if (message.senderId !== userId) {
                    const shareButton = document.createElement("button");
                    shareButton.type = "button";
                    shareButton.className = "vaii-chat-button";
                    shareButton.dataset.locationShareContact = message.senderId;
                    shareButton.textContent = activeLocationShares.has(message.senderId)
                        ? "Sharing location (15-minute limit)"
                        : "Share my location for 15 minutes";
                    shareButton.disabled = activeLocationShares.has(message.senderId);
                    shareButton.addEventListener("click", async () => {
                        if (!window.confirm(
                            `Share your precise live location with ${message.senderName || "this contact"} for up to 15 minutes? It will be temporarily stored in VAII Firebase and visible only to this contact until you stop sharing or it expires.`
                        )) return;
                        shareButton.disabled = true;
                        try {
                            await startContactLocationShare(message.senderId);
                        } catch (error) {
                            shareButton.disabled = false;
                            setStatus(`Could not start location sharing: ${error.message}`, true);
                        }
                    });
                    item.append(shareButton);
                }
            }
            elements.messages.append(item);
        });
    }

    elements.messages.scrollTop = elements.messages.scrollHeight;
    updateLocationShareButton();
}

function clearSelectedImage() {
    selectedImageFile = null;
    elements.imageInput.value = "";
    elements.imageName.textContent = "";
    elements.imageName.hidden = true;
}

function closeContactChat() {
    if (!overlay || overlay.hidden) return;
    clearAutoRecallTimer();
    autoRecallAttempts = 0;
    if (activeCall) endCall(activeCall, true, true).catch(error => console.error("Could not end call:", error));
    unsubscribeRoomCall?.();
    unsubscribeRoomCall = null;
    unsubscribeActiveRoom?.();
    unsubscribeActiveRoom = null;
    clearIncomingCall();
    if (unsubscribeMessages) {
        unsubscribeMessages();
        unsubscribeMessages = null;
    }
    activeRoomKey = null;
    activeRoomKeyContactId = null;
    activeRoomId = null;
    messageSnapshotSequence++;
    clearSelectedImage();
    releaseChatMediaUrls();
    clearRenderedMessages();
    elements.encryptionNotice.hidden = true;
    elements.stopLocationShare.hidden = true;
    overlay.hidden = true;

    if (returnFocusToTerminal) {
        requestAnimationFrame(() => {
            const terminal = document.getElementById("vaii-terminal-overlay");
            const terminalInput = document.getElementById("terminal-cli-input");
            if (terminal && terminal.style.display !== "none" && terminalInput) {
                terminalInput.focus();
            }
        });
    } else if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
    }
    returnFocusToTerminal = false;
}

function endActiveRoomLocally(message) {
    activeRoomEnded = true;
    clearAutoRecallTimer();
    autoRecallAttempts = 0;
    if (activeRoomId) endedRoomIds.add(activeRoomId);
    if (activeCall) finishCallLocally(activeCall);
    unsubscribeRoomCall?.();
    unsubscribeRoomCall = null;
    unsubscribeActiveRoom?.();
    unsubscribeActiveRoom = null;
    clearIncomingCall();
    if (unsubscribeMessages) {
        unsubscribeMessages();
        unsubscribeMessages = null;
    }
    activeRoomKey = null;
    activeRoomKeyContactId = null;
    activeRoomId = null;
    releaseChatMediaUrls();
    messageSnapshotSequence++;
    elements.encryptionNotice.hidden = true;
    clearRenderedMessages();
    elements.composer.disabled = true;
    elements.imageInput.disabled = true;
    elements.imageButton.disabled = true;
    elements.send.disabled = true;
    elements.endRoom.disabled = false;
    elements.endRoom.textContent = "Restart Room";
    elements.voiceCall.disabled = true;
    elements.videoCall.disabled = true;
    setStatus(`${message} Use Restart Room to continue this chat.`);
}

async function endActiveChatRoom() {
    if (!activeContact || elements.endRoom.disabled) return;
    if (elements.endRoom.textContent === "Restart Room") {
        await restartActiveChatRoom();
        return;
    }
    if (!activeRoomId) return;
    const roomId = activeRoomId;
    const contact = activeContact;
    if (!window.confirm("End this chat room for both participants? This cannot be undone. Existing encrypted messages will remain stored.")) {
        return;
    }

    elements.endRoom.disabled = true;
    setStatus("Ending chat room…");
    try {
        const user = await getAuthenticatedUser();
        if (buildChatRoomId(user.uid, contact.id) !== roomId) {
            throw new Error("The active account or chat room changed. Select the room again before ending it.");
        }
        const firebase = await getFirebaseModules();
        if (activeRoomId !== roomId) return;
        if (activeCall) await endCall(activeCall, true, true);
        await endChatRoom(firebase, user.uid, contact.id);
        if (activeRoomId === roomId) {
            endActiveRoomLocally("This chat room has been ended.");
        }
    } catch (error) {
        if (activeRoomId === roomId) {
            elements.endRoom.disabled = false;
            setStatus(`Could not end chat room: ${error.message}`, true);
        } else {
            console.error("Could not end chat room:", error);
        }
    }
}

export async function ensureChatRoom(firebase, myUid, targetUid, displayNames = {}, inviteId) {
    const roomId = buildChatRoomId(myUid, targetUid);
    if (!isValidInviteId(inviteId)) {
        throw new Error("A valid invite ID is required to create an encrypted chat room.");
    }
    const roomRef = firebase.doc(firebase.db, "vaii_rooms", roomId);
    const participants = [myUid, targetUid].sort();
    const validateExistingRoom = snapshot => {
        if (!snapshot.exists()) return false;
        const roomData = snapshot.data();
        if (!hasExpectedRoomParticipants(roomData.participants, myUid, targetUid)) {
            throw new Error("This room already exists with a different participant list; access was not granted.");
        }
        if (roomData.endedAt) {
            throw new Error("This chat room has ended and cannot be reopened.");
        }
        if (roomData.keyId !== inviteId) {
            throw new Error("This room uses a different encryption invite. Use the original invite link.");
        }
        return true;
    };

    let existingRoom;
    try {
        existingRoom = await firebase.getDoc(roomRef);
    } catch {
        // Rules may deny reads of a missing room; try the create-only write next.
    }
    if (existingRoom && validateExistingRoom(existingRoom)) return { roomId, participants };

    try {
        await firebase.setDoc(roomRef, {
            participants,
            participantNames: {
                [myUid]: getValidDisplayName(displayNames[myUid]),
                [targetUid]: getValidDisplayName(displayNames[targetUid])
            },
            keyId: inviteId,
            createdAt: firebase.serverTimestamp()
        });
        return { roomId, participants };
    } catch (createError) {
        let roomSnapshot;
        try {
            roomSnapshot = await firebase.getDoc(roomRef);
        } catch {
            throw createError;
        }
        if (validateExistingRoom(roomSnapshot)) return { roomId, participants };
        throw createError;
    }
}

async function restartActiveChatRoom() {
    if (!activeContact || elements.endRoom.disabled) return;
    const contact = activeContact;
    elements.endRoom.disabled = true;
    setStatus("Restarting chat room…");
    try {
        const user = await getAuthenticatedUser();
        const firebase = await getFirebaseModules();
        const inviteMaterial = activeInviteMaterial || getContactInviteKey(contact.id);
        if (!inviteMaterial) {
            throw new Error("No shared encryption key is available. Open a secure invite link to restart this chat.");
        }
        await restartChatRoom(firebase, user.uid, contact.id, inviteMaterial.inviteId);
        persistIncomingInvite(contact.id, inviteMaterial.inviteId, inviteMaterial.secret, true);
        if (activeContact?.id === contact.id) {
            await selectContact(contact, inviteMaterial);
        }
    } catch (error) {
        if (activeContact?.id === contact.id) {
            elements.endRoom.disabled = false;
            elements.endRoom.textContent = "Restart Room";
            setStatus(`Could not restart chat room: ${error.message}`, true);
        }
    }
}

export async function endChatRoom(firebase, myUid, targetUid) {
    const roomId = buildChatRoomId(myUid, targetUid);
    const roomRef = firebase.doc(firebase.db, "vaii_rooms", roomId);
    const roomSnapshot = await firebase.getDoc(roomRef);
    if (!roomSnapshot.exists()) {
        throw new Error("This chat room no longer exists.");
    }
    const roomData = roomSnapshot.data();
    if (!hasExpectedRoomParticipants(roomData.participants, myUid, targetUid)) {
        throw new Error("This room has a different participant list; it cannot be ended.");
    }
    if (roomData.endedAt) return;
    await firebase.updateDoc(roomRef, {
        endedAt: firebase.serverTimestamp(),
        endedBy: myUid
    });
}

export async function restartChatRoom(firebase, myUid, targetUid, inviteId) {
    const roomId = buildChatRoomId(myUid, targetUid);
    const roomRef = firebase.doc(firebase.db, "vaii_rooms", roomId);
    const roomSnapshot = await firebase.getDoc(roomRef);
    if (!roomSnapshot.exists()) {
        throw new Error("This chat room no longer exists.");
    }
    const roomData = roomSnapshot.data();
    if (!hasExpectedRoomParticipants(roomData.participants, myUid, targetUid)) {
        throw new Error("This room has a different participant list; it cannot be restarted.");
    }
    if (!roomData.endedAt) {
        throw new Error("This chat room is already active.");
    }
    if (inviteId !== undefined && !isValidInviteId(inviteId)) {
        throw new Error("A valid invite ID is required to restart an encrypted chat room.");
    }
    const restartUpdate = {
        endedAt: firebase.deleteField(),
        endedBy: firebase.deleteField()
    };
    if (inviteId && roomData.keyId !== inviteId) restartUpdate.keyId = inviteId;
    await firebase.updateDoc(roomRef, restartUpdate);
}

function getValidDisplayName(name) {
    return typeof name === "string" && name.trim()
        ? name.trim().slice(0, 30)
        : "";
}

async function selectContact(contact, inviteOverride = null) {
    clearAutoRecallTimer();
    autoRecallAttempts = 0;
    if (activeCall) endCall(activeCall, true, true).catch(error => console.error("Could not end call:", error));
    unsubscribeRoomCall?.();
    unsubscribeRoomCall = null;
    unsubscribeActiveRoom?.();
    unsubscribeActiveRoom = null;
    clearIncomingCall();
    if (unsubscribeMessages) {
        unsubscribeMessages();
        unsubscribeMessages = null;
    }

    activeRoomKey = null;
    activeRoomKeyContactId = null;
    activeRoomId = null;
    activeRoomEnded = false;
    releaseChatMediaUrls();
    elements.endRoom.disabled = true;
    elements.endRoom.textContent = "End Room";
    messageSnapshotSequence++;
    activeContact = contact;
    activeInviteMaterial = inviteOverride && isValidInviteMaterial(inviteOverride.inviteId, inviteOverride.secret)
        ? inviteOverride
        : null;
    clearSelectedImage();
    elements.contactName.textContent = getContactDisplayName(contact);
    elements.contactId.textContent = contact.id;
    elements.encryptionNotice.hidden = true;
    clearRenderedMessages();
    elements.composer.disabled = true;
    elements.imageInput.disabled = true;
    elements.imageButton.disabled = true;
    elements.send.disabled = true;
    elements.voiceCall.disabled = true;
    elements.videoCall.disabled = true;
    renderContacts();
    updateLocationShareButton();
    setStatus("Establishing encrypted connection…");

    let authenticatedUid = null;
    try {
        const user = await getAuthenticatedUser();
        authenticatedUid = user.uid;
        if (overlay.hidden || activeContact?.id !== contact.id) return;
        if (user.uid === contact.id) {
            throw new Error("You cannot start a chat with your own Firebase UID.");
        }
        activeRoomEnded = endedRoomIds.has(buildChatRoomId(user.uid, contact.id));

        const inviteKey = activeInviteMaterial || getContactInviteKey(contact.id);
        if (!inviteKey) {
            throw new Error("No shared encryption key is available. Ask this contact to send you a secure invite link.");
        }
        const roomKey = await deriveChatRoomKey(inviteKey.secret, user.uid, contact.id);
        if (overlay.hidden || activeContact?.id !== contact.id) return;

        const firebase = await getFirebaseModules();
        if (overlay.hidden || activeContact?.id !== contact.id) return;

        const { roomId } = await ensureChatRoom(firebase, user.uid, contact.id, {
            [user.uid]: getDisplayName(),
            [contact.id]: contact.name
        }, inviteKey.inviteId);
        if (overlay.hidden || activeContact?.id !== contact.id) return;
        activeRoomEnded = false;
        endedRoomIds.delete(roomId);
        activeRoomKey = roomKey;
        activeRoomKeyContactId = contact.id;
        activeRoomId = roomId;
        elements.endRoom.textContent = "End Room";
        elements.encryptionNotice.hidden = false;
        elements.composer.disabled = false;
        elements.imageInput.disabled = false;
        elements.imageButton.disabled = false;
        elements.send.disabled = false;
        elements.endRoom.disabled = false;
        elements.voiceCall.disabled = false;
        elements.videoCall.disabled = false;
        unsubscribeActiveRoom = firebase.onSnapshot(
            firebase.doc(firebase.db, "vaii_rooms", roomId),
            snapshot => {
                if (activeRoomId !== roomId || !snapshot.exists() || !snapshot.data().endedAt) return;
                if (activeCall) finishCallLocally(activeCall);
                endActiveRoomLocally("This chat room has ended.");
            },
            error => {
                if (activeRoomId === roomId) setStatus(`Could not monitor chat room state: ${error.message}`, true);
            }
        );
        subscribeToRoomCall(firebase, user, contact, roomId);
        const messagesQuery = firebase.query(
            firebase.collection(firebase.db, "vaii_rooms", roomId, "messages"),
            firebase.orderBy("createdAt", "asc"),
            firebase.limit(50)
        );
        unsubscribeMessages = firebase.onSnapshot(messagesQuery, snapshot => {
            if (!overlay.hidden && !activeRoomEnded && activeContact?.id === contact.id) {
                const sequence = ++messageSnapshotSequence;
                const currentKey = activeRoomKey;
                const encryptedMessages = snapshot.docs.map(document => document.data());
                Promise.all(encryptedMessages.map(async message => {
                    try {
                        const content = parseChatMessageContent(
                            await decryptChatMessage(message.ciphertext, message.iv, currentKey)
                        );
                        return { ...message, content };
                    } catch {
                        return { ...message, content: { type: "text", text: "[Decryption error]" } };
                    }
                })).then(messages => {
                    if (overlay.hidden ||
                        activeRoomEnded ||
                        activeContact?.id !== contact.id ||
                        activeRoomKey !== currentKey ||
                        messageSnapshotSequence !== sequence) {
                        return;
                    }
                    renderMessages(messages);
                    const latestPeerMessage = [...encryptedMessages].reverse()
                        .find(message => message.senderId === contact.id && message.senderName);
                    if (latestPeerMessage?.senderName) {
                        const contacts = readContacts();
                        const updatedContacts = mergeMessageDisplayName(
                            contacts,
                            contact.id,
                            latestPeerMessage.senderId,
                            latestPeerMessage.senderName
                        );
                        const updatedContact = updatedContacts.find(saved => saved.id === contact.id);
                        if (updatedContact) {
                            const savedContact = contacts.find(saved => saved.id === contact.id);
                            if (updatedContact.name !== savedContact?.name) {
                                saveContacts(updatedContacts);
                                renderContacts();
                            }
                            contact.name = updatedContact.name;
                            if (activeContact?.id === contact.id) {
                                activeContact = { ...activeContact, name: updatedContact.name };
                                elements.contactName.textContent = getContactDisplayName(activeContact);
                            }
                        }
                    }
                    setStatus("Connected");
                }).catch(error => {
                    if (!activeRoomEnded && activeContact?.id === contact.id) {
                        setStatus(`Could not decrypt messages: ${error.message}`, true);
                    }
                });
            }
        }, error => {
            if (!activeRoomEnded && activeContact?.id === contact.id) {
                setStatus(`Could not load messages: ${error.message}`, true);
            }
        });
    } catch (error) {
        if (overlay.hidden || activeContact?.id !== contact.id) return;
        if (error.message === "This chat room has ended and cannot be reopened.") {
            if (authenticatedUid) endedRoomIds.add(buildChatRoomId(authenticatedUid, contact.id));
            activeRoomEnded = true;
            elements.endRoom.textContent = "Restart Room";
            elements.endRoom.disabled = false;
            setStatus("This chat room has been ended. Use Restart Room to continue this chat.");
            return;
        }
        if (activeRoomEnded) {
            elements.endRoom.textContent = "Restart Room";
            elements.endRoom.disabled = false;
            setStatus("This chat room has been ended. Use Restart Room to continue this chat.");
            return;
        }
        if (error.message === "This room uses a different encryption invite. Use the original invite link." && authenticatedUid) {
            activeRoomId = buildChatRoomId(authenticatedUid, contact.id);
            elements.endRoom.textContent = "End Room";
            elements.endRoom.disabled = false;
            setStatus("Could not connect with this invite. Use End Room to close the room for both participants, or open the original invite link.", true);
            return;
        }
        setStatus(`Could not connect to Firestore: ${error.message}`, true);
    }
}

function addContact(userId, name = "") {
    const normalizedId = normalizeChatUserId(userId);
    if (!isValidUserId(normalizedId)) {
        setStatus("Enter a valid Firebase UID (up to 128 characters, without /).", true);
        return null;
    }

    const contacts = readContacts();
    const existing = contacts.find(contact => contact.id === normalizedId);
    const contact = {
        id: normalizedId,
        name: name.trim().slice(0, 30) || existing?.name || normalizedId
    };
    if (existing) {
        Object.assign(existing, contact);
    } else {
        contacts.push(contact);
    }
    saveContacts(contacts);
    renderContacts();
    return contact;
}

async function sendMessage() {
    const text = elements.composer.value.trim();
    const image = selectedImageFile;
    if (!text && !image) return;
    if (!image && ["exit", "/exit", "quit", "/quit"].includes(text.toLowerCase())) {
        closeContactChat();
        return;
    }
    if (text.length > 500 || !activeContact) return;

    const contact = activeContact;
    const key = activeRoomKeyContactId === contact.id ? activeRoomKey : null;
    let inviteKey;
    try {
        inviteKey = getContactInviteKey(contact.id);
    } catch (error) {
        setStatus(`Could not load chat encryption key: ${error.message}`, true);
        return;
    }
    if (!key || !inviteKey) {
        setStatus("This chat is not encrypted yet. Get a secure invite link from your contact.", true);
        return;
    }
    elements.send.disabled = true;
    elements.voiceCall.disabled = true;
    elements.videoCall.disabled = true;
    elements.imageInput.disabled = true;
    elements.imageButton.disabled = true;
    setStatus(image ? "Sending image…" : "Sending…");
    try {
        const user = await getAuthenticatedUser();
        if (user.uid === contact.id) {
            throw new Error("You cannot send a message to your own Firebase UID.");
        }
        const firebase = await getFirebaseModules();
        const { roomId } = await ensureChatRoom(firebase, user.uid, contact.id, {
            [user.uid]: getDisplayName(),
            [contact.id]: contact.name
        }, inviteKey.inviteId);
        let encrypted;
        let media = null;
        if (image) {
            encrypted = await encryptChatImage(image, text, key);
            const objectKey = await uploadChatMedia(encrypted.mediaBytes, roomId, user.uid);
            media = { objectKey, iv: encrypted.mediaIv };
        } else {
            encrypted = await encryptChatMessage(text, key);
        }
        const message = createChatMessage(
            user.uid,
            getDisplayName(),
            encrypted.ciphertext,
            encrypted.iv,
            firebase.serverTimestamp(),
            media
        );
        await firebase.addDoc(
            firebase.collection(firebase.db, "vaii_rooms", roomId, "messages"),
            message
        );
        elements.composer.value = "";
        clearSelectedImage();
        if (!overlay.hidden && activeContact?.id === contact.id) {
            setStatus("Connected");
            elements.composer.focus();
        }
    } catch (error) {
        setStatus(`Could not send message: ${error.message}`, true);
    } finally {
        const chatUnavailable = !activeContact || activeRoomKeyContactId !== activeContact.id || activeRoomEnded;
        elements.send.disabled = chatUnavailable;
        elements.imageInput.disabled = chatUnavailable;
        elements.imageButton.disabled = chatUnavailable;
        const callsLocked = chatUnavailable || !activeRoomId || Boolean(activeCall) || Boolean(incomingCall) || callSetupInProgress;
        elements.voiceCall.disabled = callsLocked;
        elements.videoCall.disabled = callsLocked;
    }
}

function createChatOverlay() {
    const style = document.createElement("style");
    style.textContent = `
        #vaii-contact-chat-overlay[hidden] { display: none !important; }
        #vaii-contact-chat-overlay {
            position: fixed; inset: 0; z-index: 100001; display: flex;
            background: #0d1117; color: #c9d1d9; font: 14px system-ui, sans-serif;
        }
        #vaii-contact-chat-overlay * { box-sizing: border-box; }
        #vaii-contact-chat-overlay button,
        #vaii-contact-chat-overlay input {
            font: inherit;
        }
        #vaii-contact-chat-overlay button {
            color: inherit; cursor: pointer;
        }
        .vaii-chat-sidebar {
            width: min(320px, 34vw); min-width: 250px; padding: 20px;
            background: #161b22; border-right: 1px solid #30363d;
            display: flex; flex-direction: column; gap: 18px;
        }
        .vaii-chat-profile { border-bottom: 1px solid #30363d; padding-bottom: 16px; }
        .vaii-chat-profile-label, .vaii-chat-label {
            display: block; color: #8b949e; font-size: 12px; margin-bottom: 7px;
        }
        .vaii-chat-profile-name { color: #7ee787; font-weight: 700; }
        .vaii-chat-rename-row, .vaii-chat-add-row, .vaii-chat-composer {
            display: flex; gap: 8px;
        }
        .vaii-chat-rename-row[hidden] { display: none; }
        .vaii-chat-rename-row input, .vaii-chat-add-row input, .vaii-chat-composer input {
            min-width: 0; flex: 1; color: #f0f6fc; background: #0d1117;
            border: 1px solid #30363d; border-radius: 6px; padding: 10px 11px;
        }
        .vaii-chat-button {
            background: #21262d; border: 1px solid #30363d; border-radius: 6px;
            padding: 9px 12px;
        }
        .vaii-chat-button:hover { border-color: #58a6ff; }
        .vaii-chat-invite { width: 100%; color: #0d1117 !important; background: #7ee787; font-weight: 700; }
        .vaii-chat-contacts { min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
        .vaii-chat-contact {
            display: flex; flex-direction: column; gap: 4px; text-align: left;
            background: transparent; border: 1px solid transparent; border-radius: 7px; padding: 10px;
        }
        .vaii-chat-contact[aria-current="true"] { background: #21262d; border-color: #30363d; }
        .vaii-chat-contact strong { color: #f0f6fc; }
        .vaii-chat-contact span { color: #8b949e; font-size: 11px; overflow-wrap: anywhere; }
        .vaii-chat-main { min-width: 0; min-height: 0; flex: 1; display: flex; flex-direction: column; }
        .vaii-chat-header {
            min-height: 76px; padding: 15px 22px; border-bottom: 1px solid #30363d;
            display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
        }
        .vaii-chat-contact-heading { min-width: 0; }
        .vaii-chat-contact-heading strong { display: block; color: #f0f6fc; font-size: 16px; }
        .vaii-chat-contact-heading span { color: #8b949e; overflow-wrap: anywhere; font-size: 12px; }
        .vaii-chat-close { font-size: 21px; line-height: 1; padding: 8px 11px; }
        .vaii-chat-end-room { color: #ff7b72 !important; }
        .vaii-chat-call-actions, .vaii-chat-incoming {
            display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
        }
        .vaii-chat-call-panel {
            display: flex; flex-direction: column; align-items: center; gap: 8px;
            padding: 10px 20px; border-bottom: 1px solid #30363d; background: #101820;
            max-height: 45vh; overflow-y: auto; -webkit-overflow-scrolling: touch;
            flex-shrink: 0;
        }
        .vaii-chat-call-controls {
            display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px;
            width: 100%;
        }
        .vaii-chat-videos {
            display: flex; align-items: center; justify-content: center; gap: 10px;
            width: 100%; flex-wrap: wrap;
        }
        .vaii-chat-videos video {
            width: min(38vw, 320px); max-height: 220px; background: #000;
            border-radius: 8px; object-fit: cover;
        }
        .vaii-chat-videos[hidden],
        .vaii-chat-call-panel video[hidden],
        .vaii-chat-call-panel audio[hidden],
        .vaii-chat-call-panel button[hidden] { display: none; }
        .vaii-chat-call-panel[hidden], .vaii-chat-incoming[hidden] { display: none; }
        .vaii-chat-incoming {
            justify-content: space-between; padding: 8px 20px; color: #f0f6fc;
            background: #172a1e; border-bottom: 1px solid #245b37;
        }
        .vaii-chat-call-actions button:disabled { opacity: .55; cursor: not-allowed; }
        .vaii-chat-status { padding: 7px 22px 0; color: #8b949e; font-size: 12px; min-height: 24px; }
        .vaii-chat-status[data-error="true"] { color: #ff7b72; }
        .vaii-chat-encryption-notice {
            flex: 0 0 auto; margin: 10px 20px 0; padding: 8px 12px;
            color: #a9d6b2; background: #12251b; border: 1px solid #245b37;
            border-radius: 7px; font-size: 12px; line-height: 1.4;
        }
        .vaii-chat-messages {
            flex: 1 1 0%; min-height: 0; overflow-y: auto !important;
            overscroll-behavior: contain; -webkit-overflow-scrolling: touch; padding: 20px;
            display: flex; flex-direction: column; align-items: flex-start; gap: 12px;
        }
        .vaii-chat-message {
            max-width: min(75%, 680px); padding: 10px 13px; border: 1px solid #30363d;
            border-radius: 10px 10px 10px 3px; background: #161b22; overflow-wrap: anywhere;
        }
        .vaii-chat-message-own { align-self: flex-end; background: #12251b; border-color: #245b37; border-radius: 10px 10px 3px 10px; }
        .vaii-chat-message-heading { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
        .vaii-chat-message-heading strong { color: #7ee787; font-size: 12px; white-space: nowrap; }
        .vaii-chat-message-heading time { color: #8b949e; font-size: 10px; white-space: nowrap; margin-left: auto; }
        .vaii-chat-message p { white-space: pre-wrap; margin: 6px 0 0; }
        .vaii-chat-image { display: block; max-width: 100%; max-height: 480px; object-fit: contain; margin-top: 6px; border-radius: 6px; }
        .vaii-chat-empty { margin: auto; color: #8b949e; text-align: center; padding: 12px; }
        .vaii-chat-composer { display: flex; align-items: center; gap: 8px; padding: 14px 20px 20px; border-top: 1px solid #30363d; }
        .vaii-chat-composer input:disabled, .vaii-chat-composer button:disabled { opacity: .55; }
        .vaii-chat-image-input { display: none; }
        .vaii-chat-image-name { min-width: 0; color: #8b949e; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .vaii-chat-composer #vaii-chat-message-input { min-width: 0; flex: 1; }
        @media (max-width: 680px) {
            .vaii-chat-sidebar { width: 40%; min-width: 145px; padding: 12px; gap: 14px; }
            .vaii-chat-main { min-width: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; }
            .vaii-chat-header { padding: 8px 10px; min-height: auto; gap: 6px; }
            .vaii-chat-header .vaii-chat-button { padding: 6px 8px; font-size: 12px; }
            .vaii-chat-status { padding: 4px 10px 0; min-height: 18px; }
            .vaii-chat-encryption-notice { margin: 6px 10px 0; padding: 6px 8px; }
            .vaii-chat-messages { flex: 1 0 180px; padding: 10px; }
            .vaii-chat-composer { padding: 8px 10px 10px; }
            .vaii-chat-add-row { flex-direction: column; }
            .vaii-chat-message { max-width: 100%; padding: 8px 9px; }
            .vaii-chat-message-heading strong { font-size: 11px; }
            .vaii-chat-call-panel {
                padding: 8px 10px;
                max-height: none;
                overflow: visible;
                flex-shrink: 0;
            }
            .vaii-chat-videos {
                display: grid;
                grid-template-columns: 1fr;
                gap: 8px;
            }
            .vaii-chat-videos video {
                width: 100%;
                max-width: 100%;
                height: auto;
                max-height: 24vh;
                aspect-ratio: 4 / 3;
                object-fit: cover;
            }
        }
    `;
    document.head.append(style);

    overlay = document.createElement("section");
    overlay.id = "vaii-contact-chat-overlay";
    overlay.hidden = true;
    overlay.setAttribute("aria-label", "VAII contact chat");
    overlay.innerHTML = `
        <aside class="vaii-chat-sidebar">
            <div class="vaii-chat-profile">
                <span class="vaii-chat-profile-label">YOUR VAII PROFILE</span>
                <div class="vaii-chat-rename-row">
                    <strong class="vaii-chat-profile-name" id="vaii-chat-username"></strong>
                    <button class="vaii-chat-button" id="vaii-chat-rename" type="button">Rename</button>
                </div>
                <div class="vaii-chat-rename-row" id="vaii-chat-rename-controls" hidden>
                    <input id="vaii-chat-rename-input" maxlength="30" aria-label="Display name">
                    <button class="vaii-chat-button" id="vaii-chat-rename-save" type="button">Save</button>
                    <button class="vaii-chat-button" id="vaii-chat-rename-cancel" type="button">Cancel</button>
                </div>
            </div>
            <button class="vaii-chat-button vaii-chat-invite" id="vaii-chat-invite" type="button">Copy My Invite Link</button>
            <div>
                <label class="vaii-chat-label" for="vaii-chat-add-input">ADD CONTACT BY FIREBASE UID</label>
                <div class="vaii-chat-add-row">
                    <input id="vaii-chat-add-input" placeholder="Firebase Auth UID" autocomplete="off">
                    <button class="vaii-chat-button" id="vaii-chat-add" type="button">Add</button>
                </div>
            </div>
            <div class="vaii-chat-contacts" id="vaii-chat-contacts" aria-label="Contacts"></div>
        </aside>
        <main class="vaii-chat-main">
            <header class="vaii-chat-header">
                <div class="vaii-chat-contact-heading">
                    <strong id="vaii-chat-contact-name">Select a contact</strong>
                    <span id="vaii-chat-contact-id"></span>
                </div>
                <button class="vaii-chat-button" id="vaii-chat-stop-location-share" type="button" hidden>Stop sharing location</button>
                <div class="vaii-chat-call-actions" aria-label="Call actions">
                    <button class="vaii-chat-button" id="vaii-chat-voice-call" type="button" disabled>Voice call</button>
                    <button class="vaii-chat-button" id="vaii-chat-video-call" type="button" disabled>Video call</button>
                    <button class="vaii-chat-button vaii-chat-end-room" id="vaii-chat-hangup-call" type="button" disabled>Hang up</button>
                </div>
                <button class="vaii-chat-button vaii-chat-end-room" id="vaii-chat-end-room" type="button" disabled>End Room</button>
                <button class="vaii-chat-button vaii-chat-close" id="vaii-chat-close" type="button" aria-label="Close chat">✕</button>
            </header>
            <div class="vaii-chat-status" id="vaii-chat-status" role="status" aria-live="polite"></div>
            <div class="vaii-chat-incoming" id="vaii-chat-incoming" hidden>
                <span id="vaii-chat-incoming-label"></span>
                <div>
                    <button class="vaii-chat-button" id="vaii-chat-accept-call" type="button" disabled>Accept</button>
                    <button class="vaii-chat-button vaii-chat-end-room" id="vaii-chat-reject-call" type="button" disabled>Decline</button>
                </div>
            </div>
            <section class="vaii-chat-call-panel" id="vaii-chat-call-panel" aria-label="Active call" hidden>
                <div class="vaii-chat-call-controls">
                    <strong id="vaii-chat-call-label"></strong>
                    <button class="vaii-chat-button" id="vaii-chat-flip-camera" type="button" hidden disabled>Flip Camera</button>
                </div>
                <div class="vaii-chat-videos" id="vaii-chat-videos" hidden>
                    <video id="vaii-chat-local-video" autoplay muted playsinline aria-label="Your camera"></video>
                    <video id="vaii-chat-remote-video" autoplay playsinline aria-label="Contact camera"></video>
                </div>
                <audio id="vaii-chat-call-audio" autoplay></audio>
            </section>
            <div class="vaii-chat-encryption-notice" id="vaii-chat-encryption-notice" hidden>
                🔒 Messages in this chat are end-to-end encrypted. Only participants with this invite key can read them.
            </div>
            <div class="vaii-chat-messages" id="vaii-chat-messages" aria-live="polite"></div>
            <div class="vaii-chat-composer">
                <input id="vaii-chat-image-input" class="vaii-chat-image-input" type="file" accept="image/jpeg,image/png,image/gif,image/webp" disabled aria-label="Choose an image">
                <button class="vaii-chat-button" id="vaii-chat-image-button" type="button" disabled aria-label="Attach an image">Image</button>
                <span class="vaii-chat-image-name" id="vaii-chat-image-name" hidden></span>
                <input id="vaii-chat-message-input" maxlength="500" placeholder="Select a contact to start chatting" disabled aria-label="Message or image caption">
                <button class="vaii-chat-button" id="vaii-chat-send" type="button" disabled>Send</button>
            </div>
        </main>
    `;
    document.body.append(overlay);

    elements = {
        username: overlay.querySelector("#vaii-chat-username"),
        rename: overlay.querySelector("#vaii-chat-rename"),
        renameControls: overlay.querySelector("#vaii-chat-rename-controls"),
        renameInput: overlay.querySelector("#vaii-chat-rename-input"),
        renameSave: overlay.querySelector("#vaii-chat-rename-save"),
        renameCancel: overlay.querySelector("#vaii-chat-rename-cancel"),
        invite: overlay.querySelector("#vaii-chat-invite"),
        addInput: overlay.querySelector("#vaii-chat-add-input"),
        add: overlay.querySelector("#vaii-chat-add"),
        contacts: overlay.querySelector("#vaii-chat-contacts"),
        contactName: overlay.querySelector("#vaii-chat-contact-name"),
        contactId: overlay.querySelector("#vaii-chat-contact-id"),
        status: overlay.querySelector("#vaii-chat-status"),
        encryptionNotice: overlay.querySelector("#vaii-chat-encryption-notice"),
        messages: overlay.querySelector("#vaii-chat-messages"),
        imageInput: overlay.querySelector("#vaii-chat-image-input"),
        imageButton: overlay.querySelector("#vaii-chat-image-button"),
        imageName: overlay.querySelector("#vaii-chat-image-name"),
        composer: overlay.querySelector("#vaii-chat-message-input"),
        send: overlay.querySelector("#vaii-chat-send"),
        endRoom: overlay.querySelector("#vaii-chat-end-room"),
        voiceCall: overlay.querySelector("#vaii-chat-voice-call"),
        videoCall: overlay.querySelector("#vaii-chat-video-call"),
        hangupCall: overlay.querySelector("#vaii-chat-hangup-call"),
        flipCamera: overlay.querySelector("#vaii-chat-flip-camera"),
        incomingCall: overlay.querySelector("#vaii-chat-incoming"),
        incomingCallLabel: overlay.querySelector("#vaii-chat-incoming-label"),
        acceptCall: overlay.querySelector("#vaii-chat-accept-call"),
        rejectCall: overlay.querySelector("#vaii-chat-reject-call"),
        callPanel: overlay.querySelector("#vaii-chat-call-panel"),
        callLabel: overlay.querySelector("#vaii-chat-call-label"),
        videos: overlay.querySelector("#vaii-chat-videos"),
        localVideo: overlay.querySelector("#vaii-chat-local-video"),
        remoteVideo: overlay.querySelector("#vaii-chat-remote-video"),
        callAudio: overlay.querySelector("#vaii-chat-call-audio"),
        stopLocationShare: overlay.querySelector("#vaii-chat-stop-location-share"),
        close: overlay.querySelector("#vaii-chat-close")
    };

    elements.rename.addEventListener("click", () => {
        elements.renameControls.hidden = false;
        elements.renameInput.value = getDisplayName();
        elements.renameInput.focus();
    });
    const saveUsername = () => {
        const username = elements.renameInput.value.trim();
        if (!username) {
            setStatus("Display name cannot be empty.", true);
            elements.renameInput.focus();
            return;
        }
        localStorage.setItem(USERNAME_KEY, username.slice(0, 30));
        elements.username.textContent = username.slice(0, 30);
        elements.renameControls.hidden = true;
        setStatus("Display name updated.");
    };
    elements.renameSave.addEventListener("click", saveUsername);
    elements.renameInput.addEventListener("keydown", event => {
        if (event.key === "Enter") saveUsername();
        if (event.key === "Escape") elements.renameControls.hidden = true;
    });
    elements.renameCancel.addEventListener("click", () => {
        elements.renameControls.hidden = true;
    });

    elements.invite.addEventListener("click", async () => {
        try {
            const user = await getAuthenticatedUser();
            const cryptoApi = getWebCrypto();
            const inviteId = bytesToBase64Url(cryptoApi.getRandomValues(new Uint8Array(16)));
            const secret = bytesToBase64Url(cryptoApi.getRandomValues(new Uint8Array(32)));
            storePendingInvite(inviteId, secret);
            const inviteLink = `${window.location.origin}/?addContact=${encodeURIComponent(user.uid)}&name=${encodeURIComponent(getDisplayName())}&inviteId=${inviteId}#key=${secret}`;
            await navigator.clipboard.writeText(inviteLink);
            setStatus("Secure invite link copied. Share this link with one contact.");
        } catch (error) {
            setStatus(`Could not copy invite link: ${error.message}`, true);
        }
    });

    const addContactFromInput = async () => {
        try {
            const user = await getAuthenticatedUser();
            const targetUid = elements.addInput.value.trim();
            if (targetUid === user.uid) {
                setStatus("You cannot add your own Firebase UID.", true);
                return;
            }
            const contact = addContact(targetUid);
            if (!contact) return;
            elements.addInput.value = "";
            selectContact(contact);
        } catch (error) {
            setStatus(`Could not authenticate: ${error.message}`, true);
        }
    };
    elements.add.addEventListener("click", addContactFromInput);
    elements.addInput.addEventListener("keydown", event => {
        if (event.key === "Enter") addContactFromInput();
    });
    elements.send.addEventListener("click", sendMessage);
    elements.imageButton.addEventListener("click", () => elements.imageInput.click());
    elements.imageInput.addEventListener("change", async () => {
        const file = elements.imageInput.files?.[0];
        if (!file) {
            selectedImageFile = null;
            elements.imageName.hidden = true;
            elements.imageName.textContent = "";
            return;
        }
        if (!CHAT_IMAGE_TYPES.has(file.type) || file.size < 1) {
            selectedImageFile = null;
            elements.imageInput.value = "";
            elements.imageName.hidden = true;
            elements.imageName.textContent = "";
            setStatus("Choose a JPEG, PNG, GIF, or WebP image.", true);
            return;
        }
        selectedImageFile = null;
        elements.imageName.hidden = true;
        const sendWasDisabled = elements.send.disabled;
        elements.send.disabled = true;
        elements.imageInput.disabled = true;
        elements.imageButton.disabled = true;
        setStatus(file.size > MAX_CHAT_IMAGE_BYTES ? "Resizing image to fit the 5 MB chat limit…" : "Preparing image…");
        try {
            selectedImageFile = await optimizeChatImage(file);
            if (selectedImageFile !== file) {
                elements.imageName.textContent = selectedImageFile.name;
                elements.imageName.hidden = false;
                const gifNote = file.type === "image/gif" ? " Animated GIFs are converted to a still WebP image." : "";
                setStatus(`Image optimized to ${Math.round(selectedImageFile.size / 1024)} KB.${gifNote} Add a caption or send it now.`);
            } else {
                elements.imageName.textContent = file.name;
                elements.imageName.hidden = false;
                setStatus("Image attached. Add a caption or send it now.");
            }
        } catch (error) {
            elements.imageInput.value = "";
            setStatus(`Could not prepare image: ${error.message}`, true);
        } finally {
            elements.send.disabled = sendWasDisabled;
            elements.imageInput.disabled = !activeContact;
            elements.imageButton.disabled = !activeContact;
        }
    });
    elements.endRoom.addEventListener("click", endActiveChatRoom);
    elements.voiceCall.addEventListener("click", () => startCall("voice"));
    elements.videoCall.addEventListener("click", () => startCall("video"));
    elements.flipCamera.addEventListener("click", flipCamera);
    elements.hangupCall.addEventListener("click", () => endCall(activeCall, false, true));
    elements.acceptCall.addEventListener("click", acceptIncomingCall);
    elements.rejectCall.addEventListener("click", rejectIncomingCall);
    elements.stopLocationShare.addEventListener("click", async () => {
        const contactId = activeContact?.id;
        if (!contactId) return;
        elements.stopLocationShare.disabled = true;
        try {
            await stopContactLocationShare(contactId);
            setStatus("Live location sharing stopped.");
        } catch (error) {
            setStatus(`Could not fully stop location sharing: ${error.message}`, true);
        }
    });
    elements.composer.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            sendMessage();
        }
    });
    elements.close.addEventListener("click", closeContactChat);
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !overlay.hidden) {
            event.preventDefault();
            closeContactChat();
        }
    });
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && activeCall) {
            acquireCallWakeLock();
        }
    });
}

export function openContactChat(contactId = "", contactName = "", inviteMaterial = null) {
    if (!overlay) createChatOverlay();
    if (unsubscribeMessages) {
        unsubscribeMessages();
        unsubscribeMessages = null;
    }

    previousFocus = document.activeElement;
    const terminal = document.getElementById("vaii-terminal-overlay");
    const terminalInput = document.getElementById("terminal-cli-input");
    returnFocusToTerminal = Boolean(
        terminal && terminal.style.display !== "none" && terminalInput
    );
    terminalInput?.blur();

    overlay.hidden = false;
    elements.username.textContent = getDisplayName();
    renderContacts();
    elements.composer.disabled = true;
    elements.imageInput.disabled = true;
    elements.imageButton.disabled = true;
    elements.send.disabled = true;
    elements.endRoom.disabled = true;
    elements.voiceCall.disabled = true;
    elements.videoCall.disabled = true;
    elements.add.disabled = true;
    setStatus("Authenticating…");
    elements.addInput.focus();

    getAuthenticatedUser().then(user => {
        if (overlay.hidden) return;
        elements.add.disabled = false;
        elements.username.textContent = getDisplayName();

        let contact = null;
        if (contactId) {
            if (contactId === user.uid) {
                setStatus("This invite points to your own Firebase UID.", true);
                return;
            }
            if (inviteMaterial) {
                persistIncomingInvite(contactId, inviteMaterial.inviteId, inviteMaterial.secret);
            }
            contact = addContact(contactId, contactName || contactId);
        } else if (activeContact) {
            contact = readContacts().find(savedContact => savedContact.id === activeContact.id) || activeContact;
        }

        if (contact) {
            selectContact(contact, inviteMaterial);
            elements.composer.focus();
            return;
        }
        activeContact = null;
        elements.contactName.textContent = "Select a contact";
        elements.contactId.textContent = "";
        elements.composer.disabled = true;
        elements.imageInput.disabled = true;
        elements.imageButton.disabled = true;
        elements.send.disabled = true;
        elements.endRoom.disabled = true;
        releaseChatMediaUrls();
        clearRenderedMessages();
        const empty = document.createElement("p");
        empty.className = "vaii-chat-empty";
        empty.textContent = "Add a contact to start a conversation.";
        elements.messages.append(empty);
        setStatus("Ready");
    }).catch(error => setStatus(`Could not authenticate: ${error.message}`, true));
}

export function initializeContactChat() {
    const inviteParams = new URLSearchParams(window.location.search);
    const targetUserId = inviteParams.get("addContact");
    if (!targetUserId) return;

    const targetName = inviteParams.get("name") || "";
    const inviteId = inviteParams.get("inviteId") || "";
    const secret = new URLSearchParams(window.location.hash.slice(1)).get("key") || "";
    const inviteMaterial = isValidInviteMaterial(inviteId, secret) ? { inviteId, secret } : null;
    window.history.replaceState({}, document.title, window.location.pathname);
    if (isValidUserId(targetUserId)) {
        openContactChat(targetUserId, targetName, inviteMaterial);
    } else {
        console.error("Ignoring an invite URL with an invalid Firebase UID.");
    }
}
