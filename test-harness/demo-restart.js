process.env.DRY_RUN='1';const os=require('os'),fs=require('fs');
const {Repo}=require('../src/store');const J=require('../src/store/json');const {handle}=require('../src/flow');
const d=fs.mkdtempSync(os.tmpdir()+'/demo');const mk=()=>new Repo(new J(d+'/s.json'),__dirname+'/../data');let r=mk();
const P='13015550123';let last=[];
const show=ms=>{last=[];for(const m of ms){const i=m.interactive;console.log('  🤖',(m.text?.body||i?.body?.text||'[img '+(m.image?.caption||'')+']').split('\n').join('\n     '));if(i)(i.action.buttons?.map(b=>b.reply)||i.action.sections[0].rows).forEach(o=>{last.push(o.id);console.log('     ['+o.id+'] '+o.title)})}};
const say=async(x)=>{console.log('\n👤',x.id||x.text);show(await handle(r,{from:P,name:'Akosua Mensah',...x}))};const tap=id=>say({type:'button',id});
(async()=>{
console.log('=== Clean happy path: US number, 1 barrel to Accra');
await say({type:'text',text:'Hi'});await tap('m_book');await tap('it_barrel');await tap('q_1');await tap('it_done');await tap('city_Accra');await tap('ct_TC-OCT');const day=last[0];await tap(day);
await say({type:'text',text:'1234 Main St, Laurel, MD 20707'});await tap('cf_yes');
console.log('\n=== Re-tap old Confirm');await tap('cf_yes');
console.log('\n=== New booking, SERVER RESTART before Confirm');await tap('m_book');await tap('it_barrel');await tap('q_1');await tap('it_done');await tap('city_Accra');await tap('ct_TC-OCT');await tap(day);
r=mk();console.log('   ...restarted (sessions wiped)...');await say({type:'text',text:'1234 Main St, Laurel, MD 20707'});await tap('cf_yes');
const bs=await r.db.all('bookings');console.log('\nBOOKINGS:',bs.length,bs.map(b=>`${b.code} ${b.receiver_city} ${b.container_id} $${b.quoted_total}`).join('; '));
console.log('GHOST/$0 bookings:',bs.filter(b=>!b.container_id||!+b.quoted_total).length);})();
