// Turgor sensor kit firmware for ESP32 (PLAN.md sections 2 and 5).
//
//   GPIO 34 (ADC1)       capacitive soil moisture v2.0   (ADC2 stops working while Wi-Fi is on)
//   GPIO 21 SDA, 22 SCL  AHT10 (0x38) air temp + humidity, BH1750 (0x23) light
//   GPIO 4 + 4.7 kΩ to 3V3  DS18B20 waterproof soil temperature probe
//   GPIO 0 (BOOT)        hold 3 s while running: calibration mode (raw moisture every 2 s for 2 minutes)
//                        press during the first 3 s after power-on (LED blinking fast): open the setup portal
//                        (not while plugging in: BOOT held at reset puts the ESP32 in flashing mode)
//
// Every 60 s (or every 5 min with TURGOR_DEEP_SLEEP on battery) it reads all sensors, averages
// 10 ADC samples, and POSTs JSON to <app>/api/ingest with "Authorization: Bearer <DEVICE_TOKEN>".
// Offline readings (up to 60) wait in RTC memory and go up as one {"batch":[...]} on reconnect.
// Time comes from NTP and is sent in UTC; the server handles IST.
//
// Libraries (Arduino Library Manager): WiFiManager (tzapu), Adafruit AHTX0, BH1750 (claws),
// OneWire, DallasTemperature, ArduinoJson 7. Board: "ESP32 Dev Module", core 3.x.

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Preferences.h>
#include <WiFiManager.h>
#include <Adafruit_AHTX0.h>
#include <BH1750.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <ArduinoJson.h>
#include <time.h>
#include <math.h>

// ------------------------------------------------------------------ settings

#define FW_VERSION "0.3.0"

// 1 = battery mode: read, send, then deep sleep for 5 minutes. 0 = plugged in: every 60 s.
#ifndef TURGOR_DEEP_SLEEP
#define TURGOR_DEEP_SLEEP 0
#endif

static const uint32_t PERIOD_MS = 60UL * 1000UL;
static const uint64_t SLEEP_US = 5ULL * 60ULL * 1000000ULL;
static const uint32_t CAL_PERIOD_MS = 2000;
static const uint32_t CAL_LENGTH_MS = 2UL * 60UL * 1000UL;
static const uint32_t HTTP_TIMEOUT_MS = 10000;

static const int PIN_SOIL = 34;
static const int PIN_SDA = 21;
static const int PIN_SCL = 22;
static const int PIN_DS18B20 = 4;
static const int PIN_BOOT = 0;
#ifdef LED_BUILTIN
static const int PIN_LED = LED_BUILTIN;
#else
static const int PIN_LED = 2;
#endif

// Root certificate for HTTPS. Paste the PEM of your host's root CA here (Vercel uses Let's Encrypt:
// https://letsencrypt.org/certs/isrgrootx1.pem). While it is empty, HTTPS still encrypts but does not
// verify the server, which is acceptable on a home network for a student project, not beyond.
static const char ROOT_CA[] PROGMEM = "";

// Pre-filled in the setup portal; you can still change it there.
#define DEFAULT_APP_URL "https://turgor-theta.vercel.app"

// ------------------------------------------------------------------ state

struct Reading {
  uint32_t t;        // unix seconds (UTC); 0 = clock not set
  int16_t raw;       // averaged ADC, -1 = no reading
  float soil;        // °C, NAN = missing
  float air;
  float rh;
  float lux;
};

// RTC memory survives deep sleep, so readings taken offline are not lost between wakes.
static const int BUF_MAX = 60;
RTC_DATA_ATTR Reading buf[BUF_MAX];
RTC_DATA_ATTR int bufCount = 0;
RTC_DATA_ATTR int bufStart = 0;

Preferences prefs;
String appUrl;      // e.g. https://turgor.vercel.app
String deviceToken; // from the app's Sensor kit page

Adafruit_AHTX0 aht;
BH1750 bh1750(0x23);
OneWire oneWire(PIN_DS18B20);
DallasTemperature ds18b20(&oneWire);
bool ahtOk = false, bhOk = false;

// ------------------------------------------------------------------ helpers

void blink(int times, int ms = 80) {
  for (int i = 0; i < times; i++) {
    digitalWrite(PIN_LED, HIGH); delay(ms);
    digitalWrite(PIN_LED, LOW); delay(ms);
  }
}

bool timeIsSet() { return time(nullptr) > 1700000000; } // after Nov 2023

String isoTime(uint32_t t) {
  time_t tt = (time_t)t;
  struct tm g;
  gmtime_r(&tt, &g);
  char out[24];
  strftime(out, sizeof out, "%Y-%m-%dT%H:%M:%SZ", &g);
  return String(out);
}

