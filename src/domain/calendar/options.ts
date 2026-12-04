// What a calendar export or feed shows: categories, how much detail, the cook alarm, and the date window of the feed (T2, P13, ADR-023).
import { z } from 'zod';

const unique = (list: readonly unknown[]): boolean => new Set(list).size === list.length;

export const CALENDAR_CATEGORIES = ['meals', 'shopping', 'occasions'] as const;
export const CALENDAR_DETAILS = ['title', 'ingredients', 'shopping'] as const;
export const calendarOptionsSchema = z.strictObject({
  categories: z
    .array(z.enum(CALENDAR_CATEGORIES))
    .min(1)
    .max(3)
    .refine(unique, { error: 'duplicate-category' }),
  details: z.enum(CALENDAR_DETAILS),
  cookAlarm: z.boolean(),
});
export type CalendarOptions = z.infer<typeof calendarOptionsSchema>;
export type CalendarCategory = (typeof CALENDAR_CATEGORIES)[number];
export type CalendarDetails = (typeof CALENDAR_DETAILS)[number];
export const CALENDAR_WINDOW = { pastDays: 28, futureDays: 56, occasionDays: 365 } as const;
