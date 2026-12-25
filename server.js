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
const SERVICES=[
 {id:'one-man-show',label:'How I Learned What I Learned (one-man show)',price:null,placeholder:true},
 {id:'satchmo',label:'Satchmo at the Waldorf',price:null,placeholder:true},
 {id:'workshop',label:'Acting / playwriting workshop',price:null,placeholder:true},
 {id:'residency',label:'College / school residency',price:null,placeholder:true},
 {id:'history',label:'History program (Martin Delany)',price:null,placeholder:true},
 {id:'appearance',label:'Appearance / speaking',price:null,placeholder:true}];
let settings={headline:'Wali Jamal Abdullah — Legacy & Booking',bio:'',prices:{}};
function publicServices(){return SERVICES.map(t=>({...t,price:settings.prices[t.id]!=null?settings.prices[t.id]:null,placeholder:settings.prices[t.id]==null}))}
function hashPin(pin,salt){return crypto.scryptSync(String(pin),salt,64).toString('hex')}
async function initDb(){ if(!process.env.MONGODB_URI) return; try{ const {MongoClient}=require('mongodb'); const c=new MongoClient(process.env.MONGODB_URI); await c.connect(); db=c.db(process.env.MONGO_DB_NAME||undefined); const a=await db.collection('settings').findOne({_id:'admin'}); if(a) adminPinHash=a; const m=await db.collection('settings').findOne({_id:'main'}); if(m) settings={...settings,...m,_id:undefined}; console.log('MongoDB connected, db = '+(process.env.MONGO_DB_NAME||db.databaseName)); }catch(e){console.error('MongoDB failed, using memory:',e.message)} }
// Starter-PIN precedence with a version flag: ADMIN_PIN (starter, e.g. set in
// Render env) is accepted ONLY while no saved PIN hash exists for the current
// ADMIN_PIN_VERSION. A stale/legacy hash (lower or missing pinVersion) does not
// block the starter, so first sign-in always reaches the forced change-PIN
// flow. Once the owner exchanges it, the new hash is saved stamped with
// ADMIN_PIN_VERSION and the starter stops working. To reset later, bump
// ADMIN_PIN_VERSION in Render env — never leave the starter permanently valid.
function starterPinVersion(){ const v=parseInt(process.env.ADMIN_PIN_VERSION||'1',10); return Number.isFinite(v)&&v>0?v:1; }
function pinState(pin){
  const savedVersion=adminPinHash?Number(adminPinHash.pinVersion||0):0;
  if(adminPinHash && savedVersion>=starterPinVersion()){
    if(!adminPinHash.salt||!adminPinHash.hash) return 'wrong';
    const h=Buffer.from(hashPin(pin,adminPinHash.salt)); const saved=Buffer.from(String(adminPinHash.hash));
    return h.length===saved.length && crypto.timingSafeEqual(h,saved)?'ok':'wrong';
  }
  if(!process.env.ADMIN_PIN) return 'unconfigured';
  return pin===process.env.ADMIN_PIN?'starter':'wrong';
}
async function saveBooking(b){ if(db) await db.collection('bookings').insertOne(b); else bookings.unshift(b); }
async function listBookings(){ if(db) return db.collection('bookings').find({}).sort({createdAt:-1}).limit(200).toArray(); return bookings; }

