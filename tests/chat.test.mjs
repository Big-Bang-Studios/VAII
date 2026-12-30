import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const chatSource = await readFile(fileURLToPath(new URL("../chat.js", import.meta.url)), "utf8");
const chatModule = await import(`data:text/javascript;base64,${Buffer.from(chatSource).toString("base64")}`);
const {
    buildChatRoomId,
    configureContactChat,
    adoptDiscoveredInviteKeys,
    createChatMessage,
    decryptChatMessage,
    decryptChatImageBytes,
    deriveChatRoomKey,
    encryptChatMessage,
    encryptChatImage,
    endChatRoom,
    restartChatRoom,
    ensureChatRoom,
    getOtherRoomParticipant,
    getAuthenticatedUser,
    getContactDisplayName,
    hasExpectedRoomParticipants,
    isValidRoomCallData,
    mergeDiscoveredRoomContacts,
    mergeMessageDisplayName,
    normalizeChatUserId,
    optimizeChatImage,
    parseChatMessageContent
} = chatModule;
globalThis.window = { crypto: webcrypto };
const inviteId = Buffer.alloc(16, 1).toString("base64url");
const alternateInviteId = Buffer.alloc(16, 4).toString("base64url");
const inviteSecret = Buffer.alloc(32, 2).toString("base64url");

function configureMockAuth(currentUser = null, anonymousUser = { uid: "anonymous-uid" }) {
    const app = {};
    const auth = { app, currentUser };
    let anonymousSignInCalls = 0;

    configureContactChat({
        app,
        auth,
        onAuthStateChanged(_auth, callback) {
            queueMicrotask(() => callback(auth.currentUser));
            return () => {};
        },
        async signInAnonymously(targetAuth) {
            anonymousSignInCalls++;
            targetAuth.currentUser = anonymousUser;
            return { user: anonymousUser };
        }
    });

    return {
        auth,
        getAnonymousSignInCalls: () => anonymousSignInCalls
    };
}

test("room IDs are deterministic and reject identical or missing UIDs", () => {
    assert.equal(buildChatRoomId("uid-b", "uid-a"), "uid-a_uid-b");
    assert.throws(() => buildChatRoomId("uid-a", "uid-a"), /two different/);
    assert.throws(() => buildChatRoomId("", "uid-b"), /two different/);
});

test("chat user IDs normalize string UIDs and Firebase user/profile objects", () => {
    assert.equal(normalizeChatUserId("  valid-user-uid  "), "valid-user-uid");
    assert.equal(normalizeChatUserId({ uid: "  firebase-user-uid  " }), "firebase-user-uid");
    assert.equal(normalizeChatUserId({ uid: "  profile-user-uid  ", name: "Guest" }), "profile-user-uid");
    assert.equal(normalizeChatUserId({ uid: 123 }), "");
    assert.equal(normalizeChatUserId(null), "");
});

test("room participant validation requires exactly the two distinct UIDs", () => {
    assert.equal(hasExpectedRoomParticipants(["uid-a", "uid-b"], "uid-a", "uid-b"), true);
    assert.equal(hasExpectedRoomParticipants(["uid-a", "uid-a"], "uid-a", "uid-b"), false);
    assert.equal(hasExpectedRoomParticipants(["uid-a", "uid-b", "uid-c"], "uid-a", "uid-b"), false);
    assert.equal(hasExpectedRoomParticipants(["uid-a"], "uid-a", "uid-b"), false);
});

