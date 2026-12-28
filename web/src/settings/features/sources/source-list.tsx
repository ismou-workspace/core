import { Badge, List, Row } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useMessages } from '../../../translations';
import type { SourceRow } from './source-rows';

export function SourceList({ rows, children }: { rows: SourceRow[]; children?: ReactNode }) {
  const t = useMessages().account;
  const navigate = useNavigate();
  return (
    <List>
      {children}
      {rows.map(({ key, title, iconUrl, path, detail, status, unheard }) => {
        const said =
          unheard === 'silent' ? t.notResponding : unheard === 'unopened' ? t.notConnected : detail;
        return (
          <Row
            key={key}
            media={{ app: iconUrl }}
            title={title}
            {...(said && { detail: said })}
            {...(status && { end: <Badge tone={status.tone}>{status.label}</Badge> })}
            chevron
            href={path}
            onOpen={() => void navigate(path)}
          />
        );
      })}
    </List>
  );
}
