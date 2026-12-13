import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import dotenv from 'dotenv';
import {createServer as createViteServer} from 'vite';
import {
  buildSeedEvents,
  buildSeedRiders,
  buildSeedRoutes,
} from './server/seedData.ts';
import {
  assertSafeFederationTarget,
  claimOwnerPasscode,
  createOwnerGuard,
  extractBearerToken,
  getOwnerAuthMode,
  issueOwnerToken,
  normalizePublicWebUrl,
  verifyOwnerPasscode,
  verifyOwnerToken,
} from './server/security.ts';
import type {
  BayAreaRegion,
  ClubSummary,
  CyclingRoute,
  NextSaturdayRide,
  OwnerAuthStatus,
  OwnerProfile,
  PaceGroup,
  RideEvent,
  RiderMember,
  TeamFeedPayload,
  TeammateEventPreview,
  TeammateNode,
  TeammateRoutePreview,
} from './src/types/cycling.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const EVENTS_DIR = path.resolve(DATA_DIR, 'events');
const ROUTES_DIR = path.resolve(DATA_DIR, 'routes');
const RIDERS_FILE = path.resolve(DATA_DIR, 'riders.json');
const OWNER_AUTH_FILE = path.resolve(DATA_DIR, 'owner-auth.json');
const OWNER_PROFILE_FILE = path.resolve(DATA_DIR, 'owner-profile.json');
const TEAMMATES_FILE = path.resolve(DATA_DIR, 'teammates.json');

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;

function isSafeId(id: string): boolean {
  return SAFE_ID_REGEX.test(id);
}

function resolveInside(baseDir: string, fileName: string): string | null {
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function isValidYouTubeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be'
    );
  } catch {
    return false;
  }
}

function extractYouTubeId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase() === 'youtu.be') {
      return parsed.pathname.slice(1).split('/')[0] || undefined;
    }
    return parsed.searchParams.get('v') || undefined;
  } catch {
    return undefined;
  }
}

function ensureSeededStorage() {
  fs.mkdirSync(EVENTS_DIR, {recursive: true});
  fs.mkdirSync(ROUTES_DIR, {recursive: true});

  let riders: RiderMember[];
  if (!fs.existsSync(RIDERS_FILE)) {
    riders = buildSeedRiders();
    fs.writeFileSync(RIDERS_FILE, JSON.stringify(riders, null, 2), 'utf8');
  } else {
    riders = JSON.parse(fs.readFileSync(RIDERS_FILE, 'utf8')) as RiderMember[];
  }

  const existingRouteFiles = fs
    .readdirSync(ROUTES_DIR)
    .filter((f) => f.endsWith('.json'));
  let routes: CyclingRoute[];
  if (existingRouteFiles.length === 0) {
    routes = buildSeedRoutes();
    for (const route of routes) {
      const target = resolveInside(ROUTES_DIR, `${route.id}.json`);
      if (target) {
        fs.writeFileSync(target, JSON.stringify(route, null, 2), 'utf8');
      }
    }
  } else {
    routes = existingRouteFiles.map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(ROUTES_DIR, f), 'utf8')
        ) as CyclingRoute
    );
  }

  const existingEventFiles = fs
    .readdirSync(EVENTS_DIR)
    .filter((f) => f.endsWith('.json'));
  if (existingEventFiles.length === 0) {
    const events = buildSeedEvents(routes, riders);
    for (const ev of events) {
      const target = resolveInside(EVENTS_DIR, `${ev.id}.json`);
      if (target) {
        fs.writeFileSync(target, JSON.stringify(ev, null, 2), 'utf8');
      }
    }
  }
  if (!fs.existsSync(OWNER_PROFILE_FILE)) {
    const defaultProfile: OwnerProfile = {
      siteTitle: 'Bay Peloton — Personal Rider Node',
      ownerName: 'Bay Area Saturday Rider',
      city: 'San Francisco',
      paceGroup: 'B-Tempo (15-17 mph)',
      bike: 'Road / Endurance Bike',
      publicAppUrl: process.env.APP_URL?.trim() || '',
      githubRepoUrl: process.env.GITHUB_REPO_URL?.trim() || '',
      groupName: 'Bay Area Saturday Peloton',
      bio: 'Saturday morning 25–30 mi Bay Area rides with GPS elevation logs and YouTube video recaps.',
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(
      OWNER_PROFILE_FILE,
      JSON.stringify(defaultProfile, null, 2),
      'utf8'
    );
  }

  if (!fs.existsSync(TEAMMATES_FILE)) {
    fs.writeFileSync(TEAMMATES_FILE, JSON.stringify([], null, 2), 'utf8');
  }
}

function readAllRoutes(): CyclingRoute[] {
  const files = fs
    .readdirSync(ROUTES_DIR)
    .filter((f) => f.endsWith('.json'));
  return files
    .map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(ROUTES_DIR, f), 'utf8')
        ) as CyclingRoute
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

function readAllEvents(): RideEvent[] {
  const files = fs
    .readdirSync(EVENTS_DIR)
    .filter((f) => f.endsWith('.json'));
  return files
    .map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(EVENTS_DIR, f), 'utf8')
        ) as RideEvent
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

function readAllRiders(): RiderMember[] {
  return JSON.parse(fs.readFileSync(RIDERS_FILE, 'utf8')) as RiderMember[];
}

function writeRiders(riders: RiderMember[]) {
  fs.writeFileSync(RIDERS_FILE, JSON.stringify(riders, null, 2), 'utf8');
}

function readOwnerProfile(): OwnerProfile {
  const parsed = JSON.parse(
    fs.readFileSync(OWNER_PROFILE_FILE, 'utf8')
  ) as OwnerProfile;
  return {
    ...parsed,
    githubRepoUrl: parsed.githubRepoUrl || process.env.GITHUB_REPO_URL?.trim() || '',
  };
}

function writeOwnerProfile(profile: OwnerProfile) {
  fs.writeFileSync(OWNER_PROFILE_FILE, JSON.stringify(profile, null, 2), 'utf8');
}

function readTeammates(): TeammateNode[] {
  return JSON.parse(fs.readFileSync(TEAMMATES_FILE, 'utf8')) as TeammateNode[];
}

function writeTeammates(teammates: TeammateNode[]) {
  fs.writeFileSync(TEAMMATES_FILE, JSON.stringify(teammates, null, 2), 'utf8');
}

