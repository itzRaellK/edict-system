export type Cue = 'submit' | 'success' | 'reply' | 'error' | 'tap' | 'exit' | 'wake' | 'voiceEnd';
type Note = [frequency: number, delay: number, duration: number];
const notes: Record<Cue, Note[]> = {
  tap: [[620, 0, .09]],
  submit: [[392, 0, .12], [523.25, .07, .14]],
  success: [[523.25, 0, .18], [659.25, .09, .2], [783.99, .18, .25]],
  reply: [[587.33, 0, .11], [783.99, .085, .17]],
  error: [[293.66, 0, .15], [246.94, .1, .2]],
  exit: [[523.25, 0, .12], [392, .09, .17]],
  // Heard by name: a short bright rise, before any connection, so the person knows the Sophia is coming.
  wake: [[659.25, 0, .1], [987.77, .06, .18]],
  // The voice conversation ended: the opening rise played back down, softer and slower.
  voiceEnd: [[783.99, 0, .14], [523.25, .1, .26]],
};

// Quiet synthesized cues: no files, network calls, microphone or autoplay.
export class SoundFeedback {
  private context: AudioContext | null = null;
  private sources = new Set<OscillatorNode>();
  private last = 0;
  private lastCue: Cue | null = null;
  private epoch = 0;

  async play(cue: Cue) {
    try {
      const epoch = this.epoch;
      this.context ??= new AudioContext();
      if (this.context.state === 'closed') return;
      await this.context.resume();
      if (epoch !== this.epoch || !this.context) return;
      const now = this.context.currentTime;
      if (cue === this.lastCue && now - this.last < .07) return;
      this.last = now;
      this.lastCue = cue;
      for (const [frequency, delay, duration] of notes[cue]) {
        const source = this.context.createOscillator();
        const gain = this.context.createGain();
        source.type = 'sine';
        source.frequency.value = frequency;
        const start = now + delay;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(.055, start + .025);
        gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
        source.connect(gain).connect(this.context.destination);
        this.sources.add(source);
        source.onended = () => { source.disconnect(); gain.disconnect(); this.sources.delete(source); };
        source.start(start);
        source.stop(start + duration + .02);
      }
    } catch { /* Audio must never block access. */ }
  }

  stop() { this.epoch++; for (const source of this.sources) { try { source.stop(); } catch {} } this.sources.clear(); }
  destroy() { this.stop(); void this.context?.close().catch(() => {}); this.context = null; }
}
