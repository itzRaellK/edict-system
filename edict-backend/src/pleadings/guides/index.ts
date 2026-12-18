import type {PleadingGuide} from './contract.js';
import {bpcLoas} from './bpc-loas.js';
import {initialPetition} from './initial-petition.js';

/** Every guide the agents may choose from. The engine receives this list, so it can come from the database later. */
export const pleadingGuides:readonly PleadingGuide[]=[initialPetition,bpcLoas];
