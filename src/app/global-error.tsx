"use client";
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return <html lang="en"><body style={{ background: "#16181a", color: "#f5f6f4", fontFamily: "system-ui", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}><div style={{ textAlign: "center", padding: 24 }}><h1>ScopeLock hit a problem</h1><p>Your records are safe. Please try again.</p><button onClick={reset} style={{ padding: "12px 20px", background: "#c6f135", border: 0, borderRadius: 8, fontWeight: 700 }}>Try again</button></div></body></html>;
}
