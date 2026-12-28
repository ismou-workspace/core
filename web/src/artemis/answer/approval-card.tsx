import type {
  Approval,
  ApprovalDecision,
  ApprovalOutcome,
  Wait,
} from '@ismou-workspace/artemis-contracts';
import { useApproval } from '@ismou-workspace/artemis-contracts/client';
import { Confirmation, type ConfirmationEnd, Proposal } from '@ismou-workspace/ui';
import { useEffect, useRef } from 'react';
import { type AnswerMessages, useAnswerMessages } from './translations';

export interface ApprovalCardProps {
  conversationId: string;
  wait: Wait;
  /** How it ended; `null` while it waits. */
  outcome: ApprovalOutcome | null;
  onNavigate?: ((url: string) => void) | undefined;
}

const ENDS: Record<ApprovalOutcome, ConfirmationEnd> = {
  allowed: 'done',
  'allowed-rest': 'all',
  always: 'always',
  denied: 'refused',
  expired: 'unanswered',
  edited: 'edited',
  superseded: 'superseded',
};

/** The words of the effect: a `change` that acts on nothing yet adds. */
const wordsOf = ({ effect, adds }: Approval, t: AnswerMessages['approval']) =>
  t[effect === 'change' && adds ? 'add' : effect];

/** What Artemis is about to do, to agree to or not. Enter alone never agrees. */
export function ApprovalCard(props: ApprovalCardProps) {
  const { wait } = props;
  return wait.kind === 'approval' ? <Card {...props} wait={wait} approval={wait.approval} /> : null;
}

function Card({
  conversationId,
  wait,
  approval,
  outcome,
  onNavigate,
}: ApprovalCardProps & { approval: Approval }) {
  const t = useAnswerMessages().approval;
  const { decide, pending, failed } = useApproval(conversationId, wait);
  const words = wordsOf(approval, t);
  const title = words.title(approval.title);
  const open = outcome === null;
  const root = useRef<HTMLDivElement>(null);

  // The focus goes to what is asked, never to a button.
  useEffect(() => {
    if (open) root.current?.focus();
  }, [open]);

  const answer = async (decision: ApprovalDecision) => {
    const result = await decide(decision);
    if (result?.goTo) (onNavigate ?? ((url) => window.location.assign(url)))(result.goTo);
  };
  const about = {
    media: approval.app.iconUrl ? { app: approval.app.iconUrl } : { icon: 'squares-four' },
    label: t.in(approval.typeName, approval.app.name),
  };
  const changes = approval.rows.map(({ label, before, after }) => ({
    label,
    ...(before !== null && { before }),
    after: after ?? t.empty,
  }));
  const edit = approval.canEdit ? () => void answer('edit') : undefined;

  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of the card and its words, not of a form.
    <div ref={root} role="group" aria-label={title} tabIndex={-1} className="grid gap-2">
      {open && approval.kind === 'proposal' ? (
        <Proposal
          to={approval.recipients ? t.to(approval.recipients) : about.label}
          verb={words.verb}
          onAct={() => void answer('allow')}
          busy={pending}
          {...(edit && { onEdit: edit })}
        >
          <b className="block font-medium">{approval.title}</b>
          <dl className="mt-3 grid gap-3">
            {changes.map(({ label, after }) => (
              <div key={label}>
                <dt className="text-grey text-small">{label}</dt>
                <dd className="whitespace-pre-wrap">{after}</dd>
              </div>
            ))}
          </dl>
        </Proposal>
      ) : (
        <Confirmation
          about={about}
          title={title}
          changes={changes}
          verb={words.verb}
          danger={approval.effect === 'destroy'}
          onAllow={() => void answer('allow')}
          onRefuse={() => void answer('deny')}
          onEdit={edit}
          {...(approval.canAllowRest && { onAllowAll: () => void answer('allow-rest') })}
          {...(approval.canAlwaysAllow && {
            always: { gesture: approval.toolName, onAllow: () => void answer('always') },
          })}
          busy={pending}
          {...(outcome && { end: ENDS[outcome] })}
        />
      )}
      {open && <p className="text-grey text-small">{t.expires}</p>}
      {open && failed && (
        <p role="alert" className="text-small">
          {t.notSent}
        </p>
      )}
    </div>
  );
}
