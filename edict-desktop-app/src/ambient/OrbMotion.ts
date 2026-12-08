export const orbProfiles = {
  idle:       { speed: .10, wave: .004, frequency: 1.2, light: .00, audio: .00 },
  attentive:  { speed: .14, wave: .008, frequency: 1.8, light: .10, audio: .00 },
  listening:  { speed: .16, wave: .009, frequency: 2.4, light: .44, audio: .04 },
  thinking:   { speed: .34, wave: .039, frequency: 4.6, light: .67, audio: .00 },
  searching:  { speed: .40, wave: .026, frequency: 3.4, light: .71, audio: .00 },
  reading:    { speed: .20, wave: .018, frequency: 2.8, light: .54, audio: .00 },
  analyzing:  { speed: .28, wave: .034, frequency: 5.3, light: .71, audio: .00 },
  responding: { speed: .22, wave: .026, frequency: 3.1, light: .66, audio: .00 },
  speaking:   { speed: .18, wave: .011, frequency: 4.1, light: .75, audio: .08 },
  success:    { speed: .18, wave: .022, frequency: 2.7, light: .64, audio: .00 },
  error:      { speed: .10, wave: .013, frequency: 2.1, light: .58, audio: .00 },
} as const;

export type NeuralState = keyof typeof orbProfiles;
export const orbStates = Object.keys(orbProfiles) as NeuralState[];
const blend = (current: number, target: number, weight: number) => current + (target - current) * weight;

/** Integrated angles keep the mesh continuous when the state or motion preference changes. */
export class OrbMotion {
  private target: NeuralState = 'idle';
  private profile: Record<keyof (typeof orbProfiles)['idle'], number> = { ...orbProfiles.idle };
  private level = 0;
  private pose = { yaw: -.56, tilt: .29, roll: -.13, phase: 0, wave: 0, light: 0, audio: 0 };
  readonly weights = Object.fromEntries(orbStates.map(state => [state, Number(state === 'idle')])) as Record<NeuralState, number>;

  setState(state: NeuralState) { this.target = state; }

  sample(delta: number, animated: boolean, level = 0) {
    const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.05, delta)) : 0;
    const amount = animated ? 1 - Math.exp(-dt * 7) : 1;
    for (const state of orbStates) this.weights[state] = blend(this.weights[state], Number(state === this.target), amount);
    const target = orbProfiles[this.target];
    for (const control of ['speed', 'wave', 'frequency', 'light', 'audio'] as const) {
      this.profile[control] = blend(this.profile[control], target[control], amount);
    }
    const { profile, pose } = this;
    const volume = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
    this.level = animated ? blend(this.level, volume, 1 - Math.exp(-dt * 14)) : 0;
    if (animated) {
      pose.yaw += dt * profile.speed;
      pose.tilt += dt * profile.speed / Math.sqrt(2);
      pose.roll += dt * profile.speed / Math.sqrt(3);
      pose.phase += dt * profile.frequency;
    }
    pose.audio = profile.audio * this.level;
    pose.wave = animated ? profile.wave : 0;
    pose.light = profile.light;
    return pose;
  }
}
