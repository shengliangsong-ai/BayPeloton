# Bay Peloton — Personal iPhone Bike Club App & Federated Team Hub

**Bay Peloton** is a free, owner-hosted web app and installable **iPhone Home Screen PWA** built for a San Francisco Bay Area Saturday cycling group (weekly 2.5–3 hour, 25–30 mile rides across Marin, Peninsula, East Bay, and San Francisco).

Instead of paying for a central database, **every rider runs their own personal Bay Peloton website + iPhone Home Screen app**:
- **Only you can update data on your website** (protected by a first-run **Owner Passcode** or `OWNER_PASSCODE` environment variable).
- **You upload ride videos to your own YouTube account** directly from your browser via Google OAuth.
- **Zero database fees**: All trips, routes, and teammate links are stored as structured JSON files (`data/events/*.json`, `data/routes/*.json`, `data/teammates.json`) paired with browser **IndexedDB** for offline iPhone GPS recovery.
- **Link every rider's home app together as one team**: Add links to your teammates' personal websites in **Team Hub**, sync everyone's public `/api/team/feed`, and view combined group mileage, climbing, and YouTube ride videos in one place.

---

## Features

- **100% Offline PWA & Trail Map**:
  - Service Worker (`vite-plugin-pwa` + Workbox) precaches the app shell, icons, fonts, images, and caches `/api/*` data (`NetworkFirst`), paired with a **Prepare Offline** 1-tap pre-cache button.
  - Automatically falls back to a **100% Offline Vector Trail & GPS Map** with cached route elevation interpolation when cell service drops in Marin or Skyline redwoods.
  - Queues finished rides, custom routes, and YouTube links into an **IndexedDB Outbox** and automatically syncs them when back online.
- **Install to iPhone Home Screen (PWA)**: Includes Apple Touch Icon (`180x180`), Web App Manifest, offline service worker, and an in-app **Add to iPhone Home** guide (`Safari -> Share -> Add to Home Screen`).
- **Live iPhone GPS + Google Maps Elevation & Routes**:
  - Reads `navigator.geolocation.watchPosition` (coordinates + GPS altitude) and supplements missing/noisy altitude with **Google Maps Elevation API**.
  - Build and share custom Bay Area bicycling loops using **Google Maps Routes API (`BICYCLING`)** and **96-sample elevation profiles**.
  - Includes a Bay Area Ride Simulator for testing routes on desktop.
- **In-Browser Ride Recap Video & Personal YouTube Upload**:
  - Renders a 1280×720 animated GPS trace + elevation profile recap video in the browser using HTML5 Canvas + `MediaRecorder` (cached in IndexedDB).
  - Sign in with **your own Google / YouTube account** (with account switching) and upload straight to YouTube, automatically saving the YouTube link into that ride's JSON file.
- **Searchable History, Club Dashboard & 100-Rider Leaderboards**:
  - Track total club distance, total elevation gain, weekly climbing charts, and searchable past events.
  - Browse, search, and sort the 100-rider Bay Area roster by distance, elevation gain, Saturday attendance, and top pace.
- **Owner-Only Edit Protection + Federated Team Hub**:
  - Public visitors can view your dashboard, routes, elevation charts, and watch YouTube videos, while all write actions require your **Owner Passcode**.
  - Every deployed app exposes a public read-only `GET /api/team/feed` endpoint so teammates can link and sync each other's apps into one shared peloton network (plus export/import `bay-peloton-team-links.json`).

---

## API Cost & Per-Event Breakdown

For a typical weekly Saturday ride (**2.5–3 hours, 25–30 miles**), the real-world cost for your personal website / iPhone Home Screen app is **$0 per event ($0/month)** because every service either has no monetary fee or stays comfortably inside Google's free monthly usage caps.

### 1. Service-by-Service Pricing

| Service / API | Tier & Free Monthly Cap | Rate After Free Cap | When Bay Peloton Calls It |
| :--- | :--- | :--- | :--- |
| **Maps JavaScript API** (*Dynamic Maps*) | **10,000** map loads / month (Essentials) | **$7.00** per 1,000 loads | Only when an online map view mounts (Live Ride tab, Route Builder, or Event Detail modal). Dashboard, Archive, Leaderboard, Team Hub, and offline vector map = **0 calls**. |
| **Routes API** (`Route.computeRoutes` *Essentials*) | **10,000** calls / month (Essentials) | **$5.00** per 1,000 calls | **1 call** only when clicking **Calculate Google Maps Route** to create a brand-new route. Re-riding or sharing saved routes = **0 calls**. |
| **Elevation API** (*Elevation*) | **5,000** calls / month (Pro) | **$5.00** per 1,000 calls | **1 call** (`96` path samples) per newly built route. During live tracking, it calls at most **once every 12 seconds** *only if* the phone is online **and** iPhone GPS `altitude` is unavailable (outdoors on iPhone, native GPS `altitude` is normally present → **0 calls**). Offline mode uses cached route elevation (**0 calls**). |
| **YouTube Data API v3** | **10,000** free quota units / day | **$0** (quota-limited) | Uploading a recap video (`videos.insert`) uses ~1,600 units (~6 uploads/day free per Google Cloud project). |
| **iPhone GPS, Video Render, IndexedDB & JSON Files** | Unlimited | **$0** | Runs 100% on-device / on your own host (`navigator.geolocation`, Canvas + `MediaRecorder`, IndexedDB, local `./data/*.json`). |

