import { lazy } from 'react';
import { useNavigate } from 'react-router';
import { BarView } from './shared/bar/bar-view';
import type { BarHostLink } from './shared/bar/use-bar-bridge';

export { fillBar } from './shared/bar/fill-bar';

export interface CoreBarProps {
  /** The app framing the bar. */
  host?: BarHostLink | undefined;
  /** On the bar's own page: its router holds no other, so each address is loaded. */
  standalone?: boolean;
  initialText?: string | undefined;
}

const AnswerPanel = lazy(() =>
  import('./artemis/answer/answer-panel').then((module) => ({ default: module.AnswerPanel })),
);

/** The core's bar, on its pages and in the page apps frame, with Artemis's answer in it. */
export function CoreBar({ host, standalone = false, initialText }: CoreBarProps) {
  const navigate = useNavigate();
  return (
    <BarView
      answer={AnswerPanel}
      host={host}
      navigate={standalone ? undefined : (path) => void navigate(path)}
      initialText={initialText}
    />
  );
}
