import assert from "node:assert/strict";
import test from "node:test";
import { fetchBingSearchResults, parseBingSearchResults } from "../omnimodel/search.js";

test("Bing result parser extracts titles, decoded snippets, and result URLs", () => {
    const html = `
      <li class="b_algo">
        <h2><a href="https://example.com/article?a=1&amp;b=2">A <em>useful</em> &amp; clear result</a></h2>
        <div class="b_caption"><p>Details &quot;here&quot; &#39;now&#39;.</p></div>
      </li>
      <li class="b_algo">
        <h2><a href="https://example.org/">Second result</a></h2>
        <p>Fallback snippet.</p>
      </li>`;

    assert.deepEqual(parseBingSearchResults(html), [
        {
            title: "A useful & clear result",
            url: "https://example.com/article?a=1&b=2",
            snippet: "Details \"here\" 'now'."
        },
        {
            title: "Second result",
            url: "https://example.org/",
            snippet: "Fallback snippet."
        }
    ]);
});

test("Bing result parser decodes Bing redirect URLs and honors the result limit", () => {
    const target = "https://example.com/a?x=1";
    const encodedTarget = Buffer.from(target).toString("base64").replace(/=+$/, "");
    const html = `<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=a1${encodedTarget}">First</a></h2></li>
      <li class="b_algo"><h2><a href="https://example.org/">Second</a></h2></li>`;

    assert.deepEqual(parseBingSearchResults(html, 1), [
        { title: "First", url: target, snippet: "" }
    ]);
});

test("Bing result parser ignores malformed entries and empty pages", () => {
    const html = `<li class="b_algo"><h2>No link</h2></li>
      <li class="b_algo"><h2><a href="/relative">No absolute URL</a></h2></li>`;

    assert.deepEqual(parseBingSearchResults(html), []);
    assert.deepEqual(parseBingSearchResults("not a search result page"), []);
});

test("interactive Bing search uses only the bounded VAII proxy", async () => {
    const calls = [];
    const html = '<li class="b_algo"><h2><a href="https://example.com/">Result</a></h2></li>';
    const results = await fetchBingSearchResults("useful search", async (url, options) => {
        calls.push({ url, options });
        return {
            ok: true,
            async json() {
                return { contents: html };
            }
        };
    });

    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /^\/api\/proxy\?url=/);
    assert.ok(calls[0].options.signal instanceof AbortSignal);
    assert.deepEqual(results, [{ title: "Result", url: "https://example.com/", snippet: "" }]);
});

test("interactive Bing search reports proxy errors without falling back to other gateways", async () => {
    let calls = 0;
    await assert.rejects(
        fetchBingSearchResults("slow search", async () => {
            calls += 1;
            return {
                ok: false,
                status: 500,
                async json() {
                    return { message: "Upstream timed out." };
                }
            };
        }),
        /Upstream timed out/
    );
    assert.equal(calls, 1);
});
