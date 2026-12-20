import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonInput, IonItem, IonList, IonText, IonTitle, IonToolbar }
  from '@ionic/angular/standalone';
import { Api } from './api';

@Component({
  imports: [FormsModule, IonButton, IonContent, IonHeader, IonInput, IonItem, IonList, IonText, IonTitle, IonToolbar],
  template: `
    <ion-header><ion-toolbar><ion-title>Suivi ECG</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <ion-list>
        @if (signup()) {
          <ion-item><ion-input label="Nom" labelPlacement="stacked" [(ngModel)]="name" /></ion-item>
        }
        <ion-item><ion-input label="E-mail" labelPlacement="stacked" type="email" [(ngModel)]="email" /></ion-item>
        <ion-item><ion-input label="Mot de passe" labelPlacement="stacked" type="password" [(ngModel)]="password" /></ion-item>
      </ion-list>
      @if (error()) { <ion-text color="danger"><p>{{ error() }}</p></ion-text> }
      <ion-button expand="block" (click)="submit()">{{ signup() ? 'Créer le compte' : 'Se connecter' }}</ion-button>
      <ion-button expand="block" fill="clear" (click)="signup.set(!signup())">
        {{ signup() ? "J'ai déjà un compte" : 'Créer un compte' }}
      </ion-button>
    </ion-content>`,
})
export class LoginPage {
  private api = inject(Api);
  private router = inject(Router);
  signup = signal(false);
  error = signal('');
  name = '';
  email = '';
  password = '';

  async submit() {
    this.error.set('');
    try {
      const { token } = await this.api.call<{ token: string }>(
        this.signup() ? '/auth/register' : '/auth/login', 'POST',
        { name: this.name, email: this.email.trim(), password: this.password });
      this.api.token = token;
      this.password = '';
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
