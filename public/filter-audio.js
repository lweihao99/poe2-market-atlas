import {premium_audio,drop_plan} from './economy-filter.js';
// Search terms only. Prices and tiers always come from the selected league.
export const drop_aliases={"Altered Collarbone": "变形锁骨 畸變的鎖骨 深渊 深淵 Abyss", "Amanamu's Gaze": "埃曼纳姆的凝视 阿姆那姆的邪眼 深渊 深淵 Abyss", "Ancient Collarbone": "远古锁骨 古老的鎖骨 深渊 深淵 Abyss", "Ancient Jawbone": "远古颚骨 古老的顎骨 深渊 深淵 Abyss", "Ancient Rib": "远古肋骨 古老的肋骨 深渊 深淵 Abyss", "Gnawed Collarbone": "啃噬锁骨 破碎的鎖骨 深渊 深淵 Abyss", "Gnawed Jawbone": "啃噬颚骨 破碎的顎骨 深渊 深淵 Abyss", "Gnawed Rib": "啃噬肋骨 破碎的肋骨 深渊 深淵 Abyss", "Kurgal's Gaze": "古加尔的凝视 柯戈的邪眼 深渊 深淵 Abyss", "Medved's Saga": "梅德维德之传说 梅德偉的傳奇 祭祀 Ritual", "Olroth's Saga": "欧罗什之传说 奧爾羅斯的傳奇 祭祀 Ritual", "Omen of Abyssal Echoes": "深渊回响预兆 深淵迴響之兆 深渊 深淵 Abyss", "Omen of Amelioration": "进步预兆 改善之兆 祭祀 Ritual", "Omen of Bartering": "互换预兆 還價之兆 祭祀 Ritual", "Omen of Catalysing Exaltation": "催化崇高预兆 催化喜悅之兆 祭祀 Ritual", "Omen of Chance": "机遇预兆 機會之兆 祭祀 Ritual", "Omen of Chaotic Monsters": "混沌怪物预兆 混沌怪物之兆 祭祀 Ritual", "Omen of Chaotic Quantity": "混沌数量预兆 混沌數量之兆 祭祀 Ritual", "Omen of Chaotic Rarity": "混沌稀有预兆 混沌稀有度之兆 祭祀 Ritual", "Omen of Dextral Annulment": "右旋剥离预兆 右旋廢止之兆 祭祀 Ritual", "Omen of Dextral Crystallisation": "右旋结晶预兆 右旋結晶之兆 祭祀 Ritual", "Omen of Dextral Erasure": "右旋消抹预兆 右旋抺除之兆 祭祀 Ritual", "Omen of Dextral Exaltation": "右旋崇高预兆 右旋提升之兆 祭祀 Ritual", "Omen of Dextral Necromancy": "右旋死灵预兆 右旋死靈術之兆 深渊 深淵 Abyss", "Omen of Gambling": "强运预兆 博弈之兆 祭祀 Ritual", "Omen of Greater Exaltation": "强效崇高预兆 大幅提升之兆 祭祀 Ritual", "Omen of Light": "光明预兆 光明之兆 深渊 深淵 Abyss", "Omen of Putrefaction": "腐烂预兆 腐敗之兆 深渊 深淵 Abyss", "Omen of Refreshment": "恢复预兆 刷新之兆 祭祀 Ritual", "Omen of Resurgence": "复苏预兆 復興之兆 祭祀 Ritual", "Omen of Sanctification": "神圣预兆 聖化之兆 祭祀 Ritual", "Omen of Sinistral Annulment": "左旋剥离预兆 左旋廢止之兆 祭祀 Ritual", "Omen of Sinistral Crystallisation": "左旋结晶预兆 左旋結晶之兆 祭祀 Ritual", "Omen of Sinistral Erasure": "左旋消抹预兆 左旋抺除之兆 祭祀 Ritual", "Omen of Sinistral Exaltation": "左旋崇高预兆 左旋提升之兆 祭祀 Ritual", "Omen of Sinistral Necromancy": "左旋死灵预兆 左旋死靈術之兆 深渊 深淵 Abyss", "Omen of Whittling": "消减预兆 削切之兆 祭祀 Ritual", "Omen of the Ancients": "远古预兆 遠古之兆 祭祀 Ritual", "Omen of the Blackblooded": "黑血预兆 黑血者之兆 深渊 深淵 Abyss", "Omen of the Blessed": "祝福预兆 祝福之兆 祭祀 Ritual", "Omen of the Liege": "领主预兆 諸侯之兆 深渊 深淵 Abyss", "Omen of the Sovereign": "至高预兆 領主之兆 深渊 深淵 Abyss", "Preserved Collarbone": "遗存锁骨 保存良好的鎖骨 深渊 深淵 Abyss", "Preserved Cranium": "遗存头骨 保存良好的顱骨 深渊 深淵 Abyss", "Preserved Jawbone": "遗存颚骨 保存良好的顎骨 深渊 深淵 Abyss", "Preserved Rib": "遗存肋骨 保存良好的肋骨 深渊 深淵 Abyss", "Tecrod's Gaze": "特克罗的凝视 特克羅德的邪眼 深渊 深淵 Abyss", "Uhtred's Saga": "乌崔德之传说 烏特雷的傳奇 祭祀 Ritual", "Ulaman's Gaze": "乌拉曼的凝视 烏拉曼的邪眼 深渊 深淵 Abyss", "Vorana's Saga": "沃拉娜之传说 沃拉娜的傳奇 祭祀 Ritual"};
const defaults={"Mirror of Kalandra": ["卡兰德的魔镜", 300], "Divine Orb": ["神圣石", 300], "Exalted Orb": ["崇高石", 150], "Chaos Orb": ["混沌石", 175], "Vaal Orb": ["瓦尔宝珠", 165], "Regal Orb": ["富豪石", 165], "Orb of Alchemy": ["点金石", 165], "Orb of Annulment": ["剥离石", 165], "Perfect Jeweller's Orb": ["完美工匠石", 165], "Gemcutter's Prism": ["棱镜", 165]};

