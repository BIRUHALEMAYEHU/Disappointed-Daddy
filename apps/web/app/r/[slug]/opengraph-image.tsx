import { ImageResponse } from "next/og";
import { loadCard } from "@/lib/cards";
import { gradeColor, LETTER } from "@/lib/reportcard";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Disappointed Dad report card";

const STATUS_COLOR = { solid: "#2E9E57", partial: "#C98A0E", weak: "#E4483D" } as const;

/** The preview picture shown when a report card link is shared on LinkedIn, X, Slack and so on. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const found = await loadCard((await params).slug);
  const overall = found?.card.overall ?? "?";
  const topics = found?.card.topics.slice(0, 5) ?? [];
  const more = (found?.card.topics.length ?? 0) - topics.length;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#EEF4F0", padding: 40, fontFamily: "sans-serif" }}>
        <div
          style={{
            flex: 1, display: "flex", flexDirection: "column", background: "#FFFDF6", border: "2px solid #E6E0CC",
            boxShadow: "inset 0 0 0 6px #FFFDF6", padding: "40px 48px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 24, color: "#5F6A85", letterSpacing: 2, textTransform: "uppercase" }}>Disappointed Dad</div>
              <div style={{ fontSize: 72, fontWeight: 800, color: "#1D2B4F", lineHeight: 1 }}>Report card</div>
              <div style={{ fontSize: 30, color: "#33405F", marginTop: 18, fontFamily: "monospace" }}>
                {found ? `${found.login}  /  ${found.repo}` : "Card not found"}
              </div>
            </div>
            <div
              style={{
                display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                width: 190, height: 190, border: `6px solid ${gradeColor(overall)}`, color: gradeColor(overall),
              }}
            >
              <div style={{ fontSize: 22, color: "#5F6A85", textTransform: "uppercase", letterSpacing: 2 }}>Overall</div>
              <div style={{ fontSize: 104, fontWeight: 800, lineHeight: 1 }}>{overall}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 30, borderTop: "2px solid #B9BDC3" }}>
            {topics.map((t) => (
              <div key={t.topic} style={{ display: "flex", alignItems: "center", fontSize: 28, padding: "10px 0", borderBottom: "1px solid #D6D8DB" }}>
                <div style={{ width: 60, fontWeight: 800, fontFamily: "monospace", color: STATUS_COLOR[t.status] ?? "#000" }}>{LETTER[t.status] ?? "?"}</div>
                <div style={{ color: "#1D2B4F" }}>{t.topic.slice(0, 60)}</div>
              </div>
            ))}
            {more > 0 && <div style={{ fontSize: 24, color: "#5F6A85", paddingTop: 10 }}>{`+ ${more} more`}</div>}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
