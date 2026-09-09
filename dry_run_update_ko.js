const fs = require('fs');
const data = JSON.parse(fs.readFileSync('firestore_backup_live.json', 'utf8'));

function resolveKnockoutFixtures(fixtures, groups, standingsOverrides) {
  const groupRankings = {};

  groups.forEach(grp => {
    if (standingsOverrides?.[grp.name] && Array.isArray(standingsOverrides[grp.name])) {
      groupRankings[grp.name] = standingsOverrides[grp.name].map(t => t.name);
      return;
    }

    const teamsStats = grp.teams.map(teamName => {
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
    }).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.gd !== a.gd) return b.gd - a.gd;
      if (b.gf !== a.gf) return b.gf - a.gf;
      return a.name.localeCompare(b.name);
    });

    groupRankings[grp.name] = teamsStats.map(t => t.name);
  });

  const resolved = fixtures.map(f => ({ ...f }));
  const matchMap = new Map();
  resolved.forEach(m => matchMap.set(m.matchNo, m));

  const resolveTeamName = (teamName) => {
    if (!teamName || typeof teamName !== 'string') return teamName;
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

const updatedData = JSON.parse(JSON.stringify(data));
let changesCount = 0;

for (const k of Object.keys(updatedData.fixtures)) {
  const original = updatedData.fixtures[k];
  const resolved = resolveKnockoutFixtures(
    original,
    updatedData.groups[k] || [],
    updatedData.standingsOverrides?.[k]
  );

  for (let i = 0; i < original.length; i++) {
    if (original[i].teamA !== resolved[i].teamA) {
      console.log(`[${k}] Match ${original[i].matchNo} TeamA changed: "${original[i].teamA}" -> "${resolved[i].teamA}"`);
      changesCount++;
      original[i].teamA = resolved[i].teamA;
    }
    if (original[i].teamB !== resolved[i].teamB) {
      console.log(`[${k}] Match ${original[i].matchNo} TeamB changed: "${original[i].teamB}" -> "${resolved[i].teamB}"`);
      changesCount++;
      original[i].teamB = resolved[i].teamB;
    }
  }
}

console.log(`\nTotal changes: ${changesCount} team names updated to actual qualified teams.`);
fs.writeFileSync('firestore_data_resolved.json', JSON.stringify(updatedData, null, 2));
