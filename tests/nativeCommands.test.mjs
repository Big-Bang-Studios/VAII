import assert from "node:assert/strict";
import test from "node:test";
import {
    autocorrectNativeCommandQuery,
    getNativeCommandDefinitions,
    getNativeCommandSuggestions,
    getNativeCommandSyntaxIssue,
    normalizeNativeCommand
} from "../nativeCommands.js";

test("native command aliases normalize to supported command syntax", () => {
    assert.equal(normalizeNativeCommand("fx 50 GBP to JPY"), "convert 50 GBP to JPY");
    assert.equal(normalizeNativeCommand("calculator 25 * 4"), "25 * 4");
    assert.equal(normalizeNativeCommand("flag Japan"), "country Japan");
    assert.equal(normalizeNativeCommand("forecast Tokyo"), "weather Tokyo");
    assert.equal(normalizeNativeCommand("weather report Tokyo"), "weather Tokyo");
    assert.equal(normalizeNativeCommand("random activity"), "bored");
    assert.equal(normalizeNativeCommand("classroom"), "school");
    assert.equal(normalizeNativeCommand("vaii build"), "vaii build");
    assert.equal(normalizeNativeCommand("vaii-build"), "vaii build");
    assert.equal(normalizeNativeCommand("build"), "vaii build");
    assert.equal(normalizeNativeCommand("omnimodel"), "vaii build");
    assert.equal(normalizeNativeCommand("omni model"), "vaii build");
    assert.equal(getNativeCommandSyntaxIssue("vaii build"), null);
    assert.equal(normalizeNativeCommand("map Tokyo"), "map of Tokyo");
    assert.equal(normalizeNativeCommand("show map of Paris"), "show map Paris");
    assert.equal(normalizeNativeCommand("notes"), "show notes");
    assert.equal(normalizeNativeCommand("animation Naruto"), "anime Naruto");
    assert.equal(normalizeNativeCommand("comic Berserk"), "manga Berserk");
    assert.equal(normalizeNativeCommand("predict age Alex"), "age Alex");
    assert.equal(normalizeNativeCommand("remember to call mom"), "note: to call mom");
    assert.equal(normalizeNativeCommand("random cocktail"), "random drink");
    assert.equal(normalizeNativeCommand("shorturl https://example.com"), "shorten https://example.com");
    assert.equal(normalizeNativeCommand("unshorten https://is.gd/example"), "expand https://is.gd/example");
    assert.equal(normalizeNativeCommand("countdown 5m"), "timer 5m");
    assert.equal(normalizeNativeCommand("contact"), "chat");
    assert.equal(normalizeNativeCommand("aircraft UAL420"), "flight UAL420");
    assert.equal(normalizeNativeCommand("server hypixel.net"), "mc hypixel.net");
    assert.equal(normalizeNativeCommand("shop headphones"), "ebay headphones");
    assert.equal(normalizeNativeCommand("play Blinding Lights"), "play Blinding Lights");
    assert.equal(normalizeNativeCommand("where is the iss"), "where is the iss");
});

test("WordPress dashboard and features normalize as separate commands", () => {
    assert.equal(normalizeNativeCommand("wp"), "wp");
    assert.equal(normalizeNativeCommand("wp plugin WooCommerce"), "wp plugin WooCommerce");
    assert.equal(normalizeNativeCommand("plugin lookup WooCommerce"), "wp plugin WooCommerce");
    assert.equal(normalizeNativeCommand("wp theme Astra"), "wp theme Astra");
    assert.equal(normalizeNativeCommand("wp posts techcrunch.com"), "wp posts techcrunch.com");
    assert.equal(normalizeNativeCommand("wp site example.wordpress.com"), "wp site example.wordpress.com");
    assert.equal(normalizeNativeCommand("wp oembed https://example.com/post"), "wp oembed https://example.com/post");
    assert.equal(normalizeNativeCommand("wp salts"), "wp salts");
    assert.equal(normalizeNativeCommand("gravatar name@example.com"), "gravatar name@example.com");
    assert.equal(getNativeCommandSyntaxIssue("wp"), null);
    assert.equal(getNativeCommandSyntaxIssue("wp plugin")?.syntax, "wp plugin [plugin name]");
    assert.equal(getNativeCommandSyntaxIssue("wp plugin name"), null);
    assert.equal(getNativeCommandSyntaxIssue("wp salts now")?.syntax, "wp salts");
});

