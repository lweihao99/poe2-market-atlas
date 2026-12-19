// GGG Currency Exchange, PoE2 realm. IDs checked against RePoE PoE2 1.0.
const craft_currency_path = 'Metadata/Items/Currency/Currency'
const craft_ex_id = craft_currency_path + 'AddModToRare'
const craft_ids = new Map([
  ['WeaponQuality', "Blacksmith's Whetstone"], ['AddEquipmentSocket', "Artificer's Orb"],
  ['UpgradeToMagic', 'Orb of Transmutation'], ['AddModToMagic', 'Orb of Augmentation'],
  ['UpgradeToMagic2', 'Greater Orb of Transmutation'], ['AddModToMagic2', 'Greater Orb of Augmentation'],
  ['UpgradeToMagic3','Perfect Orb of Transmutation'], ['AddModToRare3','Perfect Exalted Orb'],
  ['AddModToRare2','Greater Exalted Orb'],
  ...Object.entries({
    Physical:'Abrasion', Fire:'Flames', Cold:'Ice', Lightning:'Electricity', Speed:'Haste',
    Caster:'Sorcery', SpeedCaster:'Alacrity', Life:'the Body', Mana:'the Mind', Defences:'Enhancement',
    Chaos:'Ruin', FireResist:'Insulation', ColdResist:'Thawing', LightningResist:'Grounding'
  }).map(([id, name]) => ['GreaterEssence' + id, 'Greater Essence of ' + name])
].map(([id, name]) => [craft_currency_path + id, name]))
craft_ids.set('Metadata/Items/SoulCores/RuneEnhanceGreater', 'Greater Iron Rune')
craft_ids.set('Metadata/Items/Currency/OmenOnExaltAddPrefixes', 'Omen of Sinistral Exaltation')
craft_ids.set('Metadata/Items/Currency/OmenOnExaltAddSuffixes', 'Omen of Dextral Exaltation')
for (const [id, name] of craft_ids) {
  if (name.startsWith('Greater Essence')) craft_ids.set(id.replace('GreaterEssence','Essence'), name.slice(8))
}

export function parse_craft_exchange(book, hour) {
  if (!Array.isArray(book?.markets) || Number(book.next_change_id) !== hour + 3600) return []
  const quotes = []
  for (const row of book.markets) {
    const pair = row.market_pair
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.includes(craft_ex_id)) continue
    const id = pair.find(key => craft_ids.has(key))
    const units = row.volume_traded?.[id]
    const ex = row.volume_traded?.[craft_ex_id]
    if (id && Number.isSafeInteger(units) && units > 0 && Number.isSafeInteger(ex) && ex > 0) {
      quotes.push({ league:row.league, name:craft_ids.get(id), units, price:ex / units })
    }
  }
  return quotes
}

// Keep one compact completed digest for all leagues. Do not retain an empty current hour.
let craft_digest, craft_pending
async function read_craft_exchange(hour) {
  for (const start of [hour, hour - 3600]) {
    const response = await fetch('https://web.poecdn.com/api/currency-exchange/poe2/' + start, {
      headers:{Accept:'application/json','User-Agent':'PoE2-Market-Atlas/1.0 (+https://atlas.example.invalid)'},
      signal:AbortSignal.timeout(9000)
    })
    if (!response.ok) throw new Error('GGG HTTP ' + response.status)
    const quotes = parse_craft_exchange(await response.json(), start)
    if (quotes.length) return {start, quotes}
  }
  throw new Error('GGG digest pending')
}

export async function craft_exchange(league) {
  const hour = (Math.floor(Date.now() / 3600000) - 1) * 3600
  if (craft_digest?.start !== hour && !(craft_digest?.start === hour - 3600 && craft_digest.retry_at > Date.now())) {
    craft_pending ??= read_craft_exchange(hour).then(data => ({...data, retry_at:Date.now()+300000})).finally(() => { craft_pending = null })
    craft_digest = await craft_pending
  }
  const {start, quotes} = craft_digest
  return {league, start, quotes:quotes.filter(row => row.league === league)}
}
