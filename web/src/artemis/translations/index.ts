import { createMessagesHook } from '@ismou-workspace/translations/react';
import { en } from './en';
import { fr } from './fr';

export type { ArtemisMessages } from './en';

export const useArtemisMessages = createMessagesHook({ en, fr });
