import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { z } from 'zod';

export const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const KEY_LENGTH = 32;
const deriveKey = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

export type User = { id: string; name: string; email: string };
export class AccountError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(200));
export const signUpSchema = z.strictObject({
  name: z.string().trim().min(1, 'Enter your name.').max(100),
  email,
  password: z.string().min(10, 'Use at least 10 characters for your password.').max(200),
});
export const signInSchema = z.strictObject({ email, password: z.string().max(200) });

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await deriveKey(password, salt, KEY_LENGTH)).toString('base64')}`;
}
async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(':').map(part => Buffer.from(part, 'base64'));
  return timingSafeEqual(await deriveKey(password, salt, KEY_LENGTH), key);
}
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
// Checked when the email is unknown, so both kinds of failure take the same time.
const decoy = hashPassword(randomUUID());

export class Accounts {
  private db: DatabaseSync;
  private openSignUp: boolean;
  private now: () => number;
  private failures = new Map<string, { count: number; since: number }>();

  constructor(db: DatabaseSync, options: { openSignUp?: boolean; now?: () => number } = {}) {
    this.db = db;
    this.openSignUp = options.openSignUp ?? false;
    this.now = options.now ?? Date.now;
  }

  /** The first person can always sign up; after that only when the owner allows it. */
  canSignUp(): boolean {
    return this.openSignUp || !this.db.prepare('SELECT 1 FROM users LIMIT 1').get();
  }

  async signUp(input: unknown): Promise<{ user: User; token: string }> {
    const { password, ...details } = signUpSchema.parse(input);
    if (!this.canSignUp()) throw new AccountError('New accounts are turned off here.', 403);
    const hash = await hashPassword(password);
    const user = { id: randomUUID(), ...details };
    // One statement checks and inserts, so two first sign-ups at once cannot both succeed.
    const result = this.db.prepare(`
      INSERT INTO users (id, email, name, password, created_at)
      SELECT ?, ?, ?, ?, ? WHERE ? = 1 OR NOT EXISTS (SELECT 1 FROM users)
      ON CONFLICT (email) DO NOTHING
    `).run(user.id, user.email, user.name, hash, this.now(), this.openSignUp ? 1 : 0);
    if (Number(result.changes) !== 1) {
      throw this.canSignUp() ? new AccountError('An account with this email already exists.', 409) : new AccountError('New accounts are turned off here.', 403);
    }
    return { user, token: this.startSession(user.id) };
  }

  async signIn(input: unknown, client: string): Promise<{ user: User; token: string }> {
    const { email, password } = signInSchema.parse(input);
    const key = `${client} ${email}`;
    this.countAttempt(key);
    const row = this.db.prepare('SELECT id, name, email, password FROM users WHERE email = ?').get(email);
    const valid = await passwordMatches(password, row ? String(row.password) : await decoy);
    if (!row || !valid) throw new AccountError('Email or password is incorrect.', 401);
    this.failures.delete(key);
    const user = { id: String(row.id), name: String(row.name), email: String(row.email) };
    return { user, token: this.startSession(user.id) };
  }

  /** Counts before checking the password, so parallel guesses cannot slip past the limit. */
  private countAttempt(key: string) {
    const now = this.now();
    for (const [k, v] of this.failures) if (now - v.since >= ATTEMPT_WINDOW_MS) this.failures.delete(k);
    const entry = this.failures.get(key) ?? { count: 0, since: now };
    if (entry.count >= MAX_ATTEMPTS) throw new AccountError('Too many attempts. Wait 15 minutes, then try again.', 429);
    this.failures.set(key, { ...entry, count: entry.count + 1 });
  }

  private startSession(userId: string): string {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(this.now());
    this.db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), userId, this.now() + SESSION_MS);
    return token;
  }

  userFor(token: string | undefined): User | null {
    if (!token) return null;
    const row = this.db.prepare(`
      SELECT users.id, users.name, users.email FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE token_hash = ? AND expires_at > ?
    `).get(hashToken(token), this.now());
    return row ? { id: String(row.id), name: String(row.name), email: String(row.email) } : null;
  }

  signOut(token: string | undefined) {
    if (token) this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  }
}
