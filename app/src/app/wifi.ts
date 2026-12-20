import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonButtons, IonContent, IonHeader, IonInput, IonMenuButton, IonSelect, IonSelectOption,
  IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { SERVER_URL } from './api';
import { SIGNATURE } from './store';

// Address of the ESP32 on its own hotspot.
const ESP = 'http://192.168.4.1';

// Needed once per place: the device's key is already in its firmware.
@Component({
  imports: [FormsModule, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonMenuButton, IonSelect,
    IonSelectOption, IonTitle, IonToolbar],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar>
      <ion-buttons slot="start"><ion-menu-button /></ion-buttons>
      <ion-title>Wi-Fi d'un appareil</ion-title>
    </ion-toolbar></ion-header>
    <ion-content>
      <div class="page">
        @if (message()) { <div class="card"><p>{{ message() }}</p></div> }
        <div class="card">
          <h2>1. Se connecter à l'appareil</h2>
          <p>Dans les réglages Wi-Fi du téléphone, choisissez <b>ECG-Setup</b>, puis revenez ici.</p>
          <ion-button expand="block" (click)="scan()">Chercher les réseaux</ion-button>
        </div>
        @if (networks().length) {
          <div class="card">
            <h2>2. Choisir le Wi-Fi</h2>
            <ion-select class="field" fill="outline" label="Réseau" labelPlacement="floating" [(ngModel)]="ssid">
              @for (n of networks(); track n) { <ion-select-option [value]="n">{{ n }}</ion-select-option> }
            </ion-select>
            <ion-input class="field" fill="outline" label="Mot de passe Wi-Fi" labelPlacement="floating"
              type="password" [(ngModel)]="password" />
            <ion-button expand="block" [disabled]="!ssid" (click)="send()">Envoyer à l'appareil</ion-button>
          </div>
        }
        <div class="signature">{{ signature }}</div>
      </div>
    </ion-content>`,
})
export class WifiPage {
  signature = SIGNATURE;
  networks = signal<string[]>([]);
  message = signal('');
  ssid = '';
  password = '';

  scan() {
    this.run(async () => {
      const res = await fetch(`${ESP}/scan`, { signal: AbortSignal.timeout(15000) });
      this.networks.set(await res.json());
    }, 'Appareil introuvable. Êtes-vous connecté à ECG-Setup ?');
  }

  send() {
    this.run(async () => {
      const res = await fetch(`${ESP}/config`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ ssid: this.ssid, password: this.password, api: SERVER_URL }),
      });
      if (!res.ok) throw new Error();
      this.password = '';
      this.message.set("Envoyé. L'appareil redémarre ; reconnectez le téléphone à Internet.");
    }, "L'envoi a échoué. Réessayez.");
  }

  private async run(action: () => Promise<void>, failure: string) {
    this.message.set('');
    try { await action(); } catch { this.message.set(failure); }
  }
}
