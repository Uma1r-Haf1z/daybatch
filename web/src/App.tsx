import { useCallback, useEffect, useState } from 'react';
import { api } from './api.ts';
import type { User } from './api.ts';
import KitchenApp from './KitchenApp.tsx';
import SignIn from './SignIn.tsx';

type Session = { user: User | null; canSignUp: boolean };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try { setSession(await api<Session>('/api/session')); } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (failed) return <main className="center-screen"><h1>Daybatch is not answering</h1><p>Check that the server is running, then try again.</p><button className="button primary" onClick={load}>Try again</button></main>;
  if (!session) return <main className="center-screen" aria-busy="true"><p>Opening Daybatch…</p></main>;
  if (!session.user) return <SignIn canSignUp={session.canSignUp} onSignedIn={load} />;
  return <KitchenApp key={session.user.id} user={session.user} onSignedOut={load} />;
}
