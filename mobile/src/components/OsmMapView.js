import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

/**
 * Renders a 100% free OpenStreetMap view via Leaflet inside WebView.
 * Requires ZERO Google Maps API keys on Android or iOS.
 */
export default function OsmMapView({ location, potholes = [] }) {
  const lat = location?.latitude ?? 28.6139;
  const lng = location?.longitude ?? 77.209;

  const html = useMemo(() => {
    const serialized = JSON.stringify(
      potholes.map((p) => ({
        lat: p.latitude,
        lng: p.longitude,
        severity: p.severity,
        conf: Math.round((p.confidence_score || 0) * 100),
      }))
    );

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #0f172a; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map', { zoomControl: false }).setView([${lat}, ${lng}], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    L.circleMarker([${lat}, ${lng}], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#38bdf8',
      fillOpacity: 1
    }).addTo(map).bindTooltip('You');

    L.circle([${lat}, ${lng}], {
      radius: 80,
      color: '#38bdf8',
      fillColor: '#38bdf8',
      fillOpacity: 0.1,
      weight: 1.5,
      dashArray: '5,5'
    }).addTo(map);

    const colorMap = { high: '#f43f5e', medium: '#f59e0b', low: '#facc15' };
    const potholes = ${serialized};
    potholes.forEach((p) => {
      L.circleMarker([p.lat, p.lng], {
        radius: p.severity === 'high' ? 10 : 8,
        color: colorMap[p.severity] || '#f59e0b',
        fillColor: colorMap[p.severity] || '#f59e0b',
        fillOpacity: 0.85,
        weight: 2
      }).addTo(map).bindPopup(p.severity.toUpperCase() + ' (' + p.conf + '%)');
    });
  </script>
</body>
</html>`;
  }, [Math.round(lat * 10000), Math.round(lng * 10000), potholes.length]);

  return (
    <View style={styles.container}>
      <WebView
        originWhitelist={["*"]}
        source={{ html }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f172a" },
  webview: { flex: 1, backgroundColor: "#0f172a" },
});
