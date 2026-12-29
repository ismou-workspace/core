import { AppAccount } from '@ismou-workspace/app-react';
import { AppPage, PageState } from '@ismou-workspace/ui';
import { CoreBar } from '../../core-bar';
import { useGoBack } from './use-go-back';

/** An address nothing answers to, inside the signed-in frame: the account and the bar stay. */
export function PageNotFoundPage() {
  const goBack = useGoBack();
  return (
    <AppPage tint="none" account={<AppAccount />} bar={<CoreBar />}>
      <PageState state="pageNotFound" action={{ onAct: goBack }} />
    </AppPage>
  );
}
