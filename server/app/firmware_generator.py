"""
Dynamic Arduino (.ino) firmware generator for:
  - ESP32 (esp32)
  - ESP-12E NodeMCU (esp8266_nodemcu)
Supports:
  - hardware_gps: External NEO-6M GPS module connected via UART
  - device_browser_gps: Omits GPS libraries; web/mobile app attaches live GPS via device_token
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List


def _escape_cpp_string(value: str) -> str:
    return (
        str(value or "")
        .replace("\\", "\\\\")
        .replace('"', '\\"')
        .replace("\r", "")
        .replace("\n", "")
    )


def get_pinout_info(board: str, gps_source: str) -> Dict[str, Any]:
    is_esp32 = board == "esp32"
    use_hw_gps = gps_source == "hardware_gps"

    if is_esp32:
        return {
            "boardName": "ESP32 DevKit v1",
            "mpuRows": [
                {"module": "MPU6050", "pin": "VCC", "boardPin": "3V3", "note": "3.3V power"},
                {"module": "MPU6050", "pin": "GND", "boardPin": "GND", "note": "Common ground"},
                {"module": "MPU6050", "pin": "SDA", "boardPin": "GPIO 21", "note": "I2C Data"},
                {"module": "MPU6050", "pin": "SCL", "boardPin": "GPIO 22", "note": "I2C Clock"},
            ],
            "gpsRows": (
                [
                    {"module": "NEO-6M GPS", "pin": "VCC", "boardPin": "3V3 / 5V", "note": "Check module regulator"},
                    {"module": "NEO-6M GPS", "pin": "GND", "boardPin": "GND", "note": "Common ground"},
                    {"module": "NEO-6M GPS", "pin": "TX", "boardPin": "GPIO 16 (RX2)", "note": "GPS TX -> ESP32 RX2"},
                    {"module": "NEO-6M GPS", "pin": "RX", "boardPin": "GPIO 17 (TX2)", "note": "GPS RX -> ESP32 TX2"},
                ]
                if use_hw_gps
                else []
            ),
        }

    return {
        "boardName": "ESP-12E NodeMCU (ESP8266)",
        "mpuRows": [
            {"module": "MPU6050", "pin": "VCC", "boardPin": "3V3", "note": "3.3V power"},
            {"module": "MPU6050", "pin": "GND", "boardPin": "GND", "note": "Common ground"},
            {"module": "MPU6050", "pin": "SDA", "boardPin": "D2 (GPIO 4)", "note": "I2C Data"},
            {"module": "MPU6050", "pin": "SCL", "boardPin": "D1 (GPIO 5)", "note": "I2C Clock"},
        ],
        "gpsRows": (
            [
                {"module": "NEO-6M GPS", "pin": "VCC", "boardPin": "3V3 / Vin", "note": "Check module regulator"},
                {"module": "NEO-6M GPS", "pin": "GND", "boardPin": "GND", "note": "Common ground"},
                {"module": "NEO-6M GPS", "pin": "TX", "boardPin": "D6 (GPIO 12)", "note": "GPS TX -> NodeMCU RX"},
                {"module": "NEO-6M GPS", "pin": "RX", "boardPin": "D5 (GPIO 14)", "note": "GPS RX -> NodeMCU TX"},
            ]
            if use_hw_gps
            else []
        ),
    }


def _format_wiring_comment(pinout: Dict[str, Any], gps_source: str) -> str:
    rows: List[Dict[str, str]] = [*pinout["mpuRows"], *pinout["gpsRows"]]
    gps_label = (
        "External NEO-6M Hardware GPS"
        if gps_source == "hardware_gps"
        else "Browser / Phone Built-in GPS (paired via device_token)"
    )
    lines = [
        " * ==========================================================================",
        f" * WIRING DIAGRAM — {pinout['boardName']}",
        f" * GPS Mode: {gps_label}",
        " * --------------------------------------------------------------------------",
        " * Module      | Module Pin | Board Pin        | Notes",
        " * --------------------------------------------------------------------------",
    ]
    for r in rows:
        lines.append(
            f" * {r['module']:<11} | {r['pin']:<10} | {r['boardPin']:<16} | {r['note']}"
        )
    lines.append(" * ==========================================================================")
    return "\n".join(lines)


def generate_firmware(
    board: str = "esp32",
    wifi_ssid: str = "YOUR_WIFI_SSID",
    wifi_password: str = "YOUR_WIFI_PASSWORD",
    gps_source: str = "device_browser_gps",
    api_base_url: str = "http://192.168.1.100:5000",
    device_token: str = "pothole-device-001",
) -> Dict[str, Any]:
    is_esp32 = board == "esp32"
    use_hw_gps = gps_source == "hardware_gps"
    normalized_base = str(api_base_url or "").rstrip("/")
    ingest_url = f"{normalized_base}/api/telemetry/ingest"
    source_tag = "esp32" if is_esp32 else "nodemcu"

    pinout = get_pinout_info(board, gps_source)
    wiring_comment = _format_wiring_comment(pinout, gps_source)

    safe_ssid = _escape_cpp_string(wifi_ssid)
    safe_pass = _escape_cpp_string(wifi_password)
    safe_url = _escape_cpp_string(ingest_url)
    safe_token = _escape_cpp_string(device_token)

    if is_esp32:
        includes = ["#include <WiFi.h>", "#include <HTTPClient.h>", "#include <Wire.h>"]
        if use_hw_gps:
            includes.append("#include <TinyGPSPlus.h>")
        pin_defs = ["#define MPU_SDA_PIN 21", "#define MPU_SCL_PIN 22"]
        if use_hw_gps:
            pin_defs += ["#define GPS_RX_PIN 16", "#define GPS_TX_PIN 17"]
        lib_note = "WiFi, HTTPClient (ESP32 Arduino core)"
        gps_lib_note = " *   - TinyGPSPlus (by Mikal Hart)\n" if use_hw_gps else " *   - None (GPS libraries omitted for Browser/Device GPS mode)\n"
        gps_globals = (
            "TinyGPSPlus gps;\nHardwareSerial gpsSerial(2);"
            if use_hw_gps
            else "// GPS libraries intentionally omitted: coordinates are attached by the web/mobile app using DEVICE_TOKEN."
        )
        gps_setup = (
            '  gpsSerial.begin(9600, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);\n  Serial.println("[GPS] HardwareSerial(2) started on RX=16, TX=17");'
            if use_hw_gps
            else '  Serial.println("[GPS] Using paired browser/mobile GPS mode.");'
        )
        http_post_block = """  HTTPClient http;
  http.begin(API_INGEST_URL);
  http.addHeader("Content-Type", "application/json");
  int httpCode = http.POST(json);
  Serial.printf("[HTTP] POST %s -> %d\\n", API_INGEST_URL, httpCode);
  if (httpCode > 0) {
    Serial.println(http.getString());
  }
  http.end();"""
    else:
        includes = [
            "#include <ESP8266WiFi.h>",
            "#include <ESP8266HTTPClient.h>",
            "#include <WiFiClient.h>",
            "#include <Wire.h>",
        ]
        if use_hw_gps:
            includes += ["#include <TinyGPSPlus.h>", "#include <SoftwareSerial.h>"]
        pin_defs = ["#define MPU_SDA_PIN 4   // D2", "#define MPU_SCL_PIN 5   // D1"]
        if use_hw_gps:
            pin_defs += ["#define GPS_RX_PIN 12   // D6", "#define GPS_TX_PIN 14   // D5"]
        lib_note = "ESP8266WiFi, ESP8266HTTPClient (ESP8266 Arduino core)"
        gps_lib_note = (
            " *   - TinyGPSPlus (by Mikal Hart)\n *   - SoftwareSerial (built-in for ESP8266)\n"
            if use_hw_gps
            else " *   - None (GPS libraries omitted for Browser/Device GPS mode)\n"
        )
        gps_globals = (
            "TinyGPSPlus gps;\nSoftwareSerial gpsSerial(GPS_RX_PIN, GPS_TX_PIN);"
            if use_hw_gps
            else "// GPS libraries intentionally omitted: coordinates are attached by the web/mobile app using DEVICE_TOKEN."
        )
        gps_setup = (
            '  gpsSerial.begin(9600);\n  Serial.println("[GPS] SoftwareSerial started on RX=D6(12), TX=D5(14)");'
            if use_hw_gps
            else '  Serial.println("[GPS] Using paired browser/mobile GPS mode.");'
        )
        http_post_block = """  WiFiClient client;
  HTTPClient http;
  http.begin(client, API_INGEST_URL);
  http.addHeader("Content-Type", "application/json");
  int httpCode = http.POST(json);
  Serial.printf("[HTTP] POST %s -> %d\\n", API_INGEST_URL, httpCode);
  if (httpCode > 0) {
    Serial.println(http.getString());
  }
  http.end();"""

    gps_loop_feed = (
        "  while (gpsSerial.available() > 0) {\n    gps.encode(gpsSerial.read());\n  }"
        if use_hw_gps
        else ""
    )

    gps_payload_snippet = (
        """  if (gps.location.isValid()) {
    json += ",\\"latitude\\":" + String(gps.location.lat(), 6);
    json += ",\\"longitude\\":" + String(gps.location.lng(), 6);
  }
  if (gps.speed.isValid()) {
    json += ",\\"speed_kmh\\":" + String(gps.speed.kmph(), 2);
  }"""
        if use_hw_gps
        else "  // No hardware GPS attached — backend pairs this packet with latest device GPS via device_token."
    )

    code = f"""/*
 * Pothole Detection & Driver Alert System — Auto-Generated Firmware
 * Generated: {datetime.now(timezone.utc).isoformat()}
 *
{wiring_comment}
 *
 * Required Arduino Libraries:
 *   - Wire (built-in)
 *   - {lib_note}
{gps_lib_note} */

