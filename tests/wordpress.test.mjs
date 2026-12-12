import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import {
    buildWordPressComSiteUrls,
    buildWordPressDirectoryInfoUrl,
    buildWordPressDirectorySearchUrl,
    buildWordPressOembedUrl,
    buildWordPressPostsUrls,
    findWordPressDirectoryMatch,
    getWordPressDirectoryAlternatives,
    normalizeWordPressAssetUrl,
    hashGravatarEmail
} from "../wordpress.js";

test("builds public WordPress REST and WordPress.com post URLs", () => {
    const [selfHosted, publicApi] = buildWordPressPostsUrls("https://techcrunch.com");
    assert.equal(new URL(selfHosted).pathname, "/wp-json/wp/v2/posts");
    assert.equal(new URL(selfHosted).searchParams.get("per_page"), "5");
    assert.equal(new URL(publicApi).hostname, "public-api.wordpress.com");

    const [wpComPosts] = buildWordPressPostsUrls("en.blog.wordpress.com");
    assert.match(wpComPosts, /^https:\/\/public-api\.wordpress\.com\/rest\/v1\.1\/sites\//);

    const siteUrls = buildWordPressComSiteUrls("example.wordpress.com");
    assert.match(siteUrls.siteUrl, /\/sites\/example\.wordpress\.com$/);
    assert.match(siteUrls.postsUrl, /posts\/\?number=1$/);
});

test("builds safe directory search, details, and post oEmbed requests", () => {
    const pluginSearch = new URL(buildWordPressDirectorySearchUrl("plugin", "WooCommerce"));
    assert.equal(pluginSearch.hostname, "api.wordpress.org");
    assert.equal(pluginSearch.searchParams.get("action"), "query_plugins");
    assert.equal(pluginSearch.searchParams.get("request[search]"), "WooCommerce");

    const themeInfo = new URL(buildWordPressDirectoryInfoUrl("theme", "astra"));
    assert.equal(themeInfo.searchParams.get("action"), "theme_information");
    assert.equal(themeInfo.searchParams.get("request[slug]"), "astra");

    const { postUrl, endpointUrl } = buildWordPressOembedUrl("http://example.com/post#comments");
    assert.equal(postUrl, "https://example.com/post");
    assert.equal(new URL(endpointUrl).pathname, "/wp-json/oembed/1.0/embed");
    assert.equal(new URL(endpointUrl).searchParams.get("url"), postUrl);
});

test("selects exact directory matches and validates public site inputs", () => {
    const results = [
        { name: "WooCommerce Extra", slug: "woocommerce-extra" },
        { name: "WooCommerce", slug: "woocommerce" }
    ];
    assert.equal(findWordPressDirectoryMatch(results, "WooCommerce").slug, "woocommerce");
    assert.throws(() => buildWordPressPostsUrls("localhost"), /Private or local/);
    assert.throws(() => buildWordPressPostsUrls("http://127.0.0.1"), /Private or local/);
    assert.throws(() => buildWordPressOembedUrl("javascript:alert(1)"), /valid public website/);
});

test("lists a bounded set of directory alternatives without repeating the primary result", () => {
    const items = Array.from({ length: 7 }, (_, index) => ({
        slug: `plugin-${index}`,
        name: `Plugin ${index}`
    }));

    assert.deepEqual(
        getWordPressDirectoryAlternatives(items, "plugin-0").map(item => item.slug),
        ["plugin-1", "plugin-2", "plugin-3", "plugin-4"]
    );
    assert.deepEqual(getWordPressDirectoryAlternatives(items, "plugin-0", 2).map(item => item.slug), [
        "plugin-1",
        "plugin-2"
    ]);
});

test("normalizes WordPress theme screenshots and rejects untrusted image hosts", () => {
    assert.equal(
        normalizeWordPressAssetUrl("//ts.w.org/wp-content/themes/astra/screenshot.jpg"),
        "https://ts.w.org/wp-content/themes/astra/screenshot.jpg"
    );
    assert.equal(normalizeWordPressAssetUrl("https://example.com/image.jpg"), "");
    assert.equal(normalizeWordPressAssetUrl("javascript:alert(1)"), "");
});

test("hashes Gravatar emails locally using normalized SHA-256 input", async () => {
    const plainHash = await hashGravatarEmail("placeholder@example.invalid", webcrypto);
    const normalizedHash = await hashGravatarEmail("  PLACEHOLDER@example.invalid ", webcrypto);
    assert.equal(plainHash, "34aeb9fb3be8b407bdd0beb712d571974bbddbb5bfc0e41cb666331ee5fcc47b");
    assert.equal(normalizedHash, plainHash);
    await assert.rejects(() => hashGravatarEmail("not-an-email", webcrypto), /valid email address/);
});