### 2. Estimated Cost Per Saturday Ride (4 Saturdays / Month)

- **Setup A — Each Rider Runs Their Own App + Own Project *(Recommended)***:
  - **Dynamic Maps:** ~1–3 loads/Saturday (~4–12/mo vs. 10,000 free) → **$0**
  - **Routes API:** 0–1 call/Saturday (~0–4/mo vs. 10,000 free) → **$0**
  - **Elevation API:** 0–1 call/Saturday when iPhone native GPS `altitude` is present (and even if missing for an entire 3-hour ride at 1 call / 12 sec = 900 calls/Saturday → 3,600/mo, still under the 5,000 free monthly cap) → **$0**
  - **YouTube Upload & Storage:** **$0**
  - **Total per Saturday event:** **$0.00**
- **Setup B — 100 Riders Share One Single Website & One API Key**:
  - **Dynamic Maps:** ~300 loads/Saturday (~1,200/mo vs. 10,000 free) → **$0**
  - **Routes API:** ~1–2 new routes/Saturday (~4–8/mo vs. 10,000 free) → **$0**
  - **Elevation API:** ~1–5 calls/Saturday when riders use native iPhone GPS `altitude` or offline cached trail mode (**$0**). *(Note: if 25+ riders simultaneously tracked live online without native GPS `altitude` for 3 hours, they could trigger ~22,500 calls/Saturday = ~90,000/mo → after the 5,000 free cap, ~$425/mo or ~$106/Saturday. Having each rider deploy their own copy avoids this completely.)*

### 3. Production Billing Notes

