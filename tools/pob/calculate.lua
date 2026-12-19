local json_lib = require('dkjson')
local input_file = assert(io.open(input_path, 'r'))
local request_data = assert(json_lib.decode(input_file:read('*a')))
input_file:close()
loadBuildFromXML(request_data.xml, request_data.name)
build.calcsTab:BuildOutput()
local calculate_item, baseline_output = build.calcsTab:GetMiscCalculator()
local function copy_stats(output_data)
  local stats_data = {}
  for stat_name, stat_value in pairs(output_data) do
    if (type(stat_value) == 'number' and stat_value == stat_value and math.abs(stat_value) < 1e100) or type(stat_value) == 'boolean' then
      stats_data[stat_name] = stat_value
    end
  end
  return stats_data
end
local result_data = {baseline=copy_stats(baseline_output), candidates={}, equipped={}, errors={}}
-- Paths come from the installed engine's allocation graph, never from node-count guesses.
local growth_data = {paths={}, probes={}, errors={}, considered=0, limit=48}
result_data.growth = growth_data
-- Evaluate each enabled group independently. Restore the exact build before scoring gear.
local original_group = build.mainSocketGroup
local reserved_groups = {}
local skill_audit = {selected=original_group,groups={},main_dps=build.calcsTab.mainOutput.TotalDPS,main_combined=build.calcsTab.mainOutput.CombinedDPS,main_ehp=build.calcsTab.mainOutput.TotalEHP}
growth_data.skill_audit = skill_audit
for index, group in ipairs(build.skillsTab.socketGroupList) do
  if index <= 24 and group.enabled ~= false then
    local gem = group.gemList and group.gemList[1]
    local row = {index=index,name=group.displayLabel or (gem and gem.nameSpec) or group.label or tostring(index)}
    local ok, output = pcall(calculate_item,{mainSocketGroup=index},false)
    if ok and output then
      row.total=output.TotalDPS
      row.combined=output.CombinedDPS
    end
    if (result_data.baseline.SpiritUnreserved or 0)<0 and index~=original_group then
      local enabled = group.enabled
      group.enabled=false
      local check_ok, after=pcall(function()
        build.calcsTab:BuildOutput()
        local _, stats=build.calcsTab:GetMiscCalculator()
        return copy_stats(stats)
      end)
      group.enabled=enabled
      build.mainSocketGroup=original_group
      if check_ok and after.SpiritUnreserved and after.SpiritUnreserved>result_data.baseline.SpiritUnreserved then
        table.insert(reserved_groups,row)
        row.remaining=after.SpiritUnreserved
        row.after_dps=after.CombinedDPS
        row.after_ehp=after.TotalEHP
      end
    end
    table.insert(skill_audit.groups,row)
  end
