// Which areas of the household external AI assistants may read; missing setting = all on (ADR-036).
import type { Settings } from '../model/schema.ts';
import { ALL_AREAS_ON, type AssistantArea } from './tools.ts';

export function assistantAreas(settings: Settings): Readonly<Record<AssistantArea, boolean>> {
  return settings.assistant ?? ALL_AREAS_ON;
}
