import { useEffect, useState } from 'react';
import { Check, LogOut, RefreshCw } from 'lucide-react';
import { backupText } from '../../core/export.ts';
import type { Kitchen } from '../../core/model.ts';
import { api } from './api.ts';
import type { User } from './api.ts';
import { Dialog } from './dialogs.tsx';
import type { DialogRequest } from './dialogs.tsx';
import { download, showDate } from './format.ts';
import { Insights } from './pages/Insights.tsx';
import { Log } from './pages/Log.tsx';
import { Menu } from './pages/Menu.tsx';
import { Settings } from './pages/Settings.tsx';
import { Stock } from './pages/Stock.tsx';
import { Today } from './pages/Today.tsx';
import { useKitchen, useToday } from './useKitchen.ts';

export type PageProps = {
  state: Kitchen;
  date: string;
  /** No entries can be made: something is saving, or the day is closed. */
  locked: boolean;
  busy: boolean;
  open: (request: DialogRequest) => void;
  save: ReturnType<typeof useKitchen>['save'];
};

const pages = { Today, Stock, Menu, Insights, Log, Settings };
type PageName = keyof typeof pages;

export default function KitchenApp({ user, onSignedOut }: { user: User; onSignedOut: () => void }) {
  const today = useToday();
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const date = chosenDate ?? today;
  const [page, setPage] = useState<PageName>('Today');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [notice, setNotice] = useState('');
  const kitchen = useKitchen(date, onSignedOut);
  const { snapshot, status, error, busy } = kitchen;

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!snapshot) {
    return <main className="center-screen" aria-busy={busy}>
      {error ? <><h1>Could not open your kitchen</h1><p role="alert">{error}</p><button className="button primary" onClick={kitchen.reload}>Try again</button></> : <p>Opening your kitchen…</p>}
    </main>;
  }

  const { state } = snapshot;
  const closed = state.days.some(d => d.date === date && d.status === 'closed');
  const finish = (saved: boolean) => { if (saved) { setDialog(null); setNotice('Saved'); } return saved; };
  const save: PageProps['save'] = async (type, payload) => finish(await kitchen.save(type, payload));
  const props: PageProps = {
    state, date, busy, save, locked: busy || closed,
    open: request => { kitchen.setError(''); setDialog(request); },
  };
  const Page = pages[page];

  async function signOut() {
    try { await api('/api/sign-out', {}); onSignedOut(); } catch { kitchen.setError('Could not sign out. Check your connection, then try again.'); }
  }

  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="top-bar">
      <p className="brand">Daybatch</p>
      <nav aria-label="Pages">{(Object.keys(pages) as PageName[]).map(name =>
        <button key={name} aria-current={page === name ? 'page' : undefined} onClick={() => setPage(name)}>{name}</button>)}
      </nav>
      <div className="top-actions">
        <span className="save-state" role="status">{status === 'saving' ? 'Saving…' : status === 'unconfirmed' ? 'Not confirmed' : notice && <><Check size={16} aria-hidden /> {notice}</>}</span>
        <button className="icon-button" aria-label="Refresh" title="Refresh" disabled={busy} onClick={kitchen.reload}><RefreshCw size={18} /></button>
        <button className="icon-button" aria-label={`Sign out ${user.name}`} title={`Sign out ${user.name}`} onClick={signOut}><LogOut size={18} /></button>
      </div>
    </header>
    <main id="main" tabIndex={-1}>
      {state.sample && <div className="notice"><p><strong>Sample kitchen.</strong> Everything here is made up, so try anything.</p><button className="button" disabled={busy} onClick={() => props.open({ type: 'reset' })}>Start my own kitchen</button></div>}
      {error && !dialog && <div className="alert" role="alert"><p>{error}</p>{status === 'unconfirmed' && <button className="button" onClick={async () => finish(await kitchen.retry())}>Retry save</button>}</div>}
      <div className="page-heading">
        <div><h1>{page === 'Today' ? showDate(date, { weekday: 'long', day: 'numeric', month: 'long' }) : page}</h1><p className="kitchen-name">{state.name}{closed ? ', closed for the day' : ''}</p></div>
        <label className="date-field">Working day
          <input type="date" value={date} min="2000-01-01" max={today} disabled={busy}
            onChange={e => { if (e.target.validity.valid && e.target.value) setChosenDate(e.target.value === today ? null : e.target.value); }} />
        </label>
      </div>
      <Page {...props} />
    </main>
    {dialog && <Dialog key={JSON.stringify([dialog.type, 'id' in dialog && dialog.id])} request={dialog} {...props} error={error} unconfirmed={status === 'unconfirmed'}
      saving={status === 'saving'} retry={async () => finish(await kitchen.retry())} close={() => setDialog(null)}
      backup={() => download(backupText(state), `daybatch-backup-${date}.json`, 'application/json')} />}
  </>;
}
