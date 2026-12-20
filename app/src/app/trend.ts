import { DatePipe } from '@angular/common';
import { Component, Input, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { IonLabel, IonSegment, IonSegmentButton } from '@ionic/angular/standalone';
import { Api, LABELS } from './api';

interface Point { at: string; avg: number; low: number; high: number }
interface Trend { step: number; points: Point[]; events: { at: string; type: string; bpm: number }[] }

const W = 320, H = 150, LEFT = 26;

// Heart rate trend over the patient's recorded history, with the anomalies marked on it.
@Component({
  selector: 'hr-trend',
  imports: [DatePipe, IonLabel, IonSegment, IonSegmentButton],
  styles: `
    svg { display: block; width: 100%; }
    text { font-size: 9px; fill: #7a889f; }
    .stats { display: flex; justify-content: space-around; margin: 14px 0 6px; text-align: center; }
    .stats b { display: block; font-size: 22px; color: #0f1f3d; }
    .stats span, .axis, .legend { font-size: 12px; color: #7a889f; }
    .axis { display: flex; justify-content: space-between; padding-left: 8%; }
    .legend { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 10px; }
    .legend i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; border-radius: 3px; }
  `,
  template: `
    <ion-segment [value]="hours()" (ionChange)="choose($any($event.detail.value))">
      <ion-segment-button [value]="1"><ion-label>1 h</ion-label></ion-segment-button>
      <ion-segment-button [value]="24"><ion-label>24 h</ion-label></ion-segment-button>
      <ion-segment-button [value]="0"><ion-label>Tout</ion-label></ion-segment-button>
    </ion-segment>
    @if (chart(); as c) {
      <div class="stats">
        <div><b>{{ c.low }}</b><span>minimum</span></div>
        <div><b>{{ c.avg }}</b><span>moyenne</span></div>
        <div><b>{{ c.high }}</b><span>maximum</span></div>
      </div>
      <svg viewBox="0 0 320 150" role="img" aria-label="Tendance de la fréquence cardiaque">
        @for (g of c.grid; track g.bpm) {
          <line x1="26" x2="320" [attr.y1]="g.y" [attr.y2]="g.y" [attr.stroke]="g.limit ? '#f0b45a' : '#e8edf5'"
            [attr.stroke-dasharray]="g.limit ? '4 3' : null" />
          <text x="20" [attr.y]="g.y + 3" text-anchor="end">{{ g.bpm }}</text>
        }
        @for (part of c.parts; track $index) {
          <polygon [attr.points]="part.band" fill="#2f6fdb" opacity=".16" />
          <polyline [attr.points]="part.line" fill="none" stroke="#2f6fdb" stroke-width="1.8"
            stroke-linejoin="round" stroke-linecap="round" />
        }
        @for (m of c.marks; track $index) {
          <circle [attr.cx]="m.x" [attr.cy]="m.y" r="3.5" [attr.fill]="m.color" stroke="#fff">
            <title>{{ m.title }}</title>
          </circle>
        }
      </svg>
      <div class="axis"><span>{{ c.from | date: 'dd/MM HH:mm' }}</span><span>{{ c.to | date: 'dd/MM HH:mm' }}</span></div>
      <div class="legend">
        <span><i style="background:#2f6fdb"></i>Fréquence moyenne</span>
        <span><i style="background:#c2313d"></i>Battement anormal</span>
        <span><i style="background:#e08a00"></i>Trop rapide / lent</span>
      </div>
    } @else { <p>Pas encore de mesures sur cette période.</p> }
  `,
})
export class HrTrend implements OnInit, OnDestroy {
  @Input({ required: true }) unit!: number;
  private api = inject(Api);
  private timer?: ReturnType<typeof setInterval>;
  hours = signal(0);
  private data = signal<Trend | null>(null);

  chart = computed(() => {
    const data = this.data();
    if (!data?.points.length) return null;
    const { points, step } = data;
    const time = (at: string) => new Date(at).getTime();
    const start = time(points[0].at), end = time(points[points.length - 1].at) + step * 1000;
    // Anomalies shown are those inside the period drawn.
    const events = data.events.filter((e) => time(e.at) >= start && time(e.at) <= end);
    const min = Math.min(40, ...points.map((p) => p.low), ...events.map((e) => e.bpm));
    const max = Math.max(120, ...points.map((p) => p.high), ...events.map((e) => e.bpm));
    const x = (ms: number) => LEFT + 4 + ((ms - start) / (end - start)) * (W - LEFT - 8);
    const y = (bpm: number) => 8 + ((max - bpm) / (max - min)) * (H - 16);
    // A pause in the recording (device off) leaves a gap instead of a straight line across it.
    const groups: Point[][] = [];
    for (const p of points) {
      const group = groups[groups.length - 1];
      if (group && time(p.at) - time(group[group.length - 1].at) <= 2 * step * 1000) group.push(p);
      else groups.push([p]);
    }
    const at = (p: Point) => x(time(p.at) + step * 500);
    return {
      from: start, to: end,
      low: Math.min(...points.map((p) => p.low)),
      high: Math.max(...points.map((p) => p.high)),
      avg: Math.round(points.reduce((sum, p) => sum + p.avg, 0) / points.length),
      grid: [50, 75, 100].map((bpm) => ({ bpm, y: y(bpm), limit: bpm !== 75 })),
      parts: groups.map((g) => ({
        // A single point is drawn twice, so it shows as a dot.
        line: (g.length > 1 ? g : [g[0], g[0]]).map((p) => `${at(p)},${y(p.avg)}`).join(' '),
        band: [...g.map((p) => `${at(p)},${y(p.high)}`), ...[...g].reverse().map((p) => `${at(p)},${y(p.low)}`)].join(' '),
      })),
      marks: events.map((e) => ({ x: x(time(e.at)), y: y(e.bpm), title: `${LABELS[e.type]} · ${e.bpm} bpm`,
        color: e.type === 'abnormal_beat' ? '#c2313d' : '#e08a00' })),
    };
  });

  ngOnInit() {
    this.load();
    this.timer = setInterval(() => this.load(), 15000);
  }

  ngOnDestroy() { clearInterval(this.timer); }

  choose(hours: number) {
    this.hours.set(Number(hours));
    this.load();
  }

  private async load() {
    try { this.data.set(await this.api.call<Trend>(`/units/${this.unit}/trend?hours=${this.hours()}`)); }
    catch { /* the page already reports connection errors */ }
  }
}
