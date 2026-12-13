import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {useCallback, useEffect, useRef, useState} from 'react';
import type {ElevationSample, RouteWaypoint} from '../types/cycling';
import {computeTrackDistanceMi, metersToFeet} from '../services/geoUtils';

interface BayAreaMapProps {
  routePath: Array<{lat: number; lng: number}>;
  liveTrackPath?: Array<{lat: number; lng: number}>;
  waypoints?: RouteWaypoint[];
  currentPosition?: {lat: number; lng: number} | null;
  heightClassName?: string;
  followCurrentPosition?: boolean;
}

export function BayAreaMap({
  routePath,
  liveTrackPath = [],
  waypoints = [],
  currentPosition = null,
  heightClassName = 'h-[340px] md:h-[420px]',
  followCurrentPosition = false,
}: BayAreaMapProps) {
  const map = useMap();
  const routePolylineRef = useRef<google.maps.Polyline | null>(null);
  const livePolylineRef = useRef<google.maps.Polyline | null>(null);
  const lastBoundsKeyRef = useRef<string>('');

  // Render planned route polyline imperatively via useRef
  useEffect(() => {
    if (!map) return;

    if (routePolylineRef.current) {
      routePolylineRef.current.setMap(null);
      routePolylineRef.current = null;
    }

    if (routePath.length >= 2) {
      const poly = new google.maps.Polyline({
        path: routePath,
        geodesic: true,
        strokeColor: '#D97706',
        strokeOpacity: 0.92,
        strokeWeight: 4.5,
      });
      poly.setMap(map);
      routePolylineRef.current = poly;

      const first = routePath[0];
      const mid = routePath[Math.floor(routePath.length / 2)];
      const boundsKey = `${routePath.length}:${first.lat.toFixed(4)},${first.lng.toFixed(4)}:${mid.lat.toFixed(4)},${mid.lng.toFixed(4)}`;
      if (lastBoundsKeyRef.current !== boundsKey && !followCurrentPosition) {
        lastBoundsKeyRef.current = boundsKey;
        const bounds = new google.maps.LatLngBounds();
        for (const pt of routePath) {
          bounds.extend(pt);
        }
        map.fitBounds(bounds, 36);
      }
    }

    return () => {
      if (routePolylineRef.current) {
        routePolylineRef.current.setMap(null);
        routePolylineRef.current = null;
      }
    };
  }, [map, routePath, followCurrentPosition]);

  // Render live GPS breadcrumb trail
  useEffect(() => {
    if (!map) return;

    if (livePolylineRef.current) {
      livePolylineRef.current.setMap(null);
      livePolylineRef.current = null;
    }

    if (liveTrackPath.length >= 2) {
      const livePoly = new google.maps.Polyline({
        path: liveTrackPath,
        geodesic: true,
        strokeColor: '#059669',
        strokeOpacity: 0.95,
        strokeWeight: 5,
      });
      livePoly.setMap(map);
      livePolylineRef.current = livePoly;
    }

    return () => {
      if (livePolylineRef.current) {
        livePolylineRef.current.setMap(null);
        livePolylineRef.current = null;
      }
    };
  }, [map, liveTrackPath]);

  // Follow live GPS position smoothly
  const curLat = currentPosition?.lat;
  const curLng = currentPosition?.lng;
  useEffect(() => {
    if (!map || !followCurrentPosition || curLat === undefined || curLng === undefined) {
      return;
    }
    map.panTo({lat: curLat, lng: curLng});
  }, [map, followCurrentPosition, curLat, curLng]);

  const initialCenter =
    currentPosition ??
    routePath[0] ?? {
      lat: 37.8045,
      lng: -122.4648,
    };

  return (
    <div
      className={`w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClassName}`}
    >
      <GoogleMap
        defaultCenter={initialCenter}
        defaultZoom={12}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        disableDefaultUI={false}
        mapTypeControl={true}
        streetViewControl={false}
        fullscreenControl={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{width: '100%', height: '100%'}}
      >
        {waypoints.map((wp, idx) => (
          <AdvancedMarker
            key={`${wp.label}-${idx}`}
            position={{lat: wp.lat, lng: wp.lng}}
            title={wp.label}
          >
            <Pin
              background={idx === 0 ? '#0F172A' : '#D97706'}
              glyphColor="#FFFFFF"
              borderColor="#FFFFFF"
              glyphText={idx === 0 ? 'S' : String(idx)}
            />
          </AdvancedMarker>
        ))}

        {currentPosition && (
          <AdvancedMarker position={currentPosition} title="Live Rider GPS">
            <div className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-600 border-2 border-white shadow-md">
              <div className="w-2 h-2 rounded-full bg-white" />
            </div>
          </AdvancedMarker>
        )}
      </GoogleMap>
    </div>
  );
}

