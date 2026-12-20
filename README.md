# ECG monitor: ESP32 + AD8232 with on-device AI

## Folders

| Folder | Content | State |
|---|---|---|
| `ai/` | Model training (`train.py`) and trained models (`model/`) | First model ready |
| `data/` | MIT-BIH recordings (public, not part of our code) | Downloaded |
| `firmware/` | Code to flash on the ESP32 WROOM-32 | Empty |
| `simulation/` | Wokwi circuit and virtual AD8232 | Empty |
| `app/` | Ionic + Angular mobile app | Being built |
| `server/` | API, database, ESP32 simulator | Tested locally |

## Progress

- [x] Create the folders
- [x] Download the ECG recordings
- [x] Train a first model
- [x] Try to improve the model (four timing clues: no real gain)
- [ ] Firmware
- [ ] Wokwi simulation
- [x] API and database, tested locally (not yet on Render + Neon)
- [ ] Mobile app (screens written, build not yet checked)

## Current model (compressed, tested on 22 unseen patients)

Sensitivity 65.1 %, specificity 96.8 %, precision 71.7 %, size 17 KB.

## Run it on your computer

1. Server: `cd server`, then `npm start`
2. App: `cd app`, then `npm start`, and open http://localhost:4200
3. In the app: create an account, open "Configurer mon appareil", press "Créer la clé"
4. Fake device: `cd server`, then `npm run simulate -- <key>`

## What the firmware must do (Wi-Fi setup)

- With no saved Wi-Fi, open the hotspot `ECG-Setup` at 192.168.4.1 and allow cross-origin requests
- `GET /scan` returns a JSON list of network names
- `POST /config` receives `{ssid, password, key, api}`, saves them and restarts
- Then `POST {api}/ingest` with header `Authorization: Bearer <key>` and body `{bpm, state, ecg, event}`
