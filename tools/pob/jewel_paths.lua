-- GetAllocationPath produces target-first paths. Keep only common, ordinary passive points.
local function plan_passives()
  local choices,sockets,leaves={},{},{}
  for _,node in pairs(build.spec.nodes) do
    if not node.ascendancyName and not node.unlockConstraint and not node.isAttribute and not node.variantRequirement then
      if node.alloc and node.type=='Normal' and ((node.allocMode or 0)==0 or node.allocMode==2) and not node.isJewelSocket then
        local links,free=0,true
        for _,other in pairs(node.linked or {}) do if other.alloc then links=links+1 end end
        for _,dep in pairs(node.depends or {}) do if dep~=node and dep.alloc then free=false end end
        if links==1 and free then table.insert(leaves,node) end
      end
      if node.type=='Socket' and node.alloc and not build.spec.jewels[node.id] and (node.allocMode or 0)==0 then
        table.insert(sockets,{id=node.id,root=node.id,ids={}})
      elseif not node.alloc and (node.pathDist or 999)<=4 and (node.type=='Normal' or node.type=='Notable' or node.type=='Socket') then
        local path=build.spec:GetAllocationPath(node,0)
        if path and #path>=1 and #path<=4 and path.root and path.root.alloc and (path.root.allocMode or 0)==0 then
          local valid,ids=true,{}
          for i=#path,1,-1 do
            local step=path[i]
            if step.alloc or step.ascendancyName or step.unlockConstraint or step.isAttribute or step.variantRequirement
              or (step.type~='Normal' and step.type~='Notable' and not (i==1 and step.type=='Socket')) then valid=false end
            table.insert(ids,step.id)
          end
          if valid then
            table.insert(node.type=='Socket' and sockets or choices,{id=node.id,root=path.root.id,ids=ids})
          end
        end
      end
    end
  end
  local function nearby(a,b)
    if #a.ids~=#b.ids then return #a.ids<#b.ids end
    return a.id<b.id
  end
  table.sort(choices,nearby)
  table.sort(sockets,nearby)
  local plans={}
  for _,route in ipairs(choices) do
    plans['add'..route.id]=route
    if #route.ids==1 then
      for _,leaf in ipairs(leaves) do
        if route.root~=leaf.id and (leaf.allocMode==0 or build.spec:GetAllocationPath(build.spec.nodes[route.id],2)) then
          plans['swap'..leaf.id..'_'..route.id]={id=route.id,root=route.root,ids=route.ids,refund=leaf.id,mode=leaf.allocMode}
        end
      end
    end
  end
  -- At equal cost use a single reproducible opening and expose its exact route.
  local socket=sockets[1]
  if socket then
    plans.empty=socket
    for i,raw in ipairs(request.rubies) do
      plans['ruby'..i]={id=socket.id,root=socket.root,ids=socket.ids,ruby=i}
    end
  end
  return plans
end

local function measure_plan(plan,calculator)
  local added={}
  if plan.mode==2 and tonumber(results.set)~=2 then return {} end
  for _,id in ipairs(plan.ids) do added[build.spec.nodes[id]]=true end
  local override={addNodes=added}
  if plan.refund then override.removeNodes={[build.spec.nodes[plan.refund]]=true} end
  if plan.ruby then
    local item=new('Item')
    local raw=request.rubies[plan.ruby]
    if type(item.Item)=='function' then item=item:Item(raw) else item=new('Item',raw) end
    local slot='Jewel '..plan.id
    assert(item and item.type=='Jewel' and item.baseName=='Ruby' and build.itemsTab:IsItemValidForSlot(item,slot))
    for _,line in ipairs(item.explicitModLines) do assert(not line.extra) end
    assert(#item.explicitModLines==request.sizes[plan.ruby])
    override.repSlotName=slot
    override.repItem=item
  end
  local stats=calculator(override,true)
  local compact={}
  for key,val in pairs(stats) do
    if type(val)=='number' and math.abs(val)<1e99 and (key:find('Resist$') or key:find('MaximumHitTaken$')
      or key:find('Leech') or key:find('Cost$') or key:find('Unreserved$') or key:find('RegenRecovery$')
      or key:find('^Req') or key=='Str' or key=='Dex' or key=='Int' or key=='Life' or key=='Speed' or key=='TotalDPS'
      or key=='AverageDamage' or key=='Rage' or key=='MaximumRage' or key=='FrenzyChargesMax' or key=='TotalEHP') then compact[key]=val end
  end
  return compact

end
local passive_plans=request.rubies and plan_passives()
local function measure_plans(row,calculator,scenario)
  row.trials=row.trials or {}
  for key,plan in pairs(passive_plans) do
    local ok,stats=pcall(measure_plan,plan,calculator)
    row.trials[key]=row.trials[key] or {route=plan}
    if ok then row.trials[key][scenario]=stats end
  end
end
