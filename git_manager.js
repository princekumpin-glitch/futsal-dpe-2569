const git = require('isomorphic-git');
const fs = require('fs');
const path = require('path');

const dir = process.cwd();

// Helper to recursively get files respecting .gitignore
function getFiles(currentDir, baseDir = dir) {
  const ignoreList = ['node_modules', '.next', 'out', '.git', '.DS_Store'];
  let results = [];
  const list = fs.readdirSync(currentDir);
  for (const file of list) {
    if (ignoreList.includes(file)) continue;
    const fullPath = path.join(currentDir, file);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(getFiles(fullPath, baseDir));
    } else {
      results.push(relPath);
    }
  }
  return results;
}

async function initAndCommit() {
  console.log("1. Initializing Git repository in:", dir);
  await git.init({ fs, dir });

  console.log("2. Staging files...");
  const files = getFiles(dir);
  console.log(`Found ${files.length} files to commit.`);

  for (const filepath of files) {
    await git.add({ fs, dir, filepath });
  }

  console.log("3. Creating initial commit...");
  const sha = await git.commit({
    fs,
    dir,
    author: {
      name: 'DPE Futsal Admin',
      email: 'admindpe2026@gmail.com',
    },
    message: 'feat: Complete Futsal DPE 2569 Tournament Web App with Realtime Sync',
  });

  console.log("✅ Git commit created successfully! Commit SHA:", sha);
}

initAndCommit().catch(console.error);
