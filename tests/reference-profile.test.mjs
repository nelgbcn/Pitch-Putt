import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const editorial=readFileSync(new URL('../public/club-editorial-v8.js',import.meta.url),'utf8');
const js=editorial+'\n'+[...html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(x=>x.trim()).join('\n');
const workerCode=readFileSync(new URL('../src/worker.js',import.meta.url),'utf8');

function frontendFixture(){
  const storage=new Map(),remote=new Map(),calls=[];
  let online=true;
  const elements={},el=id=>elements[id]??(elements[id]={innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},appendChild(){},querySelector(){return null}});
  const doc={getElementById:el,querySelector:el,querySelectorAll(){return[]},addEventListener(){},createElement(){return el('created')},body:el('body')};
  const win={addEventListener(){},scrollTo(){},location:{href:'http://localhost/'}};
  const ls={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const transport=async(id,path,body)=>{
    if(!online)throw Error('offline');
    assert.equal(path,'reference');
    calls.push({id,path,body});
    if(body===undefined)return {reference:remote.get(id)??null,saved:remote.has(id)};
    remote.set(id,body.reference);return {reference:body.reference,saved:true};
  };
  const make=()=>new Function('document','window','localStorage','sessionStorage','navigator','location','setTimeout','clearTimeout','setInterval','clearInterval','fetch','alert','confirm','console','transport',js+`
    render=()=>{};
    api=(path,body)=>transport(account?.id,path,body);
    return {
      login(u){switchScope(u);sessionVerified=!!u;},
      set(id){setReference(id)},
      sync(){return syncReference()},
      panel(){return referencePanel()},
      shortcut(){home();return main.innerHTML},
      read(){return referenceId},
      pending(){return scopeId?pendingReference(scopeId):null},
      setupRound(id,n){startCourseRound(id,n);renderRoundSetup();return {setup,html:main.innerHTML,round,history}},
      chooseRoundLength(n){changeRoundLength(n);renderRoundSetup();return {setup,html:main.innerHTML}},
      playPanel(id){return coursePlayPanel(courses.find(c=>c.id===id))},
      contact(id){return courseMoreInfo(courses.find(c=>c.id===id))+contactStrip(courses.find(c=>c.id===id))},
      holePlay(id,n){return roundHoleGuide(courses.find(c=>c.id===id),n-1)},
      holePlayRoute(id,n,route){const previous=round;try{round={tee:route};return roundHoleGuide(courses.find(c=>c.id===id),n-1)}finally{round=previous}},
      begin(){beginRound();return round},
      keepRound(r,h){round=r;history=h},
      allIds(){return courses.map(c=>c.id)},
      courseInfo(id){return {c:courses.find(c=>c.id===id),m:photo(courses.find(c=>c.id===id))}},
      course(id,route,n){const c=courses.find(x=>x.id===id);analysisRoute=route;guideHole=n-1;const m=photo(c);return {m,coverage:holeCoverage(c),html:auditHolePicker(c),map:officialMapPanel(c),credits:courseCreditsPanel(c),evidence:holeSourcesPanel(c,n,m.holeMaps?.[n-1],m.holeZones?.[n-1],m.holePhotos?.[n],localHoleNote(m,n))+mapSourcesPanel(c)+JSON.stringify(m)}},
    };
  `)(doc,win,ls,ls,{},win.location,()=>0,()=>{},()=>0,()=>{},async()=>({ok:false}),()=>{},()=>true,{log(){},error(){}},transport);
  return {make,storage,remote,calls,offline(v){online=!v}};
}
const nextTick=()=>new Promise(resolve=>setImmediate(resolve));
const A={id:'player-a',name:'Manel'},B={id:'player-b',name:'Marc'};

test('separate and editable reference courses, neutral defaults, existing values and guest preference survive reload',async()=>{
  const f=frontendFixture();let app=f.make();
  app.login(A);await app.sync();
  assert.equal(app.read(),null);
  assert.equal(f.remote.has(A.id),false);
  assert.match(app.panel(),/Cap camp de referència/);
  assert.match(app.shortcut(),/Tria el teu camp/);
  app.set('sant-cebria');await nextTick();
  assert.equal(f.remote.get(A.id),'sant-cebria');
  app.login(B);await app.sync();
  assert.equal(app.read(),null);
  app.set('gualta');await nextTick();
  assert.equal(f.remote.get(B.id),'gualta');
  assert.equal(f.remote.get(A.id),'sant-cebria');
  assert.match(app.shortcut(),/detail\('gualta'\)/);
  app=f.make();app.login(A);await app.sync();
  assert.equal(app.read(),'sant-cebria');
  app.login(B);await app.sync();assert.equal(app.read(),'gualta');
  app.set(null);await nextTick();
  assert.equal(f.remote.has(B.id),true);assert.equal(f.remote.get(B.id),null);
  f.storage.set('pitch:user:player-b:reference',JSON.stringify('gualta'));
  app=f.make();app.login(B);await app.sync();assert.equal(app.read(),null);
  app.login(A);await app.sync();assert.equal(app.read(),'sant-cebria');
  app.login(null);app.set('teia');assert.equal(app.read(),'teia');
  assert.equal(f.remote.get(A.id),'sant-cebria');assert.equal(f.remote.get(B.id),null);
  app=f.make();app.login(null);assert.equal(app.read(),'teia');
});
test('offline clearing is queued and wins over a prior server selection',async()=>{
  const f=frontendFixture();f.remote.set(A.id,'sant-cebria');
  let app=f.make();app.login(A);await app.sync();assert.equal(app.read(),'sant-cebria');
  f.offline(true);app.set(null);await nextTick();
  assert.equal(app.read(),null);assert.deepEqual(app.pending(),{has:true,value:null});
  assert.equal(f.remote.get(A.id),'sant-cebria');
  app=f.make();app.login(A);assert.equal(app.read(),null);
  f.offline(false);await app.sync();assert.equal(f.remote.get(A.id),null);
  assert.deepEqual(app.pending(),{has:false,value:null});
});
test('legacy saved local reference migrates only for its own account',async()=>{
  const f=frontendFixture();f.storage.set('pitch:user:player-a:reference',JSON.stringify('teia'));
  const app=f.make();app.login(A);await app.sync();assert.equal(f.remote.get(A.id),'teia');
  app.login(B);await app.sync();assert.equal(app.read(),null);assert.equal(f.remote.has(B.id),false);
});

test('worker API scopes reads and writes to authenticated user and preserves explicit clear',async()=>{
  class Resp{constructor(body,o={}){this.body=body;this.status=o.status??200;this.headers=o.headers||{}}async json(){return JSON.parse(this.body)}}
  const prefs=new Map(),calls=[];
  const tokenA='61'.repeat(64),tokenB='62'.repeat(64);
  const fakeCrypto={subtle:{digest:async(_,x)=>x}};
  const db={prepare(q){return {bind(...args){calls.push([q,args]);return {
    first:async()=>{
      if(q.includes('pp_sessions s JOIN pp_users'))return args[0]===tokenA?A:args[0]===tokenB?B:null;
      if(q.includes('SELECT reference_id'))return prefs.has(args[0])?{reference_id:prefs.get(args[0])}:null;
      throw Error('unexpected select: '+q);
    },
    run:async()=>{if(q.includes('INSERT INTO pp_preferences')){prefs.set(args[0],args[1]);return {success:true}}throw Error('unexpected mutation: '+q)}
  }}}},batch:async()=>[]};
  const worker=new Function('Response','URL','TextEncoder','crypto','console',workerCode.replace('export default','return'))(Resp,URL,TextEncoder,fakeCrypto,{error(){}});
  async function req(user,method,body){let headers=new Headers({Origin:'https://example.test'});if(user)headers.set('Cookie','pp_session='+(user==='A'?'a':'b').repeat(64));return worker.fetch({url:'https://example.test/api/reference',method,headers,text:async()=>JSON.stringify(body)},{DB:db})}
  assert.deepEqual(await (await req('A','GET')).json(),{reference:null,saved:false});
  assert.deepEqual(await (await req('B','GET')).json(),{reference:null,saved:false});
  assert.equal((await req('A','POST',{reference:'sant-cebria',user_id:B.id})).status,200);
  assert.equal(prefs.get(A.id),'sant-cebria');assert.equal(prefs.has(B.id),false);
  assert.equal((await req('B','POST',{reference:'gualta'})).status,200);
  assert.equal((await (await req('A','GET')).json()).reference,'sant-cebria');
  assert.equal((await (await req('B','GET')).json()).reference,'gualta');
  assert.equal((await req('B','POST',{reference:null})).status,200);
  assert.equal(prefs.get(B.id),'');
  assert.deepEqual(await (await req('B','GET')).json(),{reference:null,saved:true});
  assert.equal((await (await req('A','GET')).json()).reference,'sant-cebria');
  assert.equal((await req('B','POST',{reference:'<>'})).status,400);
  assert.equal((await req(null,'GET')).status,401);
  assert.equal(calls.filter(([q])=>q.includes('INSERT INTO pp_preferences')).length,3);
  assert.equal(calls.some(([q])=>/\b(?:INSERT|UPDATE|DELETE)\b.*pp_cards/.test(q)),false);
});


test('Badalona official paired green photos and exact lengths do not count as individual maps',()=>{
 const app=frontendFixture().make();
 const a=app.course('badalona','ACPP',14);
 assert.equal(a.m.meters.reduce((s,n)=>s+n,0),1309);
 assert.equal(a.m.eppaMeters.reduce((s,n)=>s+n,0),1168);
 assert.equal(a.m.greenMeters.reduce((s,n)=>s+n,0),1309);
 assert.equal(a.coverage.maps,0); assert.equal(a.coverage.photos,18); assert.equal(a.coverage.distances,18);
 assert.equal(new Set(Object.values(a.m.holePhotos)).size,9);
 for(let n=1;n<=9;n++) {assert.equal(a.m.holePhotos[n],a.m.holePhotos[n+9]);const path=a.m.holePhotos[n]; assert.ok(readFileSync(new URL('../public'+path,import.meta.url)).length>10000);}
 assert.match(a.evidence,/Foto oficial de la parella de tees 5\/14/);assert.match(a.evidence,/no és un plànol/);assert.match(a.html,/Green compartit/);
 assert.doesNotMatch(a.html,/Índex no documentat/);
 const b=app.course('badalona','EPPA',7);assert.match(b.html,/Forat 7 · Par 3<\/h3><strong>52 m/);
});

test('OSM maps show only mapped tee positions and separate Can Mascaró historical card',()=>{
 const app=frontendFixture().make();
 for(const id of ['canal-olimpic','valles','can-rafel']){
  const a=app.course(id,'ACPP',3);assert.equal(a.coverage.maps,9);assert.equal(a.m.holeMaps.length,9);assert.match(a.m.holeMapNote,/ODbL/);assert.match(a.html,/Plànol individual del forat 3/);
  assert.doesNotMatch(app.course(id,'ACPP',10).html,/Plànol individual del forat 10/);
 }
 const a=app.course('can-mascaro','ACPP',1);assert.equal(a.coverage.distances,0);assert.equal(a.coverage.maps,0);assert.equal(a.m.additionalLayouts.length,18);assert.equal(a.m.layoutSeparate,true);assert.match(a.credits,/Targeta històrica/);assert.match(a.html,/Distància pendent/);assert.equal(a.m.historicMeters.length,18);
});


test('Can Pascual plans are historical reference only and current aerial is not a numbered gameplay map',()=>{
 const a=frontendFixture().make().course('can-pascual','ACPP',1);
 assert.equal(a.coverage.maps,0); assert.equal(a.coverage.distances,0);
 assert.equal(a.m.layoutSeparate,true); assert.equal(a.m.layoutType,'aerial');
 assert.equal(a.m.additionalLayouts.length,10); assert.match(a.map,/Vista aèria actual · sense numeració/);
 assert.match(a.map,/Plànols del projecte de 2009 · històrics/); assert.match(a.credits,/Document històric RPUC/);assert.ok(a.credits.includes(a.m.additionalLayoutsSource.replaceAll('&','&amp;')));
 assert.doesNotMatch(a.html,/Plànol individual del forat 1/);
 for(const v of a.m.additionalLayouts) assert.ok(readFileSync(new URL('../public'+v.url,import.meta.url)).length>10000);
});

test('Can Mascaró 2014 project is shown with historical card but never as gameplay geometry',()=>{
 const a=frontendFixture().make().course('can-mascaro','ACPP',1);
 assert.equal(a.coverage.maps,0); assert.equal(a.coverage.distances,0);
 assert.match(a.credits,/Projecte original de 2014 · històric/);
 assert.match(a.credits,/Document original/);
 assert.equal(a.m.additionalLayouts.length,18);
 assert.ok(readFileSync(new URL('../public'+a.m.historicProject,import.meta.url)).length>10000);
});

test('Mas Tapiolas 18 distinct mapped visuals and published distances, uncertainty explicit',()=>{
 const app=frontendFixture().make();
 const a=app.course('mas-tapiolas','ACPP',1);
 assert.equal(a.coverage.maps,18); assert.equal(a.coverage.distances,18); assert.equal(a.coverage.notes,18);
 assert.equal(new Set(a.m.holeMaps).size,18);assert.equal(a.m.meters.reduce((s,n)=>s+n,0),1294);
 assert.match(a.m.holeMapNote,/RPUC/); assert.match(a.evidence,/Traçats 13 i 17 amb menor precisió/);
 for(let i=1;i<=18;i++){ const b=app.course('mas-tapiolas','ACPP',i);assert.match(b.html,new RegExp('Plànol individual del forat '+i+'["]')); assert.ok(readFileSync(new URL('../public'+b.m.holeMaps[i-1],import.meta.url)).length>10000); }
 assert.match(app.course('mas-tapiolas','ACPP',17).html,/75 m/);assert.match(app.course('mas-tapiolas','ACPP',17).evidence,/discrepància geomètrica de 6 m/);
 assert.equal(a.m.eppaMeters,undefined);assert.ok(!a.m.handicap);
});

test('El Vendrell: 18 documented green zones, three verified cards, no invented exact tees',()=>{
 const app=frontendFixture().make(),a=app.course('vendrell','ACPP',9);
 assert.equal(a.m.meters.reduce((s,n)=>s+n,0),1600);
 assert.equal(a.m.eppaMeters.reduce((s,n)=>s+n,0),1198);
 assert.equal(a.m.blauMeters.reduce((s,n)=>s+n,0),1315);
 assert.equal(a.m.eppaHandicap[10],12);assert.equal(a.m.eppaHandicap[14],11);
 for(const key of ['handicap','eppaHandicap','blauHandicap'])assert.deepEqual([...a.m[key]].sort((x,y)=>x-y),Array.from({length:18},(_,i)=>i+1));
 assert.equal(a.coverage.maps,0);assert.equal(a.coverage.zones,18);assert.equal(a.coverage.complete,0);assert.equal(a.coverage.notes,18);
 assert.match(a.html,/Forat 9 · Par 3<\/h3><strong>98 m/);
 assert.match(a.evidence,/82 m a la targeta/);
 assert.match(a.evidence,/sortida actual no està certificada/);
 assert.match(a.html,/video controls playsinline muted preload="metadata"/);
 assert.match(a.map,/Vistes de zona per forat/);
 assert.match(a.evidence,/Font de la numeració/);
 for(let i=1;i<=18;i++){
  const path=a.m.holeZones[i-1];const svg=readFileSync(new URL('../public'+path,import.meta.url),'utf8');
  assert.match(svg,/Green identificat · sortida actual no certificada/);
  assert.match(svg,/Ortofoto territorial ICGC 2025/);
  assert.match(app.course('vendrell','BLAU',i).html,new RegExp('Forat '+i+' · Par 3</h3><strong>'+a.m.blauMeters[i-1]+' m'));
 }
 assert.match(app.course('vendrell','EPPA',11).html,/Índex 12/);
 assert.match(app.course('vendrell','ACPP',12).html,/Forat 12 · Par 3<\/h3><strong>70 m/);
 assert.match(app.course('vendrell','ACPP',12).evidence,/posició nova de tee no està verificada/);
});

test('Blau route preserved only for El Vendrell in synchronized/linked scorecard canonicalizer',()=>{
 const workerFn=new Function(workerCode.slice(0,workerCode.indexOf('export default'))+';return canonical;')();
 const base={id:'round-id',course:'vendrell',tee:'BLAU',date:'2026-12-25T10:00:00Z',finished:'2026-12-25T11:00:00Z',players:[{name:'Guest',scores:Array(18).fill(3),putts:Array(18).fill(1)}]};
 assert.equal(workerFn(base,{id:'user-test',name:'Guest'}).tee,'BLAU');
 assert.equal(workerFn({...base,course:'gualta'},{id:'user-test',name:'Guest'}).tee,undefined);
 assert.equal(workerFn({...base,course:'gualta',tee:'EPPA'},{id:'user-test',name:'Guest'}).tee,'EPPA');
});

test('Cambrils 18-hole booking default is independent from nine physical greens',()=>{
  const f=frontendFixture(),app=f.make();
  const {c,m}=app.courseInfo('cambrils');assert.equal(c.holes,9);
  assert.equal(m.meters.length,18);assert.equal(m.meters.reduce((a,b)=>a+b),1275);
  assert.equal(m.meters.slice(0,9).reduce((a,b)=>a+b),595);assert.equal(m.meters[3],41);assert.equal(m.range,'41–111 m');
  assert.match(app.playPanel('cambrils'),/9 greens · 18 sortides/);
  const oldDraft={id:'old-draft',course:'cambrils',scores:Array(9).fill(null)},oldHistory=[{id:'old-round',scores:[3,3,3,3,3,3,3,3,3]}];
  app.keepRound(oldDraft,oldHistory);
  const opened=app.setupRound('cambrils');
  assert.equal(opened.setup.n,18);assert.equal(opened.round,oldDraft);assert.equal(opened.history,oldHistory);
  assert.match(opened.html,/9 forats · registre parcial/);assert.match(opened.html,/no una volta que ofereixi el club/);
  assert.equal(app.chooseRoundLength(9).setup.n,9);
  assert.equal(app.setupRound('cambrils').setup.n,18);
  assert.equal(app.setupRound('cambrils',9).setup.n,9);
  assert.equal(app.setupRound('canal-olimpic').setup.n,9);
  assert.equal(app.setupRound('gualta').setup.n,18);
});

test('Costa Daurada two authentic photos on all eighteen holes without inflating map coverage',()=>{
  const app=frontendFixture().make();const urls=[];
  for(let n=1;n<=18;n++){
    const {m,coverage,html,evidence,credits}=app.course('costa-daurada','ACPP',n);
    assert.equal(coverage.photos,18);assert.equal(coverage.maps,0);assert.equal(coverage.crops,0);
    const p=m.holePhotos[n],q=m.holePhotoAlternates[n];urls.push(p,q);
    assert.ok(html.includes(p)&&html.includes(q));assert.match(evidence,/Dues fotografies del club · no són un plànol/);
    const play=app.holePlay('costa-daurada',n);assert.ok(play.includes(p)&&play.includes(q));assert.match(evidence,/Font: Golf Costa Daurada/);
  }
  assert.equal(new Set(urls).size,36);
});

test('Lloret 18 realistic individually numbered routes and verified club data',()=>{
 const app=frontendFixture().make();const {m}=app.courseInfo('lloret');
 assert.equal(m.phone,'+34609132133');
 assert.equal(m.contactSource,'https://www.golflloret.com/golf-lloret/contacte/');
 assert.match(app.contact('lloret'),/tel:\+34609132133/);
 assert.ok(!html.includes('pitchandputtlloret.com'));
 assert.equal(m.meters.reduce((a,b)=>a+b),1439);assert.equal(m.eppaMeters.reduce((a,b)=>a+b),1200);
 assert.equal(m.layoutType,'ortho');assert.equal(m.holeCropBoxes,null);assert.equal(m.holeZones.length,0);
 assert.equal(new Set(m.holeMaps).size,18);assert.equal(m.holeNotes.length,18);
 for(let n=1;n<=18;n++){
 const {coverage,html:guide,map,credits}=app.course('lloret','ACPP',n);
 assert.equal(coverage.maps,18);assert.equal(coverage.crops,0);assert.equal(coverage.notes,18);
 const url=m.holeMaps[n-1].replace('/maps/','/map-view/');
 assert.ok(guide.includes(url));assert.ok(app.holePlay('lloret',n).includes(url));
 assert.ok(!guide.includes('specific-crop-frame'));assert.ok(!app.holePlay('lloret',n).includes('specific-crop-frame'));
 assert.ok(guide.includes(m.holeNotes[n-1]));assert.ok(app.holePlay('lloret',n).includes(m.holeNotes[n-1]));
 assert.match(credits,/CC BY 4.0/);assert.match(credits,/morris.golf/);
 assert.ok(readFileSync(new URL('../public'+m.holeMaps[n-1],import.meta.url)).length>10000);
 }
});


test('Mas Nou: nine physical holes, two legitimate rounds, official card and eight shared photographs',()=>{
 const app=frontendFixture().make();const {c,m}=app.courseInfo('mas-nou');
 assert.equal(c.holes,9);assert.equal(m.meters.slice(0,9).reduce((a,b)=>a+b),825);assert.equal(m.meters.slice(9).reduce((a,b)=>a+b),763);
 assert.deepEqual(m.meters.slice(0,9).flatMap((a,i)=>a===m.meters[i+9]?[]:[i+1]),[5,7,8]);
 assert.equal(app.setupRound('mas-nou').setup.n,9);assert.equal(app.chooseRoundLength(18).setup.n,18);assert.equal(app.setupRound('mas-nou',18).setup.n,18);
 assert.doesNotMatch(app.setupRound('mas-nou').html,/registre parcial/);assert.equal(app.setupRound('cambrils').setup.n,18);
 const draft={id:'prior',course:'mas-nou',scores:Array(18).fill(null)},history=[{id:'historic',course:'mas-nou',scores:Array(18).fill(3)}];
 app.keepRound(draft,history);const opened=app.setupRound('mas-nou');assert.equal(opened.round,draft);assert.equal(opened.history,history);
 for(let n=1;n<=18;n++){
  const {coverage,html, map,evidence,credits}=app.course('mas-nou','ACPP',n);
  assert.equal(coverage.distances,18);assert.equal(coverage.notes,18);assert.equal(coverage.crops,0);assert.equal(coverage.zones,18);assert.equal(coverage.maps,0);assert.equal(coverage.photos,16);
  assert.match(evidence,/9 forats físics/);assert.match(credits,/Scorecard-Pitch-and-Putt\.pdf/);assert.match(evidence,/no mostra les alternatives dels forats físics 5, 7 i 8/);
  const play=app.holePlay('mas-nou',n);assert.doesNotMatch(play,/posició de les sortides alternatives no verificada/);
  assert.equal(!!m.holePhotos[n],![7,16].includes(n));
  if(m.holePhotos[n]){assert.match(evidence,/Foto oficial del forat físic compartit/);assert.match(play,/Vista de zona/);}
 }
 assert.equal(new Set(Object.values(m.holePhotos)).size,8);
});


test('Roc 3 newly realistic partial zones preserve original 18 club diagrams and current data',()=>{
 const app=frontendFixture().make();const {m,c}=app.courseInfo('roc3');
 assert.equal(c.holes,18);assert.equal(m.layout,'/maps/roc3-2025-general.svg');assert.equal(m.numberingSource,'https://www.roc3.es/#recorregut');
 assert.ok(m.additionalLayouts.some(x=>x.url==='https://www.roc3.es/img/holesplanG.jpg'));
 assert.equal(m.meters.reduce((a,b)=>a+b),1491);assert.equal(m.eppaMeters.reduce((a,b)=>a+b),1154);
 assert.equal(m.meters[0],101);assert.equal(m.handicap[0],8);assert.equal(m.eppaMeters[0],62);
 assert.equal(app.setupRound('roc3').setup.n,18);assert.equal(m.archivedHoleMaps.length,18);
 for(let n=1;n<=18;n++){
 const a=app.course('roc3','ACPP',n);assert.equal(a.coverage.maps,0);assert.equal(a.coverage.zones,18);assert.equal(a.coverage.distances,18);
 const original='https://www.roc3.es/data1/images/hoyo'+n+'.jpg';
 assert.equal(m.archivedHoleMaps[n-1],original);assert.ok(a.credits.includes(original));
 assert.ok(!a.html.includes(original));assert.ok(!app.holePlay('roc3',n).includes(original));
 if(m.holeZones[n-1])assert.ok(a.html.includes(m.holeZones[n-1].replace('/maps/','/map-view/')));
 }
});

test('all course hole guides and round cards are free of public debug panels, with credits in Club',()=>{
 const app=frontendFixture().make();let n=0;
 for(const id of app.allIds()){
  const info=app.courseInfo(id);
  for(let i=1;i<=Math.max(18,info.m.meters?.length||0);i++){
   const {html,map,credits}=app.course(id,'ACPP',i);
   const play=app.holePlay(id,i);
   for(const view of [html,play,map])assert.doesNotMatch(view,/Documentació del recorregut|Plànols individuals assignats|Fotos individuals assignades|recompte del contingut|<summary>Fonts|<summary>Fonts ·/);
   assert.match(credits,/Crèdits dels mapes i fotografies/);
   if(id==='sant-cebria')assert.match(credits,/CC BY 4.0/);
   n++;
  }
 }
 assert.ok(n>=36*18);
});
test('six additional realistic course visuals retain accurate distinction between route and zone',()=>{
 const app=frontendFixture().make();
 const counts={'hcp1':[8,10],'gualta':[16,2],'montseny':[17,1],'mas-gurumbau':[8,10],'mas-torrellas':[10,8],'can-cuyas':[0,18]};
 for(const [id,[maps,zones]] of Object.entries(counts)){
 const a=app.course(id,'ACPP',1);assert.equal(a.coverage.maps,maps,id);assert.equal(a.coverage.zones,zones,id);assert.equal(a.coverage.crops,0,id);assert.equal(maps+zones,18);assert.equal(a.m.meters.length,18);
 for(let n=1;n<=18;n++){
 const b=app.course(id,'ACPP',n);const raw=b.m.holeMaps[n-1]||b.m.holeZones[n-1];assert.ok(raw,id+':'+n);const url=raw.replace('/maps/','/map-view/');
 assert.ok(b.html.includes(url),id+':'+n);assert.ok(app.holePlay(id,n).includes(url),id+':'+n);
 assert.ok(!b.html.includes('specific-crop-frame'));assert.ok(!app.holePlay(id,n).includes('specific-crop-frame'));
 assert.ok(readFileSync(new URL('../public'+raw,import.meta.url)).length>10000);
 }
 }
});
test('aerial-only course overviews are not advertised as individual maps',()=>{
 const app=frontendFixture().make();for(const id of ['bellpuig','cambrils','franciac','oller-del-mas','platja-daro','teia']){
 const a=app.course(id,'ACPP',1);assert.equal(a.m.layoutType,'aerial');assert.equal(a.m.layoutSeparate,true);assert.match(a.map,/Vista aèria actual · sense numeració/);assert.ok(a.map.includes(a.m.layout.replace('/maps/','/map-view/')));assert.ok(!a.html.includes(a.m.layout));assert.ok(!app.holePlay(id,1).includes(a.m.layout));
 }
});
test('Castelló and Tennis Mora show clean realistic zones; Vallès and Can Rafel preserve existing routes and show alternate zones',()=>{
 const app=frontendFixture().make();
 for(const [id,maps,zones] of [['castello',0,18],['tennis-mora',0,18],['valles',9,9],['can-rafel',9,9]]){
  const a=app.course(id,'ACPP',1);assert.equal(a.coverage.maps,maps,id);assert.equal(a.coverage.zones,zones,id);assert.equal(a.coverage.crops,0,id);assert.equal(a.coverage.distances,18,id);
  for(let n=1;n<=18;n++){
   const b=app.course(id,'ACPP',n);const raw=b.m.holeMaps[n-1]||b.m.holeZones[n-1];assert.ok(raw,id+':'+n);const url=raw.replace('/maps/','/map-view/');
   assert.ok(b.html.includes(url),id+':'+n);assert.ok(app.holePlay(id,n).includes(url),id+':'+n);assert.ok(!b.html.includes('specific-crop-frame'));
  }
 }
 const bad=app.course('badalona','ACPP',1);assert.equal(bad.m.layoutType,'aerial');assert.equal(bad.coverage.photos,18);assert.equal(bad.coverage.maps,0);
});

test('Peralada, Portal del Roc, Vallromanes and Roc3 use realistic routes/zones while retaining original club diagrams',()=>{
 const app=frontendFixture().make();
 for(const [id,maps,zones] of [['peralada',0,18],['portal-del-roc',2,15],['vallromanes',0,15],['roc3',0,18]]){
 const a=app.course(id,'ACPP',1);assert.equal(a.coverage.maps,maps,id);assert.equal(a.coverage.zones,zones,id);assert.equal(a.coverage.crops,0,id);assert.equal(a.coverage.distances,18,id);
 assert.equal(a.m.archivedHoleMaps.filter(Boolean).length,18);assert.match(a.credits,/Plànols del club:/);
 for(let n=1;n<=18;n++){
 const b=app.course(id,'ACPP',n);const raw=b.m.holeMaps[n-1]||b.m.holeZones[n-1];
 if(raw){const url=raw.replace('/maps/','/map-view/');assert.ok(b.html.includes(url),id+':'+n);assert.ok(app.holePlay(id,n).includes(url),id+':'+n);assert.ok(readFileSync(new URL('../public'+raw,import.meta.url)).length>10000);}
 else assert.match(b.html,/Plànol del forat no disponible/);
 }
 }
 const costa=app.course('costa-daurada','ACPP',1);assert.equal(costa.m.layoutType,'aerial');assert.equal(costa.coverage.photos,18);assert.equal(costa.coverage.maps,0);
});

test('HCP1 official card ACPP and EPPA totals; #10 is 62 m, alternate tee location never fabricated',()=>{
 const app=frontendFixture().make();const m=app.courseInfo('hcp1').m;
 assert.equal(m.meters.reduce((a,b)=>a+b,0),1465);assert.equal(m.eppaMeters.reduce((a,b)=>a+b,0),1199);
 assert.equal(m.meters[9],62);assert.equal(m.eppaMeters[9],62);assert.equal(m.eppaHandicap.length,18);
 for(let n=1;n<=18;n++){
 const a=app.course('hcp1','ACPP',n),b=app.course('hcp1','EPPA',n);
 assert.equal(a.coverage.maps,8);assert.equal(a.coverage.zones,10);
 assert.match(a.html,new RegExp('Forat '+n+' · Par 3</h3><strong>'+m.meters[n-1]+' m'));
 assert.match(b.html,new RegExp('Forat '+n+' · Par 3</h3><strong>'+m.eppaMeters[n-1]+' m'));
 }
});
test('Mas Nou and La Garriga actual aerial zones, no inferred unresolved route',()=>{
 const app=frontendFixture().make();for(const [id,zones] of [['mas-nou',18],['la-garriga',13]]){
 const a=app.course(id,'ACPP',1);
 assert.equal(a.coverage.zones,zones,id);assert.equal(a.coverage.maps,0,id);assert.equal(a.coverage.crops,0,id);
 for(let n=1;n<=18;n++){const b=app.course(id,'ACPP',n),raw=b.m.holeZones[n-1];if(raw){const url=raw.replace('/maps/','/map-view/');assert.ok(b.html.includes(url));assert.ok(app.holePlay(id,n).includes(url));}else assert.match(b.html,/Plànol del forat no disponible/);}
 }
});
test('Mas Pagès 15 identifiable greens on shared red P&P course; three obscured greens remain unclaimed',()=>{
 const app=frontendFixture().make();const a=app.course('mas-pages','ACPP',1);
 assert.equal(a.coverage.maps,0);assert.equal(a.coverage.zones,15);assert.equal(a.coverage.distances,18);
 assert.equal(a.m.archivedHoleMaps.filter(Boolean).length,18);
 for(let n=1;n<=18;n++){
 const b=app.course('mas-pages','ACPP',n);const raw=b.m.holeZones[n-1];
 if([4,5,6].includes(n)){assert.equal(raw,null);assert.match(b.html,/Plànol del forat no disponible/);}
 else{assert.ok(raw);const url=raw.replace('/maps/','/map-view/');assert.ok(b.html.includes(url));assert.ok(app.holePlay('mas-pages',n).includes(url));}
 }
});
test('Can Cuyàs visible green observations cover 18 shared positions without claiming an alternate tee',()=>{
 const app=frontendFixture().make();const m=app.courseInfo('can-cuyas').m;assert.equal(m.holeNotes.length,18);
 for(let n=1;n<=9;n++){assert.equal(m.holeNotes[n-1],m.holeNotes[n+8]);assert.ok(app.course('can-cuyas','ACPP',n).html.includes(m.holeNotes[n-1]));assert.ok(app.holePlay('can-cuyas',n+9).includes(m.holeNotes[n-1]));}
});


test('alternate tee selections share the same route-aware guide and scoring images, never a false tee',()=>{
 const app=frontendFixture().make();
 const select=(view)=>view.match(/<img[^>]+src="([^"]+\?view=(?:terrain|frame))"/)?.[1];
 let count=0;
 for(const id of app.allIds()){
  const {m}=app.courseInfo(id);
  for(const [route,meters] of [['EPPA',m.eppaMeters],['BLAU',m.blauMeters]]){
   if(!meters)continue;
   for(let i=0;i<meters.length;i++){
    const main=m.holeMaps?.[i],zone=m.holeZones?.[i],raw=main||zone;
    if(!raw)continue;
    const guide=app.course(id,route,i+1),play=app.holePlayRoute(id,i+1,route),url=select(guide.html);
    const shared=id==='hcp1'&&[1,2,5,7,8,9,10,13].includes(i+1)&&main;
    assert.equal(url,raw.replace('/maps/','/map-view/')+'?view='+(zone||shared?'frame':'terrain'),id+':'+route+':'+(i+1));
    assert.equal(select(play),url);
    assert.ok(guide.map.includes(url));
    assert.ok(guide.html.includes('>'+meters[i]+' m</strong>'));
    assert.ok(play.includes(meters[i]+' m'));
    if(!shared){assert.match(guide.html,/Vista de zona/);assert.match(play,/Vista de zona/);}
    count++;
   }
  }
 }
 assert.ok(count>=180,count);
 for(const [n,meters] of [[3,57],[17,60],[18,73]]){
  const main=app.course('hcp1','ACPP',n).html,alt=app.course('hcp1','EPPA',n).html;
  assert.ok(main.includes('/map-view/hcp1-2025-forat-'+String(n).padStart(2,'0')+'.svg"'));
  assert.ok(alt.includes('>'+meters+' m</strong>'));
  assert.match(alt,/\?view=terrain/);
 }
});

