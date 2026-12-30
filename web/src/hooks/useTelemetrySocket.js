import { useEffect, useRef, useState } from "react";
import { WS_URL } from "../lib/api";

export function useTelemetrySocket({ onEvent, deviceToken } = {}) {
  const [connected, setConnected] = useState(false);
  const [lastWaveform, setLastWaveform] = useState(null);
  const [lastHardwareGps, setLastHardwareGps] = useState(null);
  const wsRef = useRef(null);
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let active = true;
    let reconnectTimer = null;

    function connect() {
      if (!active) return;
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "telemetry_waveform") {
            setLastWaveform({ ...msg.payload, receivedAt: msg.timestamp });
            if (
              msg.payload?.gps_source_used === "packet" &&
              typeof msg.payload.latitude === "number"
            ) {
              setLastHardwareGps({
                latitude: msg.payload.latitude,
                longitude: msg.payload.longitude,
                speed_kmh: msg.payload.speed_kmh || 0,
                heading: 0,
                source: "esp_hardware_gps",
              });
            }
          }
          if (onEventRef.current) onEventRef.current(msg);
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (active) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();
    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  const sendGps = (position) => {
    if (!wsRef.current || wsRef.current.readyState !== 1 || !deviceToken || !position) return;
    wsRef.current.send(
      JSON.stringify({
        type: "register_gps",
        device_token: deviceToken,
        latitude: position.latitude,
        longitude: position.longitude,
        speed_kmh: position.speed_kmh || 0,
        heading: position.heading ?? null,
      })
    );
  };

  return { connected, lastWaveform, lastHardwareGps, sendGps };
}
