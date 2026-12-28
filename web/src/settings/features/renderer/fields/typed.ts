import { useState } from 'react';
import type { FieldProps } from './field-types';

/**
 * What is being written. In a form every letter is kept; on a page it is sent once the field is
 * left or `Enter` pressed, and only if it changed.
 */
export function useTyped(
  value: string,
  mode: FieldProps['mode'],
  onChange: (text: string) => void,
) {
  const [draft, setDraft] = useState<string>();
  const commit = () => {
    if (draft === undefined) return;
    if (mode === 'page' && draft !== value) onChange(draft);
    // In a form what was kept is shown again, as it was understood.
    setDraft(undefined);
  };
  return {
    value: draft ?? value,
    onChange: (event: { target: { value: string } }) => {
      setDraft(event.target.value);
      if (mode === 'form') onChange(event.target.value);
    },
    onBlur: commit,
    onKeyDown: (event: {
      key: string;
      currentTarget: { tagName: string };
      preventDefault(): void;
    }) => {
      if (event.key !== 'Enter' || event.currentTarget.tagName === 'TEXTAREA') return;
      if (mode === 'page') {
        event.preventDefault();
        commit();
      }
    },
  };
}
