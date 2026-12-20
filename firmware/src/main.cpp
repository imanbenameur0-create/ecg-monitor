#include <Arduino.h>
#include <Adafruit_ILI9341.h>
#include "pins.h"
#include "model.h"
#include "abnormal_beats.h"
#include "net.h"

Adafruit_ILI9341 tft(TFT_CS, TFT_DC, TFT_RST);

#define FS 360
#define RING 2048            // filtered samples kept (power of two)

static float ring[RING];
static uint32_t n;           // number of the current sample
static float z[2][2];        // filter memory
static float offset, baseline;
static bool started;

// Beat detection
static float amps[8];
static int ampCount;
static float candidate;
static uint32_t candidateAt, searching, lastPeak;
static float slope, lastSlope, previousY;
// Rhythm
static float rr[101];
static int rrCount;
static float pending[FEATURES];
static uint32_t pendingPeak;
static bool pendingReady;
// Test injection
static int testLevel;        // 0..100 from the potentiometer
static uint32_t injectAt;
static int injectPos = -1, injectBeat;
// Display
static int column;
static uint32_t abnormalUntil, abnormalTotal;
static int bpm;
static bool alert;            // an abnormality not yet reported to the server
// The model takes tens of milliseconds, so it runs on the other core and sampling never stops.
static float input[WINDOW + FEATURES];
static volatile bool busy, ready;
static float probability;
static uint32_t duration;
static TaskHandle_t worker;

static void inferenceTask(void *) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    uint32_t t0 = micros();
    probability = classify(input);
    duration = micros() - t0;
    ready = true;
  }
}

static float filterSample(float x) {
  for (int s = 0; s < 2; s++) {
    const float *c = SOS + 5 * s;
    float y = c[0] * x + z[s][0];
    z[s][0] = c[1] * x - c[3] * y + z[s][1];
    z[s][1] = c[2] * x - c[4] * y;
    x = y;
  }
  return x;
}

static void resetRhythm() {
  ampCount = rrCount = 0;
  lastPeak = searching = 0;
  pendingReady = false;
  injectAt = 0;
  injectPos = -1;
  bpm = 0;
}

static float threshold() {
  if (!ampCount) return 0.3f;
  float sorted[8];
  int count = min(ampCount, 8);
  memcpy(sorted, amps, count * sizeof(float));
  std::sort(sorted, sorted + count);
  return 0.45f * sorted[count / 2];
}

// Replaces a stretch of the signal with a real abnormal beat, only when the potentiometer is turned.
static float inject(float mv) {
  if (injectAt && n >= injectAt) {
    injectAt = 0;
    injectPos = 0;
    injectBeat = random(ABNORMAL_COUNT);
    Serial.println("test: abnormal beat injected");
  }
  if (injectPos < 0) return mv;
  int edge = min(injectPos, BEAT_LEN - 1 - injectPos);
  float fade = edge < 15 ? edge / 15.0f : 1.0f;
  float out = mv * (1 - fade) + (baseline + ABNORMAL_BEATS[injectBeat * BEAT_LEN + injectPos]) * fade;
  if (++injectPos >= BEAT_LEN) injectPos = -1;
  return out;
}

static float mean(const float *values, int count) {
  float sum = 0;
  for (int i = 0; i < count; i++) sum += values[i];
  return sum / count;
}

