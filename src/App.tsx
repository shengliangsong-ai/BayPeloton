import {APIProvider} from '@vis.gl/react-google-maps';
import {
  Activity,
  Calendar,
  Compass,
  Trophy,
} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {DashboardView} from './components/DashboardView';
import {EventDetailModal} from './components/EventDetailModal';
import {EventsArchiveView} from './components/EventsArchiveView';
import {LeaderboardView} from './components/LeaderboardView';
import {LiveRideTracker} from './components/LiveRideTracker';
import {OfflineIndicator} from './components/PWAInstallButton';
import {idbCache} from './services/indexedDb';
import {initYouTubeAuth} from './services/youtubeAuth';
import type {
  ClubSummary,
  CyclingRoute,
  RideEvent,
  RiderMember,
} from './types/cycling';

type ActiveTab = 'dashboard' | 'live' | 'events' | 'leaderboard';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [summary, setSummary] = useState<ClubSummary | null>(null);
  const [routes, setRoutes] = useState<CyclingRoute[]>([]);
  const [events, setEvents] = useState<RideEvent[]>([]);
  const [riders, setRiders] = useState<RiderMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<RideEvent | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Listen for Google Maps Demo Key quota errors
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Initialize Firebase Auth state listener for YouTube uploads
  useEffect(() => {
    const unsub = initYouTubeAuth();
    return unsub;
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      const [sumRes, routesRes, eventsRes, ridersRes] = await Promise.all([
        fetch('/api/summary'),
        fetch('/api/routes'),
        fetch('/api/events'),
        fetch('/api/riders'),
      ]);

      if (sumRes.ok && routesRes.ok && eventsRes.ok && ridersRes.ok) {
        const [sumData, routesData, eventsData, ridersData] = (await Promise.all([
          sumRes.json(),
          routesRes.json(),
          eventsRes.json(),
          ridersRes.json(),
        ])) as [ClubSummary, CyclingRoute[], RideEvent[], RiderMember[]];

        setSummary(sumData);
        setRoutes(routesData);
        setEvents(eventsData);
        setRiders(ridersData);

        void idbCache.saveRoutes(routesData);
        void idbCache.saveEvents(eventsData);
        void idbCache.saveRiders(ridersData);
      } else {
        throw new Error('Server fetch returned non-OK status');
      }
    } catch {
      // Offline fallback from IndexedDB
      const [cachedRoutes, cachedEvents, cachedRiders] = await Promise.all([
        idbCache.getRoutes(),
        idbCache.getEvents(),
        idbCache.getRiders(),
      ]);
      if (cachedRoutes.length > 0) setRoutes(cachedRoutes);
      if (cachedEvents.length > 0) {
        setEvents(
          [...cachedEvents].sort((a, b) => b.date.localeCompare(a.date))
        );
      }
      if (cachedRiders.length > 0) {
        setRiders(
          [...cachedRiders].sort((a, b) => b.totalDistanceMi - a.totalDistanceMi)
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  // Support shared route links like ?route=marin-headlands-hawk-hill
  useEffect(() => {
    if (routes.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const routeParam = params.get('route');
    if (routeParam && routes.some((r) => r.id === routeParam)) {
      setSelectedRouteId(routeParam);
      setActiveTab('live');
    }
  }, [routes]);

  const handleStartRide = (routeId?: string) => {
    if (routeId) setSelectedRouteId(routeId);
    setActiveTab('live');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleShareRoute = async (route: CyclingRoute) => {
    const shareUrl = `${window.location.origin}/?route=${encodeURIComponent(route.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${route.name} — Bay Peloton`,
          text: `${route.distanceMi} mi · +${route.elevationGainFt.toLocaleString()} ft Bay Area Saturday ride`,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setShareToast(`Route link copied: ${route.name}`);
      window.setTimeout(() => setShareToast(null), 3200);
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleRouteCreated = (created: CyclingRoute) => {
    setRoutes((prev) => [created, ...prev]);
    setShareToast(`Saved & shared route: ${created.name}`);
    window.setTimeout(() => setShareToast(null), 3200);
  };

  const handleEventSaved = (saved: RideEvent) => {
    setEvents((prev) => [saved, ...prev]);
    void loadAllData();
    setSelectedEvent(saved);
  };

  const handleEventUpdated = (updated: RideEvent) => {
    setEvents((prev) =>
      prev.map((ev) => (ev.id === updated.id ? updated : ev))
    );
    setSelectedEvent(updated);
  };

  const handleRiderAdded = (created: RiderMember) => {
    setRiders((prev) => [created, ...prev]);
    void loadAllData();
  };

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';

  return (
    <APIProvider
      apiKey={mapsApiKey}
      language="en"
      region="US"
    >
      <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 md:pb-12">
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Top Bar Contract: 3 zones (Wordmark — 4 single-line links — 1 primary CTA) */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              Bay Peloton
            </button>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            >
              {(
                [
                  {id: 'dashboard', label: 'Dashboard'},
                  {id: 'live', label: 'Live Ride'},
                  {id: 'events', label: 'Events'},
                  {id: 'leaderboard', label: 'Leaderboard'},
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    activeTab === item.id
                      ? 'border-amber-600 text-slate-900 font-semibold'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => handleStartRide()}
                className="min-h-[38px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Start Ride
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {loading ? (
            <div className="space-y-6">
              <div className="h-[340px] rounded-2xl bg-slate-200 animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((k) => (
                  <div
                    key={k}
                    className="h-28 rounded-xl bg-slate-200 animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  summary={summary}
                  routes={routes}
                  events={events}
                  topRiders={riders}
                  onStartRide={handleStartRide}
                  onOpenEvent={(ev) => setSelectedEvent(ev)}
                  onNavigateTab={setActiveTab}
                  onShareRoute={(r) => void handleShareRoute(r)}
                />
              )}

              {activeTab === 'live' && (
                <LiveRideTracker
                  routes={routes}
                  riders={riders}
                  initialRouteId={selectedRouteId}
                  onRouteCreated={handleRouteCreated}
                  onEventSaved={handleEventSaved}
                  onShareRoute={(r) => void handleShareRoute(r)}
                />
              )}

              {activeTab === 'events' && (
                <EventsArchiveView
                  events={events}
                  onOpenEvent={(ev) => setSelectedEvent(ev)}
                  onEventImported={(ev) => {
                    setEvents((prev) => [ev, ...prev.filter((p) => p.id !== ev.id)]);
                    void loadAllData();
                  }}
                />
              )}

              {activeTab === 'leaderboard' && (
                <LeaderboardView
                  riders={riders}
                  onRiderAdded={handleRiderAdded}
                />
              )}
            </>
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="hidden md:block border-t border-slate-200 bg-white mt-12">
          <div className="mx-auto max-w-7xl px-6 lg:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <span>
              Bay Peloton · Saturday Morning Bay Area Cycling Club · 100 Riders
            </span>
            <span>
              Structured Trip JSON + IndexedDB Offline Cache · Maps &amp; Elevation via Google Maps Platform
            </span>
          </div>
        </footer>

        {/* Mobile Thumb-Zone Bottom Tab Bar (<= 15% viewport height) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
        >
          <div className="grid grid-cols-4 h-16 items-center">
            {(
              [
                {id: 'dashboard', label: 'Club', icon: Activity},
                {id: 'live', label: 'Live Ride', icon: Compass},
                {id: 'events', label: 'Events', icon: Calendar},
                {id: 'leaderboard', label: 'Leaders', icon: Trophy},
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex flex-col items-center justify-center h-full min-h-[44px] ${
                    isActive ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="mt-1 text-[11px] font-medium tracking-tight">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Event Detail & Video Studio Modal */}
        {selectedEvent && (
          <EventDetailModal
            event={selectedEvent}
            onClose={() => setSelectedEvent(null)}
            onEventUpdated={handleEventUpdated}
          />
        )}

        {/* Share Toast */}
        {shareToast && (
          <div className="fixed top-20 right-4 z-50 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
            {shareToast}
          </div>
        )}

        <OfflineIndicator />
      </div>
    </APIProvider>
  );
}