test("natural-language aliases execute the matching dictionary, weather, time, and joke commands", () => {
    assert.equal(normalizeNativeCommand("meaning of ephemeral"), "define ephemeral");
    assert.equal(normalizeNativeCommand("definition of serendipity"), "define serendipity");
    assert.equal(normalizeNativeCommand("what is the meaning of concise"), "define concise");
    assert.equal(normalizeNativeCommand("what does concise mean?"), "define concise");
    assert.equal(normalizeNativeCommand("define the word lucid"), "define lucid");
    assert.equal(normalizeNativeCommand("weather in London"), "weather London");
    assert.equal(normalizeNativeCommand("forecast for Toronto"), "weather Toronto");
    assert.equal(normalizeNativeCommand("what's the weather in Paris"), "weather Paris");
    assert.equal(normalizeNativeCommand("what time is it in Tokyo"), "time in Tokyo");
    assert.equal(normalizeNativeCommand("show me a map of Paris"), "map of Paris");
    assert.equal(normalizeNativeCommand("current time in Tokyo"), "time in Tokyo");
    assert.equal(normalizeNativeCommand("what's the temperature in Paris"), "weather Paris");
    assert.equal(normalizeNativeCommand("tell me about country Japan"), "country Japan");
    assert.equal(normalizeNativeCommand("flag for Canada"), "country Canada");
    assert.equal(normalizeNativeCommand("tell me something funny"), "joke");
    assert.equal(normalizeNativeCommand("latest news about science"), "news about science");
    assert.equal(normalizeNativeCommand("random joke"), "joke");
    assert.equal(getNativeCommandSyntaxIssue("meaning of"), getNativeCommandSyntaxIssue("define"));
});

test("YouTube and Hacker News aliases normalize to their executable commands", () => {
    for (const alias of ["youtube", "yt", "video", "search youtube"]) {
        assert.equal(normalizeNativeCommand(`${alias} ai tools`), "youtube ai tools");
        assert.equal(getNativeCommandSyntaxIssue(alias)?.syntax, "youtube [search terms]");
    }

    for (const alias of ["hn", "hackernews", "hacker news"]) {
        assert.equal(normalizeNativeCommand(`${alias} ai`), "hn ai");
        assert.equal(normalizeNativeCommand(alias), "hn");
        assert.equal(getNativeCommandSyntaxIssue(alias), null);
    }
    assert.ok(getNativeCommandSuggestions("youtube").includes("search youtube "));
    assert.ok(getNativeCommandSuggestions("hn").includes("hacker news"));
});

test("autocorrect uses all command aliases from the registry", () => {
    assert.equal(autocorrectNativeCommandQuery("cocktial Margarita"), "cocktail Margarita");
    assert.equal(normalizeNativeCommand(autocorrectNativeCommandQuery("cocktial Margarita")), "drink Margarita");
    assert.equal(autocorrectNativeCommandQuery("defintion of lucid"), "definition of lucid");
    assert.equal(normalizeNativeCommand(autocorrectNativeCommandQuery("defintion of lucid")), "define lucid");
    assert.equal(autocorrectNativeCommandQuery("weaher in London"), "weather in London");
    assert.equal(normalizeNativeCommand(autocorrectNativeCommandQuery("weaher in London")), "weather London");
    assert.equal(autocorrectNativeCommandQuery("shwo me a map of Paris"), "show me a map of Paris");
    assert.equal(normalizeNativeCommand(autocorrectNativeCommandQuery("youtub videos cats")), "youtube videos cats");
    assert.equal(normalizeNativeCommand(autocorrectNativeCommandQuery("hacker new ai")), "hn ai");
});

