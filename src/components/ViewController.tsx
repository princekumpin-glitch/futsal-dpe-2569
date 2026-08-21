"use client";

import { useEffect, useState } from "react";

export default function ViewController() {
  const [ratio, setRatio] = useState("auto"); // "auto", "16:9", "21:9"
  const [theme, setTheme] = useState("light"); // "dark", "light"

  useEffect(() => {
    document.documentElement.setAttribute("data-aspect-ratio", ratio);
  }, [ratio]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return (
    <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
      {/* Theme Toggle */}
      <div style={{ display: "flex", gap: "0.25rem", alignItems: "center", background: "var(--bg-glass)", padding: "0.25rem", borderRadius: "8px" }}>
        <button
          onClick={() => setTheme("light")}
          title="โหมดสว่าง"
          style={{
            padding: "6px",
            borderRadius: "6px",
            background: theme === "light" ? "var(--accent-color)" : "transparent",
            color: theme === "light" ? "#fff" : "var(--text-secondary)",
            display: "flex", alignItems: "center", justifyContent: "center"
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
        </button>
        <button
          onClick={() => setTheme("dark")}
          title="โหมดมืด"
          style={{
            padding: "6px",
            borderRadius: "6px",
            background: theme === "dark" ? "var(--accent-color)" : "transparent",
            color: theme === "dark" ? "#000" : "var(--text-secondary)",
            display: "flex", alignItems: "center", justifyContent: "center"
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
        </button>
      </div>

      {/* Aspect Ratio Toggle */}
      <div style={{ display: "flex", gap: "0.25rem", alignItems: "center", background: "var(--bg-glass)", padding: "0.25rem", borderRadius: "8px" }}>
        <button
          onClick={() => setRatio("auto")}
          title="หน้าจอปกติ (Auto)"
          style={{
            padding: "6px", borderRadius: "6px",
            background: ratio === "auto" ? "var(--accent-color)" : "transparent",
            color: ratio === "auto" ? "#000" : "var(--text-secondary)",
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>
        </button>
        <button
          onClick={() => setRatio("16:9")}
          title="สัดส่วน 16:9"
          style={{
            padding: "6px", borderRadius: "6px",
            background: ratio === "16:9" ? "var(--accent-color)" : "transparent",
            color: ratio === "16:9" ? "#000" : "var(--text-secondary)",
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2" ry="2"></rect></svg>
        </button>
        <button
          onClick={() => setRatio("21:9")}
          title="สัดส่วน 21:9"
          style={{
            padding: "6px", borderRadius: "6px",
            background: ratio === "21:9" ? "var(--accent-color)" : "transparent",
            color: ratio === "21:9" ? "#000" : "var(--text-secondary)",
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="7" width="22" height="10" rx="2" ry="2"></rect></svg>
        </button>
      </div>

      {/* Admin Login Button */}
      <a
        href="/admin"
        title="เข้าสู่ระบบผู้ดูแล (กรอกผลการแข่งขัน)"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "36px",
          height: "36px",
          borderRadius: "50%",
          background: "var(--bg-glass)",
          border: "1.5px solid rgba(255,255,255,0.3)",
          color: "var(--text-secondary)",
          cursor: "pointer",
          backdropFilter: "blur(8px)",
          transition: "all 0.2s ease",
          textDecoration: "none",
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLAnchorElement).style.background = "var(--accent-color)";
          (e.currentTarget as HTMLAnchorElement).style.color = "#fff";
          (e.currentTarget as HTMLAnchorElement).style.transform = "scale(1.1)";
          (e.currentTarget as HTMLAnchorElement).style.boxShadow = "0 4px 15px rgba(0,0,0,0.2)";
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLAnchorElement).style.background = "var(--bg-glass)";
          (e.currentTarget as HTMLAnchorElement).style.color = "var(--text-secondary)";
          (e.currentTarget as HTMLAnchorElement).style.transform = "scale(1)";
          (e.currentTarget as HTMLAnchorElement).style.boxShadow = "none";
        }}
      >
        {/* Shield + Person icon */}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          <circle cx="12" cy="10" r="2.5"/>
          <path d="M7.5 17c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4"/>
        </svg>
      </a>
    </div>
  );
}
