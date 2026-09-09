const fs = require('fs');
const data = JSON.parse(fs.readFileSync('firestore_backup_live.json', 'utf8'));

for (const k of Object.keys(data.fixtures)) {
  console.log('=== ' + k + ' ===');
  const matches = data.fixtures[k];
  const ko = matches.filter(m => {
    return (m.group && (m.group.includes('รอบ') || m.group.includes('ชิง'))) ||
           (m.round && (m.round.includes('รอบ') || m.round.includes('ชิง'))) ||
           (k.startsWith('ก') && m.matchNo >= 25) ||
           (k.startsWith('ข') && m.matchNo >= 31);
  });
  ko.forEach(m => {
    console.log(`  Match ${m.matchNo} (${m.group || m.round}): [${m.teamA}] vs [${m.teamB}] - status: ${m.status}, score: ${m.scoreA}-${m.scoreB}`);
  });
}