{chr(10).join(includes)}

// ---- Wi-Fi & Backend Configuration ----
const char* WIFI_SSID      = "{safe_ssid}";
const char* WIFI_PASSWORD  = "{safe_pass}";
const char* API_INGEST_URL = "{safe_url}";
const char* DEVICE_TOKEN   = "{safe_token}";
const char* DEVICE_SOURCE  = "{source_tag}";

// ---- Pin Configuration ----
{chr(10).join(pin_defs)}
#define MPU6050_ADDR 0x68

// ---- Sampling & Local Trigger Configuration ----
#define SAMPLE_RATE_HZ      50
#define SAMPLE_INTERVAL_MS  (1000 / SAMPLE_RATE_HZ)   // 20ms
#define WINDOW_SIZE         100                        // 2 seconds @ 50Hz
#define Z_SPIKE_THRESHOLD   3.8f                       // m/s^2 dynamic delta from 1G to trigger upload
#define UPLOAD_COOLDOWN_MS  1800

struct ImuSample {{
  float ax, ay, az;
  float gx, gy, gz;
}};

ImuSample ringBuffer[WINDOW_SIZE];
int writeIndex = 0;
int samplesCollected = 0;
unsigned long lastSampleMs = 0;
unsigned long lastUploadMs = 0;

{gps_globals}

