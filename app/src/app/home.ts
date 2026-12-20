import { Component, OnDestroy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonMenuButton, IonTitle, IonToolbar }
  from '@ionic/angular/standalone';
import { Alerts } from './alerts';
import { Api, LABELS, Unit } from './api';
import { SIGNATURE, Store } from './store';

@Component({
  imports: [RouterLink, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonMenuButton, IonTitle, IonToolbar],
  styles: `
    a.card { display: block; text-decoration: none; color: inherit; }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .bpm { font-size: 34px; font-weight: 700; color: #102a43; }
    .bpm small { font-size: 14px; color: #7a8896; }
    .who { display: flex; align-items: center; gap: 12px; }
    .who img { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; }
  `,
  template: `
    <ion-header class="ion-no-border"><ion-toolbar>
      <ion-buttons slot="start"><ion-menu-button /></ion-buttons>
      <ion-title>{{ store.me()?.role === 'doctor' ? 'Mes patients' : 'Mes appareils' }}</ion-title>
    </ion-toolbar></ion-header>
    <ion-content>
      <div class="page">
        @if (error()) { <div class="card"><p>{{ error() }}</p></div> }
        @for (u of units(); track u.id) {
          <a class="card" [routerLink]="['/appareil', u.id]">
            <div class="top">
              <div class="who">
                @if (u.photo) { <img [src]="u.photo" alt="" /> }
                <h2>{{ u.patient ?? u.code }}</h2>
              </div>
              @if (u.patient) {
                <span class="pill" [class.ok]="u.online && u.state === 'normal'" [class.bad]="u.online && u.state !== 'normal'">
                  {{ u.online ? labels[u.state!] : 'Hors ligne' }}
                </span>
              } @else { <span class="pill">Libre</span> }
            </div>
            <p>{{ u.code }}@if (u.lastType) { · dernière anomalie : {{ labels[u.lastType] }} }</p>
            @if (u.unread && store.me()?.role === 'nurse') { <span class="pill bad">{{ u.unread }} note(s) à lire</span> }
            @if (!u.patient) { <ion-button expand="block">Associer cet appareil</ion-button> }
            @if (u.online) { <div class="bpm">{{ u.bpm }} <small>bpm</small></div> }
          </a>
        } @empty {
          @if (loaded()) {
            <div class="card empty"><ion-icon name="heart-outline" /><p>Aucun patient à suivre.</p></div>
          }
        }
        <div class="signature">{{ signature }}</div>
      </div>
    </ion-content>`,
})
export class HomePage implements OnDestroy {
  private api = inject(Api);
  private alerts = inject(Alerts);
  private timer?: ReturnType<typeof setInterval>;
  store = inject(Store);
  labels = LABELS;
  signature = SIGNATURE;
  units = signal<Unit[]>([]);
  loaded = signal(false);
  error = signal('');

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
      this.units.set(await this.api.call<Unit[]>('/units'));
      this.loaded.set(true);
      this.error.set('');
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
