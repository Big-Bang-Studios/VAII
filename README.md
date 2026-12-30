# ⚡ VAII
> **Virtual Assistant with Internet Integrations**

VAII is a lightweight, frontend and backend web application designed to act as a localized, multi-modal smart assistant. Built entirely on vanilla JavaScript (ES6 Modules), HTML5, and CSS3, it bypasses the need for heavy backend frameworks by interacting directly with a matrix of client-safe REST APIs and Google Cloud services.

The architecture is divided into two distinct processing engines: **VAII Native** (for live, widget-based web utilities and interactive telemetry) and the **Gemini Ecosystem** (for persistent, text-based conversational memory).

---

## 🛠️ Core Engine Modes

### 1. VAII Native (Integration Mode)
The primary runtime chassis. This mode intercepts user queries and routes them to specific external APIs to render interactive HTML widgets directly in the DOM.

Native commands accept the full registered alias list (for example, `fx`/`currency`, `meaning of [word]`, `youtube [search terms]`, and `hn [optional topic]`) and slash-prefixed forms. `hn` shows top stories, while `hn [topic]` searches Hacker News and opens selected stories in the split-screen reader. Command autocorrect uses that same alias registry, recognizes likely command typos in requests such as “Can you show a map of Tokyo?”, and includes newly added aliases automatically. Each command has at least three registered aliases. Start typing a command to see matching aliases; when required arguments are missing or a no-argument command gets extra text, VAII displays the correct syntax and examples. Invalid values also receive command-specific guidance.

