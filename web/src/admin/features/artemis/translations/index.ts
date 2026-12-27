import { createMessagesHook } from '@ismou-workspace/translations/react';
import { en } from './en';
import { fr } from './fr';

/** The texts of Artemis's settings, merged over the shared ones. */
export const useMessages = createMessagesHook({ en, fr });
