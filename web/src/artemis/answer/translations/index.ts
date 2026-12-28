import { createMessagesHook } from '@ismou-workspace/translations/react';
import { en } from './en';
import { fr } from './fr';

export type { AnswerMessages } from './en';

export const useAnswerMessages = createMessagesHook({ en, fr });
