import { Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { AddDocument } from "../documents/add-document.jsx";
import { audienceLabel, authHeader, roleById, ROLES } from "./roles.js";
import { Sidebar } from "./sidebar.jsx";
import { applyTheme, readTheme } from "./theme.js";
import { Thread } from "./thread.jsx";

const ROLE_KEY = "knowledge-role";

function readRole() {
  try {
    const saved = sessionStorage.getItem(ROLE_KEY);
    return roleById(saved).id === saved ? saved : "general";
  } catch {
    return "general";
  }
}

let messageId = 0;
function nextId() {
  messageId += 1;
  return messageId;
}

export function ChatPanel() {
  const [role, setRole] = useState(() => readRole());
  const [theme, setTheme] = useState(() => readTheme());
  const [addOpen, setAddOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loaded, setLoaded] = useState({ role: "", version: -1, sources: [], error: "" });
  const [sourceVersion, setSourceVersion] = useState(0);
  const [formKey, setFormKey] = useState(0);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [uploadPending, setUploadPending] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const version = sourceVersion;
    fetch("/sources", { headers: authHeader(role), signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Documents could not be listed.");
        if (!active) return;
        setLoaded({ role, version, sources: payload.sources || [], error: "" });
      })
      .catch((error) => {
        if (!active || error.name === "AbortError") return;
        setLoaded({
          role,
          version,
          sources: [],
          error: error.message || "Documents could not be listed.",
        });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [role, sourceVersion]);

  const sourcesLoading = loaded.role !== role || loaded.version !== sourceVersion;
  const sources = sourcesLoading ? [] : loaded.sources;
  const sourceError = sourcesLoading ? "" : loaded.error;

  function toggleTheme() {
    setTheme(applyTheme(theme === "dark" ? "light" : "dark"));
  }

  function changeRole(next) {
    const id = roleById(next).id;
    setRole(id);
    sessionStorage.setItem(ROLE_KEY, id);
    setMessages([]);
    setQuestion("");
  }

  function askAbout(source) {
    setQuestion(`What does ${source.title} say?`);
  }

  async function ask(text) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    setPending(true);
    setQuestion("");
    setMessages((current) => [...current, { id: nextId(), role: "user", text: trimmed }]);
    try {
      const response = await fetch("/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader(role) },
        body: JSON.stringify({ question: trimmed }),
      });
      const payload = await response.json().catch(() => ({}));
      const answer = response.ok ? payload.answer || "I don't know." : payload.error || "The request failed.";
      setMessages((current) => [
        ...current,
        {
          id: nextId(),
          role: "assistant",
          text: answer,
          citations: response.ok ? payload.citations || [] : [],
        },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        { id: nextId(), role: "assistant", text: "The request failed.", citations: [] },
      ]);
    } finally {
      setPending(false);
    }
  }

  async function upload({ file, tag }) {
    setUploadPending(true);
    setUploadError("");
    setSaved(null);
    try {
      const text = await file.text();
      const response = await fetch("/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader(role) },
        body: JSON.stringify({ filename: file.name, text, tag }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setUploadError(payload.error || "The upload failed.");
        return;
      }
      setSaved({ title: payload.title, audience: audienceLabel(payload.team) });
      setFormKey((value) => value + 1);
      setSourceVersion((value) => value + 1);
    } catch {
      setUploadError("The upload failed.");
    } finally {
      setUploadPending(false);
    }
  }

  return (
    <div className="flex h-full bg-page text-ink">
      {sidebarOpen ? (
        <div className="fixed inset-0 z-20 flex bg-black/30 md:static md:bg-transparent">
          <Sidebar
            sources={sources}
            sourceError={sourceError}
            loading={sourcesLoading}
            onAddDocument={() => {
              setAddOpen(true);
              setUploadError("");
              setSaved(null);
            }}
            onAskAbout={askAbout}
          />
          <button type="button" className="flex-1 cursor-pointer md:hidden" aria-label="Collapse documents" onClick={() => setSidebarOpen(false)} />
        </div>
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <button
            type="button"
            aria-label={sidebarOpen ? "Collapse documents" : "Expand documents"}
            aria-expanded={sidebarOpen}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md hover:bg-hover"
            onClick={() => setSidebarOpen((open) => !open)}
          >
            {sidebarOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
          </button>
          <p className="text-base font-medium">Secure Knowledge Assistant</p>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md hover:bg-hover"
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <select
              id="role"
              aria-label="Role"
              value={role}
              onChange={(event) => changeRole(event.target.value)}
              className="h-9 cursor-pointer rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
            >
              {ROLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Thread
          messages={messages}
          question={question}
          onQuestion={setQuestion}
          pending={pending}
          onAsk={ask}
        />
        {addOpen ? (
          <AddDocument
            key={formKey}
            pending={uploadPending}
            error={uploadError}
            saved={saved}
            onClose={() => setAddOpen(false)}
            onSubmit={upload}
          />
        ) : null}
      </main>
    </div>
  );
}
