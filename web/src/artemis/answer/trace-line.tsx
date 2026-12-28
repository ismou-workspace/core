import { useLauncher, useUndoable } from '@ismou-workspace/app-react';
import type { ActionTrace as Trace } from '@ismou-workspace/artemis-contracts';
import { useUndoTrace } from '@ismou-workspace/artemis-contracts/client';
import { ActionTrace } from '@ismou-workspace/ui';
import artemisIcon from '@ismou-workspace/ui/icons/artemis.svg';
import { useEffect, useRef } from 'react';
import { useAnswerMessages } from './translations';

export interface TraceLineProps {
  conversationId: string;
  trace: Trace;
  /** Just done, while this answer is written: `Ctrl Z` takes it back too. */
  fresh?: boolean;
  onNavigate?: ((url: string) => void) | undefined;
}

/** What an answer did: see it where it is, or take it back. */
export function TraceLine({ conversationId, trace, fresh = false, onNavigate }: TraceLineProps) {
  const t = useAnswerMessages();
  const { undo, pending } = useUndoTrace(conversationId);
  const { done } = useUndoable();
  const launcher = useLauncher();
  const icon = launcher.data?.entries.find(({ id }) => id === trace.appId)?.iconUrl;
  const offered = useRef(false);
  const state = useRef(trace.undo);

  useEffect(() => {
    if (!fresh || offered.current || trace.undo !== 'available') return;
    offered.current = true;
    done({
      message: trace.text,
      undo: async () => undo(trace.toolUseId),
    });
  }, [fresh, trace.undo, trace.text, trace.toolUseId, done, undo]);

  useEffect(() => {
    if (trace.undo === 'refused' && state.current !== 'refused') {
      done({ message: t.undoRefused });
    }
    state.current = trace.undo;
  }, [trace.undo, done, t]);

  const { url } = trace;
  return (
    <ActionTrace
      items={[
        {
          id: trace.toolUseId,
          app: icon ?? artemisIcon,
          text: trace.text,
          undone: trace.undo === 'done',
          ways: [
            ...(url
              ? [
                  {
                    kind: 'see' as const,
                    onAct: () => (onNavigate ?? ((to) => window.location.assign(to)))(url),
                  },
                ]
              : []),
            ...(trace.undo === 'available' || trace.undo === 'running'
              ? [
                  {
                    kind: 'undo' as const,
                    disabled: pending || trace.undo === 'running',
                    onAct: () => undo(trace.toolUseId),
                  },
                ]
              : []),
          ],
        },
      ]}
    />
  );
}
