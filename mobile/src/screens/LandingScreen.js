import React from "react";
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const FEATURES = [
  {
    badge: "ML",
    title: "Zero-False-Positive AI",
    desc: "Speed gating (<10 km/h), gravity removal & RandomForest classification filter out speed bumps and hard braking.",
    accent: "#10b981",
  },
  {
    badge: "80m",
    title: "Voice & Haptic Alerts",
    desc: "Warns you hands-free inside a ±45° forward heading cone before you reach an active pothole.",
    accent: "#f59e0b",
  },
  {
    badge: "50Hz",
    title: "Built-In Phone Sensors",
    desc: "Uses your smartphone's accelerometer, gyroscope, and GPS directly — no extra hardware needed.",
    accent: "#38bdf8",
  },
  {
    badge: "AUTO",
    title: "Self-Healing Map",
    desc: "When 5 smooth passes occur above 15 km/h over a repaired pothole, it clears itself automatically.",
    accent: "#f43f5e",
  },
];

export default function LandingScreen({ onNavigateAuth }) {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Brand Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.logoDot}>
              <Text style={styles.logoLetter}>P</Text>
            </View>
            <View>
              <Text style={styles.brand}>
                PathaRaksha <Text style={styles.accent}>AI</Text>
              </Text>
              <Text style={styles.subBrand}>पथरक्षा • Road Safety System</Text>
            </View>
          </View>
        </View>

        {/* Hero */}
        <View style={styles.hero}>
          <View style={styles.pill}>
            <Text style={styles.pillText}>PHYSICS-FILTERED ML • OPENSTREETMAP</Text>
          </View>

          <Text style={styles.title}>
            Drive Smarter. Avoid Every{" "}
            <Text style={styles.titleAccent}>Pothole Ahead</Text>
          </Text>

          <Text style={styles.subtitle}>
            Real-time 50Hz pothole detection powered by your phone's built-in motion
            sensors, machine learning, and 80-meter voice alerts.
          </Text>

          {/* Stats Card */}
          <View style={styles.statsCard}>
            <View style={styles.statBox}>
              <Text style={[styles.statVal, { color: "#34d399" }]}>99.5%</Text>
              <Text style={styles.statLbl}>ML Accuracy</Text>
            </View>
            <View style={[styles.statBox, styles.statMid]}>
              <Text style={[styles.statVal, { color: "#f59e0b" }]}>80m</Text>
              <Text style={styles.statLbl}>Alert Range</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statVal, { color: "#38bdf8" }]}>$0</Text>
              <Text style={styles.statLbl}>Paid Map APIs</Text>
            </View>
          </View>

          {/* CTAs */}
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => onNavigateAuth("signup")}
          >
            <Text style={styles.primaryBtnText}>Create Free Account</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => onNavigateAuth("login")}
          >
            <Text style={styles.secondaryBtnText}>Sign In to Account</Text>
          </TouchableOpacity>
        </View>

        {/* Feature Cards */}
        <View style={styles.features}>
          {FEATURES.map((f) => (
            <View key={f.title} style={styles.featureCard}>
              <View style={[styles.featureBadge, { borderColor: f.accent }]}>
                <Text style={[styles.featureBadgeText, { color: f.accent }]}>
                  {f.badge}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.featureTitle}>{f.title}</Text>
                <Text style={styles.featureDesc}>{f.desc}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.footer}>
          PathaRaksha AI (पथरक्षा) • FastAPI • scikit-learn • OpenStreetMap • Supabase PostGIS
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#020617" },
  container: { padding: 20, paddingTop: 44, paddingBottom: 36 },
  header: { marginBottom: 28 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoDot: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
  },
  logoLetter: { color: "#020617", fontSize: 22, fontWeight: "900" },
  brand: { color: "#f8fafc", fontSize: 20, fontWeight: "800" },
  accent: { color: "#f59e0b" },
  subBrand: { color: "#64748b", fontSize: 11, marginTop: 1 },
  hero: { alignItems: "center", marginBottom: 28 },
  pill: {
    backgroundColor: "rgba(245,158,11,0.12)",
    borderColor: "rgba(245,158,11,0.35)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 16,
  },
  pillText: { color: "#fcd34d", fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  title: {
    color: "#f8fafc",
    fontSize: 32,
    fontWeight: "900",
    textAlign: "center",
    lineHeight: 38,
  },
  titleAccent: { color: "#f59e0b" },
  subtitle: {
    color: "#94a3b8",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
    marginTop: 12,
    marginBottom: 22,
  },
  statsCard: {
    flexDirection: "row",
    width: "100%",
    backgroundColor: "#0f172a",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    paddingVertical: 14,
    marginBottom: 22,
  },
  statBox: { flex: 1, alignItems: "center" },
  statMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: "#1e293b" },
  statVal: { fontSize: 20, fontWeight: "900" },
  statLbl: { color: "#94a3b8", fontSize: 11, marginTop: 2 },
  primaryBtn: {
    width: "100%",
    backgroundColor: "#f59e0b",
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: 10,
  },
  primaryBtnText: { color: "#020617", fontSize: 15, fontWeight: "800" },
  secondaryBtn: {
    width: "100%",
    backgroundColor: "#0f172a",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#334155",
    paddingVertical: 14,
    alignItems: "center",
  },
  secondaryBtnText: { color: "#f8fafc", fontSize: 14, fontWeight: "700" },
  features: { gap: 10, marginBottom: 24 },
  featureCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: "#0f172a",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 14,
    alignItems: "flex-start",
  },
  featureBadge: {
    minWidth: 46,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    backgroundColor: "#020617",
  },
  featureBadgeText: { fontSize: 10, fontWeight: "900" },
  featureTitle: { color: "#f8fafc", fontSize: 14, fontWeight: "700" },
  featureDesc: { color: "#94a3b8", fontSize: 12, lineHeight: 17, marginTop: 3 },
  footer: { color: "#475569", fontSize: 10, textAlign: "center" },
});
