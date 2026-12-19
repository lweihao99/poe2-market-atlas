import {useState as use_state,createElement as create_element} from 'react'
import {boss_record,boss_csv,read_boss_csv,drop_interval,community_reason} from '../lib/boss_records.mjs'
import {reviewed_sample} from '../lib/season_sim.mjs'
import catalog from '../lib/boss_catalog.json'

const pct=n=>(100*n).toFixed(1)+'%'
const time_label=time=>time?new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未核对'

function record_form({entry,league,records,save,selected,apply}){
 const pool=entry.main_pool
 const [draft,set_draft]=use_state(selected??{patch:'',weights:pool.map(()=>0),runs:0,failed:0})
 const [text,set_text]=use_state('')
 const [notice,set_notice]=use_state('')
 const [busy,set_busy]=use_state(false)
 const existing=records.find(row=>row.patch===draft.patch)
 const total=draft.weights.reduce((sum,n)=>sum+Number(n),0)
 function edit(values){
  set_notice('')
  if(values.patch!==undefined){
   const old=records.find(row=>row.patch===values.patch)
   if(old){set_draft(old);set_notice('已载入该补丁的已保存总数。');return}
  }
  set_draft(prev=>({...prev,...values}))
 }
 function adjust(index,value){
  const weights=draft.weights.map((old,i)=>i===index?value:old)
  edit({weights,runs:weights.reduce((sum,n)=>sum+Number(n),0)})
 }
 function import_record(){
  try{
   const data=read_boss_csv(entry,league,text)
   set_draft(data)
   set_notice('已载入草稿，核对后保存。相同补丁将替换原统计。')
  }catch(error){set_notice(error.message)}
 }
 async function submit(){
  try{
   const data=boss_record(entry,league,{key:entry.key,league,tier:'normal',patch:draft.patch,pool,weights:draft.weights.map(Number),runs:Number(draft.runs),failed:Number(draft.failed)})
   set_busy(true)
   const saved=await save({...data,revision:existing?.revision})
   set_draft(saved)
   set_notice('已保存 '+saved.runs+' 次成功、'+saved.failed+' 次失败。')
  }catch(error){set_notice(error.message)}
  finally{set_busy(false)}
 }
 return <div className="drop-private">
  <strong>我的普通难度记录</strong>
  <p>只统计同补丁的重复挑战。每次通关恰有一件主池掉落时才登记，首通、额外掉落和 Uber 分开处理。仅自己可见。</p>
  {records.length>0&&<div className="drop-patches">{records.map(row=><button type="button" disabled={busy} key={row.patch} onClick={()=>{set_draft(row);set_notice('已读取累计总数')}}>v{row.patch} · {row.runs} 胜 {row.failed} 负</button>)}</div>}
  <fieldset disabled={busy}>
   <div className="drop-counts">
    <label>游戏补丁<input placeholder="如 1.0.0" maxLength={14} value={draft.patch} onChange={event=>edit({patch:event.target.value.trim()})}/></label>
    <label>成功击杀<input type="number" min="0" value={draft.runs} onChange={event=>edit({runs:event.target.value})}/></label>
    <label>失败场次<input type="number" min="0" value={draft.failed} onChange={event=>edit({failed:event.target.value})}/></label>
   </div>
   {pool.map((name,i)=>{
    const count=Number(draft.weights[i]),range=drop_interval(count,total)
    return <div className="drop-count" key={name}>
     <label htmlFor={'hit-'+i}>{name}<small>{range?pct(count/total)+' · 95% 区间 '+range.map(pct).join(' – '):'暂无频率'}</small></label>
     <input id={'hit-'+i} type="number" min="0" value={draft.weights[i]} onChange={event=>adjust(i,event.target.value)}/>
     <button type="button" aria-label={name+' 增加一次击杀'} onClick={()=>adjust(i,count+1)}>+1</button>
    </div>
   })}
   <p>置信区间按单件 Wilson 法估算。未掉落不等于掉率为零。成功次数随主池数量更新，仍需核对实际场次。</p>
   <details><summary>批量导入或复制累计记录</summary>
    <p>按下列表头粘贴两行 CSV 或制表符数据，最后各列按顺序填写件数。补丁不同请分别保存。</p>
    <pre>{boss_csv(entry,existing)}</pre>
    <textarea aria-label="粘贴主池统计" value={text} onChange={event=>set_text(event.target.value)} />
    <button type="button" onClick={import_record}>载入草稿</button>
   </details>
   {existing&&<p>已存 v{existing.patch} · {existing.runs} 胜 {existing.failed} 负 · {time_label(existing.updated)}。保存会替换该补丁的累计记录。</p>}
   <div className="drop-patches"><button type="button" onClick={submit}>{busy?'正在保存…':existing?'更新累计记录':'保存记录'}</button>
    {existing?.runs>0&&<button type="button" onClick={()=>apply(existing)}>按已保存的 v{existing.patch} 试算</button>}
   </div>
  </fieldset>
  <p role="status">{notice}</p>
 </div>
}

export function drop_ledger({entry,league,book,records,save,select,apply,problem}){
 const status=catalog.map(boss=>{
  const data=book[boss.key],sample=reviewed_sample(boss,league,data)
  return {boss,data,sample,reason:community_reason(boss,league,data,sample)}
 })
 const current=status.find(row=>row.boss.key===entry.key)
 const pool_count=status.filter(row=>row.boss.main_pool).length
 const personal=records.filter(row=>row.key===entry.key)
 return <section id="drop-ledger" className="drop-ledger">
  <div className="drop-title"><h2>掉率数据库</h2><span>{league}</span></div>
  <p>{entry.label} · {current.reason}</p>
  <p>主池核对 {time_label(current.data?.wiki_at)}　社区表检查 {time_label(current.data?.track_at)}{current.data?.failed_tabs?.length?' · 部分分表读取失败':''}</p>
  <details><summary>全部 {status.length} 位首领 · {pool_count} 位支持主池跟踪 · {status.filter(row=>row.sample).length} 位通过社区校验</summary>
   <div className="drop-list">{status.map(({boss,reason,sample},i)=><button type="button" key={boss.key} aria-pressed={boss.key===entry.key} onClick={()=>select(i)}><strong>{boss.label}</strong><span className={sample?'positive':''}>{reason}</span></button>)}</div>
  </details>
  {entry.main_pool&&<details><summary>私人记录与批量导入 · {personal.length} 个补丁</summary>
   {problem?<p>{problem}</p>:create_element(record_form,{key:entry.key,entry,league,records:personal,save,apply,selected:current.data?.personal})}
  </details>}
 </section>
}
