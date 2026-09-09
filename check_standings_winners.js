const fs = require('fs');
const data = JSON.parse(fs.readFileSync('firestore_backup_live.json', 'utf8'));

function getStandings(catKey) {
  const grps = data.groups[catKey];
  const fixtures = data.fixtures[catKey];
  const overrides = data.standingsOverrides?.[catKey];
  const result = {};
  for (const grp of grps) {
    if (overrides?.[grp.name]) {
      result[grp.name] = overrides[grp.name];
      continue;
    }
    const teams = grp.teams.map(teamName => {
      let played = 0, won = 0, drawn = 0, lost = 0, gf = 0, ga = 0;
      fixtures.forEach(m => {
        const matchGrp = (m.group || '').trim();
        const isThisGrp = matchGrp === grp.name || matchGrp === 'สาย ' + grp.name || matchGrp === 'กลุ่ม ' + grp.name;
        if (!isThisGrp) return;
        const isPlayed = m.status === 'จบการแข่งขัน' || (m.scoreA !== '' && m.scoreA !== undefined && m.scoreA !== null && m.status !== 'ยังไม่แข่งขัน');
        if (!isPlayed) return;
        if (m.teamA === teamName || m.teamB === teamName) {
          played++;
          const isA = m.teamA === teamName;
          const myScore = isA ? Number(m.scoreA||0) : Number(m.scoreB||0);
          const theirScore = isA ? Number(m.scoreB||0) : Number(m.scoreA||0);
          gf += myScore;
          ga += theirScore;
          if (myScore > theirScore) won++;
          else if (myScore === theirScore) drawn++;
          else lost++;
        }
      });
      const gd = gf - ga;
      const points = won * 3 + drawn;
      return { name: teamName, played, won, drawn, lost, gf, ga, gd, points };
    }).sort((a,b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.gd !== a.gd) return b.gd - a.gd;
      if (b.gf !== a.gf) return b.gf - a.gf;
      return a.name.localeCompare(b.name);
    });
    result[grp.name] = teams;
  }
  return result;
}

for (const k of ['ก_U14', 'ก_U16', 'ก_U18', 'ข_U14', 'ข_U16', 'ข_U18']) {
  console.log('=== Standings for ' + k + ' ===');
  const s = getStandings(k);
  for (const g of Object.keys(s)) {
    const t1 = s[g][0] ? s[g][0].name + ' (' + s[g][0].points + 'pts)' : 'none';
    const t2 = s[g][1] ? s[g][1].name + ' (' + s[g][1].points + 'pts)' : 'none';
    console.log('  Group ' + g + ': 1st = ' + t1 + ', 2nd = ' + t2);
  }
}
