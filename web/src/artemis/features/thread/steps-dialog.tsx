import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, Dialog, Trace } from '@ismou-workspace/ui';
import {
  BookOpenIcon,
  BrainIcon,
  GlobeIcon,
  type Icon,
  ImageIcon,
  LightbulbIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  SparkleIcon,
  SquaresFourIcon,
  TerminalIcon,
  WrenchIcon,
} from '@phosphor-icons/react';
import { useArtemisMessages } from '../../translations';
import type { Step } from './steps';
import { useSteps } from './use-steps';

const ICONS: Record<Step['icon'], Icon> = {
  thought: LightbulbIcon,
  'find-entities': MagnifyingGlassIcon,
  read: BookOpenIcon,
  type: SquaresFourIcon,
  update: PencilSimpleIcon,
  'page-action': SquaresFourIcon,
  'web-search': MagnifyingGlassIcon,
  'web-fetch': GlobeIcon,
  terminal: TerminalIcon,
  write: PencilSimpleIcon,
  memory: BrainIcon,
  draw: ImageIcon,
  tool: WrenchIcon,
};

function Details({ step }: { step: Step }) {
  const t = useArtemisMessages();
  const blocks = [
    [t.command, step.command],
    [t.output, step.output],
    [t.files, step.files?.join('\n')],
  ] as const;
  return (
    <div className="grid min-w-0 gap-2 text-small">
      {step.thought && <p className="whitespace-pre-wrap">{step.thought}</p>}
      {blocks.map(
        ([label, value]) =>
          value && (
            <div key={label} className="grid min-w-0 gap-1">
              <p className="text-grey">{label}</p>
              <pre className="max-h-60 overflow-auto whitespace-pre-wrap">{value}</pre>
            </div>
          ),
      )}
      {step.sources && (
        <ul className="grid gap-1" aria-label={t.sources}>
          {step.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer" className="underline">
                {source.title ?? source.url}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const hasDetails = (step: Step) =>
  Boolean(step.thought || step.command || step.output || step.files || step.sources);

/** Everything an answer did, in order, with how long each step took. */
export function StepsDialog({
  message,
  onClose,
}: {
  message: ArtemisUIMessage;
  onClose: () => void;
}) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const steps = useSteps(message);
  // The decision model's choice of effort, asked before the first step.
  const effort = message.metadata?.effortChoice;
  return (
    <Dialog
      open
      wide
      title={t.steps}
      onClose={onClose}
      actions={<Button onClick={onClose}>{t.close}</Button>}
    >
      <Trace
        key={locale}
        steps={[
          ...(effort
            ? [
                {
                  id: `${message.id}:effort`,
                  icon: SparkleIcon,
                  label:
                    effort.level === null
                      ? t.effortDefault
                      : t.effortChosen(t.levels[effort.level]),
                  at: 0,
                  took: (Date.parse(effort.endedAt) - Date.parse(effort.startedAt)) / 1000,
                },
              ]
            : []),
          ...steps.map((step) => ({
            id: step.id,
            icon: ICONS[step.icon],
            label: step.open ? `${step.label} · ${t.inProgress}` : step.label,
            at: step.at,
            took: step.took,
            ...(step.error && { failed: step.error }),
            ...(hasDetails(step) && { details: <Details step={step} /> }),
          })),
        ]}
      />
    </Dialog>
  );
}
