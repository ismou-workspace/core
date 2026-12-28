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

/** The conversations, Artemis on her name, and the account. */
export function ThreadHead({ state, line, items, unread, onConversations }: ThreadHeadProps) {
  const t = useArtemisMessages();
  return (
    <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-start py-4">
      <div className="relative justify-self-start">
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
      <div className="grid min-w-0 justify-items-center gap-1">
        <Artemis size={72} state={state} className="phone:scale-85" />
        <ArtemisName items={items} doing={line} />
      </div>
      <div className="justify-self-end">
        <AppAccount />
      </div>
    </header>
  );
}
