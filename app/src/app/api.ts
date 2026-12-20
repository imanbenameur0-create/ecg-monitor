import { Injectable } from '@angular/core';

// Deployed server. For local work use http://localhost:3000.
export const API_URL = 'https://ecg-monitor-l6mr.onrender.com';

export const LABELS: Record<string, string> = {
  normal: 'Rythme normal',
  abnormal_beat: 'Battement anormal',
  tachycardia: 'Rythme trop rapide',
  bradycardia: 'Rythme trop lent',
  irregular: 'Rythme irrégulier',
  leads_off: 'Électrode débranchée',
};

export interface Person { id: number; name: string }
export interface Me extends Person {
  email: string; invite_code: string; hasDevice: boolean; followers: Person[]; following: Person[];
}
export interface EcgEvent { id: number; type: string; bpm: number; at: string; ecg: number[] }
export interface Status {
  status: { at: string; bpm: number; state: string; ecg: number[]; online: boolean } | null;
  lastEvent: EcgEvent | null;
}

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
    const data = res.status === 204 ? undefined : await res.json().catch(() => ({}));
    if (res.status === 401 && this.token) {
      this.token = null;
      location.hash = '#/login';
    }
    if (!res.ok) throw new Error((data as { error?: string })?.error ?? `Erreur ${res.status}`);
    return data as T;
  }
}
