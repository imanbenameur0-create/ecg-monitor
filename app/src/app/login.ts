import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonInput, IonSpinner } from '@ionic/angular/standalone';
import { Api } from './api';
import { SIGNATURE, Store } from './store';

@Component({
  imports: [FormsModule, IonButton, IonContent, IonInput, IonSpinner],
  styles: `
    ion-content { --background: linear-gradient(#070b15, #0d1d3b); }
    /* The neon heart, with the hospital's logo inside it. Its edges fade into the page. */
    .hero { position: relative; width: min(100%, 380px); aspect-ratio: 1; margin: 0 auto -24px; }
    .heart { width: 100%; display: block; mask-image: radial-gradient(closest-side, #000 72%, transparent); }
    .logo { position: absolute; left: 50%; top: 47%; width: 36%; transform: translate(-50%, -50%); border-radius: 50%; }
    .brand { text-align: center; margin-bottom: 20px; }
    .brand h1 { margin: 0 0 4px; font-weight: 700; color: #fff; }
    .brand p { margin: 0; color: #a9c4ea; }
    .signature { color: #7f9ac4; }
  `,
  template: `
    <ion-content class="login">
      <div class="page">
        <div class="hero">
          <img class="heart" src="coeur.png" alt="" />
          <img class="logo" src="hopital.png" alt="Hôpital Sahloul Sousse" />
        </div>
        <div class="brand">
          <h1>Suivi ECG</h1>
          <p>Espace infirmiers et médecins</p>
        </div>
        <form class="card" (ngSubmit)="submit()">
          <ion-input class="field" fill="outline" label="E-mail" labelPlacement="floating" type="email" name="email"
            [(ngModel)]="email" />
          <ion-input class="field" fill="outline" label="Mot de passe" labelPlacement="floating" type="password"
            name="password" [(ngModel)]="password" />
          @if (error()) { <p><span class="pill bad">{{ error() }}</span></p> }
          <ion-button expand="block" type="submit" [disabled]="busy()">
            @if (busy()) { <ion-spinner name="dots" /> } @else { Se connecter }
          </ion-button>
          @if (busy()) { <p>La première connexion peut prendre une minute.</p> }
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
  error = signal('');
  busy = signal(false);
  email = '';
  password = '';

  async submit() {
    this.error.set('');
    this.busy.set(true);
    try {
      const { token } = await this.api.call<{ token: string }>(
        '/auth/login', 'POST',
        { email: this.email.trim(), password: this.password });
      this.api.token = token;
      this.password = '';
      this.store.me.set(null);
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
