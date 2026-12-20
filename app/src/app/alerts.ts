import { Injectable, inject } from '@angular/core';
import { ToastController } from '@ionic/angular/standalone';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Api, LABELS, Unit } from './api';

// Watches the patients this nurse or doctor can see. Works only while the app is running.
@Injectable({ providedIn: 'root' })
export class Alerts {
  private api = inject(Api);
  private toasts = inject(ToastController);
  private timer?: ReturnType<typeof setInterval>;
  private seen = new Map<number, number>();

  async start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.check().catch(() => {}), 5000);
    await LocalNotifications.requestPermissions().catch(() => {});
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.seen.clear();
  }

  private async check() {
    if (!this.api.token) return this.stop();
    for (const unit of await this.api.call<Unit[]>('/units')) {
      if (!unit.stayId) continue;
      const previous = this.seen.get(unit.stayId);
      this.seen.set(unit.stayId, unit.lastId ?? 0);
      // The first pass only records what already exists.
      if (previous !== undefined && unit.lastId && unit.lastId > previous)
        await this.notify(unit.lastId, `${unit.patient} (${unit.code}) : ${LABELS[unit.lastType!]}, ${unit.lastBpm} bpm`);
    }
  }

  private async notify(id: number, message: string) {
    const toast = await this.toasts.create({ message, duration: 4000, color: 'danger', position: 'bottom' });
    await toast.present();
    await LocalNotifications.schedule({ notifications: [{ id, title: 'Alerte cardiaque', body: message }] })
      .catch(() => {});
  }
}
