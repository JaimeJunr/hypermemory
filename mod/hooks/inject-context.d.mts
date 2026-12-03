// Tipos do hook de comando em JavaScript puro (inject-context.mjs), para os testes e o tsc.
export interface HookInput {
  readonly hook_event_name: string;
  readonly session_id: string;
  readonly cwd: string;
  readonly source?: string;
}

export function summaryPath(home: string, cwd: string, sessionId: string): string;
export function contextFor(input: HookInput, home: string): string | undefined;
export function answer(raw: string, home: string): string;
export const DELIVERED: string;
export function eventLine(
  at: number,
  event: string,
  session: string,
  project: string,
  fields: Readonly<Record<string, unknown>>,
): string;
export function eventsPath(home: string, sessionId: string): string;