static void onPeak(uint32_t at, float amplitude) {
  amps[ampCount++ % 8] = amplitude;
  if (ampCount > 800) ampCount = 8;
  if (lastPeak) {
    float interval = at - lastPeak;
    if (rrCount == 101) { memmove(rr, rr + 1, 100 * sizeof(float)); rrCount = 100; }
    rr[rrCount++] = interval;
    int recent = min(rrCount, 8);
    bpm = (int)(60.0f * FS / mean(rr + rrCount - recent, recent) + 0.5f);

    // The previous beat can now be described: interval before (i-1) and after (i).
    int i = rrCount - 1;
    if (i >= 1) {
      float average = mean(rr + i - min(i, 8), min(i, 8));
      float longAverage = mean(rr + i - min(i, 100), min(i, 100));
      float clues[FEATURES] = {rr[i - 1] / average, rr[i] / average, rr[i - 1] / longAverage, rr[i - 1] / rr[i]};
      for (int f = 0; f < FEATURES; f++) pending[f] = constrain(clues[f], 0.0f, 2.0f) - 1;
      pendingPeak = lastPeak;
      pendingReady = true;
    }
    // Test mode: sometimes bring the next beat early and abnormal.
    if (testLevel > 5 && injectPos < 0 && !injectAt && rrCount > 4 && (int)random(200) < testLevel) {
      int32_t start = (int32_t)at + (int32_t)(0.65f * interval) - BEAT_PRE;
      injectAt = max((int32_t)n + 1, start);
    }
  }
  lastPeak = at;
}

static void showStatus() {
  const char *text = "Rythme normal";
  uint16_t color = ILI9341_GREEN;
  if (n < abnormalUntil) { text = "BATTEMENT ANORMAL"; color = ILI9341_RED; }
  else if (bpm > 100) { text = "Rythme trop rapide"; color = ILI9341_ORANGE; }
  else if (bpm && bpm < 50) { text = "Rythme trop lent"; color = ILI9341_ORANGE; }
  else if (!bpm) { text = "Analyse..."; color = ILI9341_WHITE; }

  tft.setTextSize(3);
  tft.setTextColor(ILI9341_WHITE, ILI9341_BLACK);
  tft.setCursor(8, 8);
  tft.printf("%3d bpm ", bpm);
  tft.setTextSize(2);
  tft.setTextColor(ILI9341_YELLOW, ILI9341_BLACK);
  tft.setCursor(230, 12);
  tft.print(testLevel > 5 ? "TEST" : "    ");
  tft.setTextColor(color, ILI9341_BLACK);
  tft.setCursor(8, 44);
  tft.printf("%-22s", text);
  tft.setTextSize(1);
  tft.setTextColor(ILI9341_WHITE, ILI9341_BLACK);
  tft.setCursor(8, 228);
  tft.printf("Anomalies: %u   Iman Ben Ameur", abnormalTotal);
}

static void classifyPending() {
  pendingReady = false;
  if (busy) return;
  float *x = input;
  float sum = 0, largest = 0;
  for (int j = 0; j < WINDOW; j++) { x[j] = ring[(pendingPeak - 120 + 2 * j) % RING]; sum += x[j]; }
  for (int j = 0; j < WINDOW; j++) { x[j] -= sum / WINDOW; largest = fmaxf(largest, fabsf(x[j])); }
  for (int j = 0; j < WINDOW; j++) x[j] /= largest + 1e-6f;
  memcpy(x + WINDOW, pending, sizeof(pending));
  busy = true;
  xTaskNotifyGive(worker);
}

static void takeResult() {
  float p = probability;
  ready = busy = false;
  if (p >= 0.7f) { abnormalUntil = n + 2 * FS; abnormalTotal++; alert = true; }
  Serial.printf("bpm=%d p=%.2f %s%s (%u us)\n", bpm, p, p >= 0.7f ? "ABNORMAL" : "normal",
                testLevel > 5 ? " [test]" : "", (unsigned)duration);
  showStatus();
}

