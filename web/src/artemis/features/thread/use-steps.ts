import { useEntityTypes } from '@ismou-workspace/app-react';
import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import { TOOL_STEP_MESSAGES } from '@ismou-workspace/artemis-contracts/client';
import { entityTypeMessages } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { useArtemisMessages } from '../../translations';
import { stepsOf } from './steps';

/** An answer's steps, in words. */
export function useSteps(message: ArtemisUIMessage) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const types = useEntityTypes();
  const plural = (typeId: string) => {
    const definition = types?.get(typeId);
    return definition ? entityTypeMessages(definition, locale).plural.toLocaleLowerCase() : typeId;
  };
  return stepsOf(message, t, TOOL_STEP_MESSAGES[locale], plural);
}