/**
 * Hook wrapping modern Google Maps Routes API (Route.computeRoutes)
 * and ElevationService.getElevationAlongPath() for creating & sharing Bay Area cycling routes.
 */
export function useGoogleRouteBuilder() {
  const routesLib = useMapsLibrary('routes');
  const elevationLib = useMapsLibrary('elevation');
  const [isComputing, setIsComputing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastRequestKeyRef = useRef<string | null>(null);

  const computeCyclingRoute = useCallback(
    async (
      origin: string | google.maps.LatLngLiteral,
      destination: string | google.maps.LatLngLiteral,
      intermediates: Array<string | google.maps.LatLngLiteral> = []
    ): Promise<{
      path: Array<{lat: number; lng: number}>;
      distanceMi: number;
      estimatedDurationMin: number;
      elevationGainFt: number;
      elevationProfile: ElevationSample[];
    } | null> => {
      if (!routesLib || !elevationLib) {
        setError('Google Maps libraries are still loading.');
        return null;
      }

      const key = JSON.stringify({origin, destination, intermediates});
      if (lastRequestKeyRef.current === key && isComputing) return null;
      lastRequestKeyRef.current = key;

      setIsComputing(true);
      setError(null);

      try {
        const request: google.maps.routes.ComputeRoutesRequest = {
          origin,
          destination,
          ...(intermediates.length > 0
            ? {intermediates: intermediates.map((loc) => ({location: loc}))}
            : {}),
          travelMode: 'BICYCLING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        };

        const {routes} = await routesLib.Route.computeRoutes(request);
        if (!routes || routes.length === 0) {
          setError('No cycling route found between those Bay Area points.');
          return null;
        }

        const primary = routes[0];
        const rawPath = (primary.path ?? []).map((pt) => ({
          lat: pt.lat,
          lng: pt.lng,
        }));

        if (rawPath.length < 2) {
          setError('Route returned insufficient geometry.');
          return null;
        }

        const distanceMi = primary.distanceMeters
          ? Number((primary.distanceMeters / 1609.344).toFixed(1))
          : computeTrackDistanceMi(rawPath);

        const estimatedDurationMin = primary.durationMillis
          ? Math.max(45, Math.round(primary.durationMillis / 60000))
          : Math.round((distanceMi / 11.5) * 60);

        // Downsample vertices to <= 250 for ElevationService path request
        const step = Math.max(1, Math.floor(rawPath.length / 200));
        const sampledVertices = rawPath.filter((_, idx) => idx % step === 0);
        if (sampledVertices[sampledVertices.length - 1] !== rawPath[rawPath.length - 1]) {
          sampledVertices.push(rawPath[rawPath.length - 1]);
        }

        const elevator = new elevationLib.ElevationService();
        const elevResponse = await elevator.getElevationAlongPath({
          path: sampledVertices,
          samples: 96,
        });

        const results = elevResponse.results ?? [];
        let elevationGainFt = 0;
        const elevationProfile: ElevationSample[] = results.map((res, idx) => {
          const elevFt = Math.round(metersToFeet(res.elevation));
          const distMi = Number(
            ((idx / Math.max(1, results.length - 1)) * distanceMi).toFixed(2)
          );
          const lat = res.location?.lat() ?? sampledVertices[0].lat;
          const lng = res.location?.lng() ?? sampledVertices[0].lng;
          let gradePct = 0;
          if (idx > 0) {
            const prevFt = Math.round(metersToFeet(results[idx - 1].elevation));
            const diff = elevFt - prevFt;
            if (diff > 2.5) elevationGainFt += diff;
            const segFt = Math.max(
              100,
              (distanceMi / Math.max(1, results.length - 1)) * 5280
            );
            gradePct = Number(((diff / segFt) * 100).toFixed(1));
          }
          return {distanceMi: distMi, elevationFt: elevFt, lat, lng, gradePct};
        });

        return {
          path: rawPath,
          distanceMi,
          estimatedDurationMin,
          elevationGainFt: Math.round(elevationGainFt),
          elevationProfile,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setError(msg || 'Failed to compute Google Maps route & elevation.');
        return null;
      } finally {
        setIsComputing(false);
      }
    },
    [routesLib, elevationLib, isComputing]
  );

  const lookupPointElevationFt = useCallback(
    async (lat: number, lng: number): Promise<number | null> => {
      if (!elevationLib) return null;
      try {
        const elevator = new elevationLib.ElevationService();
        const {results} = await elevator.getElevationForLocations({
          locations: [{lat, lng}],
        });
        if (results && results[0]) {
          return Math.round(metersToFeet(results[0].elevation));
        }
        return null;
      } catch {
        return null;
      }
    },
    [elevationLib]
  );

  return {
    computeCyclingRoute,
    lookupPointElevationFt,
    isComputing,
    isReady: Boolean(routesLib && elevationLib),
    error,
  };
}
