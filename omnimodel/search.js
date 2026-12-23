function decodeHtmlEntities(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|nbsp|lt|gt);/gi, (match, entity) => {
    const normalized = entity.toLowerCase();
    if (normalized === "amp") return "&";
    if (normalized === "quot") return "\"";
    if (normalized === "apos" || normalized === "#39") return "'";
    if (normalized === "nbsp") return " ";
    if (normalized === "lt") return "<";
    if (normalized === "gt") return ">";
    const codePoint = normalized.startsWith("#x")
      ? parseInt(normalized.slice(2), 16)
      : parseInt(normalized.slice(1), 10);
    return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
      ? String.fromCodePoint(codePoint)
      : match;
  });
}

function cleanHtmlText(value) {
  return decodeHtmlEntities(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeBingRedirectUrl(href) {
  try {
    const url = new URL(decodeHtmlEntities(href));
    const redirect = url.searchParams.get("u");
    if (url.hostname.endsWith("bing.com") && redirect?.startsWith("a1")) {
      const base64 = redirect.slice(2).replace(/ /g, "+").replace(/-/g, "+").replace(/_/g, "/");
      const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
      const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    return url.href;
  } catch {
    return decodeHtmlEntities(href);
  }
}

export function parseBingSearchResults(html, limit = 5) {
  const results = [];
  const resultRegex = /<li\b[^>]*class=(["'])[^"']*\bb_algo\b[^"']*\1[^>]*>([\s\S]*?)<\/li>/gi;
  let resultMatch;

  while (results.length < limit && (resultMatch = resultRegex.exec(html)) !== null) {
    const resultHtml = resultMatch[2];
    const titleMatch = resultHtml.match(/<h2\b[^>]*>[\s\S]*?<a\b[^>]*href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h2>/i);
    if (!titleMatch) continue;

    const title = cleanHtmlText(titleMatch[3]);
    const url = decodeBingRedirectUrl(titleMatch[2]);
    const snippetMatch = resultHtml.match(/<div\b[^>]*class=(["'])[^"']*\bb_caption\b[^"']*\1[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i)
      || resultHtml.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = snippetMatch
      ? cleanHtmlText(snippetMatch[2] ?? snippetMatch[1])
      : "";

    if (title && url.startsWith("http")) results.push({ title, url, snippet });
  }

  return results;
}

export async function fetchBingSearchResults(query, fetchImpl = globalThis.fetch) {
  const searchUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
  const proxyUrl = `/api/proxy?url=${encodeURIComponent(searchUrl)}`;
  const response = await fetchImpl(proxyUrl, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(9_000)
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.message || payload.error || `Search proxy returned HTTP ${response.status}.`);
  }
  if (typeof payload.contents !== "string") {
    throw new Error("Search proxy returned an unsupported response.");
  }

  const results = parseBingSearchResults(payload.contents);
  if (!results.length) throw new Error(`Bing returned no parseable results for "${query}".`);
  return results;
}