test('alternate view preserves the actual aerial pixels and only verified annotations',()=>{
 const app=frontendFixture().make();
 const render=new Function(workerCode.slice(0,workerCode.indexOf('export default'))+';return routeMapSvg;')();
 let count=0;
 for(const id of app.allIds()){
  const {m}=app.courseInfo(id);if(!m.eppaMeters&&!m.blauMeters)continue;
  for(let i=0;i<m.meters.length;i++){
   const main=m.holeMaps?.[i],zone=m.holeZones?.[i],raw=main||zone;if(!raw)continue;
   const source=readFileSync(new URL('../public'+raw,import.meta.url),'utf8');
   const image=source.match(/<image\b[^>]*\/>/)?.[0];
   assert.ok(image,raw);
   const terrain=render(source,raw,'terrain'),frame=render(source,raw,'frame');
   const shared=id==='hcp1'&&[1,2,5,7,8,9,10,13].includes(i+1)&&main;
   for(const v of zone||shared?[terrain,frame]:[terrain]){
    assert.ok(v?.includes(image),raw);
    assert.ok(!/RECORREGUT PRINCIPAL|<text[^>]*>[^<]*?(?:ACPP|EPPA|HCP|ICGC)/.test(v),raw+' '+v.match(/RECORREGUT PRINCIPAL|<text[^>]*>[^<]*?(?:ACPP|EPPA|HCP|ICGC)/)?.[0]);
    assert.match(v,/CC BY 4.0/);
   }
   assert.doesNotMatch(terrain,/<(?:path|line|polygon)\b|SORTIDA/i);
   assert.ok((terrain.match(/<circle\b/g)||[]).length<=1);
   if(main)assert.match(terrain,/>GREEN<\/text>/,raw);
   if(zone)assert.match(frame,/GREEN/i,raw);
   count++;
  }
 }
 assert.ok(count>=170,count);
 assert.equal(render('<svg/>','/maps/invalid.svg','terrain'),null);
});
