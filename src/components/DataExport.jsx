import { useState } from 'react';
import { exportAll, getExercises, getRoutines, getWorkoutHistory } from '../data/repo.js';
import { saveBlob } from '../lib/download.js';
import { toISODate } from '../lib/cycle.js';

/**
 * "Your data" (bottom of Progress): download everything as Excel (.xlsx) to look at,
 * or as a full JSON backup (hard rule 7: never lose data).
 */
export default function DataExport({ db }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const run = (what, fn) => async () => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e.message || String(e));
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
  });

  return (
    <div className="data-export">
      <h2 className="data-export-title">Your data</h2>
      <p className="footnote">Excel: every set, plus top set and Est. 1RM per session. Backup: everything, to restore later.</p>
      <button type="button" className="btn-secondary" onClick={excel} disabled={busy !== null}>
        {busy === 'excel' ? 'Preparing…' : 'Download Excel (.xlsx)'}
      </button>
      <button type="button" className="btn-secondary" onClick={json} disabled={busy !== null}>
        {busy === 'json' ? 'Preparing…' : 'Download backup (.json)'}
      </button>
      {error && <p className="footnote error" role="alert">Download failed: {error}</p>}
    </div>
  );
}