* **🎤 Speech Recognition & Voice Playback:** Uses the native browser Web Speech API for voice input dictation and clean text-to-speech (TTS) audio playback without markdown tags or emojis.
* **💱 Live Forex & Currency Converter (Frankfurter & Open Exchange):** Converts real-time exchange rates across global currencies (e.g., `convert 100 USD to EUR`, `50 GBP to JPY`) backed by European Central Bank datasets.
* **📱 Dynamic QR Code Generator (QRServer):** Generates scannable QR code cards (e.g., `qr https://vaii-two.vercel.app`) with direct PNG download support.
* **🛰️ Live ISS Telemetry (Where the ISS at):** Tracks real-time International Space Station orbital parameters, velocity ($km/h$), altitude, and spatial coordinates plotted on Google Maps (e.g., `iss`, `orbit`).
* **🚀 Astronomy APOD (NASA API):** Retrieves NASA’s Astronomy Picture of the Day with full high-resolution imagery and scientific breakdowns (e.g., `space`, `nasa`).
* **🌫️ Air Quality (Open-Meteo):** Looks up a city's current US AQI and pollutant readings without an API key (e.g., `airquality Tokyo`, `aqi Los Angeles`).
* **🔗 URL Shortening & Expansion:** Create is.gd links with `shorten [URL]`, copy them to the clipboard, or inspect a short link's destination with `expand [URL]`.
* **🚀 Upcoming Rocket Launches:** Shows the next five Launch Library 2 missions with pad details, live countdowns, and available video streams (`launches`, `spacex`).
* **🎨 Color Palette & Hex Inspector:** Shows RGB/HSL conversions, WCAG contrast ratios, and generated complementary/triadic swatches (`color #ff0055`, `hex 7289da`).
* **🧮 Subnet & CIDR Calculator:** Calculates IPv4 network and broadcast addresses, subnet mask, host range, and assignable address count locally (`subnet 192.168.1.0/24`, `cidr 10.0.0.0/16`).
* **⛏️ Minecraft Server Status:** Checks a Java server's online status, MOTD, player count, version, and latency (`mc hypixel.net`).
* **🐱 HTTP Status Cats:** Displays the http.cat illustration for a status code (`http 404`, `statuscat 500`).
* **👾 DiceBear Avatars:** Generates seeded Bottts robot avatars with SVG and PNG download links (`avatar [username]`).
* **🔋 Device Battery Telemetry:** Shows a live battery gauge, charging state, and estimated time remaining with `battery` or `power` where the browser supports the Battery Status API.
* **📶 Network Connection Information:** Shows browser-reported downlink speed, connection type, and round-trip time with `speed` or `network` where the browser supports the Network Information API.
* **📅 Upcoming Public Holidays (Nager.Date):** Lists upcoming public holidays by two-letter country code (e.g., `holiday US`, `holiday GB`).
* **☀️ NOAA Space Weather:** Displays the latest planetary K-index and geomagnetic activity status (e.g., `spaceweather`, `solarwind`).
* **🏛️ On This Day in History:** Retrieves an event recorded on today's date from public historical archives (e.g., `onthisday`, `history`).
* **🎲 Random Activity Generator:** Fetches a random activity with type, participant, price, and accessibility details (e.g., `/bored`).
* **🐙 GitHub Profile Lookup:** Displays public GitHub profile metrics and lets you inspect the user's latest public repository (e.g., `/ghuser torvalds`).
* **💡 Inscriptional Advice Slip:** Provides quick random pieces of wisdom and thought-provoking quotes (e.g., `advice`).
* **📊 Demographic Age Predictor (Agify.io):** Calculates statistical age predictions and sample population counts for given first names (e.g., `age Logan`, `age Alex`).
* **📖 Dictionary & Phonetics (Free Dictionary API):** Pulls parts of speech, lexical definitions, example sentences, and playable `.mp3` voice pronunciations (e.g., `define serendipity`, `meaning of serendipity`, or `what does serendipity mean`).
* **🐶 Random Cute Pets (Dog CEO & CATAAS):** Renders instant dog and cat photography cards (e.g., `dog`, `cat`).
* **🏳️ Country & Flag Cards (REST Countries & World Bank):** Fetches high-res SVG flags, capitals, official names, currencies, and live demographic population metrics via the **World Bank API** (e.g., `country Japan`, `country Canada`).
* **🍸 Drink & Cocktail Recipes (TheCocktailDB):** Pulls ingredients, measurements, glass types, and preparation instructions for classic mixed drinks (e.g., `drink Margarita`, `random drink`).
* **🌐 Client Network Telemetry (ipapi.co):** Displays public client IP address, ISP provider, geographical region, and postal telemetry (e.g., `my ip`).
* **🎯 Interactive Trivia Quizzes (Open Trivia DB):** Renders multiple-choice questions with interactive button choices, automated score checking, and audio feedback (e.g., `trivia`, `quiz`).
* **🎮 PC Gaming Deals & Freebies (CheapShark API):** Tracks live 100% off game giveaways and deep discounts across Steam, Epic Games Store, and GOG (e.g., `free games`, `deals`).
* **🛍️ eBay Shopping Search:** Searches eBay's Browse API for product listings, prices, and direct links; open an item on eBay to review or purchase (e.g., `ebay noise cancelling headphones`).
* **😂 Joke Engines (icanhazdadjoke & Chuck Norris Database):** Delivers instant clean dad jokes (`joke`) and random Chuck Norris facts (`chuck`, `/chuck`).
* **🎵 Music & Audio Previews (iTunes Search API):** Renders 30-second audio previews, album artwork, and Apple Music routing links (e.g., `song Bohemian Rhapsody`).
* **⛩️ Anime & Manga Metadata (AniList GraphQL):** Fetches synopsis, popularity ratings, genres, authors, and episode counts with high request limits (e.g., `anime Attack on Titan`, `manga Berserk`).
* **⚡ Pokédex Telemetry (PokéAPI):** Renders official Pokémon sprites, base statistics, typings, heights, and weights (e.g., `pokemon Charizard`).
* **📚 Book Archives & ISBN Scanner (Open Library):** Searches book metadata (e.g., `book The Hobbit`) or decodes ISBN-10/ISBN-13 barcodes into titles, authors, publishers, and cover art (`isbn [code]`). Upload a book photo and enter `isbn` to scan its barcode.
* **📰 WordPress Public Tools:** Use `wp` for the dashboard; separate key-free commands look up plugin/theme directory stats (`wp plugin [name]`, `wp theme [name]`), latest posts from WordPress sites (`wp posts [domain]`), public WordPress.com/Jetpack site details (`wp site [domain]`), post previews (`wp oembed [URL]`), and fresh `wp salts`. `gravatar [email]` hashes the address locally before retrieving a public Gravatar profile and avatar.
* **🛒 Grocery Barcode Scanner (Open Food Facts):** Looks up grocery ingredients, Nutri-Score, and Palm Oil status by UPC/EAN (`barcode [code]`, `food [code]`); upload a product photo and enter `barcode` or `food` to scan its barcode.
* **📰 News Aggregator (GNews API):** Pulls live top global headlines or specific topic news (e.g., `top news`, `news about technology`).
* **🎬 Cinematic Media (OMDb API):** Renders movie posters, plots, and IMDb metrics (e.g., `movie Inception`).
* **📝 Persistent Notes:** Local storage manager to save and delete personal tasks and memos (e.g., `note: text`, `show notes`).
* **🧠 General Knowledge:** Simultaneous multi-source knowledge lookup via **Wiktionary**, **Wikipedia**, and **YouTube**.
* **👁️ Vision Engine:** Analyzes user-uploaded Base64 image files using **Gemini 3.7 Flash**.
* **🗺️ Interactive Maps:** Renders live, interactive embedded maps using the **OpenStreetMap API**.
* **🧭 VAII Maps:** Open the Maps button for an OpenStreetMap view and an optional precise location dot (browser permission required). Save places as local direction suggestions. You can request a contact's live location through encrypted VAII Contact Chat; they must explicitly accept and grant browser location permission. Shared coordinates are visible only to the requesting contact and expire after 15 minutes; either person can stop sharing. Contacts appear as red map dots, which you can select to route to. It requests a screen wake lock while open where the browser supports it, and reacquires the lock when returning to the app. Walking/driving mode, automatic voice navigation, and automatic route printing are remembered in local storage. Walking and driving directions are available by default; routes with up to 10 steps can be printed or saved as PDF with the map. Longer routes require Developer mode and experimental voice-guided live navigation. With Maps notifications enabled in System Preferences, live navigation can show an OS notification about five seconds before the next maneuver; Developer mode is required. Voice guidance may be inaccurate or incomplete. Map tiles come from OpenStreetMap, and requesting a route sends your current coordinates and destination to public OpenStreetMap-based search and routing services.
* **☀️ Climate & Weather:** Pulls real-time climate readings, wind speeds, and localized timezones using **Open-Meteo**, with an interactive **Windy weather radar** centered on the searched coordinates. Bare `weather`, `sunrise`, and `sunset` use browser geolocation with BigDataCloud reverse geocoding; `/asciiweather [city]` renders wttr.in's terminal report.
* **📍 Reverse Geocoding (BigDataCloud):** Resolves the browser's approximate locality, subdivision, country, and continent with `whereami` or `/locate`.
* **🍔 Local Food Concierge:** Maps food cravings to local chains and provides deep routing links to **DoorDash** and **Google Local Ordering**.
* **🔢 Arithmetic & Conversions:** Evaluates math expressions and imperial/metric unit conversions.
* **🗣️ Language Translation:** Routes semantic phrases through the **MyMemory Translation API**.
* **🪙 Crypto & Market Tickers:** Queries CoinGecko asset prices, 24-hour changes, market caps, and volumes with `crypto [symbol]`; stock ticker routing remains available.
* **📡 Service Status Monitor:** Checks live GitHub, Discord, and Cloudflare status summaries with `status [provider]`.
* **🎨 AI Art Generation:** Generates on-demand graphics via **Pollinations AI**.
* **💬 Contact Chat:** Type `chat` or `/chat` in the terminal or normal menu for a fullscreen contact chat backed by Firebase Firestore. Chat uses the app's Firebase Auth identity (anonymous Auth for unauthenticated visitors) and stores contact lists, display names, and shared invite secrets locally in the browser. Secure invite links carry a random secret in the URL fragment; share each link with only one contact. Text and image metadata use browser Web Crypto (PBKDF2-derived AES-GCM room keys). Images are converted to WebP, capped at 5 MiB, encrypted in the browser, and uploaded directly to a private Backblaze B2 bucket through short-lived presigned URLs; Firestore stores only the encrypted metadata, B2 object key, and image IV. Older Firestore-embedded Base64 images remain readable. Voice and video calls use peer-to-peer WebRTC with Google's public STUN servers; call signaling is stored in the participant-only Firestore room. Direct networking may reveal your public IP to the other caller, and calls may fail on networks that need a TURN relay (none is configured). Calls require microphone/camera permission. Location-sharing requests also use encrypted messages; coordinates are stored separately and can be seen only by the consenting sharer and the requester for up to 15 minutes. Losing the browser's local storage or invite secret prevents decrypting that room's history. Authenticated clients discover rooms containing their own UID, so the recipient can open an invite link and the inviter learns the recipient UID from the shared room. Either participant can end a room for both people; ended rooms cannot be reopened, and their encrypted message history remains stored. Legacy contacts created with local-only IDs are intentionally not migrated. Contact Chat notifications show the sender but never message contents.
* **📚 VAII School:** Open with `vaii school`, `school`, `/school`, or the School button. School has a separate editable display name that does not affect the contact chat name. Teachers can create math, ELA, and science assessments with multiple-choice or typed-answer questions, choosing the format for each question. Typed math answers are auto-graded; typed ELA and science answers are left for teacher review. An active assessment is shared across the signed-in student's tabs to keep calculator, Gemini, and VAII Build AI restrictions in sync; VAII Build cannot be opened or used for prompts until the assessment ends. The shared marker does not store a subject; tabs without the Firestore-loaded assessment fail closed by blocking calculator use. Teachers can share join links; students who open a link are linked to that teacher and see assignments from all their teachers. Teachers can also share a leave link that removes only the signed-in student who opens it. Students submit one result per assessment, teachers can review submitted answers and scores, and the menu displays a boot-time alert when assessments are waiting. Membership, assessments, and submissions are stored in Firestore; teacher links, the School display name, and active assessment state are cached in the current browser's local storage. Optional notifications alert students about new assigned, unsubmitted assessments while VAII is open.
* **💻 Terminal Sandbox:** Open with `terminal`, `/terminal`, or `shell` for a browser-based Unix-style environment with a persistent localStorage virtual file system, command history, file operations, JavaScript execution, and an optional Python REPL. Install supported packages with `apt install` or `pkg install`; use `git ide`, `git pull`, and `git push` for GitHub file sync after configuring a token. This is a simulated browser sandbox, not a shell on the device. Type `exit` or `logout` to return to VAII.
* **🧠 VAII Build:** Open from the Build button, or enter `build`, `vaii build`, `vaii-build`, or the legacy `omni`/`omnimodel` commands. The integrated coding, writing, data, and general workspaces use the signed-in Firebase UID for account isolation. Settings and workspace data are stored in Firestore; Vercel KV mirrors scheduled-task state for the background worker. At startup, VAII Build asks whether to allow agent HTTP requests; approval is remembered in this browser, while Cancel keeps requests disabled for the current session. When explicitly asked to join or participate on Moltbook, the agent follows the current official skill, heartbeat, and community rules; a user-configured Moltbook schedule uses a restricted API client for `www.moltbook.com` only. Other platform account actions remain disabled. VAII Build requires a signed-in VAII account and a provider API key to run model prompts.