test("call signaling accepts only bounded offers and answers for the room's two participants", () => {
    const ringingCall = {
        callId: inviteId,
        fromUid: "uid-a",
        toUid: "uid-b",
        participants: ["uid-a", "uid-b"],
        type: "video",
        offer: { type: "offer", sdp: "v=0" },
        status: "ringing"
    };
    assert.equal(isValidRoomCallData(ringingCall, "uid-a", "uid-b"), true);
    assert.equal(isValidRoomCallData(ringingCall, "uid-b", "uid-a"), true);
    assert.equal(isValidRoomCallData({ ...ringingCall, toUid: "uid-c" }, "uid-a", "uid-b"), false);
    assert.equal(isValidRoomCallData({ ...ringingCall, offer: { type: "answer", sdp: "v=0" } }, "uid-a", "uid-b"), false);
    assert.equal(isValidRoomCallData({ ...ringingCall, status: "accepted", answer: { type: "answer", sdp: "v=0" } }, "uid-a", "uid-b"), true);
    assert.equal(isValidRoomCallData({ ...ringingCall, status: "accepted" }, "uid-a", "uid-b"), false);
    assert.equal(isValidRoomCallData({ ...ringingCall, offer: { type: "offer", sdp: "x".repeat(200001) } }, "uid-a", "uid-b"), false);
});

test("a single invite link lets the recipient create the shared room and the inviter discover them", () => {
    const loganUid = "logan-auth-uid";
    const guestUid = "guest-auth-uid";
    const inviteLinkTarget = loganUid;
    const recipientRoomId = buildChatRoomId(guestUid, inviteLinkTarget);
    const inviterRoomId = buildChatRoomId(loganUid, guestUid);
    const inviterView = mergeDiscoveredRoomContacts(
        [{
            participants: [guestUid, loganUid],
            participantNames: {
                [loganUid]: "Logan",
                [guestUid]: "Guest_7637"
            }
        }],
        loganUid,
        []
    );

    assert.equal(recipientRoomId, inviterRoomId);
    assert.equal(getOtherRoomParticipant([guestUid, loganUid], loganUid), guestUid);
    assert.deepEqual(inviterView.discovered, [{ id: guestUid, name: "Guest_7637" }]);
    assert.equal(getContactDisplayName(inviterView.discovered[0]), "Guest_7637");
});

test("contact title uses a saved display name and falls back to UID until known", () => {
    assert.equal(getContactDisplayName({ id: "uid-logan", name: "Logan" }), "Logan");
    assert.equal(getContactDisplayName({ id: "uid-logan", name: "uid-logan" }), "uid-logan");
    assert.equal(getContactDisplayName({ id: "uid-logan", name: "" }), "uid-logan");

    const contacts = [{ id: "uid-logan", name: "uid-logan" }];
    assert.deepEqual(
        mergeMessageDisplayName(contacts, "uid-logan", "uid-logan", "Logan"),
        [{ id: "uid-logan", name: "Logan" }]
    );
    assert.deepEqual(
        mergeMessageDisplayName(contacts, "uid-logan", "someone-else", "Impersonated"),
        contacts
    );
});

test("peer messages replace a temporary Guest display name with the peer's chosen name", () => {
    const contacts = [{ id: "uid-carlos", name: "Guest_1094" }];

    assert.deepEqual(
        mergeMessageDisplayName(contacts, "uid-carlos", "uid-carlos", 'Carlos "dada" Baez'),
        [{ id: "uid-carlos", name: 'Carlos "dada" Baez' }]
    );
    assert.deepEqual(contacts, [{ id: "uid-carlos", name: "Guest_1094" }]);
    assert.deepEqual(
        mergeMessageDisplayName(
            [{ id: "uid-carlos", name: "Local alias" }],
            "uid-carlos",
            "uid-carlos",
            "Carlos"
        ),
        [{ id: "uid-carlos", name: "Local alias" }]
    );
});

test("room discovery ignores rooms that are not valid two-party memberships", () => {
    assert.equal(getOtherRoomParticipant(["uid-a", "uid-b"], "uid-c"), null);
    assert.equal(getOtherRoomParticipant(["uid-a", "uid-a"], "uid-a"), null);
    assert.equal(getOtherRoomParticipant(["uid-a", "uid-b", "uid-c"], "uid-a"), null);

    const result = mergeDiscoveredRoomContacts([
        { participants: ["uid-a", "uid-b"] },
        { participants: ["uid-a", "uid-b"] },
        { participants: ["uid-a", "uid-c", "uid-d"] }
    ], "uid-a", [{ id: "uid-b", name: "Saved contact name" }]);
    assert.deepEqual(result.contacts, [{ id: "uid-b", name: "Saved contact name" }]);
    assert.deepEqual(result.discovered, []);
});

