import { Bubble } from '@ismou-workspace/ui';

/**
 * Artemis working, while nothing of her answer shows yet: her bubble holds three dots breathing
 * the pace of the app's skeletons (`animate-bone`), one after the other. Reduced motion stills
 * them with every other animation.
 */
export function TypingBubble({ label }: { label: string }) {
  return (
    <Bubble from="her">
      <span role="status" aria-label={label} className="flex items-center gap-1.5 py-0.5">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            aria-hidden
            className="size-2 animate-bone rounded-full"
            style={{ animationDelay: `${dot * 0.2}s` }}
          />
        ))}
      </span>
    </Bubble>
  );
}
