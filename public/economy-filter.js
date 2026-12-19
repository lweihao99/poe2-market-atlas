const patch_aliases=new Map([['Crimson Copper','Sanguar Resin'],['Crimson Leather','Sanguar Thread'],['Crimson Silver','Sanguar Oil']]);
function current_filter_base(name){return patch_aliases.get(name)??name}
export const filter_categories=['Currency','Runes','Essences','SoulCores','Ritual','UniqueWeapons','UniqueArmours','UniqueAccessories','Fragments','Abyss','UncutGems','LineageSupportGems','Idols','Expedition','Delirium','Breach','Verisium','Forgemarks','UniqueFlasks','UniqueJewels','UniqueCharms','UniqueSanctumRelics','UniqueTablets','PrecursorTablets'];
export function validate_filter_settings(input_data){
 if(!input_data||typeof input_data.league!=='string'||!input_data.league.trim()||input_data.league.length>100)throw new Error('请选择赛季');
 const thresholds=input_data.thresholds??[100,10,1];
 if(!Array.isArray(thresholds)||thresholds.length!==3||thresholds.some(value_data=>!Number.isFinite(value_data)||value_data<=0||value_data>1e8)||!(thresholds[0]>thresholds[1]&&thresholds[1]>thresholds[2]))throw new Error('门槛须为从高到低的三个正数');
 const protected_bases=input_data.protected_bases??[];
 if(!Array.isArray(protected_bases)||protected_bases.length>30||protected_bases.some(base_name=>typeof base_name!=='string'||!safe_filter_name(base_name)))throw new Error('底材名称须为有效英文名称，最多 30 个');
 const craft_notes=input_data.craft_notes??default_craft_notes(input_data.league);
 if(!Array.isArray(craft_notes)||craft_notes.length>30||craft_notes.some(note=>!craft_names.has(note?.name)||!Number.isInteger(note.level)||note.level<1||note.level>100||!Number.isFinite(note.chaos)||note.chaos<=0||note.chaos>1000000))throw new Error('请填写已收录的英文底材、物等 1–100 和正数混沌价，最多 30 行');
 const auto_thresholds=input_data.auto_thresholds??(JSON.stringify(thresholds)==='[100,10,1]');
 return {league:input_data.league,craft_notes,auto_thresholds:auto_thresholds===true,thresholds,protected_bases:[...new Set(protected_bases.map(current_filter_base))],enabled:input_data.enabled===true};
}
export function safe_filter_name(name_value){return typeof name_value==='string'&&/^[A-Za-z0-9À-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ '’,:()\-]{0,119}$/.test(name_value);}
export function generate_economy_filter(settings_data,snapshots,previous_data=null,now_value=Date.now(),allow_partial=false){
 const config_data=validate_filter_settings(settings_data);
 const observed_at=new Date(now_value).toISOString();
 const missing_categories=[];
 const grouped_rows=new Map();let skipped_count=0;
 for(const category_name of filter_categories){
  const source_data=snapshots[category_name];
  if(allow_partial&&category_name!=='Currency'&&source_data?.league===config_data.league&&!source_data.data?.lines?.length){missing_categories.push(category_name);continue;}
  if(source_data?.league!==config_data.league||!Array.isArray(source_data?.data?.lines)||!source_data.data.lines.length)throw new Error(category_name+' 行情缺失或赛季不符，保留上次版本');
  const source_age=now_value-Date.parse(source_data.fetchedAt);
  if(!Number.isFinite(source_age)||source_age< -300000||source_age>7200000)throw new Error(category_name+' 行情已过期，保留上次版本');
  const market_data=source_data.data;
  const exalt_rate=market_data.core?.primary==='exalted'?1:market_data.core?.rates?.exalted;
  if(!Number.isFinite(exalt_rate)||exalt_rate<=0)throw new Error(category_name+' 缺少崇高换算，保留上次版本');
  const unique_mode=category_name.startsWith('Unique');
  const metadata_rows=new Map([...(market_data.items||[]),...(market_data.core?.items||[])].map(item_data=>[item_data.id,item_data.name]));
  const price_rows=[...market_data.lines];
  if(category_name==='Currency'&&!price_rows.some(row_data=>row_data.id===market_data.core.primary))price_rows.push({id:market_data.core.primary,primaryValue:1,volumePrimaryValue:0});
  for(const price_row of price_rows){
   if(price_row.corrupted)continue;
   const tablet=category_name==='PrecursorTablets';
   const raw_name=unique_mode||tablet?price_row.baseType:metadata_rows.get(price_row.id);
   const gem=category_name==='UncutGems'&&raw_name?.match(/^(Uncut (?:Skill|Spirit|Support) Gem) \(Level ([1-9]|1\d|20)\)$/);
   if(category_name==='UncutGems'&&!gem){skipped_count++;continue;}
   const base_name=current_filter_base(gem?gem[1]:category_name==='LineageSupportGems'&&typeof raw_name==='string'?raw_name.normalize('NFC'):raw_name);
   const gem_level=gem?Number(gem[2]):null;
   const rarity=tablet?price_row.variant:null;
   if(tablet&&!['Normal','Magic','Rare'].includes(rarity)){skipped_count++;continue;}
   // Some categories publish an older EX rate. Normalize divine-denominated
   // listings to the currency snapshot before comparing totals with one divine.
   const rate=market_data.core?.primary==='divine'?(grouped_rows.get('item:Divine Orb')?.price_exalted||exalt_rate):exalt_rate;
   const price_exalted=category_name==='Currency'&&price_row.id==='exalted'?1:price_row.primaryValue*rate;
   if(!safe_filter_name(base_name)||!Number.isFinite(price_row.primaryValue)||price_row.primaryValue<=0||!Number.isFinite(price_exalted)||price_exalted>1e12){skipped_count++;continue;}
   const row_key=(unique_mode?'unique:':'item:')+base_name+(gem_level?':level'+gem_level:rarity?':'+rarity:'');
   const uncertain=unique_mode||tablet?!(price_row.listingCount>=10):!(price_row.volumePrimaryValue>0)&&!(category_name==='Currency'&&price_row.id===market_data.core.primary);
   const old_row=grouped_rows.get(row_key);
   const best=!old_row||price_exalted>old_row.price_exalted?{key:row_key,base_name,unique_mode,price_exalted,uncertain,category:category_name,...(gem_level?{gem_level}:{}),...(rarity?{rarity}:{})}:old_row;
   if(unique_mode)best.floor_price=Math.min(price_exalted,old_row?.floor_price??price_exalted);
   grouped_rows.set(row_key,best);
  }
 }
 const same_league=previous_data?.league===config_data.league;
 const sample=[...grouped_rows.values()].filter(row=>!row.unique_mode&&!row.rarity&&!row.uncertain).map(row=>row.price_exalted).sort((a,b)=>a-b);
 const divine_price=grouped_rows.get('item:Divine Orb')?.price_exalted;
 let threshold_source='manual';
 if(config_data.auto_thresholds){
  const prior=same_league&&previous_data.auto_thresholds?previous_data.thresholds:null;
  if(!divine_price&&!prior)throw Error('神圣石汇率缺失，等待行情更新');
  if(prior&&(!divine_price||missing_categories.length||sample.length<20||sample.length<previous_data.sample_size*0.6)){
   config_data.thresholds=prior;
   threshold_source='retained';
  }else{
   threshold_source=sample.length>=20?'market':'exchange';
   const limits=[0.25,0.025,0.0025];
   const quantiles=[0.90,0.65,0.35];
   const values=limits.map((ratio,index)=>{
    const anchor=divine_price*ratio;
    const observed=sample[Math.floor((sample.length-1)*quantiles[index])];
    const target=sample.length>=20?Math.sqrt(anchor*Math.max(anchor/4,Math.min(anchor*4,observed))):anchor;
    return Number((prior?Math.max(prior[index]*0.8,Math.min(prior[index]*1.25,target)):target).toPrecision(3));
   });
   config_data.thresholds=values;
  }
 }
 const compatible=same_league&&(config_data.auto_thresholds?previous_data.auto_thresholds:!previous_data.auto_thresholds&&JSON.stringify(previous_data.thresholds)===JSON.stringify(config_data.thresholds));
 const previous_rows=new Map((compatible?previous_data.rows:[]).map(row_data=>[row_data.key,row_data]));
 const rows=[...grouped_rows.values()].map(row_data=>{
  const desired_tier=config_data.thresholds.findIndex(threshold_value=>row_data.price_exalted>=threshold_value);
  let tier=desired_tier<0?3:desired_tier;let pending_downgrade=false;
  const previous_row=previous_rows.get(row_data.key);
  if(previous_row&&tier>previous_row.tier){
   const below_buffer=row_data.price_exalted<config_data.thresholds[previous_row.tier]*0.8;
   const hourly_sample=now_value-Date.parse(previous_data.generated_at)>=3600000;
   if(row_data.uncertain||!below_buffer||!previous_row.pending_downgrade||!hourly_sample){tier=previous_row.tier;pending_downgrade=below_buffer&&!row_data.uncertain;}
  }
  const ambiguous=row_data.unique_mode&&row_data.floor_price<config_data.thresholds[0]&&tier===0;
  return {...row_data,tier,pending_downgrade,...(ambiguous?{ambiguous:true}:{})};
 });
 // A missing quote is not evidence that an item has become worthless.
 for(const previous_row of previous_rows.values())if(!grouped_rows.has(previous_row.key))rows.push({...previous_row,uncertain:true,pending_downgrade:false,missing_quote:true});
 rows.sort((left_row,right_row)=>left_row.tier-right_row.tier||right_row.price_exalted-left_row.price_exalted||left_row.key.localeCompare(right_row.key));
 if(!grouped_rows.size)throw new Error('没有可映射的掉落物品');
 const palette_rows=[['255 255 255','190 45 70','Red',45,6],['255 230 150','115 70 15','Yellow',42,2],['160 235 255','20 65 85','Cyan',38,1]];
 const rule_lines=['# Atlas PoE2 economy highlights v1','# League: '+config_data.league.replace(/[\r\n]/g,' '),'# Generated: '+observed_at,'# Source: poe.ninja public economy API; prices are estimates, not executable listings.','# No Hide rules. Unknown drops remain visible. Unique bases use the highest observed variant price.'];
 const protected_lines=[];
 for(const base_name of config_data.protected_bases)(rows.some(row=>row.base_name===base_name&&row.tier===0)?protected_lines:rule_lines).push('Show','    BaseType == "'+base_name+'"','    SetFontSize 42','    SetBorderColor 100 230 180','    SetTextColor 180 255 220','');
 for(const row_data of rows){
  if(row_data.tier===3)continue;
  const attention=row_data.tier===0&&(row_data.uncertain||row_data.ambiguous||row_data.missing_quote||row_data.price_exalted<config_data.thresholds[0]);
  row_data.alert_tier=attention?1:row_data.tier;
  const [text_color,background_color,effect_color,font_size,base_sound]=palette_rows[row_data.alert_tier];
  const sound_id=base_sound===6&&(row_data.missing_quote||row_data.price_exalted<config_data.thresholds[0])?2:base_sound;
  rule_lines.push('# '+row_data.base_name+' | '+row_data.price_exalted.toFixed(2)+' exalted'+(row_data.uncertain?' | uncertain; protected':''),'Show',...(row_data.unique_mode?['    Rarity Unique']:row_data.rarity?['    Rarity '+row_data.rarity]:[]),...(row_data.gem_level?['    GemLevel '+row_data.gem_level]:[]),'    BaseType == "'+row_data.base_name+'"','    SetFontSize '+font_size,'    SetTextColor '+text_color,'    SetBorderColor '+text_color,'    SetBackgroundColor '+background_color+' 230','    PlayEffect '+effect_color,'    MinimapIcon 1 '+effect_color+' Star','    PlayAlertSound '+sound_id+' 200','');
 }
 const overlay_text=rule_lines.concat(protected_lines).join('\n')+'\n';
 const changes=rows.filter(row_data=>!previous_rows.has(row_data.key)||previous_rows.get(row_data.key).tier!==row_data.tier).map(row_data=>({base_name:row_data.base_name,from:previous_rows.get(row_data.key)?.tier??null,to:row_data.tier}));
 return {schema_version:1,policy_version:3,craft_notes:config_data.craft_notes,auto_thresholds:config_data.auto_thresholds,threshold_source,sample_size:threshold_source==='retained'?previous_data.sample_size:sample.length,divine_price,league:config_data.league,generated_at:observed_at,thresholds:config_data.thresholds,protected_bases:config_data.protected_bases,rows,changes,skipped_count,missing_categories,sources:filter_categories.filter(category_name=>!missing_categories.includes(category_name)).map(category_name=>({category:category_name,fetched_at:snapshots[category_name].fetchedAt,source_updated_at:null})),overlay_text,filter_text:overlay_text+'# Visible fallback for everything else\nShow\n',validation:'structural_only'};
}
export function merge_filter_base(overlay_text,base_text){
 if(typeof base_text!=='string'||base_text.length>2000000||!/^\s*(Show|Hide|Minimal)(?:\s*#.*)?\s*$/m.test(base_text))throw new Error('请选择有效的 PoE 2 .filter 文件');
 if(base_text.includes('# Atlas PoE2 economy highlights v1'))throw new Error('请使用原始过滤器，避免重复叠加 Atlas 规则');
 return overlay_text+'\n# Original user filter below; its own rules and sound files are unchanged.\n'+base_text.replace(/^\uFEFF/,'');
}

export function premium_audio(rows=[],threshold){
 const items=rows.filter(row=>!row.missing_quote&&!row.uncertain&&!row.ambiguous&&!row.gem_level&&!row.rarity&&row.tier===0&&row.price_exalted>=threshold).map(row=>row.base_name);
 return {builtin:6,volume:300,items,threshold};
}

// Normal crafting bases from the bundled filter's ideal-level groups.
export const craft_priority=["Adherent Cuffs", "Akoyan Spear", "Alpha Talisman", "Ancestral Sword", "Ancestral Tiara", "Balanced Longsword", "Blacksteel Crest Shield", "Blacksteel Gauntlets", "Blacksteel Sabatons", "Bolting Quarterstaff", "Chiming Staff", "Conjurer Mantle", "Corsair Coat", "Crescent Dagger", "Cryptic Crown", "Cryptic Leggings", "Daggerfoot Shoes", "Dastard Armour", "Death Mail", "Desert Buckler", "Desolate Crossbow", "Drakeskin Boots", "Dueling Wand", "Falconer's Jacket", "Fanatic Greathammer", "Flying Spear", "Freebooter Cap", "Galvanic Wand", "Gemini Bow", "Gladiatorial Helm", "Golden Targe", "Grinning Mask", "Imperial Greathelm", "Imperial Sword", "Jade Talisman", "Maji Talisman", "Marauding Mace", "Massive Greathammer", "Massive Mitts", "Mechanised Trap", "Messer", "Obliterator Bow", "Omen Sceptre", "Paralysing Staff", "Polished Bracers", "Primed Quiver", "Rattling Sceptre", "Razor Quarterstaff", "Ritual Dagger", "Secured Wraps", "Sekhema Sandals", "Siege Crossbow", "Sinister Quarterstaff", "Sirenscale Gloves", "Skullcrusher Quarterstaff", "Sleek Jacket", "Slipstrike Vest", "Soldier Cuirass", "Storm Dagger", "Tasalian Focus", "Tasalian Greaves", "Tawhoan Tower Shield", "Trarthan Cannon", "Tyrant Blade", "Vile Robe", "Voltaic Trap", "Warlord Cuirass", "Warmonger Bow", "Withered Wand", "Wolfskin Mantle"];
// Additional client-verified equipment and jewellery names, without prices.
export const craft_names=new Set([...craft_priority,...["Altar Robe", "Amber Amulet", "Amethyst Ring", "Ancestral Mail", "Anima Quarterstaff", "Array Buckler", "Artillery Bow", "Attuned Focus", "Azure Amulet", "Barbed Spear", "Barricade Tower Shield", "Beaded Circlet", "Bloodstone Amulet", "Blunt Quiver", "Bone Raiment", "Broadhead Quiver", "Bronze Greaves", "Buckled Wraps", "Burnished Gauntlets", "Chain Tiara", "Champion Cuirass", "Changeling Talisman", "Charged Dirk", "Cinquedea", "Cleric Vestments", "Cloaked Mail", "Clockwork Trap", "Composite Bow", "Covered Sabatons", "Crescent Quarterstaff", "Crimson Amulet", "Crucible Tower Shield", "Crude Bow", "Crumbling Maul", "Crystal Focus", "Cultist Crown", "Cultist Greathammer", "Dark Blade", "Decorated Helm", "Detailed Mitts", "Distorted Amulet", "Double Belt", "Doubled Gauntlets", "Dualstring Bow", "Dyad Crossbow", "Effigial Tower Shield", "Elementalist Robe", "Elite Greathelm", "Embossed Boots", "Embroidered Gloves", "Emerald Ring", "Engraved Focus", "Esoteric Crossbow", "Execratus Hammer", "Explorer Armour", "Exquisite Vest", "Face Mask", "Familial Talisman", "Feathered Robe", "Feathered Sandals", "Feathered Tiara", "Felt Cap", "Fierce Greathelm", "Fine Belt", "Fine Bracers", "Fire Quiver", "Flamberge", "Flared Boots", "Flax Sandals", "Flexile Sabatons", "Forge Maul", "Full Plate", "Fur Plate", "Furtive Wraps", "Gauze Wraps", "Giant Maul", "Gilded Vestments", "Gilt Leggings", "Gladiator Armour", "Glorious Plate", "Gold Amulet", "Gold Ring", "Gothic Sword", "Graceful Quarterstaff", "Hardleather Coat", "Hardwood Spear", "Havoc Raiment", "Heavy Belt", "Heavy Bow", "Helix Spear", "Hermit Garb", "Hewn Mask", "Hexed Blade", "Hexer's Robe", "Hooded Mask", "Horned Crown", "Hungering Longsword", "Hunting Shoes", "Hunting Spear", "Iron Buckler", "Iron Crown", "Iron Cuirass", "Iron Greaves", "Iron Ring", "Ironclad Vestments", "Ironhead Spear", "Ironwood Shortbow", "Jade Amulet", "Jade Tiara", "Jaw Trap", "Jewelled Gloves", "Kalguuran Cuffs", "Keth Raiment", "Knight Armour", "Lace Hood", "Laced Boots", "Lamellar Mail", "Laminate Buckler", "Lapis Amulet", "Lattice Sandals", "Layered Gauntlets", "Lazuli Ring", "Leaden Greathammer", "Leather Buckler", "Leather Vest", "Leatherbound Hood", "Linen Belt", "Linen Wraps", "Lizardscale Boots", "Long Belt", "Lumbering Talisman", "Lumen Mace", "Lunar Amulet", "Mail Belt", "Mail Sabatons", "Mail Vestments", "Marabout Garb", "Maraketh Cuirass", "Monastic Garb", "Morning Star", "Mortuary Sword", "Moulded Mitts", "Nettle Talisman", "Noble Circlet", "Oak Greathammer", "Ornate Belt", "Pathfinder Coat", "Pauascale Gloves", "Pearl Ring", "Pearlescent Amulet", "Phalanx Tower Shield", "Pilgrim Vestments", "Plate Belt", "Plate Gauntlets", "Pointed Maul", "Precise Greathammer", "Prismatic Ring", "Quilted Vest", "Raider Plate", "Rawhide Belt", "Reckoner Jacket", "Recurve Bow", "Reefsteel Greaves", "Refined Trap", "Revered Vestments", "Rhoahide Coat", "Ringmail Gauntlets", "Roaring Talisman", "Rogue Armour", "Rough Greaves", "Ruby Ring", "Rusted Cuirass", "Rusted Greathelm", "Sacral Quiver", "Sacrificial Mantle", "Sapphire Ring", "Scale Mail", "Scalper's Jacket", "Scout's Vest", "Secured Leggings", "Sentinel Greathelm", "Serrated Quiver", "Shabby Hood", "Shaded Mask", "Shielded Helm", "Shortbow", "Shrouded Vest", "Silk Robe", "Silk Slippers", "Slim Mace", "Smithing Hammer", "Smooth Quarterstaff", "Smuggler Coat", "Solar Amulet", "Solid Mask", "Sombre Gloves", "Spiked Club", "Spined Bracers", "Spiral Wraps", "Spired Greathelm", "Splintered Tower Shield", "Stacked Sabatons", "Steel Plate", "Steelpoint Quarterstaff", "Steelpoint Shoes", "Stellar Amulet", "Stitched Gloves", "Stocky Mitts", "Straw Sandals", "Strider Vest", "Striking Spear", "Studded Greatclub", "Studded Sandals", "Tattered Robe", "Tempered Mitts", "Temple Maul", "Threaded Shoes", "Tideseer Mantle", "Titan Mitts", "Topaz Ring", "Torment Club", "Torn Gloves", "Totemic Greatclub", "Tribal Mask", "Twig Circlet", "Twig Focus", "Twilight Tiara", "Twisted Amulet", "Unset Ring", "Utility Belt", "Vaal Cuirass", "Vagabond Armour", "Veiled Mask", "Velour Shoes", "Velvet Cap", "Vermeil Circlet", "Vicious Talisman", "Viper Cap", "Visored Helm", "Voodoo Focus", "Votive Raiment", "War Spear", "Warden Bow", "Warpick", "Warrior Greathelm", "Waxed Jacket", "Wayfarer Jacket", "Weaver Leggings", "Wicker Tiara", "Wide Belt", "Wingbeat Talisman", "Winged Spear", "Wooden Club", "Woven Focus", "Wrapped Greathelm", "Wrapped Quarterstaff", "Wrapped Sandals", "Zealot Bow"],...["Abyssal Cuirass", "Acrid Wand", "Aegis Quarterstaff", "Akoyan Club", "Ancient Buckler", "Ancient Cuffs", "Apostle Leggings", "Ashbark Talisman", "Attuned Wand", "Austere Garb", "Barbed Bracers", "Baroque Targe", "Cavalry Boots", "Champion Helm", "Charmed Shoes", "Chronal Sceptre", "Cinched Boots", "Clasped Sceptre", "Commander Gauntlets", "Cryptic Helm", "Cultist Gauntlets", "Death Mantle", "Desert Cap", "Divine Crown", "Dragonscale Boots", "Dreaming Quarterstaff", "Elegant Crossbow", "Elegant Wraps", "Extravagant Crossbow", "Fanatic Bow", "Fang Talisman", "Faridun Mask", "Feathered Raiment", "Flexed Crossbow", "Flowing Raiment", "Fortified Hammer", "Fortress Sabatons", "Fortress Tower Shield", "Frigid Wand", "Fungal Talisman", "Gemini Crossbow", "Gleaming Cuffs", "Grand Bracers", "Grand Spear", "Guardian Bow", "Heavy Trap", "Holy Longsword", "Hook Trap", "Kamasan Tiara", "Khanda", "Leyline Focus", "Luxurious Slippers", "Masked Greathelm", "Masterwork Trap", "Midnight Dirk", "Molten Shortsword", "Noble Sabatons", "Opulent Gloves", "Ornate Greaves", "Ornate Knife", "Ornate Mitts", "Ornate Plate", "Overclad Armour", "Paragon Greathelm", "Penetrating Quiver", "Quickslip Shoes", "Rambler Jacket", "Reaping Staff", "Rending Staff", "Roaring Staff", "Ruination Maul", "Sacramental Robe", "Sacred Focus", "Saintly Crown", "Sanctified Staff", "Sandsworn Sandals", "Searing Wand", "Seastorm Mantle", "Siphoning Wand", "Soaring Mask", "Soaring Spear", "Soaring Targe", "Sorcerous Tiara", "Spectral Kris", "Spiked Spear", "Stalking Bracers", "Stalking Spear", "Stoic Sceptre", "Strife Pick", "Striking Quarterstaff", "Swiftstalker Coat", "Tawhoan Greatclub", "Temple Spear", "Temporal Blade", "Thane Mail", "Thunder Talisman", "Trapper Hood", "Utzaal Cuirass", "Vaal Crest Shield", "Vaal Gloves", "Vaal Greaves", "Vaal Mitts", "Vaal Tower Shield", "Vaal Wraps", "Vampiric Sword", "Visceral Quiver", "Volant Quiver", "Voltaic Staff", "Warlock Leggings", "Woven Cap", "Wrath Sceptre", "Wyrmscale Coat", "Adorned Coat", "Adorned Gloves", "Aegis Buckler", "Aeonic Quarterstaff", "Amphora Trap", "Anvil Maul", "Arcane Raiment", "Archon Crown", "Arsonist's Trap", "Ashen Staff", "Assassin Garb", "Belted Coat", "Blacksteel Tower Shield", "Bladed Shoes", "Bold Sabatons", "Bone Wand", "Bound Cuffs", "Bound Sandals", "Brigand Mask", "Bulwark Greaves", "Chieftain Bow", "Condemned Talisman", "Conqueror Plate", "Corvus Mantle", "Covert Hood", "Crown Mace", "Death Mask", "Destroyer Mitts", "Druidic Crown", "Druidic Focus", "Druidic Staff", "Elaborate Sandals", "Embroidered Boots", "Engraved Bracers", "Engraved Crossbow", "Enlightened Robe", "Faithful Leggings", "Flanged Mace", "Gallant Helm", "Gelid Staff", "Goliath Greathelm", "Grand Targe", "Greatsword", "Grim Gloves", "Guardian Greathelm", "Guardian Spear", "Gutspike Buckler", "Hardened Bracers", "Heroic Armour", "Honed Dagger", "Infernal Crossbow", "Intricate Crest Shield", "Intricate Crossbow", "Ironwood Greathammer", "Kalguuran Shortsword", "Knightly Mitts", "Leatherplate Boots", "Lethal Trap", "Lithe Blade", "Lunar Quarterstaff", "Machete", "Magus Tiara", "Maji Platemail", "Mammoth Targe", "Molten Hammer", "Oracular Focus", "Orichalcum Spear", "Ornate Buckler", "Ornate Gauntlets", "Ornate Longsword", "Pearl Buckler", "Pious Leggings", "Pious Quarterstaff", "Plate Piercer", "Plumed Cap", "Pronged Spear", "Pyrophyte Staff", "Righteous Cuffs", "Royal Tower Shield", "Sabre", "Sacred Maul", "Seaglass Spear", "Sekheman Crest Shield", "Shrine Sceptre", "Signet Cuffs", "Skycrown Tiara", "Spiny Talisman", "Steelmail Gauntlets", "Stout Crossbow", "Totemic Greaves", "Tournament Mail", "Toxic Quiver", "Two-Point Quiver", "Umbral Garb", "Utility Wraps", "Venerated Mantle", "Veteran Sabatons", "Volatile Wand", "Wanderer Shoes", "War Wraps", "Warbow", "Warded Helm", "Warmonger Greathelm", "Wildwood Talisman", "Zenith Vestments"]]);
// Only exact Charm base names already accepted by the bundled PoE2 filters.
export const charm_names=new Set(['Golden','Silver','Stone','Thawing','Amethyst','Dousing','Grounding','Staunching','Ruby','Antidote','Sapphire','Topaz'].map(prefix=>prefix+' Charm'));
for(const name of [...charm_names,'Tribal Bow','Scimitar','Commander Sword','Shortsword','Studded Boots','Ultimate Life Flask','Ultimate Mana Flask','Gargantuan Mana Flask','Sanctuary Sword','Glass Shank','Twilight Longsword'])craft_names.add(name);
export function default_craft_notes(league){
 return [];
}
// Unsampled estimates have stricter floors. Verified P25 bands also get silent protection.
export function craft_limits(artifact){
 const [high,medium]=artifact.thresholds;
 return [medium,medium,medium,Math.max(medium,high*.2),Math.max(medium,high*.3),Math.max(medium,high*.6)];
}
export function charm_limits(artifact){
 const [high,medium]=artifact.thresholds;
 return [medium,medium,medium,medium,medium,Math.max(medium,high*.3)];
}
function charm_plan(artifact){
 if(artifact.legacy_charms)return [];
 const [high]=artifact.thresholds;
 const floors=charm_limits(artifact);
 const rules=[];
 const quotes=(artifact.craft_quotes||[]).filter(row=>charm_names.has(row.name)&&row.listings>=10&&row.price>0);
 const known=new Set(quotes.map(row=>row.name+':'+row.level));
 const guards=new Map();
 for(const quote of quotes){
  const {name,level,upper,price}=quote;
  const sizes=floors.map(floor=>Number(price>=floor));
  if(!sizes.some(Boolean)){
   if(name==='Silver Charm'&&level<=80&&!quote.retained)rules.push({name,level,upper,price:0,source:'低价白底',sizes:[1,1,0,0,0,0],kind:'charm',rarity:'Normal',rank:4});
   continue;
  }
  const source='POE2WAY · '+quote.listings+' 条 · P25'+(quote.retained?' · 缓存':'');
  if(!quote.retained){
   // A verified medium-price base below the L6 bell threshold stays visible.
   if(!sizes[5])rules.push({name,level,upper,price:0,source:'低于本档提示线 · 静音保护',sizes:[0,0,0,0,0,1],kind:'charm',rarity:'Normal',rank:4});
   rules.push({name,level,upper,price,source,sizes,kind:'charm',rarity:'Normal',rank:price>=high?2:3});
  }
  // Protect magic drops for inspection only. A base quote says nothing about their rolls.
  rules.push({name,level,upper,price:0,source:quote.retained?'缓存保护':'魔法词缀待查',sizes,kind:'charm',rarity:quote.retained?'Normal Magic':'Magic',rank:4});
  // Missing higher bands can be very thin. Do not copy a price across ilvl
  // boundaries or override a real, cheaper band.
  if(level<81||level>=83)continue;
  for(let next=level+1;next<=83;next++){
   const key=name+':'+next;
   if(known.has(key))break;
   guards.set(key,{name,level:next,upper:next===83?null:next,price:0,sizes,kind:'charm',rarity:'Normal Magic',rank:4,source:'高物等缺样本 · 仅保护'});
  }
 }
 return [...rules,...guards.values()];
}
function season_base(artifact,name){
 return craft_names.has(name)||!!(artifact.discovery?.league===artifact.league&&artifact.discovery?.bases?.includes(name)&&safe_filter_name(name));
}
function season_watch(artifact){
 const info=artifact.discovery;
 if(!info||info.league!==artifact.league||artifact.legacy_safety)return [];
 return info.watch.filter(([name,rarity])=>safe_filter_name(name)&&(rarity===''||rarity==='Unique'));
}
function base_protections(artifact){
 return (artifact.craft_guards||[]).filter(row=>row.protected&&season_base(artifact,row.name)&&
  Number.isInteger(row.level)&&row.level>=1&&row.level<=83&&(row.upper===null||Number.isInteger(row.upper)&&row.upper>=row.level&&row.upper<=82));
}
export function craft_plan(artifact,level=1){
 const chaos=artifact.rows.find(row=>row.base_name==='Chaos Orb'&&row.category==='Currency'&&!row.missing_quote&&!row.uncertain)?.price_exalted;
 const [high,medium]=artifact.thresholds;
 const floors=craft_limits(artifact);
 const rules=new Map();
 function add(name,level,price,source,upper=null,kind='market'){
  if(!season_base(artifact,name)||!Number.isInteger(level)||level<1||level>100)return;
  const rank=price>=high?2:price>=Math.max(medium,high*.5)?3:4;
  const sizes=floors.map((floor,index)=>Number(kind==='priority'?index<3:
   kind==='manual'||name==='Greatsword'||price>=floor||kind==='verified'&&price>=medium));
  rules.set(name+':'+level+':'+(upper||''),{name,level,upper,price,source,rank,sizes,kind});
 }
 for(const name of craft_priority)add(name,82,0,'优先底材',null,'priority');
 add('Greatsword',1,0,'全物等保护',null,'watch');
 for(const item of artifact.craft_notes??default_craft_notes(artifact.league))add(item.name,item.level,chaos?chaos*item.chaos:0,'手动参考 '+item.chaos+' C',null,'manual');
 for(const quote of artifact.craft_quotes||[]){
  if(charm_names.has(quote.name))continue;
  if(quote.price>=medium||rules.has(quote.name+':'+quote.level+':')||quote.name==='Greatsword'){
   const source=quote.band?'POE2WAY · '+quote.listings+' 条 · P25'+(quote.retained?' · 缓存':''):'市场报价';
   add(quote.name,quote.level,quote.price,source,quote.upper,quote.retained?'cached':quote.band&&quote.listings>=10?'verified':'market');
  }
 }
 const safety=base_protections(artifact).map(row=>({
  name:row.name,level:row.level,upper:row.upper,rank:4,price:0,kind:'guard',rarity:charm_names.has(row.name)?'Normal Magic':'Normal',
  sizes:[1,1,1,1,1,1],source:row.provider==='n82'?'Meet the Market · 82 白底最低挂价 '+Number(row.price.toPrecision(4))+' EX · '+row.listings+' 条 · 仅保护':'同赛季历史高价 · 暂无新报价'
 }));
 const guarded=new Set(safety.map(rule=>rule.name+':'+rule.level));
 const active=[...charm_plan(artifact),...rules.values()].filter(rule=>!guarded.has(rule.name+':'+rule.level)||rule.kind==='manual'||rule.kind==='watch');
 return [...safety,...active].map(rule=>{
  if(rule.kind==='cached')return {...rule,rank:4,price:0,sizes:[1,1,1,1,1,1]};
  if(!artifact.divine_price||rule.price<artifact.divine_price||rule.kind==='manual'||artifact.legacy_charms)return rule;
  const [peak,major]=drop_limits(artifact).bands;
  return {...rule,rank:rule.price>=peak?0:rule.price>=major?1:2,divine:rule.price<major};
 }).filter(rule=>level===0||rule.sizes[level-1]).sort((a,b)=>a.name.localeCompare(b.name)||b.level-a.level||(a.upper||101)-(b.upper||101));
}

// Separate the market valuation from the six installation thresholds.
export function drop_limits(artifact){
 const [high,medium,low]=artifact.thresholds;
 const divine=artifact.divine_price||high*2;
 const major=divine*5;
 return {material_focus:Math.sqrt(high*medium),material_watch:Math.sqrt(medium*low),bands:[Math.max(major*2,divine*50),major,high,medium,low],
  floors:[low,Math.min(medium,low*1.5),Math.min(medium,low*2.5),Math.min(medium,low*5),medium,Math.max(medium,high*0.4)]};
}
export const drop_styles=[
 ['255 240 162','70 12 95','Pink',45,'0 Pink Pentagon',9,300],
 ['255 255 255','163 21 51','Red',45,'0 Red Star',10,300],
 ['28 14 9','255 194 82','Orange',45,'0 Orange Pentagon',5,200],
 ['255 236 173','86 55 13','Yellow',42,'1 Yellow Diamond',2,145],
 ['160 235 255','20 65 85','Cyan Temp',38,'1 Cyan Triangle',1,80]
];
const divine_style=['255 250 255','97 35 159','Purple',45,'0 Purple Triangle',6,300];
// Colour and sound convey value. Shape carries the category at every rank.
function drop_shape(row){
 if(row.unique_mode)return 'Diamond';
 if(row.gem_level||['UncutGems','LineageSupportGems'].includes(row.category))return 'Triangle';
 if(['Fragments','UniqueTablets','PrecursorTablets'].includes(row.category))return 'Hexagon';
 if(['Currency','Verisium'].includes(row.category))return 'Star';
 return 'Circle';
}
export function is_catalyst(row){
 return !row.unique_mode&&!row.rarity&&!row.gem_level&&row.base_name?.endsWith(' Catalyst');
}
// Last level with an unconditional Show in the bundled L1–L6 filters.
// A below-floor label must not restore a low-value item hidden by strictness.
const quiet_until={"Adept Rune":3,"Ancient Diluted Liquid Greed":5,"Ancient Diluted Liquid Guilt":5,"Ancient Liquid Despair":5,"Ancient Liquid Disgust":5,"Ancient Liquid Envy":5,"Ancient Liquid Paranoia":5,"Ancient Rune of Animosity":5,"Ancient Rune of Control":5,"Ancient Rune of Prowess":5,"Ancient Rune of Retaliation":5,"Ancient Rune of Shattering":5,"Arcanist's Etcher":5,"Armourer's Scrap":5,"Artificer's Orb":5,"Artificer's Shard":1,"Blacksmith's Whetstone":5,"Body Rune":3,"Chance Shard":5,"Desert Rune":3,"Diluted Liquid Greed":5,"Diluted Liquid Guilt":5,"Diluted Liquid Ire":4,"Expansive Alloy":5,"Glacial Rune":3,"Glassblower's Bauble":5,"Gnawed Jawbone":5,"Gnawed Rib":5,"Greater Adept Rune":5,"Greater Body Rune":4,"Greater Charging Rune":5,"Greater Desert Rune":5,"Greater Glacial Rune":5,"Greater Inspiration Rune":4,"Greater Iron Rune":5,"Greater Mind Rune":4,"Greater Orb of Augmentation":5,"Greater Orb of Transmutation":5,"Greater Rebirth Rune":4,"Greater Resolve Rune":5,"Greater Robust Rune":5,"Greater Stone Rune":4,"Greater Storm Rune":5,"Inspiration Rune":3,"Iron Rune":3,"Lesser Adept Rune":3,"Lesser Body Rune":3,"Lesser Desert Rune":3,"Lesser Essence of Abrasion":5,"Lesser Essence of Alacrity":5,"Lesser Essence of Command":5,"Lesser Essence of Electricity":5,"Lesser Essence of Enhancement":5,"Lesser Essence of Flames":5,"Lesser Essence of Grounding":5,"Lesser Essence of Haste":5,"Lesser Essence of Ice":5,"Lesser Essence of Insulation":5,"Lesser Essence of Opulence":5,"Lesser Essence of Ruin":5,"Lesser Essence of Seeking":5,"Lesser Essence of Sorcery":5,"Lesser Essence of Thawing":5,"Lesser Essence of the Body":5,"Lesser Essence of the Infinite":5,"Lesser Essence of the Mind":5,"Lesser Glacial Rune":3,"Lesser Inspiration Rune":3,"Lesser Iron Rune":3,"Lesser Jeweller's Orb":5,"Lesser Mind Rune":3,"Lesser Rebirth Rune":3,"Lesser Resolve Rune":3,"Lesser Robust Rune":3,"Lesser Stone Rune":3,"Lesser Storm Rune":3,"Lesser Ward Rune":3,"Liquid Envy":5,"Liquid Paranoia":5,"Medved's Crest of the Circle":5,"Mind Rune":3,"Omen of the Liege":5,"Orb of Alchemy":5,"Orb of Augmentation":3,"Orb of Transmutation":3,"Rebirth Rune":3,"Regal Orb":5,"Resolve Rune":3,"Robust Rune":3,"Rune of Confrontation":5,"Rune of Consistency":5,"Rune of Reach":5,"Rune of Vital Flame":5,"Rune of the Hunt":5,"Runic Alloy":5,"Scroll of Wisdom":1,"Stone Rune":3,"Storm Rune":3,"Thaumaturgic Flux (Level 15)":5,"Thaumaturgic Flux (Level 16)":5,"Thaumaturgic Flux (Level 18)":5,"Transmutation Shard":1,"Verisium":5,"Vorana's Crest of the Scythe":5,"Ward Rune":3,"Warding Rune of Annihilation":5,"Warding Rune of Courage":5,"Warding Rune of Desperation":5,"Warding Rune of Disintegration":5,"Warding Rune of Hollowing":5,"Warding Rune of Protection":5,"Warding Rune of Salvaging":5,"Warding Rune of Symbiosis":5};
// Exact exceptions in the bundled L5/L6 bases. Only adjust ordinary drops
// that would otherwise be shown with a full-volume fallback.
const hidden_unique_l5=new Set(["Acrid Wand", "Aged Cuffs", "Ancient Visor", "Ashen Staff", "Assassin Garb", "Attuned Wand", "Beaded Circlet", "Blazon Crest Shield", "Blunt Quiver", "Bone Raiment", "Bone Wand", "Braced Sabatons", "Braced Tower Shield", "Chain Mail", "Changeling Talisman", "Cleric Vestments", "Cloaked Mail", "Covered Sabatons", "Cowled Helm", "Crescent Targe", "Crumbling Maul", "Crystal Focus", "Cultist Crown", "Cultist Greathammer", "Dyad Crossbow", "Effigial Tower Shield", "Elementalist Robe", "Elite Greathelm", "Embossed Boots", "Engraved Focus", "Familial Talisman", "Feathered Robe", "Feathered Tiara", "Felled Greatclub", "Fire Quiver", "Firm Bracers", "Flanged Mace", "Forge Maul", "Fur Plate", "Gelid Staff", "Gothic Quarterstaff", "Guarded Helm", "Hardwood Spear", "Hardwood Targe", "Hewn Mask", "Hexer's Robe", "Horned Crown", "Hunting Spear", "Intricate Gloves", "Ironhead Spear", "Jingling Crest Shield", "Kalguuran Cuffs", "Kalguuran Forgehammer", "Keth Raiment", "Knight Armour", "Laced Boots", "Leather Buckler", "Linen Wraps", "Lizardscale Boots", "Long Quarterstaff", "Lumbering Talisman", "Makeshift Crossbow", "Nettle Talisman", "Oak Greathammer", "Omen Sceptre", "Ornate Buckler", "Painted Tower Shield", "Plate Gauntlets", "Plated Buckler", "Pyrophyte Staff", "Quilted Vest", "Raider Plate", "Rattling Sceptre", "Recurve Bow", "Ridged Buckler", "Ringmail Gauntlets", "Rogue Armour", "Rough Greaves", "Rusted Cuirass", "Rusted Greathelm", "Scout's Vest", "Shabby Hood", "Shielded Helm", "Sigil Crest Shield", "Silk Slippers", "Slim Mace", "Smithing Hammer", "Soldier Greathelm", "Spiked Buckler", "Splintered Tower Shield", "Steel Plate", "Steelpoint Quarterstaff", "Stitched Gloves", "Straw Sandals", "Studded Greatclub", "Suede Bracers", "Temple Maul", "Tense Crossbow", "Threaded Shoes", "Tideseer Mantle", "Tonal Focus", "Toxic Quiver", "Twig Circlet", "Twig Focus", "Vagabond Armour", "Veiled Mask", "Velour Shoes", "Vicious Talisman", "Visored Helm", "Voltaic Staff", "Votive Raiment", "War Spear", "Warden Bow", "Warpick", "Wicker Tiara", "Withered Wand", "Wooden Buckler", "Wooden Club", "Woven Focus", "Wrapped Quarterstaff", "Zealot Bow"]);
const hidden_unique_l6=new Set(["Abyssal Signet", "Amethyst Ring", "Amphora Relic", "Ancient Mail", "Antler Focus", "Artillery Bow", "Barbed Spear", "Barricade Tower Shield", "Bolstered Mitts", "Broadhead Quiver", "Bronze Greaves", "Chiming Staff", "Closed Helm", "Coffer Relic", "Composite Bow", "Crescent Quarterstaff", "Delirium Tablet", "Double Belt", "Doubled Gauntlets", "Emblem Crest Shield", "Execratus Hammer", "Explorer Armour", "Forked Spear", "Full Plate", "Gold Amulet", "Grand Cuisses", "Grand Manchettes", "Grand Visage", "Havoc Raiment", "Heavy Crown", "Helix Spear", "Hermit Garb", "Hooded Mask", "Hunter Hood", "Iron Buckler", "Iron Cuirass", "Iron Greaves", "Iron Ring", "Jade Tiara", "Lapis Amulet", "Leaden Greathammer", "Leather Vest", "Linen Belt", "Long Belt", "Magus Tiara", "Mail Belt", "Mail Sabatons", "Mail Vestments", "Maraketh Cuirass", "Martyr Crown", "Omen Crest Shield", "Overseer Tablet", "Pathfinder Coat", "Pauascale Gloves", "Pelage Targe", "Penetrating Quiver", "Plate Belt", "Plated Mace", "Plated Vestments", "Pointed Maul", "Rampart Tower Shield", "Rawhide Belt", "Rope Cuffs", "Ruby Ring", "Sacral Quiver", "Seal Relic", "Secured Leggings", "Serpentscale Coat", "Shaman Mantle", "Shortbow", "Shrouded Vest", "Silk Robe", "Solid Mask", "Sombre Gloves", "Spiked Club", "Spined Bracers", "Stacked Sabatons", "Stone Tower Shield", "Strider Vest", "Studded Vest", "Tapestry Relic", "Tempered Mitts", "Tenebrous Crown", "Titan Mitts", "Topaz Ring", "Torn Gloves", "Transcendent Mana Flask", "Ultimate Life Flask", "Vaal Cuirass", "Venerable Defender", "Visceral Quiver", "Volatile Wand", "Voodoo Focus", "Warrior Greathelm", "Wayfarer Jacket", "Wide Belt", "Wrapped Greathelm", "Wrapped Sandals"]);
const shown_runes_l6=new Set(["Ancient Rune of Blades", "Ancient Rune of Decay", "Ancient Rune of Detonation", "Ancient Rune of Discovery", "Ancient Rune of Dueling", "Ancient Rune of Extraction", "Ancient Rune of Mechanism", "Ancient Rune of Splinters", "Ancient Rune of Witchcraft", "Ancient Rune of the Horde", "Ancient Rune of the Titan", "Betrayal of Aldur", "Breath of Aldur", "Countess Seske's Rune of Archery", "Courtesan Mannan's Rune of Cruelty", "Craiceann's Rune of Recovery", "Craiceann's Rune of Warding", "Emergent Instinct", "Farrul's Rune of Grace", "Farrul's Rune of the Chase", "Farrul's Rune of the Hunt", "Fenumus' Rune of Agony", "Fenumus' Rune of Draining", "Fenumus' Rune of Spinning", "Greater Rune of Tithing", "Greater Ward Rune", "Hedgewitch Assandra's Rune of Wisdom", "Ire of Aldur", "Lady Hestra's Rune of Winter", "Medved's Tending", "Passion of Aldur", "Rune of Accumulation", "Rune of Culmination", "Rune of Foundations", "Rune of Liberation", "Rune of Renown", "Rune of Vitality", "Rune of the Blossom", "Rune of the Prism", "Saqawal's Rune of Erosion", "Saqawal's Rune of Memory", "Saqawal's Rune of the Sky", "Thane Girt's Rune of Wildness", "Thane Grannell's Rune of Mastery", "Thane Leld's Rune of Spring", "Thane Myrk's Rune of Summer", "The Greatwolf's Rune of Claws", "The Greatwolf's Rune of Willpower", "Thrud's Might", "Uhtred's Sidereus", "Vorana's Carnage", "Warding Rune of Armature", "Warding Rune of Bodyguards", "Warding Rune of Equinox", "Warding Rune of Glancing", "Warding Rune of Heart", "Warding Rune of Nourishment", "Warding Rune of Obsession", "Warding Rune of Reinforcement", "Warding Rune of Stability"]);
const dedicated_voices=new Set(["Scroll of Wisdom","Divine Orb","Mirror of Kalandra","Perfect Jeweller's Orb","Orb of Annulment","Chaos Orb","Gemcutter's Prism","Exalted Orb","Vaal Orb","Orb of Alchemy","Regal Orb"]);
const stack_markets=new Set(['Currency','Essences','Breach','Delirium','Verisium','Forgemarks','Expedition','Abyss','Fragments','Ritual','Runes','SoulCores']);
function audit_sample(row){
 const reliable=!row.uncertain&&!row.missing_quote&&!row.ambiguous;
 const stack=reliable&&!row.unique_mode&&!row.gem_level&&!row.rarity&&(is_catalyst(row)||stack_markets.has(row.category));
 const price=row.price_exalted;
 const sound_price=reliable?Math.min(price,row.floor_price??price):0;
 return [row.base_name,row.category,row.unique_mode?'Unique':row.rarity||'',row.gem_level||0,price,sound_price,stack?(row.category==='Verisium'?5000:1000):1];
}
export function audit_samples(artifact){
 const bases=(artifact.craft_quotes||[]).filter(row=>!row.retained&&row.listings>=10&&row.band&&season_base(artifact,row.name))
  .map(row=>[row.name,'Base','Normal',0,row.price,row.price,1,row.level,row.upper||100]);
 const guards=base_protections(artifact).map(row=>[row.name,'Reference','Normal',0,0,0,1,row.level,row.upper||100]);
 return artifact.rows.map(audit_sample).concat(bases,guards,season_watch(artifact).map(([name,rarity])=>[name,'Reference',rarity,0,0,0,1]));
}

// Check first matches independently of tier smoothing and strictness masks.
// A failed value band is rebuilt only for that item, quantity and level.
export function audit_value_plan(artifact,plan,report={}){
 const divine=artifact.divine_price;
 if(!(divine>0)||artifact.legacy_bands||artifact.legacy_audio)return plan;
 const medium=Math.min(artifact.thresholds[1],divine);
 const groups=new Map();
 for(const rule of plan){
  if(!groups.has(rule.row))groups.set(rule.row,[]);
  groups.get(rule.row).push(rule);
 }
 const repaired=[];
 const checks=Array(6).fill(0);
 let fixed=0;
 for(const row of artifact.rows){
  const [name,,rarity,gem,price,sound_price,cap]=audit_sample(row);
  if(!safe_filter_name(name)||!Number.isFinite(price)||price<=0)continue;
  const rules=groups.get(row)||[];
  const quantities=new Set([1]);
  if(sound_price)for(const factor of [medium/divine,1,5,50]){
   const edge=Math.ceil(divine*factor/sound_price-1e-10);
   if(edge<=cap){quantities.add(Math.max(1,edge));if(edge>1)quantities.add(edge-1);}
  }
  for(const entry of rules)for(const size of entry.sizes)if(size>0)quantities.add(size);
  const ordered=[...quantities].sort((a,b)=>a-b);
  function expected(qty){
   const ratio=sound_price*qty/divine+1e-10;
   return ratio>=50?9:ratio>=5?10:ratio>=1?6:0;
  }
  function mismatch(index,qty){
   const hit=rules.find(rule=>rule.sizes[index]&&rule.sizes[index]<=qty);
   const target=expected(qty);
   if(!hit)return price*qty>=medium-1e-9||target!==0;
   const actual=[6,8,9,10].includes(hit.sound_id)?hit.sound_id:0;
   return target!==actual;
  }
  for(let index=0;index<6;index++){
   checks[index]+=ordered.length;
   if(!ordered.some(qty=>mismatch(index,qty)))continue;
   fixed++;
   // Preserve unrelated lower-price cues, but never let a misplaced
   // premium sound or a lower band shadow a repaired stack threshold.
   for(const entry of rules){
    const qty=entry.sizes[index];
    if(qty&&[6,8,9,10].includes(entry.sound_id)&&entry.sound_id!==expected(qty))entry.sizes[index]=0;
   }
   for(const qty of ordered){
    const tone=expected(qty);
    if(!mismatch(index,qty))continue;
    const rank=tone===9?0:tone===10?1:tone===6?2:3;
    const [fg,bg,effect,font,icon,,volume]=tone===6?divine_style:drop_styles[rank];
    const shape=drop_shape(row);
    const sizes=Array(6).fill(0);
    sizes[index]=qty;
    const lines=['Show',...(rarity?['    Rarity '+rarity]:[]),...(gem?['    GemLevel '+gem]:[]),
     '    BaseType == "'+name+'"','    SetFontSize '+font,'    SetTextColor '+fg,'    SetBorderColor '+fg,
     '    SetBackgroundColor '+bg+' 245','    PlayEffect '+effect,'    MinimapIcon '+icon.replace(/\w+$/,shape),
     '    PlayAlertSound '+(tone||2)+' '+(tone?volume:95)];
    const replacement={name,row,rank,sizes,lines,shape,loudness:tone?volume:95,sound_id:tone||2,style:tone===6?'divine':rank};
    if(tone)rules.unshift(replacement);
    else{
     if(price*qty<artifact.thresholds[0]){
      replacement.lines=lines.slice(0,-3);
      Object.assign(replacement,{sound_id:null,style:'watch',loudness:0});
     }
     rules.push(replacement);
    }
   }
   if(ordered.some(qty=>mismatch(index,qty)))throw Error('过滤器自动修复后复查未通过，保留上一版');
  }
  for(const rule of rules)if(rule.sizes.some(Boolean))repaired.push(rule);
 }
 Object.assign(report,{checks,fixed});
 return repaired;
}

export function drop_plan(artifact,custom=[],report={}){
 const {bands,floors,material_focus,material_watch}=drop_limits(artifact);
 const keep=new Set([...custom,...(artifact.protected_bases||[])]);
 const plan=[];
 const extended=!artifact.legacy_bands;
 const discovery=artifact.discovery?.league===artifact.league?artifact.discovery:null;
 const discovered=new Set([...(discovery?.added||[]),...(discovery?.from_db||[])]);

 for(const row of artifact.rows){
  const {base_name:name,price_exalted:price}=row;
  if(!safe_filter_name(name)||!Number.isFinite(price)||price<=0)continue;
  const lineage=row.category==='LineageSupportGems';
  const catalyst=is_catalyst(row);
  const material=catalyst||(['Essences','Runes','SoulCores'].includes(row.category)&&!row.unique_mode&&!row.rarity&&!row.gem_level);
  const stack=(catalyst||stack_markets.has(row.category))&&!row.unique_mode&&!row.gem_level&&!row.rarity&&!row.missing_quote&&!row.uncertain;
  const cap=stack?(row.category==='Verisium'?5000:1000):1;
  const shared_divine=row.unique_mode&&row.floor_price<artifact.divine_price&&price>=artifact.divine_price;
  const sound_price=row.unique_mode&&row.floor_price>0?Math.min(price,row.floor_price):price;
  const single=shared_divine?3:row.tier===3?5:row.tier===0&&(row.missing_quote||row.uncertain||row.ambiguous||price<bands[2])?3:row.tier===0?(sound_price>=bands[0]?0:sound_price>=bands[1]?1:2):row.tier+2;
  const last=floors.map(()=>Infinity);
  // Evaluate the most valuable stack first, with independent cutoffs for each L1–L6 file.
  const reliable=!row.uncertain&&!row.missing_quote&&!row.ambiguous;
  const extended_value=extended&&reliable&&!shared_divine;
  const charm=row.category==='UniqueCharms'&&row.unique_mode&&charm_names.has(name);
  const fallback=row.unique_mode||row.gem_level||row.category==='PrecursorTablets'||discovered.has(name)&&!reliable;
  const steps=shared_divine?[]:[0,1];
  if(extended_value&&artifact.divine_price>0)steps.push('divine');
  steps.push(2);
  const trusted_gem=lineage&&!row.uncertain&&!row.missing_quote&&!row.ambiguous;
  if(extended_value||(material&&stack&&!row.ambiguous)||trusted_gem)steps.push('focus');
  steps.push(3,4);
  // A bloodline gem is always a single drop. Stop the base filter's full-volume
  // fallback below the selected floor, keeping the gem visible on every level.
  const quiet_market=extended_value&&!dedicated_voices.has(name)&&(stack||row.category==='Idols');
  if(((material||quiet_market)&&!keep.has(name))||lineage||charm||fallback){
   if((catalyst&&stack)||trusted_gem||quiet_market||charm||fallback)steps.push('watch');
   steps.push('quiet');
  }
  for(const step of steps){
   const focus=step==='focus',quiet_label=step==='quiet'||step==='watch';
   const rank=step==='divine'?2:focus?3:quiet_label?4:step;
   if(rank>single&&!quiet_label)continue;
   const sizes=floors.map((floor,index)=>{
    // The strict rune base has intentional Hide rules. Don't turn those back on.
    if(quiet_label&&(charm||price<bands[3])&&!(discovered.has(name)&&!reliable)){
      if(row.unique_mode&&((index>=4&&hidden_unique_l5.has(name))||(index===5&&hidden_unique_l6.has(name))))return 0;
      if(row.gem_level&&index===5)return 0;
      if(row.category==='Runes'&&index===5){if(!shown_runes_l6.has(name))return 0;}
      else if(index>=(quiet_until[name]??6))return 0;
     }
    if(fallback&&!quiet_label&&row.tier!==0&&!keep.has(name)&&price<floor&&price<artifact.divine_price)return 0;
    const allowed=rank===single&&(rank<3||price>=floor||keep.has(name)||row.tier===0);
    const threshold=step==='divine'?artifact.divine_price:rank<2?bands[rank]:focus?Math.max(material_focus,floor):step==='watch'?material_watch:Math.max(bands[rank],floor);
    const needed=Math.ceil(threshold/sound_price-1e-10);
    const exact_band=step==='divine'||focus||step==='watch'||(rank<2&&extended_value);
    const qty=step==='quiet'?1:exact_band?Math.max(1,needed):allowed?1:stack?Math.max(2,needed):0;
    if(!qty||qty>cap||qty>=last[index])return 0;
    last[index]=qty;
    return qty;
   });
   if(!sizes.some(Boolean))continue;
   const divine_gem=step==='divine'||((trusted_gem||extended_value)&&rank===2&&artifact.divine_price>0&&price>=artifact.divine_price&&!artifact.legacy_audio);
   const [fg,bg,effect,font,icon,sound,volume]=divine_gem?
    divine_style:focus?
    ['255 252 211','138 62 8','Yellow',44,'1 Yellow Circle',4,170]:drop_styles[rank];
   const shape=drop_shape(row);
   const marker=icon.replace(/\w+$/,shape);
   const quiet=rank===4&&shape==='Circle';
   const soft=rank===3&&(row.ambiguous||row.uncertain||row.missing_quote||shared_divine);
   const loudness=quiet_label?0:quiet?55:soft?95:volume;
   const lines=['Show',...(row.unique_mode?['    Rarity Unique']:row.rarity?['    Rarity '+row.rarity]:[]),
    ...(row.gem_level?['    GemLevel '+row.gem_level]:[]),'    BaseType == "'+name+'"',
    '    SetFontSize '+font];
   if(quiet_label){
    if(row.unique_mode&&!charm&&price<bands[3]&&!artifact.legacy_safety){
     lines.splice(2,0,'    Corrupted False','    Mirrored False','    Quality <= 20','    Sockets 0');
    }
    const watch=step==='watch';
    lines.push('    SetTextColor '+(watch?'156 214 223':'155 164 174'),'    SetBorderColor '+(watch?'56 115 131':'62 73 86'),'    SetBackgroundColor 12 23 32 220');
   }else{
    lines.push('    SetTextColor '+fg,'    SetBorderColor '+(rank===2?'255 247 195':focus?'255 186 70':fg),
     '    SetBackgroundColor '+bg+' 245','    PlayEffect '+effect,'    MinimapIcon '+marker,
     '    PlayAlertSound '+sound+' '+loudness);
   }
   plan.push({name,row,rank,sizes,lines,shape,loudness,sound_id:quiet_label?null:sound,style:divine_gem?'divine':typeof step==='string'?step:rank});
  }
 }
 return audit_value_plan(artifact,plan,report);
}
export function render_drops(artifact,level=1,custom=[],wire=false){
 if(artifact.policy_version!==3)return artifact.overlay_text;
 const lines=artifact.overlay_text.split('\n').slice(0,5);
 lines.push('# Atlas value bands v2','');
 for(const rule of craft_plan(artifact,wire?0:level)){
  const [fg,bg,effect,font,icon,sound,volume]=rule.divine?divine_style:drop_styles[rule.rank];
  // A 0/1 mask is understood by the existing desktop installer on all six levels.
  lines.push(wire?'# Quantities '+rule.sizes.join(','):'# Craft base','Show','    Rarity '+(rule.rarity||'Normal'));
  if((rule.kind==='verified'||rule.kind==='market'||rule.kind==='guard')&&!artifact.legacy_safety){
   lines.push('    Corrupted False','    Mirrored False');
   if(rule.rank===4&&rule.kind!=='guard')lines.push('    Quality <= 20','    Sockets <= 1');
  }
  if(rule.kind==='charm'){
   lines.push('    Corrupted False','    Mirrored False');
   // Leave the built-in high-quality and exceptional protections intact.
   if(rule.rank>2)lines.push('    Quality <= '+(rule.level>=82?17:20));
  }
  if(rule.level>1)lines.push('    ItemLevel >= '+rule.level);
  if(rule.upper)lines.push('    ItemLevel <= '+rule.upper);
  lines.push('    BaseType == "'+rule.name+'"');
  if(rule.rank===4){
   // A selected base without a strong quote must not look or sound like a jackpot.
   lines.push('    SetFontSize 38','    SetTextColor 175 220 213','    SetBorderColor 52 134 125','    SetBackgroundColor 10 34 36 220',...(rule.kind==='charm'?['    DisableDropSound True']:[]),'');
  }else{
   // Exact market bases use the same value colours as other priced drops.
   lines.push('    SetFontSize '+font,'    SetTextColor '+fg,'    SetBorderColor '+(rule.rank===2?'255 247 195':fg),
    '    SetBackgroundColor '+bg+' 245','    PlayEffect '+effect,'    MinimapIcon '+icon.replace(/\w+$/,'Square'),'    PlayAlertSound '+sound+' '+volume,'    DisableDropSound True','');
  }
 }
 for(const entry of drop_plan(artifact,custom)){
  const size=entry.sizes[level-1];
  if(!size&&!wire)continue;
  if(wire)lines.push('# Quantities '+entry.sizes.join(','));
  lines.push('Show');
  if(size>1||(!size&&wire&&Math.max(...entry.sizes)>1))lines.push('    StackSize >= '+(size||Math.max(...entry.sizes)));
  lines.push(...entry.lines.slice(1),'    DisableDropSound True','');
 }
 for(const [name,rarity] of season_watch(artifact)){
  lines.push('# New season · no quote','Show',...(rarity?['    Rarity Unique']:[]),'    BaseType == "'+name+'"',
   '    SetFontSize 38','    SetBorderColor 52 134 125','    SetTextColor 175 220 213','    SetBackgroundColor 10 34 36 220','    DisableDropSound True','');
 }
 for(const name of artifact.protected_bases||[]){
  if(artifact.excluded_bases?.includes(name)||!safe_filter_name(name))continue;
  lines.push('Show','    BaseType == "'+name+'"','    SetFontSize 42','    SetBorderColor 100 230 180','    SetTextColor 180 255 220','');
 }
 return lines.join('\n')+'\n';
}
