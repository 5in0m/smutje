// Booking a sent batch of shopping events: which purchases and pantry items it creates, once per line, idempotent over the event id (ADR-011, ADR-012, ADR-013, ADR-028).
import { measuresOf } from '../foods/measures.ts';
import { convertFor } from './measure.ts';
import { itemInFill } from './package.ts';
import { locationFor } from './pantry.ts';
import { countUnitOf } from './units.ts';
import type {
  Food,
  PantryItem,
  Product,
  Purchase,
  Settings,
  ShoppingEvent,
  ShoppingLine,
  ShoppingList,
} from './schema.ts';

export interface BookingLine {
  eventId: string;
  line: ShoppingLine;
  again: boolean;
  /** False: the purchase counts, but no pantry item follows (E8, ADR-046). */
  toPantry: boolean;
}

/** A pantry item before the server gives it an id. */
export type NewPantryItem = Omit<PantryItem, 'id'>;

/**
 * Amount and unit of a bought line: whole packs in the fill when the line has a product with a pack,
 * packs counted in the count unit of a product without fill (ADR-048), else the need.
 */
function boughtAmount(line: ShoppingLine): { amount?: number; unit?: PantryItem['unit'] } {
  if (line.pack !== undefined && line.packs !== undefined) {
    return { amount: Math.round(line.packs * line.pack.amount * 100) / 100, unit: line.pack.unit };
  }
  if (line.packs !== undefined && line.productId !== undefined) {
    return { amount: line.packs, unit: countUnitOf(line.packUnit ?? 'packung') };
  }
  return {
    ...(line.amount === undefined ? {} : { amount: line.amount }),
    ...(line.unit === undefined ? {} : { unit: line.unit }),
  };
}

function purchaseOf(booking: BookingLine, today: string): Purchase {
  const { line } = booking;
  const { amount, unit } = boughtAmount(line);
  const total =
    line.packs !== undefined && line.unitPriceCents !== undefined
      ? line.packs * line.unitPriceCents
      : undefined;
  return {
    id: booking.eventId,
    date: today,
    name: line.name,
    ...(line.foodId === undefined ? {} : { foodId: line.foodId }),
    ...(line.productId === undefined ? {} : { productId: line.productId }),
    amount: amount ?? 1,
    ...(amount === undefined || unit === undefined ? {} : { unit }),
    ...(line.packs === undefined ? {} : { packs: line.packs }),
    ...(total === undefined ? {} : { totalCents: total }),
    origin: 'shopping',
  };
}

/**
 * A line without a pack comes in the unit the pantry already holds for the food (first item with an
 * amount, by id), when the need converts over the food's measures (K6, ADR-057).
 */
function inPantryUnit(
  line: ShoppingLine,
  bought: { amount?: number; unit?: PantryItem['unit'] },
  food: Food | undefined,
  pantry: readonly PantryItem[],
): { amount?: number; unit?: PantryItem['unit'] } {
  const packed =
    line.packs !== undefined && (line.pack !== undefined || line.productId !== undefined);
  if (packed || line.foodId === undefined || bought.amount === undefined) return bought;
  const held = pantry
    .filter((p) => p.foodId === line.foodId && p.amount !== undefined && p.unit !== undefined)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
  if (held?.unit === undefined || held.unit === bought.unit) return bought;
  const converted = convertFor(bought.amount, bought.unit, held.unit, measuresOf(food));
  if (converted === undefined) return bought;
  return { amount: Math.round(converted * 100) / 100, unit: held.unit };
}

function pantryItemOf(
  line: ShoppingLine,
  foods: readonly Food[],
  settings: Settings,
  pantry: readonly PantryItem[],
  products: readonly Product[],
): NewPantryItem {
  const food = foods.find((f) => f.id === line.foodId);
  const { amount, unit } = inPantryUnit(line, boughtAmount(line), food, pantry);
  const item: NewPantryItem = {
    name: line.name,
    ...(line.foodId === undefined ? {} : { foodId: line.foodId }),
    ...(line.productId === undefined ? {} : { productId: line.productId }),
    ...(amount === undefined ? {} : { amount }),
    ...(unit === undefined ? {} : { unit }),
    locationId: locationFor(food ?? { aisle: line.aisle }, settings.locations),
  };
  // A product with fill goes into the pantry in the fill, even if the list is older than the fill (ADR-071).
  return itemInFill(
    item,
    products.find((p) => p.id === line.productId),
  );
}

/**
 * Which purchases and pantry items a batch of sent events books. An accepted `bought` event books
 * when no purchase with its id exists and no other event of the same line has booked yet, unless it
 * says `again` („Beide haben gekauft“). With `toPantry: false` it books the purchase only, and the line counts as booked all the same (ADR-046). An event with `via: 'basket'` never books: the basket did. The date is the day the server took it, never the device clock.
 */
export function planBooking(input: {
  accepted: readonly ShoppingEvent[];
  eventsBefore: readonly ShoppingEvent[];
  list: ShoppingList;
  products: readonly Product[];
  foods: readonly Food[];
  pantry: readonly PantryItem[];
  settings: Settings;
  today: string;
  existingPurchaseIds: ReadonlySet<string>;
}): { bookings: BookingLine[]; purchases: Purchase[]; pantryItems: NewPantryItem[] } {
  const lines = new Map(input.list.lines.map((line) => [line.key, line]));
  // A line the basket ticked off is already in the pantry (ADR-028).
  const bookedKeys = new Set(
    input.eventsBefore
      .filter(
        (event) =>
          event.status === 'bought' &&
          (event.via === 'basket' || input.existingPurchaseIds.has(event.id)),
      )
      .map((event) => event.key),
  );
  const bookings: BookingLine[] = [];
  for (const event of input.accepted) {
    if (event.status !== 'bought' || event.via === 'basket') continue;
    if (input.existingPurchaseIds.has(event.id)) continue;
    const line = lines.get(event.key);
    if (line === undefined) continue;
    const again = event.again === true;
    if (bookedKeys.has(event.key) && !again) continue;
    bookedKeys.add(event.key);
    bookings.push({ eventId: event.id, line, again, toPantry: event.toPantry !== false });
  }
  return {
    bookings,
    purchases: bookings.map((booking) => purchaseOf(booking, input.today)),
    pantryItems: bookings
      .filter((booking) => booking.toPantry)
      .map((booking) =>
        pantryItemOf(booking.line, input.foods, input.settings, input.pantry, input.products),
      ),
  };
}
