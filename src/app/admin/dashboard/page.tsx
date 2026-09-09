"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, setDoc, getDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import initialData from "@/data/tournament_data.json";

const LOCAL_KEY   = "futsal_tournament_data_draft_v5";
const LOCAL_TIME  = "futsal_tournament_last_saved_v5";
const FS_DOC      = "futsal_tournament_2569";

type Division = "ก" | "ข";
type AgeGroup = "U14" | "U16" | "U18";
type EventType = "goal" | "own_goal" | "yellow" | "red" | "foul";
type AdminTab = "matches" | "standings" | "backup";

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
  goal: "⚽", own_goal: "🥅", yellow: "🟡", red: "🔴", foul: "🤚",
};
const EVENT_LABELS: Record<EventType, string> = {
  goal: "ทำประตู", own_goal: "เข้าประตูตัวเอง (OG)", yellow: "ใบเหลือง", red: "ใบแดง", foul: "ฟาล์ว",
};

const MATCH_STATUSES = [
  "ยังไม่แข่งขัน",
  "กำลังแข่งขัน",
  "พักครึ่ง",
  "จบการแข่งขัน",
  "เลื่อนการแข่งขัน",
  "ยกเลิกการแข่งขัน",
  "ชนะบาย",
];

// 🏆 Helper function to dynamically resolve Knockout teams from group rankings and match winners
function resolveKnockoutFixtures(fixtures: any[], groups: any[], standingsOverrides?: Record<string, any[]>) {
  if (!fixtures || !Array.isArray(fixtures)) return [];
  const groupRankings: Record<string, string[]> = {};

  (groups || []).forEach(grp => {
    if (standingsOverrides?.[grp.name] && Array.isArray(standingsOverrides[grp.name])) {
      groupRankings[grp.name] = standingsOverrides[grp.name].map(t => t.name);
      return;
    }

    const teamsStats = (grp.teams || []).map((teamName: string) => {
      let played = 0, won = 0, drawn = 0, lost = 0, gf = 0, ga = 0;
      fixtures.forEach(match => {
        const matchGrp = (match.group || "").trim();
        const isThisGroupMatch = matchGrp === grp.name || matchGrp === `สาย ${grp.name}` || matchGrp === `กลุ่ม ${grp.name}`;
        if (!isThisGroupMatch) return;

        const isPlayedMatch = match.status === "จบการแข่งขัน" ||
                              match.status === "finished" ||
                              match.status === "ชนะบาย" ||
                              (match.scoreA !== undefined && match.scoreA !== null && match.scoreA !== "" && match.scoreB !== undefined && match.scoreB !== null && match.scoreB !== "" && match.status !== "ยังไม่แข่งขัน" && match.status !== "เลื่อนการแข่งขัน" && match.status !== "ยกเลิกการแข่งขัน") ||
                              (Number(match.scoreA) > 0 || Number(match.scoreB) > 0);
        if (!isPlayedMatch) return;
        if (match.teamA === teamName || match.teamB === teamName) {
          played++;
          const isA = match.teamA === teamName;
          const myScore = isA ? Number(match.scoreA || 0) : Number(match.scoreB || 0);
          const theirScore = isA ? Number(match.scoreB || 0) : Number(match.scoreA || 0);
          gf += myScore;
          ga += theirScore;
          if (myScore > theirScore) won++;
          else if (myScore === theirScore) drawn++;
          else lost++;
        }
      });
      const gd = gf - ga;
      const points = (won * 3) + drawn;
      return { name: teamName, played, won, drawn, lost, gf, ga, gd, points };
    }).sort((a: any, b: any) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.gd !== a.gd) return b.gd - a.gd;
      if (b.gf !== a.gf) return b.gf - a.gf;
      return a.name.localeCompare(b.name);
    });

    groupRankings[grp.name] = teamsStats.map((t: any) => t.name);
  });

  const resolved = fixtures.map(f => ({ ...f }));
  const matchMap = new Map<number, any>();
  resolved.forEach(m => matchMap.set(m.matchNo, m));

  const resolveTeamName = (teamName: string) => {
    if (!teamName || typeof teamName !== "string") return teamName;
    const trimmed = teamName.trim();

    // Check group rank: e.g. "ที่ 1 สาย D", "ที่ 2 สาย A"
    const grpMatch = trimmed.match(/(?:ที่|อันดับ)?\s*([1-4])\s*(?:สาย|กลุ่ม)\s*([A-Z])/i);
    if (grpMatch) {
      const rankIdx = parseInt(grpMatch[1], 10) - 1;
      const grpLetter = grpMatch[2].toUpperCase();
      if (groupRankings[grpLetter] && groupRankings[grpLetter][rankIdx]) {
        return groupRankings[grpLetter][rankIdx];
      }
      return teamName;
    }

    // Check match winner: e.g. "ผู้ชนะคู่ที่ 25", "ทีมชนะคู่ที่ 31"
    const winMatch = trimmed.match(/(?:ผู้ชนะ|ทีมชนะ|ชนะ)\s*(?:คู่ที่|นัดที่)?\s*(\d+)/);
    if (winMatch) {
      const targetNo = parseInt(winMatch[1], 10);
      const target = matchMap.get(targetNo);
      if (target) {
        const isPlayed = target.status === "จบการแข่งขัน" || target.status === "finished" || target.status === "ชนะบาย" ||
          (target.scoreA !== "" && target.scoreA !== undefined && target.scoreA !== null &&
           target.scoreB !== "" && target.scoreB !== undefined && target.scoreB !== null && target.status !== "ยังไม่แข่งขัน");

        if (isPlayed) {
          const sA = Number(target.scoreA || 0);
          const sB = Number(target.scoreB || 0);
          const pA = target.penaltyA !== "" && target.penaltyA !== undefined && target.penaltyA !== null ? Number(target.penaltyA) : null;
          const pB = target.penaltyB !== "" && target.penaltyB !== undefined && target.penaltyB !== null ? Number(target.penaltyB) : null;

          if (pA !== null && pB !== null && pA !== pB) {
            return pA > pB ? target.teamA : target.teamB;
          }
          if (sA > sB) return target.teamA;
          if (sB > sA) return target.teamB;
        }
      }
      return teamName;
    }

    return teamName;
  };

  for (let pass = 0; pass < 3; pass++) {
    resolved.forEach(m => {
      m.teamA = resolveTeamName(m.teamA);
      m.teamB = resolveTeamName(m.teamB);
    });
  }

  return resolved;
}

