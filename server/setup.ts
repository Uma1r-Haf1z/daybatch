import { Accounts } from './accounts.ts';
import { createApi } from './api.ts';
import { openDatabase } from './database.ts';
import { KitchenStore } from './kitchens.ts';

export const host = process.env.HOST ?? '127.0.0.1';
export const port = Number(process.env.PORT ?? 4310);

/** Builds the API from environment settings. See the README for what each one does. */
export function apiFromEnvironment() {
  const db = openDatabase(process.env.DAYBATCH_DB ?? 'data/daybatch.sqlite');
  return createApi({
    accounts: new Accounts(db, { openSignUp: process.env.DAYBATCH_OPEN_SIGNUP === '1' }),
    kitchens: new KitchenStore(db),
    secureCookies: process.env.DAYBATCH_SECURE_COOKIES === '1',
  });
}
