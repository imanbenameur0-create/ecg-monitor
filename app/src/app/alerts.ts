import { Injectable, inject } from '@angular/core';
import { ToastController } from '@ionic/angular/standalone';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Api, LABELS, Me, Status } from './api';

// Watches my readings and those of the people I follow. Works only while the app is running.
@Injectable({ providedIn: 'root' })
export class Alerts {
  private api = inject(Api);
  private toasts = inject(ToastController);
  private timer?: ReturnType<typeof setInterval>;
  private seen = new Map<number, number>();

  async start() {
    this.stop();
    await LocalNotifications.requestPermissions().catch(() => {});
    this.timer = setInterval(() => this.check().catch(() => {}), 5000);
  }

  stop() {
    clearInterval(this.timer);
    this.seen.clear();
  }

  private async check() {
    if (!this.api.token) return this.stop();
    const me = await this.api.call<Me>('/me');
    for (const person of [{ id: me.id, name: 'Vous' }, ...me.following]) {
      const { lastEvent } = await this.api.call<Status>(`/patients/${person.id}/status`);
      const previous = this.seen.get(person.id);
      this.seen.set(person.id, lastEvent?.id ?? 0);
      // The first pass only records what already exists.
      if (previous !== undefined && lastEvent && lastEvent.id > previous)
        await this.notify(lastEvent.id, `${person.name} : ${LABELS[lastEvent.type]} (${lastEvent.bpm} bpm)`);
    }
  }

  private async notify(id: number, message: string) {
    const toast = await this.toasts.create({ message, duration: 4000, color: 'danger', position: 'bottom' });
    await toast.present();
    await LocalNotifications.schedule({ notifications: [{ id, title: 'Alerte cardiaque', body: message }] })
      .catch(() => {});
  }
}
