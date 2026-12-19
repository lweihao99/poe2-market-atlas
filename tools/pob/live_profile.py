"""Cross-check a live character against PoB's saved XML and active engine output."""
from collections import Counter
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as element_tree

from analyze import decode_build, get_pob_path, script_path, workspace_path
from mechanisms import selected_child

suffixes={1:'',2:' Swap',3:' Set 3'}
slot_map={'BodyArmour':'Body Armour','Helm':'Helmet','Ring':'Ring 1','Ring2':'Ring 2','Boots':'Boots',
          'Gloves':'Gloves','Amulet':'Amulet','Belt':'Belt'}
for set_no,suffix in suffixes.items():
    for hand,slot in [('Weapon','Weapon 1'),('Offhand','Weapon 2')]:
        slot_map[hand+('' if set_no==1 else str(set_no))]=slot+suffix


def load_groups(root):
    skills=root.find('Skills')
    active=selected_child(skills,'SkillSet','activeSkillSet')
    return (skills if active is None else active).findall('Skill')


def set_xml(root,number):
    items=root.find('Items')
    item_set=selected_child(items,'ItemSet','activeItemSet')
    if item_set is None:
        raise ValueError('角色同步缺少装备组')
    for target in [items,item_set]:
        target.set('weaponSet',str(number))
        target.set('useSecondWeaponSet','true' if number==2 else 'false')
    return element_tree.tostring(root,encoding='unicode')


def _probe(xml_text):
    with tempfile.TemporaryDirectory(dir=workspace_path/'.local-pob') as directory:
        source=Path(directory)/'input.json'
        result=Path(directory)/'output.json'
        source.write_text(json.dumps({'xml':xml_text}),encoding='utf8')
        process=subprocess.run([sys.executable,str(script_path/'engine.py'),str(get_pob_path()),str(source),str(result),directory,'probe'],
                               capture_output=True,timeout=100)
        if process.returncode or not result.is_file():
            raise ValueError('角色同步武器组重算失败，请检查 PoB 版本')
        return json.loads(result.read_bytes())


def select_profile(xml_text,data,options):
    _,root=decode_build(xml_text)
    groups=load_groups(root)
    desired=options.get('skill','').strip().casefold()
    preferred=int(options.get('weapon_set',0))
    sets={1}
    for item in data['equipment']:
        for number in [2,3]:
            if item.get('inventoryId') in ('Weapon'+str(number),'Offhand'+str(number)):
                sets.add(number)
    if preferred and preferred not in sets:
        raise ValueError('角色同步找不到指定武器组，请选择自动比较')
    # The default selection in PoB's JSON importer can be a buff. Never reuse
    # derived stats from that selection for a different skill or weapon set.
    build=root.find('Build')
    for node in build.findall('PlayerStat')+build.findall('MinionStat'):
        build.remove(node)
    choices=[]
    for number in sorted(sets):
        if preferred and number!=preferred:
            continue
        result=_probe(set_xml(root,number))
        if result['weapon_set']!=number:
            raise ValueError('角色同步武器组没有生效，暂停分析')
        for row in result['rows']:
            index=row['index']
            if not 1<=index<=len(groups):
                continue
            group=groups[index-1]
            gem=group.find('Gem')
            if gem is None or group.get('set'+str(number))=='false' or gem.get('nameSpec')!=row['name']:
                continue
            if desired and desired!=row['name'].casefold():
                continue
            choices.append(dict(row,weapon_set=number,supports=sum(
                g.get('enabled')!='false' and g.get('skillId','').startswith('Support') for g in group.findall('Gem')[1:])))
    if not choices:
        if desired or preferred:
            raise ValueError('角色同步没有匹配到可计算伤害的技能与武器组，请核对英文技能名或选择自动')
        return xml_text,{'options':[],'unresolved':True}
    chosen=max(choices,key=lambda row:(row['supports'],row['dps']))
    build.set('mainSocketGroup',str(chosen['index']))
    return set_xml(root,chosen['weapon_set']),{
        'skill':chosen['name'],'weapon_set':chosen['weapon_set'],'manual_skill':bool(desired),
        'manual_set':bool(preferred),'options':[row for row in choices if row['name']==chosen['name']]}


