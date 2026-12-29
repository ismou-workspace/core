import { AppAccount } from '@ismou-workspace/app-react';
import {
  Artemis,
  ArtemisName,
  type ArtemisState,
  IconButton,
  type MenuItem,
} from '@ismou-workspace/ui';
import { ChatsCircleIcon } from '@phosphor-icons/react';
import { useArtemisMessages } from '../../translations';

export interface ThreadHeadProps {
  state: ArtemisState;
  /** Under her name: what she does, or the side conversation's title. */
  line: string | undefined;
  /** What her name's menu offers. */
  items: MenuItem[];
  /** Another conversation has an answer not read. */
  unread: boolean;
  onConversations: () => void;
}

/**
 * The conversations, Artemis on her name, and the account: over the thread, which scrolls under
 * it. Only its controls take the pointer.
 */
export function ThreadHead({ state, line, items, unread, onConversations }: ThreadHeadProps) {
  const t = useArtemisMessages();
  return (
    <header className="absolute inset-x-0 top-3 grid grid-cols-[1fr_auto_1fr] items-start px-7 phone:top-2 phone:px-4">
      <div className="relative mt-4 justify-self-start pointer-events-auto phone:mt-2">
        <IconButton
          icon={ChatsCircleIcon}
          label={t.conversations}
          variant="white"
          onClick={onConversations}
        />
        {unread && (
          <span
            data-testid="unread"
            className="pointer-events-none absolute right-0 top-0 size-2.5 rounded-full bg-pink"
          />
        )}
      </div>
      <div className="grid min-w-0 justify-items-center">
        <Artemis size={72} state={state} className="relative z-10 phone:scale-85" />
        <ArtemisName items={items} doing={line} className="pointer-events-auto -mt-2" />
      </div>
      <div className="mt-4 justify-self-end pointer-events-auto phone:mt-2">
        <AppAccount />
      </div>
    </header>
  );
}
