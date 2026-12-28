import { ApiError } from '@ismou-workspace/app-client';
import type { ArtemisUIMessage, AttachedEntity } from '@ismou-workspace/artemis-contracts';
import {
  ARTEMIS_CLIENT_MESSAGES,
  activityOf,
  threadItemsOf,
  useCapabilities,
  useConversation,
  useQuestion,
  useSendTurn,
} from '@ismou-workspace/artemis-contracts/client';
import type { LocalResult, PageEntity } from '@ismou-workspace/contracts';
import { CORE_PAGE_PATHS } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Answer, QuickPanel } from '@ismou-workspace/ui';
import { useEffect, useRef, useState } from 'react';
import type { AnswerPanelProps } from '../../shared/answer/answer-props';
import { openSignIn } from '../../shared/session/open-sign-in';
import { withReturnTo } from '../../shared/session/return-to';
import { AnswerBody } from './answer-body';
import { OfflineAnswer } from './offline-answer';
import { useAnswerMessages } from './translations';
import { usePageActionWaits } from './use-page-action-waits';
import { useSuggestions } from './use-suggestions';

/** How many picked things the panel names before counting the rest. */
const NAMED = 3;

interface Asked {
  text: string;
  attach: AttachedEntity[];
}

/** What the page found for a question, which the server never hears of. */
type Local =
  | { state: 'searching'; asked: Asked }
  | { state: 'locked'; asked: Asked }
  | { state: 'found'; asked: Asked; result: LocalResult };

const attachedOf = (entities: readonly PageEntity[]): AttachedEntity[] =>
  entities.map(({ type, providerId, ownerId, id, via }) => ({
    type,
    providerId,
    ownerId,
    id,
    via,
  }));

const shows = (message: ArtemisUIMessage) =>
  threadItemsOf([message]).some(
    ({ kind }) => kind === 'answer' || kind === 'wait' || kind === 'trace',
  );

