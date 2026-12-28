import { useEffect, useRef } from 'react';

const touch = () => window.matchMedia?.('(pointer: coarse)').matches === true;

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('input, textarea, select') !== null);

/** A dialog or a menu is open: the keys are its own. */
const covered = () =>
  document.querySelector('dialog[open], [role="dialog"], [role="menu"]') !== null;

export interface ComposerKeysOptions {
  /** A new value: the page arrives, the field takes the focus where there is a keyboard. */
  arrival: string;
  field: () => HTMLTextAreaElement | null | undefined;
  /** `Ctrl K` and `/`. */
  onSearch: () => void;
  /** Escape while dictating. */
  onEscape: (() => void) | undefined;
}

/** The page's keyboard: `Ctrl J`, `Ctrl K`, `/`, and typing anywhere writes in the composer. */
export function useComposerKeys(options: ComposerKeysOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    if (options.arrival && !touch()) latest.current.field()?.focus();
  }, [options.arrival]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { field, onSearch, onEscape } = latest.current;
      if (event.defaultPrevented || event.isComposing || covered()) return;
      if (event.key === 'Escape') return onEscape?.();
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (command && !event.altKey && !event.shiftKey && (key === 'j' || key === 'k')) {
        event.preventDefault();
        event.stopPropagation();
        if (key === 'j') field()?.focus();
        else onSearch();
        return;
      }
      if (command || event.altKey || typing(event.target)) return;
      if (event.key === '/') {
        event.preventDefault();
        event.stopPropagation();
        onSearch();
        return;
      }
      // `?` lists the shortcuts and Space presses what has the focus.
      if (event.key.length !== 1 || event.key === ' ' || event.key === '?') return;
      // The key goes into the field focused now, and starts no shortcut.
      event.stopPropagation();
      field()?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
