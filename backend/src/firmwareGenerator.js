/**
 * Dynamic Arduino (.ino) firmware generator for:
 *   - ESP32 (esp32)
 *   - ESP-12E NodeMCU (esp8266_nodemcu)
 * Supports two GPS modes:
 *   - hardware_gps: External NEO-6M GPS module connected via UART
 *   - device_browser_gps: Omits GPS libraries completely; web/mobile app attaches live GPS via device_token
 */

function escapeCppString(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, "");
}

function getPinoutInfo(board, gpsSource) {
  const isEsp32 = board === "esp32";
  const useHwGps = gpsSource === "hardware_gps";

  if (isEsp32) {
    return {
      boardName: "ESP32 DevKit v1",
      mpuRows: [
        { module: "MPU6050", pin: "VCC", boardPin: "3V3", note: "3.3V power" },
        { module: "MPU6050", pin: "GND", boardPin: "GND", note: "Common ground" },
        { module: "MPU6050", pin: "SDA", boardPin: "GPIO 21", note: "I2C Data" },
        { module: "MPU6050", pin: "SCL", boardPin: "GPIO 22", note: "I2C Clock" },
      ],
      gpsRows: useHwGps
        ? [
            { module: "NEO-6M GPS", pin: "VCC", boardPin: "3V3 / 5V", note: "Check module regulator" },
            { module: "NEO-6M GPS", pin: "GND", boardPin: "GND", note: "Common ground" },
            { module: "NEO-6M GPS", pin: "TX", boardPin: "GPIO 16 (RX2)", note: "GPS TX -> ESP32 RX2" },
            { module: "NEO-6M GPS", pin: "RX", boardPin: "GPIO 17 (TX2)", note: "GPS RX -> ESP32 TX2" },
          ]
        : [],
    };
  }

  return {
    boardName: "ESP-12E NodeMCU (ESP8266)",
    mpuRows: [
      { module: "MPU6050", pin: "VCC", boardPin: "3V3", note: "3.3V power" },
      { module: "MPU6050", pin: "GND", boardPin: "GND", note: "Common ground" },
      { module: "MPU6050", pin: "SDA", boardPin: "D2 (GPIO 4)", note: "I2C Data" },
      { module: "MPU6050", pin: "SCL", boardPin: "D1 (GPIO 5)", note: "I2C Clock" },
    ],
    gpsRows: useHwGps
      ? [
          { module: "NEO-6M GPS", pin: "VCC", boardPin: "3V3 / Vin", note: "Check module regulator" },
          { module: "NEO-6M GPS", pin: "GND", boardPin: "GND", note: "Common ground" },
          { module: "NEO-6M GPS", pin: "TX", boardPin: "D6 (GPIO 12)", note: "GPS TX -> NodeMCU RX" },
          { module: "NEO-6M GPS", pin: "RX", boardPin: "D5 (GPIO 14)", note: "GPS RX -> NodeMCU TX" },
        ]
      : [],
  };
}

function formatWiringTableComment(pinout, gpsSource) {
  const rows = [...pinout.mpuRows, ...pinout.gpsRows];
  const lines = [
    " * ==========================================================================",
    ` * WIRING DIAGRAM — ${pinout.boardName}`,
    ` * GPS Mode: ${gpsSource === "hardware_gps" ? "External NEO-6M Hardware GPS" : "Browser / Phone Built-in GPS (paired via device_token)"}`,
    " * --------------------------------------------------------------------------",
    " * Module      | Module Pin | Board Pin        | Notes",
    " * --------------------------------------------------------------------------",
  ];

  for (const r of rows) {
    lines.push(
      ` * ${r.module.padEnd(11)} | ${r.pin.padEnd(10)} | ${r.boardPin.padEnd(16)} | ${r.note}`
    );
  }
  lines.push(" * ==========================================================================");
  return lines.join("\n");
}

