import type { Result, ResultGroup } from '@ismou-workspace/ui';

export type MediaProps = Result['media'];

/** A row of the bar and what choosing it does. */
export interface BarRow extends Result {
  run: (newTab: boolean) => void;
}

export interface BarGroup extends ResultGroup {
  results: BarRow[];
}
