const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDegrees(lat1, lng1, lat2, lng2) {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function angularDiff(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Computes a polygon representing a forward ±halfAngle cone of radiusMeters
 * starting at (lat, lng) aimed along headingDeg.
 */
export function buildHeadingCone(lat, lng, headingDeg = 0, radiusMeters = 80, halfAngle = 45) {
  const points = [[lat, lng]];
  const steps = 12;
  for (let i = -steps; i <= steps; i++) {
    const angle = toRad(headingDeg + (i / steps) * halfAngle);
    const dx = (radiusMeters * Math.sin(angle)) / (111320 * Math.cos(toRad(lat)));
    const dy = (radiusMeters * Math.cos(angle)) / 110540;
    points.push([lat + dy, lng + dx]);
  }
  points.push([lat, lng]);
  return points;
}

export function findClosestPotholeAhead(potholes, position, radiusMeters = 80, coneHalfAngle = 45) {
  if (!position || !Array.isArray(potholes)) return null;
  const heading = typeof position.heading === "number" ? position.heading : null;
  let best = null;

  for (const p of potholes) {
    if (p.status !== "active") continue;
    const distance = haversineMeters(position.latitude, position.longitude, p.latitude, p.longitude);
    if (distance > radiusMeters) continue;

    const bearing = bearingDegrees(position.latitude, position.longitude, p.latitude, p.longitude);
    const withinCone = heading === null ? true : angularDiff(heading, bearing) <= coneHalfAngle;

    if (withinCone && (!best || distance < best.distance)) {
      best = { ...p, distance, bearing };
    }
  }
  return best;
}
