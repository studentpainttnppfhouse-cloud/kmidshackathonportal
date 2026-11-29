import Link from "next/link";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "1rem",
        padding: "2rem 1rem",
        textAlign: "center",
        background: "#1f2a4f",
        color: "#f6f1e7",
        fontFamily: "Poppins, Inter, system-ui, sans-serif",
      }}
    >
      <h1 style={{ fontSize: "clamp(5rem, 24vw, 9rem)", fontWeight: 800, lineHeight: 1, margin: 0 }}>
        404
      </h1>
      <p style={{ fontSize: "1.125rem", margin: 0, maxWidth: "26rem", color: "#e8ebf5" }}>
        That page does not exist, or the link has moved.
      </p>
      <Link
        href="/"
        style={{
          marginTop: "0.5rem",
          padding: "0.75rem 1.75rem",
          borderRadius: 999,
          background: "#c2346a",
          color: "#fff",
          fontWeight: 600,
          textDecoration: "none",
        }}
      >
        Home
      </Link>
      <Link href="/dashboard" style={{ fontSize: "0.875rem", color: "#c9d0ea", textDecoration: "underline" }}>
        Staff: go to the dashboard
      </Link>
    </main>
  );
}
