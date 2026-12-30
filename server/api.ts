import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { DomainError } from '../core/engine.ts';
import { AccountError, SESSION_DAYS } from './accounts.ts';
import type { Accounts } from './accounts.ts';
import { CapacityError, ConflictError } from './kitchens.ts';
import type { KitchenStore } from './kitchens.ts';

const COOKIE = 'daybatch_session';
const MAX_BODY_BYTES = 1_800_000;
const writeSchema = z.strictObject({ revision: z.number().int().nonnegative(), operation: z.unknown() });

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function sessionToken(req: IncomingMessage): string | undefined {
  return req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}

/** Browsers always send Origin on cross-site writes, so a mismatch means another site made the request. */
function assertSameSite(req: IncomingMessage) {
  const { origin, host } = req.headers;
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) throw new HttpError(403, 'This request must come from this site.');
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new HttpError(415, 'Send application/json.');
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'This request is too large. The limit is 1.8 MB.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Could not read this data.'); }
}

export function errorResponse(error: unknown): { status: number; message: string } {
  if (error instanceof HttpError || error instanceof AccountError) return { status: error.status, message: error.message };
  if (error instanceof ConflictError) return { status: 409, message: error.message };
  if (error instanceof CapacityError) return { status: 413, message: error.message };
  if (error instanceof DomainError) return { status: 422, message: error.message };
  if (error instanceof z.ZodError) return { status: 422, message: [...new Set(error.issues.slice(0, 3).map(i => i.message))].join(' ') };
  return { status: 500, message: 'Something went wrong on the server. Your entry may not have been saved.' };
}

export type ApiOptions = { accounts: Accounts; kitchens: KitchenStore; secureCookies?: boolean };

export function createApi({ accounts, kitchens, secureCookies = false }: ApiOptions) {
  const setCookie = (res: ServerResponse, value: string, maxAge: number) =>
    res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`);

  type Route = (req: IncomingMessage, res: ServerResponse) => unknown;
  const routes: Record<string, Route> = {
    'GET /api/session': req => ({ user: accounts.userFor(sessionToken(req)), canSignUp: accounts.canSignUp() }),
    'POST /api/sign-up': async (req, res) => {
      const { user, token } = await accounts.signUp(await readJson(req));
      setCookie(res, token, SESSION_DAYS * 86_400);
      return { user };
    },
    'POST /api/sign-in': async (req, res) => {
      const { user, token } = await accounts.signIn(await readJson(req), req.socket.remoteAddress ?? '');
      setCookie(res, token, SESSION_DAYS * 86_400);
      return { user };
    },
    'POST /api/sign-out': (req, res) => {
      accounts.signOut(sessionToken(req));
      setCookie(res, '', 0);
      return { user: null };
    },
    'GET /api/kitchen': req => kitchens.read(requireUser(req)),
    'POST /api/kitchen': async req => {
      const userId = requireUser(req);
      const { revision, operation } = writeSchema.parse(await readJson(req));
      return kitchens.write(userId, revision, operation);
    },
  };

  function requireUser(req: IncomingMessage): string {
    const user = accounts.userFor(sessionToken(req));
    if (!user) throw new HttpError(401, 'Sign in to open your kitchen.');
    return user.id;
  }

  /** Answers /api requests; returns false for anything else. */
  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const path = (req.url ?? '/').split('?')[0];
    if (!path.startsWith('/api/')) return false;
    try {
      const route = routes[`${req.method} ${path}`];
      if (!route) {
        const known = Object.keys(routes).some(key => key.endsWith(` ${path}`));
        throw new HttpError(known ? 405 : 404, known ? 'Method not allowed.' : 'Not found.');
      }
      if (req.method === 'POST') assertSameSite(req);
      send(res, 200, await route(req, res));
    } catch (error) {
      const { status, message } = errorResponse(error);
      if (status === 500) console.error(error);
      // The rest of an oversized upload is not worth reading.
      if (status === 413) res.setHeader('Connection', 'close');
      send(res, status, { error: message });
    }
    return true;
  };
}
