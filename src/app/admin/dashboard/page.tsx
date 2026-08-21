"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, signInWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, getDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import initialData from "@/data/tournament_data.json";

const LOCAL_KEY   = "futsal_tournament_data_draft_v5";
const LOCAL_TIME  = "futsal_tournament_last_saved_v5";
const FS_DOC      = "futsal_tournament_2569";

type Division = "ก" | "ข";
type AgeGroup = "U14" | "U16" | "U18";
type EventType = "goal" | "yellow" | "red" | "foul";

interface MatchEvent {
  id: string;
  min: string;
  type: EventType;
  team: "A" | "B";
  player: string;
}

// ─── helpers ─────────────────────────────────────────────────────────────────
function loadLocal(): any | null {
  try {
    const s = localStorage.getItem(LOCAL_KEY);
    if (!s) return null;
    const p = JSON.parse(s);
    return p?.fixtures && p?.groups ? p : null;
  } catch { return null; }
}

function saveLocal(d: any) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(d));
    const t = new Date().toLocaleTimeString("th-TH");
    localStorage.setItem(LOCAL_TIME, t);
    return t;
  } catch { return ""; }
}

const EVENT_ICONS: Record<EventType, string> = {
  goal: "⚽", yellow: "🟡", red: "🔴", foul: "🤚",
};
const EVENT_LABELS: Record<EventType, string> = {
  goal: "ประตู", yellow: "ใบเหลือง", red: "ใบแดง", foul: "ฟาล์ว",
};