end
local solved = false
for _, row in ipairs(reserved_groups) do if row.remaining>=0 then solved=true end end
if not solved then
  for i=1, math.min(4,#reserved_groups) do
    for j=i+1,math.min(4,#reserved_groups) do
      local first, second=reserved_groups[i],reserved_groups[j]
      local a,b=build.skillsTab.socketGroupList[first.index],build.skillsTab.socketGroupList[second.index]
      local old_a,old_b=a.enabled,b.enabled
      a.enabled,b.enabled=false,false
      local ok,after=pcall(function()
        build.calcsTab:BuildOutput()
        local _,stats=build.calcsTab:GetMiscCalculator()
        return copy_stats(stats)
      end)
      a.enabled,b.enabled=old_a,old_b
      build.mainSocketGroup=original_group
      if ok and after.SpiritUnreserved then
        table.insert(skill_audit.groups,{name=first.name..' + '..second.name,remaining=after.SpiritUnreserved,after_dps=after.CombinedDPS,after_ehp=after.TotalEHP})
      end
    end
  end
end
build.mainSocketGroup=original_group
build.calcsTab:BuildOutput()
calculate_item, baseline_output = build.calcsTab:GetMiscCalculator()
for _, key in ipairs({'TotalDPS','TotalEHP','SpiritUnreserved'}) do
  assert(math.abs((baseline_output[key] or 0)-(result_data.baseline[key] or 0))<0.001,'Skill audit changed baseline: '..key)
end
local path_targets = {}
local bucket_counts = {0,0,0}
for _, node_data in pairs(build.spec.nodes) do
  if not node_data.alloc and not node_data.ascendancyName and (node_data.type == 'Normal' or node_data.type == 'Notable') and (node_data.pathDist or 1000) <= 5 then
    table.insert(path_targets,node_data)
  end
end
table.sort(path_targets,function(left_node,right_node)
  if left_node.pathDist ~= right_node.pathDist then return left_node.pathDist < right_node.pathDist end
  return left_node.id < right_node.id
end)
for _, node_data in ipairs(path_targets) do
  local path_data = build.spec:GetAllocationPath(node_data,0)
  local valid_path = path_data and #path_data > 0 and #path_data <= 5 and path_data.root and path_data.root.alloc and (path_data.root.allocMode or 0) == 0
  local added_nodes, node_rows = {}, {}
  for path_index = #(path_data or {}),1,-1 do
    local path_node = path_data[path_index]
    if path_node.alloc or path_node.ascendancyName or path_node.unlockConstraint or (path_node.type ~= 'Normal' and path_node.type ~= 'Notable') or path_node.isAttribute then valid_path = false end
    added_nodes[path_node] = true
    table.insert(node_rows,{id=path_node.id,name=path_node.name,stats=path_node.sd})
  end
  if valid_path then
    growth_data.considered = growth_data.considered + 1
    local bucket_index = #node_rows == 1 and 1 or (#node_rows <= 3 and 2 or 3)
    if bucket_counts[bucket_index] < 16 then
      bucket_counts[bucket_index] = bucket_counts[bucket_index] + 1
      local path_success, path_output = pcall(calculate_item,{addNodes=added_nodes},true)
      if path_success then
        table.insert(growth_data.paths,{name=node_data.name,points=#node_rows,nodes=node_rows,stats=copy_stats(path_output)})
      else table.insert(growth_data.errors,'Path '..node_data.id..': '..tostring(path_output)) end
    end
  end
end
local probe_rows = {
  {'chaos_resist','混沌抗性 +20%','+20% to Chaos Resistance'},
  {'armour','护甲 +20%（全局 increased）','20% increased Armour'},
  {'evasion','闪避 +20%（全局 increased）','20% increased Evasion Rating'},
  {'crit','暴击率 +25%（increased）','25% increased Critical Hit Chance'},
  {'spell_damage','法术伤害 +20%（increased）','20% increased Spell Damage'},
  {'attack_damage','攻击伤害 +20%（increased）','20% increased Attack Damage'},
  {'cast_speed','施法速度 +5%（increased）','5% increased Cast Speed'},
  {'attack_speed','攻击速度 +5%（increased）','5% increased Attack Speed'},
  {'life','最大生命 +100','+100 to maximum Life'},
  {'energy_shield','最大护盾 +20%（全局 increased）','20% increased maximum Energy Shield'},
  {'mana','最大魔力 +100','+100 to maximum Mana'},
  {'spirit','精魂 +20','+20 to Spirit'},
}
local repair_lines = {}
for _, entry in ipairs({{'Str','Strength'},{'Dex','Dexterity'},{'Int','Intelligence'}}) do
  local missing = (result_data.baseline['Req'..entry[1]] or 0) - (result_data.baseline[entry[1]] or 0)
  if missing > 0 then table.insert(repair_lines, '+'..math.ceil(missing)..' to '..entry[2]) end
end
if (result_data.baseline.SpiritUnreserved or 0) < 0 then
  table.insert(repair_lines,'+'..math.ceil(-result_data.baseline.SpiritUnreserved)..' to Spirit')
end
if #repair_lines > 0 then
  table.insert(probe_rows,{'repair','属性与精魂缺口联合试算',table.concat(repair_lines,'\n')})
end
local config_input = build.configTab.configSets[build.configTab.activeConfigSetId].input
local original_mods = config_input.customMods
for _, probe_row in ipairs(probe_rows) do
  local probe_success, probe_output = pcall(function()
    for line in probe_row[3]:gmatch('[^\n]+') do
      local parsed_mods, extra_text = modLib.parseMod(line)
      assert(parsed_mods and #parsed_mods > 0 and not extra_text,'Unsupported modifier')
    end
    config_input.customMods = (original_mods or '')..'\n'..probe_row[3]
    build.configTab:BuildModList()
    build.calcsTab:BuildOutput()
    local probe_calculator, probe_baseline = build.calcsTab:GetMiscCalculator()
    return copy_stats(probe_baseline)
  end)
  if probe_success then table.insert(growth_data.probes,{id=probe_row[1],name=probe_row[2],modifier=probe_row[3],stats=probe_output})
  else table.insert(growth_data.errors,'Probe '..probe_row[1]..': '..tostring(probe_output)) end
end
config_input.customMods = original_mods
build.configTab:BuildModList()
build.calcsTab:BuildOutput()
calculate_item, baseline_output = build.calcsTab:GetMiscCalculator()
local slot_names = {'Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Amulet','Belt','Ring 1','Ring 2'}
local item_set = build.itemsTab.activeItemSet
local active_set = tonumber(item_set.weaponSet) or (item_set.useSecondWeaponSet and 2 or 1)
local suffix = assert(({'',' Swap',' Set 3'})[active_set], 'Unsupported weapon set')
result_data.weapon_set = active_set
slot_names[1],slot_names[2]='Weapon 1'..suffix,'Weapon 2'..suffix
local function report_slot(name)
  return (name:gsub(' Swap$',''):gsub(' Set 3$',''))
end
local function unsupported_lines(item_data)
  local line_list = {}
  for _, group_name in ipairs({'implicitModLines','explicitModLines','enchantModLines'}) do
    for _, mod_line in ipairs(item_data[group_name] or {}) do
      if mod_line.extra and item_data:CheckModLineVariant(mod_line) then table.insert(line_list,mod_line.line) end
    end
  end
  return line_list
end
-- Change only a single existing explicit line on a disposable item.
growth_data.rolls = {}
growth_data.roll_skips = {}
local function parse_item(raw)
  local item=new('Item')
  if type(item.Item)=='function' then return item:Item(raw) end
  return new('Item',raw)
end
local function stronger_line(line)
  local low,high,damage=line:match('^Adds (%d+) to (%d+) (.+)$')
  if low and damage:lower():find('damage') then
    return 'Adds '..math.ceil(low*1.1)..' to '..math.ceil(high*1.1)..' '..damage
  end
  local prefix,amount,suffix=line:match('^(%+?)(%d+)(.+)$')
  if not amount or not (suffix:match('^%% increased ') or suffix:match('^%% to ') or suffix:match('^ to ')) then return end
  local label=suffix:lower()
  for _,term in ipairs({'maximum life','maximum mana','maximum energy shield','armour','evasion','attack speed','cast speed','damage','critical','accuracy','resistance','strength','intelligence','dexterity','spirit'}) do
    if label:find(term,1,true) and not label:find('%d') then
      return prefix..math.ceil(tonumber(amount)*1.1)..suffix
    end
  end
end
local function test_rolls(slot_name,item)
  if item.rarity~='RARE' and item.rarity~='MAGIC' then return end
  local raw=item:BuildRaw()
  local function replace_item(text)
    local candidate=parse_item(text)
    assert(candidate.baseName==item.baseName and table.concat(unsupported_lines(candidate),'|')==table.concat(unsupported_lines(item),'|'))
    return copy_stats(calculate_item({repSlotName=slot_name,repItem=candidate},true))
  end
  local control=replace_item(raw)
  for _,key in ipairs({'TotalDPS','CombinedDPS','FullDPS','TotalEHP','Life','EnergyShield','SpiritUnreserved','FireResist','ColdResist','LightningResist','ChaosResist'}) do
    assert(math.abs((control[key] or 0)-(result_data.baseline[key] or 0))<0.001)
  end
  local padded='\n'..raw:gsub('\r','')..'\n'
  for _,mod in ipairs(item.explicitModLines or {}) do
    local before=mod.line
    local after=before and stronger_line(before)
    if after and before~=after and not mod.extra and not mod.fractured and not mod.desecrated and item:CheckModLineVariant(mod) then
      local needle='\n'..before..'\n'
      local start_pos,end_pos=padded:find(needle,1,true)
      if start_pos and not padded:find(needle,end_pos,true) then
        local updated=padded:sub(2,start_pos)..after..padded:sub(end_pos,-2)
        local stats=replace_item(updated)
        table.insert(growth_data.rolls,{slot=report_slot(slot_name),before=before,after=after,stats=stats})
      end
    end
  end
end
for _, slot_name in ipairs(slot_names) do
  local slot_data = build.itemsTab.slots[slot_name]
  local equipped_item = slot_data and build.itemsTab.items[slot_data.selItemId]
  if equipped_item then
    if not slot_data.inactive and not pcall(test_rolls,slot_name,equipped_item) then table.insert(growth_data.roll_skips,slot_name) end
    local removal_ok, removal_stats = pcall(calculate_item,{repSlotName=slot_name},true)
    local without = {}
    if removal_ok and type(removal_stats)=='table' then
      for _, key in ipairs({'CombinedDPS','TotalEHP','Str','Dex','Int','SpiritUnreserved','FireResist','ColdResist','LightningResist','ChaosResist','Life','EnergyShield'}) do
        without[key]=removal_stats[key]
      end
    end
    result_data.equipped[report_slot(slot_name)] = {without=without,name=equipped_item.name, raw=equipped_item:BuildRaw(), base=equipped_item.baseName,unsupported=unsupported_lines(equipped_item)}
  end
end
for _, candidate_data in ipairs(request_data.candidates or {}) do
  local previous_count=#result_data.candidates
  local previous_errors=#result_data.errors
  local candidate_item
  if candidate_data.raw then
    candidate_item = parse_item(candidate_data.raw)
  else
    local template_item = main.uniqueDB.list[candidate_data.name..', '..(candidate_data.base or '')]
    if template_item and (not template_item.variantList or #template_item.variantList<=1) then candidate_item = parse_item(template_item:BuildRaw()) end
  end
  if candidate_item and candidate_item.base and (not candidate_data.base or candidate_data.base == candidate_item.baseName) then
    for _, slot_name in ipairs(slot_names) do
      local slot_data = build.itemsTab.slots[slot_name]
      local equipped_item = slot_data and build.itemsTab.items[slot_data.selItemId]
      local same_weapon_type = not slot_name:match('Weapon') or (equipped_item and equipped_item.type == candidate_item.type)
      if slot_data and not slot_data.inactive and same_weapon_type and (not candidate_data.slot or candidate_data.slot == report_slot(slot_name)) and build.itemsTab:IsItemValidForSlot(candidate_item,slot_name) then
        local success, next_output = pcall(calculate_item,{repSlotName=slot_name,repItem=candidate_item},true)
        if success then
          table.insert(result_data.candidates,{candidate_id=candidate_data.candidate_id, name=candidate_item.name, slot=report_slot(slot_name), stats=copy_stats(next_output), raw=candidate_item:BuildRaw(),unsupported=unsupported_lines(candidate_item),level_requirement=candidate_item.levelReq})
        else
          table.insert(result_data.errors,{name=candidate_data.name,slot=slot_name,error=tostring(next_output)})
        end
      end
    end
  else
    table.insert(result_data.errors,{name=candidate_data.name,error='PoB template missing, ambiguous variants, or base mismatch; use exact item text'})
  end
  if #result_data.candidates==previous_count and #result_data.errors==previous_errors then
    table.insert(result_data.errors,{name=candidate_data.name or candidate_data.slot,error='Item incompatible with requested slot or weapon type, or slot inactive'})
  end
end
if request_data.bundle_xml then
  local bundle_valid=true
  local member_rows={}
  local bundle_unsupported={}
  local bundle_raw={}
  local bundle_level=0
  for _, member_data in ipairs(request_data.bundle_members or {}) do
    local matched_row=nil
    for _, simulated_row in ipairs(result_data.candidates) do
      if simulated_row.candidate_id==member_data.candidate_id then matched_row=simulated_row break end
    end
    if not matched_row then bundle_valid=false break end
    table.insert(member_rows,{slot=member_data.slot,raw=matched_row.raw,name=matched_row.name,price_divine=member_data.price_divine,source_url=member_data.source_url})
    table.insert(bundle_raw,member_data.slot .. '\n' .. matched_row.raw)
    bundle_level=math.max(bundle_level,matched_row.level_requirement or 0)
    for _, line_text in ipairs(matched_row.unsupported or {}) do table.insert(bundle_unsupported,line_text) end
  end
  if bundle_valid then
    local bundle_success,bundle_output=pcall(function()
      loadBuildFromXML(request_data.bundle_xml,request_data.name .. ' bundle')
      build.calcsTab:BuildOutput()
      local bundle_calculator,bundle_baseline=build.calcsTab:GetMiscCalculator()
      return copy_stats(bundle_baseline)
    end)
    if bundle_success then
      table.insert(result_data.candidates,{candidate_id='bundle',name='Equipment bundle',slot='Bundle',stats=bundle_output,raw=table.concat(bundle_raw,'\n\n'),unsupported=bundle_unsupported,level_requirement=bundle_level,members=member_rows})
    else
      table.insert(result_data.errors,{name='Equipment bundle',error=tostring(bundle_output)})
    end
  else
    table.insert(result_data.errors,{name='Equipment bundle',error='A member could not be simulated in its requested slot; bundle skipped'})
  end
end
if request_data.decision_trials then
  -- POE2_DECISIONS
end
local output_file = assert(io.open(output_path,'w'))
output_file:write(json_lib.encode(result_data))
output_file:close()