- Moving from a demo key to your own production Google Cloud project requires attaching a billing account (new Cloud accounts include a **$300 trial credit**), even when usage stays within the **$0** monthly free caps. Set a low Google Cloud billing alert (e.g., $1 or $5) for peace of mind.
- Official pricing references:
  - [Google Maps Platform Pricing](https://mapsplatform.google.com/pricing/?utm_campaign=gmp_mcp_codeassist_v1_aistudio)
  - [Google Maps Platform Core Services Pricing Sheet](https://cloud.google.com/maps-platform/pricing/sheet?utm_campaign=gmp_mcp_codeassist_v1_aistudio)
  - [Google Maps Billing & Pricing FAQ](https://developers.google.com/maps/billing-and-pricing/faq?utm_campaign=gmp_mcp_codeassist_v1_aistudio)

---

## How to Fork & Launch Your Own Site (First-Time Setup Only)

Each rider in the group gets their own personal website + iPhone Home Screen app. You only need to import from GitHub **once**:

1. **Fork the GitHub Repository**
   - Open this project's GitHub page and click **Fork** (top right) to create your own personal copy under your GitHub account.
2. **Load from GitHub into Google AI Studio (1st Time Only)**
   - Open [Google AI Studio](https://aistudio.google.com/) -> **Build**, choose **Import from GitHub** (or connect your GitHub account), and pick your forked repository.
   - AI Studio builds and hosts your personal copy automatically with its own live URL.
3. **Set Up Maps & Claim Your Owner Lock**
   - If prompted in AI Studio, accept the Google Maps setup (and optional YouTube OAuth if you want 1-tap YouTube uploads from your browser).
   - Open your live app URL, click **Claim Owner** in the top-right header, and choose your private **Owner Passcode** so all visitors are read-only and only you can edit your rides and routes.
4. **Install on Your iPhone & Link With the Team**
   - Open your live URL in iPhone **Safari** -> **Share** -> **Add to Home Screen**.
   - Share your website URL with your group so everyone can link each other in **Team Hub**.

---

## Weekly Workflow: Add a New Route or Clone a Teammate's Route

After your 1st-time setup, you never need to fork again. Each week, pick whichever method you prefer:

### Method 1: Directly in Your App (No AI Studio Needed)
1. Tap **Owner Lock** (top right) and enter your passcode.
2. Open **Live Ride -> Build Route**, enter your **Start**, **Climb/Scenic Waypoint**, and **Coffee Finish**.
3. Click **Calculate Google Maps Route** -> **Save & Share Club Route**, then tap **Share Route** to text the `?route=...` link to the group.

### Method 2: Just Open Google AI Studio & Paste a Prompt

Open your existing app project in Google AI Studio and paste either prompt below:

#### Prompt A — Add a Brand-New Weekly Saturday Route
```text
Add a new Saturday Bay Area cycling route to my Bay Peloton app:
- Route Name: [e.g., Woodside Bakery to Skyline & Kings Mountain Loop]
- Region: [Marin / Peninsula / East Bay / San Francisco / South Bay]
- Meetup Spot: [e.g., Robert's Market, Woodside, CA]
- Route Stops: [Start location -> Climb / Scenic waypoint -> Coffee finish]
- Target Ride: [~25-30 miles, 2.5-3 hours]

Compute real cycling geometry and elevation samples using Google Maps Routes & Elevation (never guess coordinates), save the route in server/seedData.ts and data/routes/, and make it available in the Dashboard and Live Ride selector.
```

#### Prompt B — Clone Another Rider's Route to Your Site
```text
Clone a cycling route from my teammate's Bay Peloton website onto my personal site:
- Teammate Website URL (or shared ?route= link): [PASTE TEAMMATE URL HERE]
- Route Name to Clone: [ROUTE NAME]

Fetch their public /api/routes JSON, copy that route's path, waypoints, distance, and elevation profile into my data/routes/ folder (and server/seedData.ts), and keep all my existing rides, owner passcode, and teammate links intact.
```

---

## AI Prompt to Build From Scratch (Without Forking)

If someone wants to recreate the entire app from a blank Google AI Studio project instead of forking on GitHub, paste this prompt:

```text
Build a personal cycling club web app and installable iPhone Home Screen PWA called "[MY NAME]'s Bay Peloton" for our San Francisco Bay Area Saturday cycling group (weekly 2.5–3 hour, 25–30 mile rides across Marin, Peninsula, East Bay, and SF).

Core architecture & storage (keep it free, no Firestore or paid SQL DB):
- Use an Express + Vite + React + TypeScript + Tailwind CSS backend/frontend on port 3000.
- Store structured JSON files on disk in ./data/ (one JSON file per trip in data/events/*.json, routes in data/routes/*.json, group roster in data/riders.json, my profile in data/owner-profile.json, and teammate links in data/teammates.json).
- Cache routes, events, offline GPS breadcrumbs, and generated recap videos in browser IndexedDB.
- Enforce an Owner-Only write lock using a server-side OWNER_PASSCODE (or first-run "Claim Owner Passcode" UI with scrypt hashing + in-memory HMAC Bearer token) so visitors can view my rides and watch YouTube videos, while only I can edit or add rides, routes, and teammate links.

Maps, GPS & Elevation:
- Integrate Google Maps Platform (@vis.gl/react-google-maps) with Maps JavaScript API, AdvancedMarkerElement, Routes API (Route.computeRoutes with travelMode: 'BICYCLING'), and Elevation API (ElevationService.getElevationAlongPath & getElevationForLocations).
- Read live iPhone GPS via navigator.geolocation.watchPosition, enrich altitude with Google Maps Elevation API, draw live elevation profiles, and include a Bay Area Route Simulator.

Video Recap & Personal YouTube Upload:
- Generate an animated 1280x720 route flyover & elevation profile recap video in-browser (Canvas + MediaRecorder).
- Allow signing in with my own personal Google / YouTube account (OAuth scopes youtube.upload and youtube.readonly, keeping the OAuth token strictly in JS memory with an option to switch accounts) and uploading directly to my YouTube channel, saving the YouTube watch link onto the event JSON.

iPhone PWA & Team Federation:
- Configure vite-plugin-pwa with 180x180 apple-touch-icon, 192x192 and 512x512 icons, and an explicit "Add to iPhone Home" guide in the UI.
- Include a Dashboard (total distance & elevation gain), Searchable Past Events archive, 100-rider Leaderboards, and a "Team Hub" tab.
- Expose a public read-only GET /api/team/feed JSON endpoint (schema: "bay-peloton-feed-v1") with my rider profile, totals, and recent ride YouTube links.
- In Team Hub, let me add links to my teammates' personal Bay Peloton website URLs, sync their /api/team/feed safely (blocking private/loopback SSRF targets), combine our team mileage/elevation totals, and export/import a team-links JSON file so our whole group stays connected.
```

---

## Quick Start (Local & Self-Hosting)

### 1. Prerequisites
- **Node.js 22+** (`npm`)
- A **Google Maps Platform API key** with:
  - Maps JavaScript API
  - Routes API
  - Elevation API
- *(Optional for direct browser YouTube uploads)* A **Firebase / Google Cloud OAuth Web config** (`firebase-applet-config.json`) with Google Sign-In enabled and YouTube Data API v3 enabled on the Cloud project.

### 2. Install & Configure Environment
```bash
git clone <your-fork-or-repo-url>
cd <repo-folder>
npm install
cp .env.example .env
```

Edit `.env`:
```env
VITE_GOOGLE_MAPS_API_KEY="YOUR_GOOGLE_MAPS_API_KEY"
APP_URL="https://your-deployed-site-url"
# Optional: set your owner passcode in env, OR leave empty to claim it in the UI on first launch
OWNER_PASSCODE="your-private-owner-passcode"
```

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Production Build & Start
```bash
npm run build
npm start
```

---

## Installing on Your iPhone Home Screen

1. Open your deployed website URL in **Safari** on your iPhone (or tap **Add to iPhone Home** in the app's hero banner or **Team Hub**).
2. Tap the **Share** icon in Safari's bottom toolbar.
3. Scroll down and tap **Add to Home Screen** -> **Add**.
4. Launch **Bay Peloton** from your Home Screen icon. Allow Location Services when starting a Saturday ride so Safari/PWA can read live GPS & elevation.

---

## Connecting Everyone's Apps Into One Team

1. Each rider forks/deploys their own personal copy of this app and sets their own **Owner Passcode** (so nobody else can overwrite their rides).
2. In **Team Hub**, unlock Owner mode and click **Edit Profile** to set your name, bike, pace group, and public app URL.
3. Click **Link Teammate** to add teammates' website URLs (or click **Import** using a shared `bay-peloton-team-links.json` file).
4. Click **Sync All** to pull each teammate's live totals and YouTube ride videos from their `GET /api/team/feed` endpoint.

---

## Project Structure

```text
├── server.ts                  # Express server, structured JSON persistence, owner auth & /api/team/feed
├── server/
│   ├── seedData.ts            # Bay Area 25-30 mi Saturday routes, 100 riders, and sample events
│   └── security.ts            # scrypt passcode claim/verify, HMAC Bearer tokens, SSRF URL validator
├── data/                      # Structured JSON files created at runtime (one JSON file per trip)
├── src/
│   ├── App.tsx                # Top-level app shell, Google Maps APIProvider, 5-tab mobile/desktop nav
│   ├── components/
│   │   ├── DashboardView.tsx      # Club distance/elevation totals, weekly chart, routes & recent videos
│   │   ├── LiveRideTracker.tsx    # Real-time iPhone GPS, Ride Simulator & Google Routes/Elevation builder
│   │   ├── EventsArchiveView.tsx  # Searchable Saturday history + JSON export/import
│   │   ├── EventDetailModal.tsx   # Map, elevation profile, Canvas video generator & YouTube upload
│   │   ├── LeaderboardView.tsx    # 100-rider group roster & sortable rankings
│   │   ├── TeamHubView.tsx        # Personal site profile, owner lock & federated teammate website links
│   │   ├── OwnerAuthModal.tsx     # First-run owner passcode claim & unlock dialog
│   │   ├── PWAInstallButton.tsx   # iPhone Home Screen install modal & offline banner
│   │   ├── BayAreaMap.tsx         # Google Maps JS API, Routes API & Elevation API hooks
│   │   └── ElevationProfileChart.tsx
│   └── services/
│       ├── indexedDb.ts           # Offline caching for routes, events, GPS tracks & video blobs
│       ├── ownerSession.ts        # In-memory Bearer token session & ownerFetch wrapper
│       ├── youtubeAuth.ts         # Personal Google Sign-In & YouTube resumable upload
│       ├── videoGenerator.ts      # 1280x720 Canvas + MediaRecorder recap generator
│       └── geoUtils.ts            # Haversine distance, climb gain & trip JSON helpers
└── .env.example
```

---

## Security Notes

- **API Keys & Secrets**: Private credentials (`OWNER_PASSCODE`, `OWNER_SESSION_SECRET`) remain strictly on the server via environment variables; the public Google Maps browser key should be restricted to your HTTP referrers and the Maps JS, Routes, and Elevation APIs.
- **Owner Write Protection**: All mutating endpoints (`POST`/`PATCH`/`DELETE`) verify a server-signed HMAC Bearer token kept strictly in browser JS memory.
- **SSRF & URL Validation**: Teammate website links and YouTube URLs are validated (`http:` / `https:` only), and server-side team feed syncing resolves DNS and blocks loopback, private, and link-local network addresses.
