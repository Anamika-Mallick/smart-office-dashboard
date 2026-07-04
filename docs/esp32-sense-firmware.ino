// ESP32 — one-room device sense + LCD readout (Office Power Monitor concept)
//
// Concept / simulation firmware for the representative one-room circuit in
// docs/circuit-schematic.md. In the Wokwi simulation:
//   - 5 slide switches stand in for the opto-isolated ON/OFF sense lines
//     (active-low: switch to GND = device ON), on GPIO 32/33/25/26/27.
//   - a potentiometer stands in for the SCT-013 current transformer on GPIO34.
//   - a 16x2 I2C LCD shows the room's live wattage; the same JSON is also
//     printed to Serial (this is what real hardware would POST to the backend).
//
// Live simulation: https://wokwi.com/projects/468585522535987201
// Requires the "LiquidCrystal I2C" library (Frank de Brabander).

#include <LiquidCrystal_I2C.h>

const char* ROOM = "Work Room 1";
const int   SENSE_PINS[5] = {32, 33, 25, 26, 27};
const char* NAMES[5]      = {"Fan 1", "Fan 2", "Light 1", "Light 2", "Light 3"};
const int   WATTS[5]      = {60, 60, 15, 15, 15};
const int   CT_PIN  = 34;   // ADC1 — current-transformer stand-in
const int   LED_PIN = 2;    // onboard heartbeat LED

LiquidCrystal_I2C lcd(0x27, 16, 2);   // 16x2 I2C LCD at address 0x27

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 5; i++) pinMode(SENSE_PINS[i], INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  lcd.init();
  lcd.backlight();
}

void loop() {
  int roomWatts = 0, onCount = 0;
  String json = "{\"room\":\"" + String(ROOM) + "\",\"devices\":[";
  for (int i = 0; i < 5; i++) {
    bool on = digitalRead(SENSE_PINS[i]) == LOW;   // active-low: switch to GND = ON
    if (on) { roomWatts += WATTS[i]; onCount++; }
    json += "{\"name\":\"" + String(NAMES[i]) + "\",\"on\":";
    json += on ? "true" : "false";
    json += ",\"watts\":" + String(on ? WATTS[i] : 0) + "}";
    if (i < 4) json += ",";
  }
  float amps = analogRead(CT_PIN) / 4095.0 * 15.0;   // CT stand-in: 0..15 A
  json += "],\"ratedWatts\":" + String(roomWatts);
  json += ",\"measuredAmps\":" + String(amps, 2) + "}";
  Serial.println(json);            // Real hardware would POST this to the backend

  // LCD readout
  lcd.setCursor(0, 0);
  lcd.print(ROOM);
  lcd.print("     ");
  lcd.setCursor(0, 1);
  lcd.print("Pwr:");
  lcd.print(roomWatts);
  lcd.print("W On:");
  lcd.print(onCount);
  lcd.print("   ");

  digitalWrite(LED_PIN, HIGH); delay(50);
  digitalWrite(LED_PIN, LOW);  delay(950);
}
