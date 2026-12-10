const CANONICAL_COIN_ALIASES = Object.freeze({
    btc: { id: "bitcoin", name: "Bitcoin" },
    bitcoin: { id: "bitcoin", name: "Bitcoin" },
    eth: { id: "ethereum", name: "Ethereum" },
    ethereum: { id: "ethereum", name: "Ethereum" },
    sol: { id: "solana", name: "Solana" },
    solana: { id: "solana", name: "Solana" }
});

export function resolveCryptoAsset(query, searchResults = []) {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return null;

    const canonicalCoin = CANONICAL_COIN_ALIASES[normalizedQuery];
    if (canonicalCoin) return canonicalCoin;

    return searchResults
        .filter(coin => coin.symbol?.toLowerCase() === normalizedQuery)
        .sort((a, b) => (a.market_cap_rank || Infinity) - (b.market_cap_rank || Infinity))[0] || null;
}
