import { useEffect, useRef, useState } from "react";
import { DOCUMENT_TAGS, tagById } from "../chat/roles.js";

export function AddDocument({ onClose, onSubmit, pending, error, saved }) {
  const [tag, setTag] = useState("general");
  const [file, setFile] = useState(null);
  const dialogRef = useRef(null);
  const selected = tagById(tag);

  useEffect(() => {
    dialogRef.current?.querySelector("#document")?.focus();
  }, []);

  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function submit(event) {
    event.preventDefault();
    if (!file) return;
    onSubmit({ file, tag });
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-document-title"
        className="w-full max-w-lg rounded-lg border border-line bg-panel p-5 text-ink"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="add-document-title" className="text-lg font-medium">
              Add a document
            </h2>
            <p className="mt-1 text-sm">Upload a Markdown or text file and choose who may read it.</p>
          </div>
          <button type="button" className="cursor-pointer text-sm underline" onClick={onClose}>
            Close
          </button>
        </div>

        <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
          <div>
            <label htmlFor="document" className="block text-sm font-medium">
              Document
            </label>
            <input
              id="document"
              type="file"
              accept=".md,.markdown,.txt,text/plain,text/markdown"
              className="mt-1.5 block w-full cursor-pointer rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink file:cursor-pointer"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <p className="mt-1.5 text-sm">
              Use ## headings so each section can be cited. A file without headings becomes one section. The same
              file name updates that upload.
            </p>
          </div>

          <div>
            <label htmlFor="tag" className="block text-sm font-medium">
              Audience
            </label>
            <select
              id="tag"
              value={tag}
              onChange={(event) => setTag(event.target.value)}
              className="mt-1.5 h-10 w-full cursor-pointer rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
            >
              {DOCUMENT_TAGS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-sm">{selected.hint}</p>
          </div>

          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {saved ? (
            <p className="text-sm">
              Saved {saved.title} for {saved.audience}.
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="h-10 cursor-pointer rounded-md border border-line-strong bg-surface px-4 text-sm"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending || !file}
              className="h-10 cursor-pointer rounded-md bg-send px-4 text-sm text-send-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pending ? "Indexing…" : "Add and index"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
