"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { DadFace, GradeMagnet } from "../ui";

type Mode = "talk" | "again" | "sitdown" | "topic" | "job";
const MAX_JOB = 8000;
type Voice = "dad" | "daddy";
type Line = { who: "dad" | "you" | "tool" | "notice" | "error"; text: string };
type Topic = { status: "solid" | "partial" | "weak"; notes: string; lastAsked: string };
type Progress = { topics: Record<string, Topic>; mocks: { date: string; score: number; weakest: string }[] };

const MODES: { value: Mode; label: string; hint: string; icon: string; color: string }[] = [
  { value: "talk", label: "Just talk", hint: "Dad picks the decisions worth defending and asks about them.", icon: "?", color: "var(--blue)" },
  { value: "again", label: "Redo what I got wrong", hint: "Only the topics you missed, or that are due for review.", icon: "!", color: "var(--red)" },
  { value: "sitdown", label: "Mock interview", hint: "Five strict questions, no hints, a score out of 10 and a hire decision.", icon: "5", color: "var(--ink)" },
  { value: "topic", label: "One topic", hint: "Focus on a single area, like auth or the database.", icon: "1", color: "var(--green)" },
  { value: "job", label: "Prepare for a job", hint: "Paste a job posting and Dad interviews you for that role.", icon: "J", color: "var(--yellow)" },
];

function readLocal(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeLocal(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: fine */
  }
}

/** Providers a user can bring a key for. Mirrors packages/core/src/providers.ts (the server enforces the real list). */
const PROVIDERS = [
  { id: "anthropic", label: "Anthropic (Claude)", defaultModel: "claude-opus-5-5", keyUrl: "https://console.anthropic.com/settings/keys", note: "recommended" },
  { id: "gemini", label: "Google Gemini", defaultModel: "gemini-3.8-flash", keyUrl: "https://aistudio.google.com/apikey", note: "has a free tier" },
  { id: "openai", label: "OpenAI (GPT)", defaultModel: "", keyUrl: "https://platform.openai.com/api-keys", note: "" },
  { id: "openrouter", label: "OpenRouter (many models)", defaultModel: "", keyUrl: "https://openrouter.ai/keys", note: "" },
  { id: "deepseek", label: "DeepSeek", defaultModel: "", keyUrl: "https://platform.deepseek.com/api_keys", note: "" },
  { id: "groq", label: "Groq", defaultModel: "", keyUrl: "https://console.groq.com/keys", note: "" },
] as const;
type ProviderId = (typeof PROVIDERS)[number]["id"];

/** Quick changes after rating an interview. Mirrors ADJUSTMENTS in lib/prefs.ts (the server checks the keys). */
const ADJUSTMENTS: [string, string][] = [
  ["too_easy", "Too easy"], ["too_hard", "Too hard"], ["fewer_hints", "Too many hints"], ["more_hints", "Not enough help"],
  ["less_humor", "Less joking"], ["more_humor", "More jokes"], ["shorter", "Messages too long"], ["longer", "Explain more"],
];

interface RepoItem {
  fullName: string;
  description: string | null;
  language: string | null;
  stars: number;
  fork: boolean;
  pushedAt: string | null;
}

