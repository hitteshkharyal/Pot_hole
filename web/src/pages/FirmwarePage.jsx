import React, { useEffect, useMemo, useState } from "react";
import {
  Cpu,
  Download,
  RefreshCw,
  Satellite,
  Smartphone,
  Activity,
  CheckCircle2,
  Code2,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { api, API_BASE_URL } from "../lib/api";

function makeRandomToken() {
  return `rg-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36).slice(-4)}`;
}

export default function FirmwarePage({
  deviceToken,
  setDeviceToken,
  lastWaveform,
  wsConnected,
  toast,
}) {
  const [board, setBoard] = useState("esp32");
  const [gpsSource, setGpsSource] = useState("device_browser_gps");
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState(API_BASE_URL);
  const [pinout, setPinout] = useState({ boardName: "ESP32 DevKit v1", mpuRows: [], gpsRows: [] });
  const [previewCode, setPreviewCode] = useState("");
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    api
      .getPinout(board, gpsSource)
      .then(setPinout)
      .catch(() => {});
  }, [board, gpsSource]);

  const handleDownload = async () => {
    setGenerating(true);
    try {
      const filename = await api.downloadFirmware({
        board,
        wifi_ssid: wifiSsid || "YOUR_WIFI_SSID",
        wifi_password: wifiPassword || "YOUR_WIFI_PASSWORD",
        gps_source: gpsSource,
        api_base_url: apiBaseUrl,
        device_token: deviceToken,
      });
      toast(`Downloaded ${filename}`, "success");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setGenerating(false);
    }
  };

  const handlePreview = async () => {
    try {
      const res = await api.generateFirmwareJson({
        board,
        wifi_ssid: wifiSsid || "YOUR_WIFI_SSID",
        wifi_password: wifiPassword || "YOUR_WIFI_PASSWORD",
        gps_source: gpsSource,
        api_base_url: apiBaseUrl,
        device_token: deviceToken,
      });
      setPreviewCode(res.code);
    } catch (err) {
      toast(err.message, "error");
    }
  };

  const chartData = useMemo(() => {
    if (!lastWaveform?.window?.length) {
      // Gentle baseline preview so chart isn't blank before hardware connects
      return Array.from({ length: 40 }, (_, i) => ({
        t: i,
        az: Number((9.81 + Math.sin(i * 0.4) * 0.25).toFixed(2)),
        ax: Number((Math.cos(i * 0.3) * 0.15).toFixed(2)),
        ay: Number((Math.sin(i * 0.25) * 0.12).toFixed(2)),
      }));
    }
    return lastWaveform.window.map((p, idx) => ({
      t: idx,
      ax: Number(p.ax || 0),
      ay: Number(p.ay || 0),
      az: Number(p.az || 0),
    }));
  }, [lastWaveform]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div>
        <h2 className="text-xl font-bold text-white">Hardware Setup & Dynamic Firmware Generator</h2>
        <p className="text-sm text-slate-400">
          Generate a ready-to-compile Arduino <code className="text-amber-400">.ino</code> sketch with exact pinouts and wiring tables for ESP32 or ESP-12E NodeMCU.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Configuration Form */}
        <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-6">
          {/* Board Selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              1. Select Microcontroller Board
            </label>
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  id: "esp32",
                  title: "ESP32 DevKit v1",
                  desc: "Dual-core • HardwareSerial(2) • SDA=21, SCL=22",
                },
                {
                  id: "esp8266_nodemcu",
                  title: "ESP-12E NodeMCU",
                  desc: "ESP8266 • SoftwareSerial • SDA=D2, SCL=D1",
                },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => setBoard(item.id)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    board === item.id
                      ? "border-amber-400 bg-amber-500/10 ring-1 ring-amber-400/40"
                      : "border-slate-700 bg-slate-950/60 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Cpu className={`h-5 w-5 ${board === item.id ? "text-amber-400" : "text-slate-400"}`} />
                    {board === item.id && <CheckCircle2 className="h-4 w-4 text-amber-400" />}
                  </div>
                  <p className="mt-2 text-sm font-bold text-white">{item.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* GPS Source Selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              2. Select GPS Source
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                {
                  id: "hardware_gps",
                  title: "External NEO-6M GPS",
                  desc: "Includes TinyGPSPlus UART code on board.",
                  icon: Satellite,
                },
                {
                  id: "device_browser_gps",
                  title: "Use This Device's GPS",
                  desc: "Omits GPS libs; pairs via device_token.",
                  icon: Smartphone,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => setGpsSource(item.id)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      gpsSource === item.id
                        ? "border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/40"
                        : "border-slate-700 bg-slate-950/60 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className={`h-5 w-5 ${gpsSource === item.id ? "text-sky-400" : "text-slate-400"}`} />
                      {gpsSource === item.id && <CheckCircle2 className="h-4 w-4 text-sky-400" />}
                    </div>
                    <p className="mt-2 text-sm font-bold text-white">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{item.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Wi-Fi & Server Config */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Wi-Fi SSID</label>
              <input
                type="text"
                value={wifiSsid}
                onChange={(e) => setWifiSsid(e.target.value)}
                placeholder="MyHomeWiFi"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Wi-Fi Password</label>
              <input
                type="password"
                value={wifiPassword}
                onChange={(e) => setWifiPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Backend Server URL (LAN IP for ESP)</label>
            <input
              type="text"
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Auto-Generated Device Token (for GPS pairing)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={deviceToken}
                onChange={(e) => setDeviceToken(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300 focus:border-emerald-400 focus:outline-none"
              />
              <button
                onClick={() => setDeviceToken(makeRandomToken())}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 text-slate-300 hover:bg-slate-700"
                title="Regenerate token"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              onClick={handleDownload}
              disabled={generating}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {generating ? "Generating..." : "Generate & Download .ino Firmware"}
            </button>
            <button
              onClick={handlePreview}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700"
            >
              <Code2 className="h-4 w-4" />
              Preview
            </button>
          </div>
        </section>

        {/* Right: Dynamic Pinout + Live Waveform */}
        <section className="space-y-5 lg:col-span-6">
          {/* Wiring Pinout Table */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <h3 className="mb-3 text-sm font-bold text-white">
              Live Wiring Guide — {pinout.boardName}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Module</th>
                    <th className="py-2 pr-3">Pin</th>
                    <th className="py-2 pr-3">Connect To</th>
                    <th className="py-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {[...pinout.mpuRows, ...pinout.gpsRows].map((row, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-3 font-semibold text-amber-300">{row.module}</td>
                      <td className="py-2 pr-3 font-mono text-white">{row.pin}</td>
                      <td className="py-2 pr-3 font-mono text-sky-300">{row.boardPin}</td>
                      <td className="py-2 text-slate-400">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {gpsSource === "device_browser_gps" && (
              <p className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-[11px] text-sky-200">
                NEO-6M wiring omitted. Keep Drive Mode open with <strong>Browser GPS</strong> enabled so this app attaches live coordinates to incoming MPU packets using token <code className="font-mono">{deviceToken}</code>.
              </p>
            )}
          </div>

          {/* Live MPU6050 Waveform */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Live MPU6050 Waveform (50Hz)</h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  lastWaveform
                    ? "bg-emerald-500/15 text-emerald-300"
                    : wsConnected
                    ? "bg-slate-800 text-slate-300"
                    : "bg-rose-500/15 text-rose-300"
                }`}
              >
                {lastWaveform
                  ? `Receiving from ${lastWaveform.source}`
                  : wsConnected
                  ? "Awaiting hardware packet..."
                  : "WebSocket Offline"}
              </span>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="t" stroke="#64748b" fontSize={10} />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      border: "1px solid #334155",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                  />
                  <Line type="monotone" dataKey="az" stroke="#f59e0b" strokeWidth={2} dot={false} name="AZ (vertical)" />
                  <Line type="monotone" dataKey="ax" stroke="#38bdf8" strokeWidth={1.5} dot={false} name="AX" />
                  <Line type="monotone" dataKey="ay" stroke="#34d399" strokeWidth={1.5} dot={false} name="AY" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      </div>

      {/* Code Preview Modal / Box */}
      {previewCode && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-400">Generated Arduino Sketch Preview</span>
            <button
              onClick={() => setPreviewCode("")}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
            {previewCode}
          </pre>
        </div>
      )}
    </div>
  );
}
