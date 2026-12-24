// Wali Jamal Abdullah — legacy streaming + booking app (Legendary Legacy).
// Zero dependencies. Booking inquiries stored in memory (set a database later
// for permanence); admin views them with ADMIN_PIN env var. No phone numbers.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const bookings = [];
let db=null, adminPinHash=null;
function hashPin(pin,salt){return crypto.scryptSync(String(pin),salt,64).toString('hex')}
async function initDb(){ if(!process.env.MONGODB_URI) return; try{ const {MongoClient}=require('mongodb'); const c=new MongoClient(process.env.MONGODB_URI); await c.connect(); db=c.db(process.env.MONGO_DB_NAME||undefined); const a=await db.collection('settings').findOne({_id:'admin'}); if(a) adminPinHash=a; console.log('MongoDB connected, db = '+(process.env.MONGO_DB_NAME||db.databaseName)); }catch(e){console.error('MongoDB failed, using memory:',e.message)} }
function pinState(pin){ if(adminPinHash){ const h=hashPin(pin,adminPinHash.salt); return crypto.timingSafeEqual(Buffer.from(h),Buffer.from(adminPinHash.hash))?'ok':'wrong'; } if(!process.env.ADMIN_PIN) return 'unconfigured'; return pin===process.env.ADMIN_PIN?'starter':'wrong'; }
async function saveBooking(b){ if(db) await db.collection('bookings').insertOne(b); else bookings.unshift(b); }
async function listBookings(){ if(db) return db.collection('bookings').find({}).sort({createdAt:-1}).limit(200).toArray(); return bookings; }

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } });
  });
}
const clean = (v, n) => String(v || '').trim().slice(0, n);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') return send(res, 200, { ok: true, app: 'wali-jamal-legacy', db: db?'connected':'disconnected' });

  if (url.pathname === '/api/booking' && req.method === 'POST') {
    const b = await readBody(req);
    const booking = {
      id: Date.now().toString(36),
      name: clean(b.name, 120), org: clean(b.org, 160), email: clean(b.email, 160),
      date: clean(b.date, 40), venue: clean(b.venue, 200),
      type: clean(b.type, 80), message: clean(b.message, 2000),
      createdAt: new Date().toISOString(), status: 'new'
    };
    if (!booking.name || !booking.email || !booking.type) {
      return send(res, 400, { error: 'Name, email, and booking type are required.' });
    }
    await saveBooking(booking);
    return send(res, 201, { ok: true, id: booking.id, message: 'Booking inquiry received. Rates are quoted on request — we will reply by email.' });
  }

  if (url.pathname === '/api/deposit-intent' && req.method === 'POST') {
    const b = await readBody(req);
    const intent = {
      id: Date.now().toString(36), kind: 'deposit-intent',
      name: clean(b.name, 120), org: clean(b.org, 160), email: clean(b.email, 160),
      date: clean(b.date, 40), venue: clean(b.venue, 200),
      type: 'Deposit — ' + clean(b.type, 80), message: clean(b.message, 2000),
      createdAt: new Date().toISOString(), status: 'new'
    };
    if (!intent.name || !intent.email || !clean(b.type, 80)) {
      return send(res, 400, { error: 'Name, email, and service are required.' });
    }
    await saveBooking(intent);
    return send(res, 201, { ok: true, id: intent.id, message: 'Deposit intent received. Deposit amount and payment method will be confirmed by email before any payment is taken.' });
  }

  if (url.pathname === '/api/admin/change-pin' && req.method === 'POST') {
    const b = await readBody(req);
    if (clean(b.username,40)!=='Dolo45' || pinState(clean(b.currentPin,40))==='wrong') return send(res,401,{error:'Wrong PIN. Please try again.'});
    if (pinState(clean(b.currentPin,40))==='unconfigured') return send(res,503,{error:'Admin PIN not configured on the server yet.'});
    const np=clean(b.newPin,40); if(!/^\d{4,12}$/.test(np) || np===clean(b.currentPin,40)) return send(res,400,{error:'Choose a new PIN with 4 to 12 numbers, different from the starter PIN.'});
    if(!db) return send(res,503,{error:'Database not connected yet, so the new PIN cannot be saved.'});
    const salt=crypto.randomBytes(16).toString('hex'); adminPinHash={_id:'admin',salt,hash:hashPin(np,salt)};
    await db.collection('settings').updateOne({_id:'admin'},{$set:adminPinHash},{upsert:true});
    return send(res,200,{ok:true,message:'PIN saved. Use your new PIN from now on.'});
  }
  if (url.pathname === '/api/admin/bookings' && req.method === 'POST') {
    const b = await readBody(req); const st=pinState(clean(b.pin,40));
    if (st==='unconfigured') return send(res, 503, { error: 'Admin PIN not configured on the server yet.' });
    if (clean(b.username, 40) !== 'Dolo45' || st==='wrong') return send(res, 401, { error: 'Wrong PIN. Please try again.' });
    if (st==='starter') return send(res,403,{error:'Choose your own PIN first.',code:'PIN_CHANGE_REQUIRED',mustChangePin:true});
    return send(res, 200, { bookings: await listBookings() });
  }

  // static
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const full = path.join(__dirname, 'public', file);
  if (!full.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    return send(res, 404, { error: 'Not found' });
  }
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png' };
  res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'application/octet-stream' });
  return res.end(fs.readFileSync(full));
});

if (require.main === module) initDb().then(()=>server.listen(PORT, () => console.log('wali-jamal-legacy on ' + PORT)));
module.exports = server;
