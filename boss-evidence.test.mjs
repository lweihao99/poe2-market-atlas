import test from 'node:test'
import assert from 'node:assert/strict'
import {parse_boss_sheet,parse_boss_wiki,boss_evidence} from './boss-evidence.js'
const csv='"Jewel\n(Example)",,Other,,Total runs,Total drops,Difficulty,Version\n5,,5,,6,10,,,\n3,,5,,6,10,Uber,0.5.0\n5,,3,,6,8,Normal,1.0.0\n'
test('separate version, tier and denominator, skip total lines and preserve unassigned drops',()=>{
 const rows=parse_boss_sheet(csv)
 assert.deepEqual(rows.map(row=>[row.version,row.tier,row.total,row.known,row.runs]),[['0.5.0','Uber',10,8,6],['1.0.0','Normal',8,8,6]])
 assert.throws(()=>parse_boss_sheet('unavailable'))
 assert.throws(()=>parse_boss_sheet('Drop,,Total drops,Version\n10,,5,1.0.0'))
})
test('unrelated items outside Drops never enter the evidence',()=>{
 const entry={names:['Reward']}
 const html=name=>'<span class="c-item-hoverbox&#95;_activator"><a href="/wiki/A">'+name+'</a></span>'
 assert.deepEqual(parse_boss_wiki(html('Other')+'<span id="Drops">'+html('Reward')+'<h2>'+html('Other'),entry),['Reward'])
 assert.throws(()=>parse_boss_wiki('id="Drops"'+html('Other'),entry))
})
test('unavailable source preserves dated cache, unknown boss does not make requests',async()=>{
 const original=globalThis.fetch
 let calls=0
 globalThis.fetch=async()=>{calls++;throw Error('offline')}
 const previous={samples_at:123,samples:parse_boss_sheet(csv)}
 const env={DB:{prepare:()=>({bind:()=>({first:async()=>({value:JSON.stringify(previous)}),run:async()=>{}})})}}
 const catalog=[{key:'test',names:['item'],gid:123,link:'https://example.com/'}]
 try{
  assert.equal(await boss_evidence(env,catalog,'other'),null)
  assert.equal(calls,0)
  const data=await boss_evidence(env,catalog,'test')
  assert.equal(calls,2)
  assert.equal(data.samples_at,123)
  assert.deepEqual(data.samples,previous.samples)
  assert.equal(data.missing.length,2)
 }finally{globalThis.fetch=original}
})
