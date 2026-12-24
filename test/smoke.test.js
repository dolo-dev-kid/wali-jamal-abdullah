process.env.ADMIN_PIN = 'test-pin';
const server = require('../server');
server.listen(0, async () => {
  const base = 'http://127.0.0.1:' + server.address().port;
  const h = await (await fetch(base + '/health')).json();
  console.assert(h.ok, 'health');
  const home = await (await fetch(base + '/')).text();
  console.assert(home.includes('Wali Jamal') && home.includes('Booking'), 'home+booking tab');
  console.assert(!/\b\d{3}[-.]\d{3}[-.]\d{4}\b/.test(home), 'no phone numbers');
  const r = await fetch(base + '/api/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test', email: 't@example.com', type: 'Workshop' }) });
  console.assert(r.status === 201, 'booking created');
  const a = await fetch(base + '/api/admin/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'Dolo45', pin: 'test-pin' }) });
  const j = await a.json();
  console.assert(a.status===403 && j.mustChangePin, 'starter PIN forced change');
  console.log('smoke ok');
  server.close();
});
