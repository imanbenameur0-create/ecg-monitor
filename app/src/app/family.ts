import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonMenuButton,
  IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { Api } from './api';
import { SIGNATURE, Store } from './store';

@Component({
  imports: [FormsModule, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel,
    IonMenuButton, IonTitle, IonToolbar],
  styles: `.code { font-size: 26px; font-weight: 700; letter-spacing: 3px; text-align: center; margin: 12px 0 4px;
    color: var(--ion-color-primary); user-select: all; overflow-wrap: anywhere; }`,
  template: `
    <ion-header class="ion-no-border"><ion-toolbar>
      <ion-buttons slot="start"><ion-menu-button /></ion-buttons>
      <ion-title>Ma famille</ion-title>
    </ion-toolbar></ion-header>
    <ion-content>
      <div class="page">
        @if (error()) { <div class="card"><span class="pill bad">{{ error() }}</span></div> }
        @if (store.me(); as m) {
          <div class="card">
            <h2>Mon code d'invitation</h2>
            <p>Donnez ce code à un proche pour qu'il suive vos mesures.</p>
            <div class="code">{{ m.invite_code }}</div>
          </div>
          <div class="card">
            <h2>Suivre un proche</h2>
            <ion-input class="field" fill="outline" label="Son code" labelPlacement="floating" [(ngModel)]="code" />
            <ion-button expand="block" [disabled]="!code.trim()" (click)="join()">Suivre</ion-button>
          </div>

          <div class="section">Ils me suivent</div>
          <div class="list">
            @for (p of m.followers; track p.id) {
              <ion-item>
                <ion-icon slot="start" name="person-circle-outline" />
                <ion-label class="ion-text-wrap">{{ p.name }}</ion-label>
                <ion-button slot="end" fill="clear" color="danger" (click)="remove('followers', p.id)">Retirer</ion-button>
              </ion-item>
            } @empty {
              <ion-item><ion-label color="medium">Personne pour le moment</ion-label></ion-item>
            }
          </div>

          <div class="section">Je les suis</div>
          <div class="list">
            @for (p of m.following; track p.id) {
              <ion-item>
                <ion-icon slot="start" name="person-circle-outline" />
                <ion-label class="ion-text-wrap">{{ p.name }}</ion-label>
                <ion-button slot="end" fill="clear" (click)="remove('following', p.id)">Arrêter</ion-button>
              </ion-item>
            } @empty {
              <ion-item><ion-label color="medium">Personne pour le moment</ion-label></ion-item>
            }
          </div>
        }
        <div class="signature">{{ signature }}</div>
      </div>
    </ion-content>`,
})
export class FamilyPage {
  private api = inject(Api);
  store = inject(Store);
  signature = SIGNATURE;
  error = signal('');
  code = '';

  ionViewWillEnter() { this.run(async () => {}); }

  join() {
    this.run(async () => {
      await this.api.call('/family/join', 'POST', { code: this.code });
      this.code = '';
    });
  }

  remove(kind: 'followers' | 'following', id: number) {
    this.run(() => this.api.call(`/family/${kind}/${id}`, 'DELETE'));
  }

  private async run(action: () => Promise<unknown>) {
    this.error.set('');
    try {
      await action();
      await this.store.load();
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
