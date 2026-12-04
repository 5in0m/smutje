// Request and answer formats of the accounts (admin), the own account and the people of the household (ADR-004, ADR-032).
import { z } from 'zod';
import { idSchema, personSchema } from '../model/schema.ts';
import { loginSchema, PASSWORD_MAX, passwordSchema, roleSchema } from './auth.ts';

const version = z.number().int().min(1);
const tx = z.number().int().min(1);
export const PERSON_NAME_MAX = 60;
const personName = z.string().trim().min(1).max(PERSON_NAME_MAX);

export const accountView = z.strictObject({
  id: idSchema,
  login: z.string(),
  role: roleSchema,
  name: z.string(),
  createdAt: z.iso.datetime(),
  /** The account of the session asking. */
  isSelf: z.boolean(),
});
export type AccountView = z.infer<typeof accountView>;

export const listAccountsResponse = z.strictObject({ accounts: z.array(accountView) });

export const createAccountRequest = z.strictObject({ login: loginSchema, name: personName });
export type CreateAccountRequest = z.infer<typeof createAccountRequest>;
/** The one-time password is only in this answer and in the one of a reset. */
export const createAccountResponse = z.strictObject({ account: accountView, password: z.string() });
export const passwordResponse = z.strictObject({ password: z.string() });

export const emptyRequest = z.strictObject({});
export const setRoleRequest = z.strictObject({ role: roleSchema });

/** `current` is loose on purpose: a wrong one is a failed try, not a malformed request. */
export const changePasswordRequest = z.strictObject({
  current: z.string().min(1).max(PASSWORD_MAX),
  next: passwordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequest>;

export const personView = z.strictObject({
  id: idSchema,
  name: z.string(),
  /** The account of this person, or `null` for a person without one (e.g. a child). */
  accountId: idSchema.nullable(),
  version,
});
export type PersonView = z.infer<typeof personView>;

export const listPeopleResponse = z.strictObject({ people: z.array(personView) });
export const createPersonRequest = z.strictObject({ name: personName });
export const renamePersonRequest = z.strictObject({ name: personName, version });
export const createPersonResponse = z.strictObject({ id: idSchema, version, tx });
export const renamePersonResponse = z.strictObject({ version, tx });
export const deletePersonResponse = z.strictObject({ tx });

/** One person with diet, dislikes and intolerances (M1). */
export const personResponse = z.strictObject({ person: personSchema, version });
/** The food lists are checked by the command, so that unknown foods become findings. */
export const updatePreferencesRequest = personSchema
  .pick({ diet: true, dislikes: true, intolerances: true })
  // Optional: a request without it keeps the stored value, so an old app in the cache deletes nothing (P40).
  // `sex` and `activity`: missing = unchanged, `null` removes the value (M13).
  .extend({
    version,
    avoidGroups: personSchema.shape.avoidGroups,
    sex: z.enum(['f', 'm']).nullable().optional(),
    activity: z.enum(['low', 'mid', 'high']).nullable().optional(),
  });
export const updatePreferencesResponse = z.strictObject({ version, tx });
export type UpdatePreferencesRequest = z.infer<typeof updatePreferencesRequest>;
