import type { NeuralState } from './OrbMotion';
import { NeuralOrbRenderer } from './NeuralOrbRenderer';
export type { NeuralState } from './OrbMotion';
export interface NeuralRenderer { setState(state: NeuralState): void; setAnimated(animated: boolean): void; destroy(): void }
export function createNeuralRenderer(canvas: HTMLCanvasElement, animated: boolean, readLevel: () => number): NeuralRenderer {
  return new NeuralOrbRenderer(canvas, animated, readLevel);
}
