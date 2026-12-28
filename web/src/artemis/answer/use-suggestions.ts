import { useAttachableTypes, useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import { useAnswerMessages } from './translations';

const SHAPES = ['event', 'message', 'person', 'file', 'note'] as const;
const FEWEST = 3;

/** Questions ready to ask: about what was picked, or about what the app's things are. */
export function useSuggestions(appId: string | undefined, selection: number): string[] {
  const t = useAnswerMessages().suggestions;
  const types = useAttachableTypes();
  const capabilities = useCapabilities();
  if (selection > 0) return [t.summarise, t.matters];
  const offered = (types.data ?? []).filter((type) => !appId || type.appId === appId);
  const questions = SHAPES.filter((shape) => offered.some((type) => type.shape === shape)).map(
    (shape) => t[shape],
  );
  if (questions.length < FEWEST && capabilities.data?.webSearch) questions.push(t.web);
  return questions;
}
