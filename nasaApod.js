function httpsUrl(value) {
    if (typeof value !== "string") return "";
    try {
        const url = new URL(value);
        return url.protocol === "https:" ? url.href : "";
    } catch {
        return "";
    }
}

export function normalizeNasaApodResponse(responseData) {
    const data = Array.isArray(responseData) ? responseData[0] : responseData;
    if (!data || typeof data.title !== "string" || !data.title.trim()) {
        throw new Error("NASA APOD returned no picture data.");
    }

    return {
        title: data.title,
        date: typeof data.date === "string" ? data.date : "",
        mediaType: data.media_type,
        explanation: typeof data.explanation === "string" ? data.explanation : "",
        alt: typeof data.alt === "string" ? data.alt : "",
        pageUrl: httpsUrl(data.permalink || data.url),
        imageUrl: httpsUrl(data.hdurl || data.image)
    };
}
