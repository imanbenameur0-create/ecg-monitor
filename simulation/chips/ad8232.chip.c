// Virtual AD8232: plays a real normal heartbeat (MIT-BIH) at the rate of the chosen activity.
#include "wokwi-api.h"
#include "normal_beat.h"

typedef struct {
  pin_t out, lo_plus, lo_minus;
  uint32_t mode, electrodes;
  uint32_t k, rr;           // position in the current beat, and its length, in samples
  uint32_t seed;
} chip_t;

static const float BPM[2] = {70, 90};         // rest, walking

static void sample(void *data) {
  chip_t *chip = data;
  bool connected = attr_read(chip->electrodes) != 0;
  pin_write(chip->lo_plus, connected ? LOW : HIGH);
  pin_write(chip->lo_minus, connected ? LOW : HIGH);

  if (chip->k >= chip->rr) {
    uint32_t mode = attr_read(chip->mode);
    chip->seed = chip->seed * 1103515245 + 12345;
    float jitter = ((int)((chip->seed >> 16) % 7) - 3) / 100.0f;   // +/- 3 %, as a real heart varies
    chip->rr = (uint32_t)(360 * 60 / BPM[mode > 1 ? 1 : mode] * (1 + jitter));
    chip->k = 0;
  }
  float mv = 0;
  uint32_t length = chip->rr < BEAT_LEN ? chip->rr : BEAT_LEN;
  if (chip->k < length) {
    uint32_t edge = chip->k < length - 1 - chip->k ? chip->k : length - 1 - chip->k;
    mv = NORMAL_BEAT[chip->k] * (edge < 15 ? edge / 15.0f : 1.0f);
  }
  chip->k++;
  float volts = 1.5f + 0.6f * mv;
  volts = volts < 0 ? 0 : volts > 3.3f ? 3.3f : volts;
  pin_dac_write(chip->out, connected ? volts : 0);
}

void chip_init(void) {
  static chip_t state;
  chip_t *chip = &state;
  chip->out = pin_init("OUTPUT", ANALOG);
  chip->lo_plus = pin_init("LO+", OUTPUT_LOW);
  chip->lo_minus = pin_init("LO-", OUTPUT_LOW);
  chip->mode = attr_init("mode", 0);
  chip->electrodes = attr_init("electrodes", 1);
  const timer_config_t config = {.callback = sample, .user_data = chip};
  timer_start(timer_init(&config), 2778, true);     // 360 samples per second
}