/** "3d ago" style age for the repo list. */
function age(iso: string | null) {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/** Searchable list of the user's public repos; typing any owner/name still works for other people's repos. */
function RepoPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [repos, setRepos] = useState<RepoItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    fetch("/api/repos")
      .then(async (r) => {
        const data = (await r.json().catch(() => ({}))) as { repos?: RepoItem[]; error?: string };
        if (!live) return;
        if (Array.isArray(data.repos)) setRepos(data.repos);
        else setError(data.error ?? "Couldn't load your repositories.");
      })
      .catch(() => live && setError("Couldn't load your repositories."));
    return () => {
      live = false;
    };
  }, []);
  const q = value.trim().toLowerCase().replace(/^https?:\/\/github\.com\//, "");
  const exact = repos?.some((r) => r.fullName.toLowerCase() === q);
  const shown = (repos ?? []).filter((r) => !q || exact || r.fullName.toLowerCase().includes(q) || r.description?.toLowerCase().includes(q));
  return (
    <div className="stack" style={{ gap: 8 }}>
      <label>
        <span className="label">Repository</span>
        <input
          className="field"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="Search your repos, or type any public owner/name"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {repos === null && !error && <p className="muted small" style={{ margin: 0 }}>Loading your repositories…</p>}
      {error && <p className="muted small" style={{ margin: 0 }}>{error}</p>}
      {repos && repos.length === 0 && <p className="muted small" style={{ margin: 0 }}>No public repositories on your account. Type any public owner/name above.</p>}
      {repos && repos.length > 0 && (
        <div className="repo-list sunken" role="listbox" aria-label="Your repositories">
          {shown.length === 0 && <div className="repo-empty muted small">No match in your repos. Starting will use &ldquo;{value.trim()}&rdquo; as typed.</div>}
          {shown.map((r) => (
            <button
              type="button"
              role="option"
              aria-selected={r.fullName.toLowerCase() === q}
              key={r.fullName}
              className={`repo-row ${r.fullName.toLowerCase() === q ? "on" : ""}`}
              onClick={() => onChange(r.fullName)}
            >
              <span className="repo-name">{r.fullName}{r.fork && <span className="tag">fork</span>}</span>
              <span className="repo-meta muted small">{[r.language, r.stars ? `${r.stars} stars` : "", age(r.pushedAt)].filter(Boolean).join("  ·  ")}</span>
              {r.description && <span className="repo-desc muted small">{r.description}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface FreeInfo {
  ok: boolean;
  block: string | null;
  message: string;
  interviewsLeft: number;
  terms: string;
  accepted: boolean;
  limits: { interviewsPerDay: number };
}

/** API keys live only in this browser, one per provider: sessionStorage by default, localStorage if they ask. */
const keySlot = (p: ProviderId) => `dd_key_${p}`;
function loadKey(p: ProviderId): { key: string; remembered: boolean } {
  try {
    const remembered = localStorage.getItem(keySlot(p)) ?? (p === "anthropic" ? localStorage.getItem("dd_anthropic_key") : null);
    if (remembered) return { key: remembered, remembered: true };
    return { key: sessionStorage.getItem(keySlot(p)) ?? (p === "anthropic" ? sessionStorage.getItem("dd_anthropic_key") ?? "" : ""), remembered: false };
  } catch {
    return { key: "", remembered: false };
  }
}
function storeKey(p: ProviderId, key: string, remember: boolean) {
  try {
    localStorage.removeItem(keySlot(p));
    sessionStorage.removeItem(keySlot(p));
    if (p === "anthropic") {
      localStorage.removeItem("dd_anthropic_key"); // old single-provider slot
      sessionStorage.removeItem("dd_anthropic_key");
    }
    if (key) (remember ? localStorage : sessionStorage).setItem(keySlot(p), key);
  } catch {
    /* storage unavailable: the key is still kept in memory for this page */
  }
}

/** Renders Dad's text, highlighting verdict lines. */
function DadText({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => {
        const m = line.match(/^\s*(SOLID|PARTIAL|WEAK)\b(.*)$/);
        if (m) return <div key={i} className={`verdict v-${m[1].toLowerCase()}`}><span className="grade-name">{m[1]}</span>{m[2]}</div>;
        const lv = line.match(/^\s*Level:\s*(junior|mid|senior|staff)\b(.*)$/i);
        if (lv) return <div key={i} className="level"><span className="grade-name">LEVEL {lv[1].toUpperCase()}</span>{lv[2]}</div>;
        return <div key={i}>{line || " "}</div>;
      })}
    </>
  );
}

export default function Interview({ login, isPro }: { login: string; isPro: boolean }) {
  const [repo, setRepo] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [rememberKey, setRememberKey] = useState(false);
  const [provider, setProvider] = useState<ProviderId>("anthropic");
  const [model, setModel] = useState("");
  const preset = PROVIDERS.find((p) => p.id === provider)!;
  const [mode, setMode] = useState<Mode>("talk");
  const [topic, setTopic] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [hard, setHard] = useState(false);
  const [voice, setVoice] = useState<Voice>("dad");
  const [started, setStarted] = useState(false);
  /** Setup: 1 pick a repo, 2 pick the kind of talk, 3 confirm and start. */
  const [step, setStep] = useState(1);
  const [showBrain, setShowBrain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [creditMicro, setCreditMicro] = useState<number | null>(null);
  /** How Dad is paid for: the free tier, the user's own key, or Pro credit. */
  const [tier, setTier] = useState<"free" | "key" | "pro">(isPro ? "pro" : "free");
  const [freeInfo, setFreeInfo] = useState<FreeInfo | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [proMode, setProMode] = useState<"auto" | "max" | "economy">("auto");
  const history = useRef<unknown[]>([]);
  /** Feedback: votes on Dad's messages (by their order), and the end-of-interview rating. */
  const [votes, setVotes] = useState<Record<number, 1 | -1>>({});
  const [realism, setRealism] = useState(0);
  const [comment, setComment] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [adjusted, setAdjusted] = useState("");
  /** A turn stopped partway and can be continued without repeating (or re-paying for) what was done. */
  const [canContinue, setCanContinue] = useState(false);
  /** Groups this interview's verdicts in the dashboard history. A new one per "Start". */
  const sessionId = useRef<string>("");
  /** Signed commit pin from the server, so every turn reads the same code. */
  const pin = useRef<string>("");
  const bottom = useRef<HTMLDivElement>(null);

  async function loadFree() {
    const res = await fetch("/api/free").catch(() => null);
    if (res?.ok) setFreeInfo((await res.json()) as FreeInfo);
  }

  useEffect(() => {
    // Links from the dashboard can preselect a repo, mode and topic: /interview?repo=a/b&mode=topic&topic=auth
    const params = new URLSearchParams(window.location.search);
    const qMode = params.get("mode");
    setRepo(params.get("repo") ?? readLocal("dd_repo") ?? "");
    if (MODES.some((m) => m.value === qMode)) setMode(qMode as Mode);
    if (params.get("topic")) setTopic(params.get("topic")!.slice(0, 120));
    // Links from the dashboard already say which repo and what kind of talk: skip ahead.
    if (params.get("repo")) setStep(MODES.some((m) => m.value === qMode) && (qMode !== "topic" || params.get("topic")) ? 3 : 2);
    const savedProvider = readLocal("dd_provider");
    const p = (PROVIDERS.some((x) => x.id === savedProvider) ? savedProvider : "anthropic") as ProviderId;
    setProvider(p);
    setModel(readLocal(`dd_model_${p}`) ?? "");
    const saved = loadKey(p);
    setApiKey(saved.key);
    setRememberKey(saved.remembered);
    const savedTier = readLocal("dd_tier");
    if (savedTier === "key" || (savedTier === "pro" && isPro) || (savedTier === "free" && !isPro)) setTier(savedTier);
    else if (!isPro && saved.key) setTier("key");
    loadFree();
  }, [isPro]);

  function chooseProvider(p: ProviderId) {
    setProvider(p);
    setModel(readLocal(`dd_model_${p}`) ?? "");
    const saved = loadKey(p);
    setApiKey(saved.key);
    setRememberKey(saved.remembered);
  }
  // Braces matter: an effect must return nothing or a cleanup function. Newer browsers make
  // scrollIntoView() return a Promise, which React would later try to call as cleanup and crash.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines]);

  const name = voice === "daddy" ? "Daddy" : "Dad";

  async function refreshProgress(r = repo) {
    const res = await fetch(`/api/progress?repo=${encodeURIComponent(r)}`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json().catch(() => null)) as Partial<Progress> | null;
    // Accept only well-formed progress, so odd data can never crash the page.
    setProgress({
      topics: data && typeof data.topics === "object" && data.topics ? data.topics : {},
      mocks: Array.isArray(data?.mocks) ? data.mocks : [],
    });
  }

  function toggleDaddy() {
    if (voice === "daddy") return setVoice("dad");
    if (readLocal("dd_daddy") === "yes" || window.confirm("You sure? This one's not for the office.\n\nDaddy mode is an adults-only, innuendo-humor voice. Same questions, cheekier delivery.")) {
      writeLocal("dd_daddy", "yes");
      setVoice("daddy");
    }
  }

  /** Sends one turn and streams the reply into the chat. */
  async function turn(message: string | null, resume = false) {
    setBusy(true);
    setCanContinue(false);
    if (message !== null) setLines((l) => [...l, { who: "you", text: message }]);
    let dadIndex = -1;
    const append = (delta: string) =>
      setLines((l) => {
        if (dadIndex === -1 || l[dadIndex]?.who !== "dad") {
          dadIndex = l.length;
          return [...l, { who: "dad", text: delta }];
        }
        const copy = l.slice();
        copy[dadIndex] = { who: "dad", text: copy[dadIndex].text + delta };
        return copy;
      });
    const add = (line: Line) => setLines((l) => { dadIndex = -1; return [...l, line]; });

    try {
      const res = await fetch("/api/interview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          repo, mode, voice, topic: topic || undefined, hard,
          jobDescription: mode === "job" && message === null && !resume ? jobDescription : undefined, history: history.current, message,
          ...(resume ? { resume: true } : {}), sessionId: sessionId.current || undefined, pin: pin.current || undefined,
          ...(tier === "free"
            ? { tier: "free" }
            : tier === "pro"
              ? { proMode }
            : tier === "key" && apiKey.trim()
              ? { apiKey: apiKey.trim(), provider, model: model.trim() || undefined }
              : {}),
        }),
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        add({ who: "error", text: err.error ?? `Error ${res.status}` });
        return false;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const raw = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          if (!raw.trim()) continue;
          const e = JSON.parse(raw) as { type: string; delta?: string; kind?: string; detail?: string; message?: string; history?: unknown[]; balanceMicroUsd?: number; pin?: string; resumable?: boolean };
          if (e.type === "credit" && typeof e.balanceMicroUsd === "number") setCreditMicro(e.balanceMicroUsd);
          if (e.type === "text") append(e.delta ?? "");
          else if (e.type === "tool") add({ who: "tool", text: `${name} is looking at ${e.kind === "commit" ? "commit " : ""}${e.detail}` });
          else if (e.type === "notice") add({ who: "notice", text: e.message ?? "" });
          else if (e.type === "error") {
            add({ who: "error", text: e.message ?? "Something went wrong." });
            // The turn stopped partway: keep what was already done and offer to continue from there.
            if (e.resumable && Array.isArray(e.history)) {
              history.current = e.history;
              if (typeof e.pin === "string") pin.current = e.pin;
              setCanContinue(true);
            }
          }
          else if (e.type === "done" && e.history) {
            history.current = e.history;
            if (typeof e.pin === "string") pin.current = e.pin;
          }
        }
      }
      return true;
    } catch {
      add({ who: "error", text: "Connection lost. Try again." });
      return false;
    } finally {
      setBusy(false);
      refreshProgress();
    }
  }

  async function start(e: FormEvent) {
    e.preventDefault();
    writeLocal("dd_repo", repo);
    writeLocal("dd_tier", tier);
    if (tier === "key") {
      writeLocal("dd_provider", provider);
      writeLocal(`dd_model_${provider}`, model.trim());
      storeKey(provider, apiKey.trim(), rememberKey);
    }
    if (tier === "free" && freeInfo && !freeInfo.accepted) {
      const res = await fetch("/api/free", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accept: acceptTerms }),
      }).catch(() => null);
      if (!res?.ok) return;
      await loadFree();
    }
    history.current = [];
    pin.current = "";
    setVotes({});
    setRealism(0);
    setComment("");
    setFeedbackSent(false);
    setAdjusted("");
    sessionId.current = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "";
    setLines([]);
    setStarted(true);
    refreshProgress(repo);
    const ok = await turn(null);
    if (!ok && history.current.length === 0) setStarted(false);
  }

  function sendFeedback(body: Record<string, unknown>) {
    if (!sessionId.current) return Promise.resolve(false);
    return fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: sessionId.current, mode, tier, ...body }),
    }).then((r) => r.ok, () => false);
  }

  function vote(turnIndex: number, rating: 1 | -1) {
    setVotes((v) => ({ ...v, [turnIndex]: rating }));
    sendFeedback({ kind: "question", turn: turnIndex, rating });
  }

  async function adjust(key: string) {
    const res = await fetch("/api/prefs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ adjust: key }) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { summary?: string } | undefined;
    setAdjusted(res?.ok && data?.summary ? `Saved. Next interview: ${data.summary}.` : "Couldn't save that. Try again.");
  }

  async function rateSession(e: FormEvent) {
    e.preventDefault();
    if (!realism) return;
    if (await sendFeedback({ kind: "session", rating: realism, comment: comment.trim() || undefined })) setFeedbackSent(true);
  }

  async function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    setInput("");
    await turn(t);
  }

  if (!started) {
    const kind = MODES.find((m) => m.value === mode)!;
    const freeBlocked = tier === "free" && (!freeInfo || Boolean(freeInfo.block && freeInfo.block !== "terms_not_accepted"));
    const needsTerms = tier === "free" && Boolean(freeInfo && !freeInfo.accepted && !freeInfo.block);
    const brainLabel =
      tier === "pro" ? `Dad Pro (${proMode === "auto" ? "Auto" : proMode === "max" ? "Max" : "Economy"})`
      : tier === "key" ? `Your ${preset.label} key`
      : "Free (Google Gemini)";
    const kindReady = (mode !== "topic" || topic.trim().length > 0) && (mode !== "job" || jobDescription.trim().length >= 80);
    const keyReady = tier !== "key" || apiKey.trim().length > 0;
    const steps = ["Repo", "Kind of talk", "Start"];

    return (
      <div className="setup">
        <h1>Sit down, {login}.</h1>
        <p className="quote">&ldquo;{step === 1 ? "Which project are we talking about?" : step === 2 ? "And what kind of talk is this?" : "Alright. Ready when you are."}&rdquo;</p>

        <ol className="stepper" aria-label="Steps">
          {steps.map((s, i) => {
            const n = i + 1;
            const state = n === step ? "now" : n < step ? "done" : "";
            const reachable = n < step || (n === 2 && repo.trim()) || (n === 3 && repo.trim() && kindReady);
            return (
              <li key={s} className={state} aria-current={n === step ? "step" : undefined}>
                <button type="button" onClick={() => reachable && setStep(n)} disabled={!reachable}>
                  <span className="dot">{n}</span>
                  {s}
                </button>
              </li>
            );
          })}
        </ol>

        {step === 1 && (
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); if (repo.trim()) setStep(2); }}>
            <RepoPicker value={repo} onChange={setRepo} />
            <div className="setup-nav">
              <button className="btn" type="submit" disabled={!repo.trim()}>Next</button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); if (kindReady) setStep(3); }}>
            <div className="kinds" role="radiogroup" aria-label="Kind of talk">
              {MODES.map((m) => (
                <button
                  type="button"
                  key={m.value}
                  role="radio"
                  aria-checked={mode === m.value}
                  className="kind"
                  onClick={() => setMode(m.value)}
                >
                  <span className="k-icon" style={{ "--c": m.color } as React.CSSProperties} aria-hidden="true">{m.icon}</span>
                  <span>
                    <strong>{m.label}</strong>
                    <span className="k-text">{m.hint}</span>
                  </span>
                </button>
              ))}
            </div>
            {mode === "topic" && (
              <label>
                <span className="label">Which topic?</span>
                <input className="field" required autoFocus placeholder="e.g. auth, the database, caching" value={topic} onChange={(e) => setTopic(e.target.value)} />
              </label>
            )}
            {mode === "job" && (
              <label>
                <span className="label">The job posting</span>
                <textarea
                  className="field"
                  rows={7}
                  required
                  minLength={80}
                  maxLength={MAX_JOB}
                  placeholder="Paste the whole posting: responsibilities, requirements, nice-to-haves."
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                />
                <span className="muted small">Used for this interview only, never saved on our servers.</span>
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={hard} onChange={(e) => setHard(e.target.checked)} />
              <span>Make it harder <span className="muted">(no easy questions, more &ldquo;what if&rdquo; twists)</span></span>
            </label>
            <div className="setup-nav">
              <button className="btn" type="submit" disabled={!kindReady}>Next</button>
              <button type="button" className="link" onClick={() => setStep(1)}>Back</button>
            </div>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={start} className="card stack">
            <dl className="summary">
              <dt>Repo</dt>
              <dd>{repo}</dd>
              <dd><button type="button" className="link small" onClick={() => setStep(1)}>Change</button></dd>
              <dt>Talk</dt>
              <dd>{kind.label}{hard ? ", harder" : ""}{mode === "topic" && topic ? `: ${topic}` : ""}</dd>
              <dd><button type="button" className="link small" onClick={() => setStep(2)}>Change</button></dd>
              <dt>Dad uses</dt>
              <dd>{brainLabel}</dd>
              <dd><button type="button" className="link small" onClick={() => setShowBrain((v) => !v)} aria-expanded={showBrain || needsTerms}>{showBrain ? "Done" : "Change"}</button></dd>
            </dl>

            {tier === "free" && !freeInfo && <p className="muted small" style={{ margin: 0 }}>Checking the free tier…</p>}
            {tier === "free" && freeInfo && !freeInfo.block && (
              <p className="muted small" style={{ margin: 0 }}>
                {freeInfo.interviewsLeft} of {freeInfo.limits.interviewsPerDay} free interviews left today. Better questions? <a href="/pro">Dad Pro</a> uses Claude.
              </p>
            )}
            {tier === "free" && freeInfo?.block && freeInfo.block !== "terms_not_accepted" && (
              <p className="error small" style={{ margin: 0 }}>{freeInfo.message}</p>
            )}
            {needsTerms && (
              <label className="check small">
                <input type="checkbox" required checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} />
                <span>{freeInfo!.terms}</span>
              </label>
            )}

            {(showBrain || (tier === "key" && !keyReady)) && (
              <div className="stack" style={{ gap: 12, borderTop: "1px solid var(--line)", paddingTop: 16 }}>
                <div className="modes" role="radiogroup" aria-label="Who pays for Dad's thinking">
                  {isPro && <button type="button" role="radio" aria-checked={tier === "pro"} className={`chip ${tier === "pro" ? "on" : ""}`} onClick={() => setTier("pro")}>Dad Pro</button>}
                  {!isPro && <button type="button" role="radio" aria-checked={tier === "free"} className={`chip ${tier === "free" ? "on" : ""}`} onClick={() => setTier("free")}>Free</button>}
                  <button type="button" role="radio" aria-checked={tier === "key"} className={`chip ${tier === "key" ? "on" : ""}`} onClick={() => setTier("key")}>My own API key</button>
                </div>

                {tier === "pro" && (
                  <>
                    <div className="modes">
                      {([["auto", "Auto"], ["max", "Max"], ["economy", "Economy"]] as const).map(([v, label]) => (
                        <button type="button" key={v} className={`chip small ${proMode === v ? "on" : ""}`} onClick={() => setProMode(v)}>{label}</button>
                      ))}
                    </div>
                    <p className="muted small" style={{ margin: 0 }}>
                      {proMode === "auto" && "Recommended. A strong model for most talks, our strongest for Hard mode."}
                      {proMode === "max" && "Our strongest model every time. Uses your credit about twice as fast."}
                      {proMode === "economy" && "Our cheapest model. Stretches your credit furthest; questions may be simpler."}
                    </p>
                  </>
                )}

                {tier === "key" && (
                  <>
                    <label>
                      <span className="label">AI provider</span>
                      <select className="field" value={provider} onChange={(e) => chooseProvider(e.target.value as ProviderId)}>
                        {PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id}>{p.label}{p.note ? ` (${p.note})` : ""}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="label">Your {preset.label} API key</span>
                      <input className="field" type="password" autoComplete="off" spellCheck={false} required placeholder="Paste your key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
                    </label>
                    {provider !== "anthropic" && (
                      <label>
                        <span className="label">Model{preset.defaultModel ? "" : " (required)"}</span>
                        <input
                          className="field"
                          autoComplete="off"
                          spellCheck={false}
                          required={!preset.defaultModel && Boolean(apiKey.trim())}
                          placeholder={preset.defaultModel || "The model name from your provider's docs"}
                          value={model}
                          onChange={(e) => setModel(e.target.value)}
                        />
                      </label>
                    )}
                    <p className="muted small" style={{ margin: 0 }}>
                      Get a key at <a href={preset.keyUrl} target="_blank" rel="noreferrer">{new URL(preset.keyUrl).hostname}</a>. It stays in this browser
                      and is only sent with your messages; we never store it.
                      {provider === "gemini" && <> On Gemini&rsquo;s free tier, Google may use what you send to improve its products.</>}
                      {provider !== "anthropic" && <> Dad is tuned for Claude, so other models may ask vaguer questions.</>}
                    </p>
                    <label className="check small">
                      <input type="checkbox" checked={rememberKey} onChange={(e) => setRememberKey(e.target.checked)} /> Remember the key on this device
                    </label>
                  </>
                )}
              </div>
            )}

            <div className="setup-nav">
              <button className="btn big red" type="submit" disabled={busy || freeBlocked || !keyReady}>
                Start the interview
              </button>
              <button type="button" className="link" onClick={() => setStep(2)}>Back</button>
              <button type="button" className="link small right" onClick={toggleDaddy}>{voice === "daddy" ? "Daddy mode is on (turn off)" : "Hidden mode"}</button>
            </div>
          </form>
        )}

        <p className="muted small">
          The conversation stays in this tab. Only Dad&rsquo;s grades and one-line notes are saved, for your <a href="/dashboard">dashboard</a>.
        </p>
      </div>
    );
  }

  const topics = Object.entries(progress?.topics ?? {});
  // Which of Dad's messages each line is (0 = first), so feedback can point at it without storing its text.
  const dadTurn: number[] = [];
  lines.reduce((n, l, i) => ((dadTurn[i] = n), l.who === "dad" ? n + 1 : n), 0);
  const dadMessages = lines.filter((l) => l.who === "dad").length;
  return (
    <div className="interview">
      <div className="chat">
        <div className="chat-head">
          <strong>{repo}</strong>
          <span className="muted small">{MODES.find((m) => m.value === mode)?.label}{hard ? ", hard" : ""}{voice === "daddy" ? ", Daddy mode" : ""}</span>
          {creditMicro !== null && (
            <a href="/pro" className="muted small">
              Credit ${(Math.floor(Math.max(creditMicro, 0) / 10_000) / 100).toFixed(2)}
            </a>
          )}
          <button className="link small right" onClick={() => setStarted(false)} disabled={busy}>New session</button>
        </div>
        <div className="lines">
          {lines.map((l, i) =>
            l.who === "dad" ? (
              <div key={i} className="bubble dad">
                <DadFace size={38} mood={voice} />
                <span className="who">{name}</span>
                <div>
                  <DadText text={l.text} />
                  {!(busy && i === lines.length - 1) && sessionId.current && (
                    <div className="vote" aria-label="Rate this message">
                      <button type="button" className={`link small ${votes[dadTurn[i]] === 1 ? "on" : ""}`} aria-pressed={votes[dadTurn[i]] === 1} onClick={() => vote(dadTurn[i], 1)}>Good question</button>
                      <button type="button" className={`link small ${votes[dadTurn[i]] === -1 ? "on" : ""}`} aria-pressed={votes[dadTurn[i]] === -1} onClick={() => vote(dadTurn[i], -1)}>Off</button>
                    </div>
                  )}
                </div>
              </div>
            )
            : l.who === "you" ? <div key={i} className="bubble you"><span className="who">You</span><div>{l.text}</div></div>
            : <div key={i} className={`meta ${l.who}`}>{l.text}</div>,
          )}
          {busy && <div className="meta tool">{name} is thinking…</div>}
          <div ref={bottom} />
        </div>
        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <textarea
            className="field"
            rows={2}
            placeholder="Explain yourself…"
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
          />
          <div className="row">
            <button className="btn" type="submit" disabled={busy || !input.trim()}>Send</button>
            <button type="button" className="chip" disabled={busy} onClick={() => send("/hint")}>{voice === "daddy" ? "Beg" : "Hint"}</button>
            <button type="button" className="chip" disabled={busy} onClick={() => send("/skip")}>Skip</button>
            <button type="button" className="chip" disabled={busy} onClick={() => send("/done")}>Done</button>
            {canContinue && (
              <button type="button" className="btn" disabled={busy} onClick={() => turn(null, true)} title="Pick up where Dad left off, without paying again for what he already did">
                Continue
              </button>
            )}
          </div>
        </form>
      </div>

      <aside className="card report">
        <strong>Report card</strong>
        {topics.length === 0 ? (
          <p className="muted small">&ldquo;You haven&rsquo;t even talked to me yet.&rdquo;</p>
        ) : (
          <ul>
            {topics.map(([t, v]) => (
              <li key={t}>
                {v?.status === "solid" || v?.status === "partial" || v?.status === "weak" ? <GradeMagnet status={v.status} /> : null}
                <div><b>{t}</b><div className="muted small">{v?.notes}</div></div>
              </li>
            ))}
          </ul>
        )}
        {progress?.mocks?.length ? (
          <p className="small">Last sit-down: <b>{progress.mocks[progress.mocks.length - 1].score}/10</b></p>
        ) : null}
        {dadMessages >= 2 && sessionId.current && (
          <form className="realism" onSubmit={rateSession}>
            <strong>How real did this feel?</strong>
            {feedbackSent ? (
              <>
                <p className="muted small" style={{ margin: "6px 0 0" }}>Thanks. Dad read it. He&rsquo;s not saying anything, but he read it.</p>
                <span className="small">Change Dad for next time?</span>
                <div className="modes">
                  {ADJUSTMENTS.map(([key, label]) => (
                    <button type="button" key={key} className="chip small" onClick={() => adjust(key)}>{label}</button>
                  ))}
                </div>
                {adjusted && <p className="small" role="status" style={{ margin: 0 }}>{adjusted} <a href="/me">All settings</a></p>}
              </>
            ) : (
              <>
                <div className="scale" role="radiogroup" aria-label="1 = nothing like a real interview, 5 = just like one">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button type="button" key={n} role="radio" aria-checked={realism === n} className={`chip ${realism === n ? "on" : ""}`} onClick={() => setRealism(n)}>{n}</button>
                  ))}
                </div>
                <div className="muted small scale-l"><span>Nothing like it</span><span>Just like a real one</span></div>
                {realism > 0 && (
                  <>
                    <textarea className="field small" rows={2} maxLength={1000} placeholder="What felt off? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
                    <button className="chip" type="submit">Send</button>
                  </>
                )}
              </>
            )}
          </form>
        )}
      </aside>
    </div>
  );
}
