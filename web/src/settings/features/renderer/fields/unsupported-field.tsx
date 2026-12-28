import { useMessages } from '../../../../translations';

/** A kind this Ismou doesn't know, and the app said nothing older of it. */
export function UnsupportedField() {
  return <p className="py-3 text-grey">{useMessages().renderer.needsNewer}</p>;
}
