const path = require('path');
const { createInMemoryStore, req } = require('./helpers/inMemoryMongoose');

process.env.JWT_SECRET = 'pdf_test_jwt_secret';
process.env.JWT_EXPIRY = '1d';
process.env.CLIENT_URL = 'https://wanderplan.example.com';
process.env.NODE_ENV = 'test';
process.env.PORT = '0';

const { store, toStr } = createInMemoryStore();
const app = require(path.resolve(__dirname, '../server'));

async function fetchPdf(baseUrl, tripId, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}/trips/${tripId}/itinerary.pdf`, { headers });
  const buf = Buffer.from(await res.arrayBuffer());
  return {
    status: res.status,
    contentType: res.headers.get('content-type') || '',
    contentDisposition: res.headers.get('content-disposition') || '',
    buffer: buf
  };
}

(async () => {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const API = `http://127.0.0.1:${server.address().port}/api`;
  let passed = 0;

  const check = (name, cond, detail = '') => {
    if (!cond) throw new Error(`FAILED: ${name} (${detail})`);
    passed += 1;
  };

  try {
    for (const n of ['owner', 'editor', 'viewer', 'stranger']) {
      await req(API, 'POST', '/auth/register', null, {
        name: n,
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
    }

    const login = async (n) => {
      const r = await req(API, 'POST', '/auth/login', null, {
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
      return r.json.token;
    };

    const OWNER = await login('owner');
    const EDITOR = await login('editor');
    const VIEWER = await login('viewer');
    const STRANGER = await login('stranger');

    const tripRes = await req(API, 'POST', '/trips', OWNER, {
      title: 'Kyoto Autumn Plan',
      destination: 'Kyoto, Japan',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      currency: 'USD',
      budget: 1200
    });
    const TRIP = tripRes.json.data._id;

    const tripDoc = store.trips.find((t) => toStr(t._id) === TRIP);
    tripDoc.collaborators = [
      { userId: store.users.find((u) => u.email === 'editor@test.com')._id, role: 'editor' },
      { userId: store.users.find((u) => u.email === 'viewer@test.com')._id, role: 'viewer' }
    ];

    // 1. Auth, validation & IDOR checks
    check('No token -> 401', (await fetchPdf(API, TRIP, null)).status === 401);
    check('Stranger -> 403', (await fetchPdf(API, TRIP, STRANGER)).status === 403);
    check('Malformed trip id -> 400', (await fetchPdf(API, 'bad-id', OWNER)).status === 400);
    check('Nonexistent trip -> 404', (await fetchPdf(API, '000000000000000000000000', OWNER)).status === 404);

    // 2. Empty trip PDF works for viewer
    const emptyPdf = await fetchPdf(API, TRIP, VIEWER);
    check(
      'Viewer downloads valid PDF for empty trip',
      emptyPdf.status === 200 &&
        emptyPdf.contentType.includes('application/pdf') &&
        emptyPdf.contentDisposition.includes('itinerary-kyoto-autumn-plan.pdf') &&
        emptyPdf.buffer.subarray(0, 5).toString('ascii') === '%PDF-' &&
        emptyPdf.buffer.length > 500,
      `status=${emptyPdf.status}, len=${emptyPdf.buffer.length}`
    );

    // 3. Add activities across days and download PDF as editor & owner
    await req(API, 'POST', `/trips/${TRIP}/activities`, EDITOR, {
      title: 'Kiyomizu-dera Temple',
      category: 'sightseeing',
      time: '09:00',
      location: { name: 'Higashiyama Ward' },
      cost: 15,
      notes: 'Arrive early',
      dayNumber: 1
    });
    await req(API, 'POST', `/trips/${TRIP}/activities`, OWNER, {
      title: 'Kaiseki Dinner',
      category: 'food',
      time: '19:00',
      location: { name: 'Gion' },
      cost: 120,
      dayNumber: 2
    });

    const filledPdf = await fetchPdf(API, TRIP, OWNER);
    check(
      'Owner downloads valid PDF with activities & budget summary',
      filledPdf.status === 200 &&
        filledPdf.contentType.includes('application/pdf') &&
        filledPdf.buffer.subarray(0, 5).toString('ascii') === '%PDF-' &&
        filledPdf.buffer.toString('latin1').includes('%%EOF') &&
        filledPdf.buffer.length > emptyPdf.buffer.length,
      `emptyLen=${emptyPdf.buffer.length}, filledLen=${filledPdf.buffer.length}`
    );

    const editorPdf = await fetchPdf(API, TRIP, EDITOR);
    check('Editor downloads valid PDF -> 200', editorPdf.status === 200 && editorPdf.buffer.subarray(0, 5).toString('ascii') === '%PDF-');

    console.log(`pdf.test.js: ${passed} assertions passed`);
    server.close();
    process.exit(0);
  } catch (err) {
    server.close();
    throw err;
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
