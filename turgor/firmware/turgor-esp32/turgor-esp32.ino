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
// Libraries (Arduino Library Manager): AlashWiFi (Alash Electronics), Adafruit AHTX0, BH1750 (claws),
// OneWire, DallasTemperature, ArduinoJson 7. Board: "ESP32 Dev Module", core 3.x.

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <AlashWiFi.h>
#include <Adafruit_AHTX0.h>
#include <BH1750.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <ArduinoJson.h>
#include <time.h>
#include <math.h>

// ------------------------------------------------------------------ settings

#define FW_VERSION "0.4.1"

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

// Wi-Fi, the setup portal and the two settings below are handled by AlashWiFi. It saves the Wi-Fi
// network and the portal fields together in flash, so they survive reboots and deep sleep.
AlashWiFi wifi;
String appUrl;      // e.g. https://turgor-theta.vercel.app
String deviceToken; // from the app's Sensor kit page, starts with tg_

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

void openSetupPortal();

// The server doesn't know this token (mistyped, or replaced with "New token" in the app). Show what the
// kit has so it can be compared with the app, then open Turgor-Setup so the token can be fixed without
// re-plugging. Only once per power-on, and never in battery mode, so a wrong token can't keep the
// setup network open forever.
void tokenRejected() {
  static bool portalOffered = false;
  Serial.printf("Device token rejected by the server. The kit has %u characters starting with \"%s\".\n",
                deviceToken.length(), deviceToken.substring(0, 6).c_str());
  Serial.println("A token from the app is 35 characters and starts with \"tg_\".");
  blink(5, 200);
#if !TURGOR_DEEP_SLEEP
  if (!portalOffered) {
    portalOffered = true;
    Serial.println("Opening Turgor-Setup for 5 minutes: leave the Wi-Fi name empty, paste the right token, save.");
    openSetupPortal();
  } else {
    Serial.println("To fix it: re-plug the kit and press BOOT while the LED blinks fast.");
  }
#endif
}

// Sends any buffered readings plus this one. Keeps them buffered if the server can't be reached.
void sendOrBuffer(const Reading& r) {
  // wifi.update() in loop() reconnects with growing pauses, but only once the kit has been online
  // at least once since power-on. If the router was off at boot, try the saved network here.
  if (!wifi.isConnected() && wifi.hasSaved()) wifi.beginSaved(5000);

  if (!wifi.isConnected()) { bufPush(r); Serial.printf("offline, %d buffered\n", bufCount); return; }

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
    bufPush(r);                   // keep the reading: it goes up once the right token is in
    tokenRejected();
  } else {
    bufPush(r);                   // network or server trouble: try again next time
  }
}

// ------------------------------------------------------------------ setup portal

// Opens a Wi-Fi network called "Turgor-Setup". On the phone page you pick your home Wi-Fi, type its
// password, and fill in the app URL and the device token. Everything is saved only after the kit has
// connected to your Wi-Fi with that password.
static const uint16_t PORTAL_TIMEOUT_S = 300;

void loadSettings() {
  appUrl = String(wifi.param("url")); appUrl.trim();
  deviceToken = String(wifi.param("token")); deviceToken.trim();
  if (appUrl.isEmpty()) appUrl = DEFAULT_APP_URL;
}

// Turgor-Setup while the kit is running. Your Wi-Fi is already saved, so leave the network name empty
// and only edit the fields. Afterwards it goes back to the saved Wi-Fi either way.
void openSetupPortal() {
  bool saved = wifi.startPortal("Turgor-Setup", "", PORTAL_TIMEOUT_S);
  if (!saved && wifi.hasSaved()) wifi.beginSaved();
  loadSettings();
  Serial.println(saved ? "Settings saved." : "Setup closed without changes.");
}

void setupWifi(bool forcePortal, bool wokeFromSleep) {
  wifi.setLanguage(AlashWiFi::LANG_EN);
  wifi.setProgress(&Serial);
  wifi.setHostname("turgor-kit");
  // Labels are at most 32 characters; the portal accepts values up to 129 characters.
  wifi.addParam("url", "App URL (https://...)", DEFAULT_APP_URL, 120);
  wifi.addParam("token", "Device token (Sensor kit page)", "", 80);

  String savedToken = String(wifi.param("token"));
  savedToken.trim();

  bool connected;
  if (wokeFromSleep) {
    connected = wifi.beginSaved();                  // never open the portal on battery wake-ups
  } else if (forcePortal || savedToken.isEmpty()) {
    connected = wifi.startPortal("Turgor-Setup", "", PORTAL_TIMEOUT_S);
    if (!connected && wifi.hasSaved()) connected = wifi.beginSaved(); // portal closed unused: keep the old settings
  } else {
    connected = wifi.autoConnect("Turgor-Setup", "", PORTAL_TIMEOUT_S); // saved network, else the portal
  }

  loadSettings();

  if (connected) {
    Serial.printf("Wi-Fi ok, IP %s, signal %s\n", wifi.ip().toString().c_str(), String(wifi.signalText()).c_str());
  } else {
    Serial.print("No Wi-Fi yet; readings will be buffered. Reason: ");
    Serial.println(wifi.errorText());
  }
  if (deviceToken.isEmpty()) Serial.println("No device token yet. Re-plug the kit and press BOOT while the LED blinks fast.");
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

  Wire.begin(PIN_SDA, PIN_SCL);
  ahtOk = aht.begin(&Wire);
  bhOk = bh1750.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, 0x23, &Wire);
  ds18b20.begin();
  Serial.printf("Turgor %s  AHT10:%s BH1750:%s DS18B20:%d\n", FW_VERSION, ahtOk ? "ok" : "missing", bhOk ? "ok" : "missing", ds18b20.getDeviceCount());

  // press BOOT while the LED blinks fast; skipped when waking from deep sleep (saves battery)
  bool woke = esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER;
  bool forcePortal = !woke && bootPressedInWindow(3000);
  setupWifi(forcePortal, woke);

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
  wifi.update();                 // reconnects by itself after a drop: 5, 10, 20, 40, 60 s pauses
  if (bootHeld(3000)) calibrationMode();
  if (first || millis() - last >= PERIOD_MS) {
    first = false;
    last = millis();
    sendOrBuffer(takeReading());
  }
  delay(50);
}
