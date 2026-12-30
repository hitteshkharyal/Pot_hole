import React from "react";
import {
  Radio,
  ShieldCheck,
  Cpu,
  Smartphone,
  Volume2,
  Map,
  Sparkles,
  ArrowRight,
  LogIn,
  UserPlus,
} from "lucide-react";

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Zero-False-Positive ML",
    desc: "Combines speed gating (<10 km/h), gravity removal, Butterworth high-pass filtering, and a RandomForest classifier that learns from user feedback.",
    color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  },
  {
    icon: Volume2,
    title: "80-Meter Voice Alerts",
    desc: "Detects active potholes inside a ±45° forward heading cone and warns drivers with hands-free Web Speech & Expo Speech alerts.",
    color: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  },
  {
    icon: Cpu,
    title: "ESP32 & NodeMCU Ready",
    desc: "Auto-generate ready-to-compile Arduino .ino firmware with exact wiring diagrams for MPU6050 and optional NEO-6M GPS.",
    color: "text-sky-400 bg-sky-500/10 border-sky-500/20",
  },
  {
    icon: Smartphone,
    title: "Mobile App + Web Dashboard",
    desc: "Use your smartphone's built-in 50Hz IMU sensors via Expo or pair hardware directly with the live React-Leaflet web dashboard.",
    color: "text-purple-400 bg-purple-500/10 border-purple-500/20",
  },
  {
    icon: Sparkles,
    title: "Self-Healing Map",
    desc: "When 5 vehicles drive smoothly over a repaired pothole above 15 km/h, the system automatically clears it from the active map.",
    color: "text-rose-400 bg-rose-500/10 border-rose-500/20",
  },
  {
    icon: Map,
    title: "100% Free Open APIs",
    desc: "Powered by OpenStreetMap, Leaflet, OSRM routing, Nominatim geocoding, and Supabase PostGIS — zero paid map API keys.",
    color: "text-cyan-400 bg-cyan-500/10 border-cyan-500/20",
  },
];

export default function LandingPage({ onNavigateAuth }) {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 text-slate-950 shadow-lg shadow-amber-500/25">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-white">
                PathaRaksha <span className="text-amber-400">AI</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onNavigateAuth("login")}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-white"
            >
              <LogIn className="h-3.5 w-3.5" />
              Log In
            </button>
            <button
              onClick={() => onNavigateAuth("signup")}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Sign Up
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden px-6 pb-20 pt-20 md:pt-28">
        <div className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-amber-500/10 blur-[120px]" />

        <div className="relative mx-auto max-w-4xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs font-semibold text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            Physics-Filtered ML + ESP32/NodeMCU + Mobile IMU
          </div>

          <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-white md:text-6xl">
            Drive Smarter. Avoid Every{" "}
            <span className="bg-gradient-to-r from-amber-400 to-rose-500 bg-clip-text text-transparent">
              Pothole Ahead
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400 md:text-lg">
            PathaRaksha AI detects real road potholes using 50Hz motion telemetry and machine
            learning, eliminates false positives from speed bumps or braking, and warns drivers
            80 meters ahead with live OpenStreetMap navigation.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => onNavigateAuth("signup")}
              className="flex items-center gap-2 rounded-2xl bg-amber-500 px-7 py-3.5 text-sm font-extrabold text-slate-950 shadow-xl shadow-amber-500/20 transition hover:bg-amber-400"
            >
              Get Started Free
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => onNavigateAuth("login")}
              className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/90 px-7 py-3.5 text-sm font-semibold text-white transition hover:border-slate-600 hover:bg-slate-800"
            >
              Sign In to Dashboard
            </button>
          </div>

          {/* Quick Stats */}
          <div className="mx-auto mt-14 grid max-w-2xl grid-cols-3 gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 backdrop-blur">
            <div>
              <p className="text-2xl font-extrabold text-emerald-400">99.5%</p>
              <p className="mt-0.5 text-[11px] text-slate-400">Classifier Accuracy</p>
            </div>
            <div className="border-x border-slate-800">
              <p className="text-2xl font-extrabold text-amber-400">80m</p>
              <p className="mt-0.5 text-[11px] text-slate-400">Voice Alert Range</p>
            </div>
            <div>
              <p className="text-2xl font-extrabold text-sky-400">$0</p>
              <p className="mt-0.5 text-[11px] text-slate-400">Paid Map APIs</p>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="mx-auto max-w-7xl px-6 pb-24">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 transition hover:border-slate-700"
              >
                <div className={`mb-4 inline-flex rounded-xl border p-2.5 ${f.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-white">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        PathaRaksha AI (पथरक्षा) • Built with FastAPI, scikit-learn, React, Leaflet, OpenStreetMap & Supabase PostGIS
      </footer>
    </div>
  );
}