export const value_tones={5:['wood','短木击','珍贵 · 低于 1 Div'],6:[null,'NeverSink 原声 #6','1 Div'],10:['double','双响','5 Div'],9:['crown','上行和弦','50 Div']};
export function default_tone(rule,stack=false){
 if(!rule?.sound_id)return '';
 if(!stack&&defaults[rule.name]&&([5,4,2,1].includes(rule.sound_id)||rule.name==='Mirror of Kalandra'))return defaults[rule.name][0];
 return value_tones[rule.sound_id]?.[1]||'游戏内置 #'+rule.sound_id;
}
export function init_audio(panel_node){
 const api='/api/filter-audio';
 panel_node.querySelector('.loot_modes').insertAdjacentHTML('afterend',`
 <section class="sound_lab"><h2>掉落音效 <small id="sound_sync"></small></h2>
 <p><strong id="sound_premium">默认按整组价值分档</strong> <span id="sound_limit">跟随珍贵档门槛</span> · 自定义优先 · 传奇共用底材时保留高价可能，按较低报价限制提示音<br>点击物品试听 · 日常 1–6 级共用，按底材保留设置。每小时更新行情时自动沿用。</p>
 <div class="sound_grid"><div><input id="sound_query" type="search" placeholder="搜索物品英文名或常用通货中文名" aria-label="搜索掉落物品"><div id="sound_list"></div></div>
 <fieldset id="sound_edit" disabled><strong id="sound_name"></strong><p id="sound_default"></p>
 <select id="sound_choice" aria-label="选择音效"></select>
 <label>音量 <output id="sound_vol"></output> / 300 <input type="range" min="1" max="300" id="sound_slider"></label>
 <div><button id="sound_play">▶ 试听</button> <button class="primary" id="sound_save">保存音效</button> <button id="sound_reset">恢复默认</button></div>
 <label>上传 MP3 · 最大 512 KB<input type="file" id="sound_file" accept=".mp3,audio/mpeg"></label>
 </fieldset></div><p role="status" id="sound_message"></p>
 <small>仅本机助手安装的日常版生效，游戏中需重新加载。开荒版和网页直接下载保持默认。仅修改已显示且精确匹配的规则，不改变物品显隐。</small></section>`);
 const el=key=>panel_node.querySelector('#sound_'+key);
 let default_clip='';
 let bands=[],premium=premium_audio(),saved,rows=[],sync,active='Divine Orb',player,dirty=false;
 const choice=el('choice'),slider=el('slider'),edit=el('edit');
 function message(value){el('message').textContent=value}
 async function call_api(method='GET',body){
  const res=await fetch(api,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'请求失败');
  return data;
 }
 function status(){
  el('sync').textContent=Object.keys(saved.items).length+' 项自定义'+(saved.revision?(sync?.audio_revision===saved.revision&&['current','installed'].includes(sync.status)?' · 本机已同步':' · 等待本机同步'):'');
 }
 function list(){
  if(!saved)return;
  status();
  const query=el('query').value.trim().toLowerCase();
  const lineage_names=new Set(rows.filter(row=>row.category==='LineageSupportGems').map(row=>row.base_name));
  const names=new Set([...Object.keys(saved.items),...Object.keys(defaults),...rows.map(row=>row.base_name)]);
  el('list').replaceChildren();
  for(const name of names){
   if(!(name+' '+(drop_aliases[name]||'')+' '+(defaults[name]?.[0]||'')+(name.endsWith(' Catalyst')?' 催化剂 催化劑':'')+(lineage_names.has(name)?' 血脉宝石 血脈寶石 血统 族裔 lineage':'')).toLowerCase().includes(query))continue;
   const node=document.createElement('button');
   node.type='button';node.dataset.item=name;
   node.textContent=(saved.items[name]?'★ ':premium.items.includes(name)?'♫ ':'')+(defaults[name]?defaults[name][0]+' · ':'')+name;
   node.setAttribute('aria-pressed',String(name===active));
   node.onclick=()=>select_item(name,true);
   el('list').append(node);
  }
  if(!el('list').childElementCount)el('list').textContent='没有匹配的物品';
 }
 function play(clip_id=choice.value,volume=Number(slider.value),label=choice.selectedOptions[0]?.textContent){
  player?.pause();
  if(!clip_id&&!default_clip)return message('原声由游戏客户端提供，请选择 MP3 试听替换效果。');
  const audio=new Audio(clip_id?api+'?clip='+clip_id:default_clip);
  if(!clip_id)label='默认价值音效';
  player=audio;audio.volume=volume/300;
  message('正在试听 · '+label);
  audio.onended=()=>{if(player===audio)message('试听结束')};
  audio.play().catch(()=>{if(player===audio)message('播放失败，请检查音频或浏览器播放权限')});
 }
 function select_item(name,listen){
  if(!saved||edit.disabled||dirty&&name!==active&&!confirm('放弃未保存的音效调整？'))return;
  active=name;dirty=false;
  const variants=rows.filter(item=>item.base_name===name);
  const row=variants[0];
  const level_node=panel_node.querySelector('#loot_level');
  const level=level_node?.disabled?1:Number(level_node?.value)||1;
  const band=bands.find(entry=>entry.name===name&&entry.sizes[level-1]===1);
  const reserved=[6,10,9].includes(band?.sound_id)&&name!=='Mirror of Kalandra';
  const preset=reserved?null:defaults[name],custom=saved.items[name];
  const sound_id=band?.sound_id;
  default_clip=!preset&&value_tones[sound_id]?.[0]&&variants.length===1?'/atlas-'+value_tones[sound_id][0]+'-v1.mp3':'';
  const clip=saved.catalog.find(item=>item.name===preset?.[0]);
  el('name').textContent=name;
  el('default').textContent='L'+level+' · 单个'+(row?' ≈ '+Number(row.price_exalted.toPrecision(4))+' EX':'')+' · 默认 '+(preset?preset[0]:sound_id===6?'NeverSink 同款游戏原声 #6（游戏内播放）':default_clip?default_tone(band):sound_id?'游戏内置 #'+sound_id+' / '+band.loudness+'（仅游戏内播放）':band?'静音显示':'沿用基础过滤器')+(custom?' · 已自定义':'');
  if(variants.length>1)el('default').textContent='同名物品有多个等级或稀有度，请在掉落预览查各自分级。自定义音效对同名物品统一生效。';
  choice.replaceChildren(new Option('选择替换音效',''),...saved.catalog.map(item=>new Option(item.name,item.id)));
  choice.value=custom?.id||clip?.id||'';
  slider.value=custom?.volume||preset?.[1]||band?.loudness||200;
  el('vol').value=slider.value;
  el('reset').disabled=!custom;
  for(const node of el('list').children)node.setAttribute('aria-pressed',String(node.dataset.item===name));
  message('');if(listen)play();
 }
 async function save(reset){
  if(!reset&&!choice.value)return message('请先选择或上传 MP3');
  edit.disabled=true;
  try{
   Object.assign(saved,await call_api('PUT',{base_name:active,id:reset?null:choice.value,volume:Number(slider.value),revision:saved.revision}));
   dirty=false;edit.disabled=false;list();select_item(active,false);message('已保存 · 等待本机助手更新后，在游戏中重新加载过滤器');
  }catch(error){message(error.message)}finally{edit.disabled=false}
 }
 el('query').oninput=list;
 panel_node.addEventListener('click',event=>{
  const button=event.target.closest('[data-tone]');
  const tone=value_tones[button?.dataset.tone];
  if(!tone?.[0])return;
  player?.pause();
  const audio=new Audio('/atlas-'+tone[0]+'-v1.mp3');
  player=audio;
  audio.volume=button.dataset.tone==='5'?200/300:1;
  const output=panel_node.querySelector('#value_listen');
  output.textContent='正在试听 · '+tone[1];
  audio.onended=()=>{if(player===audio)output.textContent='已试听 · '+tone[1]};
  audio.play().catch(()=>{if(player===audio)output.textContent='播放失败，请重试'});
 });
 el('play').onclick=()=>play();

 choice.onchange=()=>{dirty=true;play()};
 slider.oninput=()=>{dirty=true;el('vol').value=slider.value;if(player)player.volume=Number(slider.value)/300};
 el('save').onclick=()=>save(false);el('reset').onclick=()=>save(true);
 el('file').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file)return;
  if(file.size>524288||!file.name.toLowerCase().endsWith('.mp3'))return message('请选择 512 KB 以内的 MP3');
  edit.disabled=true;
  try{
   const bytes=await file.arrayBuffer();
   await new AudioContext().decodeAudioData(bytes.slice(0));
   let raw='';for(const byte of new Uint8Array(bytes))raw+=String.fromCharCode(byte);
   const name=file.name.slice(0,-4),{id}=await call_api('POST',{name,data:btoa(raw)});
   if(!saved.catalog.some(item=>item.id===id)){saved.catalog.push({id,name});choice.add(new Option(name,id))}
   choice.value=id;dirty=true;play();
  }catch(error){message('上传失败 · '+error.message)}finally{edit.disabled=false}
 };
 panel_node.addEventListener('click',event=>{if(event.target.matches('[data-audition]')){select_item(event.target.dataset.gem||event.target.dataset.priceName||event.target.textContent,true);el('name').scrollIntoView({block:'center'})}});
 call_api().then(data=>{saved=data;edit.disabled=false;list();select_item(active,false)}).catch(()=>message('音效库加载失败，请刷新页面重试'));
 return data=>{bands=data?.artifact?drop_plan(data.artifact):[];sync=data?.runner?.filter_sync;rows=data?.artifact?.rows||[];const previous=premium;premium=premium_audio(rows,data?.artifact?.thresholds?.[0]);el('limit').textContent=premium.threshold?'珍贵档 ≥ '+premium.threshold+' 崇高 · '+premium.items.length+' 项':'等待赛季行情';list();if(saved&&!dirty&&!edit.disabled&&(!player||previous.items.includes(active)!==premium.items.includes(active)))select_item(active,false)};
}
