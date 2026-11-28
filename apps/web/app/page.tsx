import { currentUser } from "@/lib/auth";
import CopyCommand from "./CopyCommand";
import DemoChat from "./DemoChat";
import { GradeMagnet, Magnets } from "./ui";

export const dynamic = "force-dynamic";

const MARKETPLACE = "https://marketplace.visualstudio.com/items?itemName=dissappointeddaddy.disappointed-dad-vscode";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await currentUser().catch(() => null);
  const startHref = user ? "/interview" : "/api/auth/github?next=%2Finterview";

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}

      <section className="hero" aria-labelledby="hero-title">
        <div>
          <Magnets as="h1" id="hero-title" text="Can you explain your own code?" />
          <p className="lede">
            Dad reads your repo, picks the decisions an interviewer would ask about, and makes you explain why you built it
            that way. Better him than the hiring panel.
          </p>
          <div className="cta-row">
            <a className="btn big red" href={startHref}>{user ? "Start an interview" : "Start free with GitHub"}</a>
            <a className="link" href="#how">See how it works</a>
          </div>
          <p className="muted small also">Free to start. No credit card. Dad never stores your code.</p>
        </div>
        <DemoChat />
      </section>

      <section className="section" id="how" aria-labelledby="how-title">
        <h2 id="how-title">How it works</h2>
        <ol className="steps">
          <li>
            <h3>Pick a repo</h3>
            <p className="muted">Any of your public GitHub repos, or your local folder from the terminal or VS Code.</p>
          </li>
          <li>
            <h3>Dad asks why</h3>
            <p className="muted">
              Real questions about your files and commits, one at a time, with the follow-ups a real interviewer would ask.
            </p>
          </li>
          <li>
            <h3>Get your report card</h3>
            <p className="muted">
              A grade for every decision, a better way to say it, and the weak spots Dad will bring up again until they stick.
            </p>
          </li>
        </ol>
      </section>

      <section className="section" aria-labelledby="grades-title">
        <h2 id="grades-title">How Dad grades you</h2>
        <div className="grades-row">
          <div>
            <GradeMagnet status="solid" />
            <p><b>Solid.</b> You said what it does, why you chose it, and what it costs you.</p>
          </div>
          <div>
            <GradeMagnet status="partial" />
            <p><b>Partial.</b> You know what it does, but the why is fuzzy. It comes back in a few days.</p>
          </div>
          <div>
            <GradeMagnet status="weak" />
            <p><b>Weak.</b> Dad teaches it, then asks again tomorrow. That&rsquo;s the deal.</p>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="pricing-title">
        <h2 id="pricing-title">What it costs</h2>
        <p>No subscription. Pick whatever suits you; you can switch any time.</p>
        <div className="plans">
          <div className="card">
            <h3>Free</h3>
            <div className="plan-price">0</div>
            <ul className="muted">
              <li>2 interviews a day, in the browser</li>
              <li>Runs on Google Gemini, and Google may use what you send</li>
            </ul>
          </div>
          <div className="card">
            <h3>Your own key</h3>
            <div className="plan-price">Your provider&rsquo;s price</div>
            <ul className="muted">
              <li>Claude, GPT, Gemini, DeepSeek, Groq or OpenRouter</li>
              <li>Browser, terminal and VS Code. No limits from us</li>
            </ul>
          </div>
          <div className="note">
            <h3>Dad Pro</h3>
            <div className="plan-price">Pay as you go</div>
            <ul>
              <li>Claude, the model Dad is built for</li>
              <li>Prepaid in Birr with telebirr or CBE, charged at real cost</li>
            </ul>
            <a href="/pro">Top up Pro</a>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="ways-title">
        <h2 id="ways-title">Use it where you code</h2>
        <div className="ways">
          <div>
            <h3>Browser</h3>
            <p className="muted">Nothing to install. Sign in with GitHub and pick a repo.</p>
          </div>
          <div>
            <h3>Terminal</h3>
            <p className="muted">Reads your local folder, uncommitted work included. Run <code>dad</code> in your project.</p>
            <CopyCommand command="npm install -g disappointed-dad" />
          </div>
          <div>
            <h3>VS Code</h3>
            <p className="muted">
              Search <b>Disappointed Dad</b> in Extensions, or <a href={MARKETPLACE}>open the Marketplace page</a>. Click a file Dad
              mentions to jump to it.
            </p>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="privacy-title">
        <h2 id="privacy-title">What happens to your code</h2>
        <ul className="facts">
          <li>Dad never reads <code>.env</code> files, keys or anything in <code>.gitignore</code>.</li>
          <li>Your code and your answers are never stored. Only grades and Dad&rsquo;s one-line notes are.</li>
          <li>You can see, edit or delete everything Dad knows about you. <a href="/privacy">Read the privacy policy</a>.</li>
        </ul>
        <div className="cta-row" style={{ marginTop: 28 }}>
          <a className="btn big red" href={startHref}>{user ? "Start an interview" : "Start free with GitHub"}</a>
        </div>
      </section>
    </>
  );
}
