import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonInput, IonSpinner } from '@ionic/angular/standalone';
import { Api } from './api';
import { SIGNATURE, Store } from './store';

@Component({
  imports: [FormsModule, IonButton, IonContent, IonIcon, IonInput, IonSpinner],
  styles: `
    .brand { text-align: center; margin: 48px 0 24px; }
    .brand ion-icon { font-size: 56px; color: var(--ion-color-danger); }
    .brand h1 { margin: 8px 0 4px; font-weight: 700; color: #102a43; }
    .brand p { margin: 0; color: #5b6b7b; }
  `,
  template: `
    <ion-content>
      <div class="page">
        <div class="brand">
          <ion-icon name="pulse-outline" />
          <h1>Suivi ECG</h1>
          <p>Surveillance cardiaque en famille</p>
        </div>
        <form class="card" (ngSubmit)="submit()">
          @if (signup()) {
            <ion-input class="field" fill="outline" label="Nom" labelPlacement="floating" name="name" [(ngModel)]="name" />
          }
          <ion-input class="field" fill="outline" label="E-mail" labelPlacement="floating" type="email" name="email"
            [(ngModel)]="email" />
          <ion-input class="field" fill="outline" label="Mot de passe" labelPlacement="floating" type="password"
            name="password" [(ngModel)]="password" />
          @if (error()) { <p><span class="pill bad">{{ error() }}</span></p> }
          <ion-button expand="block" type="submit" [disabled]="busy()">
            @if (busy()) { <ion-spinner name="dots" /> } @else { {{ signup() ? 'Créer le compte' : 'Se connecter' }} }
          </ion-button>
          @if (busy()) { <p>La première connexion peut prendre une minute.</p> }
          <ion-button expand="block" fill="clear" type="button" (click)="signup.set(!signup()); error.set('')">
            {{ signup() ? "J'ai déjà un compte" : 'Créer un compte' }}
          </ion-button>
        </form>
        <div class="signature">{{ signature }}</div>
      </div>
    </ion-content>`,
})
export class LoginPage {
  private api = inject(Api);
  private store = inject(Store);
  private router = inject(Router);
  signature = SIGNATURE;
  signup = signal(false);
  error = signal('');
  busy = signal(false);
  name = '';
  email = '';
  password = '';

  async submit() {
    this.error.set('');
    this.busy.set(true);
    try {
      const { token } = await this.api.call<{ token: string }>(
        this.signup() ? '/auth/register' : '/auth/login', 'POST',
        { name: this.name, email: this.email.trim(), password: this.password });
      this.api.token = token;
      this.password = '';
      this.store.clear();
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
