"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";

export default function AdminLogin() {
  const [email, setEmail] = useState("admindpe2026@gmail.com");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  // ── Email & Password Login ─────────────────────────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.push("/admin/dashboard");
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/invalid-credential" || code === "auth/user-not-found" || code === "auth/wrong-password") {
        setError("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
      } else if (code === "auth/too-many-requests") {
        setError("ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่");
      } else if (code === "auth/network-request-failed") {
        setError("ไม่มีการเชื่อมต่ออินเทอร์เน็ต");
      } else {
        setError("เกิดข้อผิดพลาด: " + (err?.message || code));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "65vh", padding: "1rem" }}>
      <div
        className="glass-panel hover-scale"
        style={{
          width: "100%",
          maxWidth: "400px",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
          padding: "2rem 1.8rem",
          borderRadius: "18px",
          border: "1.5px solid var(--border-color)",
          boxShadow: "0 20px 40px -10px rgba(0,0,0,0.08)",
        }}
      >
        {/* Header */}
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: "2.6rem", marginBottom: "0.3rem" }}>🛡️</div>
          <h2 className="text-gradient" style={{ fontSize: "1.55rem", fontWeight: 900, marginBottom: "0.25rem" }}>
            Admin Login
          </h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>
            ระบบจัดการผลการแข่งขันฟุตซอล กรมพลศึกษา 2569
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div
            style={{
              background: "rgba(255,51,102,0.12)",
              color: "var(--danger-color)",
              padding: "0.75rem 1rem",
              borderRadius: "10px",
              fontSize: "0.85rem",
              textAlign: "center",
              fontWeight: 700,
              border: "1px solid rgba(255,51,102,0.25)",
            }}
          >
            ⚠️ {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: "1.1rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--text-primary)" }}>
              📧 อีเมลผู้ดูแลระบบ (Email)
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              placeholder="admin@example.com"
              style={{
                padding: "0.8rem 1rem",
                borderRadius: "10px",
                border: "1.5px solid var(--border-color)",
                background: "var(--bg-primary)",
                color: "var(--text-primary)",
                fontSize: "0.95rem",
                fontWeight: 600,
                outline: "none",
                transition: "border-color 0.2s",
              }}
              onFocus={e => e.target.style.borderColor = "var(--accent-color)"}
              onBlur={e => e.target.style.borderColor = "var(--border-color)"}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--text-primary)" }}>
              🔑 รหัสผ่าน (Password)
            </label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              placeholder="••••••••"
              autoFocus
              style={{
                padding: "0.8rem 1rem",
                borderRadius: "10px",
                border: "1.5px solid var(--border-color)",
                background: "var(--bg-primary)",
                color: "var(--text-primary)",
                fontSize: "1rem",
                outline: "none",
                transition: "border-color 0.2s",
              }}
              onFocus={e => e.target.style.borderColor = "var(--accent-color)"}
              onBlur={e => e.target.style.borderColor = "var(--border-color)"}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              marginTop: "0.5rem",
              padding: "0.95rem",
              borderRadius: "12px",
              background: "var(--accent-color)",
              color: "#000",
              fontWeight: 800,
              fontSize: "1rem",
              border: "none",
              opacity: loading ? 0.7 : 1,
              cursor: loading ? "not-allowed" : "pointer",
              transition: "all 0.2s",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.5rem",
              boxShadow: "0 4px 14px rgba(0,0,0,0.1)",
            }}
          >
            {loading ? (
              <>
                <span
                  style={{
                    display: "inline-block",
                    width: "16px",
                    height: "16px",
                    border: "2px solid rgba(0,0,0,0.3)",
                    borderTopColor: "#000",
                    borderRadius: "50%",
                    animation: "spin 0.7s linear infinite",
                  }}
                />
                กำลังเข้าสู่ระบบ...
              </>
            ) : (
              "🔐 เข้าสู่ระบบ"
            )}
          </button>
        </form>

        {/* Footer Note */}
        <p style={{ textAlign: "center", fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "-0.3rem" }}>
          เฉพาะคณะกรรมการและผู้ดูแลระบบ | กรมพลศึกษา 2569
        </p>
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