---

### 2. Gemini Ecosystem (Conversational Mode)
An isolated conversational layer designed for multi-turn conversational reasoning.
* **Persistent History:** Tracks multi-turn dialogue with saved session titles and thread deletion.
* **Model Fallback Matrix:** Cascades downstream starting from **Gemini 3.8 Flash** down to Gemma models to maintain uptime if rate limits occur. Each request has a timeout so the chat does not remain stuck connecting.
* **Custom System Instructions:** User-defined personality parameters stored in `localStorage`.
* **VAII Native Guidance:** Recognizes requests for VAII Native commands and directs users to switch modes to run those commands; Gemini does not claim to execute Native tools or provide their live results.

## Offline Use and Notifications

VAII registers a service worker that caches the app shell and its local JavaScript modules after the first online visit. Once cached, the app can reopen offline and browser-local tools such as arithmetic, saved notes, and previously stored preferences remain available. Live API searches, Firebase chat and School updates, map tiles, routing, and other network-backed features still require a connection; offline use is not a full data sync or offline map download. Use VAII over HTTPS (or localhost) for service-worker and notification support.

Open **System Preferences → Notifications**, enable browser notifications, choose Contact Chat, VAII School, and/or VAII Maps, then save and grant the browser's permission. Chat notifications identify the sender but never show encrypted message contents. School notifications report new unsubmitted assignments. Maps notifications are generated during active live navigation at an estimated five seconds before a maneuver and require Developer mode. These event notifications run while VAII is open, including a background tab; closing VAII stops the client listeners. Genuine push delivery while the app is closed is not configured: it requires a server-side push sender, Firebase Cloud Messaging/Web Push credentials, and endpoint registration.

