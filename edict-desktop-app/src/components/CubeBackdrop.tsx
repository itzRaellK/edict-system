import { NeuralField } from './NeuralField';
import type { NeuralState } from '../ambient/NeuralRenderer';

/**
 * The blurred glass cube behind a page: the same size, blur, transparency and veil on the login and in the chat.
 * Size and look come only from the cube-backdrop tokens; pages place it, they do not restyle it.
 */
export function CubeBackdrop({ state, className = '' }: { state: NeuralState; className?: string }) {
  return <div className={`cube-backdrop ${className}`} aria-hidden="true">
    <div className="cube-backdrop-cube"><NeuralField state={state} /><div className="cube-backdrop-veil" /></div>
  </div>;
}
