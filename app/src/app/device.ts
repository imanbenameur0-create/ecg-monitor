import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonSelect,
  IonSelectOption, IonText, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { API_URL, Api } from './api';

// Address of the ESP32 on its own hotspot.
const ESP = 'http://192.168.4.1';

@Component({
  imports: [FormsModule, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem,
    IonSelect, IonSelectOption, IonText, IonTitle, IonToolbar],
  template: `
    <ion-header><ion-toolbar>
      <ion-buttons slot="start"><ion-back-button defaultHref="/" /></ion-buttons>
      <ion-title>Mon appareil</ion-title>
    </ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <h2>1. Lier l'appareil à mon compte</h2>
      <p>À faire avec Internet. Une nouvelle clé remplace l'ancienne.</p>
      <ion-button expand="block" (click)="link()">Créer la clé</ion-button>
      @if (key()) {
        <p style="user-select:all;word-break:break-all">{{ key() }}</p>

        <h2>2. Se connecter à l'appareil</h2>
        <p>Dans les réglages Wi-Fi du téléphone, choisissez le réseau <b>ECG-Setup</b>, puis revenez ici.</p>
        <ion-button expand="block" (click)="scan()">Chercher les réseaux</ion-button>

        @if (networks().length) {
          <h2>3. Choisir le Wi-Fi</h2>
          <ion-item><ion-select label="Réseau" [(ngModel)]="ssid">
            @for (n of networks(); track n) { <ion-select-option [value]="n">{{ n }}</ion-select-option> }
          </ion-select></ion-item>
          <ion-item><ion-input label="Mot de passe Wi-Fi" labelPlacement="stacked" type="password"
            [(ngModel)]="password" /></ion-item>
          <ion-button expand="block" [disabled]="!ssid" (click)="send()">Envoyer à l'appareil</ion-button>
        }
      }
      @if (message()) { <ion-text color="primary"><p>{{ message() }}</p></ion-text> }
    </ion-content>`,
})
export class DevicePage {
  private api = inject(Api);
  key = signal('');
  networks = signal<string[]>([]);
  message = signal('');
  ssid = '';
  password = '';

  link() {
    this.run(async () => {
      this.key.set((await this.api.call<{ token: string }>('/device', 'POST')).token);
    });
  }

  scan() {
    this.run(async () => {
      const res = await fetch(`${ESP}/scan`, { signal: AbortSignal.timeout(15000) });
      this.networks.set(await res.json());
    }, "Appareil introuvable. Êtes-vous connecté à ECG-Setup ?");
  }

  send() {
    this.run(async () => {
      const res = await fetch(`${ESP}/config`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ ssid: this.ssid, password: this.password, key: this.key(), api: API_URL }),
      });
      if (!res.ok) throw new Error();
      this.password = '';
      this.message.set("Envoyé. L'appareil redémarre ; reconnectez le téléphone à Internet.");
    }, "L'envoi a échoué. Réessayez.");
  }

  private async run(action: () => Promise<void>, failure?: string) {
    this.message.set('');
    try {
      await action();
    } catch (e) {
      this.message.set(failure ?? (e as Error).message);
    }
  }
}
