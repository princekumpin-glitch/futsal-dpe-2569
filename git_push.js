const git = require('isomorphic-git');
const http = require('isomorphic-git/http/node');
const fs = require('fs');

const dir = process.cwd();

async function pushToGitHub(repoUrl, token, branch = 'main') {
  console.log(`Connecting to remote: ${repoUrl} (branch: ${branch})...`);
  
  // Set current branch to main
  try {
    await git.branch({ fs, dir, ref: branch, checkout: true });
  } catch (e) {
    // ignore if already on branch
  }

  const pushResult = await git.push({
    fs,
    http,
    dir,
    remote: 'origin',
    url: repoUrl,
    ref: branch,
    onAuth: () => ({ username: token, password: '' }),
  });

  console.log('✅ Push result:', pushResult);
}

// Check command line arguments: node git_push.js <repoUrl> <token> [branch]
const [,, repoUrl, token, branch] = process.argv;
if (repoUrl && token) {
  pushToGitHub(repoUrl, token, branch || 'main').catch(console.error);
} else {
  console.log('Usage: node git_push.js <https://github.com/user/repo.git> <GITHUB_TOKEN> [main]');
}
