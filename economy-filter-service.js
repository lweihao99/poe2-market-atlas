// Functions are bundled with the existing Worker and its authenticated queue helpers.
// Exact BaseType entries from the client-loaded NeverSink 1.0.1a regular filter.
const verified_bases=new Set(["Aberrant Sledge", "Absent Amulet", "Abyss Tablet", "Abyssal Cuirass", "Abyssal Signet", "Acrid Wand", "Adaptive Alloy", "Adaptive Catalyst", "Adept Rune", "Adherent Cuffs", "Adorned Coat", "Adorned Gloves", "Aegis Buckler", "Aegis Quarterstaff", "Aeonic Quarterstaff", "Aged Cuffs", "Ahn's Citadel", "Ailith's Chimes", "Akoyan Club", "Akoyan Spear", "Albino Rhoa Feather", "Alchemy Shard", "Aldur's Legacy", "Aldur's Saga", "Alpha Talisman", "Altar Robe", "Altered Collarbone", "Amanamu's Gaze", "Amanamu's Tithe", "Amber Amulet", "Amethyst Charm", "Amethyst Ring", "Amphora Relic", "Amphora Trap", "An Audience with the King", "Ancestral Mail", "Ancestral Sword", "Ancestral Tiara", "Anchorite Garb", "Ancient Buckler", "Ancient Collarbone", "Ancient Concentrated Liquid Fear", "Ancient Concentrated Liquid Isolation", "Ancient Concentrated Liquid Suffering", "Ancient Cuffs", "Ancient Diluted Liquid Greed", "Ancient Diluted Liquid Guilt", "Ancient Diluted Liquid Ire", "Ancient Gauntlets", "Ancient Infuser", "Ancient Jawbone", "Ancient Leggings", "Ancient Liquid Despair", "Ancient Liquid Disgust", "Ancient Liquid Envy", "Ancient Liquid Paranoia", "Ancient Mail", "Ancient Potent Liquid Contempt", "Ancient Potent Liquid Ferocity", "Ancient Potent Liquid Melancholy", "Ancient Rib", "Ancient Rune of Animosity", "Ancient Rune of Control", "Ancient Rune of Decay", "Ancient Rune of Detonation", "Ancient Rune of Discovery", "Ancient Rune of Dueling", "Ancient Rune of Prowess", "Ancient Rune of Retaliation", "Ancient Rune of Shattering", "Ancient Rune of Splinters", "Ancient Rune of Witchcraft", "Ancient Rune of the Horde", "Ancient Rune of the Titan", "Ancient Visor", "Anemic Flask", "Anima Quarterstaff", "Animus Exchange", "Animus Splinters", "Antidote Charm", "Antler Focus", "Anvil Maul", "Apostle Leggings", "Arakaali's Lust", "Arbiter's Ignition", "Arbiter's Reach", "Arcane Raiment", "Arcanist's Etcher", "Architect's Orb", "Archon Crown", "Arjun's Medal", "Armourer's Scrap", "Array Buckler", "Arsonist's Trap", "Artificer's Orb", "Artificer's Shard", "Artillery Bow", "Ashbark Talisman", "Ashen Staff", "Assassin Garb", "Astrid's Creativity", "Atalui's Bloodletting", "Atmohua's Soul Core of Retreat", "Attuned Focus", "Attuned Wand", "Atziri's Allure", "Atziri's Call", "Atziri's Communion", "Atziri's Impatience", "Atziri's Soul Core of Alacrity", "Atziri's Soul Core of Devotion", "Atziri's Soul Core of Inoculation", "Atziri's Soul Core of Vitality", "Aureate Targe", "Auric Gold", "Austere Garb", "Azure Amulet", "Balanced Longsword", "Banded Wombgift", "Barbed Bracers", "Barbed Spear", "Baroque Targe", "Barricade Tower Shield", "Beaded Circlet", "Bear Idol", "Belted Coat", "Betrayal of Aldur", "Bhatair's Vengeance", "Biostatic Ring", "Bitter Dead", "Blacksmith's Whetstone", "Blacksteel Crest Shield", "Blacksteel Gauntlets", "Blacksteel Sabatons", "Blacksteel Tower Shield", "Bladed Shoes", "Blazing Flux", "Blazon Crest Shield", "Bloodstone Amulet", "Bloodvial of Eldra", "Bloodvial of Komaki", "Bloodvial of Rithva", "Bloodvial of Sevira", "Blunt Quiver", "Boar Idol", "Body Rune", "Bold Sabatons", "Bolstered Mitts", "Bolting Quarterstaff", "Bone Raiment", "Bone Wand", "Bound Cuffs", "Bound Sandals", "Braced Sabatons", "Braced Tower Shield", "Breach Ring", "Breach Splinter", "Breach Tablet", "Breachlord Sac", "Breachlord's Amalgam", "Breachlord's Rift", "Breachstone", "Breath of Aldur", "Brigand Mask", "Brimmed Helm", "Broadhead Quiver", "Bronze Greaves", "Bronze Key", "Buckled Wraps", "Bulwark Greaves", "Burnished Gauntlets", "Cadigan's Epiphany", "Call of the Shadows", "Carapace Catalyst", "Carved Cunning", "Carved Majesty", "Carved Mischief", "Carved Tenacity", "Cat Idol", "Cavalry Boots", "Cavalry Bow", "Celestial Alloy", "Chain Mail", "Chain Tiara", "Champion Cuirass", "Champion Helm", "Chance Shard", "Changeling Talisman", "Chaos Orb", "Charged Dirk", "Charging Rune", "Charmed Shoes", "Chayula's Catalyst", "Chieftain Bow", "Chilling Flux", "Chiming Staff", "Cholotl's Soul Core of War", "Chronal Sceptre", "Cinched Boots", "Cinquedea", "Cirel's Cultivation", "Citaqualotl's Soul Core of Foulness", "Citaqualotl's Thesis", "Clasped Sceptre", "Cleric Vestments", "Cloaked Mail", "Clockwork Trap", "Closed Helm", "Coffer Relic", "Commander Gauntlets", "Composite Bow", "Concentrated Liquid Fear", "Concentrated Liquid Isolation", "Concentrated Liquid Suffering", "Concussive Runes", "Condemned Talisman", "Conductive Runes", "Conjurer Mantle", "Conqueror Plate", "Conscripted Instrument", "Core Destabiliser", "Corona Amulet", "Corsair Cap", "Corsair Coat", "Corvus Mantle", "Countess Seske's Rune of Archery", "Courtesan Mannan's Rune of Cruelty", "Covered Sabatons", "Covert Hood", "Cowardly Fate", "Cowled Helm", "Crackling Flux", "Craiceann's Rune of Recovery", "Craiceann's Rune of Warding", "Crescent Dagger", "Crescent Quarterstaff", "Crescent Targe", "Crimson Amulet", "Sanguar Resin", "Crimson Iron", "Sanguar Thread", "Sanguar Oil", "Crown Mace", "Crucible Tower Shield", "Crude Bow", "Crumbling Maul", "Cryptic Crown", "Cryptic Helm", "Cryptic Key", "Cryptic Leggings", "Crystal Focus", "Crystallised Corruption", "Cultist Crown", "Cultist Gauntlets", "Cultist Greathammer", "Cursed Blade", "Cyclonic Alloy", "Daggerfoot Shoes", "Daresso's Passion", "Dark Blade", "Darktongue's Reproach", "Dastard Armour", "Deadly Fate", "Death Mail", "Death Mantle", "Death Mask", "Decorated Helm", "Defiant Tower Shield", "Deified Crest Shield", "Delirium Tablet", "Desert Buckler", "Desert Cap", "Desert Rune", "Desolate Crossbow", "Destroyer Mitts", "Detailed Mitts", "Detonate Living", "Dialla's Desire", "Diamond", "Diluted Liquid Greed", "Diluted Liquid Guilt", "Diluted Liquid Ire", "Distorted Amulet", "Divine Crown", "Divine Orb", "Djinn Barya", "Doedre's Undoing", "Dominus' Grasp", "Double Belt", "Doubled Gauntlets", "Dousing Charm", "Dragonscale Boots", "Drakeskin Boots", "Dreamer's Knell", "Dreaming Quarterstaff", "Druidic Crown", "Druidic Focus", "Druidic Staff", "Dualstring Bow", "Dueling Wand", "Dusk Amulet", "Dusk Ring", "Dyad Crossbow", "Edged Buckler", "Effigial Tower Shield", "Einhar's Beastrite", "Elaborate Sandals", "Elegant Crossbow", "Elegant Wraps", "Elementalist Robe", "Elite Greathelm", "Emblem Crest Shield", "Embossed Boots", "Embroidered Boots", "Embroidered Gloves", "Emerald", "Emerald Ring", "Emergent Instinct", "Emergent Possibility", "Emergent Protection", "Emergent Vigour", "Empyreal Crest Shield", "Engraved Bracers", "Engraved Crossbow", "Engraved Focus", "Enlightened Robe", "Eonyr's Thunder", "Esh's Catalyst", "Esh's Prowess", "Esh's Radiance", "Esoteric Crossbow", "Essence of Abrasion", "Essence of Alacrity", "Essence of Battle", "Essence of Command", "Essence of Delirium", "Essence of Electricity", "Essence of Enhancement", "Essence of Flames", "Essence of Grounding", "Essence of Haste", "Essence of Horror", "Essence of Hysteria", "Essence of Ice", "Essence of Insanity", "Essence of Insulation", "Essence of Opulence", "Essence of Ruin", "Essence of Seeking", "Essence of Sorcery", "Essence of Thawing", "Essence of the Abyss", "Essence of the Body", "Essence of the Breach", "Essence of the Infinite", "Essence of the Mind", "Estazunti's Soul Core of Convalescence", "Eternal Gold", "Eternal March", "Exalted Orb", "Exceptional Verisium", "Execratus Hammer", "Expansive Alloy", "Expedition Tablet", "Explorer Armour", "Explosive Transmutation", "Exquisite Vest", "Extravagant Crossbow", "Face Mask", "Faithful Leggings", "Falconer's Jacket", "Familial Talisman", "Fanatic Bow", "Fanatic Greathammer", "Fang Talisman", "Faridun Mask", "Farrul's Rune of Grace", "Farrul's Rune of the Chase", "Farrul's Rune of the Hunt", "Feathered Raiment", "Feathered Robe", "Feathered Sandals", "Feathered Tiara", "Felled Greatclub", "Felt Cap", "Fenumus' Rune of Agony", "Fenumus' Rune of Draining", "Fenumus' Rune of Spinning", "Fierce Greathelm", "Fine Belt", "Fine Bracers", "Fire Quiver", "Firm Bracers", "Fist of Kalguur", "Flamberge", "Flanged Mace", "Flared Boots", "Flax Sandals", "Flesh Catalyst", "Flexed Crossbow", "Flexile Sabatons", "Flowing Raiment", "Flying Spear", "Forge Maul", "Forked Spear", "Forking Belt", "Fortified Hammer", "Fortress Sabatons", "Fortress Tower Shield", "Fox Idol", "Fracturing Orb", "Fragments of the Past", "Freebooter Cap", "Frigid Wand", "Frostflame Nova", "Full Plate", "Fungal Talisman", "Fur Plate", "Furtive Wraps", "Gallant Helm", "Galvanic Wand", "Gargantuan Life Flask", "Gargantuan Mana Flask", "Garment", "Garukhan's Resolve", "Gauze Wraps", "Gelid Staff", "Gemcutter's Prism", "Gemini Bow", "Gemini Crossbow", "Giant Maul", "Gilded Vestments", "Gilt Leggings", "Glacial Fortress", "Glacial Rune", "Gladiator Armour", "Gladiatorial Helm", "Glassblower's Bauble", "Gleaming Cuffs", "Gloam Amulet", "Gloam Ring", "Glorious Plate", "Gnawed Collarbone", "Gnawed Jawbone", "Gnawed Rib", "Gold", "Gold Amulet", "Gold Circlet", "Gold Key", "Gold Ring", "Goldcast Cuffs", "Golden Charm", "Golden Targe", "Goliath Greathelm", "Gothic Quarterstaff", "Gothic Sword", "Graceful Quarterstaff", "Grand Bracers", "Grand Cuisses", "Grand Manchettes", "Grand Regalia", "Grand Spear", "Grand Targe", "Grand Visage", "Grasping Mail", "Grasping Ring", "Greater Adept Rune", "Greater Body Rune", "Greater Chaos Orb", "Greater Charging Rune", "Greater Desert Rune", "Greater Essence of Abrasion", "Greater Essence of Alacrity", "Greater Essence of Battle", "Greater Essence of Command", "Greater Essence of Electricity", "Greater Essence of Enhancement", "Greater Essence of Flames", "Greater Essence of Grounding", "Greater Essence of Haste", "Greater Essence of Ice", "Greater Essence of Insulation", "Greater Essence of Opulence", "Greater Essence of Ruin", "Greater Essence of Seeking", "Greater Essence of Sorcery", "Greater Essence of Thawing", "Greater Essence of the Body", "Greater Essence of the Infinite", "Greater Essence of the Mind", "Greater Exalted Orb", "Greater Glacial Rune", "Greater Inspiration Rune", "Greater Iron Rune", "Greater Jeweller's Orb", "Greater Mind Rune", "Greater Orb of Augmentation", "Greater Orb of Transmutation", "Greater Rebirth Rune", "Greater Regal Orb", "Greater Resolve Rune", "Greater Robust Rune", "Greater Rune of Alacrity", "Greater Rune of Leadership", "Greater Rune of Nobility", "Greater Rune of Tithing", "Greater Stone Rune", "Greater Storm Rune", "Greater Ward Rune", "Greatsword", "Greatwolf's Bane", "Grim Gloves", "Grim Pillars", "Grinning Mask", "Grounding Charm", "Guarded Helm", "Guardian Bow", "Guardian Greathelm", "Guardian Spear", "Guatelitzi's Ablation", "Guatelitzi's Soul Core of Endurance", "Guatelitzi's Thesis", "Gutspike Buckler", "Hardened Bracers", "Hardleather Coat", "Hardwood Spear", "Hardwood Targe", "Havoc Raiment", "Hawk Idol", "Hayoxi's Fulmination", "Hayoxi's Soul Core of Heatproofing", "Head of the King", "Healing Runes", "Heartwood Shortbow", "Heavy Belt", "Heavy Bow", "Heavy Crown", "Heavy Trap", "Hedgewitch Assandra's Rune of Wisdom", "Helbrym's Hide", "Helix Spear", "Her Declaration", "Heraldric Tower Shield", "Hermit Garb", "Heroic Armour", "Hewn Mask", "Hexed Blade", "Hexer's Robe", "Hinekora's Lock", "Hollow Shell", "Holy Longsword", "Honed Dagger", "Hooded Mask", "Hook Trap", "Horned Crown", "Hungering Longsword", "Hunter Hood", "Hunting Shoes", "Hunting Spear", "Hyrri's Draw", "Idol of Alira", "Idol of Eeshta", "Idol of Egrin", "Idol of Eramir", "Idol of Estazunti", "Idol of Greust", "Idol of Grold", "Idol of Kraityn", "Idol of Maxarius", "Idol of Oak", "Idol of Ralakesh", "Idol of Silk", "Idol of Sirrius", "Idol of Thruldana", "Idol of Yeena", "Idol of the Martyr", "Idol of the Pharisee", "Idol of the Sycophant", "Imperial Greathelm", "Imperial Sword", "Incense Relic", "Incurable Hide", "Infernal Crossbow", "Innocence's Ambition", "Inscribed Ultimatum", "Inspiration Rune", "Intricate Crest Shield", "Intricate Crossbow", "Intricate Gloves", "Invoking Belt", "Ire of Aldur", "Iron Buckler", "Iron Crown", "Iron Cuirass", "Iron Greaves", "Iron Ring", "Iron Rune", "Ironclad Vestments", "Ironhead Spear", "Ironwood Greathammer", "Ironwood Shortbow", "Irradiated Tablet", "Ixchel's Torment", "Jade Amulet", "Jade Talisman", "Jade Tiara", "Jaw Trap", "Jewelled Gloves", "Jingling Crest Shield", "Jiquani's Soul Core of Abundance", "Jiquani's Soul Core of Automation", "Jiquani's Soul Core of Malediction", "Jiquani's Soul Core of Munitions", "Jiquani's Soul Core of Quaking", "Jiquani's Soul Core of Radiance", "Jiquani's Soul Core of Rallying", "Jiquani's Soul Core of Rippling", "Jiquani's Soul Core of Severing", "Jiquani's Soul Core of Snares", "Jiquani's Soul Core of Squalls", "Jiquani's Soul Core of Targeting", "Jiquani's Soul Core of Thundering", "Jiquani's Thesis", "Kalguuran Cuffs", "Kalguuran Forgehammer", "Kalguuran Shortsword", "Kalisa's Crescendo", "Kamasa's Orb of Sacrifice", "Kamasan Tiara", "Kaom's Madness", "Katla's Gloom", "Keth Raiment", "Khanda", "Khatal's Rejuvenation", "Kinetic Ring", "Knight Armour", "Knightly Mitts", "Kolr's Hunt", "Kopec's Orb of Sacrifice", "Kulemak's Dominion", "Kulemak's Invitation", "Kurgal's Gaze", "Kurgal's Leash", "Lace Hood", "Laced Boots", "Lady Hestra's Rune of Winter", "Lamellar Mail", "Lament Amulet", "Laminate Buckler", "Lapis Amulet", "Lattice Sandals", "Lavish Crown", "Lavish Wombgift", "Layered Gauntlets", "Lazuli Ring", "Leaden Greathammer", "Leather Buckler", "Leather Vest", "Leatherbound Hood", "Leatherplate Boots", "Lesser Adept Rune", "Lesser Body Rune", "Lesser Charging Rune", "Lesser Desert Rune", "Lesser Essence of Abrasion", "Lesser Essence of Alacrity", "Lesser Essence of Battle", "Lesser Essence of Command", "Lesser Essence of Electricity", "Lesser Essence of Enhancement", "Lesser Essence of Flames", "Lesser Essence of Grounding", "Lesser Essence of Haste", "Lesser Essence of Ice", "Lesser Essence of Insulation", "Lesser Essence of Opulence", "Lesser Essence of Ruin", "Lesser Essence of Seeking", "Lesser Essence of Sorcery", "Lesser Essence of Thawing", "Lesser Essence of the Body", "Lesser Essence of the Infinite", "Lesser Essence of the Mind", "Lesser Glacial Rune", "Lesser Inspiration Rune", "Lesser Iron Rune", "Lesser Jeweller's Orb", "Lesser Mind Rune", "Lesser Rebirth Rune", "Lesser Resolve Rune", "Lesser Robust Rune", "Lesser Stone Rune", "Lesser Storm Rune", "Lesser Ward Rune", "Lethal Trap", "Leyline Focus", "Leylines", "Linen Belt", "Linen Wraps", "Liquid Despair", "Liquid Disgust", "Liquid Envy", "Liquid Paranoia", "Liquid Verisium", "Lithe Blade", "Lizardscale Boots", "Loaded Belt", "Long Belt", "Long Quarterstaff", "Lumbering Talisman", "Lumen Mace", "Lunar Amulet", "Lunar Quarterstaff", "Lundara's Gale", "Luxurious Slippers", "Machete", "Magus Tiara", "Mail Belt", "Mail Sabatons", "Mail Vestments", "Maji Platemail", "Maji Talisman", "Makeshift Crossbow", "Mammoth Targe", "Marabout Garb", "Maraketh Cuirass", "Marauding Mace", "Mark of Silas", "Martyr Crown", "Masked Greathelm", "Massive Greathammer", "Massive Mitts", "Masterwork Rune", "Masterwork Trap", "Mechanised Trap", "Medved's Crest of the Circle", "Medved's Felling", "Medved's Saga", "Medved's Tending", "Meginord's Pride", "Messer", "Midnight Dirk", "Mind Rune", "Mirror of Kalandra", "Mnemonic Ring", "Molten Hammer", "Molten Shortsword", "Monastic Garb", "Morgana's Tempest", "Morning Star", "Mortuary Sword", "Mosaic Targe", "Moulded Mitts", "Mystic Alloy", "Mórrigan's Insight", "Necrotic Catalyst", "Nettle Talisman", "Neural Catalyst", "Ngamahu's Fire", "Noble Circlet", "Noble Sabatons", "Oak Greathammer", "Obliterator Bow", "Oisín's Oath", "Olroth's Conviction", "Olroth's Crest of the Sun", "Olroth's Hubris", "Olroth's Reliquary Key", "Olroth's Saga", "Omen Crest Shield", "Omen Sceptre", "Omen of Abyssal Echoes", "Omen of Amelioration", "Omen of Answered Prayers", "Omen of Bartering", "Omen of Catalysing Exaltation", "Omen of Chance", "Omen of Corruption", "Omen of Dextral Annulment", "Omen of Dextral Crystallisation", "Omen of Dextral Erasure", "Omen of Dextral Exaltation", "Omen of Dextral Necromancy", "Omen of Gambling", "Omen of Greater Exaltation", "Omen of Light", "Omen of Putrefaction", "Omen of Refreshment", "Omen of Reinforcements", "Omen of Resurgence", "Omen of Sanctification", "Omen of Secret Compartments", "Omen of Sinistral Annulment", "Omen of Sinistral Crystallisation", "Omen of Sinistral Erasure", "Omen of Sinistral Exaltation", "Omen of Sinistral Necromancy", "Omen of Whittling", "Omen of the Ancients", "Omen of the Blackblooded", "Omen of the Blessed", "Omen of the Hunt", "Omen of the Liege", "Omen of the Sovereign", "Oneiric Ring", "Opiloti's Soul Core of Assault", "Opulent Gloves", "Oracular Focus", "Orb of Alchemy", "Orb of Annulment", "Orb of Augmentation", "Orb of Chance", "Orb of Extraction", "Orb of Transmutation", "Orichalcum Spear", "Origin Cradle", "Origin Spark", "Ornate Belt", "Ornate Buckler", "Ornate Gauntlets", "Ornate Greaves", "Ornate Knife", "Ornate Longsword", "Ornate Mitts", "Ornate Plate", "Ornate Ringmail", "Ornate Wombgift", "Overclad Armour", "Overseer Tablet", "Owl Idol", "Ox Idol", "Painted Tower Shield", "Panther Idol", "Paquate's Pact", "Paragon Greathelm", "Paralysing Staff", "Passion of Aldur", "Pathfinder Coat", "Pauascale Gloves", "Pearl Buckler", "Pearl Ring", "Pearlescent Amulet", "Pelage Targe", "Penetrating Quiver", "Penumbra Amulet", "Penumbra Ring", "Perching Staff", "Perfect Adept Rune", "Perfect Body Rune", "Perfect Chaos Orb", "Perfect Charging Rune", "Perfect Desert Rune", "Perfect Essence of Abrasion", "Perfect Essence of Alacrity", "Perfect Essence of Battle", "Perfect Essence of Command", "Perfect Essence of Electricity", "Perfect Essence of Enhancement", "Perfect Essence of Flames", "Perfect Essence of Grounding", "Perfect Essence of Haste", "Perfect Essence of Ice", "Perfect Essence of Insulation", "Perfect Essence of Opulence", "Perfect Essence of Ruin", "Perfect Essence of Seeking", "Perfect Essence of Sorcery", "Perfect Essence of Thawing", "Perfect Essence of the Body", "Perfect Essence of the Infinite", "Perfect Essence of the Mind", "Perfect Exalted Orb", "Perfect Flux", "Perfect Glacial Rune", "Perfect Inspiration Rune", "Perfect Iron Rune", "Perfect Jeweller's Orb", "Perfect Mind Rune", "Perfect Orb of Augmentation", "Perfect Orb of Transmutation", "Perfect Rebirth Rune", "Perfect Regal Orb", "Perfect Resolve Rune", "Perfect Robust Rune", "Perfect Stone Rune", "Perfect Storm Rune", "Perfect Ward Rune", "Permafrost Staff", "Phalanx Tower Shield", "Pilgrim Vestments", "Pious Leggings", "Pious Quarterstaff", "Plate Belt", "Plate Gauntlets", "Plate Piercer", "Plated Buckler", "Plated Mace", "Plumed Cap", "Pointed Maul", "Polished Bracers", "Portent Amulet", "Potent Liquid Contempt", "Potent Liquid Ferocity", "Potent Liquid Melancholy", "Powered by Verisium", "Precise Greathammer", "Preserved Collarbone", "Preserved Cranium", "Preserved Jawbone", "Preserved Rib", "Primal Markings", "Primate Idol", "Primed Quiver", "Primordial Blade", "Prismatic Alloy", "Prismatic Ring", "Pronged Spear", "Protective Alloy", "Prototype Seventeen", "Pyrophyte Staff", "Quickslip Shoes", "Quilted Vest", "Quipolatl's Soul Core of Flow", "Quipolatl's Thesis", "Rabbit Idol", "Radiant Focus", "Raider Plate", "Rain of Blades", "Rakiata's Flow", "Rambler Jacket", "Rampart Tower Shield", "Ratha's Assault", "Rattling Sceptre", "Raven's Reflection", "Raven-Touched Shard", "Ravenous Staff", "Raw Bloodstone", "Rawhide Belt", "Razor Quarterstaff", "Reaping Staff", "Reaver Catalyst", "Rebirth Rune", "Reckoner Jacket", "Recurve Bow", "Reefsteel Greaves", "Refined Adaptive Catalyst", "Refined Breach Ring", "Refined Carapace Catalyst", "Refined Chayula's Catalyst", "Refined Esh's Catalyst", "Refined Flesh Catalyst", "Refined Necrotic Catalyst", "Refined Neural Catalyst", "Refined Reaver Catalyst", "Refined Sibilant Catalyst", "Refined Skittering Catalyst", "Refined Trap", "Refined Tul's Catalyst", "Refined Uul-Netol's Catalyst", "Refined Xoph's Catalyst", "Reflecting Staff", "Regal Orb", "Regal Shard", "Remnants of Kalguur", "Rending Staff", "Repulsion", "Resolve Rune", "Revelatory Wombgift", "Revered Starlit Ore", "Revered Vestments", "Rhoahide Coat", "Ridged Buckler", "Righteous Cuffs", "Rigwald's Ferocity", "Ring", "Ringmail Gauntlets", "Ritual Dagger", "Ritual Tablet", "Ritualistic Reliquary Key", "Riveted Mitts", "Roaring Staff", "Roaring Talisman", "Robust Rune", "Rogue Armour", "Romira's Requital", "Rope Cuffs", "Rough Greaves", "Royal Tower Shield", "Ruby", "Ruby Charm", "Ruby Ring", "Ruination Maul", "Rune of Accumulation", "Rune of Confrontation", "Rune of Consistency", "Rune of Culmination", "Rune of Foundations", "Rune of Liberation", "Rune of Reach", "Rune of Renown", "Rune of Vital Flame", "Rune of Vitality", "Rune of the Blossom", "Rune of the Hunt", "Rune of the Prism", "Runeforged Blades", "Runic Alloy", "Runic Extraction", "Runic Fork", "Runic Infusion", "Runic Reprieve", "Rusted Cuirass", "Rusted Greathelm", "Sabre", "Sacral Quiver", "Sacramental Robe", "Sacred Bloom", "Sacred Focus", "Sacred Maul", "Sacrificial Mantle", "Sacrificial Regalia", "Saintly Crown", "Sanctified Staff", "Sandsworn Sandals", "Sanguine Iron", "Sapphire", "Sapphire Charm", "Sapphire Ring", "Saqawal's Rune of Erosion", "Saqawal's Rune of Memory", "Saqawal's Rune of the Sky", "Scale Mail", "Scalper's Jacket", "Scarlet Hide", "Scarlet Pendant", "Scouring Flame", "Scout's Vest", "Scroll of Wisdom", "Seaglass Spear", "Seal Relic", "Searing Wand", "Seastorm Mantle", "Sectioned Bracers", "Secured Leggings", "Secured Wraps", "Sekhema Sandals", "Sekheman Crest Shield", "Sentinel Greathelm", "Seraph's Heart", "Serle's Triumph", "Serpentscale Coat", "Serrated Quiver", "Sevira's Devotion", "Sevira's Malice", "Shabby Hood", "Shaded Mask", "Shaman Mantle", "Shattered Triskelion", "Shielded Helm", "Shortbow", "Shrine Sceptre", "Shrouded Vest", "Sibilant Catalyst", "Siege Crossbow", "Sigil Crest Shield", "Signet Cuffs", "Signet Wombgift", "Silas' Hunger", "Silk Robe", "Silk Slippers", "Silver Charm", "Silver Key", "Simulacrum", "Simulacrum Splinter", "Sin's Lament", "Sinew Belt", "Sinister Quarterstaff", "Sione's Temper", "Siphoning Wand", "Sirenscale Gloves", "Skittering Catalyst", "Skullcrusher Quarterstaff", "Skycrown Tiara", "Skyfall", "Sleek Jacket", "Slim Mace", "Slipstrike Vest", "Smithing Hammer", "Smooth Quarterstaff", "Smuggler Coat", "Snake Idol", "Soaring Mask", "Soaring Spear", "Soaring Targe", "Solar Amulet", "Soldier Cuirass", "Soldier Greathelm", "Solerai's Spite", "Solid Mask", "Sombre Gloves", "Sorcerous Tiara", "Soul Core of Atmohua", "Soul Core of Azcapa", "Soul Core of Cholotl", "Soul Core of Citaqualotl", "Soul Core of Jiquani", "Soul Core of Opiloti", "Soul Core of Puhuarte", "Soul Core of Quipolatl", "Soul Core of Tacati", "Soul Core of Ticaba", "Soul Core of Topotante", "Soul Core of Tzamoto", "Soul Core of Vizoma", "Soul Core of Xopec", "Soul Core of Zalatl", "Soul Core of Zantipi", "Sovereign Alloy", "Sovereign Iron", "Spectral Kris", "Spiked Buckler", "Spiked Club", "Spiked Spear", "Spined Bracers", "Spiny Talisman", "Spiral Wraps", "Spired Greathelm", "Spiritbone Crown", "Splintered Tower Shield", "Stacked Sabatons", "Stag Idol", "Stalking Belt", "Stalking Bracers", "Stalking Spear", "Starlit Ore", "Staunching Charm", "Steel Plate", "Steelmail Gauntlets", "Steelpoint Quarterstaff", "Steelpoint Shoes", "Stellar Amulet", "Stitched Gloves", "Stoat Idol", "Stocky Mitts", "Stoic Sceptre", "Stone Charm", "Stone Greaves", "Stone Rune", "Stone Tower Shield", "Storm Dagger", "Storm Rune", "Stout Crossbow", "Straw Sandals", "Strider Vest", "Strife Pick", "Striking Quarterstaff", "Striking Spear", "Studded Greatclub", "Studded Sandals", "Studded Vest", "Styrn's Ferocity", "Styrn's Mountain", "Suede Bracers", "Swift Alloy", "Swiftstalker Coat", "Tacati's Ire", "Tacati's Soul Core of Affliction", "Tangmazu's Reliquary Key", "Tangmazu's Thurible", "Tapestry Relic", "Tasalian Focus", "Tasalian Greaves", "Tasalio's Rhythm", "Tattered Robe", "Tawhoa's Tending", "Tawhoan Greatclub", "Tawhoan Tower Shield", "Tecrod's Gaze", "Tecrod's Revenge", "Tempered Mitts", "Temple Maul", "Temple Spear", "Temple Tablet", "Temporal Blade", "Tenebrous Amulet", "Tenebrous Crown", "Tenebrous Ring", "Tense Crossbow", "Test of Cunning Barya", "Test of Strength Barya", "Test of Time Barya", "Test of Will Barya", "Thane Girt's Rune of Wildness", "Thane Grannell's Rune of Mastery", "Thane Leld's Rune of Spring", "Thane Mail", "Thane Myrk's Rune of Summer", "Thaumaturgic Flux (Level 1)", "Thaumaturgic Flux (Level 10)", "Thaumaturgic Flux (Level 11)", "Thaumaturgic Flux (Level 12)", "Thaumaturgic Flux (Level 13)", "Thaumaturgic Flux (Level 14)", "Thaumaturgic Flux (Level 15)", "Thaumaturgic Flux (Level 16)", "Thaumaturgic Flux (Level 17)", "Thaumaturgic Flux (Level 18)", "Thaumaturgic Flux (Level 19)", "Thaumaturgic Flux (Level 2)", "Thaumaturgic Flux (Level 20)", "Thaumaturgic Flux (Level 3)", "Thaumaturgic Flux (Level 4)", "Thaumaturgic Flux (Level 5)", "Thaumaturgic Flux (Level 6)", "Thaumaturgic Flux (Level 7)", "Thaumaturgic Flux (Level 8)", "Thaumaturgic Flux (Level 9)", "Thawing Charm", "The Arbiter's Reliquary Key", "The Greatwolf's Rune of Claws", "The Greatwolf's Rune of Willpower", "The Runebinder's Alloy", "The Runefather's Alloy", "The Trialmaster's Reliquary Key", "The Triskelion Reforged", "Threaded Shoes", "Thrud's Might", "Thunder Talisman", "Tideseer Mantle", "Time-Lost Diamond", "Time-Lost Emerald", "Time-Lost Ruby", "Time-Lost Sapphire", "Timeless Jewel", "Titan Mitts", "Tonal Focus", "Topaz Charm", "Topaz Ring", "Topotante's Soul Core of Dampening", "Torment Club", "Torn Gloves", "Totemic Greatclub", "Totemic Greaves", "Tournament Mail", "Toxic Quiver", "Transcendent Alloy", "Transcendent Mana Flask", "Transmutation Shard", "Trapper Hood", "Trarthan Cannon", "Tribal Mask", "Trickster's Shard", "Trimmed Greaves", "Triskelion Cascade", "Tul's Avalanche", "Tul's Catalyst", "Tul's Stillness", "Twig Circlet", "Twig Focus", "Twilight Reliquary Key", "Twilight Tiara", "Twisted Amulet", "Twisted Wand", "Two-Point Quiver", "Two-Stone Ring", "Tyrant Blade", "Tzamoto's Soul Core of Ferocity", "Uhtred's Augury", "Uhtred's Constellation", "Uhtred's Crest of the Chalice", "Uhtred's Exodus", "Uhtred's Omen", "Uhtred's Rite", "Uhtred's Saga", "Uhtred's Sidereus", "Ulaman's Gaze", "Ultimate Life Flask", "Ultimate Mana Flask", "Umbral Garb", "Undying Hide", "Unset Ring", "Urn Relic", "Uromoti's Soul Core of Attenuation", "Uruk's Smelting", "Utility Belt", "Utility Wraps", "Utzaal Cuirass", "Uul-Netol's Catalyst", "Uul-Netol's Embrace", "Vaal Arcanist's Infuser", "Vaal Armourer's Infuser", "Vaal Blacksmith's Infuser", "Vaal Catalysing Infuser", "Vaal Crest Shield", "Vaal Cuirass", "Vaal Cultivation Orb", "Vaal Gloves", "Vaal Greaves", "Vaal Mitts", "Vaal Orb", "Vaal Siphoner", "Vaal Tower Shield", "Vaal Wraps", "Vagabond Armour", "Vampiric Sword", "Varashta's Blessing", "Vase Relic", "Veiled Mask", "Velour Shoes", "Velvet Cap", "Venerable Defender", "Venerable Starlit Ore", "Venerated Mantle", "Veridical Chain", "Veridical Starlit Ore", "Verisium", "Verisium Manifestations", "Vermeil Circlet", "Vermilion Gold", "Veteran Sabatons", "Vicious Talisman", "Victorious Fate", "Vile Robe", "Vilenta's Propulsion", "Viper Cap", "Viridi's Lead", "Visceral Quiver", "Visored Helm", "Vitalic Ring", "Void Flux", "Volant Quiver", "Volatile Wand", "Voltaic Barrier", "Voltaic Staff", "Voltaic Trap", "Voodoo Focus", "Vorana's Carnage", "Vorana's Crest of the Scythe", "Vorana's Saga", "Vorana's Siege", "Votive Raiment", "Vruun's Aftermath", "Vruun's Inevitability", "Wanderer Shoes", "War Spear", "War Wraps", "Warbow", "Ward Rune", "Wardbound Minions", "Warded Helm", "Warden Bow", "Warding Quarterstaff", "Warding Rune of Annihilation", "Warding Rune of Armature", "Warding Rune of Bodyguards", "Warding Rune of Courage", "Warding Rune of Desperation", "Warding Rune of Disintegration", "Warding Rune of Equinox", "Warding Rune of Glancing", "Warding Rune of Heart", "Warding Rune of Hollowing", "Warding Rune of Nourishment", "Warding Rune of Obsession", "Warding Rune of Protection", "Warding Rune of Reinforcement", "Warding Rune of Salvaging", "Warding Rune of Stability", "Warding Rune of Symbiosis", "Warding Starlit Ore", "Warlock Leggings", "Warlord Cuirass", "Warmonger Bow", "Warmonger Greathelm", "Warpick", "Warrior Greathelm", "Waxed Jacket", "Wayfarer Jacket", "Weaver Leggings", "Wicker Tiara", "Wide Belt", "Wildwood Talisman", "Wingbeat Talisman", "Winged Spear", "Withered Wand", "Wolf Idol", "Wolfskin Mantle", "Wooden Buckler", "Wooden Club", "Woven Cap", "Woven Focus", "Wrapped Greathelm", "Wrapped Quarterstaff", "Wrapped Sandals", "Wrath Sceptre", "Wyrmscale Coat", "Xesht's Reliquary Key", "Xibaqua's Rending", "Xipocado's Soul Core of Dominion", "Xopec's Soul Core of Power", "Xoph's Catalyst", "Xoph's Pyre", "Yaomac's Orb of Sacrifice", "Yugul's Orb of Sacrifice", "Zalatl's Soul Core of Insulation", "Zarokh's Refrain", "Zarokh's Reliquary Key", "Zarokh's Revolt", "Zealot Bow", "Zenith Vestments", "Zerphi's Infamy"]);
for(const gem_name of ['Uncut Skill Gem','Uncut Spirit Gem','Uncut Support Gem'])verified_bases.add(gem_name);
// Exact PoE2DB BaseType names absent from the bundled lists. Keep runic
// bases separate and never turn a market variant suffix into a game rule.
const additional_filter_bases=["Scimitar","Zarokh's Reliquary Key: Against the Darkness","Omen of Chaotic Effectiveness","Ancient Crisis Fragment","Ancient Rune of Blades","Ancient Rune of Extraction","Ancient Rune of Mechanism","Arced Blade","Ascetic Garb","Azmeri Reliquary Key","Barrier Quarterstaff","Bastard Sword","Bloodletting Dagger","Chieftain Cuirass","Commander Sword","Covetous Blade","Crone Knife","Expedition Logbook","Faded Crisis Fragment","Featherweight Boots","Frayed Shoes","Glass Shank","Greatbow","Marching Mace","Monument Greaves","Omen of Chaotic Monsters","Omen of Chaotic Quantity","Omen of Chaotic Rarity","Origin Core","Piercing Crossbow","Plated Vestments","Rotwood Oar","Runeforged Arced Blade","Runeforged Barbed Spear","Runeforged Bastard Sword","Runeforged Champion Cuirass","Runeforged Changeling Talisman","Runeforged Composite Bow","Runeforged Conqueror Plate","Runeforged Crescent Quarterstaff","Runeforged Crude Bow","Runeforged Crumbling Maul","Runeforged Cultist Greathammer","Runeforged Dualstring Bow","Runeforged Dyad Crossbow","Runeforged Familial Talisman","Runeforged Felled Greatclub","Runeforged Forge Maul","Runeforged Forked Spear","Runeforged Fur Plate","Runeforged Garment","Runeforged Gothic Quarterstaff","Runeforged Hardwood Spear","Runeforged Hunting Spear","Runeforged Ironhead Spear","Runeforged Kalguuran Forgehammer","Runeforged Leaden Greathammer","Runeforged Long Quarterstaff","Runeforged Makeshift Crossbow","Runeforged Marching Mace","Runeforged Morning Star","Runeforged Nettle Talisman","Runeforged Oak Greathammer","Runeforged Pointed Maul","Runeforged Recurve Bow","Runeforged Shortbow","Runeforged Slim Mace","Runeforged Spiked Club","Runeforged Steelpoint Quarterstaff","Runeforged Studded Greatclub","Runeforged Temple Maul","Runeforged Tense Crossbow","Runeforged Vicious Talisman","Runeforged War Spear","Runeforged Warden Bow","Runeforged Warpick","Runeforged Winged Spear","Runeforged Wooden Club","Runeforged Wrapped Quarterstaff","Runeforged Zealot Bow","Runemastered Aberrant Sledge","Runemastered Adorned Coat","Runemastered Aged Cuffs","Runemastered Altar Robe","Runemastered Ancestral Mail","Runemastered Anchorite Garb","Runemastered Ancient Leggings","Runemastered Ancient Mail","Runemastered Ancient Visor","Runemastered Array Buckler","Runemastered Assassin Garb","Runemastered Barricade Tower Shield","Runemastered Beaded Circlet","Runemastered Blacksteel Tower Shield","Runemastered Blazon Crest Shield","Runemastered Bolstered Mitts","Runemastered Bone Raiment","Runemastered Braced Sabatons","Runemastered Brimmed Helm","Runemastered Bronze Greaves","Runemastered Burnished Gauntlets","Runemastered Chain Mail","Runemastered Chain Tiara","Runemastered Cinched Boots","Runemastered Cleric Vestments","Runemastered Cloaked Mail","Runemastered Corvus Mantle","Runemastered Covered Sabatons","Runemastered Covert Hood","Runemastered Cowled Helm","Runemastered Crescent Targe","Runemastered Crucible Tower Shield","Runemastered Crystal Focus","Runemastered Cultist Crown","Runemastered Decorated Helm","Runemastered Doubled Gauntlets","Runemastered Dyad Crossbow","Runemastered Elementalist Robe","Runemastered Elite Greathelm","Runemastered Emblem Crest Shield","Runemastered Embossed Boots","Runemastered Embroidered Gloves","Runemastered Engraved Focus","Runemastered Explorer Armour","Runemastered Exquisite Vest","Runemastered Face Mask","Runemastered Familial Talisman","Runemastered Feathered Robe","Runemastered Feathered Sandals","Runemastered Felled Greatclub","Runemastered Felt Cap","Runemastered Fierce Greathelm","Runemastered Fine Bracers","Runemastered Firm Bracers","Runemastered Full Plate","Runemastered Furtive Wraps","Runemastered Gauze Wraps","Runemastered Gilded Vestments","Runemastered Gold Circlet","Runemastered Goldcast Cuffs","Runemastered Gothic Quarterstaff","Runemastered Grand Manchettes","Runemastered Grand Regalia","Runemastered Grand Visage","Runemastered Guarded Helm","Runemastered Hardwood Targe","Runemastered Havoc Raiment","Runemastered Heavy Belt","Runemastered Heavy Crown","Runemastered Heraldric Tower Shield","Runemastered Hermit Garb","Runemastered Heroic Armour","Runemastered Hewn Mask","Runemastered Hooded Mask","Runemastered Horned Crown","Runemastered Hunter Hood","Runemastered Hunting Shoes","Runemastered Intricate Crest Shield","Runemastered Intricate Gloves","Runemastered Iron Crown","Runemastered Iron Cuirass","Runemastered Iron Greaves","Runemastered Ironclad Vestments","Runemastered Ironhead Spear","Runemastered Jade Tiara","Runemastered Jewelled Gloves","Runemastered Jingling Crest Shield","Runemastered Keth Raiment","Runemastered Knight Armour","Runemastered Lace Hood","Runemastered Laced Boots","Runemastered Lattice Sandals","Runemastered Layered Gauntlets","Runemastered Leather Vest","Runemastered Leatherbound Hood","Runemastered Lizardscale Boots","Runemastered Long Quarterstaff","Runemastered Mail Sabatons","Runemastered Mail Vestments","Runemastered Marabout Garb","Runemastered Maraketh Cuirass","Runemastered Martyr Crown","Runemastered Moulded Mitts","Runemastered Nettle Talisman","Runemastered Oak Greathammer","Runemastered Omen Crest Shield","Runemastered Ornate Buckler","Runemastered Ornate Ringmail","Runemastered Pathfinder Coat","Runemastered Pauascale Gloves","Runemastered Pilgrim Vestments","Runemastered Plate Gauntlets","Runemastered Plated Buckler","Runemastered Plumed Cap","Runemastered Primal Markings","Runemastered Quilted Vest","Runemastered Rampart Tower Shield","Runemastered Revered Vestments","Runemastered Rhoahide Coat","Runemastered Ridged Buckler","Runemastered Ringmail Gauntlets","Runemastered Riveted Mitts","Runemastered Rogue Armour","Runemastered Rope Cuffs","Runemastered Rough Greaves","Runemastered Runic Fork","Runemastered Rusted Cuirass","Runemastered Rusted Greathelm","Runemastered Sacrificial Mantle","Runemastered Sacrificial Regalia","Runemastered Scale Mail","Runemastered Scholar's Raiment","Runemastered Scout's Vest","Runemastered Sectioned Bracers","Runemastered Secured Leggings","Runemastered Shabby Hood","Runemastered Shaman Mantle","Runemastered Shielded Helm","Runemastered Shrouded Vest","Runemastered Sigil Crest Shield","Runemastered Silk Robe","Runemastered Silk Slippers","Runemastered Smuggler Coat","Runemastered Soldier Greathelm","Runemastered Solid Mask","Runemastered Sombre Gloves","Runemastered Spiked Buckler","Runemastered Spiral Wraps","Runemastered Spired Greathelm","Runemastered Spiritbone Crown","Runemastered Splintered Tower Shield","Runemastered Stacked Sabatons","Runemastered Steel Plate","Runemastered Stitched Gloves","Runemastered Stocky Mitts","Runemastered Stone Greaves","Runemastered Straw Sandals","Runemastered Studded Boots","Runemastered Studded Greatclub","Runemastered Studded Vest","Runemastered Suede Bracers","Runemastered Tattered Robe","Runemastered Tempered Mitts","Runemastered Tenebrous Crown","Runemastered Tense Crossbow","Runemastered Threaded Shoes","Runemastered Tideseer Mantle","Runemastered Titan Mitts","Runemastered Torment Club","Runemastered Torment Jacket","Runemastered Torn Gloves","Runemastered Tribal Mask","Runemastered Trimmed Greaves","Runemastered Twig Circlet","Runemastered Twig Focus","Runemastered Vaal Cuirass","Runemastered Vaal Tower Shield","Runemastered Vampiric Longsword","Runemastered Veiled Mask","Runemastered Velvet Cap","Runemastered Venerable Defender","Runemastered Veridical Chain","Runemastered Verisium Cuffs","Runemastered Vermeil Circlet","Runemastered Viper Cap","Runemastered Voodoo Focus","Runemastered Warding Quarterstaff","Runemastered Warrior Greathelm","Runemastered Waxed Jacket","Runemastered Wayfarer Jacket","Runemastered Wicker Tiara","Runemastered Wooden Buckler","Runemastered Wooden Club","Runemastered Woven Focus","Runemastered Wrapped Greathelm","Runemastered Wrapped Sandals","Sanctuary Sword","Scholar's Raiment","Sevira's First Signet","Sevira's Second Signet","Sevira's Third Signet","Shortsword","Sickle Sword","Studded Boots","Tethering Bands","Tribal Bow","Twilight Longsword","Vampiric Longsword","Weathered Crisis Fragment","Winged Dagger"];
for(const name of additional_filter_bases)verified_bases.add(name);
// Read names and conservative eligibility only. External directives are never installed.
const reference_levels=['0-SOFT','4-VERY-STRICT','6-UBER-PLUS-STRICT'];
function reference_index(text){
 const names=new Set(),alerts=new Map();
 for(const block of text.split(/(?=^(?:Show|Hide|Minimal)\b)/m)){
  const lines=block.split('\n').map(line=>line.split('#')[0].trim()).filter(Boolean);
  if(!['Show','Hide','Minimal'].includes(lines[0]))continue;
  const selectors=lines.filter(line=>line.startsWith('BaseType '));
  if(selectors.length!==1||!/^BaseType ==(?: "[^"]+")+$/.test(selectors[0]))continue;
  const exact=[...selectors[0].matchAll(/"([^"]+)"/g)].map(match=>match[1]).filter(safe_filter_name);
  for(const name of exact)names.add(name);
  if(lines[0]!=='Show'||!lines.some(line=>/^(?:PlayAlertSound|MinimapIcon|CustomAlertSound)\b/.test(line)))continue;
  const conditions=lines.slice(1).filter(line=>!/^(?:BaseType |Class |Set\w+ |Play\w+ |MinimapIcon |CustomAlertSound\w* |DisableDropSound\w*|EnableDropSound\w*)/.test(line));
  // Do not widen conditional rules for sockets, stacks, gem levels or rare equipment.
  if(conditions.length&&!(conditions.length===1&&conditions[0]==='Rarity Unique'))continue;
  for(const name of exact)alerts.set(name,conditions[0]?'Unique':'');
 }
 return {names,alerts};
}
function compare_references(books,baseline,now){
 if(books.length!==3)throw Error('Missing NeverSink tier');
 const versions=new Set();
 const indexes=books.map((book,index)=>{
  const version=book.match(/^# VERSION:\s+([\w.-]{1,36})\s*$/m)?.[1];
  if(!version||book.length>1500000||book.match(/^# TYPE:\s+([\w-]+)/m)?.[1]!==reference_levels[index])throw Error('Invalid NeverSink header');
  versions.add(version);
  const parsed=reference_index(book);
  return parsed;
 });
 if(versions.size!==1)throw Error('Mixed NeverSink versions');
 return finish_reference(indexes,baseline,[...versions][0],now);
}
function finish_reference(indexes,baseline,version,now){
 if(indexes.some(index=>index.names.size<1100))throw Error('Incomplete NeverSink tier');
 const names=new Set(indexes.flatMap(index=>[...index.names]));
 if([...baseline].filter(name=>names.has(name)).length<baseline.size*.8)throw Error('Unexpected base changes');
 const watch=[];
 for(const name of names){
  if(baseline.has(name)||verified_bases.has(name))continue;
  const votes=indexes.filter(index=>index.alerts.has(name)).map(index=>index.alerts.get(name));
  if(votes.length>=2&&new Set(votes).size===1)watch.push([name,votes[0]]);
 }
 if(watch.length>180)throw Error('Unexpected reference additions');
 return {version,checked:now,names:[...names],watch};
}
function reference_baseline(){
 const baseline=new Set();
 for(const [key,text] of Object.entries(assets)){
  if(/^Atlas_(?:Level_[1-5]|Value_Base)\.filter$/.test(key))
   for(const name of reference_index(text).names)baseline.add(name);
 }
 if(baseline.size<1100)throw Error('Missing baseline');
 return baseline;
}
function desktop_reference(data,baseline,now){
 if(typeof data.version!=='string'||!/^[\w.-]{1,36}$/.test(data.version)||!Number.isSafeInteger(data.checked)||
    data.checked>now+60000||now-data.checked>=86400000)throw Error('Invalid reference time or version');
 const indexes=reference_levels.map(()=>({names:new Set(),alerts:new Map()}));
 for(const [name,flags] of Object.entries(data.names)){
  if(!safe_filter_name(name)||typeof flags!=='string'||!/^[-012]{3}$/.test(flags)||flags==='---')throw Error('Invalid reference name');
  indexes.forEach((index,i)=>{
   if(flags[i]!=='-')index.names.add(name);
   if(flags[i]==='1'||flags[i]==='2')index.alerts.set(name,flags[i]==='2'?'Unique':'');
  });
 }
 return {...finish_reference(indexes,baseline,data.version,data.checked),source:'desktop'};
}
async function share_reference(env,profile_row,data){
 const key='desktop-v1:'+profile_row.id;
 const saved=await read_filter_record(env,'__market','filter_names',key);
 if(saved?.checked>data.checked)return data.checked;
 let current=saved;
 if(!saved||saved.checked!==data.checked){
  try{current=desktop_reference(data,reference_baseline(),Date.now());}catch{return null;}
  await put_queue_record(env,'__market','filter_names',key,current);
 }
 // If a run has already read its inputs, the helper must retry after it commits.
 const profile=JSON.parse(profile_row.value);
 if(profile.lock_until>Date.now())return null;
 const last=await read_filter_record(env,profile_row.owner,'filter_artifact',profile_row.id);
 if(!last?.discovery?.total||last.discovery.stale||
    (last.discovery.source==='desktop'&&last.discovery.version!==current.version)){
  const scheduled=await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?')
   .bind(JSON.stringify({...profile,next_attempt_at:0}),profile_row.owner,'filter_profile',profile_row.id,profile_row.value).run();
  if(!scheduled.meta.changes)return null;
 }
 return current.checked;
}
async function season_reference(env,league,now){
 const cache_key='neversink-v1:'+league;
 const saved=await read_filter_record(env,'__market','filter_names',cache_key);
 if(saved?.retry>now&&now-saved.checked<86400000)return saved;
 const origins=[
  'https://raw.githubusercontent.com/NeverSinkDev/NeverSink-Filter-for-PoE2/main/',
  'https://cdn.jsdelivr.net/gh/NeverSinkDev/NeverSink-Filter-for-PoE2@main/'
 ];
 for(const origin of origins){
  try{
   const books=await Promise.all(reference_levels.map(async level=>{
    const filename=encodeURIComponent("NeverSink's filter 2 - "+level+'.filter').replaceAll("'",'%27');
    const response=await fetch(origin+filename,{headers:{Accept:'text/plain'},redirect:'manual',signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw Error('NeverSink HTTP '+response.status);
    return response.text();
   }));
   const current={...compare_references(books,reference_baseline(),now),source:origin===origins[0]?'github':'cdn',retry:now+3600000};
   await put_queue_record(env,'__market','filter_names',cache_key,current);
   return current;
  }catch{ /* Try the next complete set. Never mix revisions across sources. */ }
 }
 const desktop=await read_filter_record(env,'__market','filter_names','desktop-v1:'+league);
 if(desktop&&now-desktop.checked<86400000&&(!saved||desktop.checked>=saved.checked))
  return {...desktop,stale:now-desktop.checked>7200000};
 if(saved&&now-saved.checked<86400000)return {...saved,stale:true};
 return {names:[],watch:[],stale:true};
}
async function season_database_names(env,now){
 try{
  const manifest=await read_filter_record(env,database_owner,'index','current');
  if(!manifest?.version||!valid_version(manifest.version)||!(now-manifest.at<7*86400000)||manifest.at>now+300000)return [];
  const cached=await read_filter_record(env,database_owner,'index','filter-bases-v1');
  if(cached?.version===manifest.version)return cached.names;
  const chunks=await database_parts(env,manifest.version);
  if(chunks.length!==manifest.parts)return [];
  const compressed=Uint8Array.from(atob(chunks.join('')),char=>char.charCodeAt(0));
  const stream=new Response(compressed).body.pipeThrough(new DecompressionStream('gzip'));
  const reader=stream.getReader(),decoder=new TextDecoder();
  let length=0,text='';
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.byteLength;
   if(length>20000000){await reader.cancel();return [];}
   text+=decoder.decode(value,{stream:true});
  }
  const rows=JSON.parse(text+decoder.decode()).filter(row=>row.kind==='base');
  if(rows.length!==manifest.counts.base)return [];
  const names=[...new Set(rows.map(row=>row.name).filter(safe_filter_name))];
  await put_queue_record(env,database_owner,'index','filter-bases-v1',{version:manifest.version,names});
  return names;
 }catch{return [];}
}
function match_season_names(artifact,reference,database){
 const ns=new Set(reference.names),db=new Set(database);
 const priced=new Set(artifact.rows.map(row=>row.base_name));
 const watch=reference.watch.filter(([name])=>!priced.has(name));
 const added=[],from_db=[];
 for(const name of priced){
  if(verified_bases.has(name)||!safe_filter_name(name))continue;
  if(ns.has(name))added.push(name);
  else if(db.has(name))from_db.push(name);
 }
 return {league:artifact.league,version:reference.version,source:reference.source,checked:reference.checked,stale:!!reference.stale,
  total:ns.size,db_count:db.size,added,from_db,watch,bases:[],matched:[...priced].filter(name=>ns.has(name)).length};
}
function compatible_filter(artifact_data){
 if(!artifact_data?.overlay_text?.startsWith('# Atlas PoE2'))return artifact_data;
 // Migrate old cached overlays before validating against the current base names.
 if(/Crimson (Copper|Leather|Silver)/.test(artifact_data.overlay_text)){
  artifact_data=JSON.parse(JSON.stringify(artifact_data).replace(/Crimson (?:Copper|Leather|Silver)\b/g,current_filter_base));
 }
 const details=artifact_data.discovery;
 const allowed=new Set(verified_bases);
 if(details&&details.league===artifact_data.league){
  for(const name of [...details.added,...details.from_db])if(safe_filter_name(name))allowed.add(name);
 }
 const excluded=new Set(artifact_data.excluded_bases||[]);
 for(const row of artifact_data.rows||[])if(!allowed.has(row.base_name))excluded.add(row.base_name);
 const prior_count=(artifact_data.excluded_bases||[]).length;
 const overlay_text=artifact_data.overlay_text.replace(/^Show\n(?:    [^\n]*\n)+/gm,block=>{
  const name=block.match(/BaseType == "([^"]+)"/)?.[1];
  if(allowed.has(name))return block;
  excluded.add(name);
  return '';
 });
 if(!excluded.size)return artifact_data;
 return {...artifact_data,overlay_text,filter_text:overlay_text+'# Visible fallback for everything else\nShow\n',
  excluded_high:[...(artifact_data.excluded_high||[]),...artifact_data.rows.filter(row=>row.tier===0&&excluded.has(row.base_name)).map(row=>row.base_name)],excluded_bases:[...excluded],rows:artifact_data.rows.filter(row=>!excluded.has(row.base_name)),skipped_count:artifact_data.skipped_count+excluded.size-prior_count};
}
async function runner_filter_download(request,env){
 if(request.method!=='POST'||!await runner_authorized(request,env))return json({error:'计算服务认证失败'},401);
 const input_data=await read_job_body(request);
 if(typeof input_data.league!=='string'||input_data.league.length>100)return json({error:'赛季无效'},400);
 const profile_rows=await env.DB.prepare('SELECT owner,id,value FROM records WHERE kind=?').bind('filter_profile').all();
 const target_rows=await env.DB.prepare('SELECT owner,id,value FROM records WHERE kind=?').bind('filter_target').all();
 if(target_rows.results.length>1)return json({error:'同步目标不唯一'},409);
 const target_row=target_rows.results[0];
 let target_name=target_row?JSON.parse(target_row.value).league:input_data.league;
 const matching_rows=profile_rows.results.filter(row_data=>row_data.id===target_name&&JSON.parse(row_data.value).enabled);
 if(matching_rows.length!==1||(target_row&&matching_rows[0].owner!==target_row.owner))return json({error:'需要唯一的已启用赛季过滤器'},409);
 const profile_row=matching_rows[0];
 const last_check=target_row&&JSON.parse(target_row.value).checked_at;
 if(!last_check||Date.now()-last_check>300000){
  const listed=(await (await fetchMarket(new URL(upstream+'leagues'),env,{waitUntil:promise=>promise.catch(()=>{})})).json()).data.map(row=>row.id);
  const current_name=listed.find(name=>! /^(HC |Hardcore|Standard|Early Access|SSF )/i.test(name));
  if(!/^(HC |Hardcore|Standard|Early Access|SSF )/i.test(target_name)&&current_name&&current_name!==target_name){
   const next_profile={...validate_filter_settings({...JSON.parse(profile_row.value),craft_notes:[],league:current_name}),next_attempt_at:0,lock_until:0};
   await env.DB.prepare('INSERT INTO records (owner,kind,id,value) VALUES (?,?,?,?) ON CONFLICT(owner,kind,id) DO NOTHING').bind(profile_row.owner,'filter_profile',current_name,JSON.stringify(next_profile)).run();
   target_name=current_name;
  }
  await put_queue_record(env,profile_row.owner,'filter_target','primary',{league:target_name,checked_at:Date.now()});
  if(profile_row.id!==target_name)return json({error:'正在准备新赛季行情'},409);
 }
 const base_ack=input_data.base_feed?await receive_base_feed(env,profile_row,input_data.base_feed):null;
 if(input_data.feed_only===true)return json({base_ack});
 const reference_checked=input_data.reference?await share_reference(env,profile_row,input_data.reference):null;
 let artifact_data=compatible_filter(await read_filter_record(env,profile_row.owner,'filter_artifact',profile_row.id));
 if(!artifact_data)return json({error:'尚未生成'},409);
 if(input_data.safety_bands!==1)artifact_data={...artifact_data,legacy_safety:true};
 if(input_data.charm_bands!==1)artifact_data={...artifact_data,legacy_charms:true};
 if(input_data.market_bands!==1&&artifact_data.policy_version===3){
  // Older desktop validators only allow purple triangles and smaller downloads.
  const newer_names=new Set(additional_filter_bases);
  artifact_data={...artifact_data,legacy_bands:true,rows:artifact_data.rows.filter(row=>!newer_names.has(row.base_name))};
 }
 if(input_data.lineage_audio!==1&&artifact_data.policy_version===3){
  const legacy_name=name=>!/[À-ÖØ-öø-ÿ]/.test(name);
  artifact_data={...artifact_data,legacy_audio:true,rows:artifact_data.rows.filter(row=>legacy_name(row.base_name)),protected_bases:(artifact_data.protected_bases||[]).filter(legacy_name)};
 }
 const required_rules=(artifact_data.policy_version===3?artifact_data.rows:[]).filter(row=>row.tier===0&&row.price_exalted>=artifact_data.thresholds[0]).map(row=>[row.base_name,row.unique_mode?'Unique':row.rarity||'',row.gem_level||0]);
 const audio=await read_filter_record(env,'audio:'+profile_row.owner,'settings','primary');
 const rendered_text=artifact_data.policy_version===3?render_drops(artifact_data,1,Object.keys(audio?.items||{}),true):artifact_data.overlay_text;
 // Older helpers validate a smaller list of sound IDs. Keep their automatic refresh working.
 const older_levels={'10 300':'10 290','5 200':'5 265','4 170':'4 230','2 145':'2 195','2 95':'2 130','1 80':'1 110','1 55':'1 70'};
 const volume_text=input_data.contrast_audio===1?rendered_text:rendered_text.replace(/^    PlayAlertSound (\d+ \d+)$/gm,(line,pair)=>older_levels[pair]?'    PlayAlertSound '+older_levels[pair]:line);
 const client_text=input_data.audit_version===1?volume_text:volume_text.replace(/^    PlayAlertSound 6 300$/gm,'    PlayAlertSound 8 280');
 const supported_text=input_data.charm_bands===1?client_text:client_text
  .replace(/^    PlayAlertSound 8 280$/gm,'    PlayAlertSound 3 280')
  .replace(/^    PlayAlertSound 10 290$/gm,'    PlayAlertSound 6 290');
 const overlay_text=input_data.material_audio===1?supported_text:supported_text.replace(/^    PlayAlertSound 4 230$/gm,'    PlayAlertSound 2 195');
 return json({base_ack,base_health:artifact_data.base_health,base_samples:artifact_data.craft_samples,reference_checked,discovery:artifact_data.discovery,...(input_data.audit_version===1&&artifact_data.policy_version===3?{audit_version:1,audit_rows:audit_samples(artifact_data),cloud_audit:artifact_data.cloud_audit}:{}),craft_status:artifact_data.craft_status,craft_count:artifact_data.craft_quotes?.length,craft_samples:artifact_data.craft_samples,required_rules,policy_version:artifact_data.policy_version,protected_bases:artifact_data.protected_bases,excluded_bases:artifact_data.excluded_bases,thresholds:artifact_data.thresholds,threshold_source:artifact_data.threshold_source,sample_size:artifact_data.sample_size,divine_price:artifact_data.divine_price,premium:premium_audio(artifact_data.rows,artifact_data.thresholds?.[0]),audio,league:artifact_data.league,generated_at:artifact_data.generated_at,overlay_text,validation:artifact_data.validation});
}
async function read_filter_record(env,owner_id,kind_name,record_id){
 const record_row=await env.DB.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind(owner_id,kind_name,record_id).first();
 return record_row?JSON.parse(record_row.value):null;
}
// Parse public page data only. Never evaluate scripts or query private endpoints.
function way_page_data(html){
 const pieces=[];
 for(const match of html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs)){
  const piece=JSON.parse(match[1])[1];
  if(typeof piece==='string')pieces.push(piece);
 }
 const stream=pieces.join('');
 const start=stream.indexOf('"initial":{"league"');
 if(start<0)throw new Error('Missing base book');
 const offset=start+10;
 let depth=0,quoted=false,book;
 for(let i=offset;i<stream.length;i++){
  const char=stream[i];
  if(quoted&&char==='\\'){i++;continue;}
  if(char==='"')quoted=!quoted;
  if(quoted)continue;
  if(char==='{')depth++;
  if(char==='}'&&--depth===0){book=JSON.parse(stream.slice(offset,i+1));break;}
 }
 return book;
}
const base_ranges=new Map([['<75',[1,74]],['75-79',[75,79]],['80',[80,80]],['81',[81,81]],['82',[82,82]],['83+',[83,null]]]);
function eligible_base(name,extra_names){
 return safe_filter_name(name)&&!name.startsWith('Runemastered ')&&
  ((craft_names.has(name)&&verified_bases.has(name))||extra_names.has(name));
}
function way_book(html,league,now,extra_names=new Set()){
 return checked_way_book(way_page_data(html),league,now,extra_names);
}
function checked_way_book(book,league,now,extra_names){
 function recent(day){
  const age=now-Date.parse(day+'T00:00:00Z');
  return /^\d{4}-\d\d-\d\d$/.test(day)&&age>=-3600000&&age<48*3600000;
 }
 if(book?.league!==league)throw Error('league');
 if(!recent(book.asOfDay))throw Error('stale');
 if(book.windowDays!==14||!Array.isArray(book.items))throw Error('schema');
 const quotes=[];
 for(const item of book.items){
  const name=item.nameEn;
  if(item.baseKind!=='normal'||!eligible_base(name,extra_names)||!recent(item.latestDay)||
     ['tablets','trial-coins','waystones'].includes(item.cls))continue;
  for(const [band,row] of Object.entries(item.bands||{})){
   if(!base_ranges.has(band)||!Number.isInteger(row?.listings)||row.listings<10||
    !Number.isFinite(row.p25Ex)||!Number.isFinite(row.medianEx)||!(row.p25Ex>0&&row.p25Ex<=row.medianEx&&row.medianEx<=1e9))continue;
   const [level,upper]=base_ranges.get(band);
   quotes.push({name,zh:String(item.names?.['zh-Hant']||'').slice(0,100),level,upper,band,price:row.p25Ex,median:row.medianEx,listings:row.listings,at:new Date(now).toISOString(),day:item.latestDay});
  }
 }
 if(!quotes.length)throw Error('sample');
 return {quotes,day:book.asOfDay};
}
const base_categories=['Weapons','Armour','Accessories','Flasks'];
function n82_quotes(rows,extra_names,now){
 const accepted=[];
 for(const [name,count,price,at] of rows){
  const age=now-Date.parse(at);
  if(!eligible_base(name,extra_names)||!Number.isInteger(count)||count<10||
     !Number.isFinite(price)||!(price>0&&price<=1e9)||!(age>=-300000&&age<86400000))continue;
  accepted.push({name,level:82,upper:82,band:'82',price,listings:count,at,provider:'n82'});
 }
 return accepted;
}
async function public_base_page(url,format){
 const response=await fetch(url,{headers:{'User-Agent':'PoE2-Market-Atlas/1.0',Accept:format==='html'?'text/html':'application/json'},signal:AbortSignal.timeout(8500),redirect:'manual'});
 if(!response.ok)throw Error('HTTP '+response.status);
 const content=await response.text();
 if(content.length>5000000)throw Error('size');
 return format==='html'?content:JSON.parse(content);
}
async function market_82(league,now,extra_names,env){
 const saved=env&&await read_filter_record(env,'__market','base82',league);
 if(saved&&now-saved.checked<10800000)return n82_quotes(saved.rows,extra_names,now);
 const origin='https://api.meetthemarket.gg';
 const meta=await public_base_page(origin+'/currency','json');
 if(meta.league_name!==league||!Number.isSafeInteger(meta.league_id)||meta.league_id<=0)throw Error('league');
 const groups=await Promise.allSettled(base_categories.map(async category=>{
  const data=await public_base_page(origin+'/bases?market=true&league_id='+meta.league_id+'&root_category='+category,'json');
  return data.filter(item=>item.root_category===category&&item.market?.normal82_listings>=10).map(item=>{
   const market=item.market;
   const at=String(market.snapshot_time);
   return [item.base_name,market.normal82_listings,market.normal82_min_price_exalted,/[Zz]|[+-]\d\d:\d\d$/.test(at)?at:at+'Z'];
  });
 }));
 const rows=groups.flatMap(group=>group.status==='fulfilled'?group.value:[]);
 const quotes=n82_quotes(rows,extra_names,now);
 if(env&&quotes.length&&groups.every(group=>group.status==='fulfilled'))
  await put_queue_record(env,'__market','base82',league,{checked:now,rows});
 return quotes;
}
// Public market rows only. Never accept remote rule text, arbitrary URLs or prices for other leagues.
async function receive_base_feed(env,profile_row,packet){
 const now=Date.now();
 if(!packet||packet.league!==profile_row.id||!Number.isSafeInteger(packet.checked)||
  now-packet.checked>10800000||packet.checked>now+60000||
  !Array.isArray(packet.way)||!Array.isArray(packet.n82)||packet.way.length>3000||packet.n82.length>1500||
  ![...packet.way,...packet.n82].every(row=>Array.isArray(row)&&row.length<=8&&safe_filter_name(row[0])))return null;
 const last=await read_filter_record(env,'__market','base_relay',profile_row.id);
 if(!last||last.checked<packet.checked)await put_queue_record(env,'__market','base_relay',profile_row.id,packet);
 const profile=JSON.parse(profile_row.value);
 if(profile.lock_until>now)return null;
 if((profile.base_checked||0)<packet.checked){
  const scheduled=await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?')
   .bind(JSON.stringify({...profile,next_attempt_at:0}),profile_row.owner,'filter_profile',profile_row.id,profile_row.value).run();
  if(!scheduled.meta.changes)return null;
 }
 return packet.checked;
}
function relay_book(packet,league,now,extra_names){
 if(packet?.league!==league||!(now-packet.checked>=-60000&&now-packet.checked<10800000))return null;
 const items=packet.way.map(([name,zh,cls,day,band,count,price,median])=>({
  nameEn:name,names:{'zh-Hant':zh},cls,latestDay:day,baseKind:'normal',bands:{[band]:{listings:count,p25Ex:price,medianEx:median}}
 }));
 return checked_way_book({items,league,asOfDay:packet.day,windowDays:14},league,packet.checked,extra_names);
}
function base_error(error){
 const message=String(error?.message);
 if(/^HTTP \d{3}$/.test(message))return message;
 if(/subrequest|limit exceeded/i.test(message))return '云端请求额度不足';
 if(/redirect/i.test(message))return '重定向不受支持';
 if(/not allowed|denied|blocked|forbidden/i.test(message))return '外部连接受限';
 if(/dns|resolve|ENOTFOUND/i.test(message))return '域名解析失败';
 if(/TLS|certificate|SSL/i.test(message))return '安全连接失败';
 if(/connection|network|fetch failed/i.test(message))return '连接失败';
 if(error?.name==='TypeError')return '响应格式或请求参数不兼容';
 return ({league:'赛季不符',stale:'数据日期过旧',schema:'统计窗口或格式变化',sample:'有效样本不足',size:'数据过大',
  'Missing base book':'页面缺少行情表'})[message]||(/timeout|abort/i.test(error?.name+' '+message)?'请求超时':error instanceof SyntaxError?'页面解析失败':'网络请求失败');
}
async function base_prices_api(request,env,url){
 const league=url.searchParams.get('league');
 if(request.method!=='GET'||!league||league.length>100)return json({error:'赛季无效'},400);
 const book=await read_filter_record(env,'__market','base_prices',league);
 if(!book||book.league!==league)return json({error:'暂无底材行情'},404);
 return json(book);
}
async function way_prices(artifact,previous,now=Date.now(),extra_names=new Set(),env=null){
 const league=artifact.league;
 const prior=previous?.league===league?previous:null;
 const health={primary:'',fallback:'',source:'',checked:now};
 const relay=env&&await read_filter_record(env,'__market','base_relay',league);
 let fresh=[],alternative=[];
 const url=new URL('https://www.poe2way.com/market/bases');
 url.searchParams.set('league',league);
 for(const address of [url,url.origin+url.pathname]){
  try{
   const book=way_book(await public_base_page(address,'html'),league,now,extra_names);
   fresh=book.quotes;
   artifact.craft_day=book.day;
   health.source=address===url?'POE2WAY':'POE2WAY 默认页';
   break;
  }catch(error){health.primary||=base_error(error);}
 }
 if(!fresh.length&&relay?.way?.length){
  try{
   const book=relay_book(relay,league,now,extra_names);
   if(book){
    fresh=book.quotes;
    artifact.craft_day=book.day;
    health.source='POE2WAY 本机核验';
   }
  }catch(error){health.relay=base_error(error);}
 }
 try{alternative=await market_82(league,now,extra_names,env);}
 catch(error){health.fallback=base_error(error);}
 if(!alternative.length&&relay?.league===league&&now-relay.checked<10800000){
  alternative=n82_quotes(relay.n82,extra_names,now);
  if(alternative.length)health.local_82=true;
 }
 health.n82=alternative.length;
 health.need_way=!fresh.length||health.source==='POE2WAY 本机核验';
 health.need_82=!alternative.length||!!health.local_82;
 const medium=artifact.thresholds[1];
 const band_key=row=>row.name+':'+row.band;
 const live=new Map(fresh.map(row=>[band_key(row),row]));
 const old=new Map();
 const guards=new Map();
 const known=new Set([...extra_names,...(prior?.discovery?.league===league?prior.discovery.bases||[]:[])]);
 // Only a new P25 for this exact band can retire its protection. Never refresh an old price's timestamp.
 for(const row of [...(prior?.craft_guards||[]),...(prior?.craft_quotes||[])]){
  const key=band_key(row);
  if(!base_ranges.has(row.band)||live.has(key)||!eligible_base(row.name,known))continue;
  const [level,upper]=base_ranges.get(row.band);
  if(row.level!==level||row.upper!==upper)continue;
  if(row.provider!=='n82'&&row.price>0&&row.median>=row.price&&now-Date.parse(row.at)>=-300000&&now-Date.parse(row.at)<86400000)
   old.set(key,{...row,retained:true});
  if(row.protected||row.price>=Math.min(medium,prior?.thresholds?.[1]??medium))guards.set(key,{name:row.name,band:row.band,level,upper,protected:true});
 }
 for(const row of alternative){
  const key=band_key(row);
  if(live.get(key)?.price>=medium||row.price<medium)continue;
  guards.set(key,{name:row.name,band:row.band,level:82,upper:82,protected:true,provider:'n82',price:row.price,listings:row.listings,at:row.at});
 }
 const combined=[...fresh,...old.values()];
 const charms=combined.filter(row=>row.name.endsWith(' Charm'));
 const selected=combined.filter(row=>!row.name.endsWith(' Charm')&&(row.price>=medium||row.name==='Greatsword'))
  .sort((a,b)=>Number(b.name==='Greatsword')-Number(a.name==='Greatsword')||b.price-a.price);
 artifact.craft_quotes=[...charms,...selected].map(row=>({...row,protected:!!row.protected||row.price>=medium}));
 artifact.craft_guards=[...guards.values()];
 if(artifact.discovery){
  const covered=new Set([...artifact.craft_quotes,...artifact.craft_guards].map(row=>row.name));
  artifact.discovery.bases=[...covered].filter(name=>!craft_names.has(name));
  artifact.discovery.watch=artifact.discovery.watch.filter(([name])=>!covered.has(name));
 }
 artifact.craft_samples=fresh.length;
 if(!fresh.length)artifact.craft_day=prior?.craft_day||null;
 health.protected=guards.size;
 health.extra=artifact.craft_guards.filter(row=>row.provider==='n82').length;
 artifact.base_health=health;
 artifact.craft_status=fresh.length?health.source+' · '+artifact.craft_day:
  (health.extra?'已切换至 Meet the Market · 仅物等 82':guards.size?'主源暂缺 · 仅保留历史保护':'白底行情暂缺');
 return {league,day:artifact.craft_day,rows:[...fresh,...old.values()]};
}
// Regenerate cached exclusions on the first heartbeat after a base-name migration.
const filter_revision="17-base-isolation";
function new_filter_batch(profile,batch){
 if(!batch||batch.league!==profile.league)return false;
 return profile.last_market_hour!==batch.hour||profile.missing_categories?.some(name=>batch.snapshots[name]);
}
async function refresh_economy_filter(env,context,owner_id,profile_row,batch=null){
 const original_data=JSON.parse(profile_row.value);
 if((original_data.threshold_version===filter_revision&&original_data.next_attempt_at>Date.now()&&!new_filter_batch(original_data,batch))||original_data.lock_until>Date.now())return;
 const locked_data={...original_data,lock_until:Date.now()+120000};
 const locked_text=JSON.stringify(locked_data);
 const lock_result=await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(locked_text,owner_id,'filter_profile',profile_row.id,profile_row.value).run();
 if(!lock_result.meta.changes)return;
 let next_data;
 try{
  const snapshots={};
  await Promise.all(filter_categories.map(async category_name=>{
   if(batch?.league===original_data.league&&batch.snapshots[category_name]){
    snapshots[category_name]=batch.snapshots[category_name];
    return;
   }
   const source_url=new URL(upstream+(category_name.startsWith('Unique')||category_name==='PrecursorTablets'?'stash/current/item/overview':'exchange/current/overview'));
   source_url.search=new URLSearchParams({league:original_data.league,type:category_name});
   try{
    const response_data=await fetchMarket(source_url,env,context);
    snapshots[category_name]={...await response_data.json(),league:original_data.league};
   }catch(error_data){
    if(category_name==='Currency')throw error_data;
    snapshots[category_name]={league:original_data.league};
   }
  }));
  const previous_data=await read_filter_record(env,owner_id,'filter_artifact',profile_row.id);
  const now=Date.now();
  const generated=generate_economy_filter(original_data,snapshots,previous_data,now,true);
  const [reference,database]=await Promise.all([season_reference(env,generated.league,now),season_database_names(env,now)]);
  generated.discovery=match_season_names(generated,reference,database);
  const artifact_data=compatible_filter(generated);
  const extra_names=new Set([...reference.names,...database]);
  const base_book=await way_prices(artifact_data,previous_data,now,extra_names,env);
  const cloud_audit={};
  if(artifact_data.divine_price>0){
   drop_plan(artifact_data,[],cloud_audit);
   artifact_data.cloud_audit=cloud_audit;
  }
  // The stash needs every sampled group, including those below the loot cutoff.
  if(base_book.rows.length)await put_queue_record(env,'__market','base_prices',base_book.league,base_book);
  if(!artifact_data.overlay_text.includes('\nShow\n'))throw new Error('没有通过客户端底材检查的高亮规则');
  // Settings changes during a fetch must not publish the obsolete result.
  const current_row=await read_filter_record(env,owner_id,'filter_profile',profile_row.id);
  if(JSON.stringify(current_row)!==locked_text)return;
  if(previous_data)await put_queue_record(env,owner_id,'filter_previous',profile_row.id,previous_data);
  await put_queue_record(env,owner_id,'filter_artifact',profile_row.id,artifact_data);
  next_data={...original_data,base_checked:now,missing_categories:artifact_data.missing_categories,last_market_hour:batch?.league===original_data.league?batch.hour:original_data.last_market_hour,last_success_at:artifact_data.generated_at,next_attempt_at:Date.now()+3600000,error:null,lock_until:0};
 }catch(error_data){next_data={...original_data,error:String(error_data.message).slice(0,250),next_attempt_at:Date.now()+600000,lock_until:0};}
 await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(JSON.stringify({...next_data,threshold_version:filter_revision}),owner_id,'filter_profile',profile_row.id,locked_text).run();
}
async function tick_economy_filters(env,context,batch=null){
 const profile_rows=await env.DB.prepare('SELECT owner,id,value FROM records WHERE kind=?').bind('filter_profile').all();
 const targets=await env.DB.prepare('SELECT owner,id,value FROM records WHERE kind=?').bind('filter_target').all();
 const due_rows=profile_rows.results.filter(row_data=>{
  const profile_data=JSON.parse(row_data.value);
  const target=targets.results.find(row=>row.owner===row_data.owner);
  return (!target||JSON.parse(target.value).league===row_data.id)&&profile_data.enabled&&!(profile_data.lock_until>Date.now())&&(profile_data.threshold_version!==filter_revision||new_filter_batch(profile_data,batch)||!(profile_data.next_attempt_at>Date.now()));
 });
 if(!due_rows.length)return;
 let leagues=[];
 try{leagues=(await (await fetchMarket(new URL(upstream+'leagues'),env,context)).json()).data.map(row=>row.id);}catch{}

 const active=leagues.find(name=>! /^(HC |Hardcore|Standard|Early Access|SSF )/i.test(name));
 for(const row of due_rows){
  if(leagues.includes(row.id)||!active||/^(HC |Hardcore|Standard|Early Access|SSF )/i.test(row.id)){
   await refresh_economy_filter(env,context,row.owner,row,batch);
   continue;
  }
  const settings=validate_filter_settings({...JSON.parse(row.value),craft_notes:[],league:active});
  const profile={...settings,next_attempt_at:0,lock_until:0};
  await env.DB.prepare('INSERT INTO records (owner,kind,id,value) VALUES (?,?,?,?) ON CONFLICT(owner,kind,id) DO NOTHING').bind(row.owner,'filter_profile',active,JSON.stringify(profile)).run();
  const current=await read_filter_record(env,row.owner,'filter_profile',active);
  if(!current?.enabled)continue;
  await put_queue_record(env,row.owner,'filter_target','primary',{league:active});
  await refresh_economy_filter(env,context,row.owner,{id:active,value:JSON.stringify(current)},batch);
  break;
 }
}
async function economy_filter_api(request,env,context,url){
 const owner_id=request.headers.get('oai-authenticated-user-id');
 if(!owner_id)return json({error:'请登录'},401);
 if(!env.DB)return json({error:'数据库不可用'},503);
 const league_name=url.searchParams.get('league');
 if(!league_name||league_name.length>100)return json({error:'请选择赛季'},400);
 try{
  if(request.method==='GET'){
   const profile_data=await read_filter_record(env,owner_id,'filter_profile',league_name);
   const artifact_data=compatible_filter(await read_filter_record(env,owner_id,'filter_artifact',league_name));
   const previous_data=compatible_filter(await read_filter_record(env,owner_id,'filter_previous',league_name));
   const runner_data=await read_filter_record(env,'__pob_service','pob_agent','primary');
   const target_data=await read_filter_record(env,owner_id,'filter_target','primary');
   return json({target:target_data?.league,profile:profile_data,artifact:artifact_data,previous:previous_data,runner:runner_data});
  }
  if(request.method!=='PUT')return json({error:'方法不可用'},405);
  if(request.headers.get('origin')!==url.origin)return json({error:'请求来源无效'},403);
  const input_data=await read_job_body(request);
  const config_data=validate_filter_settings({...input_data,league:league_name});
  const leagues_response=await fetchMarket(new URL(upstream+'leagues'),env,context);
  const available_leagues=(await leagues_response.json()).data;
  if(!available_leagues.some(row_data=>row_data.id===league_name))return json({error:'该赛季没有可用行情'},400);
  const old_profile=await read_filter_record(env,owner_id,'filter_profile',league_name);
  if(old_profile?.lock_until>Date.now())return json({error:'正在生成，请稍后修改设置'},409);
  // Manual requests do not bypass the hourly acquisition cadence or failure backoff.
  const profile_data={...config_data,next_attempt_at:old_profile?.next_attempt_at||0,last_success_at:old_profile?.last_success_at||null,error:old_profile?.error||null,lock_until:0};
  await put_queue_record(env,owner_id,'filter_profile',league_name,profile_data);
  if(config_data.enabled&&league_name===available_leagues[0]?.id)await put_queue_record(env,owner_id,'filter_target','primary',{league:league_name});
  context.waitUntil(refresh_economy_filter(env,context,owner_id,{id:league_name,value:JSON.stringify(profile_data)}));
  return json({ok:true,next_attempt_at:profile_data.next_attempt_at},202);
 }catch(error_data){return json({error:String(error_data.message).slice(0,250)},400);}
}

function jewel_prices_from_page(html,league,variant,now){
 const book=way_page_data(html);
 const day_ms=86400000;
 const day=Date.parse(book?.asOfDay+'T00:00:00Z');
 if(book?.league!==league||book.windowDays!==7||!Number.isFinite(day)||day>now||now-day>=2*day_ms||!Array.isArray(book.items))throw new Error('Invalid jewel book');
 const rows=[];
 const boss_names=new Set(typeof boss_catalog==='undefined'?[]:boss_catalog.flatMap(entry=>entry.names));
 for(const item of book.items){
  if((item.cls!=='jewels'&&!boss_names.has(item.nameEn))||item.variant!==variant||!item.nameEn||!item.baseKey)continue;
  const {listings,p25Ex:low,medianEx:median,p75Ex:high,latestDay:latest}=item;
  const time=Date.parse(latest+'T00:00:00Z');
  if(!Number.isFinite(time)||time>day||day-time>=7*day_ms||!Number.isSafeInteger(listings)||listings<1)continue;
  if(![low,median,high].every(value=>Number.isFinite(value)&&value>0&&value<=1e10)||low>median||median>high)continue;
  rows.push({name:item.nameEn,base:item.baseKey,variant,low,median,high,listings,latest});
 }
 if(!rows.length)throw new Error('No matching jewel prices');
 return {league,variant,day:book.asOfDay,checked:now,rows};
}
async function jewel_prices(env,league,variant){
 const key='jewel-v2:'+variant+':'+league;
 if(inflight.has(key))return inflight.get(key);
 async function collect_jewels(){
  const now=Date.now();
  const cached=await read_filter_record(env,'__market','jewel_prices',key);
  if(cached?.retry>now)return cached;
  const url=new URL('https://www.poe2way.com/market/uniques');
  url.searchParams.set('league',league);
  url.searchParams.set('variant',variant);
  let result;
  try{
   const response=await fetch(url,{headers:{Accept:'text/html'},signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const html=await response.text();
   if(html.length>6000000)throw new Error('Oversized book');
   result={...jewel_prices_from_page(html,league,variant,now),retry:now+10800000};
  }catch{
   const prior=cached?.league===league&&cached.variant===variant&&now-cached.checked<86400000?cached:{league,variant,rows:[]};
   result={...prior,stale:true,retry:now+900000};
  }
  await env.DB.prepare('INSERT INTO records (owner,kind,id,value) VALUES (?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value').bind('__market','jewel_prices',key,JSON.stringify(result)).run();
  return result;
 }
 const pending=collect_jewels();
 inflight.set(key,pending);
 try{return await pending}finally{inflight.delete(key)}
}
