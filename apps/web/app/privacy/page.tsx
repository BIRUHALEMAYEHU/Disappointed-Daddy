import { contactEmail, LEGAL_UPDATED, operatorName } from "@/lib/legal";

export const metadata = { title: "Privacy policy" };

function Contact() {
  const email = contactEmail();
  return email ? <a href={`mailto:${email}`}>{email}</a> : <span>the contact address on this page (coming soon)</span>;
}

export default function PrivacyPage() {
  return (
    <article className="legal">
      <h1>Privacy policy</h1>
      <p className="muted">Last updated {LEGAL_UPDATED}. Plain English, and written to match exactly what the code does.</p>

      <h2>The short version</h2>
      <ul className="facts">
        <li><b>We never store your code or your answers.</b> Code snippets pass through our server to the AI you chose, and are not saved.</li>
        <li>We store your GitHub identity, Dad&rsquo;s grades and one-line notes, the habits he noticed, your settings, and payment records.</li>
        <li>You can see, edit, download and delete what Dad knows about you on the <a href="/me">Your Dad</a> page.</li>
        <li>On the <b>free tier</b>, Google may use what is sent to it, including code snippets, to improve its products.</li>
        <li>We don&rsquo;t sell your data, show ads, or use tracking or analytics cookies.</li>
      </ul>

      <h2>Who we are</h2>
      <p>Disappointed Dad is run by {operatorName()}. Questions about this policy: <Contact />.</p>

      <h2>What we collect and why</h2>
      <div className="table-wrap">
        <table className="spec">
          <thead><tr><th>Data</th><th>Why</th><th>Kept</th></tr></thead>
          <tbody>
            <tr><th>GitHub account: numeric ID, username, account creation date</th><td>Signing you in; the free tier&rsquo;s abuse checks (accounts must be 30+ days old)</td><td>While your account exists</td></tr>
            <tr><th>GitHub sign-in token</th><td>Reading public repositories on your behalf and listing your public repos. Only the <code>read:user</code> permission: no access to private code or write access.</td><td>Encrypted, in a cookie in your browser only, for up to 30 days</td></tr>
            <tr><th>Grades: topic names, grade, Dad&rsquo;s one-line note, file names graded, review dates, sit-down scores</th><td>Your dashboard, spaced repetition and report cards</td><td>Until you delete them</td></tr>
            <tr><th>Interview history: date, repo, mode, and Dad&rsquo;s verdicts</th><td>The history on your dashboard</td><td>Until you delete it</td></tr>
            <tr><th>Memory: short habits Dad noticed, and anything you add</th><td>So Dad can bring them up in later interviews</td><td>Until you delete them</td></tr>
            <tr><th>Your settings and the note you write about yourself</th><td>Changing how Dad runs your interviews</td><td>Until you change or delete them</td></tr>
            <tr><th>Report cards you publish</th><td>Showing them to anyone with the link. They are public by design.</td><td>Until you take them down</td></tr>
            <tr><th>Ratings and optional comments on interviews</th><td>Improving how realistic Dad is. Stored with the mode, plan and prompt version, never with the conversation.</td><td>Until you delete them</td></tr>
            <tr><th>Usage counts per day, and AI usage cost for Dad Pro</th><td>Daily limits, abuse prevention and charging prepaid credit</td><td>While your account exists</td></tr>
            <tr><th>Payments: bank, transaction reference, amount, payer name, receiving account, payment time, credit granted</th><td>Verifying payments, preventing reuse of a receipt, accounting</td><td>As long as accounting and tax rules require, even after you ask Dad to forget everything</td></tr>
            <tr><th>CLI sign-in tokens (stored only as a one-way hash)</th><td>Letting <code>dad login</code> use Dad Pro</td><td>Until you run <code>dad logout</code></td></tr>
            <tr><th>Your country (from your connection, not stored)</th><td>The free tier is not offered in the EU, EEA, Switzerland or the UK</td><td>Not stored</td></tr>
          </tbody>
        </table>
      </div>

      <h2>What we don&rsquo;t keep</h2>
      <ul className="facts">
        <li><b>Your code and your answers.</b> The conversation lives in your browser tab (or terminal). Each message is sent to our server, passed to the AI, and not saved.</li>
        <li><b>Your own API keys.</b> They stay in your browser (or your computer for the CLI and VS Code), are sent with each message, used for that message only, and never stored or logged.</li>
        <li><b>Job descriptions</b> you paste for job prep: used for that interview only.</li>
        <li>Secrets in your repo: Dad refuses to read <code>.env</code> files, keys and ignored folders, by design.</li>
      </ul>

      <h2>Who else handles your data</h2>
      <div className="table-wrap">
        <table className="spec">
          <thead><tr><th>Service</th><th>What for</th><th>What they get</th></tr></thead>
          <tbody>
            <tr><th>Vercel</th><td>Hosting the website (Frankfurt region)</td><td>Requests pass through it; it keeps basic request logs (time, path, status). We don&rsquo;t log message contents.</td></tr>
            <tr><th>Supabase</th><td>Our database (Frankfurt region)</td><td>The stored data listed above</td></tr>
            <tr><th>GitHub</th><td>Sign-in and reading public repositories</td><td>Your sign-in, and requests for repository files</td></tr>
            <tr><th>Anthropic (Claude)</th><td>Dad Pro, and your own key if you choose Anthropic</td><td>The interview conversation, including code snippets. Under its API terms Anthropic does not train on API data by default.</td></tr>
            <tr><th>Google (Gemini)</th><td>The free tier, and your own key if you choose Gemini</td><td>The interview conversation, including code snippets. <b>On the free tier, Google may use it to improve its products and people may review it.</b></td></tr>
            <tr><th>OpenAI, OpenRouter, DeepSeek, Groq</th><td>Only if you bring your own key for them</td><td>The interview conversation, under that provider&rsquo;s own terms</td></tr>
            <tr><th>verify.et</th><td>Checking Birr payment receipts</td><td>The bank and transaction reference you submit</td></tr>
          </tbody>
        </table>
      </div>
      <p>With Ollama (<code>dad --local</code>), nothing leaves your computer at all.</p>

      <h2>Cookies</h2>
      <p>
        Three, all needed to sign you in: <code>dd_session</code> (who you are, signed, 30 days), <code>dd_gh</code> (your GitHub token,
        encrypted, 30 days) and <code>dd_oauth</code> (protects the sign-in step, 10 minutes). No tracking, advertising or analytics cookies.
        Your browser may also keep your chosen settings and, if you ask it to, your API key in local storage.
      </p>

      <h2>Your choices and rights</h2>
      <ul className="facts">
        <li><b>See and download</b> everything Dad knows about you: <a href="/me">Your Dad</a> → Download everything.</li>
        <li><b>Correct or delete</b> memories, grades and history, or make Dad forget everything, on the same page.</li>
        <li><b>Delete your account</b> entirely (including usage records): write to <Contact />. Payment records are kept as long as the law requires.</li>
        <li>The CLI and VS Code extension keep grades and memory on your computer, in <code>.disappointed-dad/</code> and <code>~/.disappointed-dad/</code>. Delete those folders, or run <code>dad memory forget</code>.</li>
      </ul>

      <h2>Age</h2>
      <p>The free tier and Daddy mode are for people 18 or older. Disappointed Dad isn&rsquo;t meant for anyone under 16.</p>

      <h2>Security</h2>
      <p>
        Connections are encrypted. Sign-in cookies are signed or encrypted, CLI tokens are stored only as hashes, and the database
        can only be read by our server. No system is perfectly secure; if something goes wrong that affects your data, we&rsquo;ll tell you.
      </p>

      <h2>Changes</h2>
      <p>If we change what we collect, we&rsquo;ll update this page and its date first. Big changes will be announced on the site.</p>

      <p className="muted small">See also the <a href="/terms">terms of use</a>.</p>
    </article>
  );
}
