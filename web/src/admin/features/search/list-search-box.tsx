import { SearchBox } from '@ismou-workspace/ui';
import { useListSearch } from './use-list-search';

export interface ListSearchBoxProps {
  /** Names what it filters ("Search users"): its placeholder and its accessible name. */
  label: string;
}

/** Filters the list of the page, in its header: the query stays in the address (`?q=`). */
export function ListSearchBox({ label }: ListSearchBoxProps) {
  const { query, setQuery } = useListSearch();

  return (
    <SearchBox
      value={query}
      onValueChange={setQuery}
      placeholder={label}
      label={label}
      className="w-72 max-w-full"
    />
  );
}
