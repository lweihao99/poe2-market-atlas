// A row is a replacement total for a single patch of regular repeat kills.
export function boss_record(entry,league,input){
 const pool=entry?.main_pool
 if(!pool?.length||!input||input.key!==entry.key||input.league!==league||!league)throw Error('首领或赛季不匹配')
 if(typeof input.patch!=='string'||!/^\d{1,2}\.\d{1,2}\.\d{1,3}[a-z]?$/.test(input.patch)||input.tier!=='normal')throw Error('请填写实际补丁版本，仅支持普通重复击杀')
 if(!Array.isArray(input.pool)||pool.length!==input.pool.length||pool.some((name,i)=>input.pool[i]!==name))throw Error('主掉落池已变化，请复核名称与顺序')
 const {weights,runs,failed}=input
 if(!Array.isArray(weights)||weights.length!==pool.length||![runs,failed,...weights].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000))throw Error('数量必须为 0 至 100 万的整数')
 if(runs+failed<1||weights.reduce((sum,n)=>sum+n,0)!==runs)throw Error('成功击杀数必须与主池掉落总件数相等，失败场次单独记录')
 return {league,key:entry.key,patch:input.patch,tier:'normal',runs,failed,pool,weights}
}

export function personal_sample(entry,league,record){
 try{
  const result=boss_record(entry,league,record)
  return result.runs>0?result:null
 }catch{return null}
}
export function boss_csv(entry,record){
 const header=['league','boss','patch','tier','kills','failed',...entry.main_pool]
 if(!record)return header.join(',')
 return header.join(',')+'\n'+[record.league,record.key,record.patch,record.tier,record.runs,record.failed,...record.weights].join(',')
}
export function read_boss_csv(entry,league,text){
 const lines=text.trim().split(/\r?\n/).map(line=>line.split(/[,\t]/).map(s=>s.trim().replace(/^"(.*)"$/,'$1')))
 if(lines.length!==2||lines[0].join(',')!==boss_csv(entry)||lines[0].length!==lines[1].length)throw Error('请按表头粘贴一行汇总数据，含表头')
 const [name,key,patch,tier,...numbers]=lines[1]
 if(!numbers.every(s=>/^\d+$/.test(s)))throw Error('所有数量均须填写，未掉落填 0')
 const [runs,failed,...weights]=numbers.map(Number)
 return boss_record(entry,league,{league:name,key,patch,tier,runs,failed,weights,pool:entry.main_pool})
}
export function drop_interval(hits,runs){
 if(!Number.isSafeInteger(runs)||runs<1||!Number.isSafeInteger(hits)||hits<0||hits>runs)return null
 const z=1.959963984540054,p=hits/runs,scale=1+z*z/runs
 const center=(p+z*z/(2*runs))/scale
 const width=z*Math.sqrt(p*(1-p)/runs+z*z/(4*runs*runs))/scale
 return [Math.max(0,center-width),Math.min(1,center+width)]
}

export function community_reason(entry,league,evidence,sample,now=Date.now()){
 if(!entry.main_pool)return entry.gid?'历史掉落构成，未接入单件主池模型':entry.names.length?'未核定单件主池':'没有固定主池，按额外产出试算'
 if(league!=='Conquerors of Wraeclast')return '当前赛季与已核验的社区版本不匹配'
 if(!evidence)return '暂无缓存，选中首领后重新核对'
 if(evidence.missing?.some(item=>['来源','社区分表'].includes(item)))return '来源读取失败，暂停使用旧掉率'
 if(evidence.matched_tabs===0)return '未发现匹配的 1.0 普通难度分表'
 if(!evidence.tracked?.length)return '没有可解析的击杀记录'
 if([evidence.wiki_at,evidence.track_at].some(time=>!Number.isFinite(time)||time>now+300000||now-time>48*3600000))return '来源缺失或超过 48 小时未核对'
 if(!entry.main_pool.every(name=>evidence.names?.includes(name)))return '主池与 Wiki 物品清单不一致'
 if(sample)return 'v'+sample.version+' · '+sample.runs+' 次有效击杀'
 const normal=evidence.tracked.filter(row=>/^1\.0\.\d+[a-z]?$/.test(row.version)&&/^(normal|regular|repeatable)$/i.test(row.tier))
 if(!normal.length)return '版本或难度不符'
 if(!normal.some(row=>row.runs>=300))return '缺少单组至少 300 次的明确击杀数'
 return '主池计数、难度或来源存在冲突'
}