// Average of 10 ADC samples, dropping the highest and lowest.
int readSoilRaw() {
  int v[10];
  for (int i = 0; i < 10; i++) { v[i] = analogRead(PIN_SOIL); delay(8); }
  int lo = 0, hi = 0;
  for (int i = 1; i < 10; i++) { if (v[i] < v[lo]) lo = i; if (v[i] > v[hi]) hi = i; }
  long sum = 0; int n = 0;
  for (int i = 0; i < 10; i++) if (i != lo && i != hi) { sum += v[i]; n++; }
  return (int)(sum / (n ? n : 1));
}

Reading takeReading(bool rawOnly = false) {
  Reading r;
  r.t = timeIsSet() ? (uint32_t)time(nullptr) : 0;
  r.raw = (int16_t)readSoilRaw();
  r.soil = r.air = r.rh = r.lux = NAN;
  if (rawOnly) return r;

  ds18b20.requestTemperatures();
  float s = ds18b20.getTempCByIndex(0);
  if (s != DEVICE_DISCONNECTED_C && s != 85.0f) r.soil = s;   // 85.0 = power-on reset value

  if (ahtOk) {
    sensors_event_t hum, temp;
    if (aht.getEvent(&hum, &temp)) { r.air = temp.temperature; r.rh = hum.relative_humidity; }
  }
  if (bhOk) {
    float lx = bh1750.readLightLevel();
    if (lx >= 0) r.lux = lx;                                   // negative = sensor error
  }
  return r;
}

void putNumber(JsonObject o, const char* key, float v, int decimals) {
  if (isnan(v)) return;   // omit missing values; the server treats them as null
  float p = powf(10, decimals);
  o[key] = roundf(v * p) / p;
}

void fill(JsonObject o, const Reading& r) {
  if (r.t) o["taken_at"] = isoTime(r.t);
  if (r.raw >= 0) o["moisture_raw"] = r.raw;
  putNumber(o, "soil_temp_c", r.soil, 2);
  putNumber(o, "air_temp_c", r.air, 2);
  putNumber(o, "air_rh", r.rh, 1);
  putNumber(o, "lux", r.lux, 0);
  o["rssi"] = WiFi.RSSI();
  o["fw"] = FW_VERSION;
}

// ------------------------------------------------------------------ offline buffer

void bufPush(const Reading& r) {
  if (!r.t) return;  // without a timestamp an old reading would be stored as "now"; skip it
  int idx = (bufStart + bufCount) % BUF_MAX;
  buf[idx] = r;
  if (bufCount < BUF_MAX) bufCount++;
  else bufStart = (bufStart + 1) % BUF_MAX; // full: drop the oldest
}

// ------------------------------------------------------------------ network

int postJson(const String& body) {
  if (WiFi.status() != WL_CONNECTED || appUrl.isEmpty() || deviceToken.isEmpty()) return -1;
  String url = appUrl;
  if (url.endsWith("/")) url.remove(url.length() - 1);
  url += "/api/ingest";

  HTTPClient http;
  WiFiClient plain;
  WiFiClientSecure tls;
  bool ok;
  if (url.startsWith("https://")) {
    if (strlen_P(ROOT_CA) > 0) tls.setCACert(ROOT_CA); else tls.setInsecure();
    ok = http.begin(tls, url);
  } else {
    ok = http.begin(plain, url); // plain http: local development only
  }
  if (!ok) return -2;
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", "Bearer " + deviceToken);
  int code = http.POST(body);
  if (code > 0) Serial.printf("POST %d %s\n", code, http.getString().c_str());
  else Serial.printf("POST failed: %s\n", http.errorToString(code).c_str());
  http.end();
  return code;
}

// Sends any buffered readings plus this one. Keeps them buffered if the server can't be reached.
void sendOrBuffer(const Reading& r) {
  if (WiFi.status() != WL_CONNECTED) WiFi.reconnect();
  for (int i = 0; i < 20 && WiFi.status() != WL_CONNECTED; i++) delay(250);

  if (WiFi.status() != WL_CONNECTED) { bufPush(r); Serial.printf("offline, %d buffered\n", bufCount); return; }

  JsonDocument doc;
  String body;
  if (bufCount == 0) {
    fill(doc.to<JsonObject>(), r);
  } else {
    JsonArray arr = doc["batch"].to<JsonArray>();
    for (int i = 0; i < bufCount && i < BUF_MAX - 1; i++) fill(arr.add<JsonObject>(), buf[(bufStart + i) % BUF_MAX]);
    fill(arr.add<JsonObject>(), r);
  }
  serializeJson(doc, body);

  int code = postJson(body);
  if (code == 200) {
    bufCount = 0; bufStart = 0;
    blink(1, 30);
  } else if (code == 400 || code == 413) {
    bufCount = 0; bufStart = 0;   // the server will never accept these; don't retry forever
  } else if (code == 401) {
    Serial.println("Device token rejected. Re-plug the kit and press BOOT while the LED blinks fast to re-enter it.");
    blink(5, 200);
  } else {
    bufPush(r);                   // network or server trouble: try again next time
  }
}

