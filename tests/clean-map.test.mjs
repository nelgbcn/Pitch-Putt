import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
const src=new URL('../public/maps/',import.meta.url),code=await readFile(new URL('../src/worker.js',import.meta.url));
const worker=(await import('data:text/javascript;base64,'+code.toString('base64'))).default;
const env={ASSETS:{async fetch(req){const name=new URL(req.url).pathname.split('/').pop();try{return new Response(await readFile(new URL(name,src)))}catch{return new Response('Not found',{status:404})}}}};
test('clean views crop footers without modifying source raster pixels or geometry',async()=>{
 let count=0;
 for(const f of (await readdir(src)).filter(f=>f.endsWith('.svg'))){const raw=await readFile(new URL(f,src),'utf8'),r=await worker.fetch(new Request('https://pitch.test/map-view/'+f),env);assert.equal(r.status,200,f);assert.match(r.headers.get('content-type'),/^image\/svg\+xml/);const clean=await r.text();assert.match(clean,/^<svg\b/);assert.match(clean,/<metadata>Vista de presentació. Original: \/maps\//);
  for(const pattern of [/<image\b[^>]*>/g,/<(?:circle|line|path|polyline|polygon|rect)\b[^>]*>/g,/<g\b[^>]*>/g])assert.deepEqual([...raw.matchAll(pattern)].map(x=>x[0]),[...clean.matchAll(pattern)].map(x=>x[0]),f+' geometry changed');
  const H=s=>Number(s.match(/^<svg\b[^>]*\bheight="([0-9.]+)"/)[1]);assert.ok(H(clean)<=H(raw));if(/(?:forat|zona|hole)-\d+\.svg$/.test(f)){assert.ok(H(clean)<H(raw),f+' footer not cropped');const text=[...clean.matchAll(/<text\b[^>]*>(.*?)<\/text>/g)].map(x=>x[1]).join(' ');assert.doesNotMatch(text,/ICGC|CC BY|Morris Golf|GPS|CARTOGRAFIA OSM|distància de targeta documentada|SORTIDA NO CERTIFICADA|Ortofoto/i,f)}count++;
 }
 assert.ok(count>=193);
});
test('clean map route serves only actual maps and GET/HEAD methods',async()=>{assert.equal((await worker.fetch(new Request('https://pitch.test/map-view/nope.svg'),env)).status,404);assert.equal((await worker.fetch(new Request('https://pitch.test/map-view/sant-cebria-2025-forat-14.svg',{method:'POST'}),env)).status,405);assert.equal((await worker.fetch(new Request('https://pitch.test/map-view/sant-cebria-2025-forat-14.svg',{method:'HEAD'}),env)).status,200)});
