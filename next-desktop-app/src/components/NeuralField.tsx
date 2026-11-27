import { useEffect, useRef } from 'react';
import { createNeuralRenderer, type NeuralRenderer, type NeuralState } from '../ambient/NeuralRenderer';
import { useExperience } from '../feedback/ExperienceProvider';

export function NeuralField({ state }: { state: NeuralState }) {
  const { animated } = useExperience();
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<NeuralRenderer | null>(null);
  useEffect(() => {
    if (!canvas.current) return;
    // The login remains usable on machines without a canvas context.
    try { renderer.current = createNeuralRenderer(canvas.current, animated); } catch { renderer.current = null; }
    return () => { renderer.current?.destroy(); renderer.current = null; };
  }, []);
  useEffect(() => renderer.current?.setState(state), [state]);
  useEffect(() => renderer.current?.setAnimated(animated), [animated]);
  return <div className="neural-field" data-state={state} aria-hidden="true"><canvas ref={canvas} /></div>;
}
