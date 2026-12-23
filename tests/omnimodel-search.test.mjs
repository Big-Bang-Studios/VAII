import assert from "node:assert/strict";
import test from "node:test";
import { parseBingSearchResults } from "../omnimodel/search.js";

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
