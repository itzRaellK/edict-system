import { NeuralField } from './NeuralField';
import type { NeuralState } from '../ambient/NeuralRenderer';

/** Login and chat position the same ambient orb through the shared backdrop tokens. */
export function OrbBackdrop({ state, className = '' }: { state: NeuralState; className?: string }) {
  return <div className={`orb-backdrop ${className}`} aria-hidden="true">
    <div className="orb-backdrop-sphere"><NeuralField state={state} /></div>
  </div>;
}
