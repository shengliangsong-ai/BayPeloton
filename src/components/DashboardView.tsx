import {
  Anchor,
  ArrowRight,
  Bike,
  CalendarPlus,
  Car,
  Check,
  Compass,
  Flag,
  Footprints,
  HeartPulse,
  MapPin,
  Mountain,
  Play,
  RotateCw,
  Share2,
  Snowflake,
  Sparkles,
  Timer,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {
  ActivityType,
  ClubSummary,
  CyclingRoute,
  MeetupRsvp,
  NextSaturdayRide,
  OwnerProfile,
  RideEvent,
  RiderMember,
} from '../types/cycling';
import {downloadNextRideIcs, formatDuration} from '../services/geoUtils';
import {ownerFetch} from '../services/ownerSession';
import {PWAInstallButton} from './PWAInstallButton';

interface SportCardMeta {
  id: ActivityType;
  subtitle: string;
  routingEngine: string;
  telemetryNote: string;
  icon: typeof Bike;
}

const SPORT_FLASHCARDS: SportCardMeta[] = [
  {
    id: 'Cycling',
    subtitle: 'Weekend Group Loops & Coffee Stops',
    routingEngine: 'Google Maps BICYCLING · 96-sample elevation',
    telemetryNote: 'Live BLE Heart Rate + BP check-ins + social pace',
    icon: Bike,
  },
  {
    id: 'Hiking',
    subtitle: 'Trailhead Crew, Redwoods & Peaks',
    routingEngine: 'Google Maps WALKING · Offline vector trail map',
    telemetryNote: 'Fresh-air climb ft + steady zone HR + stress reset',
    icon: Footprints,
  },
  {
    id: 'Golf',
    subtitle: 'Weekend Fairway Walk & Crew Foursome',
    routingEngine: 'Google Maps WALKING · Fairway loops & elevation',
    telemetryNote: 'Walking distance mi + hill gain + steady HR & calm BP',
    icon: Flag,
  },
  {
    id: 'Driving',
    subtitle: 'Weekend Coast & Canyon Escapes',
    routingEngine: 'Google Maps DRIVING · Scenic grade & summit profile',
    telemetryNote: 'Shared group getaway routes + YouTube trip recap',
    icon: Car,
  },
  {
    id: 'Boating',
    subtitle: 'Bay Crossings, Sailing & Paddle Crew',
    routingEngine: 'Freeform GPS breadcrumb track + offline chart',
    telemetryNote: 'Water recharge speed, crew logs & wearable HR sync',
    icon: Anchor,
  },
  {
    id: 'Skiing',
    subtitle: 'Alpine Weekend Crew & Snow Runs',
    routingEngine: 'High-altitude GPS + vertical climb/descent trace',
    telemetryNote: 'Vertical drop ft, BLE HR chest/watch & GPX import',
    icon: Snowflake,
  },
  {
    id: 'Running',
    subtitle: 'Social Pace Trails & Waterfront Loops',
    routingEngine: 'Google Maps WALKING · Mile split audio cues',
    telemetryNote: 'Live BLE 0x180D HR stream + Apple Watch GPX <hr>',
    icon: Timer,
  },
  {
    id: 'Other Sport',
    subtitle: 'Any Weekend Team Play & Movement',
    routingEngine: 'Universal GPS + Elevation API + GPX import/export',
    telemetryNote: 'Full GPS/elevation-linked HR (bpm) & BP (mmHg) log',
    icon: Compass,
  },
];

interface DashboardViewProps {
  summary: ClubSummary | null;
  routes: CyclingRoute[];
  events: RideEvent[];
  topRiders: RiderMember[];
  ownerProfile: OwnerProfile | null;
  rsvps?: MeetupRsvp[];
  isOwner?: boolean;
  linkedTeammatesCount?: number;
  onStartRide: (routeId?: string, activity?: ActivityType) => void;
  onOpenSportArchive: (activity: ActivityType) => void;
  onOpenEvent: (event: RideEvent) => void;
  onNavigateTab: (tab: 'dashboard' | 'live' | 'events' | 'leaderboard' | 'team' | 'mission') => void;
  onShareRoute: (route: CyclingRoute) => void;
  onUpdateNextRide?: (nextRide: NextSaturdayRide | null) => Promise<void>;
  onRsvpAdded?: (rsvp: MeetupRsvp) => void;
  onRsvpDeleted?: (rsvpId: string) => void;
}

function getNextSaturdayIso(): string {
  const now = new Date();
  const day = now.getDay(); // 6 = Saturday
  const diff = day === 6 ? 7 : (6 - day + 7) % 7;
  const sat = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return `${sat.getFullYear()}-${String(sat.getMonth() + 1).padStart(2, '0')}-${String(
    sat.getDate()
  ).padStart(2, '0')}`;
}

export function DashboardView({
  summary,
  routes,
  events,
  ownerProfile,
  rsvps = [],
  isOwner = false,
  onStartRide,
  onOpenSportArchive,
  onOpenEvent,
  onNavigateTab,
  onShareRoute,
  onUpdateNextRide,
  onRsvpAdded,
  onRsvpDeleted,
}: DashboardViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [editingNextRide, setEditingNextRide] = useState(false);
  const [nrRouteId, setNrRouteId] = useState('');
  const [nrDate, setNrDate] = useState(getNextSaturdayIso());
  const [nrStartTime, setNrStartTime] = useState('07:30 AM');
  const [nrMeetup, setNrMeetup] = useState('');
  const [nrNotes, setNrNotes] = useState('');
  const [savingNr, setSavingNr] = useState(false);

  // Crew RSVP ("I'm In") state
  const [showRsvpForm, setShowRsvpForm] = useState(false);
  const [rsvpName, setRsvpName] = useState('');
  const [rsvpSport, setRsvpSport] = useState<ActivityType>('Cycling');
  const [rsvpNote, setRsvpNote] = useState('');
  const [submittingRsvp, setSubmittingRsvp] = useState(false);
  const [rsvpError, setRsvpError] = useState<string | null>(null);

  const pinnedNext = ownerProfile?.nextRide;
  const pinnedRoute = pinnedNext
    ? routes.find((r) => r.id === pinnedNext.routeId)
    : undefined;

  const upcomingEvent = events.find((e) => e.status === 'upcoming') ?? events[0];
  const recentCompleted = events.filter((e) => e.status === 'completed').slice(0, 4);
  const weekly = summary?.recentWeeklyStats ?? [];
  const maxWeeklyElev = Math.max(...weekly.map((w) => w.elevationFt), 3000);

  const activeMeetupKey = useMemo(() => {
    if (pinnedRoute && pinnedNext) {
      return `${pinnedNext.date}-${pinnedNext.routeId}`.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 96);
    }
    if (upcomingEvent?.id) {
      return upcomingEvent.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 96);
    }
    return 'weekend-meetup';
  }, [pinnedRoute, pinnedNext, upcomingEvent?.id]);

  const activeMeetupRsvps = useMemo(
    () => rsvps.filter((r) => r.meetupKey === activeMeetupKey),
    [rsvps, activeMeetupKey]
  );

  const rechargeTrends = useMemo(() => {
    const completed = events.filter((e) => e.status === 'completed');
    const wellnessEvents = completed.filter((e) => e.wellnessCheckIn);
    const hrEvents = completed.filter((e) => typeof e.avgHeartRateBpm === 'number');
    const bpEvents = completed.filter(
      (e) =>
        typeof e.avgSystolicMmHg === 'number' &&
        typeof e.avgDiastolicMmHg === 'number'
    );

    const avgStressReset =
      wellnessEvents.length > 0
        ? Number(
            (
              wellnessEvents.reduce(
                (acc, e) => acc + (e.wellnessCheckIn?.stressReset ?? 0),
                0
              ) / wellnessEvents.length
            ).toFixed(1)
          )
        : null;
    const avgJoyScore =
      wellnessEvents.length > 0
        ? Number(
            (
              wellnessEvents.reduce(
                (acc, e) => acc + (e.wellnessCheckIn?.joyScore ?? 0),
                0
              ) / wellnessEvents.length
            ).toFixed(1)
          )
        : null;
    const avgMondayReadiness =
      wellnessEvents.length > 0
        ? Number(
            (
              wellnessEvents.reduce(
                (acc, e) => acc + (e.wellnessCheckIn?.mondayReadiness ?? 0),
                0
              ) / wellnessEvents.length
            ).toFixed(1)
          )
        : null;

    const avgHr =
      hrEvents.length > 0
        ? Math.round(
            hrEvents.reduce((acc, e) => acc + (e.avgHeartRateBpm ?? 0), 0) /
              hrEvents.length
          )
        : null;
    const avgSys =
      bpEvents.length > 0
        ? Math.round(
            bpEvents.reduce((acc, e) => acc + (e.avgSystolicMmHg ?? 0), 0) /
              bpEvents.length
          )
        : null;
    const avgDia =
      bpEvents.length > 0
        ? Math.round(
            bpEvents.reduce((acc, e) => acc + (e.avgDiastolicMmHg ?? 0), 0) /
              bpEvents.length
          )
        : null;

    const latestNotes = wellnessEvents
      .filter((e) => e.wellnessCheckIn?.note)
      .slice(0, 3);

    return {
      wellnessCount: wellnessEvents.length,
      avgStressReset,
      avgJoyScore,
      avgMondayReadiness,
      avgHr,
      hrCount: hrEvents.length,
      avgSys,
      avgDia,
      bpCount: bpEvents.length,
      latestNotes,
    };
  }, [events]);

  const sportStats = useMemo(() => {
    return SPORT_FLASHCARDS.map((card) => {
      const sportEvents = events.filter(
        (ev) => (ev.activityType ?? 'Cycling') === card.id
      );
      const sportRoutes = routes.filter(
        (rt) => (rt.activityType ?? 'Cycling') === card.id
      );
      const totalMi = Number(
        sportEvents.reduce((acc, ev) => acc + ev.distanceMi, 0).toFixed(1)
      );
      const totalElevFt = Math.round(
        sportEvents.reduce((acc, ev) => acc + ev.elevationGainFt, 0)
      );
      const hrEvents = sportEvents.filter(
        (ev) => typeof ev.avgHeartRateBpm === 'number' && ev.avgHeartRateBpm > 0
      );
      const avgHr =
        hrEvents.length > 0
          ? Math.round(
              hrEvents.reduce((acc, ev) => acc + (ev.avgHeartRateBpm ?? 0), 0) /
                hrEvents.length
            )
          : null;
      const latestBpEvent = sportEvents.find(
        (ev) =>
          typeof ev.avgSystolicMmHg === 'number' &&
          typeof ev.avgDiastolicMmHg === 'number'
      );

      return {
        ...card,
        tripsCount: sportEvents.length,
        routesCount: sportRoutes.length,
        defaultRouteId: sportRoutes[0]?.id,
        totalMi,
        totalElevFt,
        avgHr,
        latestBp: latestBpEvent
          ? `${latestBpEvent.avgSystolicMmHg}/${latestBpEvent.avgDiastolicMmHg}`
          : null,
      };
    });
  }, [events, routes]);

  const toggleCardFlip = (sportId: ActivityType) => {
    setFlippedCards((prev) => ({
      ...prev,
      [sportId]: !prev[sportId],
    }));
  };

  const openNextRideEditor = () => {
    const fallbackRoute = pinnedRoute ?? routes[0];
    setNrRouteId(pinnedNext?.routeId || fallbackRoute?.id || '');
    setNrDate(pinnedNext?.date || getNextSaturdayIso());
    setNrStartTime(pinnedNext?.startTime || '07:30 AM');
    setNrMeetup(pinnedNext?.meetupSpot || fallbackRoute?.meetupSpot || '');
    setNrNotes(pinnedNext?.notes || '');
    setEditingNextRide(true);
  };

  const handleSaveNextRide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateNextRide || !nrRouteId) return;
    setSavingNr(true);
    try {
      const chosen = routes.find((r) => r.id === nrRouteId);
      await onUpdateNextRide({
        routeId: nrRouteId,
        date: nrDate,
        startTime: nrStartTime.trim() || '07:30 AM',
        meetupSpot: nrMeetup.trim() || chosen?.meetupSpot || 'Bay Area Trailhead',
        notes: nrNotes.trim() || undefined,
      });
      setEditingNextRide(false);
    } finally {
      setSavingNr(false);
    }
  };

  const handleClearNextRide = async () => {
    if (!onUpdateNextRide) return;
    setSavingNr(true);
    try {
      await onUpdateNextRide(null);
      setEditingNextRide(false);
    } finally {
      setSavingNr(false);
    }
  };

  const handleSubmitRsvp = async (e: React.FormEvent) => {
    e.preventDefault();
    setRsvpError(null);
    if (!rsvpName.trim()) return;
    setSubmittingRsvp(true);
    try {
      const res = await fetch('/api/rsvps', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          meetupKey: activeMeetupKey,
          name: rsvpName.trim(),
          activityType: rsvpSport,
          note: rsvpNote.trim() || undefined,
        }),
      });
      const body = (await res.json()) as MeetupRsvp & {error?: string};
      if (!res.ok) {
        throw new Error(body.error ?? 'Could not save RSVP.');
      }
      onRsvpAdded?.(body);
      setRsvpName('');
      setRsvpNote('');
      setShowRsvpForm(false);
    } catch (err) {
      setRsvpError(err instanceof Error ? err.message : 'Unable to save RSVP.');
    } finally {
      setSubmittingRsvp(false);
    }
  };

  const handleDeleteRsvp = async (rsvpId: string) => {
    try {
      const res = await ownerFetch(`/api/rsvps/${encodeURIComponent(rsvpId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        onRsvpDeleted?.(rsvpId);
      }
    } catch {
      // Ignore unauthorized delete silently
    }
  };

  return (
    <div className="space-y-8">
      {/* Focused Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/bay_area_hero_ride_1797142446172.jpg"
            alt="Bay Area Saturday cycling peloton riding coastal hills overlooking the Golden Gate"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-[300px] sm:h-[340px] w-full object-cover object-center"
          />
        ) : (
          <div className="h-[300px] sm:h-[340px] w-full bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/15" />

        <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8 lg:p-10">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-medium text-amber-400">
              Weekend Team Sports Social · Work-Life Health &amp; Recharge
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Be Healthier. Be Joyful. Recharge Every Weekend.
            </h1>
            <p className="mt-2 text-sm text-slate-200 max-w-xl">
              Step away from the busy work week—meet teammates outdoors for cycling, hiking, golf, scenic drives, boating, skiing, or running with GPS routes, elevation, and wearable heart-rate &amp; blood-pressure logs.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onStartRide(pinnedRoute?.id ?? upcomingEvent?.routeId)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-3 text-sm font-semibold text-white hover:bg-amber-500 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Weekend Session
              </button>

              <PWAInstallButton />

              <button
                type="button"
                onClick={() => onNavigateTab('mission')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 backdrop-blur-sm px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                Our Mission
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Sport Flashcards — One Card Per Sport */}
      <section aria-label="Weekend sport flashcards">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">
              Weekend Sport Flashcards
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pick a sport to recharge with friends and protect your work-life health balance · Tap Start GPS or flip for wearable specs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('events')}
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 min-h-[36px] whitespace-nowrap"
          >
            All {events.length} weekend sessions
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {sportStats.map((card) => {
            const Icon = card.icon;
            const isFlipped = Boolean(flippedCards[card.id]);
            return (
              <article
                key={card.id}
                className={`rounded-xl border transition-colors p-5 flex flex-col justify-between min-h-[228px] ${
                  isFlipped
                    ? 'border-slate-800 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-900'
                }`}
              >
                {!isFlipped ? (
                  <>
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className="w-5 h-5 text-amber-600 shrink-0"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <h3 className="text-base font-bold text-slate-900 truncate">
                              {card.id}
                            </h3>
                            <p className="text-xs text-slate-500 truncate">
                              {card.subtitle}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleCardFlip(card.id)}
                          aria-label={`Flip ${card.id} flashcard specs`}
                          title="Flip card for routing & wearable specs"
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 font-mono tabular-nums">
                        <div>
                          <p className="text-[11px] font-sans text-slate-500">Trips</p>
                          <p className="text-sm font-bold text-slate-900">
                            {card.tripsCount}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-sans text-slate-500">Distance</p>
                          <p className="text-sm font-bold text-slate-900">
                            {card.totalMi > 0 ? `${card.totalMi} mi` : '0 mi'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-sans text-slate-500">Climb</p>
                          <p className="text-sm font-bold text-amber-700">
                            +{card.totalElevFt.toLocaleString()} ft
                          </p>
                        </div>
                      </div>

                      <p className="mt-2.5 text-xs text-slate-500 font-mono tabular-nums flex items-center gap-1.5">
                        <HeartPulse className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span className="truncate">
                          {card.avgHr !== null
                            ? `Avg ${card.avgHr} bpm${card.latestBp ? ` · ${card.latestBp} mmHg` : ''}`
                            : `${card.routesCount} saved · BLE HR / BP ready`}
                        </span>
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartRide(card.defaultRouteId, card.id)}
                        className="flex-1 min-h-[40px] rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Start GPS
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSportArchive(card.id)}
                        className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        Logs ({card.tripsCount})
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-amber-400">
                            {card.id} · Mode Specs
                          </p>
                          <h3 className="text-base font-bold text-white truncate">
                            GPS &amp; Biometric Pipeline
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleCardFlip(card.id)}
                          aria-label={`Flip ${card.id} flashcard back to stats`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-3 space-y-2 text-xs text-slate-300 leading-relaxed">
                        <p>
                          <span className="font-semibold text-white">Routing:</span>{' '}
                          {card.routingEngine}
                        </p>
                        <p>
                          <span className="font-semibold text-white">Wearables:</span>{' '}
                          {card.telemetryNote}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-800 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartRide(card.defaultRouteId, card.id)}
                        className="flex-1 min-h-[40px] rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 transition-colors whitespace-nowrap"
                      >
                        Launch {card.id}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCardFlip(card.id)}
                        className="min-h-[40px] rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        Stats
                      </button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Unified Club Totals Strip */}
      <section
        aria-label="Club totals summary"
        className="rounded-xl border border-slate-200 bg-white grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
      >
        <div className="p-5">
          <p className="text-xs text-slate-500">Total Distance</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalClubDistanceMi.toLocaleString()} mi` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Avg {summary?.avgSaturdayDistanceMi ?? 27.2} mi / trip
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Total Elevation Gain</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-amber-700 font-mono tabular-nums">
            {summary ? `+${summary.totalClubElevationFt.toLocaleString()} ft` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Avg +{summary?.avgSaturdayElevationFt.toLocaleString() ?? '2,150'} ft / trip
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Social Crew</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalRiders} Members` : '100 Members'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => onNavigateTab('leaderboard')}
              className="hover:underline text-slate-600"
            >
              View crew roster →
            </button>
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Weekend Recharges</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {summary ? `${summary.totalCompletedEvents} Sessions` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Work-life health balance</p>
        </div>
      </section>

      {/* Weekly Climbing + Next Weekend Meetup */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Weekend Outdoor Climbing
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Elevation gain (ft) across last {weekly.length} weekend social sessions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 whitespace-nowrap min-h-[36px]"
            >
              All sessions
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-6 grid grid-cols-4 sm:grid-cols-8 gap-3 items-end h-40 pt-2">
            {weekly.map((w) => {
              const heightPct = Math.max(
                18,
                Math.round((w.elevationFt / maxWeeklyElev) * 100)
              );
              return (
                <div key={w.date} className="flex flex-col items-center h-full justify-end">
                  <span className="text-[11px] font-mono text-slate-600 tabular-nums mb-1">
                    +{w.elevationFt}
                  </span>
                  <div className="w-full max-w-[36px] flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-md bg-amber-600/85 hover:bg-amber-600 transition-colors"
                      style={{height: `${heightPct}%`}}
                      title={`${w.date}: ${w.distanceMi} mi · +${w.elevationFt} ft`}
                    />
                  </div>
                  <span className="mt-2 text-[11px] font-mono text-slate-500 tabular-nums">
                    {w.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {(pinnedRoute || upcomingEvent) && (
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
            {editingNextRide && isOwner ? (
              <form onSubmit={(e) => void handleSaveNextRide(e)} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    Pin Next Saturday Ride
                  </h2>
                  {pinnedNext && (
                    <button
                      type="button"
                      disabled={savingNr}
                      onClick={() => void handleClearNextRide()}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      Clear Pin
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Route
                  </label>
                  <select
                    value={nrRouteId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setNrRouteId(nextId);
                      const found = routes.find((r) => r.id === nextId);
                      if (found) setNrMeetup(found.meetupSpot);
                    }}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
                  >
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.distanceMi} mi)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Saturday Date
                    </label>
                    <input
                      type="date"
                      required
                      value={nrDate}
                      onChange={(e) => setNrDate(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Rollout Time
                    </label>
                    <input
                      type="text"
                      required
                      value={nrStartTime}
                      onChange={(e) => setNrStartTime(e.target.value)}
                      placeholder="07:30 AM"
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Meetup Spot
                  </label>
                  <input
                    type="text"
                    required
                    value={nrMeetup}
                    onChange={(e) => setNrMeetup(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Group Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={nrNotes}
                    onChange={(e) => setNrNotes(e.target.value)}
                    placeholder="No-drop B pace · coffee stop at mile 18"
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingNextRide(false)}
                    className="min-h-[36px] rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingNr}
                    className="min-h-[36px] rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingNr ? 'Saving...' : 'Save Schedule'}
                  </button>
                </div>
              </form>
            ) : pinnedRoute && pinnedNext ? (
              <>
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-amber-700">
                      Next Weekend Meetup
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums">
                        {pinnedNext.date} · {pinnedNext.startTime}
                      </span>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={openNextRideEditor}
                          className="text-slate-600 hover:text-slate-900 underline font-semibold"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-slate-900">
                    {pinnedRoute.name}
                  </h2>
                  <p className="mt-1 text-xs font-medium text-slate-700">
                    Meetup: {pinnedNext.meetupSpot}
                  </p>
                  <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">
                    {pinnedNext.notes || pinnedRoute.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-700 font-mono tabular-nums">
                    <span>{pinnedRoute.distanceMi} mi</span>
                    <span aria-hidden="true">·</span>
                    <span>+{pinnedRoute.elevationGainFt.toLocaleString()} ft</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(pinnedRoute.estimatedDurationMin)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{pinnedRoute.region}</span>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onStartRide(pinnedRoute.id)}
                    className="flex-1 min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Open Live Route
                  </button>
                  <button
                    type="button"
                    onClick={() => onShareRoute(pinnedRoute)}
                    className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    title="Share route link & meetup QR code"
                  >
                    <Share2 className="w-3.5 h-3.5 text-amber-600" />
                    QR
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadNextRideIcs({
                        title: `Weekend Pulse Meetup: ${pinnedRoute.name}`,
                        date: pinnedNext.date,
                        startTime: pinnedNext.startTime,
                        meetupSpot: pinnedNext.meetupSpot,
                        distanceMi: pinnedRoute.distanceMi,
                        elevationGainFt: pinnedRoute.elevationGainFt,
                        durationMin: pinnedRoute.estimatedDurationMin,
                        notes: pinnedNext.notes || pinnedRoute.description,
                        routeUrl: `${window.location.origin}/?route=${encodeURIComponent(pinnedRoute.id)}`,
                      })
                    }
                    className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    title="Add weekend social meetup to Apple or Google Calendar (.ics)"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-amber-600" />
                    Calendar
                  </button>
                </div>
              </>
            ) : (
              upcomingEvent && (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-amber-700">
                        {upcomingEvent.status === 'upcoming' ? 'Next Weekend Meetup' : 'Latest Weekend Session'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums">
                          {upcomingEvent.date} · {upcomingEvent.startTime}
                        </span>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={openNextRideEditor}
                            className="text-amber-700 hover:text-amber-900 underline font-semibold"
                          >
                            Pin Meetup
                          </button>
                        )}
                      </div>
                    </div>
                    <h2 className="mt-2 text-lg font-semibold text-slate-900">
                      {upcomingEvent.routeName}
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">
                      {upcomingEvent.notes}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-700 font-mono tabular-nums">
                      <span>{upcomingEvent.distanceMi} mi</span>
                      <span aria-hidden="true">·</span>
                      <span>+{upcomingEvent.elevationGainFt.toLocaleString()} ft</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(upcomingEvent.durationMin)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{upcomingEvent.riderCount} riders</span>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStartRide(upcomingEvent.routeId)}
                      className="flex-1 min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      Open Live Route
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenEvent(upcomingEvent)}
                      className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      Details
                    </button>
                  </div>
                </>
              )
            )}

            {/* Weekend Crew RSVPs ("I'm In") */}
            {!editingNextRide && (
              <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Crew RSVPs ({activeMeetupRsvps.length} in)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRsvpError(null);
                      setShowRsvpForm((v) => !v);
                    }}
                    className="text-xs font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
                  >
                    {showRsvpForm ? 'Close' : "I'm In →"}
                  </button>
                </div>

                {showRsvpForm && (
                  <form onSubmit={(e) => void handleSubmitRsvp(e)} className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={50}
                        value={rsvpName}
                        onChange={(e) => setRsvpName(e.target.value)}
                        placeholder="Your Name"
                        className="w-full min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs"
                      />
                      <select
                        value={rsvpSport}
                        onChange={(e) => setRsvpSport(e.target.value as ActivityType)}
                        className="w-full min-h-[36px] rounded-lg border border-slate-300 px-2 text-xs bg-white"
                      >
                        {SPORT_FLASHCARDS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.id}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={140}
                        value={rsvpNote}
                        onChange={(e) => setRsvpNote(e.target.value)}
                        placeholder="Carpool, pace, or coffee note (optional)"
                        className="flex-1 min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={submittingRsvp}
                        className="min-h-[36px] rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {submittingRsvp ? 'Saving' : "I'm In"}
                      </button>
                    </div>
                    {rsvpError && (
                      <p className="text-[11px] text-red-700">{rsvpError}</p>
                    )}
                  </form>
                )}

                {activeMeetupRsvps.length > 0 && (
                  <div className="divide-y divide-slate-100 max-h-28 overflow-y-auto">
                    {activeMeetupRsvps.slice(0, 6).map((rsvp) => (
                      <div
                        key={rsvp.id}
                        className="py-1.5 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-slate-800 font-medium truncate">
                            {rsvp.name}{' '}
                            <span className="text-slate-500 font-normal">
                              · {rsvp.activityType}
                            </span>
                          </p>
                          {rsvp.note && (
                            <p className="text-[11px] text-slate-500 truncate">
                              {rsvp.note}
                            </p>
                          )}
                        </div>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteRsvp(rsvp.id)}
                            aria-label={`Remove RSVP from ${rsvp.name}`}
                            className="text-slate-400 hover:text-red-600 p-1 shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Work-Life Recharge & Cardiovascular Balance */}
      {(rechargeTrends.wellnessCount > 0 ||
        rechargeTrends.hrCount > 0 ||
        rechargeTrends.bpCount > 0) && (
        <section
          aria-label="Work-life recharge and cardiovascular balance"
          className="rounded-xl border border-slate-200 bg-white overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                Work-Life Recharge &amp; Cardiovascular Balance
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Weekend reset scores and wearable heart-rate / blood-pressure averages across {Math.max(rechargeTrends.wellnessCount, rechargeTrends.hrCount)} logged sessions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              Inspect telemetry
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-4">
              <p className="text-[11px] text-slate-500">Stress Reset</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700">
                {rechargeTrends.avgStressReset !== null
                  ? `${rechargeTrends.avgStressReset} / 5`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Work-week unwind</p>
            </div>
            <div className="p-4">
              <p className="text-[11px] text-slate-500">Joy &amp; Social Mood</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700">
                {rechargeTrends.avgJoyScore !== null
                  ? `${rechargeTrends.avgJoyScore} / 5`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Team outdoors boost</p>
            </div>
            <div className="p-4">
              <p className="text-[11px] text-slate-500">Monday Readiness</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                {rechargeTrends.avgMondayReadiness !== null
                  ? `${rechargeTrends.avgMondayReadiness} / 5`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Recharged for week</p>
            </div>
            <div className="p-4">
              <p className="text-[11px] text-slate-500">Avg Heart Rate</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-700">
                {rechargeTrends.avgHr !== null ? `${rechargeTrends.avgHr} bpm` : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Across {rechargeTrends.hrCount} wearable logs
              </p>
            </div>
            <div className="p-4 col-span-2 sm:col-span-1">
              <p className="text-[11px] text-slate-500">Avg Blood Pressure</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                {rechargeTrends.avgSys !== null && rechargeTrends.avgDia !== null
                  ? `${rechargeTrends.avgSys}/${rechargeTrends.avgDia}`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {rechargeTrends.bpCount > 0 ? 'mmHg cuff / watch' : 'Ready for CSV or cuff'}
              </p>
            </div>
          </div>

          {rechargeTrends.latestNotes.length > 0 && (
            <div className="border-t border-slate-200 divide-y divide-slate-100 px-5">
              {rechargeTrends.latestNotes.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onOpenEvent(ev)}
                  className="w-full py-2.5 text-left flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70 transition-colors"
                >
                  <span className="text-slate-700 truncate max-w-2xl">
                    <strong className="text-slate-900">
                      {ev.activityType ?? 'Cycling'} · {ev.routeName}:
                    </strong>{' '}
                    &ldquo;{ev.wellnessCheckIn?.note}&rdquo;
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                    Reset {ev.wellnessCheckIn?.stressReset}/5 · Ready{' '}
                    {ev.wellnessCheckIn?.mondayReadiness}/5
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Featured Bay Area Routes (Top 3) */}
      <section>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Featured Bay Area Routes
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('live')}
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 min-h-[36px]"
          >
            All {routes.length} routes
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {routes.slice(0, 3).map((route) => (
            <article
              key={route.id}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="h-36 w-full bg-slate-200 overflow-hidden">
                  {route.coverImage ? (
                    <img
                      src={route.coverImage}
                      alt={route.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-slate-800 flex items-center justify-center">
                      <Mountain className="w-7 h-7 text-amber-400" />
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">
                    {route.activityType ?? 'Cycling'} · {route.region} · {route.meetupSpot}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">
                    {route.name}
                  </h3>
                  <p className="mt-2 text-xs font-mono font-semibold text-slate-700 tabular-nums">
                    {route.distanceMi} mi · +{route.elevationGainFt.toLocaleString()} ft ·{' '}
                    {formatDuration(route.estimatedDurationMin)}
                  </p>
                </div>
              </div>

              <div className="px-4 pb-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartRide(route.id, route.activityType)}
                  className="flex-1 min-h-[38px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Start Track
                </button>
                <button
                  type="button"
                  onClick={() => onShareRoute(route)}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5"
                  aria-label={`Share ${route.name}`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Recent Weekend Sessions & Videos (Compact Hairline List) */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-lg font-semibold text-slate-900">
            Recent Weekend Sessions &amp; YouTube Recaps
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('events')}
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 min-h-[36px]"
          >
            Search history
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {recentCompleted.map((ev) => (
            <div
              key={ev.id}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {ev.date} · {ev.activityType ?? 'Cycling'} · {ev.region} · {ev.distanceMi} mi · +{ev.elevationGainFt.toLocaleString()} ft
                  {ev.avgHeartRateBpm !== undefined ? ` · ${ev.avgHeartRateBpm} bpm` : ''}
                </p>
                <h3 className="mt-0.5 text-sm sm:text-base font-semibold text-slate-900 truncate">
                  {ev.routeName}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {ev.youtubeUrl && (
                  <a
                    href={ev.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors min-h-[36px]"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    YouTube
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onOpenEvent(ev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors min-h-[36px]"
                >
                  {ev.youtubeUrl ? 'Recap' : 'Create Video'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
