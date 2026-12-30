import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import LandingScreen from "./src/screens/LandingScreen";
import AuthScreen from "./src/screens/AuthScreen";
import DriveScreen from "./src/screens/DriveScreen";
import AdminScreen from "./src/screens/AdminScreen";
import AccountScreen from "./src/screens/AccountScreen";
import { loadAuthToken, mobileApi, saveAuthToken } from "./src/services/api";

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [authScreen, setAuthScreen] = useState("landing"); // 'landing' | 'login' | 'signup'
  const [tab, setTab] = useState("drive"); // 'drive' | 'admin' | 'account'

  useEffect(() => {
    (async () => {
      try {
        const token = await loadAuthToken();
        if (token) {
          const res = await mobileApi.me();
          setUser(res.user);
        }
      } catch {
        await saveAuthToken("");
      } finally {
        setChecking(false);
      }
    })();
  }, []);

  const handleLogout = async () => {
    await saveAuthToken("");
    setUser(null);
    setTab("drive");
    setAuthScreen("landing");
  };

  if (checking) {
    return (
      <View style={styles.splash}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#f59e0b" />
        <Text style={styles.splashText}>Loading PathaRaksha AI...</Text>
      </View>
    );
  }

  if (!user) {
    if (authScreen === "login" || authScreen === "signup") {
      return (
        <>
          <StatusBar style="light" />
          <AuthScreen
            initialMode={authScreen}
            onBack={() => setAuthScreen("landing")}
            onAuthSuccess={(authedUser) => {
              setUser(authedUser);
              setTab(authedUser.role === "admin" ? "admin" : "drive");
            }}
          />
        </>
      );
    }
    return (
      <>
        <StatusBar style="light" />
        <LandingScreen onNavigateAuth={(mode) => setAuthScreen(mode)} />
      </>
    );
  }

  const isAdmin = user.role === "admin";

  return (
    <View style={styles.app}>
      <StatusBar style="light" />

      <View style={{ flex: 1 }}>
        {tab === "drive" && <DriveScreen />}
        {tab === "admin" && isAdmin && <AdminScreen />}
        {tab === "account" && <AccountScreen user={user} onLogout={handleLogout} />}
      </View>

      {/* Bottom Tab Bar (No External Telemetry/Firmware tab on Mobile) */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, tab === "drive" && styles.tabItemActive]}
          onPress={() => setTab("drive")}
        >
          <Text style={[styles.tabText, tab === "drive" && styles.tabTextActive]}>
            Drive Mode
          </Text>
        </TouchableOpacity>

        {isAdmin && (
          <TouchableOpacity
            style={[styles.tabItem, tab === "admin" && styles.tabItemActive]}
            onPress={() => setTab("admin")}
          >
            <Text style={[styles.tabText, tab === "admin" && styles.tabTextActive]}>
              Admin & ML
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.tabItem, tab === "account" && styles.tabItemActive]}
          onPress={() => setTab("account")}
        >
          <Text style={[styles.tabText, tab === "account" && styles.tabTextActive]}>
            Account
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: "#020617" },
  splash: {
    flex: 1,
    backgroundColor: "#020617",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  splashText: { color: "#94a3b8", fontSize: 13, fontWeight: "600" },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#0f172a",
    borderTopWidth: 1,
    borderTopColor: "#1e293b",
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 8,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  tabItemActive: { backgroundColor: "#f59e0b" },
  tabText: { color: "#94a3b8", fontSize: 12, fontWeight: "700" },
  tabTextActive: { color: "#020617", fontWeight: "900" },
});
