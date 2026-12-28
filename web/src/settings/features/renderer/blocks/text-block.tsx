import type { SettingsBlock } from '@ismou-workspace/contracts';
import { CodeBlock } from '@ismou-workspace/ui';

export function TextBlock({ block }: { block: Extract<SettingsBlock, { block: 'text' }> }) {
  if (block.format === 'code') return <CodeBlock code={block.text} />;
  return <p className="wrap-anywhere whitespace-pre-line px-7">{block.text}</p>;
}
