-- Run only against the original active set. Each candidate replaces one baseline.
local trials = {rows={}, failed=0, incompatible=0, baseline={}}
for _, key in ipairs({'LifeCost','LifePerSecondCost','ManaCost','ManaPerSecondCost','RageCost','WithBleedDPS'}) do
  trials.baseline[key]=result_data.baseline[key]
end
growth_data.trial_data = trials
local packages={}
local function trial(row, fn)
  local ok, output = pcall(fn)
  if ok and output then
    row.stats = copy_stats(output)
    table.insert(trials.rows,row)
  elseif ok then trials.incompatible = trials.incompatible + 1
  else trials.failed = trials.failed + 1 end
end
local function same_baseline(stats)
  for _, key in ipairs({'CombinedDPS','TotalEHP','SpiritUnreserved','Life','ManaUnreserved','FireResist','ColdResist','LightningResist','ChaosResist'}) do
    if math.abs((stats[key] or 0)-(result_data.baseline[key] or 0))>0.001 then return false end
  end
  return true
end
-- Price only changes with known inputs. Never replace an occupied socket.
for _, slot in ipairs(slot_names) do
  local info = build.itemsTab.slots[slot]
  local item = info and not info.inactive and build.itemsTab.items[info.selItemId]
  if item and item.rarity=='RARE' and not item.corrupted and not item.mirrored and not item.sanctified then
    local raw = item:BuildRaw()
    local function replace(candidate)
      assert(candidate.baseName==item.baseName and table.concat(unsupported_lines(candidate),'|')==table.concat(unsupported_lines(item),'|'))
      return copy_stats(calculate_item({repSlotName=slot,repItem=candidate},true))
    end
    local ok, check = pcall(function() return same_baseline(replace(parse_item(raw))) end)
    if ok and check then
      local key = report_slot(slot)
      local weapon = key:match('^Weapon') and item.base.weapon and item.type~='Wand' and item.type~='Staff' and item.type~='Sceptre'
      local armour = key=='Body Armour' or key=='Helmet' or key=='Boots' or key=='Gloves'
      local quality = tonumber(item.quality) or 0
      local amount = (weapon or armour) and math.max(0,20-quality) or 0
      local currency = weapon and 'whetstone' or 'scrap'
      if amount>0 then
        trial({kind='quality',slot=key,base=item.baseName,quality=quality,materials={[currency]=amount}},function()
          local candidate = parse_item(raw)
          candidate.quality=20
          candidate:BuildAndParseRaw()
          assert(candidate.quality==20)
          return replace(candidate)
        end)
      end
      if weapon and (item.itemSocketCount or 0)==0 and #(item.runes or {})==0 then
        local limit = item.base.tags.two_hand_weapon and 2 or 1
        for count=1,limit do
          for step=0,(amount>0 and 1 or 0) do
            local materials={artificers=count,['greater-iron-rune']=count}
            if step==1 then materials[currency]=amount end
            trial({kind='socket',slot=key,base=item.baseName,count=count,quality=quality,materials=materials},function()
              local candidate = parse_item(raw)
              candidate.itemSocketCount=count
              for n=1,count do candidate.runes[n]='Greater Iron Rune' end
              if step==1 then candidate.quality=20 end
              candidate:UpdateRunes()
              candidate:BuildAndParseRaw()
              assert(candidate.itemSocketCount==count and #candidate.runeModLines>0 and candidate.runes[count]=='Greater Iron Rune')
              if count==limit and step==(amount>0 and 1 or 0) then
                table.insert(packages,{item=candidate,slot=slot,key=key,materials=materials,count=count})
              end
              return replace(candidate)
            end)
          end
        end
      end
    end
  end
end
-- Refund trials only: terminal nodes, no attributes, choices or weapon points.
local leaves, near = {}, {}
for _, node in pairs(build.spec.nodes) do
  if node.alloc and (node.allocMode or 0)==0 and (node.type=='Normal' or node.type=='Notable') and not node.isAttribute and not node.ascendancyName and not node.unlockConstraint and not node.isJewelSocket then
    local links = 0
    for _, other in pairs(node.linked or {}) do
      if other.alloc then links=links+1 end
    end
    local free=true
    for _, dep in pairs(node.depends or {}) do if dep~=node and dep.alloc then free=false end end
    if links==1 and free then table.insert(leaves,node) end
  end
end
for _, path in ipairs(growth_data.paths) do
  if path.points==1 then table.insert(near,build.spec.nodes[path.nodes[1].id]) end
end
table.sort(leaves,function(a,b) return a.id<b.id end)
for i=1,math.min(8,#leaves) do
  local leaf=leaves[i]
  for _, node in ipairs(near) do
    local path=build.spec:GetAllocationPath(node,0)
    if path and path.root and path.root~=leaf then
      trial({kind='swap',before=leaf.name,after=node.name,old_id=leaf.id,new_id=node.id,old_stats=leaf.sd,new_stats=node.sd},function()
        return calculate_item({removeNodes={[leaf]=true,[leaf.id]=true},addNodes={[node]=true}},true)
      end)
    end
  end
end
local group=build.skillsTab.socketGroupList[original_group]
local gems=group and group.gemList or {}
local main_gem=gems[1]
local function rebuild()
  build.mainSocketGroup=original_group
  build.skillsTab:ProcessSocketGroup(group)
  build.calcsTab:BuildOutput()
  local _, output=build.calcsTab:GetMiscCalculator()
  for _,key in ipairs({'CombinedDPS','TotalEHP','SpiritUnreserved'}) do
    assert(math.abs((output[key] or 0)-(build.calcsTab.mainOutput[key] or 0))<0.001)
  end
  return copy_stats(output)
end
if main_gem and main_gem.gemData and not group.sourceItem then
  local level=main_gem.level
  if level<20 and main_gem.gemData.naturalMaxLevel==20 and main_gem.gemData.gemType~='Buff' and not main_gem.gemData.tags.persistent and not main_gem.corrupted then
    for next_level=level+1,20 do
      if next_level==level+1 or next_level==20 then
        trial({kind='level',name=main_gem.nameSpec,before=level,after=next_level,materials={['uncut-skill-gem-'..next_level]=1}},function()
          main_gem.level=next_level
          local stats=rebuild()
          if main_gem.level~=next_level or (main_gem.reqLevel or 0)>build.characterLevel then return end
          if next_level==20 then
            local calculator=build.calcsTab:GetMiscCalculator()
            for _,combo in ipairs(packages) do
              local items={['uncut-skill-gem-20']=1}
              for id,qty in pairs(combo.materials) do items[id]=qty end
              trial({kind='bundle',slot=combo.key,base=combo.item.baseName,count=combo.count,materials=items,name=main_gem.nameSpec,before=level,after=20},function()
                return calculator({repSlotName=combo.slot,repItem=combo.item},true)
              end)
            end
          end
          return stats
        end)
        main_gem.level=level
      end
    end
  end
  local families={}
  for i=2,#gems do
    local spec=gems[i].gemData
    if spec and spec.gemFamily then families[spec.gemFamily]=true end
  end
  local targets={'Rapid Attacks II','Heavy Swing','Heft','Physical Mastery','Elemental Armament II','Brutality II','Bleed III','Concentrated Area','Arcane Tempo II','Controlled Destruction','Considered Casting','Spell Echo','Fire Mastery','Cold Mastery','Lightning Mastery'}
  local applied=0
  for _, name in ipairs(targets) do
    local _,spec=build.skillsTab:FindSkillGem(name)
    if spec and spec.name==name and spec.gemFamily and not families[spec.gemFamily] and spec.Tier and spec.Tier>=1 and spec.Tier<=5 and spec.grantedEffect.support and applied<32 then
      for index=2,#gems do
        local old=gems[index]
        if old.enabled~=false and old.gemData and old.gemData.Tier and old.gemData.Tier>=1 and old.gemData.Tier<=5 and applied<32 then
          applied=applied+1
          trial({kind='support',before=old.nameSpec,after=name,materials={['uncut-support-gem-'..spec.Tier]=1}},function()
            gems[index]={gemId=spec.id,nameSpec=name,level=1,quality=0,enabled=true,enableGlobal1=true,enableGlobal2=true}
            local stats=rebuild()
            local skill=build.calcsTab.mainEnv.player.mainSkill
            if skill.activeEffect.srcInstance~=main_gem then return end
            for _,effect in ipairs(skill.effectList) do
              if effect.srcInstance==gems[index] and not effect.superseded then return stats end
            end
          end)
          gems[index]=old
        end
      end
    end
  end
  trials.restored=same_baseline(rebuild())
else trials.restored=true end
