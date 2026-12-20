# ECG monitor: ESP32 + AD8232 with on-device AI

## How it works

- Nurses see the devices bound to them, admit a patient (new or known), choose the doctors and discharge.
- Doctors see their patients, live state and history, and write notes the nurse marks as received.
- One server (Render + Neon) serves both the web app and the Android app.

## Folders

`ai/` model training, `firmware/` ESP32 code, `simulation/` Wokwi circuit, `app/` Ionic app (web and Android), `server/` API and database.

## Run on your computer

- Server: `cd server`, `npm run seed`, `npm start`
- App: `cd app`, `npm start`, open http://localhost:4200
- Fake device: `cd server`, `npm run simulate -- <device key>` (keys are in `app/accounts.txt`, not in git)
- After changing the app, `npm run web` in `app/` updates the web version the server serves

## Still to do

The firmware does not yet connect to Wi-Fi or send readings to the server.
