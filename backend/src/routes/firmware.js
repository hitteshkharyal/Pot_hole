const express = require("express");
const { generateFirmware, getPinoutInfo } = require("../firmwareGenerator");
const { listConnectedDevices } = require("../ws");

const router = express.Router();

// POST /api/firmware/generate
router.post("/generate", (req, res) => {
  try {
    const {
      board = "esp32",
      wifi_ssid = "YOUR_WIFI_SSID",
      wifi_password = "YOUR_WIFI_PASSWORD",
      gps_source = "device_browser_gps",
      api_base_url = "http://192.168.1.100:5000",
      device_token = "pothole-device-001",
      format = "download", // 'download' | 'json'
    } = req.body || {};

    if (!["esp32", "esp8266_nodemcu"].includes(board)) {
      return res.status(400).json({ error: "board must be 'esp32' or 'esp8266_nodemcu'" });
    }
    if (!["hardware_gps", "device_browser_gps"].includes(gps_source)) {
      return res.status(400).json({ error: "gps_source must be 'hardware_gps' or 'device_browser_gps'" });
    }

    const result = generateFirmware({
      board,
      wifi_ssid,
      wifi_password,
      gps_source,
      api_base_url,
      device_token,
    });

    if (format === "json") {
      return res.json(result);
    }

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    return res.send(result.code);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/firmware/pinout?board=esp32&gps_source=hardware_gps
router.get("/pinout", (req, res) => {
  const board = req.query.board === "esp8266_nodemcu" ? "esp8266_nodemcu" : "esp32";
  const gpsSource = req.query.gps_source === "hardware_gps" ? "hardware_gps" : "device_browser_gps";
  return res.json(getPinoutInfo(board, gpsSource));
});

// GET /api/firmware/devices
router.get("/devices", (_req, res) => {
  return res.json({ devices: listConnectedDevices() });
});

module.exports = router;
