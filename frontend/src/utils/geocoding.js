const CACHE_KEY = 'wanderplan_geocode_cache_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_REQUEST_INTERVAL_MS = 1000;

const memoryCache = new Map();
let lastRequestAt = 0;

function readStorageCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStorageCache(cacheObj) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cacheObj));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Queries OpenStreetMap Nominatim on explicit user action, caching results
 * in memory and localStorage and enforcing a 1-second request interval.
 */
export async function searchNominatim(query) {
  const normalized = (query || '').trim().toLowerCase();
  if (!normalized) return [];

  const now = Date.now();
  const memEntry = memoryCache.get(normalized);
  if (memEntry && now - memEntry.ts < CACHE_TTL_MS) {
    return memEntry.results;
  }

  const stored = readStorageCache();
  const storedEntry = stored[normalized];
  if (storedEntry && now - storedEntry.ts < CACHE_TTL_MS) {
    memoryCache.set(normalized, storedEntry);
    return storedEntry.results;
  }

  const elapsed = now - lastRequestAt;
  if (elapsed < MIN_REQUEST_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_REQUEST_INTERVAL_MS - elapsed));
  }
  lastRequestAt = Date.now();

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(
    query.trim()
  )}`;

  const res = await fetch(url, {
    headers: {
      Accept: 'application/json'
    }
  });

  if (!res.ok) {
    throw new Error(`Location lookup failed (HTTP ${res.status})`);
  }

  const rawList = await res.json();
  const results = (Array.isArray(rawList) ? rawList : [])
    .map((item) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const displayName = item.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      const shortName = item.name || displayName.split(',')[0].trim();
      return { displayName, shortName, lat, lng };
    })
    .filter(Boolean);

  const entry = { ts: Date.now(), results };
  memoryCache.set(normalized, entry);
  stored[normalized] = entry;
  writeStorageCache(stored);

  return results;
}
