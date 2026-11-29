# Turgor ESP32 firmware

`turgor-esp32/turgor-esp32.ino` reads the four sensors and posts to `/api/ingest` (PLAN.md section 5).

## Wiring

| ESP32 pin | Sensor |
|---|---|
| GPIO 34 | Capacitive soil moisture v2.0, AOUT (ADC1, so it keeps working while Wi-Fi is on) |
| GPIO 21 SDA, GPIO 22 SCL | AHT10 (0x38) and BH1750 (0x23), sharing the same two pins |
| GPIO 4 | DS18B20 data, with a 4.7 kΩ pull-up to 3V3 |
| 3V3, GND | All sensors |

## Build

Arduino IDE 2 or `arduino-cli`, board **ESP32 Dev Module** (esp32 core 3.x). Libraries:
AlashWiFi (Alash Electronics), Adafruit AHTX0, BH1750 (claws), OneWire, DallasTemperature, ArduinoJson 7.

```bash
arduino-cli core install esp32:esp32
arduino-cli lib install AlashWiFi "Adafruit AHTX0" BH1750 OneWire DallasTemperature ArduinoJson
arduino-cli compile --fqbn esp32:esp32:esp32 firmware/turgor-esp32
arduino-cli upload  --fqbn esp32:esp32:esp32 -p COM3 firmware/turgor-esp32
```

Battery mode (read, send, sleep 5 minutes): add `--build-property "build.extra_flags=-DTURGOR_DEEP_SLEEP=1"`.

## First run

1. Power the kit. It opens a Wi-Fi network called **Turgor-Setup**. Join it from your phone; the
   setup page opens by itself (if not, open `http://192.168.4.1`).
2. Tap your home Wi-Fi in the list (2.4 GHz; the ESP32 can't use 5 GHz) and type its password.
   **App URL** is already filled in (`https://turgor-theta.vercel.app`); paste the **Device token**
   from the app's Sensor kit page.
3. The kit connects to your Wi-Fi and saves the settings only if the password worked. If it didn't,
   reopen the page: it shows the reason (wrong password, network not found, 5 GHz network).
   The first reading shows up in under a minute.

The setup network stays open for 5 minutes. To change the settings later, unplug and re-plug the kit, then press **BOOT** while the LED blinks fast (the first 3 seconds). Your Wi-Fi is already saved, so you can leave the network name empty and only edit the URL or token. Don't hold BOOT *while* plugging in: that puts the ESP32 into flashing mode.

If Wi-Fi drops, the kit reconnects by itself and keeps up to 60 readings in memory until it is back online. Open the Serial Monitor at 115200 baud to see why a connection failed.

## Calibration

Each probe reads differently, so the app stores a dry and a wet value per device.

1. Hold **BOOT** for 3 seconds while the kit is running. The LED blinks: for the next 2 minutes it
   sends the raw moisture value every 2 seconds.
2. In the app's calibration wizard, hold the probe in dry air and save the value (0%), then stand it
   in a glass of water up to the line and save again (100%).

## Notes

- Readings taken while offline (up to 60) wait in RTC memory and are sent as one batch when Wi-Fi
  returns. The server ignores any it already has, so a retry never doubles a reading.
- HTTPS: paste your host's root certificate into `ROOT_CA` to verify the server. While it is empty
  the connection is encrypted but the server is not verified.
- The kit sends UTC; the app shows Indian time.