// ─── component ───────────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const router  = useRouter();
  const mounted = useRef(false);

  // auth
  const [authState, setAuthState] = useState<"loading" | "ok" | "denied">("loading");
  const [userLabel, setUserLabel] = useState("");

  // navigation tabs
  const [activeTab, setActiveTab] = useState<AdminTab>("matches");

  // data
  const [data,       setData]       = useState<any>(null);
  const [division,   setDivision]   = useState<Division>("ก");
  const [ageGroup,   setAgeGroup]   = useState<AgeGroup>("U18");
  const [filterDate, setFilterDate] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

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

  // ── Auth guard (Pure Firebase Auth) ──────────────────────────────
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!mounted.current) return;
      if (user) {
        setAuthState("ok");
        setUserLabel(user.email || "Admin");
      } else {
        setAuthState("denied");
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
  const groups: any[]   = data?.groups?.[key] ?? [];
  const dates    = Array.from(new Set(fixtures.map((f: any) => f.date).filter(Boolean))) as string[];

  // Filter by date & search query
  const shown = useMemo(() => {
    let list = fixtures;
    if (filterDate !== "all") {
      list = list.filter((f: any) => f.date === filterDate);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((f: any) =>
        (f.teamA || "").toLowerCase().includes(q) ||
        (f.teamB || "").toLowerCase().includes(q) ||
        (f.group || "").toLowerCase().includes(q) ||
        (f.venue || "").toLowerCase().includes(q) ||
        String(f.matchNo || f.id).includes(q)
      );
    }
    return list;
  }, [fixtures, filterDate, searchQuery]);

  const done = shown.filter((m: any) => m.status === "จบการแข่งขัน").length;

  const allTeamsInDiv = useMemo(() => {
    const teamSet = new Set<string>();
    groups.forEach((g: any) => (g.teams ?? []).forEach((t: string) => teamSet.add(t)));
    fixtures.forEach((f: any) => {
      if (f.teamA) teamSet.add(f.teamA);
      if (f.teamB) teamSet.add(f.teamB);
    });
    return Array.from(teamSet).sort();
  }, [groups, fixtures]);

  // ── Auto Calculate Standings for a Group ──────────────────────────────────
  const calculateAutoStandingsForGroup = useCallback((grp: any) => {
    if (!grp || !grp.teams) return [];
    return grp.teams.map((teamName: string) => {
      let played = 0, won = 0, drawn = 0, lost = 0, gf = 0, ga = 0;
      fixtures.forEach((match: any) => {
        const matchGrp = (match.group || "").trim();
        const isThisGroupMatch = matchGrp === grp.name || matchGrp === `สาย ${grp.name}` || matchGrp === `กลุ่ม ${grp.name}`;
        if (!isThisGroupMatch) return;

        const isPlayedMatch = match.status === "จบการแข่งขัน" ||
                              match.status === "finished" ||
                              match.status === "ชนะบาย" ||
                              (match.scoreA !== undefined && match.scoreA !== null && match.scoreA !== "" && match.scoreB !== undefined && match.scoreB !== null && match.scoreB !== "" && match.status !== "ยังไม่แข่งขัน" && match.status !== "เลื่อนการแข่งขัน" && match.status !== "ยกเลิกการแข่งขัน") ||
                              (Number(match.scoreA) > 0 || Number(match.scoreB) > 0);
        if (!isPlayedMatch) return;
        if (match.teamA === teamName || match.teamB === teamName) {
          played++;
          const isA = match.teamA === teamName;
          const myScore = isA ? Number(match.scoreA || 0) : Number(match.scoreB || 0);
          const theirScore = isA ? Number(match.scoreB || 0) : Number(match.scoreA || 0);
          gf += myScore;
          ga += theirScore;
          if (myScore > theirScore) won++;
          else if (myScore === theirScore) drawn++;
          else lost++;
        }
      });
      const gd = gf - ga;
      const points = (won * 3) + drawn;
      return {
        id: teamName,
        name: teamName,
        played,
        won,
        drawn,
        lost,
        gf,
        ga,
        gd,
        points,
        notes: "",
      };
    }).sort((a: any, b: any) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.gd !== a.gd) return b.gd - a.gd;
      if (b.gf !== a.gf) return b.gf - a.gf;
      return a.name.localeCompare(b.name);
    });
  }, [fixtures]);

  // ── mutators ────────────────────────────────────────────────────────────────
  const patch = (id: number, fields: Record<string, any>) =>
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      const arr: any[] = copy.fixtures[key] ?? [];
      const i = arr.findIndex((m: any) => m.id === id);
      if (i >= 0) Object.assign(arr[i], fields);

      // 🏆 Auto-resolve advancing knockout teams for current division/age
      const grps = copy.groups[key] ?? [];
      const overrides = copy.standingsOverrides?.[key];
      const resolved = resolveKnockoutFixtures(arr, grps, overrides);
      for (let j = 0; j < arr.length; j++) {
        arr[j].teamA = resolved[j].teamA;
        arr[j].teamB = resolved[j].teamB;
      }

      return copy;
    });

  const handleAutoPopulateKnockoutTeams = () => {
    if (!data) return;
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      let totalUpdated = 0;
      for (const catKey of Object.keys(copy.fixtures)) {
        const catFixtures = copy.fixtures[catKey] || [];
        const catGroups = copy.groups[catKey] || [];
        const catOverrides = copy.standingsOverrides?.[catKey];

        const resolved = resolveKnockoutFixtures(catFixtures, catGroups, catOverrides);
        for (let i = 0; i < catFixtures.length; i++) {
          if (catFixtures[i].teamA !== resolved[i].teamA) {
            catFixtures[i].teamA = resolved[i].teamA;
            totalUpdated++;
          }
          if (catFixtures[i].teamB !== resolved[i].teamB) {
            catFixtures[i].teamB = resolved[i].teamB;
            totalUpdated++;
          }
        }
      }
      showToast(`⚡ อัปเดตทีมเข้ารอบน็อคเอาท์อัตโนมัติสำเร็จ (${totalUpdated} ทีม) กรุณากด "บันทึก Cloud"`);
      return copy;
    });
  };

  const handleSaveMatchEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMatch) return;
    patch(editingMatch.id, {
      teamA: (editingMatch.teamA || "").trim(),
      teamB: (editingMatch.teamB || "").trim(),
      group: (editingMatch.group || "").trim(),
      date: (editingMatch.date || "").trim(),
      time: (editingMatch.time || "").trim(),
      venue: (editingMatch.venue || "").trim(),
      penaltyA: editingMatch.penaltyA !== "" && editingMatch.penaltyA !== undefined ? Number(editingMatch.penaltyA) : "",
      penaltyB: editingMatch.penaltyB !== "" && editingMatch.penaltyB !== undefined ? Number(editingMatch.penaltyB) : "",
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

  // ── Standings Override Mutators ────────────────────────────────────────────
  const handleUpdateStandingsCell = (groupName: string, teamIndex: number, field: string, value: any) => {
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      if (!copy.standingsOverrides) copy.standingsOverrides = {};
      if (!copy.standingsOverrides[key]) copy.standingsOverrides[key] = {};

      if (!copy.standingsOverrides[key][groupName]) {
        const grp = (copy.groups[key] || []).find((g: any) => g.name === groupName);
        copy.standingsOverrides[key][groupName] = calculateAutoStandingsForGroup(grp);
      }

      const table = copy.standingsOverrides[key][groupName];
      if (table && table[teamIndex]) {
        table[teamIndex][field] = field === "name" || field === "notes" ? value : Number(value) || 0;
        if (field === "gf" || field === "ga") {
          table[teamIndex].gd = (Number(table[teamIndex].gf) || 0) - (Number(table[teamIndex].ga) || 0);
        }
      }
      return copy;
    });
  };

  const handleInitializeGroupOverride = (grp: any) => {
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      if (!copy.standingsOverrides) copy.standingsOverrides = {};
      if (!copy.standingsOverrides[key]) copy.standingsOverrides[key] = {};
      copy.standingsOverrides[key][grp.name] = calculateAutoStandingsForGroup(grp);
      return copy;
    });
    showToast(`✏️ เปิดโหมดแก้ไขตารางคะแนน สาย ${grp.name} เรียบร้อย (แก้ไขได้ทุกช่อง)`);
  };

  const handleResetGroupOverride = (groupName: string) => {
    if (!confirm(`ต้องการรีเซ็ตตารางคะแนน สาย ${groupName} กลับไปคำนวณอัตโนมัติตามผลการแข่งขันจริง?`)) return;
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      if (copy.standingsOverrides?.[key]?.[groupName]) {
        delete copy.standingsOverrides[key][groupName];
      }
      return copy;
    });
    showToast(`🔄 รีเซ็ตตารางคะแนน สาย ${groupName} เป็นคำนวณอัตโนมัติเรียบร้อย`);
  };

  const handleSortGroupOverride = (groupName: string) => {
    setData((prev: any) => {
      const copy = JSON.parse(JSON.stringify(prev));
      const table = copy.standingsOverrides?.[key]?.[groupName];
      if (table) {
        table.sort((a: any, b: any) => {
          if (b.points !== a.points) return b.points - a.points;
          if (b.gd !== a.gd) return b.gd - a.gd;
          if (b.gf !== a.gf) return b.gf - a.gf;
          return a.name.localeCompare(b.name);
        });
      }
      return copy;
    });
    showToast(`🔢 จัดอันดับ สาย ${groupName} ตามคะแนนเรียบร้อย`);
  };

  // ── Backup & Restore Handlers ──────────────────────────────────────────────
  const handleDownloadBackup = () => {
    if (!data) return;
    const str = JSON.stringify(data, null, 2);
    const blob = new Blob([str], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `futsal_dpe_backup_${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("📥 ดาวน์โหลดไฟล์สำรอง (Backup JSON) สำเร็จ");
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed && parsed.fixtures && parsed.groups) {
          if (!confirm(`ยืนยันการกู้คืนข้อมูลจากไฟล์ "${file.name}" ? ข้อมูลปัจจุบันในหน้าจอจะถูกแทนที่ด้วยข้อมูลจากไฟล์นี้`)) return;
          setData(parsed);
          showToast("📤 โหลดข้อมูลจากไฟล์สำรองสำเร็จ (กรุณากด 'บันทึก' เพื่อส่งขึ้น Cloud)");
        } else {
          alert("ไฟล์ JSON ไม่ถูกต้องตามรูปแบบข้อมูลทัวร์นาเมนต์");
        }
      } catch (err: any) {
        alert("เกิดข้อผิดพลาดในการอ่านไฟล์: " + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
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
        todayViews: todayVisitorCount ?? 0,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
      showToast(`✅ ปรับยอดผู้เข้าชมเป็น ${n.toLocaleString()} ครั้งเรียบร้อย`);
    } catch (e: any) {
      alert("ไม่สามารถอัปเดตยอดเข้าชมได้: " + e.message);
    }
  };

  // ── Render loading ─────────────────────────────────────────────────────────
  if (authState === "loading") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "60vh", color: "var(--text-secondary)" }}>
        กำลังตรวจสอบสิทธิ์...
      </div>
    );
  }
  if (authState === "denied") return null;

  // ── Render dashboard ───────────────────────────────────────────────────────
  return (
    <div style={{ maxWidth: "1150px", margin: "0 auto", padding: "1rem" }}>

      {/* ── Toast ── */}
      {toast && (
        <div style={{
          position: "fixed", top: "20px", right: "20px", zIndex: 9999,
          background: "#0F172A", color: "#FFFFFF", padding: "0.8rem 1.4rem",
          borderRadius: "10px", border: "1.5px solid var(--accent-color)",
          boxShadow: "0 10px 30px rgba(0,0,0,0.3)", fontWeight: 800, fontSize: "0.9rem",
          animation: "slideIn 0.3s ease",
        }}>
          {toast}
        </div>
      )}

      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: "0.8rem" }}>
        <div>
          <h1 className="text-gradient" style={{ fontSize: "1.6rem", margin: 0 }}>🛡️ แผงควบคุมจัดการการแข่งขัน</h1>
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "2px", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span>👤 {userLabel}</span>
            <span>•</span>
            <span style={{ color: cloudOk ? "#22c55e" : cloudOk === false ? "#f59e0b" : "var(--text-secondary)" }}>
              {cloudOk ? "🟢 Cloud ออนไลน์ (ซิงค์สด)" : cloudOk === false ? "🟠 โหมด Local Draft" : "กำลังโหลด Cloud..."}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          <button
            onClick={() => window.open("/", "_blank")}
            style={{
              padding: "0.45rem 0.9rem", borderRadius: "8px",
              border: "1px solid var(--border-color)", background: "var(--bg-glass)",
              color: "var(--text-primary)", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer",
            }}
          >
            🌐 ดูหน้าเว็บจริง
          </button>
          <button
            onClick={handleAutoPopulateKnockoutTeams}
            style={{
              padding: "0.45rem 0.95rem", borderRadius: "8px",
              border: "1px solid #38BDF8", background: "rgba(56, 189, 248, 0.15)",
              color: "#38BDF8", fontSize: "0.82rem", fontWeight: 800, cursor: "pointer",
            }}
          >
            ⚡ อัปเดตทีมรอบน็อคเอาท์
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: "0.45rem 1.1rem", borderRadius: "8px",
              background: "var(--accent-color)", color: "#000",
              fontWeight: 800, fontSize: "0.85rem", cursor: saving ? "not-allowed" : "pointer",
              opacity: saving ? 0.7 : 1, transition: "all 0.15s",
            }}
          >
            💾 {saving ? "กำลังบันทึก..." : "บันทึก Cloud"}
          </button>
          <button
            onClick={handleLogout}
            style={{
              padding: "0.45rem 0.8rem", borderRadius: "8px",
              border: "1px solid var(--border-color)", background: "rgba(255,51,102,0.1)",
              color: "var(--danger-color)", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer",
            }}
          >
            🚪 ออก
          </button>
        </div>
      </div>

      {/* ── Visitor Stats Bar ── */}
      <div className="glass-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.6rem 1.1rem", marginBottom: "1rem", flexWrap: "wrap", gap: "0.7rem", borderRadius: "12px", border: "1px solid var(--border-color)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1.4rem", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
            <span style={{ fontSize: "0.85rem" }}>👥</span>
            <span style={{ fontSize: "0.84rem", color: "var(--text-secondary)", fontWeight: 600 }}>ยอดเข้าชมทั้งหมด:</span>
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

      {/* ── Main Feature Tabs ── */}
      <div style={{ display: "flex", gap: "0.4rem", marginBottom: "1.1rem", background: "var(--bg-glass)", padding: "4px", borderRadius: "12px", border: "1px solid var(--border-color)" }}>
        {[
          { id: "matches", label: "⚽ จัดการผลการแข่งขัน & Event" },
          { id: "standings", label: "📊 จัดการตารางคะแนน (แก้ได้ทุกช่อง)" },
          { id: "backup", label: "💾 สำรอง & กู้คืนข้อมูล (Backup)" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as AdminTab)}
            style={{
              flex: 1, padding: "0.65rem 0.8rem", borderRadius: "9px",
              background: activeTab === t.id ? "var(--accent-color)" : "transparent",
              color: activeTab === t.id ? "#000" : "var(--text-secondary)",
              fontWeight: 800, fontSize: "0.88rem", transition: "all 0.15s",
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Division & Age Selectors (Common for all tabs) ── */}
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

        {/* Category Label */}
        <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--text-secondary)" }}>
          • ถ้วย {division} รุ่น {ageGroup === "U14" ? "14 ปี" : ageGroup === "U16" ? "16 ปี" : "18 ปี"}
        </span>
      </div>

      {/* ========================================================================= */}
      {/* 1. MATCHES & EVENTS TAB                                                  */}
      {/* ========================================================================= */}
      {activeTab === "matches" && (
        <div>
          {/* Search & Date Filter Bar */}
          <div style={{ display: "flex", gap: "0.6rem", marginBottom: "1rem", flexWrap: "wrap", alignItems: "center" }}>
            {/* Search input */}
            <div style={{ flex: "1 1 220px", position: "relative" }}>
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="🔍 พิมพ์ชื่อโรงเรียน หรือเลขคู่แข่งขัน..."
                style={{
                  width: "100%", padding: "0.55rem 0.85rem", borderRadius: "10px",
                  border: "1.5px solid var(--border-color)", background: "var(--bg-glass)",
                  color: "var(--text-primary)", fontSize: "0.88rem", fontWeight: 600,
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", fontWeight: "bold" }}
                >✕</button>
              )}
            </div>

            {/* Date filter */}
            <select value={filterDate} onChange={e => setFilterDate(e.target.value)} style={{
              padding: "0.55rem 0.85rem", borderRadius: "10px",
              border: "1px solid var(--border-color)",
              background: "var(--bg-glass)", color: "var(--text-primary)",
              fontWeight: 600, fontSize: "0.88rem",
            }}>
              <option value="all">📅 ทุกวัน ({fixtures.length} คู่)</option>
              {dates.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>

          {/* Stats Bar */}
          <div style={{ display: "flex", gap: "0.7rem", marginBottom: "1rem", flexWrap: "wrap" }}>
            {[
              { icon: "🏟️", label: "แสดงในรายการ", val: shown.length, color: "var(--accent-color)" },
              { icon: "✅", label: "จบแล้ว",       val: done,         color: "#22c55e" },
              { icon: "⏳", label: "รอแข่ง/อื่นๆ",  val: shown.length - done, color: "#f59e0b" },
            ].map(s => (
              <div key={s.label} className="glass-panel" style={{ flex: "1 1 100px", textAlign: "center", padding: "0.6rem" }}>
                <div>{s.icon}</div>
                <div style={{ fontSize: "1.4rem", fontWeight: 900, color: s.color }}>{s.val}</div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Match List */}
          {shown.length === 0 && (
            <div className="glass-panel" style={{ textAlign: "center", padding: "3rem", color: "var(--text-secondary)" }}>
              ไม่พบคู่แข่งขันที่ค้นหา
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            {shown.map((match: any) => {
              const finished = match.status === "จบการแข่งขัน";
              const live     = match.status === "กำลังแข่งขัน";
              const ht       = match.status === "พักครึ่ง";
              const bc       = finished ? "#22c55e" : live ? "#f59e0b" : ht ? "#eab308" : "var(--border-color)";
              const evOpen   = openEvents === match.id;
              const events: MatchEvent[] = match.events ?? [];
              const hasPenalty = match.penaltyA !== undefined && match.penaltyA !== "" && match.penaltyB !== undefined && match.penaltyB !== "";

              return (
                <div key={match.id} style={{
                  background: "var(--bg-glass)", borderRadius: "14px",
                  border: `1.5px solid ${bc}`, overflow: "hidden",
                  backdropFilter: "blur(8px)", transition: "border-color 0.2s",
                }}>
                  {/* Score Row */}
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "100px 1fr auto auto auto 1fr 100px",
                    alignItems: "center", gap: "0.5rem",
                    padding: "0.75rem 1rem",
                  }}>
                    {/* Info */}
                    <div style={{ textAlign: "center", lineHeight: 1.25 }}>
                      <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)", fontWeight: 700 }}>คู่ที่ {match.matchNo}</div>
                      <div style={{ display: "inline-block", padding: "1px 6px", background: "var(--accent-color)", color: "#000", borderRadius: "5px", fontSize: "0.65rem", fontWeight: 800 }}>
                        {match.group || "รอบแข่งขัน"}
                      </div>
                      <div style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginTop: "2px" }}>{match.time}</div>
                      {match.venue && (
                        <div style={{ fontSize: "0.62rem", color: "#0284C7", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "90px" }}>
                          📍 {match.venue}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingMatch({ ...match })}
                        style={{
                          marginTop: "3px", padding: "2px 6px", borderRadius: "5px",
                          fontSize: "0.64rem", fontWeight: 700,
                          background: "rgba(2, 132, 199, 0.12)", color: "#0284C7",
                          border: "1px solid rgba(2, 132, 199, 0.25)", cursor: "pointer",
                        }}
                      >
                        ✏️ แก้ไขคู่
                      </button>
                    </div>

                    {/* Team A */}
                    <div style={{ textAlign: "right", fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.25 }}>
                      {match.teamA}
                    </div>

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

                    {/* VS & Penalty indicator */}
                    <div style={{ textAlign: "center", lineHeight: 1.1 }}>
                      <div style={{ fontWeight: 900, color: "var(--text-secondary)", fontSize: "0.85rem" }}>VS</div>
                      {hasPenalty && (
                        <div style={{ fontSize: "0.62rem", color: "#D97706", fontWeight: 800, whiteSpace: "nowrap" }}>
                          จุดโทษ {match.penaltyA}-{match.penaltyB}
                        </div>
                      )}
                    </div>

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
                    <div style={{ textAlign: "left", fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.25 }}>
                      {match.teamB}
                    </div>

                    {/* Status & Events button */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "center" }}>
                      <select
                        value={match.status ?? "ยังไม่แข่งขัน"}
                        onChange={e => setStatus(match.id, e.target.value)}
                        style={{
                          padding: "3px 5px", borderRadius: "7px", fontSize: "0.68rem", fontWeight: 700,
                          border: `1.5px solid ${bc}`,
                          background: finished ? "rgba(34,197,94,0.1)" : live ? "rgba(245,158,11,0.1)" : "var(--bg-glass)",
                          color: finished ? "#22c55e" : live ? "#f59e0b" : "var(--text-secondary)",
                          width: "95px",
                        }}
                      >
                        {MATCH_STATUSES.map(st => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                      <button onClick={() => setOpenEvents(evOpen ? null : match.id)}
                        style={{
                          padding: "2px 8px", borderRadius: "6px", fontSize: "0.68rem", fontWeight: 700,
                          background: evOpen ? "var(--accent-color)" : "var(--bg-glass)",
                          color: evOpen ? "#000" : "var(--text-secondary)",
                          border: "1px solid var(--border-color)", cursor: "pointer",
                        }}
                      >
                        {EVENT_ICONS.goal} {events.length} event{events.length !== 1 ? "s" : ""}
                      </button>
                    </div>
                  </div>

                  {/* ── Events Panel ── */}
                  {evOpen && (
                    <div style={{ borderTop: "1px solid var(--border-color)", padding: "0.9rem 1.1rem", background: "rgba(0,0,0,0.15)" }}>
                      <div style={{ fontWeight: 800, fontSize: "0.82rem", marginBottom: "0.6rem", color: "var(--text-secondary)" }}>
                        📝 บันทึกเหตุการณ์ในเกม (คู่ที่ {match.matchNo}):
                      </div>

                      {/* Event list */}
                      {events.length === 0 ? (
                        <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginBottom: "0.6rem" }}>
                          ยังไม่มี event ที่บันทึก
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginBottom: "0.8rem" }}>
                          {events.map((ev) => (
                            <div key={ev.id} style={{
                              display: "flex", alignItems: "center", gap: "5px",
                              background: "var(--bg-primary)", padding: "3px 8px", borderRadius: "7px",
                              border: "1px solid var(--border-color)", fontSize: "0.78rem",
                            }}>
                              <span>{EVENT_ICONS[ev.type]}</span>
                              <span style={{ fontWeight: 700 }}>{ev.min}&apos;</span>
                              <span style={{ color: "var(--text-secondary)" }}>[{ev.team === "A" ? match.teamA : match.teamB}]</span>
                              <span style={{ fontWeight: 600 }}>{ev.player}</span>
                              <button onClick={() => removeEvent(match.id, ev.id)} style={{
                                background: "none", border: "none", color: "var(--danger-color)",
                                cursor: "pointer", fontWeight: 900, padding: "0 2px",
                              }}>✕</button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Add event form */}
                      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                        <select value={evMin} onChange={e => setEvMin(e.target.value)} style={{ padding: "0.4rem 0.5rem", borderRadius: "8px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }}>
                          {Array.from({ length: 45 }, (_, i) => i + 1).map(m => (
                            <option key={m} value={m}>{m}&apos; นาที</option>
                          ))}
                        </select>

                        <select value={evType} onChange={e => setEvType(e.target.value as EventType)} style={{ padding: "0.4rem 0.5rem", borderRadius: "8px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }}>
                          {(["goal", "own_goal", "yellow", "red", "foul"] as EventType[]).map(t => (
                            <option key={t} value={t}>{EVENT_ICONS[t]} {EVENT_LABELS[t]}</option>
                          ))}
                        </select>

                        <select value={evTeam} onChange={e => setEvTeam(e.target.value as "A" | "B")} style={{ padding: "0.4rem 0.5rem", borderRadius: "8px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.85rem" }}>
                          <option value="A">ทีม A ({match.teamA})</option>
                          <option value="B">ทีม B ({match.teamB})</option>
                        </select>

                        <input value={evPlayer} onChange={e => setEvPlayer(e.target.value)}
                          placeholder="ชื่อผู้เล่น (เช่น นายสมชาย)"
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
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. STANDINGS OVERRIDE EDITOR TAB (แก้ไขตารางคะแนนได้ทุกช่อง)               */}
      {/* ========================================================================= */}
      {activeTab === "standings" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.4rem" }}>
          <div className="glass-panel" style={{ padding: "1rem 1.2rem", borderRadius: "12px", border: "1px solid var(--border-color)" }}>
            <h3 style={{ margin: "0 0 0.4rem 0", fontSize: "1.1rem", fontWeight: 800, color: "var(--text-primary)" }}>
              📊 จัดการตารางคะแนน (Standings Manual Editor)
            </h3>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)" }}>
              ระบบปกติจะคำนวณแต้มอัตโนมัติจากผลการแข่งขันจริง แต่หากมีกรณีพิเศษ (เช่น ปรับแพ้-ชนะบาย, การตัดคะแนนทางวินัย, หรือผลผิดพลาด) แอดมินสามารถคลิก <b>แก้ไขคะแนนสายนี้</b> เพื่อปรับตัวเลขได้ทุกช่องอย่างอิสระ!
            </p>
          </div>

          {groups.length === 0 ? (
            <div className="glass-panel" style={{ textAlign: "center", padding: "2.5rem", color: "var(--text-secondary)" }}>
              ไม่มีข้อมูลกลุ่มในรุ่นนี้
            </div>
          ) : (
            groups.map((grp: any) => {
              const isOverridden = Boolean(data?.standingsOverrides?.[key]?.[grp.name]);
              const tableData = isOverridden
                ? data.standingsOverrides[key][grp.name]
                : calculateAutoStandingsForGroup(grp);

              return (
                <div key={grp.name} className="glass-panel" style={{
                  padding: "1.2rem", borderRadius: "14px",
                  border: isOverridden ? "2px solid #F59E0B" : "1px solid var(--border-color)",
                }}>
                  {/* Header of Group */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.6rem", marginBottom: "0.9rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                      <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 900, color: "var(--text-primary)" }}>
                        สาย {grp.name}
                      </h4>
                      <span style={{
                        padding: "2px 8px", borderRadius: "6px", fontSize: "0.72rem", fontWeight: 800,
                        background: isOverridden ? "rgba(245,158,11,0.15)" : "rgba(34,197,94,0.15)",
                        color: isOverridden ? "#F59E0B" : "#22c55e",
                        border: `1px solid ${isOverridden ? "#F59E0B" : "#22c55e"}`,
                      }}>
                        {isOverridden ? "✏️ โหมดแก้ไขตารางเอง (Override Active)" : "⚡ คำนวณอัตโนมัติจากผลแข่ง"}
                      </span>
                    </div>

                    {/* Action buttons */}
                    <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                      {!isOverridden ? (
                        <button
                          type="button"
                          onClick={() => handleInitializeGroupOverride(grp)}
                          style={{
                            padding: "0.35rem 0.8rem", borderRadius: "7px",
                            background: "var(--accent-color)", color: "#000",
                            fontWeight: 800, fontSize: "0.78rem", cursor: "pointer",
                          }}
                        >
                          ✏️ เปิดโหมดแก้ไขสายนี้
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSortGroupOverride(grp.name)}
                            style={{
                              padding: "0.35rem 0.75rem", borderRadius: "7px",
                              border: "1px solid var(--border-color)", background: "var(--bg-glass)",
                              color: "var(--text-primary)", fontWeight: 700, fontSize: "0.76rem", cursor: "pointer",
                            }}
                          >
                            🔢 เรียงตามคะแนน
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetGroupOverride(grp.name)}
                            style={{
                              padding: "0.35rem 0.75rem", borderRadius: "7px",
                              border: "1px solid rgba(255,51,102,0.3)", background: "rgba(255,51,102,0.1)",
                              color: "var(--danger-color)", fontWeight: 700, fontSize: "0.76rem", cursor: "pointer",
                            }}
                          >
                            🔄 รีเซ็ตเป็นอัตโนมัติ
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Table */}
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem", textAlign: "center" }}>
                      <thead>
                        <tr style={{ background: "rgba(0,0,0,0.2)", borderBottom: "1.5px solid var(--border-color)" }}>
                          <th style={{ padding: "0.6rem 0.5rem", width: "40px" }}>#</th>
                          <th style={{ padding: "0.6rem 0.8rem", textAlign: "left" }}>ทีม / โรงเรียน</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "55px" }}>แข่ง (P)</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "55px" }}>ชนะ (W)</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "55px" }}>เสมอ (D)</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "55px" }}>แพ้ (L)</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "55px" }}>ได้ (GF)</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "55px" }}>เสีย (GA)</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "55px" }}>ต่าง (GD)</th>
                          <th style={{ padding: "0.6rem 0.4rem", width: "65px", color: "var(--accent-color)" }}>แต้ม (PTS)</th>
                          <th style={{ padding: "0.6rem 0.6rem", textAlign: "left", width: "140px" }}>หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tableData.map((row: any, idx: number) => (
                          <tr key={row.name + idx} style={{ borderBottom: "1px solid var(--border-color)" }}>
                            <td style={{ padding: "0.5rem 0.3rem", fontWeight: 800, color: idx < 2 ? "var(--accent-color)" : "var(--text-secondary)" }}>
                              {idx + 1}
                            </td>
                            {/* Team Name */}
                            <td style={{ padding: "0.5rem 0.6rem", textAlign: "left", fontWeight: 700 }}>
                              {isOverridden ? (
                                <input
                                  type="text"
                                  value={row.name}
                                  onChange={e => handleUpdateStandingsCell(grp.name, idx, "name", e.target.value)}
                                  style={{ width: "100%", padding: "0.25rem 0.45rem", borderRadius: "5px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontWeight: 700 }}
                                />
                              ) : (
                                row.name
                              )}
                            </td>

                            {/* Numeric Fields */}
                            {["played", "won", "drawn", "lost", "gf", "ga", "gd", "points"].map((col) => (
                              <td key={col} style={{ padding: "0.4rem 0.25rem" }}>
                                {isOverridden ? (
                                  <input
                                    type="number"
                                    value={row[col] ?? 0}
                                    onChange={e => handleUpdateStandingsCell(grp.name, idx, col, e.target.value)}
                                    style={{
                                      width: "48px", height: "30px", textAlign: "center", borderRadius: "6px",
                                      border: col === "points" ? "1.5px solid var(--accent-color)" : "1px solid var(--border-color)",
                                      background: "var(--bg-primary)", color: col === "points" ? "var(--accent-color)" : "var(--text-primary)",
                                      fontWeight: col === "points" ? 900 : 700, fontSize: col === "points" ? "0.95rem" : "0.85rem",
                                    }}
                                  />
                                ) : (
                                  <span style={{ fontWeight: col === "points" ? 900 : 600, color: col === "points" ? "var(--accent-color)" : "inherit" }}>
                                    {row[col] ?? 0}
                                  </span>
                                )}
                              </td>
                            ))}

                            {/* Notes */}
                            <td style={{ padding: "0.4rem 0.5rem", textAlign: "left" }}>
                              {isOverridden ? (
                                <input
                                  type="text"
                                  value={row.notes || ""}
                                  onChange={e => handleUpdateStandingsCell(grp.name, idx, "notes", e.target.value)}
                                  placeholder="เช่น ตัด 1 แต้ม"
                                  style={{ width: "100%", padding: "0.25rem 0.45rem", borderRadius: "5px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", color: "var(--text-primary)", fontSize: "0.78rem" }}
                                />
                              ) : (
                                <span style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>{row.notes || "-"}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. BACKUP & RESTORE TAB                                                  */}
      {/* ========================================================================= */}
      {activeTab === "backup" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
          <div className="glass-panel" style={{ padding: "1.4rem", borderRadius: "14px", border: "1px solid var(--border-color)" }}>
            <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "1.15rem", fontWeight: 800 }}>
              📥 สำรองข้อมูลการแข่งขันทั้งหมด (Backup JSON)
            </h3>
            <p style={{ margin: "0 0 1rem 0", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
              ดาวน์โหลดไฟล์ฐานข้อมูลผลการแข่งขันทั้ง 6 รุ่น (192 แมตช์ + สถิติทั้งหมด) เก็บไว้ในเครื่องคอมพิวเตอร์ของคุณเพื่อความปลอดภัย 100%
            </p>
            <button
              type="button"
              onClick={handleDownloadBackup}
              style={{
                padding: "0.7rem 1.4rem", borderRadius: "10px",
                background: "var(--accent-color)", color: "#000",
                fontWeight: 900, fontSize: "0.95rem", cursor: "pointer",
                boxShadow: "0 4px 14px rgba(0,0,0,0.15)",
              }}
            >
              📥 ดาวน์โหลดไฟล์สำรอง (Backup JSON)
            </button>
          </div>

          <div className="glass-panel" style={{ padding: "1.4rem", borderRadius: "14px", border: "1px solid var(--border-color)" }}>
            <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "1.15rem", fontWeight: 800, color: "#F59E0B" }}>
              📤 กู้คืนข้อมูลจากไฟล์สำรอง (Restore JSON)
            </h3>
            <p style={{ margin: "0 0 1rem 0", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
              นำเข้าไฟล์สำรอง (.json) ที่เคยบันทึกไว้กลับเข้าสู่ระบบ ข้อมูลในโปรเจกต์จะถูกอัปเดตตามไฟล์ทันที
            </p>
            <label style={{
              display: "inline-block", padding: "0.7rem 1.4rem", borderRadius: "10px",
              border: "1.5px dashed var(--border-color)", background: "var(--bg-glass)",
              color: "var(--text-primary)", fontWeight: 800, fontSize: "0.92rem", cursor: "pointer",
            }}>
              📁 เลือกไฟล์สำรอง (.json) เพื่อกู้คืน
              <input type="file" accept=".json" onChange={handleRestoreFile} style={{ display: "none" }} />
            </label>
          </div>
        </div>
      )}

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
              maxWidth: "500px",
              border: "1.5px solid var(--border-color)",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.35)",
              display: "flex",
              flexDirection: "column",
              gap: "0.9rem",
              maxHeight: "90vh",
              overflowY: "auto",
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

              {/* Venue / สนาม */}
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "3px" }}>
                  🏟️ สนามแข่งขัน / อาคารแข่งขัน (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={editingMatch.venue ?? ""}
                  onChange={e => setEditingMatch({ ...editingMatch, venue: e.target.value })}
                  placeholder="เช่น สนาม 1 (อาคารนิมิบุตร) หรือ อาคารจันทนยิ่งยง"
                  style={{
                    width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px",
                    border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                    color: "var(--text-primary)", fontSize: "0.85rem", fontWeight: 600,
                  }}
                />
              </div>

              {/* Penalty Shootout Scores */}
              <div style={{ background: "rgba(245,158,11,0.08)", padding: "0.7rem", borderRadius: "10px", border: "1px solid rgba(245,158,11,0.2)" }}>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 800, color: "#D97706", marginBottom: "5px" }}>
                  🥅 ผลดวลจุดโทษตัดสิน (Penalty Shootout - กรณีเสมอในเวลาน็อคเอาท์)
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem" }}>
                  <div>
                    <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>จุดโทษทีม A:</span>
                    <input
                      type="number"
                      min="0"
                      value={editingMatch.penaltyA ?? ""}
                      onChange={e => setEditingMatch({ ...editingMatch, penaltyA: e.target.value })}
                      placeholder="เช่น 4"
                      style={{
                        width: "100%", padding: "0.45rem 0.6rem", borderRadius: "7px",
                        border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                        color: "var(--text-primary)", fontSize: "0.88rem", fontWeight: 800, textAlign: "center",
                      }}
                    />
                  </div>
                  <div>
                    <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>จุดโทษทีม B:</span>
                    <input
                      type="number"
                      min="0"
                      value={editingMatch.penaltyB ?? ""}
                      onChange={e => setEditingMatch({ ...editingMatch, penaltyB: e.target.value })}
                      placeholder="เช่น 3"
                      style={{
                        width: "100%", padding: "0.45rem 0.6rem", borderRadius: "7px",
                        border: "1px solid var(--border-color)", background: "var(--bg-primary)",
                        color: "var(--text-primary)", fontSize: "0.88rem", fontWeight: 800, textAlign: "center",
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setEditingMatch(null)}
                  style={{
                    flex: 1, padding: "0.65rem", borderRadius: "8px",
                    border: "1px solid var(--border-color)", background: "transparent",
                    color: "var(--text-secondary)", fontWeight: 700, cursor: "pointer",
                  }}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  style={{
                    flex: 1, padding: "0.65rem", borderRadius: "8px",
                    border: "none", background: "var(--accent-color)",
                    color: "#000", fontWeight: 800, cursor: "pointer",
                  }}
                >
                  💾 บันทึกการแก้ไขคู่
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
