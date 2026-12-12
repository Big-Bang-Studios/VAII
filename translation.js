const LANGUAGE_CODES = {
    arabic: "ar",
    bengali: "bn",
    bulgarian: "bg",
    chinese: "zh",
    croatian: "hr",
    czech: "cs",
    danish: "da",
    dutch: "nl",
    english: "en",
    filipino: "tl",
    finnish: "fi",
    french: "fr",
    german: "de",
    greek: "el",
    hebrew: "he",
    hindi: "hi",
    hungarian: "hu",
    indonesian: "id",
    italian: "it",
    japanese: "ja",
    korean: "ko",
    malay: "ms",
    norwegian: "no",
    persian: "fa",
    polish: "pl",
    portuguese: "pt",
    romanian: "ro",
    russian: "ru",
    serbian: "sr",
    slovak: "sk",
    slovenian: "sl",
    spanish: "es",
    swahili: "sw",
    swedish: "sv",
    thai: "th",
    turkish: "tr",
    ukrainian: "uk",
    urdu: "ur",
    vietnamese: "vi"
};

export function resolveTranslationLanguage(language) {
    const normalized = String(language || "").trim().toLowerCase();
    if (/^[a-z]{2}$/.test(normalized)) return normalized;
    return Object.hasOwn(LANGUAGE_CODES, normalized) ? LANGUAGE_CODES[normalized] : null;
}

export async function translatePhrase(text, targetCode, fetchImpl = fetch) {
    const upstreamUrl = new URL("https://api.mymemory.translated.net/get");
    upstreamUrl.searchParams.set("q", text);
    upstreamUrl.searchParams.set("langpair", `en|${targetCode}`);

    const response = await fetchImpl(`/api/proxy?url=${encodeURIComponent(upstreamUrl.toString())}`);
    if (!response.ok) {
        throw new Error(`Translation service returned ${response.status}.`);
    }

    const data = await response.json();
    if (data.responseStatus !== undefined && Number(data.responseStatus) !== 200) {
        throw new Error(data.responseDetails || "Translation service could not translate this phrase.");
    }

    const translatedText = data.responseData?.translatedText;
    if (typeof translatedText !== "string" || !translatedText.trim()) {
        throw new Error("Translation service returned no translation.");
    }
    return translatedText;
}
