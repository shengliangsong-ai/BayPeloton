import {
  Check,
  Compass,
  Download,
  Flag,
  Lock,
  Pause,
  Pencil,
  Route as RouteIcon,
  Share2,
  Square,
  Navigation,
  Plus,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {
  BayAreaRegion,
  CyclingRoute,
  ElevationSample,
  LatLngPoint,
  RideEvent,
  RiderMember,
} from '../types/cycling';
import {
  buildElevationSamplesFromPoints,
  computeElevationGainFt,
  computeTrackDistanceMi,
  downloadRouteGpx,
  formatDuration,
  interpolateElevationFromProfile,
  metersToFeet,
  parseGpxText,
} from '../services/geoUtils';
import {idbCache} from '../services/indexedDb';
import {isLikelyOfflineError} from '../services/offlineSync';
import {OwnerAuthRequiredError, ownerFetch} from '../services/ownerSession';
import {BayAreaMap, useGoogleRouteBuilder} from './BayAreaMap';
import {ElevationProfileChart} from './ElevationProfileChart';

interface LiveRideTrackerProps {
  routes: CyclingRoute[];
  riders: RiderMember[];
  initialRouteId?: string | null;
  isOwner?: boolean;
  onRouteCreated: (route: CyclingRoute) => void;
  onRouteUpdated?: (route: CyclingRoute) => void;
  onRouteDeleted?: (routeId: string) => void;
  onEventSaved: (event: RideEvent) => void;
  onShareRoute: (route: CyclingRoute) => void;
  onRequireOwnerAuth: () => void;
  onOutboxChanged?: () => void;
}

export function LiveRideTracker({
  routes,
  riders,
  initialRouteId,
  isOwner = false,
  onRouteCreated,
  onRouteUpdated,
  onRouteDeleted,
  onEventSaved,
  onShareRoute,
  onRequireOwnerAuth,
  onOutboxChanged,
}: LiveRideTrackerProps) {
  const [mode, setMode] = useState<'track' | 'create-route'>('track');
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    initialRouteId || routes[0]?.id || ''
  );

  // Sync if user clicked "Track on Map" for a specific route
  useEffect(() => {
    if (initialRouteId && routes.some((r) => r.id === initialRouteId)) {
      setSelectedRouteId(initialRouteId);
      setMode('track');
    }
  }, [initialRouteId, routes]);

  const activeRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0],
    [routes, selectedRouteId]
  );

  // Live GPS tracking state
  const [trackingState, setTrackingState] = useState<'idle' | 'active' | 'paused'>('idle');
  const [sourceType, setSourceType] = useState<'gps' | 'sim'>('gps');
  const [locationConsent, setLocationConsent] = useState(false);
  const [gpsPoints, setGpsPoints] = useState<LatLngPoint[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [currentSpeedMph, setCurrentSpeedMph] = useState(0);
  const [currentElevFt, setCurrentElevFt] = useState<number | null>(null);
  const [elevSourceNote, setElevSourceNote] = useState<string>('Waiting for GPS');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [followRider, setFollowRider] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [autoPauseEnabled, setAutoPauseEnabled] = useState(true);
  const [autoPaused, setAutoPaused] = useState(false);
  const [voiceCuesEnabled, setVoiceCuesEnabled] = useState(false);

  // Route Edit / Delete state
  const [editingRoute, setEditingRoute] = useState(false);
  const [confirmDeleteRoute, setConfirmDeleteRoute] = useState(false);
  const [editRouteName, setEditRouteName] = useState('');
  const [editRouteRegion, setEditRouteRegion] = useState<BayAreaRegion>('Marin');
  const [editRouteMeetup, setEditRouteMeetup] = useState('');
  const [editRouteDesc, setEditRouteDesc] = useState('');
  const [savingRouteEdit, setSavingRouteEdit] = useState(false);

  // Finish & Save Trip modal state
  const [showFinishDialog, setShowFinishDialog] = useState(false);
  const [tripTitle, setTripTitle] = useState('');
  const [tripRiderName, setTripRiderName] = useState(riders[0]?.name ?? 'Marcus Chen');
  const [tripRiderCount, setTripRiderCount] = useState(42);
  const [tripNotes, setTripNotes] = useState('');
  const [selectedAttendeeIds, setSelectedAttendeeIds] = useState<string[]>([]);
  const [attendeeSearch, setAttendeeSearch] = useState('');
  const [savingTrip, setSavingTrip] = useState(false);

  // Route Builder state (Google Routes API + Elevation API)
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteRegion, setNewRouteRegion] = useState<BayAreaRegion>('Marin');
  const [originText, setOriginText] = useState('Sausalito Ferry Landing, CA');
  const [waypointText, setWaypointText] = useState('Hawk Hill, Mill Valley, CA');
  const [destText, setDestText] = useState('Mill Valley Depot Cafe, CA');
  const [builtPreview, setBuiltPreview] = useState<{
    path: Array<{lat: number; lng: number}>;
    distanceMi: number;
    estimatedDurationMin: number;
    elevationGainFt: number;
    elevationProfile: ElevationSample[];
  } | null>(null);
  const [savingRoute, setSavingRoute] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const simIndexRef = useRef(0);
  const lastElevLookupRef = useRef<number>(0);
  const wakeLockRef = useRef<{release: () => Promise<void>} | null>(null);
  const gpxInputRef = useRef<HTMLInputElement | null>(null);
  const lowSpeedSinceRef = useRef<number | null>(null);
  const lastAnnouncedMileRef = useRef<number>(0);

  const {
    computeCyclingRoute,
    lookupPointElevationFt,
    isComputing: isComputingRoute,
    isReady: isMapsReady,
    error: mapsRouteError,
  } = useGoogleRouteBuilder();

  // Restore any interrupted live ride from IndexedDB
  useEffect(() => {
    void idbCache.getDraftTrack().then((draft) => {
      if (draft && draft.points.length > 0) {
        setGpsPoints(draft.points);
        setSelectedRouteId(draft.routeId);
        const last = draft.points[draft.points.length - 1];
        if (last.elevationM != null) {
          setCurrentElevFt(Math.round(metersToFeet(last.elevationM)));
        }
        setElevSourceNote('Restored draft track from IndexedDB');
      }
    });
  }, []);

  // Elapsed ride timer (respects Auto-Pause at stops)
  useEffect(() => {
    if (trackingState !== 'active' || autoPaused) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [trackingState, autoPaused]);

  // Persist draft points to IndexedDB whenever updated
  useEffect(() => {
    if (gpsPoints.length === 0 || !activeRoute) return;
    void idbCache.saveDraftTrack({
      id: 'active',
      routeId: activeRoute.id,
      routeName: activeRoute.name,
      startedAt: gpsPoints[0].timestamp ?? Date.now(),
      points: gpsPoints,
    });
  }, [gpsPoints, activeRoute]);

  const releaseWakeLock = async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // Ignore already-released wake lock errors
      }
      wakeLockRef.current = null;
    }
    setWakeLockActive(false);
  };

  // Keep iPhone / mobile screen awake during live GPS rides
  useEffect(() => {
    const shouldHoldWakeLock = trackingState === 'active' && sourceType === 'gps';
    if (!shouldHoldWakeLock) {
      void releaseWakeLock();
      return;
    }

    type WakeLockSentinelLike = {
      release: () => Promise<void>;
      addEventListener?: (type: string, listener: () => void) => void;
    };
    type NavigatorWithWakeLock = Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<WakeLockSentinelLike>;
      };
    };

    const nav = navigator as NavigatorWithWakeLock;
    if (!nav.wakeLock) return;

    let cancelled = false;
    const requestLock = async () => {
      try {
        const sentinel = await nav.wakeLock!.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener?.('release', () => {
          if (wakeLockRef.current === sentinel) {
            wakeLockRef.current = null;
            setWakeLockActive(false);
          }
        });
      } catch {
        setWakeLockActive(false);
      }
    };

    void requestLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !wakeLockRef.current) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void releaseWakeLock();
    };
  }, [trackingState, sourceType]);

  const stopAllWatchers = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopAllWatchers();
      void releaseWakeLock();
    };
  }, []);

  const handleStartGps = async () => {
    setGpsError(null);
    if (!locationConsent) {
      setGpsError('Please confirm location tracking consent before starting GPS.');
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported in this browser. Try Ride Simulator mode.');
      return;
    }

    stopAllWatchers();
    setSourceType('gps');
    setTrackingState('active');
    setElevSourceNote('Reading iPhone/Device GPS & Google Elevation API...');

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const {latitude, longitude, altitude, speed, accuracy} = pos.coords;
        let elevM = altitude ?? undefined;
        if (elevM === undefined) {
          // 1. Try offline cached route elevation profile first (works in airplane mode)
          const offlineElevFt = interpolateElevationFromProfile(
            latitude,
            longitude,
            activeRoute?.elevationProfile ?? []
          );
          if (offlineElevFt !== null && !navigator.onLine) {
            elevM = offlineElevFt / 3.28084;
            setCurrentElevFt(offlineElevFt);
            setElevSourceNote('Offline Cached Route Elevation');
          } else {
            // 2. When owner is online, enrich via Google Maps Elevation API (throttled every 12s)
            const now = Date.now();
            if (isOwner && navigator.onLine && now - lastElevLookupRef.current > 12000) {
              lastElevLookupRef.current = now;
              const ft = await lookupPointElevationFt(latitude, longitude);
              if (ft !== null) {
                elevM = ft / 3.28084;
                setCurrentElevFt(ft);
                setElevSourceNote('Google Maps Elevation API');
              } else if (offlineElevFt !== null) {
                elevM = offlineElevFt / 3.28084;
                setCurrentElevFt(offlineElevFt);
                setElevSourceNote('Cached Route Elevation Fallback');
              }
            } else if (offlineElevFt !== null) {
              elevM = offlineElevFt / 3.28084;
              setCurrentElevFt(offlineElevFt);
              setElevSourceNote('Cached Route Elevation');
            }
          }
        } else {
          setCurrentElevFt(Math.round(metersToFeet(elevM)));
          setElevSourceNote('iPhone Native GPS Altitude');
        }

        const speedMph =
          speed != null && speed >= 0 ? Number((speed * 2.23694).toFixed(1)) : 0;
        setCurrentSpeedMph(speedMph);

        if (autoPauseEnabled && speed != null) {
          if (speedMph < 1.5) {
            if (lowSpeedSinceRef.current === null) {
              lowSpeedSinceRef.current = Date.now();
            } else if (Date.now() - lowSpeedSinceRef.current >= 8000) {
              setAutoPaused(true);
            }
          } else if (speedMph >= 2.5) {
            lowSpeedSinceRef.current = null;
            setAutoPaused(false);
          }
        }

        const nextPt: LatLngPoint = {
          lat: latitude,
          lng: longitude,
          elevationM: elevM,
          timestamp: pos.timestamp,
          speedMps: speed ?? undefined,
          accuracyM: accuracy,
        };

        setGpsPoints((prev) => {
          const last = prev[prev.length - 1];
          if (last) {
            const dLat = Math.abs(last.lat - nextPt.lat);
            const dLng = Math.abs(last.lng - nextPt.lng);
            if (dLat < 0.00003 && dLng < 0.00003) return prev;
          }
          return [...prev, nextPt];
        });
      },
      (err) => {
        setGpsError(
          `GPS error (${err.message}). On iPhone, enable Location Services for Safari, or use Simulate Ride.`
        );
        setTrackingState('paused');
      },
      {enableHighAccuracy: true, maximumAge: 3000, timeout: 12000}
    );
  };

  const handleStartSimulation = () => {
    if (!activeRoute || activeRoute.path.length < 2) return;
    stopAllWatchers();
    setGpsError(null);
    setSourceType('sim');
    setTrackingState('active');
    setElevSourceNote('Simulated Bay Area GPS + Google Elevation Profile');

    if (gpsPoints.length === 0) {
      simIndexRef.current = 0;
    }

    simTimerRef.current = window.setInterval(() => {
      const path = activeRoute.path;
      const prof = activeRoute.elevationProfile;
      const idx = simIndexRef.current;

      if (idx >= path.length) {
        stopAllWatchers();
        setTrackingState('paused');
        return;
      }

      const pt = path[idx];
      const profSample =
        prof[Math.min(prof.length - 1, Math.round((idx / Math.max(1, path.length - 1)) * (prof.length - 1)))];
      const elevFt = profSample?.elevationFt ?? 120;
      const elevM = elevFt / 3.28084;

      setCurrentElevFt(elevFt);
      setCurrentSpeedMph(Number((15.8 + Math.sin(idx * 0.4) * 2.1).toFixed(1)));
      setGpsPoints((prev) => [
        ...prev,
        {
          lat: pt.lat,
          lng: pt.lng,
          elevationM: elevM,
          timestamp: Date.now(),
          speedMps: 7.1,
          accuracyM: 4.5,
        },
      ]);
      simIndexRef.current = idx + 1;
    }, 650);
  };

  const handlePause = () => {
    stopAllWatchers();
    setTrackingState('paused');
    setAutoPaused(false);
    lowSpeedSinceRef.current = null;
  };

  const handleResetTrack = () => {
    stopAllWatchers();
    setTrackingState('idle');
    setAutoPaused(false);
    lowSpeedSinceRef.current = null;
    lastAnnouncedMileRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setGpsPoints([]);
    setElapsedSec(0);
    setCurrentSpeedMph(0);
    setCurrentElevFt(null);
    simIndexRef.current = 0;
    void idbCache.clearDraftTrack();
  };

  const liveDistanceMi = useMemo(
    () => computeTrackDistanceMi(gpsPoints),
    [gpsPoints]
  );

  const liveElevationSamples = useMemo(
    () => buildElevationSamplesFromPoints(gpsPoints),
    [gpsPoints]
  );

  const liveElevationGainFt = useMemo(
    () => computeElevationGainFt(liveElevationSamples),
    [liveElevationSamples]
  );

  // Announce mile splits hands-free via Web SpeechSynthesis
  useEffect(() => {
    if (trackingState !== 'active' || !voiceCuesEnabled || autoPaused) return;
    const wholeMiles = Math.floor(liveDistanceMi);
    if (wholeMiles >= 1 && wholeMiles > lastAnnouncedMileRef.current) {
      lastAnnouncedMileRef.current = wholeMiles;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const mins = Math.floor(elapsedSec / 60);
        const msg = new SpeechSynthesisUtterance(
          `Mile ${wholeMiles} complete. Climbing gain ${liveElevationGainFt} feet. Elapsed time ${mins} minutes.`
        );
        msg.rate = 1.0;
        window.speechSynthesis.speak(msg);
      }
    }
  }, [
    trackingState,
    voiceCuesEnabled,
    autoPaused,
    liveDistanceMi,
    liveElevationGainFt,
    elapsedSec,
  ]);

  const toggleVoiceCues = () => {
    setVoiceCuesEnabled((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        if (next) {
          window.speechSynthesis.speak(
            new SpeechSynthesisUtterance('Voice splits enabled')
          );
        }
      }
      return next;
    });
  };

  const openRouteEditor = () => {
    if (!activeRoute) return;
    setEditRouteName(activeRoute.name);
    setEditRouteRegion(activeRoute.region);
    setEditRouteMeetup(activeRoute.meetupSpot);
    setEditRouteDesc(activeRoute.description);
    setConfirmDeleteRoute(false);
    setEditingRoute(true);
  };

  const handleSaveRouteEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoute || !editRouteName.trim()) return;
    setSavingRouteEdit(true);
    setGpsError(null);
    try {
      const res = await ownerFetch(`/api/routes/${encodeURIComponent(activeRoute.id)}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          name: editRouteName.trim(),
          region: editRouteRegion,
          meetupSpot: editRouteMeetup.trim(),
          description: editRouteDesc.trim(),
        }),
      });
      const data = (await res.json()) as CyclingRoute & {error?: string};
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to update route.');
      }
      await idbCache.saveRoute(data);
      onRouteUpdated?.(data);
      setEditingRoute(false);
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setGpsError(err instanceof Error ? err.message : 'Unable to update route.');
      }
    } finally {
      setSavingRouteEdit(false);
    }
  };

  const handleDeleteActiveRoute = async () => {
    if (!activeRoute) return;
    setSavingRouteEdit(true);
    setGpsError(null);
    try {
      const res = await ownerFetch(`/api/routes/${encodeURIComponent(activeRoute.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const body = (await res.json()) as {error?: string};
        throw new Error(body.error ?? 'Failed to delete route.');
      }
      const deletedId = activeRoute.id;
      await idbCache.deleteRoute(deletedId);
      setConfirmDeleteRoute(false);
      setEditingRoute(false);
      const fallback = routes.find((r) => r.id !== deletedId);
      setSelectedRouteId(fallback?.id ?? '');
      onRouteDeleted?.(deletedId);
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setGpsError(err instanceof Error ? err.message : 'Unable to delete route.');
      }
    } finally {
      setSavingRouteEdit(false);
    }
  };

  const handleImportGpx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setGpsError(null);
    try {
      const parsed = parseGpxText(await file.text());
      stopAllWatchers();
      setSourceType('gps');
      setTrackingState('paused');
      setGpsPoints(parsed.points);
      setElapsedSec(parsed.durationMin * 60);
      setCurrentSpeedMph(
        Number((parsed.distanceMi / Math.max(0.1, parsed.durationMin / 60)).toFixed(1))
      );
      const lastWithElev = [...parsed.points]
        .reverse()
        .find((pt) => pt.elevationM != null);
      if (lastWithElev?.elevationM != null) {
        setCurrentElevFt(Math.round(metersToFeet(lastWithElev.elevationM)));
      }
      setElevSourceNote(`Imported GPX: ${parsed.name}`);
      setTripTitle(parsed.name);
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Unable to parse GPX file.');
    } finally {
      if (gpxInputRef.current) gpxInputRef.current.value = '';
    }
  };

  const openFinishModal = () => {
    handlePause();
    setTripTitle(
      tripTitle.trim() && gpsPoints.length > 0 && elevSourceNote.startsWith('Imported GPX:')
        ? tripTitle
        : `${activeRoute?.name ?? 'Bay Area Saturday Ride'} — Saturday Ride`
    );
    setTripNotes(
      `Tracked ${liveDistanceMi || activeRoute?.distanceMi || 25} mi with +${(
        liveElevationGainFt || activeRoute?.elevationGainFt || 1800
      ).toLocaleString()} ft elevation gain across ${activeRoute?.region ?? 'Bay Area'}.`
    );
    const leader = riders.find((r) => r.name === tripRiderName);
    setSelectedAttendeeIds(leader ? [leader.id] : []);
    setAttendeeSearch('');
    setShowFinishDialog(true);
  };

  const toggleAttendee = (riderId: string) => {
    setSelectedAttendeeIds((prev) => {
      const next = prev.includes(riderId)
        ? prev.filter((id) => id !== riderId)
        : [...prev, riderId];
      if (next.length > tripRiderCount) {
        setTripRiderCount(next.length);
      }
      return next;
    });
  };

  const filteredModalRiders = useMemo(() => {
    const q = attendeeSearch.trim().toLowerCase();
    if (!q) return riders;
    return riders.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.paceGroup.toLowerCase().includes(q)
    );
  }, [riders, attendeeSearch]);

  const handleSaveTrip = async () => {
    if (!tripTitle.trim()) return;
    setSavingTrip(true);
    try {
      const useRecorded = gpsPoints.length >= 3;
      const finalPath = useRecorded
        ? gpsPoints.map((p) => ({lat: p.lat, lng: p.lng}))
        : activeRoute?.path ?? [];
      const finalProfile = useRecorded
        ? liveElevationSamples
        : activeRoute?.elevationProfile ?? [];
      const finalDist = useRecorded
        ? Math.max(0.2, liveDistanceMi)
        : activeRoute?.distanceMi ?? 26.0;
      const finalGain = useRecorded
        ? liveElevationGainFt
        : activeRoute?.elevationGainFt ?? 1800;
      const finalDurationMin = Math.max(
        1,
        Math.round(elapsedSec / 60) || activeRoute?.estimatedDurationMin || 155
      );

      const payload = {
        title: tripTitle.trim(),
        date: new Date().toISOString().slice(0, 10),
        startTime: '07:30 AM',
        region: activeRoute?.region ?? 'Marin',
        routeId: activeRoute?.id ?? 'custom-gps-track',
        routeName: activeRoute?.name ?? tripTitle.trim(),
        distanceMi: finalDist,
        elevationGainFt: finalGain,
        durationMin: finalDurationMin,
        riderCount: tripRiderCount,
        notes: tripNotes.trim(),
        path: finalPath,
        elevationProfile: finalProfile,
        coverImage: activeRoute?.coverImage,
        status: 'completed' as const,
        recordedBy: tripRiderName,
        attendeeIds: selectedAttendeeIds,
      };

      const saveOfflineFallback = async () => {
        const tempId = `offline-${Date.now()}`;
        const avgSpeedMph = Number((finalDist / (finalDurationMin / 60)).toFixed(1));
        const localEvent: RideEvent = {
          id: tempId,
          ...payload,
          avgSpeedMph,
          attendeeIds: selectedAttendeeIds,
          topClimbers: [],
        };
        await idbCache.saveEvent(localEvent);
        await idbCache.enqueueOutbox({
          id: `outbox-ev-${Date.now()}`,
          kind: 'create-event',
          localTempId: tempId,
          label: localEvent.title,
          payload,
          createdAt: new Date().toISOString(),
        });
        await idbCache.clearDraftTrack();
        handleResetTrack();
        setShowFinishDialog(false);
        onOutboxChanged?.();
        onEventSaved(localEvent);
      };

      if (!navigator.onLine) {
        await saveOfflineFallback();
        return;
      }

      try {
        const res = await ownerFetch('/api/events', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const body = (await res.json()) as {error?: string};
          throw new Error(body.error ?? 'Failed to save ride event JSON.');
        }

        const saved = (await res.json()) as RideEvent;
        await idbCache.saveEvent(saved);
        await idbCache.clearDraftTrack();
        handleResetTrack();
        setShowFinishDialog(false);
        onEventSaved(saved);
      } catch (innerErr) {
        if (isLikelyOfflineError(innerErr)) {
          await saveOfflineFallback();
          return;
        }
        throw innerErr;
      }
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setGpsError(err instanceof Error ? err.message : 'Unable to save ride.');
      }
    } finally {
      setSavingTrip(false);
    }
  };

  const handleComputeNewRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!originText.trim() || !destText.trim()) return;
    const intermediates = waypointText.trim() ? [waypointText.trim()] : [];
    const result = await computeCyclingRoute(
      originText.trim(),
      destText.trim(),
      intermediates
    );
    if (result) {
      setBuiltPreview(result);
    }
  };

  const handleSaveNewRoute = async () => {
    if (!builtPreview || !newRouteName.trim()) return;
    setSavingRoute(true);
    const routePayload = {
      name: newRouteName.trim(),
      region: newRouteRegion,
      meetupSpot: originText.trim(),
      distanceMi: builtPreview.distanceMi,
      elevationGainFt: builtPreview.elevationGainFt,
      estimatedDurationMin: builtPreview.estimatedDurationMin,
      difficulty:
        builtPreview.elevationGainFt > 2200
          ? ('Climbing Loop' as const)
          : ('Steady Tempo' as const),
      description: `Bay Area cycling route from ${originText.trim()} to ${destText.trim()}.`,
      waypoints: [
        {
          label: originText.trim(),
          lat: builtPreview.path[0].lat,
          lng: builtPreview.path[0].lng,
        },
        {
          label: destText.trim(),
          lat: builtPreview.path[builtPreview.path.length - 1].lat,
          lng: builtPreview.path[builtPreview.path.length - 1].lng,
        },
      ],
      path: builtPreview.path,
      elevationProfile: builtPreview.elevationProfile,
      createdBy: tripRiderName,
    };

    const saveRouteOffline = async () => {
      const tempId = `offline-route-${Date.now()}`;
      const localRoute: CyclingRoute = {
        id: tempId,
        ...routePayload,
        coverImage: '/src/assets/images/bay_area_hero_ride_1797142446172.jpg',
        createdAt: new Date().toISOString(),
      };
      await idbCache.saveRoute(localRoute);
      await idbCache.enqueueOutbox({
        id: `outbox-route-${Date.now()}`,
        kind: 'create-route',
        localTempId: tempId,
        label: localRoute.name,
        payload: routePayload,
        createdAt: new Date().toISOString(),
      });
      onOutboxChanged?.();
      onRouteCreated(localRoute);
      setSelectedRouteId(localRoute.id);
      setBuiltPreview(null);
      setNewRouteName('');
      setMode('track');
    };

    try {
      if (!navigator.onLine) {
        await saveRouteOffline();
        return;
      }
      try {
        const res = await ownerFetch('/api/routes', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(routePayload),
        });
        if (!res.ok) {
          const body = (await res.json()) as {error?: string};
          throw new Error(body.error ?? 'Failed to save route');
        }
        const created = (await res.json()) as CyclingRoute;
        await idbCache.saveRoute(created);
        onRouteCreated(created);
        setSelectedRouteId(created.id);
        setBuiltPreview(null);
        setNewRouteName('');
        setMode('track');
      } catch (innerErr) {
        if (isLikelyOfflineError(innerErr)) {
          await saveRouteOffline();
          return;
        }
        throw innerErr;
      }
    } catch (err) {
      if (err instanceof OwnerAuthRequiredError) {
        onRequireOwnerAuth();
      } else {
        setGpsError(err instanceof Error ? err.message : 'Could not save route.');
      }
    } finally {
      setSavingRoute(false);
    }
  };

  const displayElevationProfile =
    mode === 'create-route' && builtPreview
      ? builtPreview.elevationProfile
      : gpsPoints.length >= 2 && liveElevationGainFt > 0
        ? liveElevationSamples
        : activeRoute?.elevationProfile ?? [];

  const displayPath =
    mode === 'create-route' && builtPreview
      ? builtPreview.path
      : activeRoute?.path ?? [];

  const liveProgress =
    sourceType === 'sim' && activeRoute && activeRoute.path.length > 1
      ? Math.min(1, gpsPoints.length / activeRoute.path.length)
      : undefined;

  const currentPos =
    gpsPoints.length > 0
      ? {
          lat: gpsPoints[gpsPoints.length - 1].lat,
          lng: gpsPoints[gpsPoints.length - 1].lng,
        }
      : null;

  return (
    <div className="space-y-6">
      {/* Mode Switch Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Live Ride &amp; Route Map
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            iPhone GPS, elevation profile &amp; route sharing
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('track')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              mode === 'track'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Live Ride
          </button>
          <button
            type="button"
            onClick={() => setMode('create-route')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              mode === 'create-route'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Build Route
          </button>
        </div>
      </div>

      {mode === 'track' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Interactive Map & Elevation Profile */}
          <div className="lg:col-span-8 space-y-4">
            <BayAreaMap
              routePath={displayPath}
              liveTrackPath={gpsPoints.map((p) => ({lat: p.lat, lng: p.lng}))}
              waypoints={activeRoute?.waypoints ?? []}
              currentPosition={currentPos}
              followCurrentPosition={trackingState === 'active' && followRider}
              heightClassName="h-[340px] sm:h-[420px]"
            />

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Elevation Profile
                  </h2>
                  <p className="text-xs text-slate-500">
                    {elevSourceNote}
                  </p>
                </div>
                <div className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                  Planned: {activeRoute?.distanceMi ?? 0} mi · +
                  {activeRoute?.elevationGainFt.toLocaleString() ?? 0} ft
                </div>
              </div>
              <ElevationProfileChart
                samples={displayElevationProfile}
                highlightProgress={liveProgress}
              />
            </div>
          </div>

          {/* Right: iPhone Cockpit & Controls */}
          <div className="lg:col-span-4 space-y-4">
            {/* Route Selector + Share */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <label
                htmlFor="route-select"
                className="block text-xs font-semibold text-slate-700"
              >
                Saturday Route
              </label>
              <select
                id="route-select"
                value={selectedRouteId}
                onChange={(e) => setSelectedRouteId(e.target.value)}
                disabled={trackingState === 'active'}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.distanceMi} mi)
                  </option>
                ))}
              </select>

              {activeRoute && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 truncate min-w-0 flex-1">
                      Meetup: {activeRoute.meetupSpot}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => downloadRouteGpx(activeRoute)}
                        title="Download GPX file for bike computer or watch"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        GPX
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareRoute(activeRoute)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Share
                      </button>
                      {isOwner && trackingState !== 'active' && (
                        <>
                          <button
                            type="button"
                            onClick={openRouteEditor}
                            title="Edit route details"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                            aria-label="Edit route"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRoute(false);
                              setConfirmDeleteRoute((v) => !v);
                            }}
                            title="Delete route"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700 hover:border-red-200 min-h-[36px]"
                            aria-label="Delete route"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {confirmDeleteRoute && isOwner && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 flex items-center justify-between gap-2 text-xs text-red-900">
                      <span className="truncate font-medium">
                        Delete &ldquo;{activeRoute.name}&rdquo;?
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoute(false)}
                          className="rounded-md border border-red-200 bg-white px-2.5 py-1 font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingRouteEdit}
                          onClick={() => void handleDeleteActiveRoute()}
                          className="rounded-md bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {savingRouteEdit ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  )}

                  {editingRoute && isOwner && (
                    <form
                      onSubmit={(e) => void handleSaveRouteEdit(e)}
                      className="pt-3 border-t border-slate-200 space-y-2.5"
                    >
                      <input
                        type="text"
                        required
                        value={editRouteName}
                        onChange={(e) => setEditRouteName(e.target.value)}
                        placeholder="Route name"
                        className="w-full min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={editRouteRegion}
                          onChange={(e) => setEditRouteRegion(e.target.value as BayAreaRegion)}
                          className="min-h-[36px] rounded-lg border border-slate-300 px-2 text-xs bg-white"
                        >
                          <option value="Marin">Marin</option>
                          <option value="Peninsula">Peninsula</option>
                          <option value="East Bay">East Bay</option>
                          <option value="San Francisco">San Francisco</option>
                          <option value="South Bay">South Bay</option>
                        </select>
                        <input
                          type="text"
                          value={editRouteMeetup}
                          onChange={(e) => setEditRouteMeetup(e.target.value)}
                          placeholder="Meetup spot"
                          className="min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={editRouteDesc}
                        onChange={(e) => setEditRouteDesc(e.target.value)}
                        placeholder="Route description"
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingRoute(false)}
                          className="min-h-[34px] rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingRouteEdit}
                          className="min-h-[34px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {savingRouteEdit ? 'Saving...' : 'Save Route'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* Real-time Telemetry Cockpit */}
            <div className="rounded-xl border border-slate-200 bg-slate-900 text-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-amber-400">
                  {trackingState === 'active'
                    ? autoPaused
                      ? 'AUTO-PAUSED (AT STOP)'
                      : sourceType === 'gps'
                        ? 'LIVE IPHONE GPS'
                        : 'SIMULATED BAY AREA RIDE'
                    : trackingState === 'paused'
                      ? 'RIDE PAUSED'
                      : 'READY TO TRACK'}
                </span>
                <button
                  type="button"
                  onClick={() => setFollowRider((v) => !v)}
                  className="text-xs text-slate-300 hover:text-white underline"
                >
                  {followRider ? 'Camera: Following' : 'Camera: Free'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[11px] text-slate-400">Distance</p>
                  <p className="text-2xl font-bold font-mono tabular-nums">
                    {liveDistanceMi.toFixed(2)} <span className="text-xs font-normal text-slate-400">mi</span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Elevation Gain</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-amber-400">
                    +{liveElevationGainFt.toLocaleString()}{' '}
                    <span className="text-xs font-normal text-slate-400">ft</span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Current Altitude</p>
                  <p className="text-xl font-semibold font-mono tabular-nums">
                    {currentElevFt !== null ? `${currentElevFt.toLocaleString()} ft` : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Speed · Time</p>
                  <p className="text-xl font-semibold font-mono tabular-nums">
                    {currentSpeedMph.toFixed(1)} mph
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-300 tabular-nums">
                  <span>
                    Elapsed: {Math.floor(elapsedSec / 60)}:
                    {String(elapsedSec % 60).padStart(2, '0')}
                  </span>
                  <span className="flex items-center gap-2">
                    {wakeLockActive && (
                      <span className="text-emerald-400">Screen Awake ·</span>
                    )}
                    <span>{gpsPoints.length} GPS pts</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPauseEnabled((v) => {
                        if (v) {
                          setAutoPaused(false);
                          lowSpeedSinceRef.current = null;
                        }
                        return !v;
                      });
                    }}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      autoPauseEnabled
                        ? 'bg-slate-800 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-800/50 text-slate-400 border border-slate-700'
                    }`}
                  >
                    Auto-Pause: {autoPauseEnabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={toggleVoiceCues}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      voiceCuesEnabled
                        ? 'bg-slate-800 text-amber-300 border border-amber-500/40'
                        : 'bg-slate-800/50 text-slate-400 border border-slate-700'
                    }`}
                  >
                    {voiceCuesEnabled ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    Voice Splits: {voiceCuesEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>

            {/* Explicit Location Consent (Google Maps Compliance) */}
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={locationConsent}
                onChange={(e) => setLocationConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span>
                Allow live GPS location &amp; elevation tracking on this device for this Saturday ride (saved locally in IndexedDB until you publish).
              </span>
            </label>

            {gpsError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {gpsError}
              </div>
            )}

            {/* Primary Ride Controls */}
            <div className="space-y-2.5">
              {trackingState !== 'active' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleStartGps()}
                    className="min-h-[46px] rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <Navigation className="w-4 h-4" />
                    Start Live GPS
                  </button>
                  <button
                    type="button"
                    onClick={handleStartSimulation}
                    className="min-h-[46px] rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <Compass className="w-4 h-4" />
                    Simulate Ride
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handlePause}
                  className="w-full min-h-[46px] rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Pause className="w-4 h-4" />
                  Pause Tracking
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={openFinishModal}
                  className="min-h-[44px] rounded-xl border border-slate-900 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-4 h-4 text-amber-600" />
                  Finish &amp; Save Trip
                </button>
                <button
                  type="button"
                  onClick={handleResetTrack}
                  disabled={gpsPoints.length === 0 && elapsedSec === 0}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>

              {trackingState !== 'active' && (
                <div>
                  <input
                    ref={gpxInputRef}
                    type="file"
                    accept=".gpx,application/gpx+xml"
                    onChange={(e) => void handleImportGpx(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => gpxInputRef.current?.click()}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-600" />
                    Import GPX Track (Apple Watch / Garmin / Strava)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : !isOwner ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3 max-w-lg mx-auto">
          <Lock className="w-6 h-6 text-slate-500 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-900">
            Owner Mode Required to Build Routes
          </h2>
          <p className="text-sm text-slate-600">
            Read-only visitors can view, ride, and share all saved Saturday routes. Unlock Owner mode to calculate and save new Google Maps routes.
          </p>
          <button
            type="button"
            onClick={onRequireOwnerAuth}
            className="min-h-[42px] rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            Unlock Owner Mode
          </button>
        </div>
      ) : (
        /* Route Builder Mode (Google Maps Routes API + Elevation API) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => void handleComputeNewRoute(e)}
            className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Build Cycling Route
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Computes a bike route and elevation profile via Google Maps.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Route Title
              </label>
              <input
                type="text"
                value={newRouteName}
                onChange={(e) => setNewRouteName(e.target.value)}
                placeholder="e.g., Sausalito to Hawk Hill Coffee Loop"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bay Area Region
              </label>
              <select
                value={newRouteRegion}
                onChange={(e) => setNewRouteRegion(e.target.value as BayAreaRegion)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
              >
                <option value="Marin">Marin</option>
                <option value="Peninsula">Peninsula</option>
                <option value="East Bay">East Bay</option>
                <option value="San Francisco">San Francisco</option>
                <option value="South Bay">South Bay</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meetup Start Location
              </label>
              <input
                type="text"
                value={originText}
                onChange={(e) => setOriginText(e.target.value)}
                placeholder="Sausalito Ferry Landing, CA"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Scenic / Climb Waypoint (Optional)
              </label>
              <input
                type="text"
                value={waypointText}
                onChange={(e) => setWaypointText(e.target.value)}
                placeholder="Hawk Hill, Mill Valley, CA"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Finish / Coffee Stop
              </label>
              <input
                type="text"
                value={destText}
                onChange={(e) => setDestText(e.target.value)}
                placeholder="Mill Valley Depot Cafe, CA"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                required
              />
            </div>

            {mapsRouteError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {mapsRouteError}
              </div>
            )}

            <button
              type="submit"
              disabled={!isMapsReady || isComputingRoute}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <RouteIcon className="w-4 h-4" />
              {isComputingRoute
                ? 'Computing Route & Elevation...'
                : 'Calculate Google Maps Route'}
            </button>

            {builtPreview && (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="grid grid-cols-3 divide-x divide-slate-200 text-center font-mono tabular-nums py-1">
                  <div>
                    <p className="text-[11px] text-slate-500">Distance</p>
                    <p className="text-sm font-bold text-slate-900">
                      {builtPreview.distanceMi} mi
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Elev Gain</p>
                    <p className="text-sm font-bold text-amber-700">
                      +{builtPreview.elevationGainFt.toLocaleString()} ft
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Est Time</p>
                    <p className="text-sm font-bold text-slate-900">
                      {formatDuration(builtPreview.estimatedDurationMin)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSaveNewRoute()}
                  disabled={savingRoute || !newRouteName.trim()}
                  className="w-full min-h-[44px] rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  {savingRoute ? 'Saving Route JSON...' : 'Save & Share Club Route'}
                </button>
              </div>
            )}
          </form>

          <div className="lg:col-span-7 space-y-4">
            <BayAreaMap
              routePath={displayPath}
              waypoints={
                builtPreview && builtPreview.path.length >= 2
                  ? [
                      {
                        label: originText,
                        lat: builtPreview.path[0].lat,
                        lng: builtPreview.path[0].lng,
                      },
                      {
                        label: destText,
                        lat: builtPreview.path[builtPreview.path.length - 1].lat,
                        lng: builtPreview.path[builtPreview.path.length - 1].lng,
                      },
                    ]
                  : []
              }
              heightClassName="h-[340px] sm:h-[400px]"
            />
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Computed Elevation Profile (96 Samples)
              </h3>
              <ElevationProfileChart samples={displayElevationProfile} />
            </div>
          </div>
        </div>
      )}

      {/* Finish & Save Trip JSON Modal */}
      {showFinishDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              Save Saturday Trip JSON
            </h3>
            <p className="text-xs text-slate-500">
              Saves one structured JSON file for this trip, updates checked-in riders on the 100-rider leaderboard, and opens the Recap Video studio.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Event Title
              </label>
              <input
                type="text"
                value={tripTitle}
                onChange={(e) => setTripTitle(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ride Leader
                </label>
                <select
                  value={tripRiderName}
                  onChange={(e) => setTripRiderName(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  {riders.slice(0, 25).map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Group Turnout
                </label>
                <input
                  type="number"
                  min={1}
                  max={150}
                  value={tripRiderCount}
                  onChange={(e) => setTripRiderCount(Number(e.target.value))}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                />
              </div>
            </div>

            {/* Saturday Attendance Check-In */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Leaderboard Check-In ({selectedAttendeeIds.length} riders selected)
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const topIds = riders.slice(0, 10).map((r) => r.id);
                      setSelectedAttendeeIds(topIds);
                      if (topIds.length > tripRiderCount) {
                        setTripRiderCount(topIds.length);
                      }
                    }}
                    className="font-semibold text-amber-700 hover:underline"
                  >
                    Top 10
                  </button>
                  {selectedAttendeeIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedAttendeeIds([])}
                      className="font-semibold text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <input
                type="search"
                value={attendeeSearch}
                onChange={(e) => setAttendeeSearch(e.target.value)}
                placeholder="Search 100 riders by name or city..."
                className="w-full min-h-[36px] rounded-lg border border-slate-300 px-3 text-xs"
              />
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                {filteredModalRiders.map((r) => {
                  const checked = selectedAttendeeIds.includes(r.id);
                  return (
                    <label
                      key={r.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAttendee(r.id)}
                          className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                        />
                        <span className="font-medium text-slate-800 truncate">
                          {r.name}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {r.city} · {r.paceGroup.split(' ')[0]}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Saturday Ride Notes
              </label>
              <textarea
                rows={2}
                value={tripNotes}
                onChange={(e) => setTripNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowFinishDialog(false)}
                className="min-h-[42px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingTrip}
                onClick={() => void handleSaveTrip()}
                className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {savingTrip ? 'Saving...' : 'Save Trip & Generate Video'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