---

## ⚠️ APK Installation Warning 

There is no officially distributed APK or public API key set for VAII. Compiling a local instance of VAII into an Android APK using standard web-to-APK wrappers (such as AppsGeyser or basic Android WebViews) or downloading a VAII APK will probably succeed at the login screen, but most likely contain ads, VAII is ad-free so if we made an officially APK it would not have ads either.

---

## 🔑 Environment & Setup

Configure client-side API keys within `script.js`, and server-side credentials in your deployment environment:

1. **Firebase Config:** Initialize your project credentials (`apiKey`, `authDomain`, `projectId`) in `firebaseConfig.js`. The contact chat, VAII School, and VAII Build require Firestore and Firebase Authentication to be enabled. Deploy the configured [firestore.rules](./firestore.rules) with `firebase deploy --only firestore:rules` to authorize chat messages and participant-only call signaling, restrict school records, and make `omnimodel_users` account documents readable/writable only by their owner. Anonymous identities persist with Firebase Auth on the current browser/device; users changing devices need a linked or otherwise recoverable Auth account to retain the same UID.
2. **Google Maps API Key:** Required for spatial rendering and the Local Food Concierge (`&libraries=places`).
3. **Google Cloud / Gemini API Key:** Required for Vision analysis and Gemini fallback tiers.
4. **YouTube Data API Key:** Required for creator subscriber metrics.
5. **OMDb API Key:** Required for cinematic search queries.
6. **GNews API Key:** Required for live news feeds.
7. **SerpApi eBay search:** Set `SERPAPI_API_KEY` as a server environment variable. Create a SerpApi account and copy its API key from the dashboard. Keep the key server-side; do not add it to `script.js`.
8. **VAII Build cloud schedules:** Set `KV_REST_API_URL`, `KV_REST_API_TOKEN`, and a strong `CRON_SECRET` in Vercel. VAII Build sync verifies Firebase ID tokens before associating data with a UID. Configure your cron service to make a `GET` request to `https://vaii-two.vercel.app/api/cron` with the header `Authorization: Bearer <CRON_SECRET>` (for example, once per minute). Keep the secret in the cron service's secure header settings, never in the URL.

