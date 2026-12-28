/*
 * At an IP address, where no subdomain can be had, each app the core runs takes a port of its
 * own: an origin of its own all the same (A14).
 */

export interface PortRange {
  first: number;
  last: number;
}

/** `APP_PORTS` unless said otherwise. */
export const DEFAULT_APP_PORTS: PortRange = { first: 8100, last: 8149 };
