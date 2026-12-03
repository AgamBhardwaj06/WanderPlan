import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Fix default Leaflet marker icon paths in production Vite builds
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow
});

export function hasValidCoordinates(activity) {
  const lat = activity?.location?.lat;
  const lng = activity?.location?.lng;
  if (lat === null || lat === undefined || lat === '') return false;
  if (lng === null || lng === undefined || lng === '') return false;
  return Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
}

function buildNumberedMarkerIcon(number) {
  return L.divIcon({
    className: 'wanderplan-numbered-marker',
    html: `<div data-marker-number="${number}" style="width:28px;height:28px;border-radius:9999px;background:#4f46e5;color:#ffffff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);font-family:sans-serif;">${number}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14]
  });
}

function MapViewportUpdater({ activities, fallbackCenter, selectedDay }) {
  const map = useMap();

  const coordSignature = activities
    .map((a) => `${a._id}:${Number(a.location.lat).toFixed(5)},${Number(a.location.lng).toFixed(5)}`)
    .join('|');

  useEffect(() => {
    if (activities.length === 1) {
      map.setView([Number(activities[0].location.lat), Number(activities[0].location.lng)], 13, {
        animate: true
      });
      return;
    }

    if (activities.length > 1) {
      const bounds = L.latLngBounds(
        activities.map((a) => [Number(a.location.lat), Number(a.location.lng)])
      );
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14, animate: true });
      return;
    }

    map.setView(fallbackCenter, 12, { animate: true });
  }, [map, selectedDay, coordSignature, fallbackCenter]);

  return null;
}

export default function TripMap({
  activities = [],
  selectedDay = 1,
  currency = 'USD',
  fallbackCenter = [35.6762, 139.6503],
  heightClass = 'h-[460px]'
}) {
  const validMapActivities = useMemo(
    () =>
      activities
        .filter((a) => a.dayNumber === selectedDay && hasValidCoordinates(a))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [activities, selectedDay]
  );

  const initialCenter = useMemo(() => {
    if (validMapActivities.length > 0) {
      return [
        Number(validMapActivities[0].location.lat),
        Number(validMapActivities[0].location.lng)
      ];
    }
    return fallbackCenter;
  }, [validMapActivities, fallbackCenter]);

  return (
    <div className={`${heightClass} w-full rounded-xl overflow-hidden border border-stone-200 relative`}>
      {validMapActivities.length === 0 && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] px-3 py-1.5 rounded-full bg-white/95 border border-stone-200 shadow-sm text-xs font-medium text-stone-600 pointer-events-none">
          No coordinates pinned for Day {selectedDay}
        </div>
      )}

      <MapContainer
        center={initialCenter}
        zoom={13}
        scrollWheelZoom={false}
        className="w-full h-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapViewportUpdater
          activities={validMapActivities}
          fallbackCenter={fallbackCenter}
          selectedDay={selectedDay}
        />
        {validMapActivities.map((act, idx) => (
          <Marker
            key={act._id}
            position={[Number(act.location.lat), Number(act.location.lng)]}
            icon={buildNumberedMarkerIcon(idx + 1)}
          >
            <Popup>
              <div className="text-stone-900 font-sans p-1 text-xs space-y-1">
                <p className="font-bold text-sm">
                  {idx + 1}. {act.title}
                </p>
                <p className="text-stone-600">
                  {act.time || '10:00'} • {act.category}
                </p>
                {act.location?.name && <p className="text-stone-500">{act.location.name}</p>}
                {act.cost > 0 && (
                  <p className="font-semibold text-emerald-700">
                    {currency} {act.cost}
                  </p>
                )}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