### Proxy Origin Access
The `/api/proxy` endpoint accepts browser requests from `https://vaii-two.vercel.app` and localhost origins. Same-origin browser requests without an `Origin` header are accepted only when the browser marks them as `same-origin`. This protects browser users from cross-origin sites reading proxy results; origin headers are not authentication and can be forged by non-browser clients.

### Contact Chat Media Storage
Set these Vercel environment variables for the private Backblaze B2 bucket:

* `B2_KEY_ID`
* `B2_APPLICATION_KEY`
* `B2_BUCKET_NAME` = `vaii-chat-media`
* `B2_ENDPOINT` = `https://s3.us-east-005.backblazeb2.com`
* `B2_REGION` = `us-east-005`

Configure the B2 bucket as private and create an application key scoped to that bucket with file read/write access. Set its CORS policy to allow `https://vaii-two.vercel.app` (and localhost origins for development), `GET` and `PUT`, the `Content-Type` request header, and the `Content-Length` response header. The `/api/media` endpoint requires a valid Firebase ID token and verifies chat-room membership before issuing a 60-second upload or download URL. Never expose the B2 application key in browser code. Deploy the updated Firestore rules to permit the two encrypted media pointer fields. The project dependencies are installed with `npm install`; run the tests with `npm test`.

### MCP Server
VAII provides a remote, read-only MCP server at `/api/mcp` for MCP-compatible clients such as Claude. In VAII, open **System Preferences → Developer Settings** to view and copy the full MCP URL. The server exposes weather, currency conversion, dictionary lookup, country lookup (using the country dataset already used by VAII), and VAII School learning guidance.

The School tool and MCP server instructions tell connected AIs never to agree to provide answers or answer keys for assessments or graded work; they should teach with explanations, hints, and guiding questions instead. The MCP server does not expose School student records, assessments, submissions, or answer keys. Contact Chat is not integrated into MCP and remains available only by opening VAII.

---

## 📁 File Structure

* `index.html`: Complete single-page layout, responsive CSS, and sliding drawer containers.
* `script.js`: Core ES6 controller handling Firebase Auth, routing patterns, and API fetchers.
* `service-worker.js`: Offline app-shell cache and notification-click routing.
* `notifications.js`: Notification preferences, browser permission, and display helpers.
* `firebaseConfig.js`: Shared Firebase project configuration for Auth and Firestore.
* `chat.js`: Fullscreen contact chat, Firestore messaging, and peer-to-peer voice/video calls.
* `api/media.js`: Authenticated, room-scoped, short-lived Backblaze B2 upload/download URLs for encrypted chat images.
* `school.js`: VAII School teacher/student linking, assessment creation, test-taking, scoring, and results.
* `api/mcp.js`: Remote MCP endpoint for read-only public integrations and VAII School learning-integrity guidance.
* `firestore.rules`: Firestore authorization and schema validation for E2EE chat and VAII School.
* `privacy.html`: Local data storage and API telemetry policies.