test("room discovery upgrades a UID fallback to the room's saved display name", () => {
    const result = mergeDiscoveredRoomContacts([{
        participants: ["uid-a", "uid-b"],
        participantNames: { "uid-b": "Logan" }
    }], "uid-a", [{ id: "uid-b", name: "uid-b" }]);

    assert.deepEqual(result.contacts, [{ id: "uid-b", name: "Logan" }]);
    assert.deepEqual(result.discovered, [{ id: "uid-b", name: "Logan" }]);
});

test("room discovery retains contacts from ended rooms", () => {
    const result = mergeDiscoveredRoomContacts([{
        participants: ["uid-a", "uid-b"],
        participantNames: { "uid-b": "Logan" },
        endedAt: "ended"
    }], "uid-a");

    assert.deepEqual(result, {
        contacts: [{ id: "uid-b", name: "Logan" }],
        discovered: [{ id: "uid-b", name: "Logan" }]
    });
});

test("discovery adopts a pending invite key from an ended room", () => {
    const originalStorage = globalThis.localStorage;
    const storage = new Map([
        ["vaii_chat_e2ee_invites_v1", JSON.stringify({ [inviteId]: inviteSecret })],
        ["vaii_chat_e2ee_keys_v1", JSON.stringify({ "uid-b": { inviteId: alternateInviteId, secret: inviteSecret } })]
    ]);
    globalThis.localStorage = {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value)
    };

    try {
        assert.deepEqual(adoptDiscoveredInviteKeys([{
            participants: ["uid-a", "uid-b"],
            keyId: inviteId,
            endedAt: "ended"
        }], "uid-a"), ["uid-b"]);
        assert.deepEqual(JSON.parse(storage.get("vaii_chat_e2ee_keys_v1"))["uid-b"], {
            inviteId,
            secret: inviteSecret
        });
        assert.deepEqual(JSON.parse(storage.get("vaii_chat_e2ee_invites_v1")), {});
    } finally {
        if (originalStorage === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = originalStorage;
    }
});

test("chat reuses an already authenticated Firebase user", async () => {
    const user = { uid: "existing-auth-uid" };
    const auth = configureMockAuth(user);

    assert.equal(await getAuthenticatedUser(), user);
    assert.equal(normalizeChatUserId(await getAuthenticatedUser()), user.uid);
    assert.equal(auth.getAnonymousSignInCalls(), 0);
});

test("chat signs in anonymously when Firebase has no current user", async () => {
    const anonymousUser = { uid: "new-anonymous-uid" };
    const auth = configureMockAuth(null, anonymousUser);

    assert.equal(await getAuthenticatedUser(), anonymousUser);
    assert.equal(auth.auth.currentUser, anonymousUser);
    assert.equal(auth.getAnonymousSignInCalls(), 1);
});

test("anonymous authentication failures are surfaced", async () => {
    const app = {};
    const auth = { app, currentUser: null };
    configureContactChat({
        app,
        auth,
        onAuthStateChanged(_auth, callback) {
            queueMicrotask(() => callback(null));
            return () => {};
        },
        async signInAnonymously() {
            throw new Error("anonymous provider disabled");
        }
    });

    await assert.rejects(getAuthenticatedUser(), /anonymous provider disabled/);
});

