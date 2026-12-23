import type { SophiaProgress } from '../../shared/sophia';
import type { NeuralState } from './OrbMotion';

export const orbStateByProgress = {
  preparing: 'thinking',
  opening_document: 'reading',
  reading_document: 'reading',
  checking_document: 'analyzing',
  consolidating: 'analyzing',
  saving_documents: 'attentive',
  consulting: 'searching',
  responding: 'responding',
  finishing: 'responding',
  retrying: 'thinking',
} as const satisfies Record<SophiaProgress['stage'], NeuralState>;
