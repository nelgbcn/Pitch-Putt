import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('function geo(force=false)'),html.indexOf('\nfunction nearbyCourses()'));
function fixture(){
  let handlers,timer,watchCleared=0,updates=0;
  const navigator={geolocation:{watchPosition(success,fail,options){handlers={success,fail,options};return 101},clearWatch(id){assert.equal(id,101);watchCleared++}}};
  const api=new Function('navigator','setTimeout','clearTimeout','onRender',`
    let geoPending=false,geoState='idle',pos=null,geoAccuracy=null,geoUpdated=0,geoMessage='',geoRequest=0;
    function refreshGeoUI(){onRender()}
    ${code}
    return {geo,read(){return {geoPending,geoState,pos,geoAccuracy,geoUpdated,geoMessage,text:locationText()}}}
  `)(navigator,fn=>{timer=fn;return 1},()=>{},()=>updates++);
  const send=(latitude,longitude,accuracy,timestamp=Date.now())=>handlers.success({coords:{latitude,longitude,accuracy},timestamp});
  return {api,send,fail:code=>handlers.fail({code}),timeout:()=>timer(),get options(){return handlers.options},get stop(){return watchCleared},get updates(){return updates}};
}
test('uses a fresh high-accuracy fix and accepts a precise result after coarse result',()=>{
  const f=fixture();f.api.geo(true);
  assert.deepEqual(f.options,{enableHighAccuracy:true,timeout:20000,maximumAge:0});
  f.send(42.4,1.9,5000);assert.equal(f.api.read().geoPending,true);assert.equal(f.api.read().pos,null);
  f.send(42.4316,1.9280,15);assert.deepEqual(f.api.read().pos,{lat:42.4316,lon:1.9280});
  assert.equal(f.api.read().geoState,'ready');assert.match(f.api.read().text,/15 m/);
  assert.equal(f.stop,1);f.send(41.5,2.6,15);assert.equal(f.api.read().pos.lat,42.4316);
});
test('coarse, stale and invalid fixes do not fabricate distances',()=>{
  const f=fixture();f.api.geo();
  f.send(42.4,1.9,15,Date.now()-120000);f.send(NaN,1.9,15);f.send(42.4,1.9,5000);
  assert.equal(f.api.read().pos,null);
  f.timeout();assert.equal(f.api.read().geoState,'imprecise');assert.match(f.api.read().text,/5.0 km/);assert.equal(f.stop,1);
});
test('manual refresh clears old location; a denial stays neutral',()=>{
  const f=fixture();f.api.geo();f.send(41.591,2.581,15);assert.equal(f.api.read().geoState,'ready');
  f.api.geo(true);assert.equal(f.api.read().pos,null);f.fail(1);
  assert.equal(f.api.read().geoState,'denied');assert.equal(f.api.read().pos,null);assert.match(f.api.read().text,/no autoritzada/);
  assert.equal(f.stop,2);
});
test('a failed location without a usable fix is clearly displayed',()=>{
  const f=fixture();f.api.geo();f.timeout();assert.equal(f.api.read().geoState,'error');assert.equal(f.api.read().pos,null);
});
