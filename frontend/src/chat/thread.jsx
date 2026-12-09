import { ArrowUp } from "lucide-react";
import { useEffect, useRef } from "react";

const SUGGESTIONS = [
  "What are the office hours?",
  "How long must passwords be?",
  "How soon must a lost laptop be reported?",
];

export function Thread({ messages, question, onQuestion, pending, onAsk }) {
  const scroller = useRef(null);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, pending]);

  function submit(event) {
    event.preventDefault();
    onAsk(question);
  }

  function onKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      onAsk(question);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-4 text-center">
            <h1 className="text-2xl font-medium text-ink">How can I help?</h1>
            <p className="mt-2 max-w-md text-sm text-ink">
              Answers use only the documents this role can see, and they cite the section.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((text) => (
                <button
                  key={text}
                  type="button"
                  className="cursor-pointer rounded-full border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink hover:bg-hover"
                  onClick={() => onAsk(text)}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4">
            {messages.map((message) => (
              <article key={message.id} className={message.role === "user" ? "flex justify-end" : ""}>
                <div
                  className={
                    message.role === "user"
                      ? "max-w-[80%] rounded-2xl bg-bubble px-3 py-2 text-sm leading-6 text-black"
                      : "max-w-full text-sm leading-6 text-ink"
                  }
                >
                  <p className="whitespace-pre-wrap">{message.text}</p>
                  {message.citations?.length ? (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {message.citations.map((citation) => (
                        <li
                          key={`${citation.doc_id}-${citation.section_id}`}
                          className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink"
                        >
                          {citation.doc_id} · {citation.section_id}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </article>
            ))}
            {pending ? <p className="text-sm text-ink">Looking through the documents…</p> : null}
          </div>
        )}
      </div>

      <form onSubmit={submit} className="px-4 pb-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-line-strong bg-surface px-3 py-2">
          <textarea
            aria-label="Question"
            rows={1}
            value={question}
            placeholder="Ask about a document you can see"
            onChange={(event) => onQuestion(event.target.value)}
            onKeyDown={onKeyDown}
            className="max-h-40 min-h-10 w-full resize-none bg-transparent py-2 text-sm text-ink outline-none placeholder:text-placeholder"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={pending || !question.trim()}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-send text-send-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
        <p className="mx-auto mt-2 max-w-3xl text-center text-xs text-ink">
          The role chooses the documents. Wording the question as another team does not.
        </p>
      </form>
    </div>
  );
}
