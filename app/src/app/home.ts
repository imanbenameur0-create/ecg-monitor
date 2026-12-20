import { Component, Input, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { IonBadge, IonButton, IonButtons, IonCard, IonCardContent, IonContent, IonHeader, IonItem, IonLabel,
  IonList, IonListHeader, IonSelect, IonSelectOption, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { Alerts } from './alerts';
import { Api, EcgEvent, LABELS, Me, Person, Status } from './api';

@Component({
  selector: 'ecg-curve',
  template: `<svg viewBox="0 0 250 100" preserveAspectRatio="none" style="width:100%;height:110px">
    <polyline [attr.points]="points" fill="none" stroke="var(--ion-color-danger)" stroke-width="1" />
  </svg>`,
})
export class EcgCurve {
  points = '';
  @Input() set data(values: number[]) {
    const min = Math.min(...values), range = Math.max(...values) - min || 1;
    this.points = values.map((v, i) =>
      `${(i * 250) / Math.max(values.length - 1, 1)},${95 - (90 * (v - min)) / range}`).join(' ');
  }
}

@Component({
  imports: [DatePipe, RouterLink, EcgCurve, IonBadge, IonButton, IonButtons, IonCard, IonCardContent, IonContent,
    IonHeader, IonItem, IonLabel, IonList, IonListHeader, IonSelect, IonSelectOption, IonTitle, IonToolbar],
  template: `
    <ion-header><ion-toolbar>
      <ion-title>Suivi ECG</ion-title>
      <ion-buttons slot="end"><ion-button (click)="logout()">Quitter</ion-button></ion-buttons>
    </ion-toolbar></ion-header>
    <ion-content>
      @if (people().length > 1) {
        <ion-item>
          <ion-select label="Personne suivie" [value]="selected()" (ionChange)="select($event.detail.value)">
            @for (p of people(); track p.id) { <ion-select-option [value]="p.id">{{ p.name }}</ion-select-option> }
          </ion-select>
        </ion-item>
      }
      <ion-card><ion-card-content>
        @if (current()?.status; as s) {
          <h1 style="font-size:48px">{{ s.bpm }} <small>bpm</small></h1>
          <ion-badge [color]="!s.online ? 'medium' : s.state === 'normal' ? 'success' : 'danger'">
            {{ s.online ? labels[s.state] : 'Appareil hors ligne' }}
          </ion-badge>
          <ecg-curve [data]="s.ecg" />
          <p>Dernière mesure : {{ s.at | date: 'dd/MM HH:mm:ss' }}</p>
        } @else {
          <p>Aucune mesure pour le moment.</p>
        }
      </ion-card-content></ion-card>

      <ion-button expand="block" routerLink="/appareil">Configurer mon appareil</ion-button>
      <ion-button expand="block" fill="outline" routerLink="/famille">Ma famille</ion-button>

      <ion-list>
        <ion-list-header>Historique des anomalies</ion-list-header>
        @for (e of events(); track e.id) {
          <ion-item button (click)="open.set(open() === e.id ? 0 : e.id)">
            <ion-label>
              <h2>{{ labels[e.type] }} ({{ e.bpm }} bpm)</h2>
              <p>{{ e.at | date: 'dd/MM/yyyy HH:mm:ss' }}</p>
              @if (open() === e.id) { <ecg-curve [data]="e.ecg" /> }
            </ion-label>
          </ion-item>
        } @empty {
          <ion-item><ion-label>Aucune anomalie enregistrée.</ion-label></ion-item>
        }
      </ion-list>
    </ion-content>`,
})
export class HomePage {
  private api = inject(Api);
  private alerts = inject(Alerts);
  private router = inject(Router);
  private timer?: ReturnType<typeof setInterval>;
  labels = LABELS;
  people = signal<Person[]>([]);
  selected = signal(0);
  current = signal<Status | null>(null);
  events = signal<EcgEvent[]>([]);
  open = signal(0);

  async ionViewWillEnter() {
    const me = await this.api.call<Me>('/me');
    this.people.set([{ id: me.id, name: 'Moi' }, ...me.following]);
    if (!this.people().some((p) => p.id === this.selected())) this.selected.set(me.id);
    await this.alerts.start();
    clearInterval(this.timer);
    this.refresh();
    this.timer = setInterval(() => this.refresh(), 3000);
  }

  ionViewWillLeave() { clearInterval(this.timer); }

  select(id: number) {
    this.selected.set(id);
    this.current.set(null);
    this.events.set([]);
    this.refresh();
  }

  async refresh() {
    const id = this.selected();
    try {
      const [status, events] = await Promise.all([
        this.api.call<Status>(`/patients/${id}/status`),
        this.api.call<EcgEvent[]>(`/patients/${id}/events`),
      ]);
      if (id !== this.selected()) return;
      this.current.set(status);
      this.events.set(events);
    } catch { /* the next refresh retries */ }
  }

  logout() {
    clearInterval(this.timer);
    this.alerts.stop();
    this.api.token = null;
    this.selected.set(0);
    this.current.set(null);
    this.events.set([]);
    this.router.navigateByUrl('/login');
  }
}
