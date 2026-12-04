// Effectiveness harness: real HTTP server, mocked Meta webhooks, DRY_RUN outbox. No network to Meta.
process.env.DRY_RUN='1'; process.env.APP_SECRET='testsecret'; process.env.VERIFY_TOKEN='vt'; process.env.ADMIN_PASSWORD='pw';
const os=require('os'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tch-')); process.env.DATA_DIR=dir;
const W=require('../src/wa'); const {Repo}=require('../src/store'); const JsonStore=require('../src/store/json');
const {createServer}=require('../src/server'); const {handle}=require('../src/flow');
const R=[]; const ok=(n,c,d='')=>{R.push({n,c:!!c,d});console.log((c?'PASS ':'FAIL ')+n+(d?'  — '+d:''));};
const mk=()=>new Repo(new JsonStore(path.join(dir,'store.json')),path.join(__dirname,'..','data'));
let repo=mk(),srv,port; const lat=[];
const start=()=>new Promise(r=>{srv=createServer(repo).listen(0,()=>{port=srv.address().port;r();});});
let mid=0;
function payload(from,msg,name='Test User'){return {entry:[{changes:[{value:{contacts:[{wa_id:from,profile:{name}}],messages:[{from,id:'wamid.'+(++mid),...msg}]}}]}]};}
const T=(t)=>({type:'text',text:{body:t}}), B=(id)=>({type:'interactive',interactive:{type:'button_reply',button_reply:{id,title:id}}});
async function post(body,sig=true){const raw=JSON.stringify(body);const h={'content-type':'application/json'};if(sig)h['x-hub-signature-256']='sha256='+crypto.createHmac('sha256','testsecret').update(raw).digest('hex');return fetch(`http://127.0.0.1:${port}/webhook`,{method:'POST',headers:h,body:raw});}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function say(from,msg,wait=true){const before=W.outbox.length;const t=Date.now();await post(payload(from,msg));if(!wait)return;for(let i=0;i<200&&W.outbox.filter(o=>o.to===from).length===W.outbox.slice(0,before).filter(o=>o.to===from).length;i++)await sleep(5);await sleep(15);lat.push(Date.now()-t);return W.outbox.slice(before).filter(o=>o.to===from);}
const ids=(ms)=>ms.flatMap(m=>m.interactive?(m.interactive.action.buttons||[]).map(b=>b.reply.id).concat((m.interactive.action.sections||[]).flatMap(s=>s.rows.map(r=>r.id))):[]);
const body=(ms)=>ms.map(m=>m.text?.body||m.interactive?.body?.text||m.image?.caption||'').join('\n');
async function book(p,city='city_Accra'){let o=await say(p,T('Hi'));await say(p,B('m_book'));await say(p,B('it_barrel'));await say(p,B('q_2'));await say(p,B('it_done'));await say(p,B(city));o=await say(p,B('ct_TC-OCT'));const d=ids(o)[0];if(!d)return{fail:body(o)};await say(p,B(d));o=await say(p,T('12 Main St, Laurel, MD 20707'));o=await say(p,B('cf_yes'));return{o,txt:body(o)};}
(async()=>{
 const T0=Date.now(); await start();
 // --- transport/security
 let r=await fetch(`http://127.0.0.1:${port}/webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=abc`);ok('Webhook verify handshake',r.status===200&&await r.text()==='abc');
 r=await fetch(`http://127.0.0.1:${port}/webhook?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=abc`);ok('Wrong verify token rejected',r.status===403);
 r=await post(payload('233241112222',T('Hi')),false);ok('Unsigned POST rejected (401)',r.status===401);
 r=await fetch(`http://127.0.0.1:${port}/webhook`,{method:'POST',headers:{'x-hub-signature-256':'sha256='+crypto.createHmac('sha256','testsecret').update('{bad').digest('hex')},body:'{bad'});await sleep(50);ok('Malformed JSON does not crash server',(await fetch(`http://127.0.0.1:${port}/health`)).status===200);
 r=await post({entry:[{changes:[{value:{statuses:[{id:'x',status:'read'}]}}]}]});ok('Delivery/read status webhook ignored',r.status===200);
 r=await fetch(`http://127.0.0.1:${port}/admin`);ok('Dashboard requires password',r.status===401);
 r=await fetch(`http://127.0.0.1:${port}/admin`,{headers:{authorization:'Basic '+Buffer.from('a:pw').toString('base64')}});ok('Dashboard loads with password',r.status===200);
 // --- happy path, US number
 let b=await book('13015550001');ok('Happy path booking (US +1)',/GH-\d{4}/.test(b.txt||''),b.fail||'');
 // Ghana number
 b=await book('233241234567','city_Kumasi');ok('Happy path booking (Ghana +233 sender)',/GH-\d{4}/.test(b.txt||''));
 // Nigeria/Kenya numbers
 b=await book('2348031234567','city_Other');ok('Booking from Nigeria +234 number with "Other town"',/GH-\d{4}/.test(b.txt||''));
 // dedupe
 const pl=payload('13015550002',T('Hi'));const n0=W.outbox.length;await post(pl);await post(pl);await sleep(80);ok('Duplicate Meta retry deduped',W.outbox.length-n0===1);
 // tracking
 const code=(await repo.db.all('bookings'))[0].code;let o=await say('13015550001',T('where is '+code.toLowerCase()));ok('Track by typed code (lowercase, in sentence)',body(o).includes(code));
 o=await say('13015550001',T('GH-0000'));ok('Unknown code handled',/could not find/i.test(body(o)));
 // invalid input
 o=await say('13015550003',T('asdfgh'));ok('New user gibberish → greeting/menu',ids(o).includes('m_book'));
 await say('13015550003',B('m_book'));await say('13015550003',B('it_barrel'));
 o=await say('13015550003',T('5'));ok('Typed quantity 5 accepted',/5 × Barrel/i.test(body(o)));
 await say('13015550003',B('ad_more'));await say('13015550003',B('it_large'));
 o=await say('13015550003',T('3 boxes'));ok('Typed "3 boxes" understood as qty',/3 ×/.test(body(o)),'got: '+body(o).slice(0,60));
 o=await say('13015550003',T('0'));ok('Qty "0" rejected gracefully',/did not understand|How many/i.test(body(o)));
 o=await say('13015550003',T('200'));ok('Qty "200" handled (prompt/handoff)',/how many|too many|call|did not understand/i.test(body(o)),'got: '+body(o).slice(0,60));
 // Twi/pidgin greeting
 o=await say('233200000001',T('Ete sen'));ok('Twi greeting "Ete sen" gets menu',ids(o).includes('m_book'));
 o=await say('233200000001',T('I want send barrel go Accra'));ok('Free-text intent ("send barrel") routed to booking',ids(o).some(i=>i.startsWith('it_')),'falls back to generic menu');
 // first message is a photo
 o=await say('13015550010',{type:'image',image:{id:'IMG1'}});ok('First-ever message = photo is captured as estimate',(await repo.db.all('photo_estimates')).some(p=>p.customer_phone==='13015550010'),'photo dropped, menu sent');
 // first message = location
 // unsupported interactive (nfm/flow reply) → parse crash?
 const n1=W.outbox.length;await post(payload('13015550011',{type:'interactive',interactive:{type:'nfm_reply',nfm_reply:{response_json:'{}'}}}));await post(payload('13015550011',T('Hi')));await sleep(80);
 ok('Unknown interactive type does not break later messages',W.outbox.length>n1);
 o=await say('13015550012',{type:'reaction',reaction:{emoji:'👍'}});ok('Emoji reaction does not trigger "Sorry I did not understand"',!/did not understand/i.test(body(o)||''),'reaction answered with error+menu');
 o=await say('13015550012',{type:'sticker',sticker:{id:'s'}});ok('Sticker handled politely',o&&o.length>0);
 // double confirm
 const p='13015550020';await book(p);const c1=(await repo.bookingsFor(p)).length;o=await say(p,B('cf_yes'));const c2=(await repo.bookingsFor(p)).length;
 ok('Re-tapping old Confirm does not create duplicate booking',c2===c1,`bookings ${c1}→${c2}`);
 // stale day button for container then confirm without address after restart
 // --- concurrency
 const N=40;const t1=Date.now();const res=await Promise.all(Array.from({length:N},(_,i)=>book('2335'+String(10000000+i))));const conc=Date.now()-t1;
 const okN=res.filter(x=>/GH-\d{4}/.test(x.txt||'')).length;ok(`Concurrent: ${N} users book simultaneously`,okN===N,`${okN}/${N} in ${conc}ms`);
 const all=await repo.db.all('bookings');ok('All booking codes unique',new Set(all.map(x=>x.code)).size===all.length,`${all.length} bookings`);
 const crossed=res.some((x,i)=>!x.txt?.includes('Pickup'));ok('No cross-talk between users',!crossed);
 // container fill
 const ct=(await repo.containers()).find(c=>c.id==='TC-OCT');ok('Container fill % updates',ct.pct>0,`${ct.used} barrel-eq, ${ct.pct}% of ${ct.capacity}`);
 // --- restart mid-flow
 const q='13015550030';await say(q,T('Hi'));await say(q,B('m_book'));await say(q,B('it_barrel'));await say(q,B('q_1'));await say(q,B('it_done'));await say(q,B('city_Accra'));o=await say(q,B('ct_TC-OCT'));const day=ids(o)[0];
 srv.close();repo=mk();await start();
 o=await say(q,B(day));ok('Restart: bookings persisted',(await repo.db.all('bookings')).length===all.length);
 ok('Restart mid-chat: progress survives',/address/i.test(body(o)),'got: '+body(o).slice(0,70));
 o=await say(q,T('12 Main St, Laurel MD 20707'));o=await say(q,B('cf_yes'));
 ok('Restart then tap Confirm: no silent failure',o&&o.length>0,o&&o.length?'':'no reply at all (TypeError in cf_yes)');
 // fresh session tapping old confirm
 o=await say('13015550031',B('cf_yes'));ok('Stale Confirm with no session gets a reply',o&&o.length>0,'no reply (crash: s.address undefined)');
 // --- latency
 lat.sort((a,b)=>a-b);const pc=x=>lat[Math.floor(lat.length*x)];
 const big=JSON.stringify(await repo.db.all('bookings')).length;
 console.log(`\nLATENCY n=${lat.length} p50=${pc(.5)}ms p95=${pc(.95)}ms max=${lat[lat.length-1]}ms (webhook→reply, local, incl. ~15ms harness wait)`);
 const outBytes=W.outbox.map(m=>JSON.stringify(m).length);console.log(`OUTBOUND msgs=${W.outbox.length} avg=${Math.round(outBytes.reduce((a,b)=>a+b,0)/outBytes.length)}B images=${W.outbox.filter(m=>m.type==='image').length}`);
 const imgs=fs.readdirSync(path.join(__dirname,'..','public','img')).map(f=>[f,fs.statSync(path.join(__dirname,'..','public','img',f)).size]);console.log('IMAGES',JSON.stringify(imgs));
 const pass=R.filter(x=>x.c).length;console.log(`\nTOTAL ${pass} pass / ${R.length-pass} fail in ${Date.now()-T0}ms`);
 fs.writeFileSync(path.join(__dirname,'results.json'),JSON.stringify({R,lat:{p50:pc(.5),p95:pc(.95),max:lat[lat.length-1]},conc},null,1));
 srv.close();process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
