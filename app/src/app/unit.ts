import { Component, OnDestroy, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AlertController, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem,
  IonLabel, IonSearchbar, IonSegment, IonSegmentButton, IonSelect, IonSelectOption, IonTextarea, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Api, LABELS, Patient, Person, UnitDetail } from './api';
import { Live, LiveCurve } from './live-curve';
import { EcgCurve, SIGNATURE, Store } from './store';

@Component({
  imports: [DatePipe, FormsModule, EcgCurve, LiveCurve, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon,
    IonInput, IonItem, IonLabel, IonSearchbar, IonSegment, IonSegmentButton, IonSelect, IonSelectOption, IonTextarea,
    IonTitle, IonToolbar],
  styles: `
    .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .bpm { display: flex; align-items: baseline; gap: 8px; margin: 14px 0; }
    .bpm b { font-size: 68px; line-height: 1; color: #102a43; }
    .bpm span { color: #7a8896; font-weight: 600; }
    .who { display: flex; align-items: center; gap: 12px; }
    img.face { width: 56px; height: 56px; border-radius: 50%; object-fit: cover; }
    img.preview { display: block; width: 120px; height: 120px; border-radius: 16px; object-fit: cover; margin: 0 auto 12px; }
  `,
  template: `
    <ion-header class="ion-no-border"><ion-toolbar>
      <ion-buttons slot="start"><ion-back-button defaultHref="/" text="" /></ion-buttons>
      <ion-title>{{ unit()?.code }}</ion-title>
    </ion-toolbar></ion-header>
    <ion-content>
      <div class="page">
        @if (error()) { <div class="card"><span class="pill bad">{{ error() }}</span></div> }
        @if (unit(); as u) {
          @if (u.stayId) {
            <div class="card">
              <div class="top">
                <div class="who">
                  @if (u.photo) { <img class="face" [src]="u.photo" alt="" /> }
                  <h2>{{ u.patient }}</h2>
                </div>
                <span class="pill" [class.ok]="u.online && u.state === 'normal'"
                  [class.bad]="u.online && u.state !== 'normal'">{{ u.online ? labels[u.state!] : 'Hors ligne' }}</span>
              </div>
              <p>{{ u.info }}</p>
              <p>Admis le {{ u.admittedAt | date: 'dd/MM à HH:mm' }}</p>
              @if (u.ecg) {
                <div class="bpm"><b>{{ u.bpm }}</b><span>bpm</span></div>
                @if (!streaming()) { <ecg-curve [data]="u.ecg" /> }
                <p>Dernière mesure : {{ u.at | date: 'dd/MM à HH:mm:ss' }}</p>
              } @else { <p>En attente des mesures de l'appareil.</p> }
              <!-- Stays in place for the whole stay, so the connection is opened once. -->
              @if (watching()) {
                <live-curve [unit]="u.id" [receive]="onLive" [style.display]="streaming() ? 'block' : 'none'" />
              }
            </div>

            <div class="card">
              <h2>Médecins autorisés</h2>
              @if (nurse()) {
                <ion-select aria-label="Médecins" placeholder="Choisir" [multiple]="true" [value]="doctorIds()"
                  (ionChange)="saveDoctors($event.detail.value)">
                  @for (d of doctors(); track d.id) { <ion-select-option [value]="d.id">{{ d.name }}</ion-select-option> }
                </ion-select>
              } @else {
                @for (d of u.doctors; track d.id) { <p>{{ d.name }}</p> }
              }
            </div>

            <div class="card">
              <h2>Notes du médecin</h2>
              @if (!nurse()) {
                <ion-textarea class="field" fill="outline" label="Note pour les infirmiers" labelPlacement="floating"
                  [autoGrow]="true" [(ngModel)]="noteText" />
                <ion-button expand="block" [disabled]="!noteText.trim()" (click)="addNote()">Envoyer la note</ion-button>
              }
              @for (n of u.notes; track n.id) {
                <div style="border-top:1px solid #e3e9ef;padding:10px 0">
                  <p style="white-space:pre-wrap;color:#102a43">{{ n.body }}</p>
                  <p>{{ n.doctor }} · {{ n.at | date: 'dd/MM à HH:mm' }}</p>
                  @if (n.readAt) { <span class="pill ok">Bien reçu</span> }
                  @else if (nurse()) { <ion-button size="small" (click)="received(n.id)">Marquer bien reçu</ion-button> }
                  @else { <span class="pill">Pas encore lu</span> }
                </div>
              } @empty { <p>Aucune note.</p> }
            </div>

            <div class="section">Historique des anomalies</div>
            @if (u.events.length) {
              <div class="list">
                @for (e of u.events; track e.id) {
                  <ion-item button [detail]="false" (click)="open.set(open() === e.id ? 0 : e.id)">
                    <ion-icon slot="start" name="pulse-outline" color="danger" />
                    <ion-label class="ion-text-wrap">
                      <h2>{{ labels[e.type] }}</h2>
                      <p>{{ e.at | date: 'dd/MM/yyyy à HH:mm:ss' }} · {{ e.bpm }} bpm</p>
                    </ion-label>
                  </ion-item>
                  @if (open() === e.id) { <div style="padding:10px 16px"><ecg-curve [data]="e.ecg" /></div> }
                }
              </div>
            } @else {
              <div class="card empty"><ion-icon name="checkmark-circle-outline" /><p>Aucune anomalie.</p></div>
            }

            <ion-button expand="block" fill="outline" (click)="exportHistory()">Exporter l'historique</ion-button>
            @if (nurse()) {
              <ion-button expand="block" color="danger" (click)="discharge()">Sortie du patient</ion-button>
            }
          } @else if (nurse()) {
            <div class="card">
              <h2>Associer cet appareil</h2>
              <ion-segment [value]="mode()" (ionChange)="setMode($any($event.detail.value))">
                <ion-segment-button value="new"><ion-label>Nouveau patient</ion-label></ion-segment-button>
                <ion-segment-button value="old"><ion-label>Ancien patient</ion-label></ion-segment-button>
              </ion-segment>
              <br />
              @if (mode() === 'new') {
                @if (photo()) { <img class="preview" [src]="photo()" alt="Photo du patient" /> }
                <input #camera type="file" accept="image/*" capture="environment" hidden (change)="takePhoto($event)" />
                <ion-button expand="block" fill="outline" (click)="camera.click()">
                  {{ photo() ? 'Reprendre la photo' : 'Prendre une photo' }}
                </ion-button>
                <ion-input class="field" fill="outline" label="Nom" labelPlacement="floating" [(ngModel)]="lastName" />
                <ion-input class="field" fill="outline" label="Prénom" labelPlacement="floating" [(ngModel)]="firstName" />
              } @else {
                <ion-searchbar placeholder="Rechercher par nom" [debounce]="300" (ionInput)="search($event.detail.value)" />
                @for (p of found(); track p.id) {
                  <ion-item button [detail]="false" [disabled]="p.admitted" (click)="selected.set(p.id)">
                    @if (p.photo) { <img class="face" slot="start" [src]="p.photo" alt="" style="margin:6px 12px 6px 0" /> }
                    <ion-label>{{ p.name }}@if (p.admitted) { <p>Déjà associé</p> }</ion-label>
                    @if (selected() === p.id) { <ion-icon slot="end" name="checkmark-circle-outline" color="success" /> }
                  </ion-item>
                } @empty { <p>Aucun patient trouvé.</p> }
                <br />
              }
              <ion-input class="field" fill="outline" label="Informations (chambre, âge…)" labelPlacement="floating"
                [(ngModel)]="info" />
              <ion-select class="field" fill="outline" label="Médecins (facultatif)" labelPlacement="floating"
                [multiple]="true" [(ngModel)]="chosen">
                @for (d of doctors(); track d.id) { <ion-select-option [value]="d.id">{{ d.name }}</ion-select-option> }
              </ion-select>
              <ion-button expand="block" [disabled]="!canAdmit()" (click)="admit()">Associer</ion-button>
            </div>
          }
        }
        <div class="signature">{{ signature }}</div>
      </div>
    </ion-content>`,
})
export class UnitPage implements OnDestroy {
  private api = inject(Api);
  private store = inject(Store);
  private dialogs = inject(AlertController);
  private id = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));
  private timer?: ReturnType<typeof setInterval>;
  labels = LABELS;
  signature = SIGNATURE;
  unit = signal<UnitDetail | null>(null);
  doctors = signal<Person[]>([]);
  doctorIds = signal<number[]>([], { equal: (a, b) => a.join() === b.join() });
  error = signal('');
  watching = signal(false);
  streaming = signal(false);
  open = signal(0);
  mode = signal<'new' | 'old'>('new');
  photo = signal('');
  found = signal<Patient[]>([]);
  selected = signal(0);
  firstName = '';
  lastName = '';
  noteText = '';
  info = '';
  chosen: number[] = [];

  nurse() { return this.store.me()?.role === 'nurse'; }

  onLive = (reading: Live) => {
    this.streaming.set(true);
    const unit = this.unit();
    if (unit) this.unit.set({ ...unit, bpm: reading.bpm, state: reading.state, online: true,
      at: new Date().toISOString(), ecg: unit.ecg ?? reading.samples });
  };

  async ionViewWillEnter() {
    this.watching.set(true);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.refresh(), 3000);
    await this.run(async () => {
      if (!this.store.me()) await this.store.load();
      this.doctors.set(await this.api.call<Person[]>('/doctors'));
    });
    await this.refresh();
  }

  ionViewWillLeave() {
    clearInterval(this.timer);
    this.watching.set(false);
    this.streaming.set(false);
  }
  ngOnDestroy() { clearInterval(this.timer); }

  async refresh() {
    try {
      const unit = await this.api.call<UnitDetail>(`/units/${this.id}`);
      this.unit.set(unit);
      this.doctorIds.set(unit.doctors.map((d) => d.id));
    } catch (e) {
      this.unit.set(null);
      this.error.set((e as Error).message);
    }
  }

  private async run(action: () => Promise<unknown>) {
    this.error.set('');
    try { await action(); } catch (e) { this.error.set((e as Error).message); }
  }

  setMode(mode: 'new' | 'old') {
    this.mode.set(mode);
    this.selected.set(0);
    if (mode === 'old') this.search('');
  }

  search(q: string | null | undefined) {
    this.run(async () => this.found.set(await this.api.call<Patient[]>(`/patients?q=${encodeURIComponent(q ?? '')}`)));
  }

  // Shrinks the camera picture to a small square-friendly JPEG before it is sent.
  takePhoto(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.run(async () => {
      const image = await createImageBitmap(file);
      const scale = Math.min(1, 320 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      this.photo.set(canvas.toDataURL('image/jpeg', 0.7));
    });
  }

  canAdmit() {
    return this.mode() === 'new' ? !!this.firstName.trim() && !!this.lastName.trim() : !!this.selected();
  }

  admit() {
    this.run(async () => {
      const patient = this.mode() === 'old' ? { patientId: this.selected() }
        : { firstName: this.firstName, lastName: this.lastName, photo: this.photo() };
      await this.api.call(`/units/${this.id}/patient`, 'POST', { ...patient, info: this.info, doctorIds: this.chosen });
      this.firstName = this.lastName = this.info = '';
      this.chosen = [];
      this.photo.set('');
      this.setMode('new');
      await this.refresh();
    });
  }

  addNote() {
    this.run(async () => {
      await this.api.call(`/units/${this.id}/notes?stay=${this.unit()!.stayId}`, 'POST', { body: this.noteText });
      this.noteText = '';
      await this.refresh();
    });
  }

  received(noteId: number) {
    this.run(async () => {
      await this.api.call(`/units/${this.id}/notes/${noteId}/read?stay=${this.unit()!.stayId}`, 'PUT');
      await this.refresh();
    });
  }

  saveDoctors(ids: number[]) {
    if (ids.join() === this.doctorIds().join()) return;
    this.doctorIds.set(ids);
    this.run(() => this.api.call(`/units/${this.id}/doctors?stay=${this.unit()!.stayId}`, 'PUT', { doctorIds: ids }));
  }

  exportHistory() {
    this.run(async () => {
      const u = this.unit()!;
      const csv = '\uFEFF' + await this.api.call<string>(`/units/${u.id}/export?stay=${u.stayId}`);
      const file = `historique-${u.code}-${u.stayId}.csv`;
      if (Capacitor.isNativePlatform()) {
        const { uri } = await Filesystem.writeFile(
          { path: file, data: csv, directory: Directory.Cache, encoding: Encoding.UTF8 });
        await Share.share({ title: file, files: [uri] })
          .catch(() => {});    // closing the share sheet is not an error
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      link.download = file;
      link.click();
    });
  }

  async discharge() {
    const u = this.unit()!;
    const leave = (erase: boolean) => {
      this.run(async () => {
        await this.api.call(`/units/${u.id}/patient?stay=${u.stayId}${erase ? '&erase=1' : ''}`, 'DELETE');
        await this.refresh();
      });
    };
    const dialog = await this.dialogs.create({
      header: 'Sortie du patient',
      message: `${u.patient} : garder l'historique pour un prochain séjour, ou l'effacer définitivement ?`
        + ' Exportez-le avant de l\'effacer si nécessaire.',
      buttons: [
        { text: "Libérer et garder l'historique", handler: () => leave(false) },
        { text: "Libérer et effacer l'historique", role: 'destructive', handler: () => leave(true) },
        { text: 'Annuler', role: 'cancel' },
      ],
    });
    await dialog.present();
  }
}
