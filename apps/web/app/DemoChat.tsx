"use client";

import { useEffect, useState } from "react";
import { DadFace } from "./ui";

interface Say {
  who: "dad" | "you";
  text: string[];
}

/** One realistic exchange about a real kind of decision. */
const SCRIPT: Say[] = [
  { who: "dad", text: ["routes/orders.js and routes/users.js both call verifyToken() themselves. Why not mount it once in app.js?"] },
  { who: "you", text: ["so I don't have to repeat it?"] },
  { who: "dad", text: ["That's part of it. A teammate adds routes/admin.js and forgets the call. What happens?"] },
  { who: "you", text: ["anyone can hit the admin routes without a token"] },
  {
    who: "dad",
    text: [
      "Right, once I pointed at it.",
      "PARTIAL: you saw the risk, not the design rule behind it.",
      "Say it like this: \"Auth lives in one middleware, so a new route can't ship unprotected by accident.\"",
    ],
  },
];

/**
 * The hero's little conversation. Plays once (the page's only ambient motion); with reduced motion it shows the
 * whole exchange straight away.
 */
export default function DemoChat() {
  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(SCRIPT.length);
      return;
    }
    let cancelled = false;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      await sleep(600);
      for (let i = 0; i < SCRIPT.length; i++) {
        if (cancelled) return;
        if (SCRIPT[i].who === "dad") {
          setTyping(true);
          await sleep(1100);
          setTyping(false);
        } else {
          await sleep(700);
        }
        if (cancelled) return;
        setShown(i + 1);
        await sleep(SCRIPT[i].who === "dad" ? 1400 : 500);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="demo"
      role="img"
      aria-label="Example: Dad asks why authentication is checked in each route file instead of one middleware, the user answers, and Dad grades the answer PARTIAL with a better way to say it."
    >
      <div className="demo-head" aria-hidden="true">
        <DadFace size={40} />
        <div>
          <strong>Dad</strong>
          <div className="muted small">reading shop-api, 142 files</div>
        </div>
      </div>
      <div className="demo-body" aria-hidden="true">
        {SCRIPT.slice(0, shown).map((s, i) => (
          <div key={i} className={`say ${s.who}`}>
            {s.text.map((t, j) => (
              <p key={j} className={t.startsWith("PARTIAL") ? "verdict-line" : undefined}>{t}</p>
            ))}
          </div>
        ))}
        {typing && (
          <div className="say dad typing">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
    </div>
  );
}
