import {Button} from '../../design-system/primitives';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { NeuralState } from '../../ambient/NeuralRenderer';
import { useMovementsOffset } from '../clients/useMovementsOffset';
import { NeuralField } from '../NeuralField';
import { Tooltip } from '../Tooltip';
import './voice.css';

const labels: Record<NeuralState, string> = {
  idle: 'Conectando',
  attentive: 'Preparando',
  listening: 'Ouvindo',
  thinking: 'Pensando',
  searching: 'Procurando',
  reading: 'Lendo',
  analyzing: 'Analisando',
  responding: 'Respondendo',
  speaking: 'Falando',
  success: 'Concluído',
  error: 'Ocorreu um erro',
};

/** Voice remains in the top-level interface when the workspace is hidden. */
export function VoiceOrb({ state, connecting, working, readLevel, onStop, closing = false }: {
  state: NeuralState; connecting: boolean; working: number; readLevel(): number; onStop(): void;
  /** The conversation ended: the orb fades out before leaving the page. */
  closing?: boolean;
}) {
  const offset = useMovementsOffset();
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--voice-orb-space', 'calc(var(--sidebar-width, 48px) + 16px)');
    return () => { root.style.removeProperty('--voice-orb-space'); };
  }, []);
  const label = connecting && state !== 'speaking' ? 'Conectando' : labels[state];
  const busy = working > 0 && state === 'listening'
    ? ' · ' + working + (working === 1 ? ' pedido em andamento' : ' pedidos em andamento') : '';
  const description = 'Sophia: ' + label.toLocaleLowerCase('pt-BR');

  return createPortal(<Tooltip content={description + busy + '. Clique para encerrar.'}>
    <Button variant="bare" type="button" className="voice-orb" data-closing={closing || undefined} disabled={closing} style={offset ? { bottom: offset + 16 } : undefined}
      aria-label={'Encerrar conversa por voz (' + description + ')'} onClick={onStop}>
      <NeuralField state={state} readLevel={readLevel} />
      <span className="sr-only" role="status">{label + busy}</span>
    </Button>
  </Tooltip>, document.body);
}
