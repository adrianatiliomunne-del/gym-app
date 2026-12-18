import { useEffect, useRef, useState } from 'react';
import {
  checkBackup, exportAll, getExercises, getLastBackup, getRoutines, getWorkoutHistory, markBackedUp, restoreAll,
} from '../data/repo.js';
import { backupAge } from '../lib/backupAge.js';
import { saveBlob } from '../lib/download.js';
import { toISODate } from '../lib/cycle.js';
import WidgetSync from './WidgetSync.jsx';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const savedOn = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? ` (saved ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`
    : '';
};

/**
 * "Your data" (bottom of Progress): download everything as Excel (.xlsx) to look at, download a
 * full JSON backup, or restore one (hard rule 7: never lose data; always asks before replacing).
 */
/* global __BUILD_TIME__ */
// When this copy of the app was built, e.g. "Dec 8, 19:05". "dev" in npm run dev / tests.
const VERSION = typeof __BUILD_TIME__ === 'string'
  ? new Date(__BUILD_TIME__).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  : 'dev';

export default function DataExport({ db, onRestored, widgetSync }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const fileInput = useRef(null);
  const [lastBackup, setLastBackup] = useState(undefined); // undefined = still loading

  useEffect(() => {
    let live = true;
    getLastBackup(db).then((v) => live && setLastBackup(v)).catch(() => live && setLastBackup(null));
    return () => { live = false; };
  }, [db]);

  const run = (what, fn) => async (...args) => {
    setBusy(what);
    setError(null);
    try {
      await fn(...args);
    } catch (e) {
      setError(`${what === 'restore' ? 'Restore' : 'Download'} failed: ${e.message || String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const excel = run('excel', async () => {
    // Loaded only when tapped, so the app itself stays small.
    const [{ default: writeXlsxFile }, { buildWorkbook }, history, exercises, routines] = await Promise.all([
      import('write-excel-file/universal'),
      import('../lib/export.js'),
      getWorkoutHistory(db),
      getExercises(db),
      getRoutines(db),
    ]);
    const sheets = buildWorkbook(
      history,
      new Map(exercises.map((e) => [e.id, e])),
      new Map(routines.map((r) => [r.id, r])),
    );
    const blob = await writeXlsxFile(sheets, { fontFamily: 'Calibri', fontSize: 11 }).toBlob();
    saveBlob(blob, `gym-log-${toISODate()}.xlsx`);
  });

  const json = run('json', async () => {
    const dump = await exportAll(db);
    saveBlob(new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' }), `gym-backup-${toISODate()}.json`);
    const now = new Date();
    await markBackedUp(db, now);
    setLastBackup(now.toISOString());
  });

  const restore = run('restore', async (file) => {
    let dump;
    try {
      dump = JSON.parse(await file.text());
    } catch {
      throw new Error("this isn't a backup file from this app.");
    }
    const check = checkBackup(dump);
    if (!check.ok) throw new Error(check.error);
    const current = await db.count('sessions');
    const { sessions, sets } = check.summary;
    const message = [
      `Replace your ${plural(current, 'workout')} with the backup's ${plural(sessions, 'workout')} and ${plural(sets, 'set')}${savedOn(check.summary.exportedAt)}?`,
      current > 0 ? 'Everything in the app now is replaced and cannot be brought back. If you might need it, tap Cancel and download a backup first.' : '',
    ].filter(Boolean).join('\n\n');
    if (!window.confirm(message)) return;
    await restoreAll(db, dump);
    onRestored?.(`Backup restored: ${plural(sessions, 'workout')}`);
  });

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still triggers
    if (file) restore(file);
  };

  return (
    <div className="data-export">
      <h2 className="data-export-title">Your data</h2>
      <p className="footnote">Excel: every set, plus top set and Est. 1RM per session. Backup: everything, to restore later.</p>
      {lastBackup !== undefined && (() => {
        const age = backupAge(lastBackup);
        return (
          <p className={`backup-age${age.stale ? ' stale' : ''}`}>
            {age.label}{age.stale ? ' · your workouts are only on this device, so download one' : ''}
          </p>
        );
      })()}
      <button type="button" className="btn-secondary" onClick={() => excel()} disabled={busy !== null}>
        {busy === 'excel' ? 'Preparing…' : 'Download Excel (.xlsx)'}
      </button>
      <button type="button" className="btn-secondary" onClick={() => json()} disabled={busy !== null}>
        {busy === 'json' ? 'Preparing…' : 'Download backup (.json)'}
      </button>
      <button type="button" className="btn-text restore-btn" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
        {busy === 'restore' ? 'Restoring…' : 'Restore from backup…'}
      </button>
      <input ref={fileInput} type="file" accept=".json,application/json" onChange={onFile} hidden />
      {error && <p className="footnote error" role="alert">{error}</p>}
      {widgetSync && <WidgetSync sync={widgetSync} />}
      <p className="footnote app-version">Version {VERSION}</p>
    </div>
  );
}