test("room creation uses sorted UIDs and server timestamp", async () => {
    const calls = [];
    const firebase = {
        db: {},
        doc(_db, ...segments) {
            return segments;
        },
        async getDoc() {
            throw new Error("missing room read denied");
        },
        async setDoc(reference, data) {
            calls.push({ reference, data });
        },
        serverTimestamp() {
            return "server-timestamp";
        }
    };

    const result = await ensureChatRoom(firebase, "uid-z", "uid-a", {}, inviteId);
    assert.deepEqual(result, {
        roomId: "uid-a_uid-z",
        participants: ["uid-a", "uid-z"]
    });
    assert.deepEqual(calls, [{
        reference: ["vaii_rooms", "uid-a_uid-z"],
        data: {
            participants: ["uid-a", "uid-z"],
            participantNames: {
                "uid-z": "",
                "uid-a": ""
            },
            keyId: inviteId,
            createdAt: "server-timestamp"
        }
    }]);
});

test("an existing deterministic room is accepted only for the exact participants", async () => {
    let roomData = { participants: ["uid-a", "uid-b"], keyId: inviteId };
    const firebase = {
        db: {},
        doc(_db, ...segments) {
            return segments;
        },
        async setDoc() {
            assert.fail("an existing room must not be rewritten");
        },
        async getDoc() {
            return {
                exists: () => true,
                data: () => roomData
            };
        }
    };

    assert.equal((await ensureChatRoom(firebase, "uid-b", "uid-a", {}, inviteId)).roomId, "uid-a_uid-b");
    roomData = { participants: ["uid-a", "uid-b"], keyId: alternateInviteId };
    await assert.rejects(
        ensureChatRoom(firebase, "uid-b", "uid-a", {}, inviteId),
        /different encryption invite/
    );
    roomData = { participants: ["uid-a", "uid-c"] };
    await assert.rejects(ensureChatRoom(firebase, "uid-b", "uid-a", {}, inviteId), /different participant list/);
    roomData = { participants: ["uid-a", "uid-b"], keyId: alternateInviteId, endedAt: "ended" };
    await assert.rejects(ensureChatRoom(firebase, "uid-b", "uid-a", {}, inviteId), /has ended/);
});

test("an ended room cannot be reopened", async () => {
    const firebase = {
        db: {},
        doc(_db, ...segments) {
            return segments;
        },
        async getDoc() {
            return {
                exists: () => true,
                data: () => ({
                    participants: ["uid-a", "uid-b"],
                    keyId: inviteId,
                    endedAt: "ended"
                })
            };
        },
        async setDoc() {
            assert.fail("an ended room must not be recreated");
        }
    };

    await assert.rejects(
        ensureChatRoom(firebase, "uid-a", "uid-b", {}, inviteId),
        /has ended and cannot be reopened/
    );
});

test("ending a room marks it ended for both participants", async () => {
    const calls = [];
    const firebase = {
        db: {},
        doc(_db, ...segments) {
            return segments;
        },
        async getDoc() {
            return {
                exists: () => true,
                data: () => ({ participants: ["uid-a", "uid-b"], keyId: alternateInviteId })
            };
        },
        async updateDoc(reference, data) {
            calls.push({ reference, data });
        },
        serverTimestamp() {
            return "server-timestamp";
        }
    };

    await endChatRoom(firebase, "uid-b", "uid-a");
    assert.deepEqual(calls, [{
        reference: ["vaii_rooms", "uid-a_uid-b"],
        data: { endedAt: "server-timestamp", endedBy: "uid-b" }
    }]);
});

test("restarting a room removes only the ended markers", async () => {
    const calls = [];
    const deletedField = { deleteField: true };
    const firebase = {
        db: {},
        doc(_db, ...segments) {
            return segments;
        },
        async getDoc() {
            return {
                exists: () => true,
                data: () => ({
                    participants: ["uid-a", "uid-b"],
                    endedAt: "ended",
                    endedBy: "uid-b"
                })
            };
        },
        async updateDoc(reference, data) {
            calls.push({ reference, data });
        },
        deleteField() {
            return deletedField;
        }
    };

    await restartChatRoom(firebase, "uid-a", "uid-b");
    assert.deepEqual(calls, [{
        reference: ["vaii_rooms", "uid-a_uid-b"],
        data: { endedAt: deletedField, endedBy: deletedField }
    }]);
});

