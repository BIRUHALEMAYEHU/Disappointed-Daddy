import type { Metadata } from "next";
import type { ReactNode } from "react";
import { currentUser } from "@/lib/auth";
import { Magnets } from "./ui";
import "./globals.css";

const SITE = process.env.APP_URL ?? "https://disappointed-dad.vercel.app";
const DESCRIPTION =
  "An AI interviewer that reads your repository and makes you defend the design decisions in it, before a real interviewer does. Terminal, VS Code and browser.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Disappointed Dad: defend your own code", template: "%s | Disappointed Dad" },
  description: DESCRIPTION,
  openGraph: { title: "Disappointed Dad", description: DESCRIPTION, url: SITE, siteName: "Disappointed Dad", type: "website" },
  twitter: { card: "summary", title: "Disappointed Dad", description: DESCRIPTION },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef4f0" },
    { media: "(prefers-color-scheme: dark)", color: "#121a2e" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(() => null);
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Caveat:wght@600;700&family=Lilita+One&display=swap"
        />
      </head>
      <body>
        <header className="masthead">
          <div className="masthead-in">
            <a className="wordmark" href={user ? "/dashboard" : "/"} aria-label="Disappointed Dad, home">
              <span className="wordmark-text">Disappointed</span>
              <Magnets text="Dad" />
            </a>
            <nav className="nav" aria-label="Main">
              {user && <a href="/dashboard">Dashboard</a>}
              <a href="/interview">Interview</a>
              {user && <a className="hide-sm" href="/me">Your Dad</a>}
              <a href="/pro">Pro</a>
              {user ? (
                <form action="/api/auth/logout" method="post">
                  <button className="link" type="submit" title={`Signed in as ${user.login}`}>Sign out</button>
                </form>
              ) : (
                <a className="chip" href="/api/auth/github?next=%2Fdashboard">Sign in</a>
              )}
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="footer">
          <div className="footer-in">
            <span>Disappointed Dad, MIT licensed</span>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="https://www.npmjs.com/package/disappointed-dad">npm package</a>
            <a href="https://marketplace.visualstudio.com/items?itemName=dissappointeddaddy.disappointed-dad-vscode">VS Code extension</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