/** Artemis's answer in the bar: ready questions before one is asked, her answer after. */
export function AnswerPanel({ page, question, host, onNavigate, onContinue }: AnswerPanelProps) {
  const t = useAnswerMessages();
  const locale = useLocale();
  const capabilities = useCapabilities();
  const asleep = capabilities.data?.asleep;
  const { ask, conversationId, turn, pending, failed, stop } = useQuestion();
  const conversation = useConversation(pending ? undefined : conversationId);
  const retry = useSendTurn(conversationId, () => {});
  const [local, setLocal] = useState<Local>();
  const [last, setLast] = useState<Asked>();
  const picked = page?.context.entities.filter(({ selected }) => selected) ?? [];
  const suggestions = useSuggestions(page?.host.appId, picked.length);

  usePageActionWaits({
    conversationId,
    turn,
    pageId: page?.pageId,
    run: host?.runAction,
  });

  /** Asks her: a page that searches itself is asked first, and then nothing of it leaves. */
  const send = ({ text, attach }: Asked, withoutPage = false) => {
    setLocal(undefined);
    setLast({ text, attach });
    void ask({ text, attach, ...(page && !withoutPage && { page }) }).catch(() => undefined);
  };
  const submit = async (asked: Asked) => {
    if (!page?.context.localSearch || !host) return send(asked);
    setLocal({ state: 'searching', asked });
    const { locked, results } = await host.searchLocally(asked.text);
    const [result] = results;
    if (locked) setLocal({ state: 'locked', asked });
    else if (result) setLocal({ state: 'found', asked, result });
    else send({ ...asked, attach: [] }, true);
  };

  const asked = useRef<AnswerPanelProps['question']>(undefined);
  const latestSubmit = useRef(submit);
  latestSubmit.current = submit;
  const awake = capabilities.data !== undefined && !asleep;
  useEffect(() => {
    if (!question || !awake || asked.current === question) return;
    asked.current = question;
    void latestSubmit.current(question);
  }, [question, awake]);

  const [signingIn, setSigningIn] = useState(false);
  const signedOut = [failed, retry.error].some(
    (error) => error instanceof ApiError && error.status === 401,
  );
  const lastAsked = useRef(last);
  lastAsked.current = last;
  // Signed in again in the other window: the panel goes on by itself.
  useEffect(() => {
    if (!signingIn || !signedOut) return;
    const again = () => {
      if (lastAsked.current) void latestSubmit.current(lastAsked.current);
    };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [signingIn, signedOut]);

  const attach = attachedOf(picked);
  const message =
    turn.answer ??
    (pending || turn.running
      ? undefined
      : conversation.messages.findLast(({ role }) => role === 'assistant'));
  const running = pending || turn.running;
  const goOn = conversationId
    ? [{ label: t.panel.continue, onAct: () => onContinue(conversationId) }]
    : [];
  const stopping = { label: t.panel.stop, onAct: () => void stop() };

  if (signedOut) {
    const signIn = () => {
      openSignIn(
        new URL(
          withReturnTo(CORE_PAGE_PATHS.signIn, CORE_PAGE_PATHS.barSignedIn),
          window.location.origin,
        ).href,
      );
      setSigningIn(true);
    };
    return (
      <Answer state="waits" actions={[{ label: t.panel.signIn, onAct: signIn }]}>
        <p>{t.panel.signedOut}</p>
      </Answer>
    );
  }

  if (asleep && question) {
    return (
      <Answer state="asleep">
        <OfflineAnswer reason={asleep} query={question.text} onNavigate={onNavigate} />
      </Answer>
    );
  }

  if (local && local.state !== 'searching' && host && page) {
    const name = page.host.name;
    if (local.state === 'locked') {
      return (
        <Answer actions={[{ label: t.panel.unlock(name), onAct: () => onNavigate(page.host.url) }]}>
          <p>{t.panel.passLocked(name)}</p>
        </Answer>
      );
    }
    const { result } = local;
    const open = () => {
      if (result.path) onNavigate(new URL(result.path, page.host.url).href);
      else if (result.command) host.runCommand(result.command, local.asked.text);
    };
    return (
      <Answer
        actions={[
          { label: t.panel.open, onAct: open },
          { label: t.panel.anyway, onAct: () => send({ ...local.asked, attach: [] }, true) },
        ]}
      >
        <p>{t.panel.passFound(name, result.title)}</p>
      </Answer>
    );
  }

  if (!question && !last && !local) {
    return (
      <QuickPanel
        seen={[
          ...picked.slice(0, NAMED).map(({ id, title }) => ({ id, label: title })),
          ...(picked.length > NAMED ? [{ id: 'more', label: t.more(picked.length - NAMED) }] : []),
        ]}
        questions={suggestions}
        prompt={picked.length > 0 ? t.panel.withThis : t.panel.help}
        onAsk={(text) => void submit({ text, attach })}
      />
    );
  }

  if (failed) {
    return (
      <Answer
        state="waits"
        actions={[{ label: t.panel.tryAgain, onAct: () => last && send(last) }, ...goOn]}
      >
        <p className="font-medium">{t.panel.failed}</p>
        <p>{t.errors.unknown}</p>
      </Answer>
    );
  }

  const status = message?.metadata?.status;
  if (!message || (running && !shows(message))) {
    return (
      <QuickPanel
        seen={[]}
        questions={[]}
        onAsk={() => {}}
        working
        activity={activityOf(turn.answer, ARTEMIS_CLIENT_MESSAGES[locale].activity)}
        onStop={() => void stop()}
      />
    );
  }

  const again = () => retry.mutate({ kind: 'retry', messageId: message.id });
  return (
    <Answer
      state={running ? 'thinks' : 'shows'}
      actions={[
        ...(running ? [stopping] : []),
        ...(status === 'stopped' ? [{ label: t.panel.again, onAct: again }] : []),
        ...(status === 'failed' ? [{ label: t.panel.tryAgain, onAct: again }] : []),
        ...goOn,
      ]}
    >
      {conversationId && (
        <AnswerBody
          message={message}
          conversationId={conversationId}
          onNavigate={onNavigate}
          onChoose={(text) => void submit({ text, attach: [] })}
        />
      )}
      {status === 'stopped' && <p className="text-grey">{t.panel.stopped}</p>}
      {status === 'failed' && (
        <>
          <p className="font-medium">{t.panel.failed}</p>
          <p>{t.errors[message.metadata?.error ?? 'unknown']}</p>
        </>
      )}
    </Answer>
  );
}
