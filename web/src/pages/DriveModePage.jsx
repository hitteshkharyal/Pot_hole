import React, { useMemo, useState } from "react";
import {
  MapPinPlus,
  MapPin,
  Navigation,
  Volume2,
  VolumeX,
  Route,
  Gauge,
  Compass,
  Play,
  Crosshair,
  X,
} from "lucide-react";
import PotholeMap from "../components/PotholeMap";
import AlertBanner from "../components/AlertBanner";
import { geocodePlace, fetchOsrmRoute } from "../lib/osrm";
import { findClosestPotholeAhead } from "../lib/geo";
import { speakPotholeAlert } from "../lib/speech";

export default function DriveModePage({
  potholes,
  position,
  setPosition,
  onManualPin,
  onReportStatus,
  toast,
}) {
  const [manualPinMode, setManualPinMode] = useState(false);
  const [pickDestMode, setPickDestMode] = useState(false);
  const [destinationCoords, setDestinationCoords] = useState(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [followVehicle, setFollowVehicle] = useState(false);
  const [destination, setDestination] = useState("");
  const [routeCoords, setRouteCoords] = useState([]);
  const [routeInfo, setRouteInfo] = useState(null);
  const [routingLoading, setRoutingLoading] = useState(false);
  const [manualSeverity, setManualSeverity] = useState("medium");

  // Real-time 80m ±45° forward heading cone detection
  const alertPothole = useMemo(() => {
    const found = findClosestPotholeAhead(potholes, position, 80, 45);
    if (found) {
      speakPotholeAlert(found.id, found.distance, voiceEnabled);
    }
    return found;
  }, [potholes, position, voiceEnabled]);

  const handlePlanRoute = async (e) => {
    e.preventDefault();
    if (!destination.trim()) return;
    setRoutingLoading(true);
    try {
      const results = await geocodePlace(destination.trim());
      if (!results.length) {
        toast("Destination not found on OpenStreetMap", "error");
        return;
      }
      const dest = results[0];
      const destLat = Number(dest.lat);
      const destLng = Number(dest.lon);
      const route = await fetchOsrmRoute(
        position.latitude,
        position.longitude,
        destLat,
        destLng
      );
      setDestinationCoords([destLat, destLng]);
      setRouteCoords(route.coordinates);
      setRouteInfo({
        label: dest.display_name.split(",").slice(0, 2).join(","),
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
      });
      toast(`Route planned: ${route.distanceKm} km (~${route.durationMin} min)`, "success");
    } catch (err) {
      toast(err.message || "Could not compute OSRM route", "error");
    } finally {
      setRoutingLoading(false);
    }
  };

  const handlePickDestination = async (lat, lng) => {
    setPickDestMode(false);
    setDestinationCoords([lat, lng]);
    setRoutingLoading(true);
    try {
      const route = await fetchOsrmRoute(position.latitude, position.longitude, lat, lng);
      setRouteCoords(route.coordinates);
      setRouteInfo({
        label: `Pinned Destination (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
      });
      toast(`Route to map pin: ${route.distanceKm} km (~${route.durationMin} min)`, "success");
    } catch (err) {
      toast(err.message || "Could not compute route to selected point", "error");
    } finally {
      setRoutingLoading(false);
    }
  };

  const handleClearRoute = () => {
    setDestinationCoords(null);
    setRouteCoords([]);
    setRouteInfo(null);
    setPickDestMode(false);
  };

  // Moves vehicle just south-west of the first active pothole to preview the 80m voice+visual alert
  const handleSimulateApproach = () => {
    const target = potholes.find((p) => p.status === "active");
    if (!target) {
      toast("Add a pothole pin first to test the 80m alert", "error");
      return;
    }
    setPosition({
      latitude: target.latitude - 0.00045, // ~50m south
      longitude: target.longitude,
      speed_kmh: 36,
      heading: 0, // pointing north directly at pothole
      accuracy: 5,
      source: "simulated",
    });
    setFollowVehicle(true);
    toast("Simulating approach ~50m ahead of active pothole", "info");
  };

  const handleMapClickPin = async (lat, lng) => {
    await onManualPin(lat, lng, manualSeverity);
    setManualPinMode(false);
  };

  return (
    <div className="mx-auto grid h-[calc(100vh-76px)] max-w-7xl grid-cols-1 gap-4 p-4 lg:grid-cols-12">
      <AlertBanner pothole={alertPothole} onReportStatus={onReportStatus} />

      {/* Left Control Panel */}
      <aside className="flex flex-col gap-3 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-4 xl:col-span-3">
        {/* Live Telemetry Stats */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Gauge className="h-3.5 w-3.5 text-sky-400" />
              <span>Speed</span>
            </div>
            <p className="mt-1 text-xl font-bold text-white">
              {position?.speed_kmh ?? 0}{" "}
              <span className="text-xs font-normal text-slate-400">km/h</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Compass className="h-3.5 w-3.5 text-amber-400" />
              <span>Heading</span>
            </div>
            <p className="mt-1 text-xl font-bold text-white">
              {Math.round(position?.heading ?? 0)}°
            </p>
          </div>
        </div>

        {/* Route Planner (Free OSRM + Nominatim) */}
        <form onSubmit={handlePlanRoute} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Route className="h-4 w-4 text-sky-400" />
            <span>OSRM Free Route Navigation</span>
          </div>
          <input
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Search destination (e.g. India Gate)..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={routingLoading}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            <Navigation className="h-3.5 w-3.5" />
            {routingLoading ? "Routing..." : "Start Route"}
          </button>
          <button
            type="button"
            onClick={() => {
              setManualPinMode(false);
              setPickDestMode((v) => !v);
            }}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              pickDestMode
                ? "bg-emerald-500 text-slate-950"
                : "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            {pickDestMode ? "Cancel Map Selection" : "Pick Destination on Map"}
          </button>
          {routeInfo && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2 text-[11px] text-sky-200">
              <div>
                <p className="font-semibold">{routeInfo.label}</p>
                <p>
                  {routeInfo.distanceKm} km • ~{routeInfo.durationMin} min drive
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearRoute}
                className="rounded p-0.5 text-sky-300 hover:bg-sky-500/20"
                title="Clear route"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </form>

        {/* Manual Pin Mode */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-xs font-semibold text-slate-200">Quick Actions</p>
          <div className="flex items-center gap-2 text-[11px]">
            <span className="text-slate-400">Pin severity:</span>
            {["low", "medium", "high"].map((s) => (
              <button
                key={s}
                onClick={() => setManualSeverity(s)}
                className={`rounded-md px-2 py-1 capitalize transition ${
                  manualSeverity === s
                    ? "bg-amber-500 font-semibold text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              setPickDestMode(false);
              setManualPinMode((v) => !v);
            }}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              manualPinMode
                ? "bg-amber-500 text-slate-950"
                : "border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
            }`}
          >
            <MapPinPlus className="h-4 w-4" />
            {manualPinMode ? "Cancel Manual Pin Mode" : "Mark Pothole on Map"}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setVoiceEnabled((v) => !v)}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                voiceEnabled
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-800 text-slate-400"
              }`}
            >
              {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {voiceEnabled ? "Voice On" : "Muted"}
            </button>
            <button
              onClick={() => setFollowVehicle((v) => !v)}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                followVehicle
                  ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                  : "border-slate-700 bg-slate-800 text-slate-400"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              Follow
            </button>
          </div>

          <button
            onClick={handleSimulateApproach}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
          >
            <Play className="h-3.5 w-3.5" />
            Test 80m Voice Alert
          </button>
        </div>

        {/* Active Potholes Legend */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
          <p className="mb-2 font-semibold text-slate-200">
            Active Potholes ({potholes.length})
          </p>
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> High
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Medium
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-yellow-400" /> Low
            </span>
          </div>
        </div>
      </aside>

      {/* Main Map Area */}
      <main className="h-[520px] lg:col-span-8 lg:h-full xl:col-span-9">
        <PotholeMap
          potholes={potholes}
          position={position}
          destinationCoords={destinationCoords}
          routeCoords={routeCoords}
          manualPinMode={manualPinMode}
          pickDestMode={pickDestMode}
          followVehicle={followVehicle}
          onManualPin={handleMapClickPin}
          onPickDestination={handlePickDestination}
          onReportStatus={onReportStatus}
        />
      </main>
    </div>
  );
}
