import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';

export const SERVER_URL = 'https://ecg-monitor-l6mr.onrender.com';
// The phone app calls the deployed server; the web app is served by that same server.
// `npm start` (port 4200) uses the server on this computer.
export const API_URL = Capacitor.isNativePlatform() ? SERVER_URL
  : location.port === '4200' ? 'http://localhost:3000' : '';

export const LABELS: Record<string, string> = {
  normal: 'Rythme normal',
  abnormal_beat: 'Battement anormal',
  tachycardia: 'Rythme trop rapide',
  bradycardia: 'Rythme trop lent',
  irregular: 'Rythme irrégulier',
  leads_off: 'Électrode débranchée',
};

export interface Person { id: number; name: string }
export interface Me extends Person { email: string; role: 'nurse' | 'doctor' }
export interface Patient { id: number; name: string; photo: string; admitted: boolean }
export interface Note { id: number; body: string; at: string; readAt: string | null; doctor: string }
export interface EcgEvent { id: number; type: string; bpm: number; at: string; ecg: number[] }
export interface Unit {
  id: number; code: string; stayId: number | null; patient: string | null; info: string | null;
  admittedAt: string | null; bpm: number | null; state: string | null; at: string | null; online: boolean | null;
  lastId: number | null; lastType: string | null; lastBpm: number | null;
  patientId: number | null; photo: string | null; unread: number;
}
export interface UnitDetail extends Unit { ecg: number[] | null; doctors: Person[]; events: EcgEvent[]; notes: Note[] }

@Injectable({ providedIn: 'root' })
export class Api {
  get token() { return localStorage.getItem('token'); }
  set token(value: string | null) {
    value ? localStorage.setItem('token', value) : localStorage.removeItem('token');
  }

  async call<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const res = await fetch(API_URL + path, {
      method,
      headers: { 'content-type': 'application/json', ...(this.token && { authorization: `Bearer ${this.token}` }) },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => { throw new Error('Serveur injoignable'); });
    const text = await res.text();
    let data: unknown = text;
    try { data = JSON.parse(text); } catch { /* the export is plain text */ }
    if (res.status === 401 && this.token) {
      this.token = null;
      location.hash = '#/login';
    }
    if (!res.ok) throw new Error((data as { error?: string })?.error ?? `Erreur ${res.status}`);
    return data as T;
  }
}