test("restarting an ended room can adopt a newly shared invite ID", async () => {
    const calls = [];
    const firebase = {
        db: {},
        doc(_db, ...segments) {
            return segments;
        },
        async getDoc() {
            return {
                exists: () => true,
                data: () => ({
                    participants: ["uid-a", "uid-b"],
                    keyId: inviteId,
                    endedAt: "ended",
                    endedBy: "uid-b"
                })
            };
        },
        async updateDoc(reference, data) {
            calls.push({ reference, data });
        },
        deleteField() {
            return { deleteField: true };
        }
    };

    await restartChatRoom(firebase, "uid-a", "uid-b", alternateInviteId);
    assert.deepEqual(calls, [{
        reference: ["vaii_rooms", "uid-a_uid-b"],
        data: {
            endedAt: { deleteField: true },
            endedBy: { deleteField: true },
            keyId: alternateInviteId
        }
    }]);
});

test("a concurrent room creator is accepted only after validating the created room", async () => {
    let roomExists = false;
    const firebase = {
        db: {},
        doc() {
            return {};
        },
        async getDoc() {
            return {
                exists: () => roomExists,
                data: () => ({ participants: ["uid-a", "uid-b"], keyId: inviteId })
            };
        },
        async setDoc(_reference, data) {
            assert.deepEqual(data.participants, ["uid-a", "uid-b"]);
            assert.equal(data.keyId, inviteId);
            roomExists = true;
            throw new Error("duplicate create");
        },
        serverTimestamp() {
            return "server-timestamp";
        }
    };

    assert.equal((await ensureChatRoom(firebase, "uid-b", "uid-a", {}, inviteId)).roomId, "uid-a_uid-b");
});

test("room creation errors are not hidden when no readable room exists", async () => {
    const firebase = {
        db: {},
        doc() {
            return {};
        },
        async setDoc() {
            throw new Error("permission denied");
        },
        async getDoc() {
            throw new Error("permission denied");
        },
        serverTimestamp() {
            return "server-timestamp";
        }
    };

    await assert.rejects(ensureChatRoom(firebase, "uid-a", "uid-b", {}, inviteId), /permission denied/);
});

test("message validation stores only the encrypted payload and Firestore timestamp", () => {
    const ciphertext = Buffer.from("encrypted payload").toString("base64");
    const iv = Buffer.alloc(12, 3).toString("base64");
    const message = createChatMessage("auth-uid", "Guest_1234", ciphertext, iv, "server-timestamp");
    assert.deepEqual(message, {
        senderId: "auth-uid",
        senderName: "Guest_1234",
        ciphertext,
        iv,
        createdAt: "server-timestamp"
    });
    assert.equal(Object.hasOwn(message, "text"), false);
    assert.throws(() => createChatMessage("", "Guest_1234", ciphertext, iv, "timestamp"), /valid sender/);
    assert.throws(() => createChatMessage("auth-uid", "", ciphertext, iv, "timestamp"), /valid sender/);
    assert.throws(() => createChatMessage("auth-uid", "Guest_1234", "", iv, "timestamp"), /ciphertext/);
    assert.throws(() => createChatMessage("auth-uid", "Guest_1234", ciphertext, "bad", "timestamp"), /ciphertext/);
});

test("PBKDF2 room keys are deterministic, pair-specific, and encrypt/decrypt AES-GCM payloads", async () => {
    const key = await deriveChatRoomKey(inviteSecret, "uid-a", "uid-b");
    const reversedKey = await deriveChatRoomKey(inviteSecret, "uid-b", "uid-a");
    const otherRoomKey = await deriveChatRoomKey(inviteSecret, "uid-a", "uid-c");
    const first = await encryptChatMessage(" private 🔒 message ", key);
    const second = await encryptChatMessage("private 🔒 message", key);

    assert.notEqual(first.iv, second.iv);
    assert.notEqual(first.ciphertext, second.ciphertext);
    assert.equal(await decryptChatMessage(first.ciphertext, first.iv, reversedKey), "private 🔒 message");
    await assert.rejects(
        decryptChatMessage(first.ciphertext, first.iv, otherRoomKey)
    );
});