function generateFirmware({
  board = "esp32",
  wifi_ssid = "YOUR_WIFI_SSID",
  wifi_password = "YOUR_WIFI_PASSWORD",
  gps_source = "device_browser_gps",
  api_base_url = "http://192.168.1.100:5000",
  device_token = "pothole-device-001",
}) {
  const isEsp32 = board === "esp32";
  const useHwGps = gps_source === "hardware_gps";
  const normalizedBaseUrl = String(api_base_url || "").replace(/\/+$/, "");
  const ingestUrl = `${normalizedBaseUrl}/api/telemetry/ingest`;
  const sourceTag = isEsp32 ? "esp32" : "nodemcu";

  const pinout = getPinoutInfo(board, gps_source);
  const wiringComment = formatWiringTableComment(pinout, gps_source);

  const safeSsid = escapeCppString(wifi_ssid);
  const safePass = escapeCppString(wifi_password);
  const safeUrl = escapeCppString(ingestUrl);
  const safeToken = escapeCppString(device_token);

  const includes = isEsp32
    ? [
        "#include <WiFi.h>",
        "#include <HTTPClient.h>",
        "#include <Wire.h>",
        useHwGps ? "#include <TinyGPSPlus.h>" : null,
      ]
    : [
        "#include <ESP8266WiFi.h>",
        "#include <ESP8266HTTPClient.h>",
        "#include <WiFiClient.h>",
        "#include <Wire.h>",
        useHwGps ? "#include <TinyGPSPlus.h>" : null,
        useHwGps ? "#include <SoftwareSerial.h>" : null,
      ];

  const pinDefs = isEsp32
    ? [
        "#define MPU_SDA_PIN 21",
        "#define MPU_SCL_PIN 22",
        useHwGps ? "#define GPS_RX_PIN 16" : null,
        useHwGps ? "#define GPS_TX_PIN 17" : null,
      ]
    : [
        "#define MPU_SDA_PIN 4   // D2",
        "#define MPU_SCL_PIN 5   // D1",
        useHwGps ? "#define GPS_RX_PIN 12   // D6" : null,
        useHwGps ? "#define GPS_TX_PIN 14   // D5" : null,
      ];

  const gpsGlobals = useHwGps
    ? isEsp32
      ? `TinyGPSPlus gps;\nHardwareSerial gpsSerial(2);`
      : `TinyGPSPlus gps;\nSoftwareSerial gpsSerial(GPS_RX_PIN, GPS_TX_PIN);`
    : `// GPS libraries intentionally omitted: coordinates are attached by the web/mobile app using DEVICE_TOKEN.`;

  const gpsSetup = useHwGps
    ? isEsp32
      ? `  gpsSerial.begin(9600, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);\n  Serial.println("[GPS] HardwareSerial(2) started on RX=16, TX=17");`
      : `  gpsSerial.begin(9600);\n  Serial.println("[GPS] SoftwareSerial started on RX=D6(12), TX=D5(14)");`
    : `  Serial.println("[GPS] Using paired browser/mobile GPS mode.");`;

  const gpsLoopFeed = useHwGps
    ? `  while (gpsSerial.available() > 0) {\n    gps.encode(gpsSerial.read());\n  }`
    : ``;

  const gpsPayloadSnippet = useHwGps
    ? `  if (gps.location.isValid()) {
    json += ",\\"latitude\\":" + String(gps.location.lat(), 6);
    json += ",\\"longitude\\":" + String(gps.location.lng(), 6);
  }
  if (gps.speed.isValid()) {
    json += ",\\"speed_kmh\\":" + String(gps.speed.kmph(), 2);
  }`
    : `  // No hardware GPS attached — backend pairs this packet with latest device GPS via device_token.`;

  const httpPostBlock = isEsp32
    ? `  HTTPClient http;
  http.begin(API_INGEST_URL);
  http.addHeader("Content-Type", "application/json");
  int httpCode = http.POST(json);
  Serial.printf("[HTTP] POST %s -> %d\\n", API_INGEST_URL, httpCode);
  if (httpCode > 0) {
    Serial.println(http.getString());
  }
  http.end();`
    : `  WiFiClient client;
  HTTPClient http;
  http.begin(client, API_INGEST_URL);
  http.addHeader("Content-Type", "application/json");
  int httpCode = http.POST(json);
  Serial.printf("[HTTP] POST %s -> %d\\n", API_INGEST_URL, httpCode);
  if (httpCode > 0) {
    Serial.println(http.getString());
  }
  http.end();`;

  const code = `/*
 * Pothole Detection & Driver Alert System — Auto-Generated Firmware
 * Generated: ${new Date().toISOString()}
 *
${wiringComment}
 *
 * Required Arduino Libraries:
 *   - Wire (built-in)
 *   - ${isEsp32 ? "WiFi, HTTPClient (ESP32 Arduino core)" : "ESP8266WiFi, ESP8266HTTPClient (ESP8266 Arduino core)"}
${useHwGps ? " *   - TinyGPSPlus (by Mikal Hart)\n" + (!isEsp32 ? " *   - SoftwareSerial (built-in for ESP8266)\n" : "") : " *   - None (GPS libraries omitted for Browser/Device GPS mode)\n"} */

${includes.filter(Boolean).join("\n")}

// ---- Wi-Fi & Backend Configuration ----
const char* WIFI_SSID      = "${safeSsid}";
const char* WIFI_PASSWORD  = "${safePass}";
const char* API_INGEST_URL = "${safeUrl}";
const char* DEVICE_TOKEN   = "${safeToken}";
const char* DEVICE_SOURCE  = "${sourceTag}";

// ---- Pin Configuration ----
${pinDefs.filter(Boolean).join("\n")}
#define MPU6050_ADDR 0x68

// ---- Sampling & Local Trigger Configuration ----
#define SAMPLE_RATE_HZ      50
#define SAMPLE_INTERVAL_MS  (1000 / SAMPLE_RATE_HZ)   // 20ms
#define WINDOW_SIZE         100                        // 2 seconds @ 50Hz
#define Z_SPIKE_THRESHOLD   3.8f                       // m/s^2 dynamic delta from 1G to trigger upload
#define UPLOAD_COOLDOWN_MS  1800

struct ImuSample {
  float ax, ay, az;
  float gx, gy, gz;
};

ImuSample ringBuffer[WINDOW_SIZE];
int writeIndex = 0;
int samplesCollected = 0;
unsigned long lastSampleMs = 0;
unsigned long lastUploadMs = 0;

${gpsGlobals}

void initMPU6050() {
  Wire.begin(MPU_SDA_PIN, MPU_SCL_PIN);
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x6B); // PWR_MGMT_1
  Wire.write(0x00); // Wake up MPU6050
  byte err = Wire.endTransmission(true);
  if (err == 0) {
    Serial.println("[MPU6050] Initialized successfully.");
  } else {
    Serial.printf("[MPU6050] Init error code: %d (check SDA/SCL wiring)\\n", err);
  }

  // Configure Accelerometer +/- 8g (0x1C -> 0x10)
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x1C);
  Wire.write(0x10);
  Wire.endTransmission(true);

  // Configure Gyroscope +/- 500 deg/s (0x1B -> 0x08)
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x1B);
  Wire.write(0x08);
  Wire.endTransmission(true);
}

bool readMPU6050(ImuSample &s) {
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;

  Wire.requestFrom((uint8_t)MPU6050_ADDR, (size_t)14, true);
  if (Wire.available() < 14) return false;

  int16_t rawAx = (Wire.read() << 8) | Wire.read();
  int16_t rawAy = (Wire.read() << 8) | Wire.read();
  int16_t rawAz = (Wire.read() << 8) | Wire.read();
  Wire.read(); Wire.read(); // Skip temperature
  int16_t rawGx = (Wire.read() << 8) | Wire.read();
  int16_t rawGy = (Wire.read() << 8) | Wire.read();
  int16_t rawGz = (Wire.read() << 8) | Wire.read();

  // Convert to m/s^2 (+/-8g => 4096 LSB/g) and rad/s (+/-500 dps => 65.5 LSB/dps)
  s.ax = (rawAx / 4096.0f) * 9.80665f;
  s.ay = (rawAy / 4096.0f) * 9.80665f;
  s.az = (rawAz / 4096.0f) * 9.80665f;
  s.gx = (rawGx / 65.5f) * 0.0174533f;
  s.gy = (rawGy / 65.5f) * 0.0174533f;
  s.gz = (rawGz / 65.5f) * 0.0174533f;
  return true;
}

void connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("[WiFi] Connecting to %s", WIFI_SSID);
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 40) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\\n[WiFi] Connected! IP: %s\\n", WiFi.localIP().toString().c_str());
  } else {
    Serial.println("\\n[WiFi] Connection failed — will retry in loop.");
  }
}

void uploadWindow() {
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
    if (WiFi.status() != WL_CONNECTED) return;
  }

  String json;
  json.reserve(6500);
  json += "{";
  json += "\\"device_token\\":\\"" + String(DEVICE_TOKEN) + "\\"";
  json += ",\\"source\\":\\"" + String(DEVICE_SOURCE) + "\\"";
  json += ",\\"device_type\\":\\"" + String(DEVICE_SOURCE) + "_mpu6050\\"";
  json += ",\\"sample_rate_hz\\":" + String(SAMPLE_RATE_HZ);
${gpsPayloadSnippet}
  json += ",\\"window\\":[";

  int start = (writeIndex - samplesCollected + WINDOW_SIZE) % WINDOW_SIZE;
  for (int i = 0; i < samplesCollected; i++) {
    int idx = (start + i) % WINDOW_SIZE;
    const ImuSample &p = ringBuffer[idx];
    if (i > 0) json += ",";
    json += "{\\"ax\\":" + String(p.ax, 2)
          + ",\\"ay\\":" + String(p.ay, 2)
          + ",\\"az\\":" + String(p.az, 2)
          + ",\\"gx\\":" + String(p.gx, 3)
          + ",\\"gy\\":" + String(p.gy, 3)
          + ",\\"gz\\":" + String(p.gz, 3) + "}";
  }
  json += "]}";

${httpPostBlock}
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\\n=== Pothole Detection Node Starting ===");
  initMPU6050();
${gpsSetup}
  connectWiFi();
}

void loop() {
${gpsLoopFeed}

  unsigned long now = millis();
  if (now - lastSampleMs < SAMPLE_INTERVAL_MS) return;
  lastSampleMs = now;

  ImuSample sample;
  if (!readMPU6050(sample)) return;

  ringBuffer[writeIndex] = sample;
  writeIndex = (writeIndex + 1) % WINDOW_SIZE;
  if (samplesCollected < WINDOW_SIZE) samplesCollected++;

  // Local spike trigger to save Wi-Fi bandwidth: send 2s window when |az - 1G| exceeds threshold
  float azDelta = fabs(sample.az - 9.81f);
  if (samplesCollected >= 50 && azDelta >= Z_SPIKE_THRESHOLD && (now - lastUploadMs) >= UPLOAD_COOLDOWN_MS) {
    lastUploadMs = now;
    Serial.printf("[SPIKE] Z-delta=%.2f m/s^2 -> uploading %d samples...\\n", azDelta, samplesCollected);
    uploadWindow();
  }
}
`;

  const filename = isEsp32
    ? `pothole_esp32_${gps_source}.ino`
    : `pothole_nodemcu_esp8266_${gps_source}.ino`;

  return { filename, code, pinout, board, gps_source };
}

module.exports = { generateFirmware, getPinoutInfo };
