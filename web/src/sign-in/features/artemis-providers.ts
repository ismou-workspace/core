import type {
  SettingsAction,
  SettingsBlock,
  SettingsField,
  SettingsPage,
} from '@ismou-workspace/contracts';

/** The action of the page with this id, wherever its blocks hold it. */
export function findAction(page: SettingsPage, id: string): SettingsAction | undefined {
  const search = (blocks: readonly SettingsBlock[]): SettingsAction | undefined => {
    for (const block of blocks) {
      if ('actions' in block) {
        const found = block.actions?.find((action) => action.id === id);
        if (found) return found;
      }
      if (block.block === 'notice' && block.action?.id === id) return block.action;
      if (block.block === 'section' && block.blocks) {
        const found = search(block.blocks);
        if (found) return found;
      }
    }
    return undefined;
  };
  return search(page.blocks);
}

/** The fields of a provider's form. */
export function fieldsOf(blocks: readonly SettingsBlock[]): SettingsField[] {
  return blocks.flatMap((block) => (block.block === 'section' ? (block.fields ?? []) : []));
}
