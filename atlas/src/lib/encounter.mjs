import {personal_sample} from './boss_records.mjs'
import {simulate_season,reviewed_sample,ticket_bounds} from './season_sim.mjs'

const vials=['Bloodvial of Eldra','Bloodvial of Rithva','Bloodvial of Komaki','Bloodvial of Sevira']
export function encounter({entry,league,evidence,quote,cost,rate,config,trials=3000}){
 const pool=entry.main_pool??[]
 const sample=reviewed_sample(entry,league,evidence)
 const warlord=!entry.names.length
 const blocked=entry.key==='sevira'?entry.names.slice(4,7):entry.key==='aberration'?entry.names.slice(0,8):entry.key==='atziri'?[entry.names[0]]:[]
 const extras=warlord?vials:entry.names.filter(name=>!pool.includes(name)&&!blocked.includes(name))
 const mode=config.mode??'auto'
 const measured=mode==='auto'&&sample
 const own=mode==='personal'?personal_sample(entry,league,evidence?.personal):null
 const illustrative=mode==='equal'&&pool.length>0
 const weights=measured?sample.weights:own?own.weights:pool.map(name=>illustrative?1:mode==='custom'?Number(config['weight:'+name]||0):0)
 const total=weights.reduce((sum,value)=>sum+value,0)
 const unit=config.unit==='div'?'div':'EX'
 const factor=unit==='div'?rate:1
 function price(name){
  const manual=config['price:'+name]
  return manual==null||manual===''?quote(name).value:Number(manual)
 }
 const main=pool.map((name,index)=>({name,p:total>0?weights[index]/total:0,price:price(name)}))
 const extra=extras.map(name=>({name,p:Number(config['extra:'+name]||0)/100,price:price(name)}))
 const paid=config.cost==null||config.cost===''?cost:Number(config.cost)*factor
 const number=(key,default_value)=>config[key]===''?NaN:Number(config[key]??default_value)
 const clear=own?own.runs/(own.runs+own.failed):number('clear',100)/100,sale=number('sale',100)/100,attempts=number('attempts',30),minutes=number('minutes',5)
 const other=number('other',0)
 const valid_pool=!pool.length||total>0&&weights.every(weight=>Number.isFinite(weight)&&weight>=0&&weight<=100000000)
 const bounds=ticket_bounds({main,extra,cost:paid,clear,sale,other})
 const results=paid==null?{error:'请填入每次的完整成本。'}:!valid_pool?{error:mode==='personal'?'请先保存所选版本的个人击杀记录。':mode==='auto'?'暂无合格实测数据。可点「等权试算」或自行填写主池权重。':'请填写非负权重，至少一项大于零。'}:
   !pool.length&&!other&&!extra.some(row=>row.p>0)?{error:'没有可靠的固定掉落池。请填写额外产出或自定掉落概率。'}:
   simulate_season({main,extra,cost:paid,clear,sale,minutes,attempts,other,trials})
 const remaining=main.filter(row=>row.name!==bounds?.name&&row.p>0)
 const weight=remaining.reduce((sum,row)=>sum+row.p,0)
 const stress=!results.error&&bounds?.name&&weight>0?clear*(other+sale*(remaining.reduce((sum,row)=>sum+row.p*row.price,0)/weight+extra.reduce((sum,row)=>sum+(row.p?row.p*row.price:0),0)))-paid:null
 return {pool,sample,own,warlord,extras,mode,measured,illustrative,weights,unit,factor,main,extra,paid,clear,sale,attempts,minutes,other,valid_pool,bounds,results,stress}
}
