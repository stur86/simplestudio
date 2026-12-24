// Keeps the part for agents private: only programs on this computer can use it.

import { LOCAL_NAMES } from "../agent/protocol.ts";

/** The addresses of the own computer. */
const LOCAL_ADDRESS = /^(127\.|::1$|::ffff:127\.)/;

/**
 * Tell if a request comes from this computer, and not from another web site.
 *
 * The browser of the user is on this computer too, and any web site can make it send
 * requests to here. Thus the headers that a browser always sets must also be correct:
 * `Host` stops a site whose name leads to this computer, and `Origin` stops all others.
 *
 * @param address - The address of the sender, if it is known.
 */
export function isLocalRequest(request: Request, address: string | undefined): boolean {
  if (!address || !LOCAL_ADDRESS.test(address)) return false;
  const host = request.headers.get("host");
  if (!host || !LOCAL_NAMES.includes(host.replace(/:\d+$/, "").toLowerCase())) return false;
  const origin = request.headers.get("origin");
  return origin === null || origin.toLowerCase() === `http://${host.toLowerCase()}`;
}
