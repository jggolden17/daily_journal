import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { issuesApi, type Issue, type IssueCounts, type IssueState } from '../../api/issues';

const TITLE_MAX_LENGTH = 200;

function errorText(e: unknown, fallback: string): string {
  const message = (e as { message?: unknown })?.message;
  return typeof message === 'string' && message ? message : fallback;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}

function StateDot({ isOpen }: { isOpen: boolean }) {
  return (
    <span
      className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${isOpen ? 'bg-green-500' : 'bg-gray-400'}`}
      aria-hidden="true"
    />
  );
}

interface IssueFormProps {
  initial?: Issue;
  onSave: (title: string, body: string) => Promise<void>;
  onCancel: () => void;
}

function IssueForm({ initial, onSave, onCancel }: IssueFormProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError('Title is required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(title.trim(), body);
    } catch (e) {
      setError(errorText(e, 'Could not save the issue'));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={TITLE_MAX_LENGTH}
        placeholder="Title"
        aria-label="Title"
        autoFocus
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-jade-500"
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Details (markdown)"
        aria-label="Details"
        rows={8}
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-jade-500"
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm text-gray-700 rounded-md hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm text-white bg-jade-600 rounded-md hover:bg-jade-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

interface IssueDetailProps {
  issue: Issue;
  onBack: () => void;
  onChanged: (issue: Issue) => void;
  onDeleted: () => void;
}

function IssueDetail({ issue, onBack, onChanged, onDeleted }: IssueDetailProps) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleState = async () => {
    setBusy(true);
    setError(null);
    try {
      onChanged(await issuesApi.update(issue.id, { isOpen: !issue.isOpen }));
    } catch (e) {
      setError(errorText(e, 'Could not update the issue'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await issuesApi.remove(issue.id);
      onDeleted();
    } catch (e) {
      setError(errorText(e, 'Could not delete the issue'));
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <IssueForm
        initial={issue}
        onCancel={() => setEditing(false)}
        onSave={async (title, body) => {
          onChanged(await issuesApi.update(issue.id, { title, body }));
          setEditing(false);
        }}
      />
    );
  }

  return (
    <div>
      <button onClick={onBack} className="text-sm text-gray-500 hover:text-gray-900 mb-3">
        ← All issues
      </button>
      <h2 className="text-lg font-semibold text-gray-900 break-words">{issue.title}</h2>
      <div className="flex items-center gap-2 mt-1 text-sm text-gray-500">
        <StateDot isOpen={issue.isOpen} />
        <span>
          {issue.isOpen ? 'Open' : `Closed ${formatDate(issue.closedAt ?? issue.updatedAt)}`} · opened{' '}
          {formatDate(issue.createdAt)}
        </span>
      </div>
      <div className="mt-4 border-t border-gray-100 pt-3">
        {issue.body.trim() ? (
          <div className="prose prose-sm max-w-none break-words">
            <ReactMarkdown>{issue.body}</ReactMarkdown>
          </div>
        ) : (
          <p className="text-sm text-gray-400 italic">No details</p>
        )}
      </div>
      <p className="text-xs text-gray-400 mt-4">Last updated {formatDateTime(issue.updatedAt)}</p>
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
      {confirmingDelete ? (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3" role="alertdialog" aria-label="Confirm delete">
          <p className="text-sm text-red-700">Delete this issue permanently? This can't be undone.</p>
          <div className="flex justify-end gap-2 mt-3">
            <button
              onClick={() => setConfirmingDelete(false)}
              disabled={busy}
              className="px-4 py-2 text-sm text-gray-700 rounded-md hover:bg-gray-100 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={handleDelete}
              disabled={busy}
              className="px-4 py-2 text-sm text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50"
            >
              {busy ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={() => setConfirmingDelete(true)}
            className="mr-auto px-4 py-2 text-sm text-red-600 rounded-md hover:bg-red-50"
          >
            Delete
          </button>
          <button
            onClick={() => setEditing(true)}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-100"
          >
            Edit
          </button>
          <button
            onClick={toggleState}
            disabled={busy}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-100 disabled:opacity-50"
          >
            {issue.isOpen ? 'Close issue' : 'Reopen issue'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Issues list and editor, shown as a tab of the Settings page. */
export function IssuesSection() {
  const [searchParams, setSearchParams] = useSearchParams();
  const state: IssueState = searchParams.get('state') === 'closed' ? 'closed' : 'open';
  const selectedId = searchParams.get('issue');
  const creating = searchParams.get('new') === '1';

  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [counts, setCounts] = useState<IssueCounts | null>(null);
  const [selected, setSelected] = useState<Issue | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, newCounts] = await Promise.all([issuesApi.list(state), issuesApi.counts()]);
      setIssues(list);
      setCounts(newCounts);
    } catch (e) {
      setError(errorText(e, 'Could not load issues'));
    }
  }, [state]);

  useEffect(() => {
    setIssues(null);
    load();
  }, [load]);

  // a deep link or reload may point at an issue that isn't in the current list
  useEffect(() => {
    if (!selectedId) {
      setSelected(null);
      return;
    }
    const inList = issues?.find((i) => i.id === selectedId);
    if (inList) {
      setSelected(inList);
      return;
    }
    let cancelled = false;
    issuesApi
      .get(selectedId)
      .then((issue) => !cancelled && setSelected(issue))
      .catch((e) => !cancelled && setError(errorText(e, 'Could not load the issue')));
    return () => {
      cancelled = true;
    };
  }, [selectedId, issues]);

  const showList = (nextState: IssueState = state) => {
    setSearchParams(nextState === 'closed' ? { state: 'closed' } : {});
  };

  const openIssue = (id: string) => {
    setSearchParams({ ...(state === 'closed' ? { state: 'closed' } : {}), issue: id });
  };

  const handleChanged = (issue: Issue) => {
    setSelected(issue);
    load();
  };

  const handleDeleted = () => {
    setSelected(null);
    // replace so Back doesn't return to the deleted issue
    setSearchParams(state === 'closed' ? { state: 'closed' } : {}, { replace: true });
    load();
  };

  let content;
  if (creating) {
    content = (
      <>
        <h2 className="text-lg font-semibold text-gray-900 mb-3">New issue</h2>
        <IssueForm
          onCancel={() => showList()}
          onSave={async (title, body) => {
            const issue = await issuesApi.create(title, body);
            await load();
            setSearchParams({ issue: issue.id }, { replace: true });
          }}
        />
      </>
    );
  } else if (selectedId) {
    content = selected ? (
      <IssueDetail issue={selected} onBack={() => showList()} onChanged={handleChanged} onDeleted={handleDeleted} />
    ) : (
      !error && <p className="text-sm text-gray-500">Loading…</p>
    );
  } else {
    content = (
      <>
        <div className="flex gap-4 border-b border-gray-200 mb-1 text-sm" role="tablist">
          {(['open', 'closed'] as const).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={state === s}
              onClick={() => showList(s)}
              className={`pb-2 -mb-px border-b-2 ${
                state === s ? 'border-gray-900 text-gray-900 font-semibold' : 'border-transparent text-gray-500'
              }`}
            >
              {counts ? `${counts[s]} ` : ''}
              {s === 'open' ? 'Open' : 'Closed'}
            </button>
          ))}
        </div>
        {!issues && !error && <p className="text-sm text-gray-500 py-3">Loading…</p>}
        {issues && issues.length === 0 && (
          <p className="text-sm text-gray-500 py-3">{state === 'open' ? 'No open issues.' : 'No closed issues.'}</p>
        )}
        {issues && issues.length > 0 && (
          <ul>
            {issues.map((issue) => (
              <li key={issue.id} className="border-b border-gray-100">
                <button
                  onClick={() => openIssue(issue.id)}
                  className="w-full text-left py-3 flex items-start gap-3 hover:bg-gray-50"
                >
                  <span className="mt-1.5">
                    <StateDot isOpen={issue.isOpen} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-gray-900 break-words">{issue.title}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">
                      {issue.isOpen
                        ? `Opened ${formatDate(issue.createdAt)}`
                        : `Closed ${formatDate(issue.closedAt ?? issue.updatedAt)}`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">Bugs and ideas for the app.</p>
        {!creating && !selectedId && (
          <button
            onClick={() => setSearchParams({ new: '1' })}
            className="px-3 py-1.5 text-sm text-white bg-jade-600 rounded-md hover:bg-jade-700"
          >
            New issue
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
      {content}
    </section>
  );
}
