// Pure helpers of the avoided-groups choice under „Meine Vorlieben“: switch a group, switch one food as exception (M10, ADR-059).
import type { AllergenCode, AvoidGroup } from '../domain/model/schema.ts';

/** Group on without exceptions, or off. */
export function toggleGroup(value: readonly AvoidGroup[], group: AllergenCode): AvoidGroup[] {
  return value.some((g) => g.group === group)
    ? value.filter((g) => g.group !== group)
    : [...value, { group, except: [] }];
}

/** A food of an avoided group: unticked becomes an exception, ticked again removes it. */
export function toggleExcept(
  value: readonly AvoidGroup[],
  group: AllergenCode,
  foodId: string,
): AvoidGroup[] {
  return value.map((g) => {
    if (g.group !== group) return g;
    return {
      group,
      except: g.except.includes(foodId)
        ? g.except.filter((id) => id !== foodId)
        : [...g.except, foodId],
    };
  });
}

export const isGroupOn = (value: readonly AvoidGroup[], group: AllergenCode): boolean =>
  value.some((g) => g.group === group);

export const isExcepted = (
  value: readonly AvoidGroup[],
  group: AllergenCode,
  foodId: string,
): boolean => value.find((g) => g.group === group)?.except.includes(foodId) ?? false;
