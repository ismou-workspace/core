import { useUndoable } from '@ismou-workspace/app-react';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useMessages } from '../../translations';

/** What the page a person arrives on says of how they got there (sign-in, a new account). */
export type ArrivalMessage =
  | { kind: 'welcomeBack'; name: string }
  | { kind: 'accountReady' }
  | { kind: 'welcome'; name: string }
  | { kind: 'serverReady' };

/** The router state carrying it. */
export interface ArrivalState {
  arrival: ArrivalMessage;
}

/** Says it once, in the account's language, then forgets it. Inside the platform's messages. */
export function Arrival() {
  const t = useMessages().signIn.arrival;
  const { done } = useUndoable();
  const navigate = useNavigate();
  const { pathname, search, hash, state } = useLocation();
  const arrival = (state as Partial<ArrivalState> | null)?.arrival;

  const said = useRef<ArrivalMessage>(undefined);

  useEffect(() => {
    if (!arrival || said.current === arrival) return;
    said.current = arrival;
    const message =
      arrival.kind === 'welcomeBack'
        ? t.welcomeBack(arrival.name)
        : arrival.kind === 'welcome'
          ? t.welcome(arrival.name)
          : t[arrival.kind];
    done({ message });
    void navigate({ pathname, search, hash }, { replace: true, state: null });
  }, [arrival, done, navigate, pathname, search, hash, t]);

  return null;
}
