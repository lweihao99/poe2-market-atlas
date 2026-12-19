"""Conservative peer matching and explicit preservation rules; not a full game ontology."""
import re

main_slots = ['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Amulet','Belt','Ring 1','Ring 2']
mechanism_pattern = re.compile(r'trigger|convert|as extra|grants skill|grants .*skill|allocates|per socket|socketed|bonded:|maximum .*totem|additional .*totem|spirit|reservation|sacrifice|reflects|legacy of|mage.s legac|gain .*charge|consume.*charge|life instead|mana instead|cannot|can only',re.I)

def selected_child(parent_node,tag_name,attribute_name):
    child_nodes=parent_node.findall(tag_name) if parent_node is not None else []
    return next((child_node for child_node in child_nodes if child_node.get('id')==parent_node.get(attribute_name)),child_nodes[0] if child_nodes else None)

def read_item(raw_text):
    raw_lines=[line.strip() for line in raw_text.strip().splitlines() if line.strip()]
    rarity_index=next((index for index,line in enumerate(raw_lines) if line.startswith('Rarity:')),None)
    if rarity_index is None or rarity_index+1>=len(raw_lines):
        return {'name':'','base':'','rarity':'','raw':raw_text,'mechanism_lines':[]}
    rarity_name=raw_lines[rarity_index].split(':',1)[1].strip().upper()
    item_name=raw_lines[rarity_index+1]
    base_name=raw_lines[rarity_index+2] if rarity_name in ('RARE','UNIQUE') and rarity_index+2<len(raw_lines) else item_name
    return {'name':item_name,'base':base_name,'rarity':rarity_name,'raw':raw_text.strip(),'corrupted':any(line in ('Corrupted','Twice Corrupted') for line in raw_lines),'mechanism_lines':[line for line in raw_lines if mechanism_pattern.search(line)]}

def weapon_suffix(item_set,items_node=None):
    if item_set is None:
        return ''
    for node in (item_set,items_node):
        if node is None:
            continue
        if 'weaponSet' in node.attrib:
            value=node.get('weaponSet')
            if value not in ('1','2','3'):
                raise ValueError('无法识别当前武器组')
            return {'1':'','2':' Swap','3':' Set 3'}[value]
        if 'useSecondWeaponSet' in node.attrib:
            return ' Swap' if node.get('useSecondWeaponSet')=='true' else ''
    return ''

def build_profile(root_node,tree_data=None):
    build_node=root_node.find('Build')
    skills_node=root_node.find('Skills')
    skill_set=selected_child(skills_node,'SkillSet','activeSkillSet')
    if skill_set is None:skill_set=skills_node
    skill_groups=skill_set.findall('Skill') if skill_set is not None else []
    group_index=int(build_node.get('mainSocketGroup','0'))-1
    main_group=skill_groups[group_index] if 0<=group_index<len(skill_groups) else None
    gem_nodes=[gem_node for gem_node in main_group.findall('Gem') if gem_node.get('enabled')!='false'] if main_group is not None else []
    active_skills=sorted(gem_node.get('skillId','') for gem_node in gem_nodes if not gem_node.get('skillId','').startswith('Support'))
    support_skills=sorted(gem_node.get('skillId','') for gem_node in gem_nodes if gem_node.get('skillId','').startswith('Support'))
    items_node=root_node.find('Items')
    item_map={item_node.get('id'):read_item(''.join(item_node.itertext())) for item_node in items_node.findall('Item')} if items_node is not None else {}
    item_set=selected_child(items_node,'ItemSet','activeItemSet')
    equipped_items={}
    if item_set is not None:
        suffix=weapon_suffix(item_set,items_node)
        for slot_node in item_set.findall('Slot'):
            slot_name=slot_node.get('name','')
            if slot_name.startswith('Weapon'):
                if slot_name not in ('Weapon 1'+suffix,'Weapon 2'+suffix):continue
                slot_name=slot_name.removesuffix(suffix)
            if slot_name in main_slots and slot_node.get('itemId') in item_map:
                equipped_items[slot_name]=item_map[slot_node.get('itemId')]
    tree_node=root_node.find('Tree')
    spec_nodes=tree_node.findall('Spec') if tree_node is not None else []
    spec_index=int(tree_node.get('activeSpec','1'))-1 if tree_node is not None else 0
    tree_version=spec_nodes[spec_index].get('treeVersion') if 0<=spec_index<len(spec_nodes) else None
    allocated_nodes=set(spec_nodes[spec_index].get('nodes','').split(',')) if 0<=spec_index<len(spec_nodes) else set()
    keystones=[{'name':node_data['name'],'stats':node_data.get('stats',[])} for node_id,node_data in (tree_data or {}).get('nodes',{}).items() if node_id in allocated_nodes and node_data.get('isKeystone')]
    return {'allocated_nodes':sorted(int(node_id) for node_id in allocated_nodes if node_id.isdigit()),'keystones':keystones,'mechanisms_available':tree_data is not None,'ascendancy':build_node.get('ascendClassName'),'level':int(build_node.get('level','1')),'tree_version':tree_version,'active_skills':active_skills,'support_skills':support_skills,'skill_names':[gem_node.get('nameSpec') for gem_node in gem_nodes if not gem_node.get('skillId','').startswith('Support')],'equipped':equipped_items,'locked_slots':[slot_name for slot_name,item_data in equipped_items.items() if item_data['rarity']=='UNIQUE']}

