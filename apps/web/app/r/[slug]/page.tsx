import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { loadCard } from "@/lib/cards";
import { appUrl } from "@/lib/env";
import { remark } from "@/lib/reportcard";
import { GradeMagnet } from "../../ui";
import CardOwner from "./CardOwner";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

const day = (d: Date) => new Date(d).toISOString().slice(0, 10);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadCard((await params).slug);
  if (!found) return { title: "Report card not found", robots: { index: false } };
  const title = `${found.login}'s report card for ${found.repo}: ${found.card.overall}`;
  const description = `${found.card.graded} design decisions graded by Disappointed Dad, an AI interviewer that makes developers defend their own code.`;
  return {
    title,
    description,
    openGraph: { title, description, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ReportCardPage({ params }: Props) {
  const { slug } = await params;
  const found = await loadCard(slug);
  if (!found) notFound();
  const { card } = found;
  const viewer = await currentUser().catch(() => null);
  const url = `${appUrl()}/r/${slug}`;

  return (
    <div className="rc-wrap">
      <article className="rc">
        <header className="rc-head">
          <div>
            <div className="rc-school">Disappointed Dad School of Engineering</div>
            <h1 className="rc-title">Report card</h1>
          </div>
          <div className="rc-overall" aria-label={`Overall grade ${card.overall}`}>
            <span className="rc-overall-l">Overall</span>
            <span className="rc-overall-n">{card.overall}</span>
          </div>
        </header>

        <dl className="rc-fields">
          <div><dt>Student</dt><dd className="mono">{found.login}</dd></div>
          <div><dt>Subject</dt><dd className="mono"><a href={`https://github.com/${found.repo}`} rel="nofollow noreferrer">{found.repo}</a></dd></div>
          <div><dt>Issued</dt><dd className="mono">{day(found.updatedAt)}</dd></div>
          <div><dt>Sit-down</dt><dd className="mono">{card.mock ? `${card.mock.score}/10` : "not taken"}</dd></div>
        </dl>

        <table className="rc-table">
          <thead>
            <tr><th>Design decision</th><th>Grade</th><th>Dad&rsquo;s remarks</th></tr>
          </thead>
          <tbody>
            {card.topics.map((t) => (
              <tr key={t.topic}>
                <th>{t.topic}</th>
                <td className="rc-grade"><GradeMagnet status={t.status} /></td>
                <td>{t.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <footer className="rc-foot">
          <p className="rc-remark">&ldquo;{remark(card.overall)}&rdquo;</p>
          <div className="rc-sign">
            <span className="rc-sig" aria-hidden="true">Dad</span>
            <span className="rc-sig-line">Signed, Dad</span>
          </div>
        </footer>
        <p className="rc-fine">
          Issued by disappointed-dad.vercel.app. Grades come from an AI interviewer that asked {found.login} to explain the
          design decisions in this repository. They grade the explanations, not the code, and say nothing about who wrote it.
        </p>
      </article>

      {viewer?.id === found.userId ? (
        <CardOwner repo={found.repo} url={url} />
      ) : (
        <div className="card no-print">
          <strong>Can you explain your own code?</strong>
          <p className="muted" style={{ margin: "6px 0 14px" }}>Dad reads your repo and asks you why you built it that way. Free to start.</p>
          <a className="btn" href="/">Get your own report card</a>
        </div>
      )}
    </div>
  );
}
