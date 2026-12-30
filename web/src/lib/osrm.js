/**
 * Free OpenStreetMap Nominatim geocoding + OSRM public routing demo server.
 * Zero paid API keys required.
 */

export async function geocodePlace(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
    query
  )}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error("Geocoding failed");
  return res.json();
}

export async function fetchOsrmRoute(startLat, startLng, endLat, endLng) {
  const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("OSRM routing request failed");
  const data = await res.json();
  if (!data.routes || data.routes.length === 0) {
    throw new Error("No route found between those points");
  }
  const route = data.routes[0];
  return {
    coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distanceKm: (route.distance / 1000).toFixed(2),
    durationMin: Math.round(route.duration / 60),
  };
}
