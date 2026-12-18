import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Sheet from './Sheet.jsx';

const ERRORS = {
  auth: 'GitHub rejected the token. It may be expired, deleted or missing the Gists permission. Create a new one and paste it below.',
  limit: 'GitHub is limiting requests right now. Try again in a while.',
  network: "Couldn't reach GitHub. Check your connection.",
  token: "That doesn't look like a GitHub token. Copy it again and paste it here.",
  storage: "This browser didn't let the app save the connection.",
  server: 'GitHub had a problem. Try again in a while.',
};
const messageFor = (code) => ERRORS[code] ?? 'Widget sync had a problem. Your workouts are not affected.';

const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** iPhone widget sync, inside "Your data". Shows sync problems here only, never as a failed save. */
export default function WidgetSync({ sync }) {
  const view = useSyncExternalStore(sync.subscribe, sync.getView);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null); // from a button tapped here; sync's own errors are in view.error
  const [note, setNote] = useState(null);
  const [asking, setAsking] = useState(false);

  const run = async (what, fn) => {
    setBusy(what);
    setError(null);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setError(messageFor(e?.code));
    } finally {
      setBusy(null);
    }
  };

  const connect = (e) => {
    e.preventDefault();
    run('connect', async () => {
      await sync.connect(token);
      setToken('');
    });
  };
  const disconnect = (deleteGist) => {
    setAsking(false);
    run('disconnect', async () => {
      await sync.disconnect({ deleteGist });
      setNote(deleteGist ? 'Disconnected. The Gist was deleted.' : 'Disconnected. The Gist is still on GitHub.');
    });
  };
  const copy = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(view.link);
      setNote('Widget link copied.');
      sync.linkCopied();
    } catch {
      setNote(`Couldn't copy. The link is: ${view.link}`);
    }
  };

  let status = null;
  if (view.connected) {
    if (view.syncing) status = 'Syncing…';
    else {
      status = view.lastSyncedAt ? `Last synced: ${when(view.lastSyncedAt)}` : 'Not synced yet';
      if (view.pending) status += ' · changes waiting to sync';
    }
  }
  const problem = error ?? (view.error && !view.syncing ? messageFor(view.error) : null);
  const needsToken = !view.connected || view.error === 'auth';

  return (
    <div className="widget-sync">
      <h3 className="widget-sync-title">iPhone widget</h3>
      <p className="footnote">
        Sends your training dates and last session&apos;s top sets to an unlisted GitHub Gist. Anyone with the link can read it.
      </p>
      {status && <p className="backup-age" role="status">{status}</p>}
      {view.linkChanged && <p className="footnote error">The Gist was replaced, so the widget link changed. Copy it again.</p>}
      {problem && <p className="footnote error" role="alert">{problem}</p>}

      {needsToken && (
        <form className="widget-sync-form" onSubmit={connect}>
          <input className="text-input" type="password" aria-label="GitHub token" placeholder="GitHub token"
            autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={token} onChange={(e) => setToken(e.target.value)} />
          <button type="submit" className="btn-secondary" disabled={busy !== null || !token.trim()}>
            {busy === 'connect' ? 'Connecting…' : 'Connect'}
          </button>
        </form>
      )}
      {view.connected && (
        <>
          {view.link && <button type="button" className="btn-secondary" onClick={copy} disabled={busy !== null}>Copy widget link</button>}
          {view.pending && !view.syncing && view.error !== 'auth' && (
            <button type="button" className="btn-secondary" onClick={() => sync.retry()} disabled={busy !== null}>Sync now</button>
          )}
          <button type="button" className="btn-text restore-btn" onClick={() => setAsking(true)} disabled={busy !== null}>
            {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </>
      )}
      {note && <p className="footnote widget-sync-note" role="status">{note}</p>}

      {/* On body: this section's entrance animation would otherwise trap the sheet inside it. */}
      {asking && createPortal(
        <Sheet title="Disconnect the widget?" onClose={() => setAsking(false)}>
          <p className="sheet-note">
            Your workouts stay in the app. The Gist keeps old versions, so deleting it also removes workouts you deleted here. The widget then stops working.
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn-primary" onClick={() => disconnect(true)}>Disconnect and delete Gist</button>
            <button type="button" className="btn-secondary" onClick={() => disconnect(false)}>Disconnect, keep Gist</button>
            <button type="button" className="btn-text" onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </Sheet>,
        document.body,
      )}
    </div>
  );
}
