import { useCallback, useEffect, useRef, useState } from 'react';
import { localDate } from '../../core/dates.ts';
import { snapshotSchema } from '../../core/model.ts';
import type { OperationType, Snapshot } from '../../core/model.ts';
import { api, RequestError } from './api.ts';

type Entry = { revision: number; operation: { id: string; type: OperationType; date: string; payload: unknown } };
const message = (error: unknown, fallback: string) => error instanceof RequestError ? error.message : fallback;

/** Loads the kitchen and saves one entry at a time. An unconfirmed save must be retried before anything else. */
export function useKitchen(date: string, onSignedOut: () => void) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'unconfirmed'>('loading');
  const [error, setError] = useState('');
  const pending = useRef<Entry | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const next = snapshotSchema.parse(await api('/api/kitchen'));
      setSnapshot(current => current && current.revision > next.revision ? current : next);
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) { onSignedOut(); return; }
      setError(message(e, 'Could not reach the server. Check that Daybatch is running, then try again.'));
    }
    setStatus('ready');
  }, [onSignedOut]);

  useEffect(() => { void load(); }, [load]);

  async function send(entry: Entry): Promise<boolean> {
    pending.current = entry;
    setStatus('saving');
    setError('');
    try {
      setSnapshot(snapshotSchema.parse(await api('/api/kitchen', entry)));
      pending.current = null;
      setStatus('ready');
      return true;
    } catch (e) {
      if (!(e instanceof RequestError) || e.status >= 500) {
        setStatus('unconfirmed');
        setError('We could not confirm this save. Retry it before adding anything else; it will only be counted once.');
        return false;
      }
      pending.current = null;
      if (e.status === 401) { onSignedOut(); return false; }
      if (e.status === 409) await load(); else setStatus('ready');
      setError(e.message);
      return false;
    }
  }

  return {
    snapshot, status, error, setError,
    busy: status !== 'ready',
    reload: () => { setError(''); return load(); },
    retry: async () => pending.current ? send(pending.current) : false,
    save: async (type: OperationType, payload: unknown) => {
      if (!snapshot || pending.current || status !== 'ready') return false;
      return send({ revision: snapshot.revision, operation: { id: crypto.randomUUID(), type, date, payload } });
    },
  };
}

/** Today's date, kept current when the page stays open overnight. */
export function useToday() {
  const [today, setToday] = useState(() => localDate());
  useEffect(() => {
    const check = () => setToday(localDate());
    const timer = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);
  return today;
}
