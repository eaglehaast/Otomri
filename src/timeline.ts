// Independent playback clock shared by camera, objects and effects.
// Time is derived from wall-clock timestamps (performance.now), so playback
// speed does not depend on machine performance or display refresh rate.

export const DEFAULT_DURATION = 10; // seconds

type Listener = () => void;

export class Timeline {
  duration: number;
  currentTime = 0; // seconds, within [0, duration]
  playing = false;
  loop = false;

  private listeners = new Set<Listener>();
  private lastStamp = 0;

  constructor(duration: number = DEFAULT_DURATION) {
    this.duration = Math.max(0.1, duration);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  setDuration(seconds: number): void {
    this.duration = Math.max(0.1, seconds);
    if (this.currentTime > this.duration) this.currentTime = this.duration;
    this.emit();
  }

  seek(seconds: number): void {
    this.currentTime = Math.min(Math.max(0, seconds), this.duration);
    this.emit();
  }

  play(now = performance.now()): void {
    if (this.playing) return;
    // If stopped at the end, restart from the beginning.
    if (!this.loop && this.currentTime >= this.duration) this.currentTime = 0;
    this.playing = true;
    this.lastStamp = now;
    this.emit();
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.emit();
  }

  stop(): void {
    this.playing = false;
    this.currentTime = 0;
    this.emit();
  }

  setLoop(value: boolean): void {
    this.loop = value;
    this.emit();
  }

  // Advance the clock using real elapsed time; call once per animation frame.
  tick(now: number): void {
    if (!this.playing) return;
    const dt = (now - this.lastStamp) / 1000;
    this.lastStamp = now;
    let t = this.currentTime + dt;
    if (t >= this.duration) {
      if (this.loop) {
        t %= this.duration;
      } else {
        t = this.duration;
        this.playing = false;
      }
    }
    this.currentTime = t;
    this.emit();
  }
}