def compare_peer(current_profile,peer_profile):
    rejection_reasons=[]
    review_notes=[]
    if not current_profile['tree_version'] or current_profile['tree_version']!=peer_profile['tree_version']:rejection_reasons.append('天赋版本不同或缺失，跨版本需独立验证')
    if not current_profile['active_skills'] or current_profile['active_skills']!=peer_profile['active_skills']:rejection_reasons.append('主技能及施放载体不同或缺失')
    if current_profile['ascendancy']!=peer_profile['ascendancy']:review_notes.append('升华不同：需核对升华提供的机制，不以装备差异判定流派')
    current_supports=set(current_profile['support_skills'])
    peer_supports=set(peer_profile['support_skills'])
    support_overlap=len(current_supports&peer_supports)/max(len(current_supports),len(peer_supports),1)
    current_keystones={node_data['name'] for node_data in current_profile.get('keystones',[])}
    peer_keystones={node_data['name'] for node_data in peer_profile.get('keystones',[])}
    mechanism_differences=sorted(current_keystones^peer_keystones)
    if mechanism_differences:review_notes.append('关键天赋机制差异需要配套评估：'+'、'.join(mechanism_differences))
    if not current_profile.get('mechanisms_available') or not peer_profile.get('mechanisms_available'):review_notes.append('关键天赋数据未解析，不能确认机制一致')
    if current_supports!=peer_supports:review_notes.append('辅助组合不同，需核对触发、资源与输出条件；重合率仅供描述')
    return {'matched':not rejection_reasons,'reasons':rejection_reasons,'support_overlap':support_overlap,'support_differences':sorted(current_supports^peer_supports),'shared_keystones':sorted(current_keystones&peer_keystones),'mechanism_differences':mechanism_differences,'review_notes':review_notes,'mechanism_status':'needs_review' if review_notes else 'same_identified_mechanisms'}

def mechanism_gate(current_profile,candidate_data,reference_evidence,extra_locked_slots=None,required_lines=None):
    slot_name=candidate_data['slot'].removesuffix(' Swap')
    old_item=current_profile['equipped'].get(slot_name,{})
    new_item=read_item(candidate_data['raw'])
    blocked_reasons=[]
    if slot_name in set(current_profile['locked_slots'])|set(extra_locked_slots or []):
        blocked_reasons.append('单件试算保护：'+slot_name+' 已锁定，不进行单件替换推荐')
    if not reference_evidence:
        blocked_reasons.append('缺少同主技能参考装备，需单独验证机制')
    lost_lines=[line for line in old_item.get('mechanism_lines',[]) if line not in new_item['raw']]
    if lost_lines:blocked_reasons.append('可能影响机制的词缀发生变化，需核对补偿与阈值：'+'；'.join(lost_lines[:4]))
    for required_line in required_lines or []:
        if required_line and required_line in old_item.get('raw','') and required_line not in new_item['raw']:
            blocked_reasons.append('未保留指定机制词缀：'+required_line)
    return blocked_reasons
