// Mechanics: https://poe2db.tw/us/Jewels . Price bands are scenarios, never drop rates.
const definitions=[
 ['Voices','嗓音','Sapphire',true,'孔数','按邪恶珠宝插槽数量分别查价，同名报价会混合不同孔数。','2 孔|3 孔|4 孔'],
 ["Pale Sovereign's Demand",'苍白君主的号令','Diamond',false,'亲和','检查低阶和中阶组合，再看有无高阶亲和及其联动。','无高阶 · 普通|无高阶 · 联动|有高阶 · 普通|有高阶 · 联动'],
 ['Heart of the Well','水井之心','Diamond',false,'亵渎词缀','按两前两后的有效词缀数分组，同档再核对数值。','0–1 条有效|2 条有效|3 条有效|4 条有效'],
 ['Flesh Crucible','血肉坩埚','Diamond',true,'基石与代价','先看基石能否替代绕路点数，再看负面属性与幅度。','冷门基石|热门但代价高|热门且代价低'],
 ['Heroic Tragedy','英雄悲剧','Timeless Jewel',false,'永恒种子','同编号还要看人物和插槽。先在 PoB 核对覆盖节点，再找相同编号报价。','普通种子|单点有用|多点联动'],
 ['Undying Hate','不朽恨意','Timeless Jewel',false,'永恒种子','比对深渊人物、编号、插槽及亵渎状态，避免混用不同状态的价格。','普通种子|单点有用|多点联动'],
 ['Against the Darkness','力抗黑暗','Time-Lost Diamond',false,'双词缀','按两条词缀能否同时服务同一个构筑分级。','无有效词缀|单有效|双有效|双有效高数值','抵御黑暗 时光珠宝'],
 ['Prism of Belief','信仰棱镜','Diamond',true,'技能等级','同等级仍要区分技能需求，热门技能请单独核价。','冷门技能|热门 +1|热门 +2|热门 +3'],
 ['Megalomaniac','妄想症','Diamond',true,'天赋组合','核对实际分配的天赋数量，按对同一流派有用的节点数分组。','无有效节点|单有效|双有效|三有效（若适用）'],
 ['From Nothing','从无到有','Diamond',true,'天赋位置','按天赋中心和节省的路径点数比较。','低需求|常用位置|热门核心位置','虚无菱形珠宝'],
 ['The Adorned','朝气之灵','Diamond',true,'效果数值','按腐化魔法珠宝效果分段。分界仅用于试算。','13–59%|60–89%|90–109%|110–126%|127%','华美菱形珠宝'],
 ['Controlled Metamorphosis','受控的蜕变','Diamond',false,'环与抗性','相同环范围内比较全元素抗性惩罚，不同环不要混价。','损失 16–20%|损失 11–15%|损失 6–10%|损失 5%','可控蜕变'],
 ['Split Personality','人格分裂','Ruby',true,'起点','核对可分配的职业起点及腐化属性；先确认本赛季是否有可交易未鉴定品。','低需求|常用起点|热门组合'],
 ...[['Ruby','红','生命'],['Emerald','绿','精魂'],['Sapphire','蓝','全元素抗性']].map(([base,color,effect])=>['Grand Spectrum','巨光谱 · '+color,base,false,'固定底材',effect+'版本，按底材单独核价，不参与随机词缀模拟。',''])
]

export function jewel_catalog(items){
 const rows=items.filter(row=>row.market_group==='UniqueJewels'&&row.market_name&&row.base_type)
 const list=definitions.slice()
 for(const row of rows){
  if(list.some(([name,,base])=>name===row.market_name&&base===row.base_type))continue
  list.push([row.market_name,row.market_name,row.base_type,row.market_corrupted,'行情新增','尚未核对词缀和鉴定状态，仅提供行情和交易查询。',''])
 }
 return list.map(([name,zh,base,corrupt,kind,note,bands,alias=''])=>{
  const id=name.toLowerCase().replaceAll(' ','-')+(name==='Grand Spectrum'||kind==='行情新增'?'-'+base:'')
  const row=rows.find(item=>item.market_name===name&&item.base_type===base&&item.market_corrupted===corrupt)
  return {id,itemName:name,zhName:zh,base,kind,note,alias,dropsCorrupted:corrupt,row,reference:!bands,
   fallbackUnidPriceDiv:0,outcomes:bands?bands.split('|').map((label,index)=>({id:String(index),label,probPct:0,defaultPriceDiv:0})):[]}
 })
}

export function jewel_quote(book,preset,league,variant,now=Date.now()){
 if(book?.league!==league||book.variant!==variant||!Array.isArray(book.rows))return null
 const row=book.rows.find(item=>item.name===preset.itemName&&item.base===preset.base&&item.variant===variant)
 if(!row)return null
 const age=now-Date.parse(row.latest+'T00:00:00Z')
 const usable=!book.stale&&row.listings>=10&&age>=0&&age<72*3600000&&now>=book.checked-300000&&now-book.checked<6*3600000
 return {...row,usable,reason:usable?'':book.stale?'刷新失败':row.listings<10?'挂单不足 10 条':'数据过期'}
}
