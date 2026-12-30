import React, { useCallback, useEffect, useState } from "react";
import Navbar from "./components/Navbar";
import DriveModePage from "./pages/DriveModePage";
import FirmwarePage from "./pages/FirmwarePage";
import AdminPage from "./pages/AdminPage";
import { api } from "./lib/api";
import { useGeolocation } from "./hooks/useGeolocation";
import { useTelemetrySocket } from "./hooks/useTelemetrySocket";

export default function App() {
  const [activeTab, setActiveTab] = useState("drive");
  const [gpsSource, setGpsSource] = useState("browser");
  const [deviceToken, setDeviceToken] = useState("pothole-esp-001");
  const [potholes, setPotholes] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [toastMsg, setToastMsg] = useState(null);

  const toast = useCallback((text, type = "info") => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3500);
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
    loadPotholes();
  }, [loadPotholes]);

  const { position: browserPos, setPosition: setBrowserPos } = useGeolocation({
    enabled: gpsSource === "browser",
  });

  const handleWsEvent = useCallback(
    (msg) => {
      if (
        ["pothole_created", "pothole_updated", "pothole_removed", "pothole_repaired"].includes(
          msg.type
        )
      ) {
        loadPotholes();
      }
      if (msg.type === "removal_request_created" || msg.type === "removal_request_updated") {
        loadPotholes();
      }
    },
    [loadPotholes]
  );

  const { connected, lastWaveform, lastHardwareGps, sendGps } = useTelemetrySocket({
    onEvent: handleWsEvent,
    deviceToken,
  });

  // Push browser GPS to backend so hardware running in device_browser_gps mode can pair with it
  useEffect(() => {
    if (gpsSource === "browser" && connected && browserPos) {
      sendGps(browserPos);
    }
  }, [gpsSource, connected, browserPos, sendGps]);

  const activePosition = gpsSource === "hardware" && lastHardwareGps ? lastHardwareGps : browserPos;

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        gpsSource={gpsSource}
        setGpsSource={setGpsSource}
        wsConnected={connected}
        pendingCount={pendingCount}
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

      {activeTab === "admin" && (
        <AdminPage onDataChanged={loadPotholes} toast={toast} />
      )}

      {toastMsg && (
        <div
          className={`fixed bottom-5 right-5 z-[1100] rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl ${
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
