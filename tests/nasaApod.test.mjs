import assert from "node:assert/strict";
import test from "node:test";
import { normalizeNasaApodResponse } from "../nasaApod.js";

test("normalizes the NASA WordPress APOD array response", () => {
    assert.deepEqual(normalizeNasaApodResponse([{
        date: "2026-12-12",
        title: "Phaethon's Brood",
        media_type: "image",
        explanation: "<strong>Explanation:</strong> A meteor shower.",
        alt: "Meteors over stars.",
        permalink: "https://science.nasa.gov/image-article/apod-today/",
        hdurl: "https://assets.science.nasa.gov/apod.jpg"
    }]), {
        date: "2026-12-12",
        title: "Phaethon's Brood",
        mediaType: "image",
        explanation: "<strong>Explanation:</strong> A meteor shower.",
        alt: "Meteors over stars.",
        pageUrl: "https://science.nasa.gov/image-article/apod-today/",
        imageUrl: "https://assets.science.nasa.gov/apod.jpg"
    });
});

test("does not accept non-HTTPS APOD media or page URLs", () => {
    const apod = normalizeNasaApodResponse({
        title: "APOD",
        url: "javascript:alert(1)",
        hdurl: "http://example.com/image.jpg"
    });

    assert.equal(apod.pageUrl, "");
    assert.equal(apod.imageUrl, "");
});

test("rejects an empty or malformed APOD response", () => {
    assert.throws(() => normalizeNasaApodResponse([]), /no picture data/);
    assert.throws(() => normalizeNasaApodResponse({ title: "" }), /no picture data/);
});
