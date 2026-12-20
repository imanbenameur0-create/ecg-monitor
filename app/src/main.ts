import { Component, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { App as Device } from '@capacitor/app';
import { bootstrapApplication } from '@angular/platform-browser';
import { NavigationEnd, RouteReuseStrategy, Router, RouterLink, RouterLinkActive, Routes, provideRouter,
  withHashLocation } from '@angular/router';
import { IonApp, IonContent, IonFooter, IonIcon, IonItem, IonLabel, IonList, IonMenu, IonMenuToggle,
  IonRouterOutlet, IonicRouteStrategy, AlertController, MenuController, PopoverController,
  provideIonicAngular } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, hardwareChipOutline, heartOutline, logOutOutline, peopleOutline,
  personCircleOutline, pulseOutline, timeOutline } from 'ionicons/icons';
import { Alerts } from './app/alerts';
import { Api } from './app/api';
import { LoginPage } from './app/login';
import { HomePage } from './app/home';
import { HistoryPage } from './app/history';
import { FamilyPage } from './app/family';
import { DevicePage } from './app/device';
import { SIGNATURE, Store } from './app/store';

addIcons({ checkmarkCircleOutline, hardwareChipOutline, heartOutline, logOutOutline, peopleOutline,
  personCircleOutline, pulseOutline, timeOutline });

const signedIn = () => !!inject(Api).token || inject(Router).parseUrl('/login');

const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: '', component: HomePage, canActivate: [signedIn] },
  { path: 'historique', component: HistoryPage, canActivate: [signedIn] },
  { path: 'famille', component: FamilyPage, canActivate: [signedIn] },
  { path: 'appareil', component: DevicePage, canActivate: [signedIn] },
  { path: '**', redirectTo: '' },
];

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, IonApp, IonContent, IonFooter, IonIcon, IonItem, IonLabel, IonList,
    IonMenu, IonMenuToggle, IonRouterOutlet],
  styles: `
    .head { padding: calc(24px + var(--ion-safe-area-top, 0px)) 20px 20px; background: var(--ion-color-primary); color: #fff; }
    .head ion-icon { font-size: 44px; }
    .head h2 { margin: 8px 0 2px; font-size: 19px; font-weight: 600; overflow-wrap: anywhere; }
    .head p { margin: 0; font-size: 13px; opacity: .85; overflow-wrap: anywhere; }
    ion-item.active { --color: var(--ion-color-primary); --background: #e7f2f6; font-weight: 600; }
  `,
  template: `
    <ion-app>
      <ion-menu contentId="main" [disabled]="onLogin()" [maxEdgeStart]="120">
        <ion-content>
          <div class="head">
            <ion-icon name="person-circle-outline" />
            <h2>{{ store.me()?.name ?? 'Suivi ECG' }}</h2>
            <p>{{ store.me()?.email }}</p>
          </div>
          <ion-list lines="none">
            @for (link of links; track link.path) {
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
  links = [
    { path: '/', title: 'Accueil', icon: 'heart-outline' },
    { path: '/historique', title: 'Historique', icon: 'time-outline' },
    { path: '/famille', title: 'Ma famille', icon: 'people-outline' },
    { path: '/appareil', title: 'Mon appareil', icon: 'hardware-chip-outline' },
  ];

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
    this.store.clear();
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
