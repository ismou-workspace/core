import { useLocale, useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, DatePicker, Dialog } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import { daysAgo, KEPT_DAYS } from './filters';

export function RangeDialog({
  from,
  to,
  onClose,
  onShow,
}: {
  from: Date | undefined;
  to: Date | undefined;
  onClose: () => void;
  onShow: (from: Date, to: Date) => void;
}) {
  const t = useMessages().activity;
  const shared = useSharedMessages().common;
  const locale = useLocale();
  const oldest = daysAgo(KEPT_DAYS - 1);
  const [start, setStart] = useState(from ?? daysAgo(6));
  const [end, setEnd] = useState(to ?? daysAgo(0));
  const [asked, setAsked] = useState(false);
  const tooOld =
    start < oldest
      ? t.tooOld(new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(oldest))
      : undefined;
  const order = end < start ? t.order : undefined;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.custom}
      actions={
        <>
          <Button onClick={onClose}>{shared.cancel}</Button>
          <Button
            variant="ink"
            onClick={() => {
              setAsked(true);
              if (!tooOld && !order) onShow(start, end);
            }}
          >
            {t.show}
          </Button>
        </>
      }
    >
      <DatePicker
        label={t.from}
        value={start}
        onChange={setStart}
        error={asked ? tooOld : undefined}
      />
      <DatePicker label={t.to} value={end} onChange={setEnd} error={asked ? order : undefined} />
    </Dialog>
  );
}
