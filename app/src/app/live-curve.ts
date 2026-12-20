import { AfterViewInit, Component, ElementRef, Input, OnDestroy, ViewChild } from '@angular/core';
import { API_URL } from './api';

const RATE = 90;                    // samples per second sent by the device
const SHOWN = 5 * RATE;             // five seconds on screen
const RESERVE = 0.7 * RATE;         // held back so the trace moves evenly between two messages

export interface Live { bpm: number; state: string; samples: number[] }

@Component({
  selector: 'live-curve',
  template: '<canvas #canvas style="display:block;width:100%;height:160px"></canvas>',
})
export class LiveCurve implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') private canvas!: ElementRef<HTMLCanvasElement>;
  @Input({ required: true }) unit!: number;
  @Input() receive: (reading: Live) => void = () => {};

  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private frame = 0;
  private waiting: number[] = [];
  private drawn: number[] = [];
  private due = 0;
  private last = 0;
  private scale = 1;
  private gone = false;

  ngAfterViewInit() {
    this.connect();
    this.frame = requestAnimationFrame((t) => this.draw(t));
  }

  ngOnDestroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.retry);
    this.socket?.close();
  }

  private connect() {
    const base = API_URL || location.origin;
    this.socket = new WebSocket(base.replace(/^http/, 'ws') + '/live');
    this.socket.onopen = () =>
      this.socket!.send(JSON.stringify({ token: localStorage.getItem('token'), unit: this.unit }));
    this.socket.onmessage = (event) => {
      const reading = JSON.parse(event.data) as Live;
      this.waiting.push(...reading.samples);
      // Far behind (the screen was in the background): jump to the present.
      if (this.waiting.length > 3 * RATE) this.drawn.push(...this.waiting.splice(0, this.waiting.length - RESERVE));
      this.receive(reading);
    };
    this.socket.onclose = () => { if (!this.gone) this.retry = setTimeout(() => this.connect(), 1000); };
  }

  private draw(time: number) {
    const seconds = Math.min((time - (this.last || time)) / 1000, 0.1);
    this.last = time;
    // Slightly faster when samples pile up, slower when they run short.
    const speed = RATE * Math.min(1.6, Math.max(0.3, this.waiting.length / RESERVE));
    this.due = Math.min(this.due + speed * seconds, this.waiting.length);
    const count = Math.floor(this.due);
    this.due -= count;
    this.drawn.push(...this.waiting.splice(0, count));
    if (this.drawn.length > SHOWN) this.drawn.splice(0, this.drawn.length - SHOWN);

    const element = this.canvas.nativeElement;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(element.clientWidth * ratio), height = Math.round(element.clientHeight * ratio);
    if (element.width !== width || element.height !== height) { element.width = width; element.height = height; }
    const pen = element.getContext('2d')!;
    pen.clearRect(0, 0, width, height);
    const largest = this.drawn.reduce((m, v) => Math.max(m, Math.abs(v)), 0.5);
    this.scale += (largest - this.scale) * 0.05;       // rescale gently, never in jumps
    pen.beginPath();
    this.drawn.forEach((v, i) => {
      const x = width - ((this.drawn.length - 1 - i) / (SHOWN - 1)) * width;
      const y = height / 2 - (v / (this.scale * 1.15)) * (height / 2);
      i ? pen.lineTo(x, y) : pen.moveTo(x, y);
    });
    pen.strokeStyle = '#0f9d76';
    pen.lineWidth = 2 * ratio;
    pen.lineJoin = 'round';
    pen.stroke();
    this.frame = requestAnimationFrame((t) => this.draw(t));
  }
}
