import { execFile } from "node:child_process";
import fs from "node:fs";
import readline from "node:readline/promises";
import Anthropic from "@anthropic-ai/sdk";
import {
  DEFAULT_SERVER_URL, MAX_JOB_DESCRIPTION, dueDate, dueTopics, emptyMemory, FileMemoryStore, InterviewSession, isProviderId, looksLikeApiKey, looksLikeModel, PROVIDERS, ProviderError, loadProgress, loadProjectConfig, loadUserConfig, saveUserConfig, userConfigPath,
  type Mode, type Progress, type Provider, type ProviderId, type UserConfig, type Voice,
} from "@disappointed-dad/core";

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  pink: (s: string) => `\x1b[35m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
};

const HELP = `
${c.bold("Disappointed Dad")}: "I'm not angry. I'm just disappointed you can't explain your own backend."

Run inside the project you want to be grilled on.

  dad                   Talk: a normal interview about this project
  dad again             Redo the topics you got wrong before ("We've been over this.")
  dad sitdown           Strict 5-question mock interview, scored /10
  dad topic <name>      Only one area, e.g. dad topic auth
  dad job <file>        Prepare for a specific job: save the posting as a text file, e.g. dad job posting.txt
  dad reportcard        Your grades so far, and what's due for review
  dad memory            What Dad remembers about you across projects (dad memory forget to wipe it)
  dad proud             See if Dad is proud of you yet

  --hard                Harder questions, more constraint twists
  --endless             Keeps going until you type /done
  --provider <name>     anthropic, openai, gemini, openrouter, deepseek or groq (your own key)
  --model <id>          Model to use (default claude-opus-5-5, or gpt-oss:20b with --local)
  --local               Use a local Ollama model: free, and nothing leaves your machine
  --ollama-url <url>    Ollama address (default http://localhost:11434)
  --hosted              Use Dad Pro, no API key needed (after dad login)
  --pro-mode <mode>     Dad Pro model: auto (default), max (strongest), economy (cheapest)

During a session: /hint  /skip  /done  /quit

Setup, pick one:
  dad config set-key    Your own key: Anthropic, OpenAI, Gemini (free tier), OpenRouter, DeepSeek, Groq
  dad --local           Ollama on your machine (dad config use-local makes it the default)
  dad login             Dad Pro subscribers: sign in with GitHub, no key needed

Account: dad whoami · dad logout
`;

const SECRET_HELP = `
${c.pink(c.bold("Daddy mode"))} (opt-in, not for the office)

  daddy                 Same interview, cheekier voice
  daddy harder          --hard
  daddy dontstop        --endless
  daddy again | sitdown | topic <name>
  /beg                  ...asks for a hint

Teams can disable it with {"daddyMode": false} in .disappointed-dad.json
`;

interface Parsed {
  command: string;
  rest: string[];
  hard: boolean;
  endless: boolean;
  model?: string;
  daddyFlag: boolean;
  all: boolean;
  local: boolean;
  hosted: boolean;
  ollamaUrl?: string;
  providerId?: ProviderId;
  proMode?: "auto" | "max" | "economy";
}

function parse(argv: string[]): Parsed {
  const p: Parsed = { command: "talk", rest: [], hard: false, endless: false, daddyFlag: false, all: false, local: false, hosted: false };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--hard") p.hard = true;
    else if (a === "--endless") p.endless = true;
    else if (a === "--daddy") p.daddyFlag = true;
    else if (a === "--all") p.all = true;
    else if (a === "--model") p.model = argv[++i];
    else if (a === "--local") p.local = true;
    else if (a === "--hosted") p.hosted = true;
    else if (a === "--pro-mode") {
      const m = argv[++i];
      if (m !== "auto" && m !== "max" && m !== "economy") {
        console.error('--pro-mode must be "auto", "max" or "economy".');
        process.exit(1);
      }
      p.proMode = m;
    }
    else if (a === "--provider") {
      const id = (argv[++i] ?? "").toLowerCase();
      if (!isProviderId(id)) {
        console.error(`Unknown provider "${id}". Choose one of: ${Object.keys(PROVIDERS).join(", ")}`);
        process.exit(1);
      }
      p.providerId = id;
    }
    else if (a === "--ollama-url") { p.ollamaUrl = argv[++i]; p.local = true; }
    else if (a === "-h" || a === "--help") positional.unshift("help");
    else positional.push(a);
  }
  if (positional.length) [p.command, ...p.rest] = positional;
  // Daddy aliases map onto real features.
  if (p.command === "harder") { p.command = "talk"; p.hard = true; }
  if (p.command === "dontstop") { p.command = "talk"; p.endless = true; }
  return p;
}

async function ask(rl: readline.Interface, prompt: string) {
  try {
    return (await rl.question(prompt)).trim();
  } catch {
    return "/quit"; // stdin closed (Ctrl+C / Ctrl+D)
  }
}

const GRADE: Record<string, string> = { solid: c.green("A "), partial: c.yellow("C "), weak: c.red("D-") };

function reportCard(progress: Progress) {
  const topics = Object.entries(progress.topics);
  if (!topics.length) {
    console.log(`\n${c.bold("Report card")}: empty. "You haven't even talked to me yet." Run ${c.cyan("dad")}.\n`);
    return;
  }
  console.log(`\n${c.bold(`Report card: ${progress.project}`)}  ${c.dim(`updated ${progress.updated}`)}\n`);
  for (const [name, t] of topics) {
    console.log(`  ${GRADE[t.status] ?? "? "}  ${c.bold(name)}  ${c.dim(`${t.notes}  (review ${dueDate(t)})`)}`);
  }
  const due = dueTopics(progress);
  if (due.length) console.log(`\n  ${c.bold(`Due for review today: ${due.length}`)}. Run ${c.cyan("dad again")}.`);
  if (progress.mocks.length) {
    const last = progress.mocks[progress.mocks.length - 1];
    console.log(`\n  Last sit-down: ${c.bold(`${last.score}/10`)} on ${last.date}. Weakest: ${last.weakest}`);
  }
  const weak = topics.filter(([, t]) => t.status !== "solid").length;
  console.log(
    `\n  ${weak ? `"${weak} topic${weak > 1 ? "s" : ""} to work on. I expected more." Run ${c.cyan("dad again")}.` : '"Straight A\'s. Run dad proud."'}\n`,
  );
}

async function memory(forget: boolean) {
  const store = new FileMemoryStore();
  if (forget) {
    await store.save(emptyMemory());
    console.log(`\n"Fine. I've forgotten everything." ${c.dim(`(cleared ${store.path})`)}\n`);
    return;
  }
  const { habits } = await store.load();
  if (!habits.length) {
    console.log(`\n${c.bold("Memory")}: empty. Dad notes habits he spots across your projects, never code.\n`);
    return;
  }
  console.log(`\n${c.bold("What Dad remembers about you")}  ${c.dim(store.path)}\n`);
  for (const h of habits) {
    const mark = h.kind === "strength" ? c.green("+") : c.red("-");
    console.log(`  ${mark} ${h.text}  ${c.dim(`noticed ${h.seen}x, last ${h.last}${h.project ? ` in ${h.project}` : ""}`)}`);
  }
  console.log(c.dim(`\n  Wipe it: dad memory forget\n`));
}

function proud(progress: Progress) {
  const topics = Object.values(progress.topics);
  const lastMock = progress.mocks[progress.mocks.length - 1];
  if (topics.length >= 5 && topics.every((t) => t.status === "solid") && (lastMock?.score ?? 0) >= 9) {
    console.log(`\n"...I'm proud of you, kid. Don't tell your mother."\n`);
  } else {
    console.log(`\n"Proud? Let's not get ahead of ourselves." (Needs 5+ topics all solid and a 9+/10 sit-down.)\n`);
  }
}

async function resolveVoice(rl: readline.Interface, defaultVoice: Voice, p: Parsed, root: string): Promise<Voice> {
  if (defaultVoice !== "daddy" && !p.daddyFlag) return "dad";
  if (loadProjectConfig(root).daddyMode === false) {
    console.log(c.dim("Daddy mode is disabled for this project (.disappointed-dad.json). Dad will see you instead."));
    return "dad";
  }
  const config = loadUserConfig();
  if (config.daddyUnlocked) return "daddy";
  const answer = await ask(rl, `${c.pink("You sure? This one's not for the office.")} Adults only, innuendo humor. Unlock? (y/N) `);
  if (answer.toLowerCase() !== "y") return "dad";
  saveUserConfig({ ...config, daddyUnlocked: true });
  return "daddy";
}

/** Which backend to use: explicit flag > saved default > whatever credentials exist. */
/** Environment variables people already use for each provider's key. */
const ENV_KEYS: Record<ProviderId, string[]> = {
  anthropic: ["ANTHROPIC_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  deepseek: ["DEEPSEEK_API_KEY"],
  groq: ["GROQ_API_KEY"],
};

function keyFor(id: ProviderId, config: UserConfig): string | undefined {
  for (const name of ENV_KEYS[id]) if (process.env[name]) return process.env[name];
  return id === "anthropic" ? config.apiKey : config.keys?.[id];
}

/** The OpenAI-compatible provider in use (flag > saved choice). */
const byokProviderId = (p: Parsed, config: UserConfig): ProviderId | undefined => p.providerId ?? config.providerId;

function pickProvider(p: Parsed, config: UserConfig): Provider {
  if (p.local) return "ollama";
  if (p.hosted) return "hosted";
  if (p.providerId) return p.providerId === "anthropic" ? "anthropic" : "openai-compatible";
  if (config.provider) return config.provider;
  if (process.env.ANTHROPIC_API_KEY || config.apiKey) return "anthropic";
  if (config.hostedToken) return "hosted";
  return "anthropic";
}

const serverUrl = (config: UserConfig) => (process.env.DAD_SERVER_URL ?? config.serverUrl ?? DEFAULT_SERVER_URL).replace(/\/$/, "");

function openBrowser(url: string) {
  if (!/^https?:\/\//.test(url)) return;
  // No shell involved, so a URL can't inject commands.
  const [cmd, args] =
    process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
    : process.platform === "darwin" ? ["open", [url]]
    : ["xdg-open", [url]];
  execFile(cmd, args as string[], () => {});
}

async function login() {
  const config = loadUserConfig();
  const server = serverUrl(config);
  const start = await fetch(`${server}/api/cli/start`, { method: "POST" }).catch(() => null);
  if (!start?.ok) throw new Error(`Can't reach the Disappointed Dad server at ${server}.`);
  const s = (await start.json()) as { device_code: string; user_code: string; verification_url: string; interval: number; expires_in: number };
  if (!s.verification_url.startsWith(server)) throw new Error("Server sent an unexpected login link. Aborting.");

  console.log(`\nYour code: ${c.bold(s.user_code)}`);
  console.log(`Opening ${c.cyan(s.verification_url)}\n(If nothing opens, paste that link into your browser.)`);
  openBrowser(s.verification_url);
  process.stdout.write(c.dim("Waiting for you to approve it in the browser..."));

  const deadline = Date.now() + s.expires_in * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, s.interval * 1000));
    const res = await fetch(`${server}/api/cli/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ device_code: s.device_code }),
    }).catch(() => null);
    if (!res) continue;
    const j = (await res.json().catch(() => ({}))) as { token?: string; login?: string; error?: string };
    if (res.ok && j.token) {
      saveUserConfig({ ...loadUserConfig(), hostedToken: j.token, hostedLogin: j.login, serverUrl: server });
      console.log(`\n\n${c.green("Signed in")} as ${j.login}. "Good. Now sit down." Run ${c.cyan("dad")} in a project.`);
      return;
    }
    if (j.error !== "authorization_pending") break;
  }
  throw new Error("Login expired. Run dad login again.");
}

async function logout() {
  const config = loadUserConfig();
  if (config.hostedToken) {
    await fetch(`${serverUrl(config)}/api/cli/logout`, { method: "POST", headers: { authorization: `Bearer ${config.hostedToken}` } }).catch(() => null);
  }
  const { hostedToken: _t, hostedLogin: _l, ...rest } = config;
  saveUserConfig(rest.provider === "hosted" ? { ...rest, provider: undefined } : rest);
  console.log('Signed out. "Fine. Call me when you\'re ready to talk."');
}

async function whoami() {
  const config = loadUserConfig();
  const provider = pickProvider({ local: false, hosted: false } as Parsed, config);
  const byok = config.providerId ? PROVIDERS[config.providerId] : undefined;
  console.log(`Default mode: ${c.bold(
    provider === "ollama" ? "local (Ollama)"
    : provider === "hosted" ? "Dad Pro"
    : provider === "openai-compatible" && byok ? `your own ${byok.label} key (${config.providerModel ?? byok.defaultModel ?? "no model chosen"})`
    : "your own Anthropic key",
  )}`);
  if (!config.hostedToken) return console.log(c.dim("Not signed in. (Only needed for Dad Pro: dad login)"));
  const res = await fetch(`${serverUrl(config)}/api/me`, { headers: { authorization: `Bearer ${config.hostedToken}` } }).catch(() => null);
  if (!res?.ok) return console.log(c.yellow("Your login is invalid or the server is unreachable. Run: dad login"));
  const me = (await res.json()) as { login: string; plan: string; pro_source: string | null; credit_usd: number; used_today: number; daily_limit: number };
  if (me.pro_source === "credit") console.log(`Signed in as ${me.login} (Pro): $${me.credit_usd.toFixed(2)} credit left`);
  else if (me.plan === "pro") console.log(`Signed in as ${me.login} (Pro, on the house): ${me.used_today}/${me.daily_limit} requests today`);
  else console.log(`Signed in as ${me.login}: no Pro credit. Top up at ${serverUrl(config)}/pro, or use your own key (dad config set-key)`);
}

/** Errors that a retry can't fix (bad key, no Pro, daily limit): end the interview instead of offering to continue. */
function isFatal(err: unknown): boolean {
  if (err instanceof ProviderError) return [401, 403, 404].includes(err.status);
  if (err instanceof Anthropic.APIError) return [400, 401, 402, 403, 404, 429].includes(err.status ?? 0);
  return false;
}

/** A small "thinking" indicator on stderr, only in an interactive terminal. */
function spinner(label: string) {
  const tty = Boolean(process.stderr.isTTY);
  const frames = ["|", "/", "-", "\\"];
  let timer: NodeJS.Timeout | null = null;
  let i = 0;
  return {
    start() {
      if (!tty || timer) return;
      timer = setInterval(() => process.stderr.write(`\r${c.dim(`${frames[i++ % frames.length]} ${label}`)}`), 120);
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
      process.stderr.write(`\r${" ".repeat(label.length + 4)}\r`);
    },
  };
}

function explainError(err: unknown, provider: Provider) {
  const local = provider === "ollama";
  if (err instanceof ProviderError) {
    const hint =
      err.status === 401 || err.status === 403 ? " Your key was rejected: check it, or set a new one with dad config set-key."
      : err.status === 404 ? " That model may not exist for this provider: pick another with --model."
      : err.status === 429 ? " You've hit the provider's rate limit or quota. Wait a bit and try again."
      : "";
    console.error(c.red(`\n${err.message}${hint}`));
    return;
  }
  if (local && err instanceof Anthropic.APIConnectionError) {
    console.error(c.red("\nCan't reach Ollama. Is it running? Start it with: ollama serve"));
  } else if (local && err instanceof Anthropic.NotFoundError) {
    console.error(c.red("\nThat model isn't downloaded. Run: ollama pull gpt-oss:20b (or pass --model <name>)"));
  } else if (provider === "hosted" && err instanceof Anthropic.AuthenticationError) {
    console.error(c.red("\nYour login expired. Run: dad login"));
  } else if (provider === "hosted" && err instanceof Anthropic.APIError && err.status === 402) {
    console.error(c.red("\nDad Pro isn't active on your account. Use your own key (dad config set-key) or --local."));
  } else if (provider === "hosted" && err instanceof Anthropic.RateLimitError) {
    console.error(c.red("\nDaily limit reached (resets at midnight UTC). Use your own key (dad config set-key) or --local meanwhile."));
  } else if (provider === "hosted" && err instanceof Anthropic.APIConnectionError) {
    console.error(c.red("\nCan't reach the Disappointed Dad server. Check your connection and try again."));
  } else if (err instanceof Anthropic.AuthenticationError) {
    console.error(c.red("\nNo valid API key. Set ANTHROPIC_API_KEY or run: dad config set-key"));
  } else if (err instanceof Anthropic.RateLimitError) {
    console.error(c.red("\nRate limited by the API. Give it a minute and try again."));
  } else if (err instanceof Anthropic.APIError) {
    console.error(c.red(`\nAPI error ${err.status}: ${err.message}`));
  } else if (err instanceof Anthropic.AnthropicError) {
    console.error(c.red(`\n${err.message}`));
  } else {
    console.error(c.red(`\n${err instanceof Error ? err.message : String(err)}`));
  }
}

export async function main(argv: string[], defaultVoice: Voice) {
  const p = parse(argv);
  const root = process.cwd();
  const provider = pickProvider(p, loadUserConfig());
  const local = provider === "ollama";

  if (["login", "logout", "whoami"].includes(p.command)) {
    try {
      await (p.command === "login" ? login() : p.command === "logout" ? logout() : whoami());
    } catch (err) {
      console.error(c.red(`\n${err instanceof Error ? err.message : String(err)}`));
      process.exitCode = 1;
    }
    return;
  }

  if (p.command === "help") {
    console.log(HELP + (p.all || defaultVoice === "daddy" ? SECRET_HELP : c.dim("There's a hidden mode. Try: dad --help --all\n")));
    return;
  }
  if (p.command === "reportcard") return reportCard(loadProgress(root));
  if (p.command === "proud") return proud(loadProgress(root));
  if (p.command === "memory") return memory(p.rest[0] === "forget");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on("SIGINT", () => { console.log(c.dim("\n\"Fine. Walk away. We'll talk later.\"")); process.exit(0); });

  try {
    if (p.command === "config") {
      const config = loadUserConfig();
      if (p.rest[0] === "set-key") {
        const ids = Object.keys(PROVIDERS) as ProviderId[];
        console.log("\nWhich AI provider is your key for?");
        ids.forEach((id, i) => console.log(`  ${i + 1}. ${PROVIDERS[id].label}${PROVIDERS[id].note ? c.dim(` (${PROVIDERS[id].note})`) : ""}`));
        const choice = p.providerId ?? ids[Number(await ask(rl, "Number: ")) - 1];
        if (!choice) return console.log("No provider chosen.");
        const preset = PROVIDERS[choice];
        console.log(c.dim(`Get a key at ${preset.keyUrl}`));
        const key = await ask(rl, `Paste your ${preset.label} API key (stored in your home folder, not this project): `);
        if (!key) return console.log("No key entered.");
        if (!looksLikeApiKey(key)) return console.log("That doesn't look like an API key (no spaces, at least 16 characters).");
        let model = preset.defaultModel;
        if (choice !== "anthropic") {
          const typed = await ask(rl, preset.defaultModel ? `Model [${preset.defaultModel}]: ` : "Model name (see the provider's model list): ");
          model = typed || preset.defaultModel;
          if (!model || !looksLikeModel(model)) return console.log("A model name is needed for this provider.");
        }
        saveUserConfig(
          choice === "anthropic"
            ? { ...config, apiKey: key, provider: "anthropic" }
            : { ...config, keys: { ...config.keys, [choice]: key }, providerId: choice, providerModel: model, provider: "openai-compatible" },
        );
        console.log(`Saved to ${userConfigPath()}. Dad will use ${preset.label}${choice === "anthropic" ? "" : ` (${model})`}.`);
        if (choice === "gemini") console.log(c.dim("Note: on Gemini's free tier, Google may use your prompts (including code snippets) to improve its products."));
      } else if (p.rest[0] === "lock-daddy") {
        saveUserConfig({ ...config, daddyUnlocked: false });
        console.log("Daddy mode locked again.");
      } else if (p.rest[0] === "use-local") {
        saveUserConfig({ ...config, provider: "ollama" });
        console.log("Default is now a local Ollama model. Nothing leaves your machine.");
      } else if (p.rest[0] === "use-claude") {
        saveUserConfig({ ...config, provider: "anthropic" });
        console.log("Default is now the Claude API with your key.");
      } else if (p.rest[0] === "use-hosted") {
        saveUserConfig({ ...config, provider: "hosted" });
        console.log("Default is now Dad Pro (run dad login if you haven't).");
      } else if (p.rest[0] === "set-server" && /^https?:\/\//.test(p.rest[1] ?? "")) {
        saveUserConfig({ ...config, serverUrl: p.rest[1].replace(/\/$/, "") });
        console.log(`Server set to ${p.rest[1]}. Run dad login.`);
      } else {
        console.log("Usage: dad config set-key | use-local | use-claude | use-hosted | set-server <url> | lock-daddy");
      }
      return;
    }

    const modes: Record<string, Mode> = { talk: "talk", again: "again", sitdown: "sitdown", topic: "topic", job: "job" };
    const mode = modes[p.command];
    if (!mode) {
      console.log(`Unknown command "${p.command}". "Did you even read the help?"\n${HELP}`);
      return;
    }
    if (mode === "topic" && !p.rest.length) {
      console.log("Which topic? e.g. dad topic auth");
      return;
    }
    let jobDescription: string | undefined;
    if (mode === "job") {
      const file = p.rest.join(" ");
      if (!file) {
        console.log("Save the job posting as a text file, then: dad job posting.txt");
        return;
      }
      try {
        jobDescription = fs.readFileSync(file, "utf8").trim();
      } catch {
        console.log(`Couldn't read "${file}". Save the job posting as a text file and pass its path.`);
        return;
      }
      if (jobDescription.length < 80) {
        console.log("That job description is very short. Paste the whole posting into the file.");
        return;
      }
      if (jobDescription.length > MAX_JOB_DESCRIPTION) {
        console.log(c.dim(`The posting is long; Dad reads the first ${MAX_JOB_DESCRIPTION.toLocaleString("en")} characters.`));
        jobDescription = jobDescription.slice(0, MAX_JOB_DESCRIPTION);
      }
    }

    const config = loadUserConfig();
    const byokId = provider === "openai-compatible" ? byokProviderId(p, config) : undefined;
    if (provider === "openai-compatible" && (!byokId || !keyFor(byokId, config))) {
      const label = byokId ? PROVIDERS[byokId].label : "that provider";
      console.log(`\nNo ${label} key found. Run ${c.cyan("dad config set-key")}${byokId ? ` or set ${ENV_KEYS[byokId][0]}` : ""}.\n`);
      return;
    }
    if (provider === "anthropic" && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN && !config.apiKey) {
      console.log(`\n"Before we talk, I need a brain." Pick one:\n
  ${c.cyan("dad config set-key")}    Use your own key: Anthropic, OpenAI, Gemini (has a free tier), OpenRouter…
  ${c.cyan("dad --local")}           Use a local Ollama model (free, nothing leaves your machine)
  ${c.cyan("dad login")}             Dad Pro subscribers: no key needed\n`);
      return;
    }
    const voice = await resolveVoice(rl, defaultVoice, p, root);
    const accent = voice === "daddy" ? c.pink : c.cyan;
    const name = voice === "daddy" ? "Daddy" : "Dad";

    console.log(c.dim("Reading your project (secrets and ignored files are skipped)..."));
    if (local) console.log(c.dim("Local mode: using Ollama, nothing leaves this machine."));
    if (provider === "hosted") console.log(c.dim("Dad Pro: snippets pass through the Disappointed Dad server to the AI and are never stored."));
    const session = await InterviewSession.create({
      root,
      memoryStore: new FileMemoryStore(),
      provider,
      ollamaUrl: p.ollamaUrl,
      serverUrl: serverUrl(config),
      hostedToken: config.hostedToken,
      proMode: p.proMode,
      mode,
      voice,
      topic: mode === "topic" ? p.rest.join(" ") : undefined,
      jobDescription,
      hard: p.hard,
      endless: p.endless,
      providerId: byokId,
      model: p.model ?? (local ? undefined : byokId ? config.providerModel : config.model),
      apiKey: byokId ? keyFor(byokId, config) : process.env.ANTHROPIC_API_KEY ? undefined : config.apiKey,
    });
    console.log(c.dim(`${session.snapshot.fileCount} files in ${session.snapshot.name}. Commands: /hint /skip /done /quit\n`));

    let started = false;
    const spin = spinner(`${name} is thinking...`);
    const handlers = {
      onText: (d: string) => {
        spin.stop();
        if (!started) { process.stdout.write(accent(c.bold(`${name} › `))); started = true; }
        process.stdout.write(d);
      },
      onToolUse: (kind: string, detail: string) => {
        spin.stop();
        process.stdout.write(c.dim(`${started ? "\n" : ""}  (${name} is looking at ${kind === "commit" ? "commit " : ""}${detail})\n`));
        started = false;
        spin.start();
      },
      onNotice: (m: string) => {
        spin.stop();
        console.log(c.yellow(`\n${m}`));
      },
      onProgressCreated: (dir: string) =>
        console.log(c.dim(`\n  (Progress saved in ${dir}. Add it to .gitignore if you don't want it committed.)`)),
    };

    /** Runs one turn. On a temporary failure the interview keeps going and the turn can be continued. */
    let canContinue = false;
    const turn = async (text: string | null, resume = false): Promise<void> => {
      started = false;
      canContinue = false;
      spin.start();
      try {
        if (resume) await session.resume(handlers);
        else if (text === null) await session.start(handlers);
        else await session.send(text, handlers);
        process.stdout.write("\n\n");
      } catch (err) {
        spin.stop();
        if (isFatal(err)) throw err;
        explainError(err, provider);
        canContinue = session.canResume;
        console.log(
          c.dim(canContinue ? "  Press Enter to continue where Dad left off, or type something else.\n" : "  Try again, or type /quit.\n"),
        );
      } finally {
        spin.stop();
      }
    };

    await turn(null);
    for (;;) {
      let input = await ask(rl, c.bold("you › "));
      if (!input) {
        if (canContinue) await turn(null, true);
        continue;
      }
      if (input === "/quit" || input === "/exit") break;
      if (input === "/beg") input = "/hint";
      await turn(input);
      if (input === "/done") break;
    }
    console.log(c.dim(`See how you did: dad reportcard`));
  } catch (err) {
    explainError(err, provider);
    process.exitCode = 1;
  } finally {
    rl.close();
  }
}
