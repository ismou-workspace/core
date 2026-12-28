import { Notice } from '@ismou-workspace/ui';
import { useMessages } from '../../../../translations';

export function UnsupportedBlock() {
  return <Notice tone="neutral" title={useMessages().renderer.needsNewer} />;
}