// ─── component ───────────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const router  = useRouter();
  const mounted = useRef(false);

  // auth
  const [authState, setAuthState] = useState<"loading" | "ok" | "denied">("loading");
  const [userLabel, setUserLabel] = useState("");

  // data
  const [data,       setData]       = useState<any>(null);
  const [division,   setDivision]   = useState<Division>("ก");
  const [ageGroup,   setAgeGroup]   = useState<AgeGroup>("U18");
  const [filterDate, setFilterDate] = useState("all");

  // ui
  const [saving,      setSaving]      = useState(false);
  const [cloudOk,     setCloudOk]     = useState<boolean | null>(null);
  const [toast,       setToast]       = useState("");
  const [openEvents,  setOpenEvents]  = useState<number | null>(null); // match id
  const [editingMatch, setEditingMatch] = useState<any | null>(null); // match being edited

  // visitor stats state
  const [visitorCount, setVisitorCount] = useState<number | null>(null);
  const [todayVisitorCount, setTodayVisitorCount] = useState<number | null>(null);

  // event form state
  const [evMin,     setEvMin]     = useState("1");
  const [evType,    setEvType]    = useState<EventType>("goal");
  const [evTeam,    setEvTeam]    = useState<"A" | "B">("A");
  const [evPlayer,  setEvPlayer]  = useState("");

  // ── mount flag ───────────────────────────────────────────────────────────
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  // ── Live Visitor Stats Listener ──────────────────────────────────────────
  useEffect(() => {
    const unsubStats = onSnapshot(doc(db, "stats", "site_stats"), (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setVisitorCount(typeof d.views === "number" ? d.views : Number(d.views) || 0);
        setTodayVisitorCount(typeof d.todayViews === "number" ? d.todayViews : Number(d.todayViews) || 0);
      }
    });
    return () => unsubStats();
  }, []);

  // ── Auth guard (robust – never redirect before we know state) ──────────────
  useEffect(() => {
    const pinOk = typeof sessionStorage !== "undefined" &&
                  sessionStorage.getItem("admin_pin_auth") === "true";

    const unsub = onAuthStateChanged(auth, (user) => {
      if (!mounted.current) return;
      if (user) {
        setAuthState("ok");
        setUserLabel(user.email || "Admin");
      } else if (pinOk) {
        setAuthState("ok");
        setUserLabel("🔢 PIN Admin");
      } else {
        setAuthState("denied");
        // small delay so redirects don't race with static hydration
        setTimeout(() => router.replace("/admin"), 300);
      }
    });
    return () => unsub();
  }, [router]);

  // ── Load data once auth is ok ──────────────────────────────────────────────
  useEffect(() => {
    if (authState !== "ok") return;

    // 1. Load local draft first (instant)
    const local = loadLocal();
    setData(local ?? JSON.parse(JSON.stringify(initialData)));

    // 2. Try to pull Firestore (best-effort, non-blocking)
    (async () => {
      try {
        const snap = await getDoc(doc(db, "tournaments", FS_DOC));
        if (snap.exists()) {
          const d = snap.data();
          if (d?.fixtures && d?.groups && mounted.current) {
            setData(d);
            setCloudOk(true);
          }
        } else {
          setCloudOk(false); // no cloud doc yet
        }
      } catch {
        setCloudOk(false);
      }
    })();
  }, [authState]);

  // ── derived ────────────────────────────────────────────────────────────────
  const key      = `${division}_${ageGroup}`;
  const fixtures: any[] = data?.fixtures?.[key] ?? [];
  const dates    = Array.from(new Set(fixtures.map((f: any) => f.date).filter(Boolean))) as string[];
  const shown    = filterDate === "all" ? fixtures : fixtures.filter((f: any) => f.date === filterDate);
  const done     = shown.filter((m: any) => m.status === "จบการแข่งขัน").length;

  const allTeamsInDiv = useMemo(() => {
    const grps: any[] = data?.groups?.[key] ?? [];
    const teamSet = new Set<string>();
    grps.forEach((g: any) => (g.teams ?? []).forEach((t: string) => teamSet.add(t)));
    return Array.from(teamSet).sort();
  }, [data, key]);

  // ── mutators ────────────────────────────────────────────────────────────────
  const patch = (id: number, fields: Record<string, any>) =>
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      const arr: any[] = copy.fixtures[key] ?? [];
      const i = arr.findIndex((m: any) => m.id === id);
      if (i >= 0) Object.assign(arr[i], fields);
      return copy;
    });

  const handleSaveMatchEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMatch) return;
    patch(editingMatch.id, {
      teamA: (editingMatch.teamA || "").trim(),
      teamB: (editingMatch.teamB || "").trim(),
      group: (editingMatch.group || "").trim(),
      date: (editingMatch.date || "").trim(),
      time: (editingMatch.time || "").trim(),
    });
    setEditingMatch(null);
    showToast(`✅ แก้ไขคู่ที่ ${editingMatch.matchNo} เรียบร้อย (กด "บันทึก" เพื่อส่งขึ้น Cloud)`);
  };

  const adjustScore = (id: number, field: "scoreA" | "scoreB", delta: number) => {
    const m = fixtures.find((x: any) => x.id === id);
    if (!m) return;
    const v = Math.max(0, (Number(m[field]) || 0) + delta);
    const extra = m.status === "ยังไม่แข่งขัน" ? { status: "กำลังแข่งขัน" } : {};
    patch(id, { [field]: v, ...extra });
  };

  const setScore = (id: number, field: "scoreA" | "scoreB", raw: string) => {
    const n = parseInt(raw, 10);
    if (isNaN(n) || n < 0) return;
    const m = fixtures.find((x: any) => x.id === id);
    const extra = m?.status === "ยังไม่แข่งขัน" ? { status: "กำลังแข่งขัน" } : {};
    patch(id, { [field]: n, ...extra });
  };

  const setStatus = (id: number, status: string) => patch(id, { status });

  // ── Events ─────────────────────────────────────────────────────────────────
  const addEvent = (matchId: number) => {
    const ev: MatchEvent = {
      id: Date.now().toString(),
      min: evMin,
      type: evType,
      team: evTeam,
      player: evPlayer.trim() || "-",
    };
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      const arr: any[] = copy.fixtures[key] ?? [];
      const i = arr.findIndex((m: any) => m.id === matchId);
      if (i >= 0) {
        arr[i].events = [...(arr[i].events ?? []), ev];
      }
      return copy;
    });
    setEvPlayer("");
  };

  const removeEvent = (matchId: number, evId: string) => {
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      const arr: any[] = copy.fixtures[key] ?? [];
      const i = arr.findIndex((m: any) => m.id === matchId);
      if (i >= 0) arr[i].events = (arr[i].events ?? []).filter((e: MatchEvent) => e.id !== evId);
      return copy;
    });
  };

  const clearEvents = (matchId: number) => {
    if (!confirm("ล้าง event ทั้งหมดในคู่นี้?")) return;
    patch(matchId, { events: [] });
  };

  // ── Save ────────────────────────────────────────────────────────────────────
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const handleSave = useCallback(async () => {
    if (!data) return;
    setSaving(true);
    const t = saveLocal(data);
    try {
      await setDoc(doc(db, "tournaments", FS_DOC), {
        ...data,
        updatedAtISO: new Date().toISOString(),
        updatedAtTime: t,
        updatedBy: userLabel || "Admin",
      });
      setCloudOk(true);
      showToast(`✅ บันทึกขึ้น Cloud สำเร็จ [${t}] (ทุกเครื่องเห็นพร้อมกัน)`);
    } catch (err: any) {
      console.error("Save error:", err);
      setCloudOk(false);
      showToast(`⚠️ บันทึก Local สำเร็จ [${t}] (Cloud: ${err?.message || "ผิดพลาด"})`);
    }
    setSaving(false);
  }, [data, userLabel]);

  const handleLogout = async () => {
    if (typeof sessionStorage !== "undefined") sessionStorage.removeItem("admin_pin_auth");
    try { await signOut(auth); } catch {}
    router.replace("/admin");
  };

  const handleUpdateVisitorCount = async () => {
    const input = prompt("ระบุจำนวนผู้เข้าชมที่ต้องการตั้งค่า (ตัวเลข):", visitorCount?.toString() || "1");
    if (input === null) return;
    const n = parseInt(input.replace(/,/g, "").trim(), 10);
    if (isNaN(n) || n < 0) {
      alert("กรุณากรอกตัวเลขที่ถูกต้อง (ตั้งแต่ 0 ขึ้นไป)");
      return;
    }
    try {
      await setDoc(doc(db, "stats", "site_stats"), {
        views: n,
        todayViews: n,
        todayDate: new Date().toISOString().slice(0, 10),
        updatedAt: new Date().toISOString(),
      }, { merge: true });
      showToast(`✅ อัปเดตยอดผู้เข้าชมเป็น ${n.toLocaleString("th-TH")} ครั้ง`);
    } catch (e: any) {
      showToast(`⚠️ เกิดข้อผิดพลาด: ${e?.message}`);
    }
  };

  // ── Render helpers ──────────────────────────────────────────────────────────
  if (authState === "loading" || !data) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "60vh", flexDirection: "column", gap: "1rem" }}>
        <div style={{ width: "40px", height: "40px", border: "4px solid var(--border-color)", borderTopColor: "var(--accent-color)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
        <p style={{ color: "var(--text-secondary)" }}>
          {authState === "loading" ? "กำลังตรวจสอบสิทธิ์..." : "กำลังโหลดข้อมูล..."}
        </p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (authState === "denied") return null;

  const cloudBadge = cloudOk === true ? "🟢 Cloud" : cloudOk === false ? "🟡 Local" : "🔄 Cloud";

  return (
    <div style={{ padding: "0.8rem 0 6rem", maxWidth: "1200px", margin: "0 auto" }}>

      {/* ── Toast ── */}
      {toast && (
        <div style={{
          position: "fixed", top: "76px", right: "20px", zIndex: 9999,
          background: "var(--accent-color)", color: "#000",
          padding: "0.75rem 1.4rem", borderRadius: "12px",
          fontWeight: 700, boxShadow: "0 8px 30px rgba(0,0,0,0.25)",
          animation: "slideIn 0.3s ease",
        }}>{toast}</div>
      )}

      {/* ── Top Bar ── */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        flexWrap: "wrap", gap: "0.8rem", marginBottom: "0.8rem",
        padding: "0.9rem 1.2rem",
        background: "var(--bg-glass)", borderRadius: "16px",
        border: "1px solid var(--border-color)", backdropFilter: "blur(12px)",
      }}>
        <div>
          <h2 className="text-gradient" style={{ margin: 0, fontSize: "1.4rem", fontWeight: 900 }}>🛡️ Admin Dashboard</h2>
          <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
            {userLabel} · {cloudBadge}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "center" }}>
          <a href="/" target="_blank" rel="noreferrer" style={{
            padding: "0.45rem 0.9rem", borderRadius: "8px",
            border: "1px solid var(--border-color)", color: "var(--text-secondary)",
            fontSize: "0.82rem", fontWeight: 600, textDecoration: "none",
          }}>🌐 ดูเว็บ</a>
          <button onClick={handleSave} disabled={saving} style={{
            padding: "0.55rem 1.2rem", borderRadius: "10px",
            background: "var(--accent-color)", color: "#000", fontWeight: 800,
            opacity: saving ? 0.7 : 1, cursor: saving ? "not-allowed" : "pointer",
          }}>
            {saving ? "💾 กำลังบันทึก..." : "💾 บันทึก"}
          </button>
          <button onClick={handleLogout} style={{
            padding: "0.45rem 0.9rem", borderRadius: "8px",
            background: "rgba(255,51,102,0.12)", color: "var(--danger-color)",
            fontWeight: 700, fontSize: "0.82rem",
          }}>🚪 ออก</button>
        </div>
      </div>

      {/* ── Visitor Stats Live Bar ── */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        flexWrap: "wrap", gap: "0.8rem", marginBottom: "1.2rem",
        padding: "0.75rem 1.2rem",
        background: "rgba(2, 132, 199, 0.08)", borderRadius: "14px",
        border: "1px solid rgba(2, 132, 199, 0.2)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1.5rem", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ fontSize: "1.2rem" }}>👥</span>
            <span style={{ fontSize: "0.84rem", color: "var(--text-secondary)", fontWeight: 600 }}>ผู้เข้าชมจริงทั้งหมด:</span>
            <strong style={{ fontSize: "1.1rem", color: "var(--accent-color)" }}>
              {visitorCount !== null ? `${visitorCount.toLocaleString("th-TH")} ครั้ง` : "กำลังโหลด..."}
            </strong>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
            <span style={{ fontSize: "0.84rem", color: "var(--text-secondary)", fontWeight: 600 }}>วันนี้:</span>
            <strong style={{ fontSize: "1rem", color: "var(--text-primary)" }}>
              {todayVisitorCount !== null ? `${todayVisitorCount.toLocaleString("th-TH")} ครั้ง` : "-"}
            </strong>
          </div>
        </div>
        <button
          type="button"
          onClick={handleUpdateVisitorCount}
          style={{
            padding: "0.35rem 0.85rem", borderRadius: "8px",
            border: "1px solid var(--border-color)", background: "var(--bg-glass)",
            color: "var(--text-primary)", fontSize: "0.78rem", fontWeight: 700,
            cursor: "pointer",
          }}
        >
          ⚙️ ปรับ/รีเซ็ตยอดเข้าชม
        </button>
      </div>

      {/* ── Selectors ── */}
      <div style={{ display: "flex", gap: "0.7rem", marginBottom: "1rem", flexWrap: "wrap", alignItems: "center" }}>
        {/* Division */}
        <div style={{ display: "flex", gap: "3px", background: "var(--bg-glass)", padding: "3px", borderRadius: "10px", border: "1px solid var(--border-color)" }}>
          {(["ก","ข"] as Division[]).map(d => (
            <button key={d} onClick={() => { setDivision(d); setFilterDate("all"); }} style={{
              padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 800,
              background: division === d ? "var(--accent-color)" : "transparent",
              color: division === d ? "#000" : "var(--text-secondary)", transition: "all 0.2s",
            }}>ถ้วย {d}</button>
          ))}
        </div>

        {/* Age */}
        <div style={{ display: "flex", gap: "3px", background: "var(--bg-glass)", padding: "3px", borderRadius: "10px", border: "1px solid var(--border-color)" }}>
          {(["U14","U16","U18"] as AgeGroup[]).map(a => (
            <button key={a} onClick={() => { setAgeGroup(a); setFilterDate("all"); }} style={{
              padding: "0.45rem 0.9rem", borderRadius: "8px", fontWeight: 700,
              background: ageGroup === a ? "var(--accent-color)" : "transparent",
              color: ageGroup === a ? "#000" : "var(--text-secondary)", transition: "all 0.2s",
            }}>{a}</button>
          ))}
        </div>

        {/* Date filter */}
        <select value={filterDate} onChange={e => setFilterDate(e.target.value)} style={{
          padding: "0.5rem 0.8rem", borderRadius: "10px",
          border: "1px solid var(--border-color)",
          background: "var(--bg-glass)", color: "var(--text-primary)",
          fontWeight: 600, fontSize: "0.88rem",
        }}>
          <option value="all">📅 ทุกวัน ({fixtures.length} คู่)</option>
          {dates.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {/* ── Stats ── */}
      <div style={{ display: "flex", gap: "0.7rem", marginBottom: "1rem", flexWrap: "wrap" }}>
        {[
          { icon: "🏟️", label: "แข่งทั้งหมด", val: shown.length, color: "var(--accent-color)" },
          { icon: "✅", label: "จบแล้ว",       val: done,         color: "#22c55e" },
          { icon: "⏳", label: "รอแข่ง",        val: shown.length - done, color: "#f59e0b" },
        ].map(s => (
          <div key={s.label} className="glass-panel" style={{ flex: "1 1 100px", textAlign: "center", padding: "0.6rem" }}>
            <div>{s.icon}</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 900, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* ── Match List ── */}
      {shown.length === 0 && (
        <div className="glass-panel" style={{ textAlign: "center", padding: "3rem", color: "var(--text-secondary)" }}>
          ไม่มีคู่แข่งขัน
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
        {shown.map((match: any) => {
          const finished = match.status === "จบการแข่งขัน";
          const live     = match.status === "กำลังแข่งขัน";
          const bc       = finished ? "#22c55e" : live ? "#f59e0b" : "var(--border-color)";
          const evOpen   = openEvents === match.id;
          const events: MatchEvent[] = match.events ?? [];

          return (
            <div key={match.id} style={{
              background: "var(--bg-glass)", borderRadius: "14px",
              border: `1.5px solid ${bc}`, overflow: "hidden",
              backdropFilter: "blur(8px)", transition: "border-color 0.2s",
            }}>
              {/* Score Row */}
              <div style={{
                display: "grid",
                gridTemplateColumns: "80px 1fr auto auto auto 1fr 80px",
                alignItems: "center", gap: "0.5rem",
                padding: "0.7rem 1rem",
              }}>
                {/* Info */}
                <div style={{ textAlign: "center", lineHeight: 1.3 }}>
                  <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)", fontWeight: 700 }}>คู่ที่ {match.matchNo}</div>
                  <div style={{ display: "inline-block", padding: "1px 7px", background: "var(--accent-color)", color: "#000", borderRadius: "6px", fontSize: "0.68rem", fontWeight: 800 }}>
                    กลุ่ม {match.group}
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginTop: "1px" }}>{match.time}</div>
                  <button
                    type="button"
                    onClick={() => setEditingMatch({ ...match })}
                    style={{
                      marginTop: "3px",
                      padding: "2px 6px",
                      borderRadius: "5px",
                      fontSize: "0.65rem",
                      fontWeight: 700,
                      background: "rgba(2, 132, 199, 0.12)",
                      color: "#0284C7",
                      border: "1px solid rgba(2, 132, 199, 0.25)",
                      cursor: "pointer",
                    }}
                  >
                    ✏️ แก้คู่
                  </button>
                </div>

                {/* Team A */}
                <div style={{ textAlign: "right", fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.25 }}>{match.teamA}</div>

                {/* Score A */}
                <div style={{ display: "flex", alignItems: "center", gap: "3px" }}>
                  <button onClick={() => adjustScore(match.id, "scoreA", -1)}
                    style={{ width: "28px", height: "28px", borderRadius: "7px", background: "rgba(255,51,102,0.12)", color: "var(--danger-color)", fontWeight: 900 }}>−</button>
                  <input type="number" min="0" value={match.scoreA ?? 0}
                    onChange={e => setScore(match.id, "scoreA", e.target.value)}
                    style={{ width: "44px", height: "36px", textAlign: "center", borderRadius: "9px", border: "2px solid var(--accent-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontWeight: 900, fontSize: "1.15rem" }} />
                  <button onClick={() => adjustScore(match.id, "scoreA", 1)}
                    style={{ width: "28px", height: "28px", borderRadius: "7px", background: "rgba(34,197,94,0.12)", color: "#22c55e", fontWeight: 900 }}>+</button>
                </div>

                <div style={{ textAlign: "center", fontWeight: 900, color: "var(--text-secondary)", fontSize: "0.85rem" }}>VS</div>

                {/* Score B */}
                <div style={{ display: "flex", alignItems: "center", gap: "3px" }}>
                  <button onClick={() => adjustScore(match.id, "scoreB", -1)}
                    style={{ width: "28px", height: "28px", borderRadius: "7px", background: "rgba(255,51,102,0.12)", color: "var(--danger-color)", fontWeight: 900 }}>−</button>
                  <input type="number" min="0" value={match.scoreB ?? 0}
                    onChange={e => setScore(match.id, "scoreB", e.target.value)}
                    style={{ width: "44px", height: "36px", textAlign: "center", borderRadius: "9px", border: "2px solid var(--accent-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontWeight: 900, fontSize: "1.15rem" }} />
                  <button onClick={() => adjustScore(match.id, "scoreB", 1)}
                    style={{ width: "28px", height: "28px", borderRadius: "7px", background: "rgba(34,197,94,0.12)", color: "#22c55e", fontWeight: 900 }}>+</button>
                </div>

                {/* Team B */}
                <div style={{ textAlign: "left", fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.25 }}>{match.teamB}</div>

                {/* Status + Events toggle */}
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "center" }}>
                  <select value={match.status ?? "ยังไม่แข่งขัน"}
                    onChange={e => setStatus(match.id, e.target.value)}
                    style={{
                      padding: "3px 5px", borderRadius: "7px", fontSize: "0.68rem", fontWeight: 700,
                      border: `1.5px solid ${bc}`,
                      background: finished ? "rgba(34,197,94,0.1)" : live ? "rgba(245,158,11,0.1)" : "var(--bg-glass)",
                      color: finished ? "#22c55e" : live ? "#f59e0b" : "var(--text-secondary)",
                    }}>
                    <option value="ยังไม่แข่งขัน">⏳ รอ</option>
                    <option value="กำลังแข่งขัน">🔴 LIVE</option>
                    <option value="จบการแข่งขัน">✅ จบ</option>
                  </select>
                  <button onClick={() => setOpenEvents(evOpen ? null : match.id)}
                    style={{
                      padding: "2px 8px", borderRadius: "6px", fontSize: "0.68rem", fontWeight: 700,
                      background: evOpen ? "var(--accent-color)" : "var(--bg-glass)",
                      color: evOpen ? "#000" : "var(--text-secondary)",
                      border: "1px solid var(--border-color)", cursor: "pointer",
                    }}>
                    {EVENT_ICONS.goal} {events.length} event{events.length !== 1 ? "s" : ""}
                  </button>
                </div>
              </div>

              {/* ── Events Panel ── */}
              {evOpen && (
                <div style={{
                  borderTop: `1px solid ${bc}`,
                  padding: "0.8rem 1rem",
                  background: "rgba(0,0,0,0.03)",
                }}>
                  {/* Existing events */}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginBottom: events.length ? "0.7rem" : 0 }}>
                    {events.map((ev) => (
                      <div key={ev.id} style={{
                        display: "flex", alignItems: "center", gap: "4px",
                        padding: "3px 10px", borderRadius: "20px",
                        background: ev.type === "goal" ? "rgba(34,197,94,0.12)"
                                  : ev.type === "yellow" ? "rgba(245,158,11,0.12)"
                                  : ev.type === "red" ? "rgba(255,51,102,0.12)"
                                  : "rgba(100,116,139,0.1)",
                        border: "1px solid var(--border-color)",
                        fontSize: "0.78rem", fontWeight: 600,
                        color: ev.team === "A" ? "var(--accent-color)" : "#cf4173",
                      }}>
                        <span>{EVENT_ICONS[ev.type]}</span>
                        <span>{ev.min}&apos;</span>
                        <span style={{ color: "var(--text-secondary)" }}>{ev.player}</span>
                        <span style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginLeft: "2px" }}>
                          ({ev.team === "A" ? match.teamA?.split(" ")[0] : match.teamB?.split(" ")[0]})
                        </span>
                        <button onClick={() => removeEvent(match.id, ev.id)}
                          style={{ marginLeft: "2px", color: "var(--danger-color)", fontWeight: 900, fontSize: "0.78rem", lineHeight: 1, cursor: "pointer" }}>✕</button>
                      </div>
                    ))}
                  </div>

                  {/* Add event form */}
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    <input type="number" min="1" max="40" value={evMin}
                      onChange={e => setEvMin(e.target.value)}
                      style={{ width: "52px", padding: "0.4rem", borderRadius: "8px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", textAlign: "center", fontWeight: 700 }}
                      placeholder="นาที" />

                    <select value={evType} onChange={e => setEvType(e.target.value as EventType)}
                      style={{ padding: "0.4rem 0.6rem", borderRadius: "8px", border: "1px solid var(--border-color)", background: "var(--bg-glass)", color: "var(--text-primary)", fontWeight: 600 }}>
                      {(Object.entries(EVENT_LABELS) as [EventType, string][]).map(([k, v]) => (
                        <option key={k} value={k}>{EVENT_ICONS[k]} {v}</option>
                      ))}
                    </select>

                    <div style={{ display: "flex", gap: "3px", background: "var(--bg-glass)", padding: "3px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                      {(["A","B"] as const).map(t => (
                        <button key={t} onClick={() => setEvTeam(t)} style={{
                          padding: "3px 10px", borderRadius: "6px", fontSize: "0.82rem", fontWeight: 800,
                          background: evTeam === t ? "var(--accent-color)" : "transparent",
                          color: evTeam === t ? "#000" : "var(--text-secondary)",
                        }}>
                          {t === "A" ? match.teamA?.split(" ")[0] : match.teamB?.split(" ")[0]}
                        </button>
                      ))}
                    </div>

                    <input value={evPlayer} onChange={e => setEvPlayer(e.target.value)}
                      placeholder="ชื่อผู้เล่น (ไม่บังคับ)"
                      style={{ flex: "1 1 120px", padding: "0.4rem 0.7rem", borderRadius: "8px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }} />

                    <button onClick={() => addEvent(match.id)} style={{
                      padding: "0.4rem 1rem", borderRadius: "8px",
                      background: "var(--accent-color)", color: "#000", fontWeight: 800,
                      fontSize: "0.85rem", cursor: "pointer",
                    }}>+ เพิ่ม</button>

                    {events.length > 0 && (
                      <button onClick={() => clearEvents(match.id)} style={{
                        padding: "0.4rem 0.9rem", borderRadius: "8px",
                        background: "rgba(255,51,102,0.12)", color: "var(--danger-color)",
                        fontWeight: 700, fontSize: "0.82rem", cursor: "pointer",
                      }}>🗑️ ล้างทั้งหมด</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Edit Match Details Modal ── */}
      {editingMatch && (
        <div
          onClick={() => setEditingMatch(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.75)",
            backdropFilter: "blur(6px)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: "var(--bg-secondary)",
              borderRadius: "16px",
              padding: "1.4rem 1.6rem",
              width: "100%",
              maxWidth: "480px",
              border: "1.5px solid var(--border-color)",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.35)",
              display: "flex",
              flexDirection: "column",
              gap: "0.9rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "var(--text-primary)" }}>
                ✏️ แก้ไขคู่แข่งขัน (คู่ที่ {editingMatch.matchNo})
              </h3>
              <button
                type="button"
                onClick={() => setEditingMatch(null)}
                style={{ fontSize: "1.2rem", color: "var(--text-secondary)", cursor: "pointer", background: "none", border: "none" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveMatchEdit} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {/* Group */}
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "3px" }}>
                  สาย / รอบการแข่งขัน
                </label>
                <input
                  type="text"
                  value={editingMatch.group ?? ""}
                  onChange={e => setEditingMatch({ ...editingMatch, group: e.target.value })}
                  placeholder="เช่น A, B, C, D, รอบ 8 ทีม, รอบรองชนะเลิศ"
                  required
                  style={{
                    width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px",
                    border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                    color: "var(--text-primary)", fontSize: "0.88rem", fontWeight: 600,
                  }}
                />
              </div>

              {/* Team A */}
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "3px" }}>
                  🔴 ทีม A
                </label>
                <input
                  type="text"
                  list="teams-list-admin"
                  value={editingMatch.teamA ?? ""}
                  onChange={e => setEditingMatch({ ...editingMatch, teamA: e.target.value })}
                  placeholder="พิมพ์หรือเลือกชื่อทีม A"
                  required
                  style={{
                    width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px",
                    border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                    color: "var(--text-primary)", fontSize: "0.88rem", fontWeight: 700,
                  }}
                />
              </div>

              {/* Team B */}
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "3px" }}>
                  🔵 ทีม B
                </label>
                <input
                  type="text"
                  list="teams-list-admin"
                  value={editingMatch.teamB ?? ""}
                  onChange={e => setEditingMatch({ ...editingMatch, teamB: e.target.value })}
                  placeholder="พิมพ์หรือเลือกชื่อทีม B"
                  required
                  style={{
                    width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px",
                    border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                    color: "var(--text-primary)", fontSize: "0.88rem", fontWeight: 700,
                  }}
                />
              </div>

              {/* Datalist */}
              <datalist id="teams-list-admin">
                {allTeamsInDiv.map((t: string) => (
                  <option key={t} value={t} />
                ))}
              </datalist>

              {/* Date & Time */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "3px" }}>
                    📅 วันที่แข่งขัน
                  </label>
                  <input
                    type="text"
                    value={editingMatch.date ?? ""}
                    onChange={e => setEditingMatch({ ...editingMatch, date: e.target.value })}
                    placeholder="เช่น 20 ส.ค. 69"
                    required
                    style={{
                      width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px",
                      border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                      color: "var(--text-primary)", fontSize: "0.85rem", fontWeight: 600,
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "3px" }}>
                    ⏰ เวลาแข่งขัน
                  </label>
                  <input
                    type="text"
                    value={editingMatch.time ?? ""}
                    onChange={e => setEditingMatch({ ...editingMatch, time: e.target.value })}
                    placeholder="เช่น 09:00 น."
                    required
                    style={{
                      width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px",
                      border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                      color: "var(--text-primary)", fontSize: "0.85rem", fontWeight: 600,
                    }}
                  />
                </div>
              </div>

              {/* Action buttons */}
              <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setEditingMatch(null)}
                  style={{
                    flex: 1, padding: "0.6rem", borderRadius: "8px",
                    border: "1px solid var(--border-color)", background: "transparent",
                    color: "var(--text-secondary)", fontWeight: 700, cursor: "pointer",
                  }}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  style={{
                    flex: 1, padding: "0.6rem", borderRadius: "8px",
                    border: "none", background: "var(--accent-color)",
                    color: "#000", fontWeight: 800, cursor: "pointer",
                  }}
                >
                  💾 บันทึกการแก้ไข
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Floating Save ── */}
      <div style={{ position: "fixed", bottom: "24px", right: "24px", zIndex: 999 }}>
        <button onClick={handleSave} disabled={saving} style={{
          padding: "0.9rem 1.8rem", borderRadius: "50px",
          background: "var(--accent-color)", color: "#000",
          fontWeight: 900, fontSize: "1rem",
          boxShadow: "0 8px 30px rgba(0,0,0,0.25)",
          cursor: saving ? "not-allowed" : "pointer",
          opacity: saving ? 0.7 : 1,
          display: "flex", alignItems: "center", gap: "0.5rem",
          transition: "all 0.2s",
        }}>
          💾 {saving ? "กำลังบันทึก..." : "บันทึกผลการแข่งขัน"}
        </button>
      </div>

      <style>{`
        @keyframes slideIn { from { opacity:0; transform:translateX(20px); } to { opacity:1; transform:translateX(0); } }
        @keyframes spin { to { transform:rotate(360deg); } }
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
        input[type=number] { -moz-appearance: textfield; }
        button { border: none; transition: opacity 0.15s, transform 0.1s; }
        button:active { transform: scale(0.94); }
      `}</style>
    </div>
  );
}
