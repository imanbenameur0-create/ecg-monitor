import { Component, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonMenuButton, IonRefresher,
  IonRefresherContent, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { Api, EcgEvent, LABELS } from './api';
import { EcgCurve, PersonPicker, SIGNATURE, Store } from './store';

@Component({
  imports: [DatePipe, EcgCurve, PersonPicker, IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel,
    IonMenuButton, IonRefresher, IonRefresherContent, IonTitle, IonToolbar],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar>
      <ion-buttons slot="start"><ion-menu-button /></ion-buttons>
      <ion-title>Historique</ion-title>
    </ion-toolbar></ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="load().finally($any($event).target.complete())">
        <ion-refresher-content />
      </ion-refresher>
      <div class="page">
        <person-picker />
        @if (error()) { <div class="card"><p>{{ error() }}</p></div> }
        @if (events().length) {
          <div class="list">
            @for (e of events(); track e.id) {
              <ion-item button [detail]="false" (click)="open.set(open() === e.id ? 0 : e.id)">
                <ion-icon slot="start" name="pulse-outline" color="danger" />
                <ion-label class="ion-text-wrap">
                  <h2>{{ labels[e.type] }}</h2>
                  <p>{{ e.at | date: 'dd/MM/yyyy à HH:mm:ss' }} · {{ e.bpm }} bpm</p>
                </ion-label>
              </ion-item>
              @if (open() === e.id) { <div style="padding:10px 16px"><ecg-curve [data]="e.ecg" /></div> }
            }
          </div>
        } @else if (!error()) {
          <div class="card empty"><ion-icon name="checkmark-circle-outline" /><p>Aucune anomalie enregistrée.</p></div>
        }
        <div class="signature">{{ signature }}</div>
      </div>
    </ion-content>`,
})
export class HistoryPage {
  private api = inject(Api);
  private store = inject(Store);
  labels = LABELS;
  signature = SIGNATURE;
  events = signal<EcgEvent[]>([]);
  error = signal('');
  open = signal(0);

  constructor() {
    // Reloads when another person is picked.
    effect(() => { if (this.store.selected()) this.load(); });
  }

  ionViewWillEnter() { this.store.load().then(() => this.load()).catch((e) => this.error.set(e.message)); }

  async load() {
    const id = this.store.selected();
    if (!id) return;
    try {
      const events = await this.api.call<EcgEvent[]>(`/patients/${id}/events`);
      if (id === this.store.selected()) this.events.set(events);
      this.error.set('');
    } catch (e) {
      this.events.set([]);
      this.error.set((e as Error).message);
    }
  }
}
