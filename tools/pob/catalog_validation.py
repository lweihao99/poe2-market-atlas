"""Stage-specific evidence; an engine run never certifies a whole guide."""
from analyze import decode_build,config_warnings,finite_number

primary_skills={'arc_totems':'arc','ice_shot':'ice shot','ed_lich':'essence drain','bear':'rampage','djinn':'kelari','tactician':'galvanic shards'}

def catalog_evidence(report_data,job_data,build_code):
    _,root_node=decode_build(build_code)
    skill_names=report_data.get('current_profile',{}).get('skill_names',[])
    matched_skill=any(primary_skills[job_data['catalog_id']] in skill_name.lower() for skill_name in skill_names)
    item_rows={slot_name.removesuffix(' Swap'):item_data for slot_name,item_data in report_data.get('equipped',{}).items()}
    gear_quotes=job_data.get('gear_quotes',{})
    priced_slots=[slot_name for slot_name in item_rows if finite_number(gear_quotes.get(slot_name)) and gear_quotes[slot_name]>0]
    missing_slots=[slot_name for slot_name in item_rows if slot_name not in priced_slots]
    ignored_slots=[slot_name for slot_name in gear_quotes if slot_name not in item_rows]
    quote_subtotal=sum(gear_quotes[slot_name] for slot_name in priced_slots)
    all_priced=bool(item_rows) and not missing_slots
    config_node=root_node.find('Config')
    custom_mods=bool(config_node is not None and any('custom' in input_node.get('name','').lower() and input_node.get('string','').strip() for input_node in config_node.iter('Input')))
    issues=config_warnings(report_data['baseline'])
    for stat_name in ['FireResist','ColdResist','LightningResist','ChaosResist']:
        if report_data['baseline'].get(stat_name,0)<0:issues.append(stat_name+' 为负，请按具体阶段核实防御')
    return {'catalog_id':job_data['catalog_id'],'stage':job_data['stage'],'source_url':job_data['source_url'],'source_binding':'author_link_observed' if job_data.get('catalog_source')=='ky_leveling_v1' else 'user_supplied','skill_match':matched_skill,'scope':'selected_pob_only','level':report_data.get('current_profile',{}).get('level'),'skill_names':skill_names,'custom_mods':custom_mods,'configuration_issues':issues,'gear_cost':{'quoted_at':job_data.get('quoted_at'),'priced_slots':priced_slots,'missing_slots':missing_slots,'ignored_slots':ignored_slots,'subtotal_divine':quote_subtotal,'equipped_total_divine':quote_subtotal if all_priced else None,'within_budget':quote_subtotal<=job_data['budget'] if all_priced else None,'scope':'equipped_main_slots_only','full_startup_total':None}}
