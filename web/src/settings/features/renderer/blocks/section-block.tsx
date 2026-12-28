import { type SettingsBlock, settingsWhenHolds } from '@ismou-workspace/contracts';
import { SettingGroup } from '@ismou-workspace/ui';
import { ActionRow } from '../actions/actions';
import { PageField } from '../fields/field';
import { useRenderer } from '../renderer-context';
import { Blocks } from './blocks';

/** Fields and the actions that go with them, on one card. */
export function SectionBlock({ block }: { block: Extract<SettingsBlock, { block: 'section' }> }) {
  const { values } = useRenderer();
  const fields = (block.fields ?? []).filter(
    (field) => field.kind === 'unsupported' || settingsWhenHolds(field.when, values),
  );
  const rows = [
    ...fields.map((field, index) => (
      <div key={'id' in field && typeof field.id === 'string' ? field.id : index} className="px-5">
        <PageField field={field} />
      </div>
    )),
    ...(block.actions ?? [])
      .slice()
      .sort((one, other) => Number(Boolean(one.tone)) - Number(Boolean(other.tone)))
      .filter((action) => settingsWhenHolds(action.when, values))
      .map((action) => <ActionRow key={action.id} action={action} />),
  ];
  return (
    <div className="grid grid-cols-1 gap-2">
      {block.title && (block.blocks?.length || !rows.length) ? (
        <h3 className="px-7 font-medium">{block.title}</h3>
      ) : null}
      {rows.length > 0 && (
        <SettingGroup {...(block.title && !block.blocks?.length && { label: block.title })}>
          {rows}
        </SettingGroup>
      )}
      {block.note && <p className="px-7 text-grey text-small">{block.note}</p>}
      {block.blocks && <Blocks blocks={block.blocks} />}
    </div>
  );
}
