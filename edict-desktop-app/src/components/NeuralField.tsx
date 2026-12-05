import { useEffect, useRef, useState } from 'react';
import { createNeuralRenderer, type NeuralRenderer, type NeuralState } from '../ambient/NeuralRenderer';
import { useExperience } from '../feedback/ExperienceProvider';
import { CubeMark } from './CubeMark';

export function NeuralField({ state }: { state: NeuralState }) {
  const { animated } = useExperience();
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<NeuralRenderer | null>(null);
  const latest = useRef({ state, animated });
  latest.current = { state, animated };
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // O primeiro quadro pertence ao formulário; o detalhe 3D é preparado depois.
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        if (!canvas.current) return;
        try {
          renderer.current = createNeuralRenderer(canvas.current, latest.current.animated);
          renderer.current.setState(latest.current.state);
        } catch { renderer.current = null; setUnavailable(true); }
      }, 0);
    });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); renderer.current?.destroy(); renderer.current = null; };
  }, []);
  useEffect(() => renderer.current?.setState(state), [state]);
  useEffect(() => renderer.current?.setAnimated(animated), [animated]);
  return <div className="neural-field" data-state={state} aria-hidden="true"><canvas ref={canvas} />{unavailable && <div className="cube-fallback"><CubeMark /></div>}</div>;
}
