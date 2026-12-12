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

const COMMON_TRANSLATIONS = {
    es: { hello: "hola", "good morning": "buenos días", "thank you": "gracias" },
    fr: { hello: "bonjour", "good morning": "bonjour", "thank you": "merci" },
    de: { hello: "hallo", "good morning": "guten Morgen", "thank you": "danke" },
    it: { hello: "ciao", "good morning": "buongiorno", "thank you": "grazie" },
    pt: { hello: "olá", "good morning": "bom dia", "thank you": "obrigado" },
    ja: { hello: "こんにちは", "good morning": "おはようございます", "thank you": "ありがとうございます" },
    ko: { hello: "안녕하세요", "good morning": "좋은 아침입니다", "thank you": "감사합니다" },
    zh: { hello: "你好", "good morning": "早上好", "thank you": "谢谢" },
    ru: { hello: "здравствуйте", "good morning": "доброе утро", "thank you": "спасибо" },
    ar: { hello: "مرحبًا", "good morning": "صباح الخير", "thank you": "شكرًا" },
    hi: { hello: "नमस्ते", "good morning": "सुप्रभात", "thank you": "धन्यवाद" }
};

const PLACEHOLDER_TRANSLATIONS = new Set([
    "testvalue",
    "test value",
    "placeholder",
    "lorem ipsum",
    "undefined",
    "null"
]);

function normalizePhrase(text) {
    return text.normalize("NFC").trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
}

function getCommonTranslation(text, targetCode) {
    return COMMON_TRANSLATIONS[targetCode]?.[normalizePhrase(text)] || null;
}

export function resolveTranslationLanguage(language) {
    const normalized = String(language || "").trim().toLowerCase();
    if (/^[a-z]{2}$/.test(normalized)) return normalized;
    return Object.hasOwn(LANGUAGE_CODES, normalized) ? LANGUAGE_CODES[normalized] : null;
}

export async function translatePhrase(text, targetCode, fetchImpl = fetch) {
    const fallbackTranslation = getCommonTranslation(text, targetCode);
    const upstreamUrl = new URL("https://api.mymemory.translated.net/get");
    upstreamUrl.searchParams.set("q", text);
    upstreamUrl.searchParams.set("langpair", `en|${targetCode}`);

    try {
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
        if (PLACEHOLDER_TRANSLATIONS.has(normalizePhrase(translatedText))) {
            throw new Error("Translation service returned placeholder text.");
        }
        return translatedText;
    } catch (error) {
        if (fallbackTranslation) return fallbackTranslation;
        throw error;
    }
}
