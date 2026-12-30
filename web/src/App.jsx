import React, { useCallback, useEffect, useState } from "react";
import Navbar from "./components/Navbar";
import ChangePasswordModal from "./components/ChangePasswordModal";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import DriveModePage from "./pages/DriveModePage";
import FirmwarePage from "./pages/FirmwarePage";
import AdminPage from "./pages/AdminPage";
import { api, getAuthToken, setAuthToken } from "./lib/api";
import { useGeolocation } from "./hooks/useGeolocation";
import { useTelemetrySocket } from "./hooks/useTelemetrySocket";

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [screen, setScreen] = useState("landing"); // 'landing' | 'login' | 'signup'
  const [activeTab, setActiveTab] = useState("drive");
  const [gpsSource, setGpsSource] = useState("browser");
  const [deviceToken, setDeviceToken] = useState("pothole-esp-001");
  const [potholes, setPotholes] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  const toast = useCallback((text, type = "info") => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3500);
  }, []);

  // Restore session on page refresh
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => {
        setAuthToken("");
        setUser(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  const loadPotholes = useCallback(async () => {
    try {
      const [pRes, rRes] = await Promise.all([
        api.getPotholes("active"),
        api.getAdminRequests("pending"),
      ]);
      setPotholes(pRes.potholes || []);
      setPendingCount(rRes.count || 0);
    } catch {
      // Backend might still be starting up
    }
  }, []);

  useEffect(() => {
    if (user) loadPotholes();
  }, [user, loadPotholes]);

  const { position: browserPos, setPosition: setBrowserPos } = useGeolocation({
    enabled: Boolean(user) && gpsSource === "browser",
  });

  const handleWsEvent = useCallback(
    (msg) => {
      if (
        [
          "pothole_created",
          "pothole_updated",
          "pothole_removed",
          "pothole_repaired",
          "removal_request_created",
          "removal_request_updated",
        ].includes(msg.type)
      ) {
        loadPotholes();
      }
    },
    [loadPotholes]
  );

  const { connected, lastWaveform, lastHardwareGps, sendGps } = useTelemetrySocket({
    onEvent: handleWsEvent,
    deviceToken,
  });

  useEffect(() => {
    if (user && gpsSource === "browser" && connected && browserPos) {
      sendGps(browserPos);
    }
  }, [user, gpsSource, connected, browserPos, sendGps]);

  const activePosition =
    gpsSource === "hardware" && lastHardwareGps ? lastHardwareGps : browserPos;

  const handleManualPin = async (lat, lng, severity = "medium") => {
    try {
      const res = await api.createManualPothole(lat, lng, severity);
      toast(
        res.action === "clustered_confirmed"
          ? "Nearby pothole confirmed & boosted"
          : "Pothole pinned on map",
        "success"
      );
      await loadPotholes();
    } catch (err) {
      toast(err.message, "error");
    }
  };

  const handleReportStatus = async (id, reason) => {
    try {
      const res = await api.reportPotholeStatus(id, reason);
      if (res.removed_immediately) {
        toast("Pothole auto-removed after fake-vote threshold!", "success");
      } else if (res.auto_retrained) {
        toast("Feedback recorded & ML model auto-retrained!", "success");
      } else {
        toast(`Reported as ${reason}. Sent to admin review queue.`, "info");
      }
      await loadPotholes();
    } catch (err) {
      toast(err.message, "error");
    }
  };

  const handleLogout = () => {
    setAuthToken("");
    setUser(null);
    setActiveTab("drive");
    setScreen("landing");
    toast("Logged out successfully", "info");
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading PathaRaksha AI...
      </div>
    );
  }

  // Unauthenticated views: Landing Page & Login/Sign Up Page
  if (!user) {
    if (screen === "login" || screen === "signup") {
      return (
        <AuthPage
          initialMode={screen}
          onBack={() => setScreen("landing")}
          onAuthSuccess={(authedUser) => {
            setUser(authedUser);
            setActiveTab(authedUser.role === "admin" ? "admin" : "drive");
            toast(`Welcome back, ${authedUser.name || authedUser.email}!`, "success");
          }}
        />
      );
    }
    return <LandingPage onNavigateAuth={(mode) => setScreen(mode)} />;
  }

  const isAdmin = user.role === "admin";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        gpsSource={gpsSource}
        setGpsSource={setGpsSource}
        wsConnected={connected}
        pendingCount={pendingCount}
        user={user}
        onOpenChangePassword={() => setPasswordModalOpen(true)}
        onLogout={handleLogout}
      />

      {activeTab === "drive" && (
        <DriveModePage
          potholes={potholes}
          position={activePosition}
          setPosition={setBrowserPos}
          onManualPin={handleManualPin}
          onReportStatus={handleReportStatus}
          toast={toast}
        />
      )}

      {activeTab === "firmware" && (
        <FirmwarePage
          deviceToken={deviceToken}
          setDeviceToken={setDeviceToken}
          lastWaveform={lastWaveform}
          wsConnected={connected}
          toast={toast}
        />
      )}

      {activeTab === "admin" && isAdmin && (
        <AdminPage onDataChanged={loadPotholes} toast={toast} />
      )}

      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        user={user}
        toast={toast}
      />

      {toastMsg && (
        <div
          className={`fixed bottom-5 right-5 z-[1300] rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl ${
            toastMsg.type === "error"
              ? "border-rose-500/40 bg-rose-950 text-rose-200"
              : toastMsg.type === "success"
              ? "border-emerald-500/40 bg-emerald-950 text-emerald-200"
              : "border-sky-500/40 bg-slate-900 text-sky-200"
          }`}
        >
          {toastMsg.text}
        </div>
      )}
    </div>
  );
}