async function startServer() {
  ensureSeededStorage();

  const app = express();
  app.use(express.json({limit: '4mb'}));
  const requireOwner = createOwnerGuard();

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, storage: 'structured-json'});
  });

  // Owner authentication & first-run claim endpoints
  app.get('/api/owner/status', (req, res) => {
    const mode = getOwnerAuthMode(OWNER_AUTH_FILE);
    const token = extractBearerToken(req);
    const status: OwnerAuthStatus = {
      mode,
      authenticated: verifyOwnerToken(token),
    };
    res.json(status);
  });

  app.post('/api/owner/claim', (req, res) => {
    const passcode = String((req.body as {passcode?: string})?.passcode ?? '');
    const result = claimOwnerPasscode(passcode, OWNER_AUTH_FILE);
    if (!result.ok) {
      res.status(400).json({error: result.error});
      return;
    }
    const {token} = issueOwnerToken();
    res.status(201).json({
      token,
      mode: 'claimed',
      authenticated: true,
    });
  });

  app.post('/api/owner/login', (req, res) => {
    const mode = getOwnerAuthMode(OWNER_AUTH_FILE);
    if (mode === 'unclaimed') {
      res.status(400).json({
        error: 'No owner passcode has been set yet. Claim owner access first.',
      });
      return;
    }
    const passcode = String((req.body as {passcode?: string})?.passcode ?? '');
    if (!verifyOwnerPasscode(passcode, OWNER_AUTH_FILE)) {
      res.status(401).json({error: 'Incorrect owner passcode.'});
      return;
    }
    const {token} = issueOwnerToken();
    res.json({
      token,
      mode,
      authenticated: true,
    });
  });

  // Public owner profile & federated team feed
  app.get('/api/owner/profile', (_req, res) => {
    res.json(readOwnerProfile());
  });

  app.patch('/api/owner/profile', requireOwner, (req, res) => {
    const current = readOwnerProfile();
    const body = req.body as Partial<OwnerProfile> & {nextRide?: NextSaturdayRide | null};
    let publicAppUrl = current.publicAppUrl;
    if (typeof body.publicAppUrl === 'string') {
      const trimmed = body.publicAppUrl.trim();
      if (!trimmed) {
        publicAppUrl = '';
      } else {
        const normalized = normalizePublicWebUrl(trimmed);
        if (!normalized) {
          res.status(400).json({
            error: 'Public App URL must be a valid public https:// or http:// URL.',
          });
          return;
        }
        publicAppUrl = normalized;
      }
    }

    let githubRepoUrl = current.githubRepoUrl ?? '';
    if (typeof body.githubRepoUrl === 'string') {
      const trimmedGit = body.githubRepoUrl.trim();
      if (!trimmedGit) {
        githubRepoUrl = '';
      } else {
        const normalizedGit = normalizePublicWebUrl(trimmedGit);
        if (!normalizedGit) {
          res.status(400).json({
            error: 'GitHub Repo URL must be a valid public https:// URL.',
          });
          return;
        }
        githubRepoUrl = normalizedGit;
      }
    }

    let nextRide = current.nextRide;
    if (body.nextRide === null) {
      nextRide = undefined;
    } else if (body.nextRide && typeof body.nextRide === 'object') {
      const nr = body.nextRide;
      const routeId = String(nr.routeId ?? '').trim();
      const dateStr = String(nr.date ?? '').trim();
      if (!isSafeId(routeId) || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        res.status(400).json({
          error: 'Next ride requires a valid routeId and YYYY-MM-DD date.',
        });
        return;
      }
      nextRide = {
        routeId,
        date: dateStr,
        startTime: String(nr.startTime ?? '07:30 AM').trim().slice(0, 20) || '07:30 AM',
        meetupSpot: String(nr.meetupSpot ?? 'Bay Area Trailhead').trim().slice(0, 120) || 'Bay Area Trailhead',
        notes: nr.notes ? String(nr.notes).trim().slice(0, 280) : undefined,
      };
    }

    const updated: OwnerProfile = {
      siteTitle: String(body.siteTitle ?? current.siteTitle).trim().slice(0, 100) || current.siteTitle,
      ownerName: String(body.ownerName ?? current.ownerName).trim().slice(0, 80) || current.ownerName,
      city: String(body.city ?? current.city).trim().slice(0, 60) || current.city,
      paceGroup: (body.paceGroup ?? current.paceGroup) as PaceGroup,
      bike: String(body.bike ?? current.bike).trim().slice(0, 80) || current.bike,
      publicAppUrl,
      githubRepoUrl,
      groupName: String(body.groupName ?? current.groupName).trim().slice(0, 80) || current.groupName,
      bio: String(body.bio ?? current.bio).trim().slice(0, 280),
      nextRide,
      updatedAt: new Date().toISOString(),
    };
    writeOwnerProfile(updated);
    res.json(updated);
  });

  app.get('/api/team/feed', (_req, res) => {
    const owner = readOwnerProfile();
    const riders = readAllRiders();
    const events = readAllEvents().filter((e) => e.status === 'completed');

    const totalDistanceMi = Number(
      events.reduce((acc, e) => acc + e.distanceMi, 0).toFixed(1)
    );
    const totalElevationFt = Math.round(
      events.reduce((acc, e) => acc + e.elevationGainFt, 0)
    );

    const recentEvents: TeammateEventPreview[] = events.slice(0, 12).map((e) => ({
      id: e.id,
      title: e.title,
      date: e.date,
      region: e.region,
      distanceMi: e.distanceMi,
      elevationGainFt: e.elevationGainFt,
      youtubeUrl: e.youtubeUrl,
    }));

    const routes: TeammateRoutePreview[] = readAllRoutes()
      .slice(0, 12)
      .map((r) => ({
        id: r.id,
        name: r.name,
        region: r.region,
        meetupSpot: r.meetupSpot,
        distanceMi: r.distanceMi,
        elevationGainFt: r.elevationGainFt,
        estimatedDurationMin: r.estimatedDurationMin,
        difficulty: r.difficulty,
      }));

    const payload: TeamFeedPayload = {
      schema: 'bay-peloton-feed-v1',
      owner,
      summary: {
        totalDistanceMi,
        totalElevationFt,
        totalCompletedEvents: events.length,
        totalRiders: riders.length,
      },
      recentEvents,
      routes,
      generatedAt: new Date().toISOString(),
    };

    res.json(payload);
  });

  app.get('/api/backup', requireOwner, (_req, res) => {
    const backup = {
      schema: 'bay-peloton-backup-v1',
      exportedAt: new Date().toISOString(),
      ownerProfile: readOwnerProfile(),
      routes: readAllRoutes(),
      events: readAllEvents(),
      riders: readAllRiders(),
      teammates: readTeammates(),
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="bay-peloton-backup-${dateStamp}.json"`
    );
    res.json(backup);
  });

  app.post('/api/backup/restore', requireOwner, (req, res) => {
    const body = req.body as {
      schema?: string;
      ownerProfile?: Partial<OwnerProfile>;
      routes?: CyclingRoute[];
      events?: RideEvent[];
      riders?: RiderMember[];
      teammates?: TeammateNode[];
    };

    if (!body || body.schema !== 'bay-peloton-backup-v1') {
      res.status(400).json({
        error: 'Invalid backup file. Expected schema "bay-peloton-backup-v1".',
      });
      return;
    }

    let restoredRoutes = 0;
    if (Array.isArray(body.routes)) {
      for (const r of body.routes.slice(0, 100)) {
        if (!r || !isSafeId(String(r.id ?? '')) || !r.name || !Array.isArray(r.path) || r.path.length < 2) {
          continue;
        }
        const target = resolveInside(ROUTES_DIR, `${r.id}.json`);
        if (!target) continue;
        const cleanRoute: CyclingRoute = {
          id: r.id,
          name: String(r.name).slice(0, 100),
          region: (r.region ?? 'Marin') as BayAreaRegion,
          meetupSpot: String(r.meetupSpot ?? 'Bay Area Trailhead').slice(0, 100),
          distanceMi: Number(r.distanceMi ?? 25),
          elevationGainFt: Math.round(Number(r.elevationGainFt ?? 1500)),
          estimatedDurationMin: Math.round(Number(r.estimatedDurationMin ?? 150)),
          difficulty: r.difficulty ?? 'Steady Tempo',
          description: String(r.description ?? '').slice(0, 400),
          coverImage: r.coverImage ?? '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
          waypoints: Array.isArray(r.waypoints) ? r.waypoints.slice(0, 12) : [],
          path: r.path.slice(0, 2000),
          elevationProfile: Array.isArray(r.elevationProfile) ? r.elevationProfile.slice(0, 512) : [],
          createdAt: String(r.createdAt ?? new Date().toISOString()),
          createdBy: String(r.createdBy ?? 'Club Member').slice(0, 60),
        };
        fs.writeFileSync(target, JSON.stringify(cleanRoute, null, 2), 'utf8');
        restoredRoutes += 1;
      }
    }

    let restoredEvents = 0;
    if (Array.isArray(body.events)) {
      for (const ev of body.events.slice(0, 300)) {
        if (!ev || !isSafeId(String(ev.id ?? '')) || !ev.title || !ev.date) {
          continue;
        }
        const target = resolveInside(EVENTS_DIR, `${ev.id}.json`);
        if (!target) continue;
        const youtubeUrl =
          ev.youtubeUrl && isValidYouTubeUrl(ev.youtubeUrl) ? ev.youtubeUrl : undefined;
        const cleanEvent: RideEvent = {
          id: ev.id,
          title: String(ev.title).slice(0, 120),
          date: String(ev.date).slice(0, 10),
          startTime: String(ev.startTime ?? '07:30 AM').slice(0, 20),
          region: (ev.region ?? 'Marin') as BayAreaRegion,
          routeId: String(ev.routeId ?? 'restored-route').slice(0, 80),
          routeName: String(ev.routeName ?? ev.title).slice(0, 100),
          distanceMi: Number(ev.distanceMi ?? 25),
          elevationGainFt: Math.round(Number(ev.elevationGainFt ?? 1500)),
          durationMin: Math.round(Number(ev.durationMin ?? 150)),
          avgSpeedMph: Number(ev.avgSpeedMph ?? 15),
          riderCount: Math.max(1, Math.round(Number(ev.riderCount ?? 1))),
          attendeeIds: Array.isArray(ev.attendeeIds) ? ev.attendeeIds.slice(0, 150) : [],
          topClimbers: Array.isArray(ev.topClimbers) ? ev.topClimbers.slice(0, 10) : [],
          notes: String(ev.notes ?? '').slice(0, 500),
          youtubeUrl,
          youtubeVideoId: youtubeUrl ? extractYouTubeId(youtubeUrl) : undefined,
          youtubeTitle: ev.youtubeTitle ? String(ev.youtubeTitle).slice(0, 120) : undefined,
          path: Array.isArray(ev.path) ? ev.path.slice(0, 3000) : [],
          elevationProfile: Array.isArray(ev.elevationProfile) ? ev.elevationProfile.slice(0, 512) : [],
          coverImage: ev.coverImage ?? '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
          status: ev.status === 'upcoming' ? 'upcoming' : 'completed',
          recordedBy: ev.recordedBy ? String(ev.recordedBy).slice(0, 60) : undefined,
        };
        fs.writeFileSync(target, JSON.stringify(cleanEvent, null, 2), 'utf8');
        restoredEvents += 1;
      }
    }

    let restoredRiders = 0;
    if (Array.isArray(body.riders) && body.riders.length > 0) {
      const cleanRiders: RiderMember[] = [];
      for (const r of body.riders.slice(0, 300)) {
        if (!r || !isSafeId(String(r.id ?? '')) || !r.name) continue;
        cleanRiders.push({
          id: r.id,
          name: String(r.name).slice(0, 80),
          initials: String(r.initials ?? 'BP').slice(0, 4),
          city: String(r.city ?? 'San Francisco').slice(0, 60),
          paceGroup: (r.paceGroup ?? 'B-Tempo (15-17 mph)') as PaceGroup,
          bike: String(r.bike ?? 'Road Bike').slice(0, 80),
          totalDistanceMi: Number(r.totalDistanceMi ?? 0),
          totalElevationFt: Math.round(Number(r.totalElevationFt ?? 0)),
          ridesAttended: Math.round(Number(r.ridesAttended ?? 0)),
          bestAvgMph: Number(r.bestAvgMph ?? 0),
          saturdayStreak: Math.round(Number(r.saturdayStreak ?? 0)),
          joinedYear: Math.round(Number(r.joinedYear ?? new Date().getFullYear())),
        });
      }
      if (cleanRiders.length > 0) {
        writeRiders(cleanRiders);
        restoredRiders = cleanRiders.length;
      }
    }

    let restoredTeammates = 0;
    if (Array.isArray(body.teammates)) {
      const cleanMates: TeammateNode[] = [];
      for (const t of body.teammates.slice(0, 100)) {
        const normalizedUrl = t?.appUrl ? normalizePublicWebUrl(String(t.appUrl)) : null;
        if (!t || !isSafeId(String(t.id ?? '')) || !t.riderName || !normalizedUrl) continue;
        cleanMates.push({
          ...t,
          appUrl: normalizedUrl,
          riderName: String(t.riderName).slice(0, 80),
          siteTitle: String(t.siteTitle ?? `${t.riderName}'s Peloton`).slice(0, 100),
          city: String(t.city ?? 'Bay Area').slice(0, 60),
          bike: String(t.bike ?? 'Road Bike').slice(0, 80),
        });
      }
      writeTeammates(cleanMates);
      restoredTeammates = cleanMates.length;
    }

    if (body.ownerProfile && typeof body.ownerProfile === 'object') {
      const cur = readOwnerProfile();
      const op = body.ownerProfile;
      const validPub = op.publicAppUrl ? normalizePublicWebUrl(String(op.publicAppUrl)) : '';
      const validGit = op.githubRepoUrl ? normalizePublicWebUrl(String(op.githubRepoUrl)) : '';
      writeOwnerProfile({
        ...cur,
        siteTitle: String(op.siteTitle ?? cur.siteTitle).slice(0, 100),
        ownerName: String(op.ownerName ?? cur.ownerName).slice(0, 80),
        city: String(op.city ?? cur.city).slice(0, 60),
        paceGroup: (op.paceGroup ?? cur.paceGroup) as PaceGroup,
        bike: String(op.bike ?? cur.bike).slice(0, 80),
        publicAppUrl: validPub || cur.publicAppUrl,
        githubRepoUrl: validGit || cur.githubRepoUrl,
        groupName: String(op.groupName ?? cur.groupName).slice(0, 80),
        bio: String(op.bio ?? cur.bio).slice(0, 280),
        nextRide:
          op.nextRide &&
          isSafeId(String(op.nextRide.routeId ?? '')) &&
          /^\d{4}-\d{2}-\d{2}$/.test(String(op.nextRide.date ?? ''))
            ? op.nextRide
            : cur.nextRide,
        updatedAt: new Date().toISOString(),
      });
    }

    res.json({
      restoredRoutes,
      restoredEvents,
      restoredRiders,
      restoredTeammates,
    });
  });

  // Teammate website links directory
  app.get('/api/teammates', (_req, res) => {
    res.json(readTeammates());
  });

  app.post('/api/teammates', requireOwner, (req, res) => {
    const body = req.body as Partial<TeammateNode>;
    const riderName = String(body.riderName ?? '').trim().slice(0, 80);
    const rawUrl = String(body.appUrl ?? '').trim();
    const normalizedUrl = normalizePublicWebUrl(rawUrl);

    if (!riderName || riderName.length < 2) {
      res.status(400).json({error: 'Teammate name must be at least 2 characters.'});
      return;
    }
    if (!normalizedUrl) {
      res.status(400).json({
        error: 'Please enter a valid public https:// website URL for this teammate.',
      });
      return;
    }

    const teammates = readTeammates();
    if (teammates.some((t) => t.appUrl.toLowerCase() === normalizedUrl.toLowerCase())) {
      res.status(409).json({error: 'This teammate website URL is already linked.'});
      return;
    }

    const slug = riderName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const id = `mate-${slug || 'rider'}-${Date.now().toString().slice(-4)}`;

    const created: TeammateNode = {
      id,
      riderName,
      siteTitle: String(body.siteTitle ?? `${riderName}'s Bay Peloton`).trim().slice(0, 100),
      appUrl: normalizedUrl,
      city: String(body.city ?? 'San Francisco').trim().slice(0, 60),
      paceGroup: (body.paceGroup ?? 'B-Tempo (15-17 mph)') as PaceGroup,
      bike: String(body.bike ?? 'Road Bike').trim().slice(0, 80),
      notes: body.notes ? String(body.notes).trim().slice(0, 200) : undefined,
      addedAt: new Date().toISOString(),
      syncStatus: 'pending',
    };

    teammates.unshift(created);
    writeTeammates(teammates);
    res.status(201).json(created);
  });

  app.post('/api/teammates/import', requireOwner, (req, res) => {
    const list = (req.body as {teammates?: unknown})?.teammates;
    if (!Array.isArray(list)) {
      res.status(400).json({error: 'Payload must contain a teammates array.'});
      return;
    }
    const existing = readTeammates();
    const existingUrls = new Set(existing.map((t) => t.appUrl.toLowerCase()));
    let addedCount = 0;

    for (const raw of list.slice(0, 120)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Partial<TeammateNode>;
      const riderName = String(item.riderName ?? '').trim().slice(0, 80);
      const normalizedUrl = normalizePublicWebUrl(String(item.appUrl ?? ''));
      if (!riderName || !normalizedUrl || existingUrls.has(normalizedUrl.toLowerCase())) {
        continue;
      }
      existingUrls.add(normalizedUrl.toLowerCase());
      existing.push({
        id: `mate-${Date.now().toString().slice(-5)}-${addedCount}`,
        riderName,
        siteTitle: String(item.siteTitle ?? `${riderName}'s Bay Peloton`).slice(0, 100),
        appUrl: normalizedUrl,
        city: String(item.city ?? 'Bay Area').slice(0, 60),
        paceGroup: (item.paceGroup ?? 'B-Tempo (15-17 mph)') as PaceGroup,
        bike: String(item.bike ?? 'Road Bike').slice(0, 80),
        notes: item.notes ? String(item.notes).slice(0, 200) : undefined,
        addedAt: new Date().toISOString(),
        syncStatus: 'pending',
      });
      addedCount += 1;
    }

    writeTeammates(existing);
    res.status(201).json({addedCount, teammates: existing});
  });

  app.delete('/api/teammates/:id', requireOwner, (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid teammate ID'});
      return;
    }
    const current = readTeammates();
    const next = current.filter((t) => t.id !== id);
    if (next.length === current.length) {
      res.status(404).json({error: 'Teammate link not found'});
      return;
    }
    writeTeammates(next);
    res.json({ok: true});
  });

  app.post('/api/teammates/:id/sync', requireOwner, async (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid teammate ID'});
      return;
    }
    const teammates = readTeammates();
    const idx = teammates.findIndex((t) => t.id === id);
    if (idx === -1) {
      res.status(404).json({error: 'Teammate link not found'});
      return;
    }

    const mate = teammates[idx];
    try {
      const targetBase = await assertSafeFederationTarget(mate.appUrl);
      const feedUrl = new URL('/api/team/feed', targetBase.origin);
      const upstream = await fetch(feedUrl.toString(), {
        method: 'GET',
        headers: {Accept: 'application/json'},
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      });

      if (!upstream.ok) {
        throw new Error(`Teammate site responded with HTTP ${upstream.status}`);
      }

      const data = (await upstream.json()) as Partial<TeamFeedPayload>;
      if (data.schema !== 'bay-peloton-feed-v1' || !data.summary) {
        throw new Error('Site did not return a compatible Bay Peloton team feed.');
      }

      const safeEvents: TeammateEventPreview[] = Array.isArray(data.recentEvents)
        ? data.recentEvents.slice(0, 8).map((ev, eIdx) => ({
            id: String(ev.id ?? `ev-${eIdx}`).slice(0, 80),
            title: String(ev.title ?? 'Saturday Ride').slice(0, 120),
            date: String(ev.date ?? '').slice(0, 10),
            region: (ev.region ?? 'Marin') as BayAreaRegion,
            distanceMi: Number(ev.distanceMi ?? 0),
            elevationGainFt: Math.round(Number(ev.elevationGainFt ?? 0)),
            youtubeUrl:
              ev.youtubeUrl && isValidYouTubeUrl(ev.youtubeUrl)
                ? ev.youtubeUrl
                : undefined,
          }))
        : [];

      const safeRoutes: TeammateRoutePreview[] = Array.isArray(data.routes)
        ? data.routes.slice(0, 12).map((rt, rIdx) => ({
            id: String(rt.id ?? `rt-${rIdx}`).slice(0, 100),
            name: String(rt.name ?? 'Bay Area Route').slice(0, 100),
            region: (rt.region ?? 'Marin') as BayAreaRegion,
            meetupSpot: String(rt.meetupSpot ?? 'Bay Area').slice(0, 100),
            distanceMi: Number(rt.distanceMi ?? 25),
            elevationGainFt: Math.round(Number(rt.elevationGainFt ?? 1500)),
            estimatedDurationMin: Math.round(Number(rt.estimatedDurationMin ?? 150)),
            difficulty: (rt.difficulty ?? 'Steady Tempo') as CyclingRoute['difficulty'],
          }))
        : [];

      const updated: TeammateNode = {
        ...mate,
        siteTitle: data.owner?.siteTitle
          ? String(data.owner.siteTitle).slice(0, 100)
          : mate.siteTitle,
        riderName: data.owner?.ownerName
          ? String(data.owner.ownerName).slice(0, 80)
          : mate.riderName,
        city: data.owner?.city ? String(data.owner.city).slice(0, 60) : mate.city,
        paceGroup: (data.owner?.paceGroup ?? mate.paceGroup) as PaceGroup,
        bike: data.owner?.bike ? String(data.owner.bike).slice(0, 80) : mate.bike,
        lastSyncedAt: new Date().toISOString(),
        syncStatus: 'synced',
        syncError: undefined,
        stats: {
          totalDistanceMi: Number(data.summary.totalDistanceMi ?? 0),
          totalElevationFt: Math.round(Number(data.summary.totalElevationFt ?? 0)),
          totalCompletedEvents: Math.round(Number(data.summary.totalCompletedEvents ?? 0)),
        },
        recentEvents: safeEvents,
        routes: safeRoutes,
      };

      teammates[idx] = updated;
      writeTeammates(teammates);
      res.json(updated);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to reach teammate site feed.';
      const failed: TeammateNode = {
        ...mate,
        lastSyncedAt: new Date().toISOString(),
        syncStatus: 'unreachable',
        syncError: msg,
      };
      teammates[idx] = failed;
      writeTeammates(teammates);
      res.status(200).json(failed);
    }
  });

  app.post('/api/teammates/:id/clone-route', requireOwner, async (req, res) => {
    const id = req.params.id;
    const routeId = String((req.body as {routeId?: string})?.routeId ?? '').trim();
    if (!isSafeId(id) || !isSafeId(routeId)) {
      res.status(400).json({error: 'Invalid teammate or route ID'});
      return;
    }

    const teammates = readTeammates();
    const mate = teammates.find((t) => t.id === id);
    if (!mate) {
      res.status(404).json({error: 'Teammate link not found'});
      return;
    }

    try {
      const targetBase = await assertSafeFederationTarget(mate.appUrl);
      const routeUrl = new URL(
        `/api/routes/${encodeURIComponent(routeId)}`,
        targetBase.origin
      );
      const upstream = await fetch(routeUrl.toString(), {
        method: 'GET',
        headers: {Accept: 'application/json'},
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });

      if (!upstream.ok) {
        throw new Error(`Teammate route endpoint returned HTTP ${upstream.status}`);
      }

      const remote = (await upstream.json()) as Partial<CyclingRoute>;
      if (!remote.name || !Array.isArray(remote.path) || remote.path.length < 2) {
        throw new Error('Remote route did not contain valid coordinates.');
      }

      const safePath = remote.path
        .slice(0, 2000)
        .filter(
          (p) =>
            p &&
            typeof p.lat === 'number' &&
            typeof p.lng === 'number' &&
            Number.isFinite(p.lat) &&
            Number.isFinite(p.lng) &&
            p.lat >= -90 &&
            p.lat <= 90 &&
            p.lng >= -180 &&
            p.lng <= 180
        )
        .map((p) => ({lat: p.lat, lng: p.lng}));

      if (safePath.length < 2) {
        throw new Error('Remote route had insufficient valid GPS points.');
      }

      const slug = String(remote.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
      const newId = `${slug || 'cloned-route'}-${Date.now().toString().slice(-4)}`;

      const cloned: CyclingRoute = {
        id: newId,
        name: String(remote.name).trim().slice(0, 100),
        region: (remote.region ?? 'Marin') as BayAreaRegion,
        meetupSpot: String(remote.meetupSpot ?? 'Bay Area Trailhead').slice(0, 100),
        distanceMi: Number(remote.distanceMi ?? 25),
        elevationGainFt: Math.round(Number(remote.elevationGainFt ?? 1500)),
        estimatedDurationMin: Math.round(Number(remote.estimatedDurationMin ?? 150)),
        difficulty: (remote.difficulty ?? 'Steady Tempo') as CyclingRoute['difficulty'],
        description: String(
          remote.description ?? `Cloned from ${mate.riderName}'s Bay Peloton site.`
        ).slice(0, 400),
        coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
        waypoints: Array.isArray(remote.waypoints)
          ? remote.waypoints
              .slice(0, 12)
              .filter(
                (w) =>
                  w &&
                  typeof w.lat === 'number' &&
                  typeof w.lng === 'number' &&
                  Number.isFinite(w.lat) &&
                  Number.isFinite(w.lng)
              )
              .map((w) => ({
                label: String(w.label ?? 'Waypoint').slice(0, 80),
                lat: w.lat,
                lng: w.lng,
              }))
          : [],
        path: safePath,
        elevationProfile: Array.isArray(remote.elevationProfile)
          ? remote.elevationProfile
              .slice(0, 512)
              .filter(
                (s) =>
                  s &&
                  Number.isFinite(s.distanceMi) &&
                  Number.isFinite(s.elevationFt) &&
                  Number.isFinite(s.lat) &&
                  Number.isFinite(s.lng)
              )
          : [],
        createdAt: new Date().toISOString(),
        createdBy: `Cloned from ${mate.riderName}`.slice(0, 60),
      };

      const target = resolveInside(ROUTES_DIR, `${newId}.json`);
      if (!target) {
        res.status(400).json({error: 'Invalid cloned route path'});
        return;
      }

      fs.writeFileSync(target, JSON.stringify(cloned, null, 2), 'utf8');
      res.status(201).json(cloned);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to clone route from teammate site.',
      });
    }
  });

  app.get('/api/summary', (_req, res) => {
    const riders = readAllRiders();
    const events = readAllEvents();
    const completed = events.filter((e) => e.status === 'completed');

    const totalClubDistanceMi = Number(
      riders.reduce((acc, r) => acc + r.totalDistanceMi, 0).toFixed(1)
    );
    const totalClubElevationFt = Math.round(
      riders.reduce((acc, r) => acc + r.totalElevationFt, 0)
    );

    const avgSaturdayDistanceMi =
      completed.length > 0
        ? Number(
            (
              completed.reduce((acc, e) => acc + e.distanceMi, 0) /
              completed.length
            ).toFixed(1)
          )
        : 0;
    const avgSaturdayElevationFt =
      completed.length > 0
        ? Math.round(
            completed.reduce((acc, e) => acc + e.elevationGainFt, 0) /
              completed.length
          )
        : 0;

    const recentWeeklyStats = completed
      .slice(0, 8)
      .reverse()
      .map((e) => ({
        date: e.date,
        label: e.date.slice(5),
        distanceMi: e.distanceMi,
        elevationFt: e.elevationGainFt,
        riders: e.riderCount,
      }));

    const summary: ClubSummary = {
      totalClubDistanceMi,
      totalClubElevationFt,
      totalCompletedEvents: completed.length,
      totalRiders: riders.length,
      avgSaturdayDistanceMi,
      avgSaturdayElevationFt,
      recentWeeklyStats,
    };

    res.json(summary);
  });

  app.get('/api/riders', (req, res) => {
    const q = String(req.query.q ?? '')
      .trim()
      .toLowerCase();
    const group = String(req.query.group ?? 'all');
    const sort = String(req.query.sort ?? 'distance');

    let riders = readAllRiders();

    if (q) {
      riders = riders.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.city.toLowerCase().includes(q) ||
          r.bike.toLowerCase().includes(q)
      );
    }

    if (group !== 'all') {
      riders = riders.filter((r) => r.paceGroup.startsWith(group));
    }

    riders.sort((a, b) => {
      if (sort === 'elevation') return b.totalElevationFt - a.totalElevationFt;
      if (sort === 'rides') return b.ridesAttended - a.ridesAttended;
      if (sort === 'speed') return b.bestAvgMph - a.bestAvgMph;
      return b.totalDistanceMi - a.totalDistanceMi;
    });

    res.json(riders);
  });

  app.post('/api/riders', requireOwner, (req, res) => {
    const body = req.body as Partial<RiderMember>;
    const name = String(body.name ?? '').trim().slice(0, 80);
    const city = String(body.city ?? 'San Francisco').trim().slice(0, 60);
    const bike = String(body.bike ?? 'Road Bike').trim().slice(0, 80);
    const paceGroup = (body.paceGroup ?? 'B-Tempo (15-17 mph)') as PaceGroup;

    if (name.length < 2) {
      res.status(400).json({error: 'Rider name must be at least 2 characters.'});
      return;
    }

    const riders = readAllRiders();
    const parts = name.split(/\s+/);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
        : name.slice(0, 2).toUpperCase();

    const newRider: RiderMember = {
      id: `rider-${Date.now()}`,
      name,
      initials,
      city,
      paceGroup,
      bike,
      totalDistanceMi: 0,
      totalElevationFt: 0,
      ridesAttended: 0,
      bestAvgMph: 0,
      saturdayStreak: 0,
      joinedYear: new Date().getFullYear(),
    };

    riders.push(newRider);
    writeRiders(riders);
    res.status(201).json(newRider);
  });

  app.get('/api/routes', (_req, res) => {
    res.json(readAllRoutes());
  });

  app.get('/api/routes/:id', (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid route ID'});
      return;
    }
    const target = resolveInside(ROUTES_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Route not found'});
      return;
    }
    res.json(JSON.parse(fs.readFileSync(target, 'utf8')));
  });

  app.post('/api/routes', requireOwner, (req, res) => {
    const body = req.body as Partial<CyclingRoute>;
    const name = String(body.name ?? '').trim().slice(0, 100);
    if (!name || !Array.isArray(body.path) || body.path.length < 2) {
      res.status(400).json({error: 'Route name and valid path are required.'});
      return;
    }

    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50);
    const id = `${slug || 'bay-route'}-${Date.now().toString().slice(-4)}`;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Unable to create valid route ID.'});
      return;
    }

    const route: CyclingRoute = {
      id,
      name,
      region: (body.region ?? 'Marin') as BayAreaRegion,
      meetupSpot: String(body.meetupSpot ?? 'Bay Area Trailhead').slice(0, 100),
      distanceMi: Number(body.distanceMi ?? 26.0),
      elevationGainFt: Math.round(Number(body.elevationGainFt ?? 1800)),
      estimatedDurationMin: Math.round(Number(body.estimatedDurationMin ?? 160)),
      difficulty: body.difficulty ?? 'Steady Tempo',
      description: String(body.description ?? 'Shared Saturday group route.').slice(0, 400),
      coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      waypoints: Array.isArray(body.waypoints) ? body.waypoints.slice(0, 12) : [],
      path: body.path.slice(0, 2000),
      elevationProfile: Array.isArray(body.elevationProfile)
        ? body.elevationProfile.slice(0, 512)
        : [],
      createdAt: new Date().toISOString(),
      createdBy: String(body.createdBy ?? 'Club Member').slice(0, 60),
    };

    const target = resolveInside(ROUTES_DIR, `${id}.json`);
    if (!target) {
      res.status(400).json({error: 'Invalid route path'});
      return;
    }

    fs.writeFileSync(target, JSON.stringify(route, null, 2), 'utf8');
    res.status(201).json(route);
  });

  app.patch('/api/routes/:id', requireOwner, (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid route ID'});
      return;
    }
    const target = resolveInside(ROUTES_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Route not found'});
      return;
    }
    const existing = JSON.parse(fs.readFileSync(target, 'utf8')) as CyclingRoute;
    const body = req.body as Partial<CyclingRoute>;
    const nextName = String(body.name ?? existing.name).trim().slice(0, 100);
    if (!nextName) {
      res.status(400).json({error: 'Route name cannot be empty.'});
      return;
    }
    const updated: CyclingRoute = {
      ...existing,
      name: nextName,
      region: (body.region ?? existing.region) as BayAreaRegion,
      meetupSpot: String(body.meetupSpot ?? existing.meetupSpot).trim().slice(0, 100) || existing.meetupSpot,
      difficulty: body.difficulty ?? existing.difficulty,
      description: String(body.description ?? existing.description).trim().slice(0, 400),
    };
    fs.writeFileSync(target, JSON.stringify(updated, null, 2), 'utf8');
    res.json(updated);
  });

  app.delete('/api/routes/:id', requireOwner, (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid route ID'});
      return;
    }
    const target = resolveInside(ROUTES_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Route not found'});
      return;
    }
    fs.unlinkSync(target);
    res.json({deleted: true, id});
  });

  app.get('/api/events', (req, res) => {
    const q = String(req.query.q ?? '')
      .trim()
      .toLowerCase();
    const region = String(req.query.region ?? 'all');
    const hasVideo = String(req.query.hasVideo ?? 'all');

    let events = readAllEvents();

    if (q) {
      events = events.filter(
        (ev) =>
          ev.title.toLowerCase().includes(q) ||
          ev.routeName.toLowerCase().includes(q) ||
          ev.region.toLowerCase().includes(q) ||
          ev.notes.toLowerCase().includes(q) ||
          ev.date.includes(q) ||
          (ev.recordedBy ?? '').toLowerCase().includes(q)
      );
    }

    if (region !== 'all') {
      events = events.filter((ev) => ev.region === region);
    }

    if (hasVideo === 'with-video') {
      events = events.filter((ev) => Boolean(ev.youtubeUrl));
    } else if (hasVideo === 'needs-video') {
      events = events.filter((ev) => !ev.youtubeUrl);
    }

    res.json(events);
  });

  app.get('/api/events/:id', (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event ID'});
      return;
    }
    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Event not found'});
      return;
    }
    const data = fs.readFileSync(target, 'utf8');
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${id}.json"`
      );
    }
    res.setHeader('Content-Type', 'application/json');
    res.send(data);
  });

  app.post('/api/events', requireOwner, (req, res) => {
    const body = req.body as Partial<RideEvent>;
    const title = String(body.title ?? '').trim().slice(0, 120);
    const date = String(body.date ?? new Date().toISOString().slice(0, 10)).slice(
      0,
      10
    );

    if (!title) {
      res.status(400).json({error: 'Event title is required.'});
      return;
    }

    const safeSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const id = `${date}-${safeSlug || 'ride'}-${Date.now().toString().slice(-4)}`;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event identifier'});
      return;
    }

    const distanceMi = Number(body.distanceMi ?? 0);
    const elevationGainFt = Math.round(Number(body.elevationGainFt ?? 0));
    const durationMin = Math.max(1, Math.round(Number(body.durationMin ?? 150)));
    const avgSpeedMph =
      body.avgSpeedMph && body.avgSpeedMph > 0
        ? Number(body.avgSpeedMph.toFixed(1))
        : Number((distanceMi / (durationMin / 60)).toFixed(1));

    const youtubeUrl =
      body.youtubeUrl && isValidYouTubeUrl(body.youtubeUrl)
        ? body.youtubeUrl
        : undefined;

    const event: RideEvent = {
      id,
      title,
      date,
      startTime: String(body.startTime ?? '07:30 AM').slice(0, 20),
      region: (body.region ?? 'Marin') as BayAreaRegion,
      routeId: String(body.routeId ?? 'custom-gps-track').slice(0, 80),
      routeName: String(body.routeName ?? title).slice(0, 100),
      distanceMi,
      elevationGainFt,
      durationMin,
      avgSpeedMph,
      riderCount: Math.max(1, Math.round(Number(body.riderCount ?? 1))),
      attendeeIds: Array.isArray(body.attendeeIds)
        ? body.attendeeIds.slice(0, 150)
        : [],
      topClimbers: Array.isArray(body.topClimbers)
        ? body.topClimbers.slice(0, 10)
        : [],
      notes: String(body.notes ?? '').slice(0, 500),
      youtubeUrl,
      youtubeVideoId: youtubeUrl ? extractYouTubeId(youtubeUrl) : undefined,
      youtubeTitle: body.youtubeTitle
        ? String(body.youtubeTitle).slice(0, 120)
        : undefined,
      path: Array.isArray(body.path) ? body.path.slice(0, 3000) : [],
      elevationProfile: Array.isArray(body.elevationProfile)
        ? body.elevationProfile.slice(0, 512)
        : [],
      coverImage:
        body.coverImage ?? '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      status: body.status ?? 'completed',
      recordedBy: String(body.recordedBy ?? 'Club Member').slice(0, 60),
    };

    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target) {
      res.status(400).json({error: 'Invalid event path'});
      return;
    }

    fs.writeFileSync(target, JSON.stringify(event, null, 2), 'utf8');

    // Update rider leaderboard stats if attendees or recordedBy match
    if (event.status === 'completed') {
      const riders = readAllRiders();
      const attendeeSet = new Set(event.attendeeIds);
      let updated = false;
      for (const r of riders) {
        if (
          attendeeSet.has(r.id) ||
          (event.recordedBy && r.name === event.recordedBy)
        ) {
          r.totalDistanceMi = Number(
            (r.totalDistanceMi + event.distanceMi).toFixed(1)
          );
          r.totalElevationFt = Math.round(
            r.totalElevationFt + event.elevationGainFt
          );
          r.ridesAttended += 1;
          r.saturdayStreak += 1;
          if (event.avgSpeedMph > r.bestAvgMph) {
            r.bestAvgMph = event.avgSpeedMph;
          }
          updated = true;
        }
      }
      if (updated) {
        writeRiders(riders);
      }
    }

    res.status(201).json(event);
  });

  app.post('/api/events/import', requireOwner, (req, res) => {
    const raw = req.body as Partial<RideEvent>;
    if (!raw || !raw.title || !raw.date) {
      res.status(400).json({error: 'Imported JSON must include title and date.'});
      return;
    }
    const cleanId =
      raw.id && isSafeId(raw.id)
        ? raw.id
        : `${String(raw.date).slice(0, 10)}-imported-${Date.now().toString().slice(-4)}`;

    const target = resolveInside(EVENTS_DIR, `${cleanId}.json`);
    if (!target) {
      res.status(400).json({error: 'Invalid event ID in imported JSON.'});
      return;
    }

    const youtubeUrl =
      raw.youtubeUrl && isValidYouTubeUrl(raw.youtubeUrl)
        ? raw.youtubeUrl
        : undefined;

    const importedEvent: RideEvent = {
      id: cleanId,
      title: String(raw.title).slice(0, 120),
      date: String(raw.date).slice(0, 10),
      startTime: String(raw.startTime ?? '07:30 AM').slice(0, 20),
      region: (raw.region ?? 'Marin') as BayAreaRegion,
      routeId: String(raw.routeId ?? 'imported-route').slice(0, 80),
      routeName: String(raw.routeName ?? raw.title).slice(0, 100),
      distanceMi: Number(raw.distanceMi ?? 25),
      elevationGainFt: Math.round(Number(raw.elevationGainFt ?? 1500)),
      durationMin: Math.round(Number(raw.durationMin ?? 150)),
      avgSpeedMph: Number(raw.avgSpeedMph ?? 15.0),
      riderCount: Math.round(Number(raw.riderCount ?? 1)),
      attendeeIds: Array.isArray(raw.attendeeIds) ? raw.attendeeIds.slice(0, 150) : [],
      topClimbers: Array.isArray(raw.topClimbers) ? raw.topClimbers.slice(0, 10) : [],
      notes: String(raw.notes ?? '').slice(0, 500),
      youtubeUrl,
      youtubeVideoId: youtubeUrl ? extractYouTubeId(youtubeUrl) : undefined,
      youtubeTitle: raw.youtubeTitle ? String(raw.youtubeTitle).slice(0, 120) : undefined,
      path: Array.isArray(raw.path) ? raw.path.slice(0, 3000) : [],
      elevationProfile: Array.isArray(raw.elevationProfile) ? raw.elevationProfile.slice(0, 512) : [],
      coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
      status: raw.status === 'upcoming' ? 'upcoming' : 'completed',
      recordedBy: String(raw.recordedBy ?? 'Imported Trip JSON').slice(0, 60),
    };

    fs.writeFileSync(target, JSON.stringify(importedEvent, null, 2), 'utf8');
    res.status(201).json(importedEvent);
  });

  app.patch('/api/events/:id/video', requireOwner, (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event ID'});
      return;
    }
    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Event not found'});
      return;
    }

    const {youtubeUrl, youtubeTitle} = req.body as {
      youtubeUrl?: string;
      youtubeTitle?: string;
    };

    if (!youtubeUrl || !isValidYouTubeUrl(youtubeUrl)) {
      res.status(400).json({
        error: 'Please provide a valid https://www.youtube.com or https://youtu.be URL.',
      });
      return;
    }

    const existing = JSON.parse(fs.readFileSync(target, 'utf8')) as RideEvent;
    const updated: RideEvent = {
      ...existing,
      youtubeUrl,
      youtubeVideoId: extractYouTubeId(youtubeUrl),
      youtubeTitle: youtubeTitle ? String(youtubeTitle).slice(0, 120) : existing.title,
    };

    fs.writeFileSync(target, JSON.stringify(updated, null, 2), 'utf8');
    res.json(updated);
  });

  app.patch('/api/events/:id', requireOwner, (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event ID'});
      return;
    }
    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Event not found'});
      return;
    }
    const existing = JSON.parse(fs.readFileSync(target, 'utf8')) as RideEvent;
    const body = req.body as Partial<RideEvent>;
    const nextTitle = String(body.title ?? existing.title).trim().slice(0, 120);
    if (!nextTitle) {
      res.status(400).json({error: 'Event title cannot be empty.'});
      return;
    }
    const nextDate =
      body.date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.date).trim())
        ? String(body.date).trim()
        : existing.date;
    const updated: RideEvent = {
      ...existing,
      title: nextTitle,
      routeName: String(body.routeName ?? existing.routeName).trim().slice(0, 100) || nextTitle,
      date: nextDate,
      startTime: String(body.startTime ?? existing.startTime).trim().slice(0, 20) || existing.startTime,
      region: (body.region ?? existing.region) as BayAreaRegion,
      riderCount: Math.max(1, Math.round(Number(body.riderCount ?? existing.riderCount))),
      notes: String(body.notes ?? existing.notes).trim().slice(0, 500),
    };
    fs.writeFileSync(target, JSON.stringify(updated, null, 2), 'utf8');
    res.json(updated);
  });

  app.delete('/api/events/:id', requireOwner, (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({error: 'Invalid event ID'});
      return;
    }
    const target = resolveInside(EVENTS_DIR, `${id}.json`);
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({error: 'Event not found'});
      return;
    }
    fs.unlinkSync(target);
    res.json({deleted: true, id});
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT ?? 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bay Peloton server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
