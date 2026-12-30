import React from "react";
import {
  Map,
  Cpu,
  ShieldCheck,
  Radio,
  Navigation,
  Wifi,
  WifiOff,
} from "lucide-react";

const TABS = [
  { id: "drive", label: "Drive Mode & Map", icon: Map },
  { id: "firmware", label: "Hardware & Firmware", icon: Cpu },
  { id: "admin", label: "Admin & ML Health", icon: ShieldCheck },
];

export default function Navbar({
  activeTab,
  setActiveTab,
  gpsSource,
  setGpsSource,
  wsConnected,
  pendingCount = 0,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 text-slate-950 shadow-lg shadow-amber-500/20">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold leading-tight tracking-tight text-white">
              RoadGuard <span className="text-amber-400">AI</span>
            </h1>
            <p className="text-[11px] text-slate-400">
              Zero-False-Positive Pothole Alert System
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-amber-500 text-slate-950 shadow"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.id === "admin" && pendingCount > 0 && (
                  <span
                    className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? "bg-slate-950 text-amber-400" : "bg-rose-500 text-white"
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* GPS Source Toggle + WS Status */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
            <Navigation className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
            <button
              onClick={() => setGpsSource("browser")}
              className={`rounded-md px-2 py-1 font-medium transition ${
                gpsSource === "browser"
                  ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Browser GPS
            </button>
            <button
              onClick={() => setGpsSource("hardware")}
              className={`rounded-md px-2 py-1 font-medium transition ${
                gpsSource === "hardware"
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              ESP GPS
            </button>
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
              wsConnected
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{wsConnected ? "Live" : "Offline"}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
