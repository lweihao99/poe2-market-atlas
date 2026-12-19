const html=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const number=value=>Number.isFinite(value)?value.toLocaleString('zh-CN'):'—'
const gain=(value,base)=>base>0?(value>base?'+':'')+((value/base-1)*100).toFixed(2)+'%':'—'

export function ruby_search(league,terms,ratio=1){
 const filters=[],manual=[]
 for(const [name,line,id] of terms){
  const value=parseInt(line,10)
  if(!id||!/^\d+$/.test(id)||!Number.isFinite(value)){manual.push(name);continue}
  filters.push({id:'explicit.stat_'+id,value:{min:Math.max(1,Math.floor(value*ratio))}})
 }
 const query={status:{option:'securable'},type:'Ruby',stats:[{type:'and',filters}],filters:{type_filters:{filters:{rarity:{option:'rare'}}}}}
 const url=new URL('https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league))
 url.searchParams.set('q',JSON.stringify({query,sort:{price:'asc'}}))
 return {url:url.href,manual}
}
export function rank_routes(profile,budget,goal){
 const metric=entry=>goal==='damage'?entry.dps:goal==='defence'?entry.ehp:goal==='recovery'?entry.life:entry.score
 return profile.paths.filter(entry=>entry.route.ids.length<=budget&&metric(entry)>(goal==='balanced'?0:metric(profile.base)))
  .sort((a,b)=>metric(b)-metric(a)||a.route.ids.length-b.route.ids.length||b.score-a.score)
}
export function route_description(route,nodes){
 const describe=id=>(nodes.get(id)?.name||'节点')+' #'+id
 return [describe(route.root),...route.ids.map(describe)].join(' → ')
}
function summary(row,base){
 return '30 秒 '+gain(row.dps,base.dps)+' · 90 秒 '+gain(row.long,base.long)+' · 有效生命 '+gain(row.ehp,base.ehp)+' · 净生命 '+number(row.life)+'/秒'
}
function jewels_html(data,profile,league,budget,goal){
 const {base,socket,jewels}=profile
 if(!socket||!jewels.length)return '<p>没有验证到可用的通用插槽或有效珠宝数据。保留现有珠宝。</p>'
 const names=row=>row.mods.map(index=>data.mods[index])
 const word=term=>term[0]+' '+parseInt(term[1],10)+'%'
 const triples=jewels.filter(row=>row.mods.length===3&&row.eligible)
 const metric=row=>goal==='damage'?row.dps:goal==='defence'?row.ehp:goal==='recovery'?row.life:row.score
 triples.sort((a,b)=>metric(b)-metric(a)||b.score-a.score||names(a).filter(term=>!term[2]).length-names(b).filter(term=>!term[2]).length)
 const singles=jewels.filter(row=>row.mods.length===1).sort((a,b)=>metric(b)-metric(a)||b.score-a.score)
 const costs=socket.route.ids.length
 const best=triples[0]
 const alternative=rank_routes(profile,costs,'damage')[0]
 const note=alternative&&best&&alternative.dps>best.dps?
  '同一预算内，纯天赋用 '+alternative.route.ids.length+' 点可达 '+number(alternative.dps)+' DPS，高于这颗珠宝的 '+number(best.dps)+'。只追输出可先省下珠宝钱。':''
 const render_row=row=>{
  const terms=names(row)
  const exact=ruby_search(league,terms),relaxed=ruby_search(league,terms,.85)
  return '<article><strong>'+terms.map(term=>html(term[1])).join(' · ')+'</strong><p>'+
   summary(row,base)+'</p><p>仅珠宝对空孔 '+gain(row.dps,socket.stats.dps)+' DPS · '+(row.stable?'续航通过':'仍有续航缺口')+'</p>'+
   '<div class="jp-links"><a target="_blank" rel="noopener noreferrer" href="'+html(exact.url)+'">'+(exact.manual.length?'搜其余词缀':'搜目标数值')+' ↗</a>'+
   '<a target="_blank" rel="noopener noreferrer" href="'+html(relaxed.url)+'">放宽至约 85% ↗</a>'+
   (exact.manual.length?'<span>交易数据缺少 '+html(exact.manual.join('、'))+'，需手动补筛</span>':'')+'</div></article>'
 }
 return '<div class="jp-section"><h4>Ruby 红玉 · 需要 '+costs+' 点'+(costs>budget?'，超出当前点数':'')+'</h4>'+
 '<p>'+html(Object.values(data.equipped).length?'保留 '+Object.values(data.equipped).join('、')+'。':'')+'通用插槽 #'+Number(socket.route.id)+' · 空孔路径 '+gain(socket.stats.dps,base.dps)+' DPS。'+html(note)+'</p>'+
 '<button type="button" data-jp-route="socket">查看开孔顺序</button>'+
 (best?'<p>优先找 '+html(names(best).map(word).join('、'))+'。实际购买前请核对其余属性。</p>':'')+
 (best?render_row(best):'<p>没有通过检查的组合，暂缓购买。</p>')+
 '<details><summary>单条词缀优先级 · 对比同路线空孔</summary>'+singles.map(row=>'<p><b>'+html(names(row)[0][1])+'</b> · DPS '+gain(row.dps,socket.stats.dps)+' · 有效生命 '+gain(row.ehp,socket.stats.ehp)+' · 净生命 '+number(row.life)+'/秒</p>').join('')+'</details>'+
 '<details><summary>其余通过筛选的组合 · '+Math.max(0,triples.length-1)+' 组</summary>'+triples.slice(1).map(render_row).join('')+'</details>'+
 '<small>'+html(league)+' · 即时购买 · '+singles.length+' 项单词缀、'+(jewels.length-singles.length)+' 组三词缀完成计算。排除降抗、输出或有效生命下降及续航恶化。挂单可能有额外词缀，按搜索下限不能保证同等收益。</small></div>'
}

export function mount_strategy(panel,report,nodes,open_route){
 const data=report.passive_trials
 let profile_index=0,budget=4,goal='balanced'
 const render=()=>{
  const profile=data.profiles[profile_index]
  const {base,choice}=profile
  const routes=rank_routes(profile,budget,goal)
  const route=routes[0]?.route
  const change=[choice.engage?'Engage → '+choice.engage:'',choice.add?choice.remove+' → '+choice.add:''].filter(Boolean).join(' · ')
  panel.innerHTML='<header><h3>天赋与珠宝 · 攻坚对比</h3><button data-jp-route="all">打开天赋树</button></header>'+
   '<div class="jp-controls"><label>辅助搭配<select data-jp-profile>'+data.profiles.map((_,i)=>'<option value="'+i+'" '+(i===profile_index?'selected':'')+'>'+(i?'推荐辅助':'当前辅助')+'</option>').join('')+'</select></label>'+
   '<label>可用通用点<select data-jp-budget>'+[0,1,2,3,4].map(i=>'<option value="'+i+'" '+(i===budget?'selected':'')+'>'+i+' 点'+(i===4?'以内':'')+'</option>').join('')+'</select></label>'+
   '<label>优先提升<select data-jp-goal>'+Object.entries({balanced:'均衡',damage:'输出',defence:'防御',recovery:'生命续航'}).map(([id,label])=>'<option value="'+id+'" '+(id===goal?'selected':'')+'>'+label+'</option>').join('')+'</select></label></div>'+
   '<p>'+html(change||'保持当前辅助')+' · 30 秒 '+number(base.dps)+' DPS · 有效生命 '+number(base.ehp)+' · 净生命 '+number(base.life)+'/秒'+(base.stable?'':' · 续航未通过')+'</p>'+
   (route?'<article><h4>先点 '+html(nodes.get(route.id)?.name)+' · '+route.ids.length+' 点</h4><p>'+summary(routes[0],base)+'</p><p>从已点的 '+html(route_description(route,nodes))+'</p><button class="primary" data-jp-route="0">在树上逐点查看</button></article>':
   '<p>当前点数及目标下暂无合适的新路线。不要为了开孔拆掉现有机制。</p>')+
   (routes.length>1?'<details><summary>其他独立路线 · '+(routes.length-1)+' 条</summary>'+routes.slice(1).map((entry,i)=>'<article><button data-jp-route="'+(i+1)+'">'+entry.route.ids.length+' 点 · '+html(nodes.get(entry.route.id)?.name)+'</button><p>'+summary(entry,base)+'</p></article>').join('')+'</details>':'')+
   '<details '+(!budget?'open':'')+'><summary>没有多余点数时怎么办</summary>'+
   (profile.swaps.length?'<p>以下等点替换仅供对照。原节点的触发效果可能未计入，保留机制优先。</p>'+profile.swaps.map((entry,i)=>'<article><button data-jp-route="swap'+i+'">第 '+(entry.route.mode||'通用')+' 组 · 退 '+html(nodes.get(entry.route.refund)?.name)+' → 点 '+html(nodes.get(entry.route.id)?.name)+'</button><p>'+summary(entry,base)+'</p></article>').join(''):'<p>未找到经过验证的等点替换，先保留原加点。</p>')+'</details>'+
   '<small>PoB2 复算 '+profile.tested+' 条加点与替换，排除 '+profile.situational+' 条条件路线。默认比较最多 4 点，实际余点请以游戏为准。均衡分综合长短战输出、有效生命和生命缺口变化。每次只选一条。</small>'+
   jewels_html(data,profile,report.league,budget,goal)
  panel.querySelector('[data-jp-profile]').onchange=event=>{profile_index=Number(event.target.value);render()}
  panel.querySelector('[data-jp-budget]').onchange=event=>{budget=Number(event.target.value);render()}
  panel.querySelector('[data-jp-goal]').onchange=event=>{goal=event.target.value;render()}
  panel.querySelectorAll('[data-jp-route]').forEach(button=>button.onclick=()=>{
   const key=button.dataset.jpRoute
   const target=key==='all'?null:key==='socket'?profile.socket.route:key.startsWith('swap')?profile.swaps[Number(key.slice(4))].route:routes[Number(key)].route
   open_route(target,profile)
  })
 }
 render()
}