// ------------------------------------------------------------------ setup portal

bool saveRequested = false;

void setupWifi(bool forcePortal) {
  WiFiManager wm;
  WiFiManagerParameter pUrl("url", "App URL (https://…)", appUrl.c_str(), 120);
  WiFiManagerParameter pTok("token", "Device token (from Sensor kit page)", deviceToken.c_str(), 80);
  wm.addParameter(&pUrl);
  wm.addParameter(&pTok);
  wm.setSaveParamsCallback([]() { saveRequested = true; });
  wm.setSaveConfigCallback([]() { saveRequested = true; });
  wm.setConfigPortalTimeout(300);

  bool connected = forcePortal || appUrl.isEmpty() || deviceToken.isEmpty()
    ? wm.startConfigPortal("Turgor-Setup")
    : wm.autoConnect("Turgor-Setup");

  if (saveRequested) {
    appUrl = String(pUrl.getValue()); appUrl.trim();
    deviceToken = String(pTok.getValue()); deviceToken.trim();
    prefs.putString("url", appUrl);
    prefs.putString("token", deviceToken);
    Serial.println("Settings saved.");
  }
  if (!connected) Serial.println("No Wi-Fi yet; readings will be buffered.");
}

// ------------------------------------------------------------------ calibration mode

// Posts raw moisture only, every 2 s for 2 minutes, so the app's calibration wizard can watch the
// value settle in dry air, then in water. The LED blinks the whole time.
void calibrationMode() {
  Serial.println("Calibration mode: raw moisture every 2 s for 2 minutes.");
  uint32_t start = millis();
  while (millis() - start < CAL_LENGTH_MS) {
    Reading r = takeReading(true);
    JsonDocument doc;
    fill(doc.to<JsonObject>(), r);
    String body; serializeJson(doc, body);
    Serial.printf("raw %d\n", r.raw);
    postJson(body);
    uint32_t t = millis();
    while (millis() - t < CAL_PERIOD_MS) { blink(1, 100); delay(200); }
  }
  Serial.println("Calibration mode finished.");
}

// The first seconds after power-on: LED blinks fast; pressing BOOT now means "open the setup portal".
bool bootPressedInWindow(uint32_t ms) {
  uint32_t t = millis();
  while (millis() - t < ms) {
    digitalWrite(PIN_LED, (millis() / 100) % 2);
    if (digitalRead(PIN_BOOT) == LOW) { digitalWrite(PIN_LED, LOW); Serial.println("Opening the setup portal."); return true; }
    delay(10);
  }
  digitalWrite(PIN_LED, LOW);
  return false;
}

bool bootHeld(uint32_t ms) {
  if (digitalRead(PIN_BOOT) != LOW) return false;
  uint32_t t = millis();
  while (digitalRead(PIN_BOOT) == LOW) { if (millis() - t >= ms) return true; delay(20); }
  return false;
}

// ------------------------------------------------------------------ main

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_BOOT, INPUT_PULLUP);
  analogReadResolution(12);

  prefs.begin("turgor", false);
  appUrl = prefs.getString("url", DEFAULT_APP_URL);
  deviceToken = prefs.getString("token", "");

  Wire.begin(PIN_SDA, PIN_SCL);
  ahtOk = aht.begin(&Wire);
  bhOk = bh1750.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, 0x23, &Wire);
  ds18b20.begin();
  Serial.printf("Turgor %s  AHT10:%s BH1750:%s DS18B20:%d\n", FW_VERSION, ahtOk ? "ok" : "missing", bhOk ? "ok" : "missing", ds18b20.getDeviceCount());

  // press BOOT while the LED blinks fast; skipped when waking from deep sleep (saves battery)
  bool woke = esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER;
  bool forcePortal = !woke && bootPressedInWindow(3000);
  setupWifi(forcePortal);

  configTime(0, 0, "pool.ntp.org", "time.google.com"); // UTC
  struct tm now;
  getLocalTime(&now, 8000);

#if TURGOR_DEEP_SLEEP
  sendOrBuffer(takeReading());
  WiFi.disconnect(true);
  esp_sleep_enable_timer_wakeup(SLEEP_US);
  esp_deep_sleep_start();
#endif
}

void loop() {
  static uint32_t last = 0;
  static bool first = true;
  if (bootHeld(3000)) calibrationMode();
  if (first || millis() - last >= PERIOD_MS) {
    first = false;
    last = millis();
    sendOrBuffer(takeReading());
  }
  delay(50);
}
