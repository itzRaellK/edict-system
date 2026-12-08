import { useEffect, useRef, useState } from 'react';
import { createNeuralRenderer, type NeuralRenderer, type NeuralState } from '../ambient/NeuralRenderer';
import { useExperience } from '../feedback/ExperienceProvider';
import { OrbMark } from './OrbMark';

export function NeuralField({ state, readLevel }: { state: NeuralState; readLevel?: () => number }) {
  const { animated } = useExperience();
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<NeuralRenderer | null>(null);
  const latest = useRef({ state, animated, readLevel });
  latest.current = { state, animated, readLevel };
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // O primeiro quadro pertence ao formulário; o detalhe 3D é preparado depois.
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        if (!canvas.current) return;
        try {
          renderer.current = createNeuralRenderer(canvas.current, latest.current.animated, () => latest.current.readLevel?.() ?? 0);
          renderer.current.setState(latest.current.state);
        } catch { renderer.current = null; setUnavailable(true); }
      }, 0);
    });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); renderer.current?.destroy(); renderer.current = null; };
  }, []);
  useEffect(() => renderer.current?.setState(state), [state]);
  useEffect(() => renderer.current?.setAnimated(animated), [animated]);
  return <div className="neural-field" data-state={state} aria-hidden="true"><canvas ref={canvas} />{unavailable && <div className="orb-fallback"><OrbMark /></div>}</div>;
}
