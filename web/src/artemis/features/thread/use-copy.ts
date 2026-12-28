import { useUndoable } from '@ismou-workspace/app-react';
import { useCallback } from 'react';

/** Puts a text on the clipboard and says so. */
export function useCopy() {
  const { done } = useUndoable();
  return useCallback(
    (text: string, said: string) => {
      void navigator.clipboard.writeText(text).then(() => done({ message: said }));
    },
    [done],
  );
}