static void process() {
  if (digitalRead(ECG_LO_PLUS) || digitalRead(ECG_LO_MINUS)) {
    static bool shown;
    if (started || !shown) {
      shown = true;
      tft.setTextSize(2);
      tft.setTextColor(ILI9341_ORANGE, ILI9341_BLACK);
      tft.setCursor(8, 44);
      tft.printf("%-22s", "Electrode debranchee");
      Serial.println("electrode off");
    }
    started = false;
    resetRhythm();
    return;
  }
  float mv = (analogRead(ECG_OUT) * 3.3f / 4095 - 1.5f) / 0.6f;
  if (!started) {
    started = true;
    offset = baseline = mv;
    memset(z, 0, sizeof(z));
    showStatus();
  }
  baseline += (mv - baseline) * 0.002f;
  float y = filterSample(inject(mv) - offset);
  ring[n % RING] = y;

  // A peak is the largest value shortly after the signal crosses the threshold.
  float level = fabsf(y);
  float step = fabsf(y - previousY);
  previousY = y;
  if (searching) {
    slope = fmaxf(slope, step);
    if (level > candidate) { candidate = level; candidateAt = n; }
    if (--searching == 0) {
      // A large, slow wave soon after a beat is that beat's T wave, not a new beat.
      bool tWave = lastPeak && candidateAt - lastPeak < FS * 45 / 100 && slope < 0.5f * lastSlope;
      if (!tWave) { lastSlope = slope; onPeak(candidateAt, candidate); }
    }
  } else if (n > FS && level > threshold() && (!lastPeak || n - lastPeak > FS / 4)) {
    searching = 25;
    slope = step;
    candidate = level;
    candidateAt = n;
  }
  if (lastPeak && n - lastPeak > 3 * FS) { ampCount = 0; lastPeak = 0; rrCount = 0; bpm = 0; showStatus(); }

  if (pendingReady && n >= pendingPeak + 200) classifyPending();
  if (ready) takeResult();
  if (abnormalUntil && n == abnormalUntil) showStatus();

  if (n % 3 == 0) {          // 120 columns per second
    static int previous = 140;
    int py = constrain(140 - (int)(y * 55), 68, 220);
    tft.fillRect(column, 66, 6, 158, ILI9341_BLACK);
    if (column) tft.drawLine(column - 1, previous, column, py, ILI9341_GREEN);
    previous = py;
    column = (column + 1) % 320;
  }
  n++;
}

// Twice a second: the piece of signal recorded since the last message.
static void report() {
  static uint32_t last, sent;
  static const char *previous = "normal";
  bool off = digitalRead(ECG_LO_PLUS) || digitalRead(ECG_LO_MINUS);
  const char *state = off ? "leads_off" : n < abnormalUntil ? "abnormal_beat"
                    : bpm > 100 ? "tachycardia" : bpm && bpm < 50 ? "bradycardia" : "normal";
  if (state != previous && (!strcmp(state, "tachycardia") || !strcmp(state, "bradycardia"))) alert = true;
  previous = state;
  if (eventLost) { eventLost = false; alert = true; }
  if (sending || millis() - last < 500) return;
  last = millis();
  bool event = alert && !off && strcmp(state, "normal");
  alert = false;
  outgoing.bpm = constrain(bpm, 0, 300);
  outgoing.state = state;
  outgoing.event = event;
  if (off) sent = n;
  if (n - sent > 4 * CURVE) sent = n - 4 * CURVE;     // too far behind: drop the oldest
  outgoing.count = (n - sent) / 4;                    // one sample in four: 90 per second
  for (int i = 0; i < outgoing.count; i++, sent += 4) outgoing.ecg[i] = ring[sent % RING];
  sending = true;
  xTaskNotifyGive(sender);
}

void setup() {
  Serial.begin(115200);
  pinMode(ECG_LO_PLUS, INPUT);
  pinMode(ECG_LO_MINUS, INPUT);
  tft.begin(40000000);
  tft.setRotation(1);
  tft.fillScreen(ILI9341_BLACK);
  // Self-test: the C network must give the same answers as the model on the computer.
  for (int i = 0; i < 2; i++)
    Serial.printf("self-test %d: esp32=%.4f computer=%.4f\n", i,
                  classify(SELFTEST_X + i * (WINDOW + FEATURES)), SELFTEST_P[i]);
  xTaskCreatePinnedToCore(inferenceTask, "model", 8192, nullptr, 1, &worker, 0);
  startNetwork();
  Serial.printf("free memory: %u bytes\n", ESP.getFreeHeap());
}

void loop() {
  static uint32_t next = micros();
  if ((int32_t)(micros() - next) < 0) return;
  next += 1000000 / FS;
  if (n % 90 == 0) testLevel = analogRead(TEST_POT) * 100 / 4095;
  process();
  report();
}
