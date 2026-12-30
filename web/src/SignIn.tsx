import { useState } from 'react';
import type { SubmitEvent } from 'react';
import { shiftDate, weekStart, localDate } from '../../core/dates.ts';
import { api, RequestError } from './api.ts';
import { DayDot } from './DayDot.tsx';

export default function SignIn({ canSignUp, onSignedIn }: { canSignUp: boolean; onSignedIn: () => void }) {
  const [creating, setCreating] = useState(canSignUp);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api(creating ? '/api/sign-up' : '/api/sign-in', values);
      onSignedIn();
    } catch (e) {
      setError(e instanceof RequestError ? e.message : 'Could not reach the server. Try again.');
      setBusy(false);
    }
  }

  const monday = weekStart(localDate());
  return <main className="sign-in">
    <section className="sign-in-intro">
      <p className="brand">Daybatch</p>
      <h1>Know what to cook, what to use first and what went in the bin.</h1>
      <p>Record deliveries, prep and sales for a small kitchen. Daybatch uses the oldest safe batch first and shows what waste costs you each week.</p>
      <div className="week-strip" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <DayDot key={i} date={shiftDate(monday, i)} />)}</div>
    </section>
    <form className="panel sign-in-form" onSubmit={submit}>
      <h2>{creating ? 'Create your account' : 'Sign in'}</h2>
      {error && <p className="alert" role="alert">{error}</p>}
      {creating && <label>Your name<input name="name" autoComplete="name" required maxLength={100} /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength={200} /></label>
      <label>Password<input name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'} minLength={creating ? 10 : undefined} required maxLength={200} aria-describedby={creating ? 'password-help' : undefined} /></label>
      {creating && <p className="hint" id="password-help">At least 10 characters. There is no email reset, so keep it somewhere safe.</p>}
      <button className="button primary" disabled={busy}>{creating ? 'Create account' : 'Sign in'}</button>
      {canSignUp && <button type="button" className="link" onClick={() => { setCreating(!creating); setError(''); }}>{creating ? 'I already have an account' : 'Create an account'}</button>}
    </form>
  </main>;
}
