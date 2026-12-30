import { useEffect, useState } from "react";

const DEFAULT_POSITION = {
  latitude: 28.6134,
  longitude: 77.2082,
  speed_kmh: 32,
  heading: 42,
  accuracy: 10,
  source: "default",
};

export function useGeolocation({ enabled = true } = {}) {
  const [position, setPosition] = useState(DEFAULT_POSITION);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const speedMs = typeof pos.coords.speed === "number" && pos.coords.speed >= 0 ? pos.coords.speed : 0;
        setPosition({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          speed_kmh: Number((speedMs * 3.6).toFixed(1)),
          heading:
            typeof pos.coords.heading === "number" && !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : 0,
          accuracy: Math.round(pos.coords.accuracy || 10),
          source: "browser_gps",
        });
        setError(null);
      },
      (err) => {
        setError(err.message);
      },
      { enableHighAccuracy: true, maximumAge: 1500, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [enabled]);

  return { position, setPosition, error };
}
