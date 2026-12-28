import { type MouseEvent, type ReactNode, useLayoutEffect, useRef } from 'react';

/** A button takes no click until it has been on screen this long. */
export const GUARD_MS = 500;

/** Nothing takes a click in a frame smaller than this: it may be hidden under something. */
export const GUARD_MIN_WIDTH = 320;
export const GUARD_MIN_HEIGHT = 200;

/**
 * Around Artemis's answer when the bar is framed: a host covering a confirmation to steal the
 * click gets none, neither on a button just shown nor in a frame too small to show it.
 */
export function ConfirmationGuard({ framed, children }: { framed: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const shown = useRef(new WeakMap<Element, number>());

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const note = () => {
      for (const control of node.querySelectorAll('button, a')) {
        if (!shown.current.has(control)) shown.current.set(control, Date.now());
      }
    };
    note();
    const observer = new MutationObserver(note);
    observer.observe(node, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const guard = (event: MouseEvent) => {
    if (!framed || !(event.target instanceof Element)) return;
    const control = event.target.closest('button, a');
    if (!control) return;
    const since = shown.current.get(control);
    const small = window.innerWidth < GUARD_MIN_WIDTH || window.innerHeight < GUARD_MIN_HEIGHT;
    if (small || since === undefined || Date.now() - since < GUARD_MS) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return (
    <div ref={root} onClickCapture={guard}>
      {children}
    </div>
  );
}
