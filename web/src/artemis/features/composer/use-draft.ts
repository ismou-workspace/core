import { useState } from 'react';

const storageKey = (key: string) => `ismou.artemis.draft.${key}`;

const read = (key: string) => sessionStorage.getItem(storageKey(key)) ?? '';

/** What is being written in a conversation, kept for the time of the browser's session. */
export function useDraft(key: string) {
  const [draft, setDraft] = useState({ key, text: read(key) });
  if (draft.key !== key) setDraft({ key, text: read(key) });
  const setText = (next: string | ((text: string) => string)) =>
    setDraft((current) => {
      const text = typeof next === 'function' ? next(current.text) : next;
      if (text === '') sessionStorage.removeItem(storageKey(current.key));
      else sessionStorage.setItem(storageKey(current.key), text);
      return { key: current.key, text };
    });
  return [draft.key === key ? draft.text : read(key), setText] as const;
}
