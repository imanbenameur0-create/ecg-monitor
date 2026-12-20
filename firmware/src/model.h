#pragma once
// The trained network written out in C: 3 convolution layers and 2 dense layers.
#include <math.h>
#include <string.h>
#include "model_data.h"

#define WINDOW 160
#define FEATURES 4

// Convolution (same padding) + ReLU + max pooling. Data is stored as [time][channel].
static void convPool(const float *in, int length, int inCh, const float *w, const float *b,
                     int size, int outCh, int pool, float *out) {
  static float tmp[WINDOW * 8];
  for (int t = 0; t < length; t++)
    for (int o = 0; o < outCh; o++) {
      float sum = b[o];
      for (int k = 0; k < size; k++) {
        int s = t + k - (size - 1) / 2;
        if (s < 0 || s >= length) continue;
        for (int c = 0; c < inCh; c++) sum += in[s * inCh + c] * w[(k * inCh + c) * outCh + o];
      }
      tmp[t * outCh + o] = sum > 0 ? sum : 0;
    }
  for (int t = 0; t < length / pool; t++)
    for (int o = 0; o < outCh; o++) {
      float best = 0;
      for (int k = 0; k < pool; k++) best = fmaxf(best, tmp[(t * pool + k) * outCh + o]);
      out[t * outCh + o] = best;
    }
}

// x = 160 signal samples followed by 4 rhythm clues. Returns the probability of an abnormal beat.
static float classify(const float *x) {
  static float a[40 * 8], b[20 * 16], c[10 * 16 + FEATURES];
  convPool(x, WINDOW, 1, C1W, C1B, 7, 8, 4, a);
  convPool(a, 40, 8, C2W, C2B, 5, 16, 2, b);
  convPool(b, 20, 16, C3W, C3B, 3, 16, 2, c);
  memcpy(c + 160, x + WINDOW, FEATURES * sizeof(float));
  float out = D2B[0];
  for (int h = 0; h < 16; h++) {
    float sum = D1B[h];
    for (int i = 0; i < 164; i++) sum += c[i] * D1W[i * 16 + h];
    if (sum > 0) out += sum * D2W[h];
  }
  return 1.0f / (1.0f + expf(-out));
}
