import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonLabel, IonList,
  IonListHeader, IonText, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { Api, Me } from './api';

@Component({
  imports: [FormsModule, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonLabel,
    IonList, IonListHeader, IonText, IonTitle, IonToolbar],
  template: `
    <ion-header><ion-toolbar>
      <ion-buttons slot="start"><ion-back-button defaultHref="/" /></ion-buttons>
      <ion-title>Ma famille</ion-title>
    </ion-toolbar></ion-header>
    <ion-content>
      @if (me(); as m) {
        <div class="ion-padding">
          <p>Donnez ce code à un proche pour qu'il suive vos mesures :</p>
          <h1 style="user-select:all">{{ m.invite_code }}</h1>
        </div>
        <ion-list>
          <ion-list-header>Ils me suivent</ion-list-header>
          @for (p of m.followers; track p.id) {
            <ion-item><ion-label>{{ p.name }}</ion-label>
              <ion-button slot="end" color="danger" (click)="remove('followers', p.id)">Retirer</ion-button></ion-item>
          }
          <ion-list-header>Je les suis</ion-list-header>
          @for (p of m.following; track p.id) {
            <ion-item><ion-label>{{ p.name }}</ion-label>
              <ion-button slot="end" fill="outline" (click)="remove('following', p.id)">Arrêter</ion-button></ion-item>
          }
          <ion-item>
            <ion-input label="Code d'un proche" labelPlacement="stacked" [(ngModel)]="code" />
            <ion-button slot="end" (click)="join()">Suivre</ion-button>
          </ion-item>
        </ion-list>
      }
      @if (error()) { <ion-text color="danger"><p class="ion-padding">{{ error() }}</p></ion-text> }
    </ion-content>`,
})
export class FamilyPage {
  private api = inject(Api);
  me = signal<Me | null>(null);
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
      this.me.set(await this.api.call<Me>('/me'));
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
