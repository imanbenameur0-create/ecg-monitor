import { Component, OnDestroy, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonMenuButton, IonTitle, IonToolbar }
  from '@ionic/angular/standalone';
import { Alerts } from './alerts';
import { Api, LABELS, Status } from './api';
import { EcgCurve, PersonPicker, SIGNATURE, Store } from './store';

@Component({
  imports: [DatePipe, RouterLink, EcgCurve, PersonPicker, IonButton, IonButtons, IonContent, IonHeader, IonIcon,
    IonMenuButton, IonTitle, IonToolbar],
  styles: `
    .bpm { display: flex; align-items: baseline; gap: 8px; margin: 14px 0; }
    .bpm b { font-size: 68px; line-height: 1; color: #102a43; }
    .bpm span { color: #7a8896; font-weight: 600; }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  `,
  template: `
    <ion-header class="ion-no-border"><ion-toolbar>
      <ion-buttons slot="start"><ion-menu-button /></ion-buttons>
      <ion-title>Accueil</ion-title>
    </ion-toolbar></ion-header>
    <ion-content>
      <div class="page">
        <person-picker />
        @if (offline()) { <div class="card"><p>Connexion au serveur en cours…</p></div> }

        @if (current()?.status; as s) {
          <div class="card">
            <div class="top">
              <h2>Fréquence cardiaque</h2>
              <span class="pill" [class.ok]="s.online && s.state === 'normal'"
                [class.bad]="s.online && s.state !== 'normal'">
                <ion-icon [name]="s.state === 'normal' ? 'checkmark-circle-outline' : 'pulse-outline'" />
                {{ s.online ? labels[s.state] : 'Hors ligne' }}
              </span>
            </div>
            <div class="bpm"><b>{{ s.bpm }}</b><span>bpm</span></div>
            <ecg-curve [data]="s.ecg" />
            <p>Dernière mesure : {{ s.at | date: 'dd/MM à HH:mm:ss' }}</p>
          </div>

          @if (current()?.lastEvent; as e) {
            <div class="card">
              <h2>Dernière anomalie</h2>
              <p>{{ labels[e.type] }} · {{ e.bpm }} bpm · {{ e.at | date: 'dd/MM à HH:mm' }}</p>
              <ion-button expand="block" fill="outline" routerLink="/historique" routerDirection="root">
                Voir l'historique
              </ion-button>
            </div>
          }
        } @else if (current()) {
          <div class="card empty">
            <ion-icon name="heart-outline" />
            <p>Aucune mesure pour le moment.</p>
            <ion-button routerLink="/appareil" routerDirection="root">Configurer mon appareil</ion-button>
          </div>
        }
        <div class="signature">{{ signature }}</div>
      </div>
    </ion-content>`,
})
export class HomePage implements OnDestroy {
  private api = inject(Api);
  private alerts = inject(Alerts);
  private store = inject(Store);
  private timer?: ReturnType<typeof setInterval>;
  private shown = 0;
  labels = LABELS;
  signature = SIGNATURE;
  current = signal<Status | null>(null);
  offline = signal(false);

  async ionViewWillEnter() {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.refresh(), 3000);
    await this.refresh();
    await this.alerts.start();
  }

  ionViewWillLeave() { clearInterval(this.timer); }
  ngOnDestroy() { clearInterval(this.timer); }

  async refresh() {
    try {
      if (!this.store.me()) await this.store.load();
      const id = this.store.selected();
      if (id !== this.shown) { this.shown = id; this.current.set(null); }
      const status = await this.api.call<Status>(`/patients/${id}/status`);
      if (id === this.store.selected()) this.current.set(status);
      this.offline.set(false);
    } catch {
      this.offline.set(!!this.api.token);
    }
  }
}
