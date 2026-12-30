import React, { useEffect } from "react";
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
  Polyline,
  Polygon,
  Marker,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import { CheckCircle2, Flag, Trash2 } from "lucide-react";
import { buildHeadingCone } from "../lib/geo";

const SEVERITY_STYLE = {
  high: { color: "#f43f5e", fill: "#e11d48", radius: 11 },
  medium: { color: "#f59e0b", fill: "#d97706", radius: 9 },
  low: { color: "#facc15", fill: "#ca8a04", radius: 8 },
};

const vehicleIcon = L.divIcon({
  className: "vehicle-marker",
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#38bdf8;border:3px solid #ffffff;box-shadow:0 0 14px #38bdf8;"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const destinationIcon = L.divIcon({
  className: "destination-marker",
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:#10b981;border:3px solid #ffffff;box-shadow:0 0 14px #10b981;"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

function MapClickHandler({ manualPinMode, pickDestMode, onManualPin, onPickDestination }) {
  useMapEvents({
    click(e) {
      if (pickDestMode && onPickDestination) {
        onPickDestination(e.latlng.lat, e.latlng.lng);
      } else if (manualPinMode && onManualPin) {
        onManualPin(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

function FollowVehicle({ center, follow }) {
  const map = useMap();
  useEffect(() => {
    if (follow && center) {
      map.panTo(center, { animate: true, duration: 0.6 });
    }
  }, [center?.[0], center?.[1], follow, map]);
  return null;
}

export default function PotholeMap({
  potholes = [],
  position,
  destinationCoords = null,
  routeCoords = [],
  manualPinMode = false,
  pickDestMode = false,
  followVehicle = false,
  onManualPin,
  onPickDestination,
  onReportStatus,
}) {
  const center = position ? [position.latitude, position.longitude] : [28.6139, 77.209];
  const conePolygon = position
    ? buildHeadingCone(position.latitude, position.longitude, position.heading || 0, 80, 45)
    : null;

  return (
    <div
      className={`relative h-full w-full overflow-hidden rounded-2xl border border-slate-800 ${
        manualPinMode || pickDestMode ? "cursor-crosshair" : ""
      }`}
    >
      {manualPinMode && (
        <div className="pointer-events-none absolute left-1/2 top-4 z-[450] -translate-x-1/2 rounded-full border border-amber-400/50 bg-amber-500/90 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-lg">
          Click anywhere on the map to drop a pothole pin
        </div>
      )}
      {pickDestMode && (
        <div className="pointer-events-none absolute left-1/2 top-4 z-[450] -translate-x-1/2 rounded-full border border-emerald-400/50 bg-emerald-500/95 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-lg">
          Click anywhere on the map to set your destination
        </div>
      )}

      <MapContainer center={center} zoom={16} className="h-full w-full">
        {/* 100% Free OpenStreetMap Tiles */}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <MapClickHandler
          manualPinMode={manualPinMode}
          pickDestMode={pickDestMode}
          onManualPin={onManualPin}
          onPickDestination={onPickDestination}
        />
        <FollowVehicle center={center} follow={followVehicle} />

        {/* OSRM Route Polyline */}
        {routeCoords.length > 1 && (
          <Polyline
            positions={routeCoords}
            pathOptions={{ color: "#38bdf8", weight: 5, opacity: 0.85 }}
          />
        )}

        {/* Destination Marker */}
        {destinationCoords && (
          <Marker position={destinationCoords} icon={destinationIcon}>
            <Popup>
              <div className="text-xs font-semibold text-emerald-400">
                Destination ({destinationCoords[0].toFixed(5)}, {destinationCoords[1].toFixed(5)})
              </div>
            </Popup>
          </Marker>
        )}

        {/* 80-meter forward heading cone (+/- 45 deg) */}
        {conePolygon && (
          <Polygon
            positions={conePolygon}
            pathOptions={{
              color: "#38bdf8",
              fillColor: "#38bdf8",
              fillOpacity: 0.14,
              weight: 1.5,
              dashArray: "5 5",
            }}
          />
        )}

        {/* Live Vehicle Marker */}
        {position && <Marker position={center} icon={vehicleIcon} />}

        {/* Active Pothole Markers */}
        {potholes.map((p) => {
          const st = SEVERITY_STYLE[p.severity] || SEVERITY_STYLE.medium;
          return (
            <CircleMarker
              key={p.id}
              center={[p.latitude, p.longitude]}
              radius={st.radius}
              pathOptions={{
                color: st.color,
                fillColor: st.fill,
                fillOpacity: 0.85,
                weight: 2.5,
              }}
            >
              <Popup>
                <div className="min-w-[220px] space-y-2 text-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      {p.severity} severity
                    </span>
                    <span className="text-[11px] text-slate-400">{p.source}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <div className="rounded-lg bg-slate-800/80 p-1.5">
                      <p className="text-[10px] text-slate-400">Confidence</p>
                      <p className="font-bold text-emerald-400">
                        {Math.round((p.confidence_score || 0) * 100)}%
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-800/80 p-1.5">
                      <p className="text-[10px] text-slate-400">Confirmations</p>
                      <p className="font-bold text-sky-400">{p.confirm_count || 1}×</p>
                    </div>
                    <div className="rounded-lg bg-slate-800/80 p-1.5">
                      <p className="text-[10px] text-slate-400">Smooth Passes</p>
                      <p className="font-bold text-slate-200">{p.smooth_pass_count || 0} / 5</p>
                    </div>
                    <div className="rounded-lg bg-slate-800/80 p-1.5">
                      <p className="text-[10px] text-slate-400">Fake Votes</p>
                      <p className="font-bold text-rose-400">{p.fake_votes || 0}</p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 pt-1">
                    <button
                      onClick={() => onReportStatus(p.id, "filled")}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark as Filled
                    </button>
                    <button
                      onClick={() => onReportStatus(p.id, "fake")}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Mark as Fake (Train ML)
                    </button>
                    <button
                      onClick={() => onReportStatus(p.id, "duplicate")}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Request Admin Removal
                    </button>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
