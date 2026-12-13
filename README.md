# Bay Peloton — Personal iPhone Bike Club App & Federated Team Hub

**Bay Peloton** is a free, owner-hosted web app and installable **iPhone Home Screen PWA** built for a San Francisco Bay Area Saturday cycling group (weekly 2.5–3 hour, 25–30 mile rides across Marin, Peninsula, East Bay, and San Francisco).

Instead of paying for a central database, **every rider runs their own personal Bay Peloton website + iPhone Home Screen app**:
- **Only you can update data on your website** (protected by a first-run **Owner Passcode** or `OWNER_PASSCODE` environment variable).
- **You upload ride videos to your own YouTube account** directly from your browser via Google OAuth.
- **Zero database fees**: All trips, routes, and teammate links are stored as structured JSON files (`data/events/*.json`, `data/routes/*.json`, `data/teammates.json`) paired with browser **IndexedDB** for offline iPhone GPS recovery.
- **Link every rider's home app together as one team**: Add links to your teammates' personal websites in **Team Hub**, sync everyone's public `/api/team/feed`, and view combined group mileage, climbing, and YouTube ride videos in one place.

---

## Features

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

## AI Prompt to Clone This Site (For Teammates)

Any rider in the Saturday group can copy and paste the prompt below into **Google AI Studio Build** (or any AI coding assistant) to spin up their **own personal Bay Peloton website and iPhone Home Screen app**:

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

1. Each rider deploys their own personal copy of this app and sets their own **Owner Passcode** (so nobody else can overwrite their rides).
2. In **Team Hub**, each rider updates **My Personal Website Node** with their name, bike, pace group, and public app URL.
3. Add teammates' website URLs under **Link Teammate Website URL** (or click **Import Team JSON** using a shared `bay-peloton-team-links.json` roster file).
4. Click **Sync All Teammate Feeds** to pull each teammate's live totals and YouTube ride videos from their `GET /api/team/feed` endpoint.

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
