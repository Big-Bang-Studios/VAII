import assert from "node:assert/strict";
import test from "node:test";
import { resolveTranslationLanguage, translatePhrase } from "../translation.js";

test("translation language names map to codes and two-letter codes pass through", () => {
    const cases = [
        ["Spanish", "es"],
        ["french", "fr"],
        ["german", "de"],
        ["italian", "it"],
        ["portuguese", "pt"],
        ["japanese", "ja"],
        ["korean", "ko"],
        ["chinese", "zh"],
        ["russian", "ru"],
        ["arabic", "ar"],
        ["hindi", "hi"],
        ["es", "es"]
    ];

    for (const [language, code] of cases) {
        assert.equal(resolveTranslationLanguage(language), code);
    }
    assert.equal(resolveTranslationLanguage("klingon"), null);
});

test("translation calls MyMemory through the VAII proxy with English as the source", async () => {
    let requestUrl;
    const translated = await translatePhrase("good morning", "fr", async (url) => {
        requestUrl = url;
        return {
            ok: true,
            json: async () => ({
                responseStatus: 200,
                responseData: { translatedText: "bonjour" }
            })
        };
    });

    const proxyRequest = new URL(requestUrl, "https://vaii.example");
    const upstreamUrl = new URL(proxyRequest.searchParams.get("url"));
    assert.equal(proxyRequest.pathname, "/api/proxy");
    assert.equal(upstreamUrl.origin, "https://api.mymemory.translated.net");
    assert.equal(upstreamUrl.pathname, "/get");
    assert.equal(upstreamUrl.searchParams.get("q"), "good morning");
    assert.equal(upstreamUrl.searchParams.get("langpair"), "en|fr");
    assert.equal(translated, "bonjour");
});

test("requested example phrases use their resolved language code and return the service translation", async () => {
    const cases = [
        ["hello", "spanish", "es", "hola"],
        ["hello", "es", "es", "hola"],
        ["good morning", "french", "fr", "bonjour"],
        ["thank you", "japanese", "ja", "ありがとう"]
    ];

    for (const [phrase, language, code, expected] of cases) {
        let requestedLanguagePair;
        const translated = await translatePhrase(phrase, resolveTranslationLanguage(language), async (url) => {
            const proxyRequest = new URL(url, "https://vaii.example");
            const upstreamUrl = new URL(proxyRequest.searchParams.get("url"));
            requestedLanguagePair = upstreamUrl.searchParams.get("langpair");
            assert.equal(upstreamUrl.searchParams.get("q"), phrase);
            return {
                ok: true,
                json: async () => ({
                    responseStatus: 200,
                    responseData: { translatedText: expected }
                })
            };
        });

        assert.equal(requestedLanguagePair, `en|${code}`);
        assert.equal(translated, expected);
    }

    assert.equal(resolveTranslationLanguage("klingon"), null);
});

test("translation reports HTTP and MyMemory service failures", async () => {
    await assert.rejects(
        translatePhrase("hello", "es", async () => ({ ok: false, status: 502 })),
        /Translation service returned 502/
    );
    await assert.rejects(
        translatePhrase("hello", "es", async () => ({
            ok: true,
            json: async () => ({ responseStatus: 403, responseDetails: "Quota exceeded" })
        })),
        /Quota exceeded/
    );
});
