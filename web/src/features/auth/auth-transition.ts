// A one-shot, in-memory flag: "this render follows a login or logout done in this tab".
// Focus management needs to tell that apart from a first page load (where moving focus would
// steal it from the browser's own handling, e.g. the address bar or a skip link). Module state is
// fine: it only lives in the browser tab and carries no data.
let pending = false;

export function markAuthTransition(): void {
  pending = true;
}

/** Returns true once per marked transition. */
export function consumeAuthTransition(): boolean {
  const was = pending;
  pending = false;
  return was;
}
