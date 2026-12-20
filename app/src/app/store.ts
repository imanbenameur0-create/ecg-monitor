import { Component, Injectable, Input, inject, signal } from '@angular/core';
import { IonSelect, IonSelectOption } from '@ionic/angular/standalone';
import { Api, Me } from './api';

export const SIGNATURE = 'Réalisé par Iman Ben Ameur';

// Signed-in user and the person whose readings are shown.
@Injectable({ providedIn: 'root' })
export class Store {
  private api = inject(Api);
  me = signal<Me | null>(null);
  selected = signal(0);

  async load() {
    const me = await this.api.call<Me>('/me');
    this.me.set(me);
    if (this.selected() !== me.id && !me.following.some((p) => p.id === this.selected())) this.selected.set(me.id);
    return me;
  }

  clear() {
    this.me.set(null);
    this.selected.set(0);
  }
}

@Component({
  selector: 'person-picker',
  imports: [IonSelect, IonSelectOption],
  template: `
    @if (store.me(); as me) {
      @if (me.following.length) {
        <div class="card" style="padding:4px 18px">
          <ion-select label="Personne suivie" interface="popover" [value]="store.selected()"
            (ionChange)="store.selected.set($event.detail.value)">
            <ion-select-option [value]="me.id">Moi</ion-select-option>
            @for (p of me.following; track p.id) { <ion-select-option [value]="p.id">{{ p.name }}</ion-select-option> }
          </ion-select>
        </div>
      }
    }`,
})
export class PersonPicker {
  store = inject(Store);
}

@Component({
  selector: 'ecg-curve',
  template: `<svg viewBox="0 0 250 100" preserveAspectRatio="none"
    style="display:block;width:100%;height:120px;border-radius:12px;background-color:#fff7f7;
      background-image:linear-gradient(#f6dcde 1px,transparent 1px),linear-gradient(90deg,#f6dcde 1px,transparent 1px);
      background-size:20px 20px">
    <polyline [attr.points]="points" fill="none" stroke="var(--ion-color-danger)" stroke-width="1.6"
      vector-effect="non-scaling-stroke" stroke-linejoin="round" />
  </svg>`,
})
export class EcgCurve {
  points = '';
  @Input() set data(values: number[]) {
    const min = Math.min(...values), range = Math.max(...values) - min || 1;
    this.points = values.map((v, i) =>
      `${(i * 250) / Math.max(values.length - 1, 1)},${92 - (84 * (v - min)) / range}`).join(' ');
  }
}
