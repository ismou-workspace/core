import type { EnrollmentWarningCode } from '@ismou-workspace/core-contracts';
import { Alert, AlertDescription, AlertTitle, Stack, Text } from '@ismou-workspace/ui';
import { ShieldCheckIcon, WarningIcon } from '@phosphor-icons/react';
import { useMessages } from '../../../translations';

export interface EnrollmentWarningsProps {
  warnings: readonly EnrollmentWarningCode[];
}

/** What the core noticed about the app, or a calm all-clear when nothing stands out. */
export function EnrollmentWarnings({ warnings }: EnrollmentWarningsProps) {
  const t = useMessages().admin.enrollment;
  if (warnings.length === 0) {
    return (
      <Text muted icon={<ShieldCheckIcon aria-hidden />}>
        {t.allClear}
      </Text>
    );
  }

  return (
    <Stack gap="sm">
      {warnings.map((warning) => (
        <Alert key={warning} variant="warning">
          <WarningIcon />
          <AlertTitle>{t.warnings[warning].title}</AlertTitle>
          <AlertDescription>{t.warnings[warning].description}</AlertDescription>
        </Alert>
      ))}
    </Stack>
  );
}