test("autocorrect recognizes misspelled commands inside natural-language requests", () => {
    const cases = [
        ["Please tell me what's the weaher in London?", "weather London"],
        ["Can you show a map of Tokyo?", "map of Tokyo"],
        ["Could you tell me a joke?", "joke"],
        ["Hey, can you please define the word serendipity?", "define serendipity"],
        ["Please find the weather in Paris", "weather Paris"],
        ["I want to know the current time in London", "time in London"]
    ];

    for (const [request, expected] of cases) {
        assert.equal(normalizeNativeCommand(autocorrectNativeCommandQuery(request)), expected, request);
    }
    assert.equal(
        autocorrectNativeCommandQuery("Can you help me with this sentence?"),
        "Can you help me with this sentence?"
    );
});

test("Mars rover and solar location commands are suggested and autocorrected", () => {
    const marsSuggestions = getNativeCommandSuggestions("mars");
    for (const alias of ["mars", "rover", "curiosity", "perseverance", "percy"]) {
        assert.ok(marsSuggestions.includes(alias), `${alias} should be suggested`);
    }

    assert.equal(autocorrectNativeCommandQuery("perseverence"), "perseverance");
    assert.equal(normalizeNativeCommand("perseverance"), "perseverance");
    assert.equal(normalizeNativeCommand("mars perseverance"), "mars perseverance");

    assert.ok(getNativeCommandSuggestions("sol").includes("solar "));
    assert.equal(autocorrectNativeCommandQuery("solra Paris"), "solar Paris");
    assert.equal(normalizeNativeCommand("solar Paris"), "solar Paris");
    assert.equal(getNativeCommandSyntaxIssue("solar")?.syntax, "solar [city]");
    assert.equal(getNativeCommandSyntaxIssue("solar Paris"), null);
});

test("slash-prefixed forms work for registered commands", () => {
    assert.equal(normalizeNativeCommand("/dns example.com"), "dns example.com");
    assert.equal(normalizeNativeCommand("/weather London"), "weather London");
    assert.equal(normalizeNativeCommand("/spacex"), "launches");
    assert.equal(normalizeNativeCommand("/unshorten https://is.gd/example"), "expand https://is.gd/example");
});

test("syntax help identifies missing arguments and unexpected arguments", () => {
    assert.equal(getNativeCommandSyntaxIssue("dns"), getNativeCommandSyntaxIssue("dig"));
    assert.deepEqual(getNativeCommandSyntaxIssue("dns"), {
        aliases: ["dns", "dig", "nslookup"],
        syntax: "dns [domain]",
        examples: ["dns google.com", "dig github.com"],
        mode: "argument"
    });
    assert.equal(getNativeCommandSyntaxIssue("battery extra")?.syntax, "battery");
    assert.equal(getNativeCommandSyntaxIssue("dns example.com"), null);
    assert.equal(getNativeCommandSyntaxIssue("battery"), null);
    assert.equal(getNativeCommandSyntaxIssue("school extra")?.syntax, "school");
});

test("autocomplete suggests registered aliases", () => {
    const suggestions = getNativeCommandSuggestions("/mc");
    assert.ok(suggestions.includes("mc "));
    assert.ok(suggestions.includes("minecraft "));
    assert.ok(getNativeCommandSuggestions("w").includes("weather"));
});

test("every registered command alias normalizes without falling into the syntax error path", () => {
    for (const command of getNativeCommandDefinitions()) {
        assert.ok(command.aliases.length > 0, `${command.aliases[0]} should have at least one alias`);
        for (const alias of command.aliases) {
            const query = command.mode === "argument" ? `${alias} example` : alias;
            assert.equal(getNativeCommandSyntaxIssue(query), null, `${alias} should not show syntax help`);
            assert.ok(normalizeNativeCommand(query).trim(), `${alias} should produce an executable query`);
        }
    }
});
