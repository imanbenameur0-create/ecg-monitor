import { Component, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, Router, Routes, provideRouter, withHashLocation } from '@angular/router';
import { IonApp, IonRouterOutlet, IonicRouteStrategy, provideIonicAngular } from '@ionic/angular/standalone';
import { Api } from './app/api';
import { LoginPage } from './app/login';
import { HomePage } from './app/home';
import { FamilyPage } from './app/family';
import { DevicePage } from './app/device';

const signedIn = () => !!inject(Api).token || inject(Router).parseUrl('/login');

const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: '', component: HomePage, canActivate: [signedIn] },
  { path: 'famille', component: FamilyPage, canActivate: [signedIn] },
  { path: 'appareil', component: DevicePage, canActivate: [signedIn] },
  { path: '**', redirectTo: '' },
];

@Component({
  selector: 'app-root',
  imports: [IonApp, IonRouterOutlet],
  template: '<ion-app><ion-router-outlet /></ion-app>',
})
class App {}

bootstrapApplication(App, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular(),
    provideRouter(routes, withHashLocation()),
  ],
}).catch(console.error);
