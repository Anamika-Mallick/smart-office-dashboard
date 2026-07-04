/*
 * WattsUp — room sensor node (one ESP32 per room)
 * ------------------------------------------------
 * Senses the ON/OFF state of 2 fans + 4 lights and (optionally) room
 * current draw, then emits JSON telemetry. In this Wokwi simulation the
 * "devices" are slide switches and the current sensor is a potentiometer;
 * on real hardware the same GPIOs read PC817 optocoupler modules tapped
 * on each device's switched line, and GPIO34 reads an SCT-013/ACS712
 * current-sensor module (see docs/hardware.md for the full wiring and
 * safety reasoning).
 *
 * Output (Serial @115200), one JSON line on any change and every 2 s:
 *   {"room":"wr1","devices":[{"id":"wr1-fan-1","on":1},...],"amps":0.42}
 *
 * The commented postTelemetry() block shows exactly how this node would
 * feed the same backend the simulator feeds today — the backend's data
 * shape was designed so real nodes can replace the simulator 1:1.
 */

// #include <WiFi.h>        // ── uncomment for real deployment ──
// #include <HTTPClient.h>

const char* ROOM_ID = "wr1";

struct Device {
  const char* id;
  uint8_t pin;
  int state;        // debounced, -1 = unknown
  int lastRead;
  unsigned long lastFlip;
};

// GPIO choice: 32/33/25/26/27/14 are input-capable and NOT boot-strap
// pins (12/0/2/15 avoided), so wiring can stay connected during flashing.
Device devices[] = {
  { "wr1-fan-1",   32, -1, -1, 0 },
  { "wr1-fan-2",   33, -1, -1, 0 },
  { "wr1-light-1", 25, -1, -1, 0 },
  { "wr1-light-2", 26, -1, -1, 0 },
  { "wr1-light-3", 27, -1, -1, 0 },
  { "wr1-light-4", 14, -1, -1, 0 },
};
const int N = sizeof(devices) / sizeof(devices[0]);

const int CURRENT_PIN = 34;              // input-only ADC1 pin
const unsigned long DEBOUNCE_MS = 60;    // > a few 50 Hz half-cycles, so
                                         // opto ripple can't chatter
const unsigned long HEARTBEAT_MS = 2000;

unsigned long lastHeartbeat = 0;
bool dirty = false;

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < N; i++) {
    // PULLDOWN: an unconnected/failed opto reads a definite OFF, never floats
    pinMode(devices[i].pin, INPUT_PULLDOWN);
  }
  Serial.println(F("# WattsUp node up — sensing 2 fans + 4 lights"));
}

void loop() {
  unsigned long now = millis();

  // ── debounced state sensing ──────────────────────────────────────
  for (int i = 0; i < N; i++) {
    int raw = digitalRead(devices[i].pin);
    if (raw != devices[i].lastRead) {          // edge → restart window
      devices[i].lastRead = raw;
      devices[i].lastFlip = now;
    } else if (now - devices[i].lastFlip >= DEBOUNCE_MS && raw != devices[i].state) {
      devices[i].state = raw;                  // stable → accept
      dirty = true;
    }
  }

  // ── report on change, plus a 2 s heartbeat ───────────────────────
  if (dirty || now - lastHeartbeat >= HEARTBEAT_MS) {
    emitTelemetry();
    dirty = false;
    lastHeartbeat = now;
  }

  delay(10);
}

float readAmps() {
  // Wokwi: potentiometer 0–4095 stands in for the sensor module's
  // 0–3.3 V output. Real SCT-013(+burden)/ACS712 boards land in the
  // same ADC range; only this mapping constant changes per sensor.
  int adc = analogRead(CURRENT_PIN);
  return (adc / 4095.0f) * 10.0f;  // pretend full-scale = 10 A
}

void emitTelemetry() {
  Serial.print(F("{\"room\":\""));
  Serial.print(ROOM_ID);
  Serial.print(F("\",\"devices\":["));
  for (int i = 0; i < N; i++) {
    Serial.print(F("{\"id\":\""));
    Serial.print(devices[i].id);
    Serial.print(F("\",\"on\":"));
    Serial.print(devices[i].state == 1 ? 1 : 0);
    Serial.print('}');
    if (i < N - 1) Serial.print(',');
  }
  Serial.print(F("],\"amps\":"));
  Serial.print(readAmps(), 2);
  Serial.println('}');

  // postTelemetry();  // ── real deployment: push to the shared backend
}

/*
void postTelemetry() {
  // Same backend, same shape — the simulator is a drop-in stand-in for
  // this call. (Endpoint would be added as POST /api/ingest.)
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  http.begin("http://<backend-host>:3000/api/ingest");
  http.addHeader("Content-Type", "application/json");
  // ...build the same JSON as emitTelemetry() into a String, then:
  // http.POST(payload);
  http.end();
}
*/