/* ---- proprietary analytics (Legendary Legacy pattern, 25 Dec 2026) ---- */
const DEFAULT_REF='DOLO45'; const TRACK_TYPES=['visit','click','signup','booking','order'];
function cleanTrackRef(v){ const r=String(v||'').trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,24); return r||DEFAULT_REF; }
const memTrack=[];
async function recordTrack(type,ref,item,visitor){
  const e={type:TRACK_TYPES.includes(type)?type:'visit',ref:cleanTrackRef(ref),item:clean(item,120),visitorId:visitor?crypto.createHash('sha256').update(String(visitor)).digest('hex').slice(0,24):'',ts:new Date().toISOString()};
  if(db){ try{ await db.collection('trackEvents').insertOne({...e}); return e; }catch(err){} }
  memTrack.unshift(e); if(memTrack.length>20000) memTrack.length=20000; return e;
}
async function listTrack(){ if(db){ try{ return await db.collection('trackEvents').find({}).sort({ts:-1}).limit(5000).toArray(); }catch(e){} } return memTrack; }
async function analyticsPayload(req){
  const ev=await listTrack(); const bks=await listBookings();
  const rows={}; const row=r=>rows[r]||(rows[r]={ref:r,visits:0,visitors:new Set(),clicks:0,signups:0,bookings:0,orders:0});
  let visits=0,clicks=0; const visitors=new Set(); const clickItems={};
  for(const e of ev){ const r=row(cleanTrackRef(e.ref));
    if(e.type==='visit'){ visits++; r.visits++; if(e.visitorId){ visitors.add(e.ref+':'+e.visitorId); r.visitors.add(e.visitorId); } }
    else if(e.type==='click'){ clicks++; r.clicks++; if(e.item) clickItems[e.item]=(clickItems[e.item]||0)+1; }
    else if(e.type==='signup') r.signups++; else if(e.type==='booking') r.bookings++; else if(e.type==='order') r.orders++; }
  const byService={};
  for(const b of bks){ row(cleanTrackRef(b.ref)).bookings++; const k=b.type||'—'; byService[k]=(byService[k]||0)+1; }
  return { ok:true, app:'wali-jamal-legacy', storage: db?'mongo':'memory',
    trackedLink:'https://wali-jamal-legacy.onrender.com/?ref='+DEFAULT_REF,
    totals:{visits,uniqueVisitors:visitors.size,clicks,bookings:bks.length},
    byRef:Object.values(rows).map(r=>({ref:r.ref,visits:r.visits,visitors:r.visitors.size,clicks:r.clicks,signups:r.signups,bookings:r.bookings,orders:r.orders})).sort((a,z)=>z.bookings-a.bookings||z.visits-a.visits),
    byService:Object.entries(byService).map(([item,count])=>({item,count})).sort((a,z)=>z.count-a.count),
    byClickItem:Object.entries(clickItems).map(([item,count])=>({item,count})).sort((a,z)=>z.count-a.count),
    generatedAt:new Date().toISOString() };
}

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
      ref: cleanTrackRef(b.ref),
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
      ref: cleanTrackRef(b.ref),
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
    const st=pinState(clean(b.currentPin,40));
    if (clean(b.username,40)!=='Dolo45' || st==='wrong') return send(res,401,{error:'Wrong PIN. Please try again.'});
    if (st==='unconfigured') return send(res,503,{error:'Admin PIN not configured on the server yet.'});
    const np=clean(b.newPin,40); if(!/^\d{4,12}$/.test(np) || np===clean(b.currentPin,40)) return send(res,400,{error:'Choose a new PIN with 4 to 12 numbers, different from the starter PIN.'});
    if(!db) return send(res,503,{error:'Database not connected yet, so the new PIN cannot be saved.'});
    const salt=crypto.randomBytes(16).toString('hex'); adminPinHash={_id:'admin',salt,hash:hashPin(np,salt),pinVersion:starterPinVersion(),updatedAt:new Date().toISOString()};
    await db.collection('settings').updateOne({_id:'admin'},{$set:adminPinHash},{upsert:true});
    return send(res,200,{ok:true,message:'PIN saved. Use your new PIN from now on.'});
  }
  if (url.pathname === '/api/services' && req.method==='GET') return send(res,200,{services:publicServices(),settings:{headline:settings.headline,bio:settings.bio},paymentConfigured:!!process.env.PAYMENT_LINK});
  if (url.pathname === '/api/agent/chat' && req.method==='POST') { const b=await readBody(req); const msg=clean(b.message,500).toLowerCase(); const types=publicServices().map(t=>t.label+': '+(t.price!=null?'$'+t.price:'contact for pricing')).join(' • ');
    let reply='I am the Wali Jamal booking agent. Ask about booking the one-man show, Satchmo, workshops, residencies or appearances, or use the Booking tab.';
    if(/price|cost|how much|rate/.test(msg)) reply='Rates — '+types+'. Final pricing confirmed with Wesley / Wali.';
    else if(/book|show|workshop|residency|event|appearance/.test(msg)) reply='Use the Booking tab, pick a service, and send the form. Date, venue and price are confirmed by email.';
    else if(/pay|deposit/.test(msg)) reply=process.env.PAYMENT_LINK?('Payment link: '+process.env.PAYMENT_LINK):'Deposit amount and payment method are confirmed by email before any money moves.';
    return send(res,200,{reply}); }
  if (url.pathname === '/api/admin/settings' && req.method==='POST') { const b=await readBody(req); const st=pinState(clean(b.pin,40));
    if(clean(b.username,40)!=='Dolo45'||st==='wrong') return send(res,401,{error:'Wrong PIN. Please try again.'});
    if(st==='unconfigured') return send(res,503,{error:'Admin PIN not configured on the server yet.'});
    if(st==='starter') return send(res,403,{error:'Choose your own PIN first.',code:'PIN_CHANGE_REQUIRED',mustChangePin:true});
    if(b.action==='get') return send(res,200,{settings,services:publicServices()});
    if(b.headline!=null) settings.headline=clean(b.headline,200); if(b.bio!=null) settings.bio=clean(b.bio,2000);
    if(b.prices&&typeof b.prices==='object') for(const t of SERVICES){ if(b.prices[t.id]===null||b.prices[t.id]==='') delete settings.prices[t.id]; else if(b.prices[t.id]!=null) settings.prices[t.id]=Number(b.prices[t.id]); }
    if(db) await db.collection('settings').updateOne({_id:'main'},{$set:settings},{upsert:true});
    return send(res,200,{ok:true,settings,services:publicServices()}); }
  if (url.pathname === '/api/track' && req.method === 'POST') {
    const b = await readBody(req);
    const e = await recordTrack(b.type, b.ref, b.item, b.visitor);
    return send(res, 200, { ok: true, ref: e.ref, type: e.type });
  }

  if (url.pathname === '/api/admin/analytics' && req.method === 'POST') {
    const b = await readBody(req); const st=pinState(clean(b.pin,40));
    if (st==='unconfigured') return send(res, 503, { error: 'Admin PIN not configured on the server yet.' });
    if (clean(b.username, 40) !== 'Dolo45' || st==='wrong') return send(res, 401, { error: 'Wrong PIN. Please try again.' });
    if (st==='starter') return send(res,403,{error:'Choose your own PIN first.',code:'PIN_CHANGE_REQUIRED',mustChangePin:true});
    return send(res, 200, await analyticsPayload(req));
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
server._test={pinState,hashPin,setAdminPinHash:(v)=>{adminPinHash=v;}};
module.exports = server;