test("message encryption rejects empty or overlong plaintext and malformed key material", async () => {
    const key = await deriveChatRoomKey(inviteSecret, "uid-a", "uid-b");
    await assert.rejects(encryptChatMessage("  ", key), /1–500/);
    await assert.rejects(encryptChatMessage("x".repeat(501), key), /1–500/);
    await assert.rejects(deriveChatRoomKey("not-a-key", "uid-a", "uid-b"), /shared invite secret/);
});

test("chat image messages are encrypted and parsed without changing legacy text messages", async () => {
    const key = await deriveChatRoomKey(inviteSecret, "uid-a", "uid-b");
    const imageBytes = Uint8Array.from([1, 2, 3, 4]);
    const file = new Blob([imageBytes], { type: "image/png" });
    Object.defineProperty(file, "name", { value: "math.png" });
    const encrypted = await encryptChatImage(file, "My work", key);
    const plaintext = await decryptChatMessage(encrypted.ciphertext, encrypted.iv, key);

    assert.deepEqual(parseChatMessageContent(plaintext), {
        type: "mediaImage",
        mimeType: "image/png",
        name: "math.png",
        caption: "My work"
    });
    assert.deepEqual(
        await decryptChatImageBytes(encrypted.mediaBytes, encrypted.mediaIv, key),
        imageBytes
    );
    assert.ok(encrypted.mediaBytes.length > imageBytes.length);
    assert.equal(Object.hasOwn(parseChatMessageContent(plaintext), "data"), false);

    const legacy = await encryptChatMessage(
        `VAII_CHAT_IMAGE_V1:${JSON.stringify({
            mimeType: "image/png",
            name: "old.png",
            data: "iVBORw==",
            caption: "Earlier image"
        })}`,
        key
    );
    assert.deepEqual(parseChatMessageContent(
        await decryptChatMessage(legacy.ciphertext, legacy.iv, key)
    ), {
        type: "image",
        mimeType: "image/png",
        name: "old.png",
        data: "iVBORw==",
        caption: "Earlier image"
    });
    assert.deepEqual(parseChatMessageContent("hello"), { type: "text", text: "hello" });
});

test("location-sharing requests are encrypted chat cards and reject malformed control messages", async () => {
    const key = await deriveChatRoomKey(inviteSecret, "uid-a", "uid-b");
    const encryptedRequest = await encryptChatMessage(
        'VAII_LOCATION_SHARE_REQUEST_V1:{"version":1}',
        key
    );
    const decryptedRequest = await decryptChatMessage(
        encryptedRequest.ciphertext,
        encryptedRequest.iv,
        key
    );
    assert.deepEqual(
        parseChatMessageContent(decryptedRequest),
        { type: "locationShareRequest" }
    );
    assert.throws(
        () => parseChatMessageContent('VAII_LOCATION_SHARE_REQUEST_V1:{"version":2}'),
        /Invalid location-sharing request/
    );
    assert.throws(
        () => parseChatMessageContent("VAII_LOCATION_SHARE_REQUEST_V1:{"),
        /Invalid location-sharing request/
    );
});

test("chat image messages reject unsupported types and files above 5 MiB", async () => {
    const key = await deriveChatRoomKey(inviteSecret, "uid-a", "uid-b");
    await assert.rejects(
        encryptChatImage({ type: "image/svg+xml", size: 1, arrayBuffer: async () => new ArrayBuffer(1) }, "", key),
        /WebP/
    );
    await assert.rejects(
        encryptChatImage({ type: "image/webp", size: 5 * 1024 * 1024 + 1, arrayBuffer: async () => new ArrayBuffer(1) }, "", key),
        /5 MB/
    );
});

