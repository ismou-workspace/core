import { Empty, usePageTitle } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { AdminCards, useAdminCards } from '../features/admin/admin-cards';

/** Administration's front: one card for each thing this account may look after. */
export function AdminPage() {
  const t = useMessages().admin;
  usePageTitle(t.title);
  const cards = useAdminCards();
  if (!cards.length) return <Empty title={t.nothingTitle}>{t.nothingText}</Empty>;
  return (
    <>
      <h1 className="sr-only">{t.title}</h1>
      <AdminCards cards={cards} />
    </>
  );
}
