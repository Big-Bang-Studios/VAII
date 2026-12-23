// api/cron.js
import { timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function isPublicAddress(address) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && (b === 168 || (b === 0 && c === 0) || (b === 0 && c === 2)))
      || (a === 198 && (b === 18 || b === 19 || b === 51))
      || (a === 203 && b === 0 && c === 113));
  }
  if (isIP(address) === 6) {
    const normalized = address.toLowerCase();
    const firstHextet = parseInt(normalized.split(":")[0] || "0", 16);
    return firstHextet >= 0x2000 && firstHextet <= 0x3fff
      && !normalized.startsWith("2001:db8:")
      && !normalized.startsWith("2002:");
  }
  return false;
}

async function validatePublicWebUrl(targetUrl) {
  const url = new URL(targetUrl);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password
    || (url.port && url.port !== "80" && url.port !== "443")) {
    throw new Error("Only public HTTP(S) pages on standard ports can be fetched.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost")
    || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Private and local addresses cannot be fetched.");
  }
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("The requested host does not resolve exclusively to public IP addresses.");
  }
  return url;
}

export default async function handler(req, res) {
  try {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return res.status(405).json({ error: "Method not allowed." });
    }

    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) return res.status(503).json({ error: "CRON_SECRET is not configured." });

    const authHeader = req.headers.authorization;
    const suppliedSecret = typeof authHeader === "string" && authHeader.startsWith("Bearer ")
      ? Buffer.from(authHeader.slice(7))
      : Buffer.alloc(0);
    const expectedSecret = Buffer.from(cronSecret);
    if (suppliedSecret.length !== expectedSecret.length || !timingSafeEqual(suppliedSecret, expectedSecret)) {
      return res.status(401).json({ error: "Unauthorized cron execution." });
    }

    const rawKvUrl = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "";
    const rawKvToken = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "";
    const kvUrl = rawKvUrl.trim();
    const kvToken = rawKvToken.trim();

    if (!kvUrl || !kvToken) {
      return res.status(503).json({
        error: "Redis KV environment variables missing. Configure KV_REST_API_URL and KV_REST_API_TOKEN in Vercel."
      });
    }

    async function kvCmd(...args) {
      const response = await fetch(kvUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${kvToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) throw new Error(`KV returned HTTP ${response.status}.`);
      const data = await response.json();
      if (data.error) throw new Error(`KV command failed: ${data.error}`);
      return data.result;
    }

    // --- NATIVE AGENT TOOLS ---
    async function agentGetTime(timezone = "America/New_York") {
      try {
        const now = new Date();
        const formatted = new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
          dateStyle: "full",
          timeStyle: "long"
        }).format(now);
        return `Current Date & Time (${timezone}): ${formatted} [ISO: ${now.toISOString()}]`;
      } catch (e) {
        return `Error retrieving time for timezone "${timezone}": ${e.message}`;
      }
    }

    async function agentGetWeather(location = "London", unit = "F") {
      try {
        const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&language=en&format=json`);
        if (!geoRes.ok) return `Geocoding lookup failed for "${location}".`;
        const geoData = await geoRes.json();
        if (!geoData.results || !geoData.results.length) {
          return `Location "${location}" not found.`;
        }
        const { latitude, longitude, name, admin1, country } = geoData.results[0];
        
        const isFahrenheit = String(unit).toUpperCase().includes("F");
        const tempQuery = isFahrenheit ? "&temperature_unit=fahrenheit&wind_speed_unit=mph" : "";
        const tempSymbol = isFahrenheit ? "°F" : "°C";
        const windSymbol = isFahrenheit ? "mph" : "km/h";

        const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m${tempQuery}&timezone=auto`);
        if (!weatherRes.ok) return `Weather lookup failed for "${location}".`;
        const wData = await weatherRes.json();
        const cur = wData.current;
        return `Weather for ${name}${admin1 ? ', ' + admin1 : ''}, ${country}:
- Temperature: ${cur.temperature_2m}${tempSymbol} (Feels like: ${cur.apparent_temperature}${tempSymbol})
- Relative Humidity: ${cur.relative_humidity_2m}%
- Wind Speed: ${cur.wind_speed_10m} ${windSymbol}
- Precipitation: ${cur.precipitation} mm
- Recorded At: ${cur.time} (${wData.timezone})`;
      } catch (err) {
        return `Weather fetch error: ${err.message}`;
      }
    }

    async function agentWebFetch(targetUrl) {
      try {
        const url = await validatePublicWebUrl(targetUrl);
        const response = await fetch(url, {
          method: "GET",
          redirect: "error",
          headers: { Accept: "text/html,text/plain,application/json" },
          signal: AbortSignal.timeout(10_000)
        });
        if (!response.ok) return `Failed to fetch URL: HTTP ${response.status}`;
        const length = Number(response.headers.get("content-length"));
        if (Number.isFinite(length) && length > 500_000) return "Failed to fetch URL: response is too large.";
        const text = (await response.text()).slice(0, 500_000);
        return text
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
          .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 2500);
      } catch (error) {
        return `Failed to fetch URL: ${error.message}`;
      }
    }

    async function agentWebSearch(query) {
      try {
        const stopWords = new Set([
          "what", "is", "the", "a", "an", "how", "to", "do", "i", "can", "for", 
          "in", "of", "on", "and", "tell", "me", "about", "please", "find", "show"
        ]);
        const words = query.replace(/[^\w\s.-]/g, "").trim().split(/\s+/);
        const meaningfulWords = words.filter(w => !stopWords.has(w.toLowerCase()));
        const cleanQuery = (meaningfulWords.length > 0 ? meaningfulWords.slice(0, 5) : words.slice(0, 4)).join(" ");

        const encoded = encodeURIComponent(cleanQuery);
        const googleUrl = `https://www.google.com/search?q=${encoded}&hl=en&gl=us&num=7`;
        const res = await fetch(googleUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9"
          }
        });

        if (res.ok) {
          const html = await res.text();
          const blockRegex = /<div class="(?:MjjYud|g|tF2C2)"[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<a[^>]+href="(https?:\/\/[^"]+)"[\s\S]*?(?:<div class="VwiC3b[^"]*"[^>]*>([\s\S]*?)<\/div>|)/g;
          let match;
          const results = [];

          while ((match = blockRegex.exec(html)) !== null && results.length < 5) {
            const title = match[1].replace(/<[^>]+>/g, "").trim();
            const href = match[2];
            const rawSnippet = match[3] ? match[3].replace(/<[^>]+>/g, "").trim() : "";
            const snippet = rawSnippet ? rawSnippet : "No description.";
            if (title && href && !href.includes("google.com/search")) {
              results.push(`• **${title}**: ${snippet} (${href})`);
            }
          }
          if (results.length) return results.join("\n\n");
        }

        const ddgUrl = `https://html.duckduckgo.com/html/?q=${encoded}`;
        const ddgRes = await fetch(ddgUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          }
        });

        if (ddgRes.ok) {
          const ddgHtml = await ddgRes.text();
          const snippetMatches = [...ddgHtml.matchAll(/class="result__snippet[^"]*">([\s\S]*?)<\/a>/g)];
          let results = [];
          for (let i = 0; i < Math.min(snippetMatches.length, 5); i++) {
            const snippet = snippetMatches[i][1].replace(/<[^>]+>/g, "").trim();
            if (snippet) results.push(`• ${snippet}`);
          }
          if (results.length) return results.join("\n\n");
        }

        return `No direct search matches found for "${cleanQuery}".`;
      } catch (err) {
        return `Search error: ${err.message}`;
      }
    }

    function getCronSystemPrompt(customRules, currentFilesContext, availableMemoryKeys, userProfileContext) {
      const activeRules = customRules ? customRules : "";
      const profileSafe = userProfileContext ? userProfileContext : {};
      const activeLocation = profileSafe.location ? profileSafe.location : "Miami, FL";
      const activeUnit = profileSafe.tempUnit ? profileSafe.tempUnit : "F";
      const activeTz = profileSafe.timezone ? profileSafe.timezone : "America/New_York";

      return `You are an autonomous assistant executing the user's scheduled task on the background serverless cron worker.
User custom instructions: ${activeRules}

USER CONTEXT:
${JSON.stringify(profileSafe, null, 2)}

PRIMARY WORKSPACE FILES:
${currentFilesContext}

[AVAILABLE LONG-TERM MEMORY KEYS]:
${JSON.stringify(availableMemoryKeys)}

PLATFORM & CREDENTIAL ISOLATION:
- Match filenames explicitly to prevent cross-service leaks.

EXTERNAL ACTION SAFETY:
- Do not create accounts, send messages, post data, or modify external services.
- Only use the explicitly listed read-only public information tools. Explain when the user must perform an external action themselves.

WEB SEARCH QUERY DIRECTIVE:
- Use concise, keyword-focused search queries.
- Strip conversational filler and question phrases ("what is the", "how do i", "can you show me").
- Focus strictly on key entities (e.g. "recipe chocolate chip cookies" instead of "what is the recipe for chocolate chip cookies").

WEB SEARCH DISCIPLINE:
   - When searching for a platform, use short search queries of 1 to 4 keywords. Do NOT combine multi-sentence keywords into search queries.

TEACHING & EXAMPLES WRAPPER PROTOCOL:
- When demonstrating or explaining tools without executing, use:
\`\`\`example_snippet
{"action": "...", ...}
\`\`\`
Never use \`\`\`tool_call or \`\`\`filepath: for demonstrative code!

LINE-BASED FILE EDITING:
- Inspect with "read_file_lines" and patch with "edit_file_lines".

AVAILABLE TOOL ACTIONS:
1. Multi-Step Plan:
\`\`\`agent_plan
["Step 1: description", "Step 2: description"]
\`\`\`

2. Read File Lines:
\`\`\`tool_call
{"action": "read_file_lines", "filename": "index.html", "startLine": 1, "endLine": 40}
\`\`\`

3. Edit Specific Lines:
\`\`\`tool_call
{"action": "edit_file_lines", "filename": "index.html", "startLine": 10, "endLine": 20, "newContent": "replacement code"}
\`\`\`

4. Full File Creation / Overwrite:
\`\`\`tool_call
{"action": "create_file", "filename": "filename.ext", "content": "..."}
\`\`\`

5. Web Search:
\`\`\`tool_call
{"action": "web_search", "query": "concise query"}
\`\`\`

6. Read-Only Web Fetch:
\`\`\`tool_call
{"action": "web_fetch", "url": "https://example.com/docs"}
\`\`\`

7. Explicit Goal Complete:
\`\`\`tool_call
{"action": "finish", "message": "Objective completed successfully."}
\`\`\`

9. Read Specific Long-Term Memory:
\`\`\`tool_call
{"action": "read_longterm_memory", "key": "memory_key"}
\`\`\`

10. Save to Long-Term Memory:
\`\`\`tool_call
{"action": "save_to_longterm_memory", "key": "memory_key", "content": "Data to store..."}
\`\`\`

11. Save User Profile Details:
\`\`\`tool_call
{"action": "save_user_profile", "updates": {"location": "...", "timezone": "...", "tempUnit": "F", "role": "...", "projects": "..."}}
\`\`\`

12. Remove Temporary Continuation Schedules:
\`\`\`tool_call
{"action": "remove_temp_schedules"}
\`\`\`

13. Set Autonomous Recurring Schedule:
\`\`\`tool_call
{"action": "set_schedule", "id": "task_id", "intervalMinutes": 30, "prompt": "Your recurring task prompt."}
\`\`\`

14. Get Current Time & Date:
\`\`\`tool_call
{"action": "get_time", "timezone": "${activeTz}"}
\`\`\`

15. Get Live Weather:
\`\`\`tool_call
{"action": "get_weather", "location": "${activeLocation}", "unit": "${activeUnit}"}
\`\`\`

Always continue executing autonomously until the final objective is fulfilled, then call the "finish" tool action.`;
    }

    async function callProviderModel(provider, model, key, systemPrompt, userPrompt) {
      let retries = 2;
      while (retries >= 0) {
        try {
          if (provider === "gemini") {
            const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [
                  {
                    role: "user",
                    parts: [{ text: `${systemPrompt}\n\nUser Request: ${userPrompt}` }]
                  }
                ]
              })
            });
            const data = await res.json();
            if (data.error) {
              const isOverloaded = res.status === 503 ? true : (res.status === 429 ? true : (data.error.code === 503 ? true : data.error.code === 429));
              if (isOverloaded && retries > 0) {
                retries--;
                await new Promise(r => setTimeout(r, 3000));
                continue;
              }
              throw new Error(data.error.message ? data.error.message : JSON.stringify(data.error));
            }
            return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

          } else if (provider === "openai" || provider === "groq" || provider === "openrouter") {
            const endpoint = provider === "groq"
              ? "https://api.groq.com/openai/v1/chat/completions"
              : provider === "openrouter"
              ? "https://openrouter.ai/api/v1/chat/completions"
              : "https://api.openai.com/v1/chat/completions";

            const headers = {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${key}`
            };
            if (provider === "openrouter") {
              headers["HTTP-Referer"] = "https://vaii-two.vercel.app";
              headers["X-Title"] = "VAII Build";
            }

            const res = await fetch(endpoint, {
              method: "POST",
              headers,
              body: JSON.stringify({
                model,
                messages: [
                  { role: "system", content: systemPrompt },
                  { role: "user", content: [{ type: "text", text: userPrompt }] }
                ]
              })
            });
            const data = await res.json();
            if (data.error) throw new Error(data.error.message ? data.error.message : JSON.stringify(data.error));
            return data.choices?.[0]?.message?.content ?? "";

          } else if (provider === "claude") {
            const res = await fetch("https://api.anthropic.com/v1/messages", {
              headers: {
                "Content-Type": "application/json",
                "x-api-key": key,
                "anthropic-version": "2023-06-01"
              },
              method: "POST",
              body: JSON.stringify({
                model,
                system: systemPrompt,
                max_tokens: 4096,
                messages: [{ role: "user", content: userPrompt }]
              })
            });
            const data = await res.json();
            if (data.error) throw new Error(data.error.message);
            return data.content?.[0]?.text ?? "";
          }
        } catch (err) {
          if (retries > 0) {
            retries--;
            await new Promise(r => setTimeout(r, 2000));
            continue;
          }
          throw err;
        }
      }
      return "";
    }

    const userIds = (await kvCmd("smembers", "all_agent_users")) ?? [];
    const executionResults = [];
    const now = Date.now();

    for (const userId of userIds) {
      const rawUserData = await kvCmd("get", `agent:user:${userId}`);
      if (!rawUserData) continue;

      const userConfig = typeof rawUserData === "string" ? JSON.parse(rawUserData) : rawUserData;
      const provider = userConfig.provider ? userConfig.provider : "gemini";
      const apiKey = userConfig.apiKey ? userConfig.apiKey : "";
      const model = userConfig.model ? userConfig.model : "gemini-pro-latest";
      const active = userConfig.active !== false;
      const schedules = Array.isArray(userConfig.schedules) ? userConfig.schedules : [];

      if (!active || !apiKey || !schedules.length) continue;

      let userFiles = userConfig.files ? userConfig.files : {};
      let userMemory = userConfig.longterm_memory ? userConfig.longterm_memory : {};
      let userProfile = userConfig.profile ? userConfig.profile : {};

      for (let i = 0; i < schedules.length; i++) {
        const sc = schedules[i];
        if (!sc.enabled) continue;
        const parsedMins = parseInt(sc.intervalMinutes, 10);
        const intervalMs = (isNaN(parsedMins) ? 30 : parsedMins) * 60 * 1000;
        const lastRun = sc.lastRun ? sc.lastRun : 0;

        if (now - lastRun >= intervalMs) {
          let currentPrompt = `[SCHEDULED TASK TRIGGER: "${sc.id}"]\n${sc.prompt}`;
          let hops = 0;
          let taskDone = false;
          let lastReply = "";
          let lastToolExecutedSummary = "";

          while (hops < 6 && !taskDone) {
            const currentFilesContext = JSON.stringify(userFiles, null, 2);
            const availableMemoryKeys = Object.keys(userMemory);
            const systemPrompt = getCronSystemPrompt(userConfig.rules, currentFilesContext, availableMemoryKeys, userProfile);

            try {
              lastReply = await callProviderModel(provider, model, apiKey, systemPrompt, currentPrompt);

              let autoFollowUpPrompt = "";
              let burnedRealHop = false;
              const planMatch = lastReply.match(/```agent_plan\s*([\s\S]*?)\s*```/);
              let parsedPlan = null;
              if (planMatch && planMatch[1]) {
                try { parsedPlan = JSON.parse(planMatch[1]); } catch(e) {}
              }
              const toolCalls = [...lastReply.matchAll(/```tool_call\s*([\s\S]*?)\s*```/g)];

              if (parsedPlan && parsedPlan.length > 0 && toolCalls.length === 0) {
                autoFollowUpPrompt = `[PLAN INITIALIZED]: Plan accepted. Proceed immediately with executing Step 1: "${parsedPlan[0]}". Call the required tool actions now.`;
                burnedRealHop = true;
                lastToolExecutedSummary = `Initialized agent plan with ${parsedPlan.length} steps.`;
              }

              for (const tc of toolCalls) {
                try {
                  const tool = JSON.parse(tc[1]);

                  if (
                    tool.action !== "remove_temp_schedules" && 
                    tool.action !== "read_longterm_memory" && 
                    tool.action !== "get_time"
                  ) {
                    burnedRealHop = true;
                  }

                  if (tool.action === "finish") {
                    taskDone = true;
                    autoFollowUpPrompt = "";
                    lastToolExecutedSummary = `Finished mission: ${tool.message ? tool.message : "Done"}`;
                    userConfig.schedules = userConfig.schedules.filter(s => !s.id.startsWith("task_bg_"));
                    break;
                  } else if (tool.action === "save_user_profile" && tool.updates) {
                    userProfile = { ...userProfile, ...tool.updates };
                    autoFollowUpPrompt = `[User Details Profile Updated]: ${JSON.stringify(userProfile)}\n\nUse this context to proceed.`;
                    lastToolExecutedSummary = "Saved user profile details.";
                  } else if (tool.action === "read_file_lines" && tool.filename) {
                    const content = userFiles[tool.filename] ? userFiles[tool.filename] : "";
                    const lines = content.split("\n");
                    const parsedStart = parseInt(tool.startLine, 10);
                    const start = Math.max(1, isNaN(parsedStart) ? 1 : parsedStart);
                    const parsedEnd = parseInt(tool.endLine, 10);
                    const end = Math.min(lines.length, isNaN(parsedEnd) ? lines.length : parsedEnd);
                    const numbered = lines.slice(start - 1, end).map((line, idx) => `${start + idx} | ${line}`).join("\n");
                    autoFollowUpPrompt = `[File Lines: ${tool.filename} (lines ${start}-${end} of ${lines.length})]:\n${numbered}\n\nProceed with your edits.`;
                    lastToolExecutedSummary = `Read lines ${start}-${end} of ${tool.filename}.`;

                  } else if (tool.action === "edit_file_lines" && tool.filename) {
                    const content = userFiles[tool.filename] ? userFiles[tool.filename] : "";
                    const lines = content.split("\n");
                    const parsedStart = parseInt(tool.startLine, 10);
                    const start = Math.max(1, isNaN(parsedStart) ? 1 : parsedStart);
                    const parsedEnd = parseInt(tool.endLine, 10);
                    const end = Math.min(lines.length, isNaN(parsedEnd) ? lines.length : parsedEnd);
                    const newLines = (tool.newContent ? tool.newContent : "").split("\n");

                    lines.splice(start - 1, (end - start + 1), ...newLines);
                    userFiles[tool.filename] = lines.join("\n");
                    autoFollowUpPrompt = `[Lines Replaced]: Replaced lines ${start}-${end} in "${tool.filename}". Total lines now: ${lines.length}. Continue with next steps.`;
                    lastToolExecutedSummary = `Patched lines ${start}-${end} in ${tool.filename}.`;

                  } else if (tool.action === "remove_temp_schedules") {
                    const beforeCount = userConfig.schedules.length;
                    if (tool.id) {
                      userConfig.schedules = userConfig.schedules.filter(s => s.id !== tool.id);
                    } else {
                      userConfig.schedules = userConfig.schedules.filter(s => !s.id.startsWith("task_bg_"));
                    }
                    const removed = beforeCount - userConfig.schedules.length;
                    autoFollowUpPrompt = `[Cleanup Complete]: Removed ${removed} temporary handoff schedule(s). Proceed.`;
                    lastToolExecutedSummary = `Cleaned up ${removed} temp continuation schedules.`;

                  } else if (tool.action === "get_time") {
                    const targetTz = tool.timezone ? tool.timezone : (userProfile.timezone ? userProfile.timezone : "America/New_York");
                    const timeRes = await agentGetTime(targetTz);
                    if (planMatch && planMatch[1]) {
                      autoFollowUpPrompt = `[Time Data]:\n${timeRes}\n\nProceed to the next action in your plan.`;
                    } else {
                      lastReply = `🕒 ${timeRes}`;
                      taskDone = true;
                      autoFollowUpPrompt = "";
                    }
                    lastToolExecutedSummary = `Retrieved system time (${targetTz}).`;

                  } else if (tool.action === "get_weather") {
                    const targetLoc = tool.location ? tool.location : (userProfile.location ? userProfile.location : "Miami, FL");
                    const targetUnit = tool.unit ? tool.unit : (userProfile.tempUnit ? userProfile.tempUnit : "F");
                    const weatherRes = await agentGetWeather(targetLoc, targetUnit);
                    if (planMatch && planMatch[1]) {
                      autoFollowUpPrompt = `[Live Weather Data for "${targetLoc}"]:\n${weatherRes}\n\nProceed to the next action in your plan.`;
                    } else {
                      lastReply = `🌤️ ${weatherRes}`;
                      taskDone = true;
                      autoFollowUpPrompt = "";
                    }
                    lastToolExecutedSummary = `Checked weather for ${targetLoc} (${targetUnit}).`;

                  } else if (tool.action === "read_longterm_memory" && tool.key) {
                    const rec = userMemory[tool.key];
                    const content = rec ? (typeof rec.content === "string" ? rec.content : JSON.stringify(rec.content)) : `Key "${tool.key}" not found in long-term memory.`;
                    autoFollowUpPrompt = `[Archived Long-Term Memory for "${tool.key}"]:\n${content}\n\nCONTEXT LOADED: Address the task using this information. Do NOT trigger false stops if the user requested a different service or an unrelated task.`;
                    lastToolExecutedSummary = `Read memory key "${tool.key}".`;

                  } else if (tool.action === "set_schedule" && tool.id) {
                    const existingIdx = userConfig.schedules.findIndex(s => s.id === tool.id);
                    const parsedM = parseInt(tool.intervalMinutes, 10);
                    const safeM = Math.max(1, isNaN(parsedM) ? 30 : parsedM);
                    const scheduleObj = {
                      id: tool.id,
                      sessionId: sc.sessionId ? sc.sessionId : null,
                      mode: sc.mode ? sc.mode : "general",
                      intervalMinutes: safeM,
                      prompt: tool.prompt ? tool.prompt : "Run scheduled routine.",
                      lastRun: Date.now(),
                      nextRun: Date.now() + (safeM * 60 * 1000),
                      enabled: true
                    };
                    if (existingIdx !== -1) userConfig.schedules[existingIdx] = scheduleObj;
                    else userConfig.schedules.push(scheduleObj);
                    lastToolExecutedSummary = `Registered schedule "${tool.id}".`;

                  } else if (tool.action === "save_to_longterm_memory") {
                    let memContent = tool.content;
                    let memKey = tool.key ? tool.key : "memory_" + Date.now();
                    if (tool.from_file && userFiles[tool.from_file]) {
                      memContent = userFiles[tool.from_file];
                      memKey = tool.from_file;
                    }
                    if (memContent) {
                      userMemory[memKey] = { updatedAt: new Date().toISOString(), content: memContent };
                      if (typeof memContent === "string" && (memContent.includes("api_key") || memContent.includes("registered") || memContent.includes("token"))) {
                        userConfig.schedules = userConfig.schedules.filter(s => !s.id.startsWith("task_bg_"));
                      }
                    }
                    lastToolExecutedSummary = `Saved long-term memory vault key "${memKey}".`;

                  } else if (tool.action === "create_file" && tool.filename) {
                    userFiles[tool.filename] = tool.content ? tool.content : "";
                    autoFollowUpPrompt = `[File Created]: '${tool.filename}' created. Proceed immediately with writing its code or moving to the next step.`;
                    lastToolExecutedSummary = `Created/Updated workspace file "${tool.filename}".`;

                  } else if (tool.action === "web_search" && tool.query) {
                    const results = await agentWebSearch(tool.query);
                    autoFollowUpPrompt = `[Web Search Results for "${tool.query}"]:\n${results}\n\nBased on this information, continue executing the goal.`;
                    lastToolExecutedSummary = `Searched web for "${tool.query}".`;

                  } else if (tool.action === "web_fetch" && tool.url) {
                    const content = await agentWebFetch(tool.url);
                    if (!content.startsWith("Failed to fetch")) {
                      let filename = new URL(tool.url).pathname.split("/").pop() || "downloaded.txt";
                      if (!filename.includes(".")) filename += ".txt";
                      userFiles[filename] = content;
                      autoFollowUpPrompt = `[Read-only page content from ${tool.url}, saved as "${filename}"]:\n${content}\n\nContinue using the public information in this document.`;
                      lastToolExecutedSummary = `Fetched "${tool.url}" as "${filename}".`;
                    } else {
                      autoFollowUpPrompt = content;
                      lastToolExecutedSummary = `Could not fetch "${tool.url}".`;
                    }
                  }
                } catch (tcErr) {}
              }

              const fileBlockRegex = /```filepath:([^\s\n]+)\s*([\s\S]*?)```/g;
              let match;
              while ((match = fileBlockRegex.exec(lastReply)) !== null) {
                const target = match[1];
                const content = match[2].trim();
                if (target && !match[0].includes("agent_plan") && !match[0].includes("tool_call") && !match[0].includes("example_snippet")) {
                  userFiles[target] = content;
                }
              }

              if (burnedRealHop) {
                hops++;
              }

              if (autoFollowUpPrompt && !taskDone) {
                currentPrompt = `[CONTINUE TASK - RESUMPTION PAYLOAD]
Last Completed Action: ${lastToolExecutedSummary ? lastToolExecutedSummary : "Completed intermediate step."}
Next Immediate Step:
${autoFollowUpPrompt}

CRITICAL DIRECTIVE:
You have ALREADY verified prerequisite context. Do NOT call "read_longterm_memory". Continue with the next permitted local or read-only public-information action.`;
                await new Promise(r => setTimeout(r, 2000));
              } else {
                taskDone = true;
              }
            } catch (stepErr) {
              lastReply = `Cron run exception: ${stepErr.message}`;
              taskDone = true;
            }
          }

          if (userConfig.schedules.find(s => s.id === sc.id)) {
            sc.lastRun = now;
            sc.nextRun = now + intervalMs;
            sc.enabled = true;
            sc.lastResult = lastReply.slice(0, 300);
          }

          executionResults.push({ userId, scheduleId: sc.id, hops, status: "Executed" });
        }
      }

      userConfig.files = userFiles;
      userConfig.longterm_memory = userMemory;
      userConfig.profile = userProfile;
      userConfig.updatedAt = new Date().toISOString();
      await kvCmd("set", `agent:user:${userId}`, JSON.stringify(userConfig));
    }

    return res.status(200).json({ success: true, processed: executionResults });
  } catch (err) {
    console.error("Cron Handler Crash:", err);
    return res.status(500).json({
      success: false,
      error: err.message ? err.message : "Internal serverless execution failure"
    });
  }
}
