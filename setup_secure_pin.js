const https = require('https');

const API_KEY = "AIzaSyA5bsKVNbV0G6u7GLp6wGDLfAfuwknoSZ8";

function postJson(hostname, path, payload) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const req = https.request({
      hostname,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      }
    }, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function setupSecurePinAuth() {
  console.log("1. Signing in with existing admin account...");
  const authRes = await postJson(
    'identitytoolkit.googleapis.com',
    `/v1/accounts:signInWithPassword?key=${API_KEY}`,
    {
      email: "admindpe2026@gmail.com",
      password: "dpe@2026",
      returnSecureToken: true
    }
  );

  if (!authRes.data.idToken) {
    console.error("Sign in failed:", authRes.data);
    return;
  }
  const idToken = authRes.data.idToken;
  console.log("✅ Admin signed in. ID Token obtained.");

  console.log("2. Updating admin password to PIN '122112'...");
  const updateRes = await postJson(
    'identitytoolkit.googleapis.com',
    `/v1/accounts:update?key=${API_KEY}`,
    {
      idToken: idToken,
      password: "dpe@122112",
      returnSecureToken: true
    }
  );
  console.log("Update response status:", updateRes.status, updateRes.data.email ? "Success" : updateRes.data);

  console.log("\n3. Testing login with PIN derived password (dpe@122112)...");
  const testRes = await postJson(
    'identitytoolkit.googleapis.com',
    `/v1/accounts:signInWithPassword?key=${API_KEY}`,
    {
      email: "admindpe2026@gmail.com",
      password: "dpe@122112",
      returnSecureToken: true
    }
  );
  console.log("Test login with PIN:", testRes.status, testRes.data.email ? "✅ SUCCESS!" : testRes.data);

  console.log("\n4. Testing login with WRONG PIN (dpe@000000)...");
  const wrongRes = await postJson(
    'identitytoolkit.googleapis.com',
    `/v1/accounts:signInWithPassword?key=${API_KEY}`,
    {
      email: "admindpe2026@gmail.com",
      password: "dpe@000000",
      returnSecureToken: true
    }
  );
  console.log("Wrong PIN test:", wrongRes.status, wrongRes.data.error?.message ? "✅ CORRECTLY REJECTED by Firebase Server!" : wrongRes.data);
}

setupSecurePinAuth().catch(console.error);
