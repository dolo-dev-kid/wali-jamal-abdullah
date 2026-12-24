process.env.ADMIN_PIN = '0000';
process.env.ADMIN_PIN_VERSION = '1';
const server = require('../server');
server.listen(0, async () => {
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const h = await (await fetch(base + '/health')).json();
  console.assert(h.ok, 'health');
  const home = await (await fetch(base + '/')).text();
  console.assert(home.includes('Wali Jamal') && home.includes('Booking'), 'home+booking tab');
  console.assert(!/\b\d{3}[-.]\d{3}[-.]\d{4}\b/.test(home), 'no phone numbers');
  const r = await post('/api/booking', { name: 'Test', email: 't@example.com', type: 'Workshop' });
  console.assert(r.status === 201, 'booking created');

  // Stale saved hash (no pinVersion) must NOT block starter 0000 forced change.
  const salt = 'testsalt';
  server._test.setAdminPinHash({ _id: 'admin', salt, hash: server._test.hashPin('9999', salt) });
  let a = await post('/api/admin/bookings', { username: 'Dolo45', pin: '0000' });
  let j = await a.json();
  console.assert(a.status === 403 && j.mustChangePin && j.code === 'PIN_CHANGE_REQUIRED', 'starter 0000 forced change despite stale hash');
  a = await post('/api/admin/bookings', { username: 'Dolo45', pin: '9999' });
  console.assert(a.status === 401, 'stale saved PIN no longer opens admin');
  // Starter reaches change-pin (503 here only because no Mongo in test).
  a = await post('/api/admin/change-pin', { username: 'Dolo45', currentPin: '0000', newPin: '1234' });
  console.assert(a.status === 503, 'starter accepted at change-pin, blocked only by missing db');

  // After exchange, hash stamped with current version: starter is dead, new PIN works.
  server._test.setAdminPinHash({ _id: 'admin', salt, hash: server._test.hashPin('1234', salt), pinVersion: 1 });
  a = await post('/api/admin/bookings', { username: 'Dolo45', pin: '0000' });
  console.assert(a.status === 401, 'starter 0000 dead after exchange');
  a = await post('/api/admin/bookings', { username: 'Dolo45', pin: '1234' });
  console.assert(a.status === 200, 'exchanged PIN opens admin');

  // Bumping ADMIN_PIN_VERSION re-arms starter for a reset.
  process.env.ADMIN_PIN_VERSION = '2';
  a = await post('/api/admin/bookings', { username: 'Dolo45', pin: '0000' });
  j = await a.json();
  console.assert(a.status === 403 && j.mustChangePin, 'version bump re-arms starter forced change');

  console.log('smoke ok');
  server.close();
});