void initMPU6050() {{
  Wire.begin(MPU_SDA_PIN, MPU_SCL_PIN);
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x6B);
  Wire.write(0x00);
  byte err = Wire.endTransmission(true);
  if (err == 0) {{
    Serial.println("[MPU6050] Initialized successfully.");
  }} else {{
    Serial.printf("[MPU6050] Init error code: %d (check SDA/SCL wiring)\\n", err);
  }}
  Wire.beginTransmission(MPU6050_ADDR); Wire.write(0x1C); Wire.write(0x10); Wire.endTransmission(true);
  Wire.beginTransmission(MPU6050_ADDR); Wire.write(0x1B); Wire.write(0x08); Wire.endTransmission(true);
}}

bool readMPU6050(ImuSample &s) {{
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;
  Wire.requestFrom((uint8_t)MPU6050_ADDR, (size_t)14, true);
  if (Wire.available() < 14) return false;

  int16_t rawAx = (Wire.read() << 8) | Wire.read();
  int16_t rawAy = (Wire.read() << 8) | Wire.read();
  int16_t rawAz = (Wire.read() << 8) | Wire.read();
  Wire.read(); Wire.read();
  int16_t rawGx = (Wire.read() << 8) | Wire.read();
  int16_t rawGy = (Wire.read() << 8) | Wire.read();
  int16_t rawGz = (Wire.read() << 8) | Wire.read();

  s.ax = (rawAx / 4096.0f) * 9.80665f;
  s.ay = (rawAy / 4096.0f) * 9.80665f;
  s.az = (rawAz / 4096.0f) * 9.80665f;
  s.gx = (rawGx / 65.5f) * 0.0174533f;
  s.gy = (rawGy / 65.5f) * 0.0174533f;
  s.gz = (rawGz / 65.5f) * 0.0174533f;
  return true;
}}

