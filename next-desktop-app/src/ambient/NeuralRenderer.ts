import type { NeuralState } from './ReferenceOrbRenderer';
import { GlassCubeRenderer } from './GlassCubeRenderer';
export type { NeuralState } from './ReferenceOrbRenderer';
export interface NeuralRenderer { setState(state: NeuralState): void; setAnimated(animated: boolean): void; destroy(): void }
export function createNeuralRenderer(canvas: HTMLCanvasElement, animated: boolean): NeuralRenderer {
  return new GlassCubeRenderer(canvas, animated);
}
