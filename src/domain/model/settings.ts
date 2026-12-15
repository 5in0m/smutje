// Default settings; every name and number here is data the household can change later (ARCHITECTURE.md §6, ADR-008).
import { defaultOccasionTypes } from './occasion-types.ts';
import { defaultHealth, defaultPlanWeights, type Settings } from './schema.ts';

export { defaultOccasionTypes };

export const defaultSettings: Settings = {
  meals: [
    {
      id: 'fruehstueck',
      name: 'Frühstück',
      planned: false,
      from: '07:30',
      to: '08:00',
      latest: '08:00',
    },
    { id: 'mittag', name: 'Mittag', planned: false, from: '12:30', to: '13:00', latest: '13:00' },
    {
      id: 'abend',
      name: 'Abend',
      planned: true,
      from: '18:00',
      to: '19:00',
      latest: '19:00',
      cookMinutes: [45, 45, 45, 45, 45, 90, 90],
    },
  ],
  weekStart: 1,
  weekView: 'today',
  soonDays: 3,
  locations: [
    { id: 'kuehlschrank', name: 'Kühlschrank' },
    { id: 'tiefkuehler', name: 'Tiefkühler' },
    { id: 'vorratsschrank', name: 'Vorratsschrank' },
    { id: 'bad', name: 'Bad' },
    { id: 'haushaltsschrank', name: 'Haushaltsschrank' },
  ],
  aiMonthlyBudgetEur: 5,
  householdPersons: 2,
  scaling: { linearUpTo: 5, extraPersonFactor: 0.8 },
  currency: 'EUR',
  openFoodFacts: false,
  leftoverDays: 3,
  frozenDays: 120,
  unknownRecipeMinutes: 45,
  planWeights: defaultPlanWeights,
  aiPlanning: false,
  health: defaultHealth,
  tripDefaults: { time: '10:00', minutes: 60 },
  timeZone: 'Europe/Berlin',
  occasionTypes: defaultOccasionTypes,
};
