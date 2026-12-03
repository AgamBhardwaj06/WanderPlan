const fs = require('fs');
const path = require('path');
const { createInMemoryStore, req } = require('./helpers/inMemoryMongoose');
const { LOCAL_COVERS_DIR } = require('../src/utils/uploadCoverImage');

process.env.JWT_SECRET = 'upload_test_jwt_secret';
process.env.JWT_EXPIRY = '1d';
process.env.CLIENT_URL = 'https://wanderplan.example.com';
process.env.NODE_ENV = 'test';
process.env.PORT = '0';

createInMemoryStore();
const app = require(path.resolve(__dirname, '../server'));

// Minimal valid 1x1 PNG bytes
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

(async () => {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const PORT = server.address().port;
  const BASE = `http://127.0.0.1:${PORT}`;
  const API = `${BASE}/api`;
  let passed = 0;
  let uploadedFilename = null;

  const check = (name, cond, detail = '') => {
    if (!cond) throw new Error(`FAILED: ${name} (${detail})`);
    passed += 1;
  };

  try {
    await req(API, 'POST', '/auth/register', null, {
      name: 'owner',
      email: 'owner@test.com',
      password: 'Test1234!'
    });
    const loginRes = await req(API, 'POST', '/auth/login', null, {
      email: 'owner@test.com',
      password: 'Test1234!'
    });
    const TOKEN = loginRes.json.token;

    // 1. Unauthenticated cover upload -> 401
    const unauthForm = new FormData();
    unauthForm.append('cover', new Blob([TINY_PNG], { type: 'image/png' }), 'tiny.png');
    const unauthRes = await fetch(`${API}/trips/cover`, { method: 'POST', body: unauthForm });
    check('POST /trips/cover no token -> 401', unauthRes.status === 401);

    // 2. Missing file -> 400
    const emptyRes = await fetch(`${API}/trips/cover`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: new FormData()
    });
    check('POST /trips/cover empty file -> 400', emptyRes.status === 400);

    // 3. Disallowed MIME type -> 400
    const txtForm = new FormData();
    txtForm.append('cover', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
    const txtRes = await fetch(`${API}/trips/cover`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: txtForm
    });
    check('POST /trips/cover non-image -> 400', txtRes.status === 400);

    // 4. Valid PNG upload -> 201 + local static serve -> 200
    const imgForm = new FormData();
    imgForm.append('cover', new Blob([TINY_PNG], { type: 'image/png' }), 'cover.png');
    const imgRes = await fetch(`${API}/trips/cover`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: imgForm
    });
    const imgJson = await imgRes.json();
    uploadedFilename = imgJson?.data?.filename;
    check(
      'POST /trips/cover valid PNG -> 201 with coverUrl',
      imgRes.status === 201 &&
        typeof imgJson?.data?.coverUrl === 'string' &&
        imgJson.data.coverUrl.startsWith('/api/uploads/covers/')
    );

    const staticRes = await fetch(`${BASE}${imgJson.data.coverUrl}`);
    check('Uploaded cover file served via /api/uploads -> 200', staticRes.status === 200);

    // 5. Creating & updating trip accepts uploaded coverUrl, rejects unsafe coverUrl
    const createRes = await req(API, 'POST', '/trips', TOKEN, {
      title: 'Cover Upload Trip',
      destination: 'Kyoto, Japan',
      startDate: '2026-12-01',
      endDate: '2026-12-03',
      currency: 'USD',
      budget: 900,
      coverUrl: imgJson.data.coverUrl
    });
    check('POST /trips with uploaded coverUrl -> 201', createRes.status === 201);

    const tripId = createRes.json.data._id;
    const badPut = await req(API, 'PUT', `/trips/${tripId}`, TOKEN, {
      coverUrl: 'javascript:alert(1)'
    });
    check('PUT /trips/:id unsafe coverUrl -> 400', badPut.status === 400);

    const goodPut = await req(API, 'PUT', `/trips/${tripId}`, TOKEN, {
      title: 'Updated Cover Trip',
      coverUrl: imgJson.data.coverUrl
    });
    check('PUT /trips/:id valid uploaded coverUrl -> 200', goodPut.status === 200);

    console.log(`upload.test.js: ${passed} assertions passed`);
    server.closeAllConnections?.();
    server.close();
    process.exit(0);
  } catch (err) {
    console.error(err);
    server.closeAllConnections?.();
    server.close();
    process.exit(1);
  } finally {
    if (uploadedFilename) {
      const target = path.join(LOCAL_COVERS_DIR, uploadedFilename);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
  }
})();
