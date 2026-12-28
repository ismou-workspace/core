import { useUndoable } from '@ismou-workspace/app-react';
import type { Capabilities } from '@ismou-workspace/artemis-contracts';
import { transcribe } from '@ismou-workspace/artemis-contracts/client';
import { useAudioRecorder } from '@ismou-workspace/ui';
import { useEffect, useRef, useState } from 'react';
import { useArtemisMessages } from '../../translations';
import { listen } from './live-dictation';

/**
 * Speaking instead of writing: recorded then transcribed, or written as it is spoken.
 * `insert` receives the words, and whether to send them at once.
 */
export function useDictation(
  mode: Capabilities['dictation'] | undefined,
  insert: (words: string, send: boolean) => void,
) {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const recorder = useAudioRecorder();
  const live = useRef<ReturnType<typeof listen>>(undefined);
  const [active, setActive] = useState(false);
  const [writing, setWriting] = useState(false);
  /** Everything heard so far, when it is written live. */
  const [heard, setHeard] = useState('');

  const end = () => {
    live.current = undefined;
    setActive(false);
    setWriting(false);
    setHeard('');
  };
  const cancel = () => {
    live.current?.cancel();
    recorder.cancel();
    end();
  };
  const failed = () => {
    cancel();
    done({ message: t.dictFailed });
  };

  useEffect(() => () => live.current?.cancel(), []);

  return {
    active,
    writing,
    heard,
    seconds: recorder.seconds,
    cancel,
    async start() {
      setActive(true);
      try {
        const microphone = await recorder.start();
        if (microphone && mode === 'live') {
          live.current = listen(microphone, { onText: setHeard, onError: failed });
        }
      } catch {
        end();
        done({ message: t.micBlocked });
      }
    },
    async finish(send: boolean) {
      setWriting(true);
      try {
        let words = '';
        if (live.current) {
          words = await live.current.finish();
          recorder.cancel();
        } else {
          const file = await recorder.stop();
          if (file) words = await transcribe(file);
        }
        end();
        insert(words.trim(), send);
      } catch {
        failed();
      }
    },
  };
}
