import { fetchJson } from '@ismou-workspace/app-client';
import {
  ARTEMIS_API_PATHS,
  AttachableTypesSchema,
  type CardsInput,
  CardsSchema,
  PreferencesSchema,
} from '../index.ts';

/** The cards of things, read again now. */
export function fetchCards(cards: CardsInput['cards'], signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.cards, CardsSchema, {
    method: 'POST',
    body: { cards },
    signal,
  });
}

export function fetchAttachableTypes(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.entityTypes, AttachableTypesSchema, { signal });
}

export function fetchArtemisPreferences(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.preferences, PreferencesSchema, { signal });
}
