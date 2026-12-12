function parsePublicHttpsUrl(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 2048) {
        throw new Error("Provide a valid public website URL or domain.");
    }

    let url;
    try {
        const input = value.trim();
        url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`);
    } catch {
        throw new Error("Provide a valid public website URL or domain.");
    }

    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        throw new Error("Only public HTTP or HTTPS websites are supported.");
    }

    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const ipv4 = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!hostname.includes(".") || hostname === "localhost" ||
        /\.(?:localhost|local|internal|test|invalid)$/.test(hostname) ||
        hostname.includes(":") ||
        (ipv4 && (
            Number(ipv4[1]) === 0 ||
            Number(ipv4[1]) === 10 ||
            Number(ipv4[1]) === 127 ||
            (Number(ipv4[1]) === 169 && Number(ipv4[2]) === 254) ||
            (Number(ipv4[1]) === 172 && Number(ipv4[2]) >= 16 && Number(ipv4[2]) <= 31) ||
            (Number(ipv4[1]) === 192 && Number(ipv4[2]) === 168) ||
            Number(ipv4[1]) >= 224
        ))) {
        throw new Error("Private or local website addresses are not supported.");
    }

    url.protocol = "https:";
    return url;
}

function isWordPressComHost(hostname) {
    return hostname === "wordpress.com" || hostname.endsWith(".wordpress.com");
}

export function buildWordPressPostsUrls(site) {
    const siteUrl = parsePublicHttpsUrl(site);
    const basePath = siteUrl.pathname.replace(/\/+$/, "");
    const wpRestUrl = new URL(siteUrl.origin);
    wpRestUrl.pathname = `${basePath}/wp-json/wp/v2/posts`;
    wpRestUrl.searchParams.set("per_page", "5");
    wpRestUrl.searchParams.set("_fields", "date,link,title,excerpt");

    const wpComUrl = new URL(
        `/rest/v1.1/sites/${encodeURIComponent(siteUrl.hostname)}/posts/`,
        "https://public-api.wordpress.com"
    );
    wpComUrl.searchParams.set("number", "5");

    return isWordPressComHost(siteUrl.hostname)
        ? [wpComUrl.href, wpRestUrl.href]
        : [wpRestUrl.href, wpComUrl.href];
}

export function buildWordPressComSiteUrls(site) {
    const cleanSite = typeof site === "string" ? site.trim() : "";
    if (/^\d+$/.test(cleanSite)) {
        return {
            siteUrl: `https://public-api.wordpress.com/rest/v1.1/sites/${cleanSite}`,
            postsUrl: `https://public-api.wordpress.com/rest/v1.1/sites/${cleanSite}/posts/?number=1`
        };
    }

    const siteUrl = parsePublicHttpsUrl(cleanSite);
    const apiSite = `https://public-api.wordpress.com/rest/v1.1/sites/${encodeURIComponent(siteUrl.hostname)}`;
    return {
        siteUrl: apiSite,
        postsUrl: `${apiSite}/posts/?number=1`
    };
}

export function buildWordPressOembedUrl(value) {
    const postUrl = parsePublicHttpsUrl(value);
    postUrl.hash = "";
    const endpoint = new URL("/wp-json/oembed/1.0/embed", postUrl.origin);
    endpoint.searchParams.set("url", postUrl.href);
    return { postUrl: postUrl.href, endpointUrl: endpoint.href };
}

export function buildWordPressDirectorySearchUrl(type, search) {
    if (!["plugin", "theme"].includes(type)) throw new Error("Unknown WordPress directory.");
    const endpoint = new URL(`https://api.wordpress.org/${type}s/info/1.2/`);
    endpoint.searchParams.set("action", `query_${type}s`);
    endpoint.searchParams.set("request[search]", search);
    endpoint.searchParams.set("request[per_page]", "10");
    return endpoint.href;
}

export function buildWordPressDirectoryInfoUrl(type, slug) {
    if (!["plugin", "theme"].includes(type)) throw new Error("Unknown WordPress directory.");
    const endpoint = new URL(`https://api.wordpress.org/${type}s/info/1.2/`);
    endpoint.searchParams.set("action", `${type}_information`);
    endpoint.searchParams.set("request[slug]", slug);
    return endpoint.href;
}

export function findWordPressDirectoryMatch(items, search) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const normalized = search.trim().toLowerCase();
    const slug = normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return items.find(item => item.slug?.toLowerCase() === slug)
        || items.find(item => item.name?.trim().toLowerCase() === normalized)
        || items[0];
}

export function getWordPressDirectoryAlternatives(items, selectedSlug, limit = 4) {
    if (!Array.isArray(items) || !Number.isInteger(limit) || limit < 1) return [];
    return items
        .filter(item => item?.slug && item.slug !== selectedSlug)
        .slice(0, limit);
}

export function normalizeWordPressAssetUrl(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
        const url = new URL(value.trim().startsWith("//") ? `https:${value.trim()}` : value.trim());
        const trustedHost = url.hostname === "ts.w.org"
            || url.hostname.endsWith(".w.org")
            || url.hostname === "wordpress.org"
            || url.hostname.endsWith(".wordpress.org");
        return url.protocol === "https:" && trustedHost && !url.username && !url.password
            ? url.href
            : "";
    } catch {
        return "";
    }
}

export async function hashGravatarEmail(email, cryptoApi = globalThis.crypto) {
    const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        throw new Error("Enter a valid email address for the Gravatar lookup.");
    }
    if (!cryptoApi?.subtle) throw new Error("Secure browser hashing is not available.");

    const digest = await cryptoApi.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
