"""Build the English name index from PoB2 Data/Bases. Only names and equipment classes."""
import json
import re
import sys
from pathlib import Path

source_dir = Path(sys.argv[1])
index = {}
for group in 'axe sword mace boots body helmet gloves belt ring amulet wand staff bow crossbow'.split():
    text = (source_dir / (group + '.lua')).read_text(encoding='utf-8-sig')
    for record in text.split('itemBases[')[1:]:
        item = re.search(r'\bname = "([^"]+)",\s*type = "([^"]+)"', record)
        if not item:
            continue
        name, kind = item.groups()
        slot = 'heavy' if kind.startswith('Two Hand ') else 'light' if kind.startswith('One Hand ') else group
        index.setdefault(slot, set()).add(name.lower())
if not all(key in index for key in ('heavy', 'light', 'body', 'boots', 'wand')):
    raise ValueError('Check the PoB2 data version and format')
target = Path(__file__).parent / 'src/lib/craft_bases.json'
target.write_text(json.dumps({key:sorted(names) for key,names in index.items()}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