test("5 MiB chat images are encrypted as binary and messages store only a B2 pointer and IV", async () => {
    const key = await deriveChatRoomKey(inviteSecret, "uid-a", "uid-b");
    const size = 5 * 1024 * 1024;
    const file = new Blob([new Uint8Array(size)], { type: "image/webp" });
    Object.defineProperty(file, "name", { value: "photo.webp" });
    const encrypted = await encryptChatImage(file, "\u0001".repeat(500), key);
    const plaintext = await decryptChatMessage(encrypted.ciphertext, encrypted.iv, key);
    const content = parseChatMessageContent(plaintext);
    assert.equal(content.type, "mediaImage");
    assert.equal(encrypted.mediaBytes.length, size + 16);
    assert.equal((await decryptChatImageBytes(encrypted.mediaBytes, encrypted.mediaIv, key)).length, size);
    await assert.rejects(
        decryptChatImageBytes(encrypted.mediaBytes, "invalid", key),
        /Invalid encrypted chat image IV/
    );
    const message = createChatMessage(
        "uid-a",
        "Guest_1234",
        encrypted.ciphertext,
        encrypted.iv,
        "server-timestamp",
        { objectKey: "chat/uid-a_uid-b/uid-a/abcdefghijklmnopqrstuvwxyzABCDEF.webp.enc", iv: encrypted.mediaIv }
    );
    assert.equal(message.mediaObjectKey, "chat/uid-a_uid-b/uid-a/abcdefghijklmnopqrstuvwxyzABCDEF.webp.enc");
    assert.equal(message.mediaIv, encrypted.mediaIv);
    assert.equal(Object.hasOwn(message, "mediaBytes"), false);
});

test("chat images up to 5 MiB stay unchanged and oversized images retain high-resolution WebP", async () => {
    const originalDocument = globalThis.document;
    const originalCreateImageBitmap = globalThis.createImageBitmap;
    let bitmapCalls = 0;
    const renderedDimensions = [];
    const renderedQualities = [];
    globalThis.createImageBitmap = async () => {
        bitmapCalls++;
        return {
            width: 6000,
            height: 3000,
            close() {}
        };
    };
    globalThis.document = {
        createElement() {
            const canvas = {
                width: 0,
                height: 0,
                getContext: () => ({ drawImage() {} }),
                toBlob(callback, _type, quality) {
                    renderedDimensions.push([canvas.width, canvas.height]);
                    renderedQualities.push(quality);
                    const byteCount = Math.ceil(canvas.width * canvas.height * quality * 0.8);
                    callback(new Blob([new Uint8Array(byteCount)], { type: "image/webp" }));
                }
            };
            return canvas;
        }
    };

    try {
        const smallImage = new Blob([new Uint8Array(100)], { type: "image/png" });
        const optimizedSmall = await optimizeChatImage(smallImage);
        assert.strictEqual(optimizedSmall, smallImage);
        const imageAboveOldLimit = new Blob([new Uint8Array(505_000)], { type: "image/png" });
        assert.strictEqual(await optimizeChatImage(imageAboveOldLimit), imageAboveOldLimit);
        assert.equal(bitmapCalls, 0);

        const source = new Blob([new Uint8Array(6 * 1024 * 1024)], { type: "image/jpeg" });
        Object.defineProperty(source, "name", { value: "photo.jpg" });
        const optimized = await optimizeChatImage(source);

        assert.ok(optimized.size > 4 * 1024 * 1024);
        assert.ok(optimized.size <= 5 * 1024 * 1024);
        assert.equal(optimized.type, "image/webp");
        assert.equal(optimized.name, "photo.webp");
        assert.ok(renderedDimensions.every(([width, height]) => width <= 4096 && height <= 4096));
        assert.ok(renderedQualities.includes(0.92));
        assert.ok(renderedQualities.some(quality => quality > 0.7 && quality < 0.92));
    } finally {
        if (originalDocument === undefined) delete globalThis.document;
        else globalThis.document = originalDocument;
        if (originalCreateImageBitmap === undefined) delete globalThis.createImageBitmap;
        else globalThis.createImageBitmap = originalCreateImageBitmap;
    }
});
