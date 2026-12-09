import { FileText, Plus } from "lucide-react";
import { audienceLabel } from "./roles.js";

export function Sidebar({ sources, sourceError, loading, onAddDocument, onAskAbout }) {
  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-line bg-panel text-ink">
      <div className="px-3 py-3">
        <p className="px-1 text-base font-medium">Documents</p>
      </div>
      <div className="px-3">
        <button
          type="button"
          className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm hover:bg-hover"
          onClick={onAddDocument}
        >
          <Plus className="h-4 w-4" />
          Add document
        </button>
      </div>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {loading ? <p className="px-2 text-sm">Loading documents…</p> : null}
        {sourceError ? <p className="px-2 text-sm text-danger">{sourceError}</p> : null}
        {!loading && !sourceError && sources.length === 0 ? (
          <p className="px-2 text-sm">No documents for this role yet.</p>
        ) : null}
        <ul>
          {sources.map((source) => (
            <li key={source.doc_id}>
              <button
                type="button"
                title={`${source.title}, version ${source.version}`}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hover"
                onClick={() => onAskAbout(source)}
              >
                <FileText className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-sm">{source.title}</span>
                <span className="shrink-0 rounded border border-line bg-surface px-2 py-0.5 text-xs">
                  {audienceLabel(source.team)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