void connectWiFi() {{
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("[WiFi] Connecting to %s", WIFI_SSID);
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 40) {{
    delay(500);
    Serial.print(".");
    attempts++;
  }}
  if (WiFi.status() == WL_CONNECTED) {{
    Serial.printf("\\n[WiFi] Connected! IP: %s\\n", WiFi.localIP().toString().c_str());
  }} else {{
    Serial.println("\\n[WiFi] Connection failed — will retry in loop.");
  }}
}}

void uploadWindow() {{
  if (WiFi.status() != WL_CONNECTED) {{
    connectWiFi();
    if (WiFi.status() != WL_CONNECTED) return;
  }}

  String json;
  json.reserve(6500);
  json += "{{";
  json += "\\"device_token\\":\\"" + String(DEVICE_TOKEN) + "\\"";
  json += ",\\"source\\":\\"" + String(DEVICE_SOURCE) + "\\"";
  json += ",\\"device_type\\":\\"" + String(DEVICE_SOURCE) + "_mpu6050\\"";
  json += ",\\"sample_rate_hz\\":" + String(SAMPLE_RATE_HZ);
{gps_payload_snippet}
  json += ",\\"window\\":[";

  int start = (writeIndex - samplesCollected + WINDOW_SIZE) % WINDOW_SIZE;
  for (int i = 0; i < samplesCollected; i++) {{
    int idx = (start + i) % WINDOW_SIZE;
    const ImuSample &p = ringBuffer[idx];
    if (i > 0) json += ",";
    json += "{{\\"ax\\":" + String(p.ax, 2)
          + ",\\"ay\\":" + String(p.ay, 2)
          + ",\\"az\\":" + String(p.az, 2)
          + ",\\"gx\\":" + String(p.gx, 3)
          + ",\\"gy\\":" + String(p.gy, 3)
          + ",\\"gz\\":" + String(p.gz, 3) + "}}";
  }}
  json += "]}}";

{http_post_block}
}}

void setup() {{
  Serial.begin(115200);
  delay(300);
  Serial.println("\\n=== Pothole Detection Node Starting ===");
  initMPU6050();
{gps_setup}
  connectWiFi();
}}

void loop() {{
{gps_loop_feed}

  unsigned long now = millis();
  if (now - lastSampleMs < SAMPLE_INTERVAL_MS) return;
  lastSampleMs = now;

  ImuSample sample;
  if (!readMPU6050(sample)) return;

  ringBuffer[writeIndex] = sample;
  writeIndex = (writeIndex + 1) % WINDOW_SIZE;
  if (samplesCollected < WINDOW_SIZE) samplesCollected++;

  float azDelta = fabs(sample.az - 9.81f);
  if (samplesCollected >= 50 && azDelta >= Z_SPIKE_THRESHOLD && (now - lastUploadMs) >= UPLOAD_COOLDOWN_MS) {{
    lastUploadMs = now;
    Serial.printf("[SPIKE] Z-delta=%.2f m/s^2 -> uploading %d samples...\\n", azDelta, samplesCollected);
    uploadWindow();
  }}
}}
"""

    filename = (
        f"pothole_esp32_{gps_source}.ino"
        if is_esp32
        else f"pothole_nodemcu_esp8266_{gps_source}.ino"
    )
    return {
        "filename": filename,
        "code": code,
        "pinout": pinout,
        "board": board,
        "gps_source": gps_source,
    }
