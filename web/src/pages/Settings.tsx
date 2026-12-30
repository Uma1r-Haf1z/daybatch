import { useState } from 'react';
import { backupText, parseBackup } from '../../../core/export.ts';
import { CURRENCIES } from '../../../core/model.ts';
import { download } from '../format.ts';
import type { PageProps } from '../KitchenApp.tsx';

export function Settings({ state, date, open, busy, save }: PageProps) {
  const [fileError, setFileError] = useState('');
  const currencyLocked = state.events.some(e => e.costCents || e.revenueCents);

  async function restore(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setFileError('');
    try {
      if (file.size > 1_700_000) throw new Error('This file is too large to be a Daybatch backup.');
      open({ type: 'restore', kitchen: parseBackup(await file.text()) });
    } catch (e) {
      // Validation errors list every bad field, which helps nobody here.
      setFileError(e instanceof Error && e.name !== 'ZodError' ? e.message : 'This backup is damaged and cannot be restored.');
    }
  }

  return <div className="two-columns">
    <section className="panel"><h2>Kitchen details</h2>
      <form onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); void save('settings', { name: data.get('name'), currency: data.get('currency') ?? state.currency }); }}>
        <label>Name<input name="name" key={state.name} defaultValue={state.name} required maxLength={100} /></label>
        <label>Currency<select name="currency" key={state.currency} defaultValue={state.currency} disabled={currencyLocked}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select></label>
        {currencyLocked && <p className="hint">The currency is fixed once you have recorded costs or sales.</p>}
        <button className="button primary" disabled={busy}>Save details</button>
      </form>
    </section>
    <section className="panel"><h2>Backup</h2>
      <p>A backup holds your stock, dishes, daily totals and full log.</p>
      <button className="button" onClick={() => download(backupText(state), `daybatch-backup-${date}.json`, 'application/json')}>Download backup</button>
      <label>Restore from a backup<input type="file" accept=".json,application/json" disabled={busy} onChange={e => void restore(e.currentTarget)} /></label>
      {fileError && <p className="alert" role="alert">{fileError}</p>}
    </section>
    <section className="panel"><h2>Start again</h2>
      <p>Clear this kitchen and begin with an empty one.</p>
      <div className="actions"><button className="button danger" disabled={busy} onClick={() => open({ type: 'reset' })}>Clear kitchen</button>
        {!state.ingredients.length && <button className="button" disabled={busy} onClick={() => open({ type: 'sample' })}>Try the sample kitchen</button>}</div>
    </section>
    <section className="panel"><h2>What Daybatch does not do</h2>
      <p>It does not check food safety. Use-by dates come from your labels, and storage conditions are up to you.</p>
      <p>Each account has its own kitchen. Costs cover ingredients only.</p>
    </section>
  </div>;
}
