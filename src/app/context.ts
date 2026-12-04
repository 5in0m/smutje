// Who runs a command, when, and where new ids come from; the server fills it in (ARCHITECTURE.md §5).
export interface CommandContext {
  /** Account id of the session, or a fixed name such as `system` for commands on the server. */
  by: string;
  /** ISO timestamp. */
  now: string;
  newId: () => string;
}
