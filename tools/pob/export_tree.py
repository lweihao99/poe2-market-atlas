"""Refresh the website's tree from the installed PoB data during a release."""
from pathlib import Path
import math
import hashlib
import json
import sys

from analyze import get_pob_path

workspace_path = Path(__file__).resolve().parents[2]


def export_tree(source_path):
    sys.path.insert(0, str(workspace_path / '.local-pob/tree-tools'))
    from lupa import LuaRuntime
    raw_data = source_path.read_bytes()
    lua = LuaRuntime(register_eval=False, register_builtins=False)
    tree = lua.eval('function(s) return assert(load(s,"tree","t",{}))() end')(raw_data.decode('utf-8-sig'))
    rows = {}
    for node_id, node in tree.nodes.items():
        if node.isOnlyImage:
            continue
        group = tree.groups[node.group]
        angle = tree.constants.orbitAnglesByOrbit[node.orbit+1][node.orbitIndex+1]
        radius = tree.constants.orbitRadii[node.orbit+1]
        rows[node_id] = dict(id=node_id, name=node.name,
            stats=[node.stats[i+1] for i in range(len(node.stats or []))],
            kind='keystone' if node.isKeystone else 'notable' if node.isNotable else 'socket' if node.isJewelSocket else 'normal',
            x=round(group.x+radius*math.sin(angle), 2), y=round(group.y-radius*math.cos(angle), 2), links=set())
    for node_id, row in rows.items():
        for edge in tree.nodes[node_id].connections.values():
            if edge.id in rows and edge.id != node_id:
                row['links'].add(edge.id)
                rows[edge.id]['links'].add(node_id)
    for row in rows.values():
        row['links'] = sorted(row['links'])
    if len(rows)<4000 or not any(row['kind']=='keystone' for row in rows.values()):
        raise ValueError('Incomplete tree')
    return dict(version='1_0', source='Path of Building Community PoE2 TreeData/1_0/tree.lua',
        source_hash=hashlib.sha256(raw_data).hexdigest(), nodes=[rows[key] for key in sorted(rows)])


if __name__ == '__main__':
    snapshot = export_tree(Path(get_pob_path())/'TreeData/1_0/tree.lua')
    target = workspace_path/'public/passive-tree-1_0.json'
    target.write_text(json.dumps(snapshot,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print(len(snapshot['nodes']),snapshot['source_hash'])
