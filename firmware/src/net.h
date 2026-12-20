// Wi-Fi and sending readings. Runs on core 0 so that sampling never waits for the network.
#pragma once
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "secrets.h"

#define CURVE 250                       // most points in one message: 2.8 s at 90 per second

struct Reading {
  int bpm, count;
  const char *state;
  bool event;
  float ecg[CURVE];
};

static Reading outgoing;
static volatile bool sending;           // the network task owns "outgoing" while true
static volatile bool eventLost;         // an alert could not be delivered: send it again
static TaskHandle_t sender;

static void networkTask(void *) {
  static WiFiClientSecure secure;
  static WiFiClient plain;               // only for the simulation relay
  WiFiClient &client = strncmp(API_URL, "https", 5) ? plain : (WiFiClient &)secure;
  static HTTPClient http;
  secure.setInsecure();                 // encrypted, but the server certificate is not checked
  http.setReuse(true);
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    int code = 0;
    if (WiFi.status() == WL_CONNECTED && http.begin(client, API_URL "/ingest")) {
      String body;
      body.reserve(2200);
      body = String("{\"bpm\":") + outgoing.bpm + ",\"state\":\"" + outgoing.state +
             "\",\"event\":" + (outgoing.event ? "true" : "false") + ",\"live\":true,\"ecg\":[";
      for (int i = 0; i < outgoing.count; i++) {
        if (i) body += ',';
        body += String(outgoing.ecg[i], 3);
      }
      body += "]}";
      http.addHeader("Content-Type", "application/json");
      http.addHeader("Authorization", "Bearer " DEVICE_KEY);
      http.setTimeout(20000);           // a sleeping server takes a while to wake up
      code = http.POST(body);
      http.end();
    }
    Serial.printf("server: %s %d\n", outgoing.state, code);
    if (code != 204 && outgoing.event) eventLost = true;
    sending = false;
  }
}

static void startNetwork() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD, WIFI_CHANNEL);
  xTaskCreatePinnedToCore(networkTask, "network", 12288, nullptr, 0, &sender, 0);
}