def audit_import(data,root,report):
    items=root.find('Items')
    active=selected_child(items,'ItemSet','activeItemSet')
    item_texts={node.get('id'):node.text or '' for node in items.findall('Item')}
    slots={s.get('name'):item_texts.get(s.get('itemId'),'') for s in active.findall('Slot')}
    spec=root.findall('./Tree/Spec')[int(root.find('Tree').get('activeSpec','1'))-1]
    jewels=[item_texts.get(s.get('itemId'),'') for s in spec.findall('./Sockets/Socket')]
    weapons=[]
    missing=[]
    def matches(item,text):
        return bool(text and (item.get('baseType') or '') in text and (not item.get('id') or 'Unique ID: '+item['id'] in text))
    for item in data['equipment']:
        key=item.get('inventoryId')
        name=slot_map.get(key)
        ok=matches(item,slots.get(name)) if name else any(matches(item,text) for text in slots.values())
        if name and name.startswith('Weapon'):
            weapons.append({'slot':name,'base':item.get('baseType'),'matched':ok})
        if not ok:
            missing.append((name or key or '?')+' · '+(item.get('baseType') or '?'))
    missing_jewels=[j.get('baseType','?') for j in (data.get('jewels') or []) if not any(matches(j,text) for text in jewels)]
    groups=load_groups(root)
    paired=[]
    for g in groups:
        gems=g.findall('Gem')
        if gems:
            paired.append((gems[0].get('nameSpec'),Counter(gem.get('nameSpec') for gem in gems[1:])))
    missing_skills=[]
    count=0
    for skill in data['skills']:
        name=skill.get('typeLine')
        supports=Counter(g.get('typeLine') for g in skill.get('socketedItems',[]) if g.get('typeLine'))
        count+=sum(supports.values())
        match=next((i for i,(label,found) in enumerate(paired) if label==name and not (supports-found)),None)
        if match is None:
            missing_skills.append(name or '?')
        else:
            paired.pop(match)
    passives=data['passives']
    node_ids=set(spec.get('nodes','').split(','))
    base=set(map(str,passives['hashes']))
    tree_file=workspace_path/'public'/('passive-tree-'+spec.get('treeVersion','')+'.json')
    known=set()
    if report['current_profile']['mechanisms_available'] and spec.get('treeVersion') in ('1_0','0_5') and tree_file.is_file():
        known={str(node['id']) for node in json.loads(tree_file.read_bytes())['nodes']}
    missing_nodes=sorted((base&known)-node_ids)
    set_counts=[]
    for name,ids in (passives.get('specialisations') or {}).items():
        if not re.fullmatch('set[123]',name):
            continue
        group=spec.find('WeaponSet'+name[-1])
        actual=set(group.get('nodes','').split(',')) if group is not None else set()
        lost=set(map(str,ids))-actual
        missing_nodes.extend(sorted(lost))
        set_counts.append([name,len(ids)-len(lost),len(ids)])
    return dict(items=missing,skills=missing_skills,jewels=missing_jewels,nodes=missing_nodes,
        weapons=weapons,sets=sorted(set_counts),tree_verified=bool(known),base_nodes=len(base&known),
        outside_tree=len(base-known) if known else None,gear_count=len(data['equipment']),
        skill_count=len(data['skills']),support_count=count,jewel_count=len(data.get('jewels') or []),
        quest_choices=sum(1 for entry in root.findall('.//Input') if entry.get('name','').startswith('quest') and entry.get('string')),
        spirit_unknown=not any('spirit' in line.lower() for line in passives.get('quest_stats',[])))


spirit_flags={'questAct 1FreythornKing In The Mists':30,'questAct 3Azak BogIgnagduk':30,
              'questInterlude 3Kriar VillageLythara':40}


def confirmed_rewards(xml_text,data):
    # Confirmation is local and scoped to the character and league. Only set
    # native flags (never add a custom +100 mod over existing rewards).
    confirmations=workspace_path/'.local-pob/character-sync/quest-confirmations.json'
    if not confirmations.exists():
        return xml_text,0
    record=json.loads(confirmations.read_bytes())
    if (record.get('name'),record.get('league'),record.get('class'))!=(data['name'],data['league'],data['class']):
        return xml_text,0
    _,root=decode_build(xml_text)
    config=root.find('Config')
    if config is None:
        return xml_text,0
    active=selected_child(config,'ConfigSet','activeConfigSet')
    if active is None:
        active=config
    applied=0
    for node in active.findall('Input'):
        name=node.get('name')
        if name in spirit_flags and name in record.get('confirmed',[]) and node.get('boolean')=='false':
            node.set('boolean','true')
            applied+=spirit_flags[name]
    return element_tree.tostring(root,encoding='unicode'),applied


def prepare_live(data,options):
    from character_sync import convert_character
    original=convert_character(data)
    calibrated,applied=confirmed_rewards(original,data)
    code,selection=select_profile(calibrated,data,options)
    selection['spirit_confirmed']=applied
    if applied:
        _,raw=decode_build(original)
        raw.find('Build').set('mainSocketGroup',decode_build(code)[1].find('Build').get('mainSocketGroup'))
        baseline=_probe(set_xml(raw,selection.get('weapon_set',1)))
        selection['raw_spirit']=baseline.get('remaining')
    return code,selection
