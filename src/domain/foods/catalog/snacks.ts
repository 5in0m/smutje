// Catalog part: snacks (F6) (ADR-009, ADR-022; rules in docs/PLAN.md, Festlegungen von P24).
import type { Food } from '../../model/schema.ts';
import { year } from './year.ts';

// prettier-ignore
export const snacks: readonly Food[] = [
  { id: 'tortillachips', name: 'Tortilla-Chips', synonyms: ['tortillachips', 'nachochips', 'nacho chips'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'linsenchips', name: 'Linsenchips', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'kichererbsenchips', name: 'Kichererbsenchips', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'gemuesechips', name: 'Gemüsechips', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'bananenchips', name: 'Bananenchips', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'stapelchips', name: 'Stapelchips', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'kartoffelsticks', name: 'Kartoffelsticks', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'erdnuss-gesalzen', name: 'Erdnüsse gesalzen', synonyms: ['gesalzene erdnüsse', 'salzerdnüsse'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'erdnuss-ungesalzen', name: 'Erdnüsse ungesalzen', synonyms: ['ungesalzene erdnüsse'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'erdnuss-pikant', name: 'Erdnüsse pikant', synonyms: ['pikante erdnüsse', 'gewürzte erdnüsse', 'chili-erdnüsse'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'erdnuss-teigmantel', name: 'Erdnüsse im Teigmantel', synonyms: ['ofenerdnüsse'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'erdnussflips', name: 'Erdnussflips', synonyms: ['flips', 'erdnusslocken'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'cashew-gesalzen', name: 'Cashewkerne gesalzen', synonyms: ['gesalzene cashews'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'pistazie-gesalzen', name: 'Pistazien gesalzen', synonyms: ['gesalzene pistazien'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'mandel-gesalzen', name: 'Mandeln gesalzen', synonyms: ['gesalzene mandeln', 'salzmandeln'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'macadamia-gesalzen', name: 'Macadamia gesalzen', synonyms: ['gesalzene macadamias'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'kuerbiskerne-gesalzen', name: 'Kürbiskerne gesalzen', synonyms: ['gesalzene kürbiskerne'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'nussmischung', name: 'Nussmischung', synonyms: ['nussmix', 'gemischte nüsse'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'studentenfutter', name: 'Studentenfutter', synonyms: ['trail mix'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'salzbrezeln', name: 'Salzbrezeln', synonyms: ['mini-brezeln', 'salzbrezel'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'cracker', name: 'Cracker', synonyms: ['salzcracker', 'kräcker'], aisle: 'snacks', season: [], available: year(), diet: 'vegetarian' },
  { id: 'kaesegebaeck', name: 'Käsegebäck', synonyms: ['käsecracker', 'käsestangen'], aisle: 'snacks', season: [], available: year(), diet: 'vegetarian' },
  { id: 'reiscracker', name: 'Reiscracker', synonyms: ['senbei'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'reiswaffeln', name: 'Reiswaffeln', synonyms: ['reiswaffel'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'maiswaffeln', name: 'Maiswaffeln', synonyms: ['maiswaffel'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'popcorn', name: 'Popcorn', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'popcornmais', name: 'Popcornmais', synonyms: ['puffmais'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'wasabi-erbsen', name: 'Wasabi-Erbsen', synonyms: ['wasabierbsen'], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'grissini', name: 'Grissini', synonyms: [], aisle: 'snacks', season: [], available: year(), diet: 'vegan' },
  { id: 'knabbermischung', name: 'Knabbermischung', synonyms: ['partymix', 'snackmix'], aisle: 'snacks', season: [], available: year(), diet: 'vegetarian' },
  { id: 'trockenfleisch', name: 'Trockenfleisch', synonyms: ['beef jerky', 'jerky'], aisle: 'snacks', season: [], available: year(), diet: 'meat' },
];
