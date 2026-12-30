import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Alert,
} from "react-native";
import { Accelerometer, Gyroscope } from "expo-sensors";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import * as Haptics from "expo-haptics";
import OsmMapView from "../components/OsmMapView";
import { mobileApi } from "../services/api";
import { findClosestPotholeAhead, haversineMeters } from "../utils/geo";
import {
  ALERT_RADIUS_METERS,
  HEADING_CONE_HALF_ANGLE,
  MIN_DETECTION_SPEED_KMH,
  SAMPLE_INTERVAL_MS,
  SMOOTH_PASS_SPEED_KMH,
  WINDOW_SIZE,
  Z_SPIKE_THRESHOLD,
} from "../config";

const G_TO_MS2 = 9.80665;
const COOLDOWN_MS = 20000;

export default function DriveScreen() {
  const [potholes, setPotholes] = useState([]);
  const [location, setLocation] = useState(null);
  const [alertPothole, setAlertPothole] = useState(null);
  const [monitoring, setMonitoring] = useState(true);
  const [statusText, setStatusText] = useState("Initializing sensors...");

  const gyroRef = useRef({ x: 0, y: 0, z: 0 });
  const bufferRef = useRef([]);
  const lastUploadRef = useRef(0);
  const alertCooldownRef = useRef(new Map());
  const smoothPassCooldownRef = useRef(new Map());
  const locationRef = useRef(null);
  const potholesRef = useRef([]);

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(() => {
    potholesRef.current = potholes;
  }, [potholes]);

  const refreshPotholes = useCallback(async () => {
    try {
      const res = await mobileApi.getPotholes();
      setPotholes(res.potholes || []);
    } catch {
      setStatusText("Backend unreachable — check EXPO_PUBLIC_API_BASE_URL");
    }
  }, []);

  useEffect(() => {
    refreshPotholes();
    const interval = setInterval(refreshPotholes, 15000);
    return () => clearInterval(interval);
  }, [refreshPotholes]);

  // High-accuracy GPS watcher
  useEffect(() => {
    let sub = null;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setStatusText("Location permission denied");
        return;
      }

      sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 2,
        },
        (loc) => {
          const speedKmh = Math.max(0, (loc.coords.speed || 0) * 3.6);
          const current = {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            speed_kmh: Number(speedKmh.toFixed(1)),
            heading: loc.coords.heading >= 0 ? loc.coords.heading : null,
          };
          setLocation(current);

          // 80m proximity & ±45° heading cone check
          const closest = findClosestPotholeAhead(
            potholesRef.current,
            current,
            ALERT_RADIUS_METERS,
            HEADING_CONE_HALF_ANGLE
          );
          setAlertPothole(closest);

          if (closest) {
            const now = Date.now();
            const lastSpoken = alertCooldownRef.current.get(closest.id) || 0;
            if (now - lastSpoken > COOLDOWN_MS) {
              alertCooldownRef.current.set(closest.id, now);
              const dist = Math.max(10, Math.round(closest.distance / 10) * 10);
              Speech.speak(`Caution, pothole ${dist} meters ahead`, { rate: 1.05 });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            }
          }

          // Smooth-pass auto-removal heartbeat when driving smoothly past a known pothole at >15 km/h
          if (speedKmh > SMOOTH_PASS_SPEED_KMH) {
            for (const p of potholesRef.current) {
              const d = haversineMeters(current.latitude, current.longitude, p.latitude, p.longitude);
              if (d <= 10) {
                const lastPing = smoothPassCooldownRef.current.get(p.id) || 0;
                if (Date.now() - lastPing > 30000) {
                  smoothPassCooldownRef.current.set(p.id, Date.now());
                  mobileApi
                    .sendSmoothPass({
                      pothole_id: p.id,
                      latitude: current.latitude,
                      longitude: current.longitude,
                      speed_kmh: speedKmh,
                    })
                    .catch(() => {});
                }
              }
            }
          }
        }
      );
      setStatusText("GPS + 50Hz MPU active");
    })();

    return () => {
      if (sub) sub.remove();
    };
  }, []);

  // 50Hz Accelerometer + Gyroscope rolling 2-second buffer
  useEffect(() => {
    if (!monitoring) return;

    Accelerometer.setUpdateInterval(SAMPLE_INTERVAL_MS);
    Gyroscope.setUpdateInterval(SAMPLE_INTERVAL_MS);

    const gyroSub = Gyroscope.addListener((g) => {
      gyroRef.current = g;
    });

    const accSub = Accelerometer.addListener((a) => {
      const sample = {
        ax: Number((a.x * G_TO_MS2).toFixed(3)),
        ay: Number((a.y * G_TO_MS2).toFixed(3)),
        az: Number((a.z * G_TO_MS2).toFixed(3)),
        gx: Number((gyroRef.current.x || 0).toFixed(4)),
        gy: Number((gyroRef.current.y || 0).toFixed(4)),
        gz: Number((gyroRef.current.z || 0).toFixed(4)),
      };

      const buf = bufferRef.current;
      buf.push(sample);
      if (buf.length > WINDOW_SIZE) buf.shift();

      const loc = locationRef.current;
      const now = Date.now();
      const azDelta = Math.abs(sample.az - G_TO_MS2);

      if (
        loc &&
        loc.speed_kmh >= MIN_DETECTION_SPEED_KMH &&
        buf.length >= 50 &&
        azDelta >= Z_SPIKE_THRESHOLD &&
        now - lastUploadRef.current > 2000
      ) {
        lastUploadRef.current = now;
        const snapshot = [...buf];
        setStatusText("Spike detected — verifying with ML...");
        mobileApi
          .ingestWindow({
            source: "mobile_mpu",
            device_type: "expo_mobile_mpu",
            latitude: loc.latitude,
            longitude: loc.longitude,
            speed_kmh: loc.speed_kmh,
            sample_rate_hz: 50,
            window: snapshot,
          })
          .then((res) => {
            if (res.prediction?.is_pothole) {
              setStatusText(`Pothole confirmed (${res.prediction.severity})`);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              refreshPotholes();
            } else {
              setStatusText(`Filtered out: ${res.prediction?.label || "noise"}`);
            }
          })
          .catch(() => {
            setStatusText("Failed uploading spike window");
          });
      }
    });

    return () => {
      gyroSub.remove();
      accSub.remove();
    };
  }, [monitoring, refreshPotholes]);

  const handleMarkHere = async () => {
    if (!location) {
      Alert.alert("No GPS Fix", "Wait for GPS lock before marking a pothole.");
      return;
    }
    try {
      await mobileApi.markManualPothole(location.latitude, location.longitude, "medium");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStatusText("Manual pothole pinned!");
      refreshPotholes();
    } catch (err) {
      Alert.alert("Error", err.message);
    }
  };

  const handleFeedback = async (reason) => {
    const target = alertPothole || potholes[0];
    if (!target) {
      Alert.alert("No Nearby Pothole", "Approach a pothole marker to submit feedback.");
      return;
    }
    try {
      await mobileApi.reportStatus(target.id, reason);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setStatusText(`Reported pothole as ${reason}`);
      setAlertPothole(null);
      refreshPotholes();
    } catch (err) {
      Alert.alert("Error", err.message);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* OpenStreetMap Leaflet View */}
      <OsmMapView location={location} potholes={potholes} />

      {/* Top Status Bar */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brand}>PathaRaksha AI</Text>
          <Text style={styles.status}>{statusText}</Text>
        </View>
        <View style={styles.speedPill}>
          <Text style={styles.speedVal}>{location?.speed_kmh ?? 0}</Text>
          <Text style={styles.speedUnit}>km/h</Text>
        </View>
      </View>

      {/* High-Contrast 80m Alert Banner */}
      {alertPothole && (
        <View style={styles.alertBanner}>
          <Text style={styles.alertTitle}>
            ⚠ POTHOLE {Math.round(alertPothole.distance)}m AHEAD ({alertPothole.severity.toUpperCase()})
          </Text>
          <Text style={styles.alertSub}>
            Confidence {Math.round((alertPothole.confidence_score || 0) * 100)}% • Confirmed{" "}
            {alertPothole.confirm_count || 1}×
          </Text>
        </View>
      )}

      {/* Floating Quick Action Buttons */}
      <View style={styles.actionsContainer}>
        <TouchableOpacity style={[styles.actionBtn, styles.btnMark]} onPress={handleMarkHere}>
          <Text style={styles.btnText}>Mark Pothole Here</Text>
        </TouchableOpacity>

        <View style={styles.rowBtns}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.halfBtn, styles.btnFilled]}
            onPress={() => handleFeedback("filled")}
          >
            <Text style={styles.btnText}>Mark Filled</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.halfBtn, styles.btnFake]}
            onPress={() => handleFeedback("fake")}
          >
            <Text style={styles.btnText}>False Alert (Fake)</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.toggleBtn}
          onPress={() => setMonitoring((m) => !m)}
        >
          <Text style={styles.toggleText}>
            {monitoring ? "● 50Hz MPU Monitoring ON (Tap to Pause)" : "○ MPU Monitoring PAUSED (Tap to Resume)"}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#020617" },
  topBar: {
    position: "absolute",
    top: 44,
    left: 14,
    right: 14,
    backgroundColor: "rgba(2, 6, 23, 0.9)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  brand: { color: "#f59e0b", fontWeight: "800", fontSize: 16 },
  status: { color: "#94a3b8", fontSize: 11, marginTop: 2 },
  speedPill: {
    backgroundColor: "#0f172a",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#334155",
  },
  speedVal: { color: "#f8fafc", fontWeight: "800", fontSize: 18 },
  speedUnit: { color: "#94a3b8", fontSize: 10 },
  alertBanner: {
    position: "absolute",
    top: 120,
    left: 14,
    right: 14,
    backgroundColor: "#e11d48",
    borderRadius: 16,
    padding: 14,
    borderWidth: 2,
    borderColor: "#fda4af",
    elevation: 10,
  },
  alertTitle: { color: "#fff", fontWeight: "900", fontSize: 15, textAlign: "center" },
  alertSub: { color: "#ffe4e6", fontSize: 12, textAlign: "center", marginTop: 3 },
  actionsContainer: {
    position: "absolute",
    bottom: 24,
    left: 14,
    right: 14,
    gap: 8,
  },
  rowBtns: { flexDirection: "row", gap: 8 },
  actionBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  halfBtn: { flex: 1 },
  btnMark: { backgroundColor: "#f59e0b" },
  btnFilled: { backgroundColor: "#059669" },
  btnFake: { backgroundColor: "#e11d48" },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  toggleBtn: {
    backgroundColor: "rgba(15, 23, 42, 0.92)",
    borderRadius: 12,
    paddingVertical: 9,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#334155",
  },
  toggleText: { color: "#cbd5e1", fontSize: 11, fontWeight: "600" },
});
