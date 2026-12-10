import assert from "node:assert/strict";
import test from "node:test";
import { resolveCryptoAsset } from "../crypto.js";

test("Bitcoin aliases resolve to CoinGecko's canonical Bitcoin ID instead of name-matching tokens", () => {
    const misleadingSearchResults = [
        { id: "harrypotterobamasonic10inu", name: "HarryPotterObamaSonic10Inu", symbol: "bitcoin", market_cap_rank: 500 }
    ];

    assert.deepEqual(resolveCryptoAsset("bitcoin", misleadingSearchResults), {
        id: "bitcoin",
        name: "Bitcoin"
    });
    assert.deepEqual(resolveCryptoAsset("BTC", misleadingSearchResults), {
        id: "bitcoin",
        name: "Bitcoin"
    });
});

test("canonical Ethereum and Solana aliases resolve to their CoinGecko IDs", () => {
    assert.equal(resolveCryptoAsset("ethereum").id, "ethereum");
    assert.equal(resolveCryptoAsset("ETH").id, "ethereum");
    assert.equal(resolveCryptoAsset("solana").id, "solana");
    assert.equal(resolveCryptoAsset("SOL").id, "solana");
});

test("other crypto queries require an exact ticker match and prefer market-cap rank", () => {
    const results = [
        { id: "token-a", symbol: "xyz", market_cap_rank: 200 },
        { id: "name-only-match", name: "XYZ Coin", symbol: "other", market_cap_rank: 1 },
        { id: "token-b", symbol: "XYZ", market_cap_rank: 20 }
    ];

    assert.equal(resolveCryptoAsset("xyz", results).id, "token-b");
    assert.equal(resolveCryptoAsset("missing", results), null);
});
