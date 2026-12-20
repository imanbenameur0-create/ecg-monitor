import { Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { App as Device } from '@capacitor/app';
import { bootstrapApplication } from '@angular/platform-browser';
import { NavigationEnd, RouteReuseStrategy, Router, RouterLink, RouterLinkActive, Routes, provideRouter,
  withHashLocation } from '@angular/router';
import { IonApp, IonContent, IonFooter, IonIcon, IonItem, IonLabel, IonList, IonMenu, IonMenuToggle,
  IonRouterOutlet, IonicRouteStrategy, AlertController, MenuController, PopoverController,
  provideIonicAngular } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, chevronDownOutline, hardwareChipOutline, heartOutline, logOutOutline, peopleOutline,
  personCircleOutline, pulseOutline, wifiOutline } from 'ionicons/icons';
import { Alerts } from './app/alerts';
import { Api } from './app/api';
import { LoginPage } from './app/login';
import { HomePage } from './app/home';
import { UnitPage } from './app/unit';
import { WifiPage } from './app/wifi';
import { SIGNATURE, Store } from './app/store';

addIcons({ checkmarkCircleOutline, chevronDownOutline, hardwareChipOutline, heartOutline, logOutOutline, peopleOutline,
  personCircleOutline, pulseOutline, wifiOutline });

const signedIn = () => !!inject(Api).token || inject(Router).parseUrl('/login');

const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: '', component: HomePage, canActivate: [signedIn] },
  { path: 'appareil/:id', component: UnitPage, canActivate: [signedIn] },
  { path: 'wifi', component: WifiPage, canActivate: [signedIn] },
  { path: '**', redirectTo: '' },
];

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, IonApp, IonContent, IonFooter, IonIcon, IonItem, IonLabel, IonList,
    IonMenu, IonMenuToggle, IonRouterOutlet],
  styles: `
    .head { padding: calc(24px + var(--ion-safe-area-top, 0px)) 20px 20px; background: #16256b; color: #fff; }
    .head img { width: 68px; height: 68px; border-radius: 50%; display: block; }
    .head h2 { margin: 8px 0 2px; font-size: 19px; font-weight: 600; overflow-wrap: anywhere; }
    .head p { margin: 0; font-size: 13px; opacity: .85; overflow-wrap: anywhere; }
    ion-list { background: transparent; }
    ion-item { --background: transparent; --color: #fff; }
    ion-item ion-icon { color: #a9c4ea; }
    ion-item ion-icon[color=danger], ion-item ion-label[color=danger] { color: #ff7b85; }
    ion-item.active { --color: #fff; --background: rgba(79, 140, 255, .28); font-weight: 600; }
    ion-footer { background: #0d1d3b; }
  `,
  template: `
    <ion-app>
      <ion-menu contentId="main" [disabled]="onLogin()" [maxEdgeStart]="120">
        <ion-content>
          <div class="head">
            <img src="hopital.png" alt="Hôpital Sahloul Sousse" />
            <h2>{{ store.me()?.name ?? 'Suivi ECG' }}</h2>
            <p>{{ store.me()?.email }}</p>
          </div>
          <ion-list lines="none">
            @for (link of links(); track link.path) {
              <ion-menu-toggle [autoHide]="false">
                <ion-item button [routerLink]="link.path" routerDirection="root" routerLinkActive="active"
                  [routerLinkActiveOptions]="{ exact: true }" [detail]="false">
                  <ion-icon slot="start" [name]="link.icon" /><ion-label>{{ link.title }}</ion-label>
                </ion-item>
              </ion-menu-toggle>
            }
            <ion-menu-toggle [autoHide]="false">
              <ion-item button [detail]="false" (click)="logout()">
                <ion-icon slot="start" name="log-out-outline" color="danger" />
                <ion-label color="danger">Se déconnecter</ion-label>
              </ion-item>
            </ion-menu-toggle>
          </ion-list>
        </ion-content>
        <ion-footer class="ion-no-border"><div class="signature">{{ signature }}</div></ion-footer>
      </ion-menu>
      <ion-router-outlet id="main" />
    </ion-app>`,
})
class App {
  private api = inject(Api);
  private alerts = inject(Alerts);
  private router = inject(Router);
  store = inject(Store);
  signature = SIGNATURE;
  onLogin = signal(true);
  links = computed(() => [
    { path: '/', title: 'Accueil', icon: 'heart-outline' },
    ...(this.store.me()?.role === 'nurse' ? [{ path: '/wifi', title: "Wi-Fi d'un appareil", icon: 'wifi-outline' }] : []),
  ]);

  private location = inject(Location);
  private menu = inject(MenuController);
  private popovers = inject(PopoverController);
  private dialogs = inject(AlertController);

  // Android back gesture: close what is open, else go to the previous page.
  private async back() {
    if (await this.menu.isOpen()) { await this.menu.close(); return; }
    const overlay = (await this.popovers.getTop()) ?? (await this.dialogs.getTop());
    if (overlay) await overlay.dismiss();
    else if (['/', '/login'].includes(this.router.url)) await Device.minimizeApp();
    else this.location.back();
  }

  constructor() {
    Device.addListener('backButton', () => this.back());
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.onLogin.set(e.urlAfterRedirects.startsWith('/login'));
    });
  }

  logout() {
    this.alerts.stop();
    this.api.token = null;
    this.store.me.set(null);
    this.router.navigateByUrl('/login');
  }
}

bootstrapApplication(App, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({ hardwareBackButton: false }),
    provideRouter(routes, withHashLocation()),
  ],
}).catch(console.error);
