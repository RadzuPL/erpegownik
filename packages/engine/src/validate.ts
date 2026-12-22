import { falloutCreationErrors } from './falloutcreation';
import { CardEvaluator } from './compute';
import { builtins, collectNames, ExprError, parseExpr } from './expr';
import { getRuleFunctions, hasRules } from './rules';
import { ghostKeys } from './obscure';
import type { Template } from './schema';

/** Static checks of a template. Returns a list of problems (empty = OK). */
export function validateTemplate(t: Template): string[] {
  const errors: string[] = [];
  const fieldIds = new Set<string>();
  const columnIds = new Set<string>();

  if (t.rules && !hasRules(t.rules)) errors.push(`Unknown rules module "${t.rules}"`);

  for (const s of t.sections) {
    for (const f of s.fields) {
      if (fieldIds.has(f.id)) errors.push(`Duplicate field id "${f.id}"`);
      fieldIds.add(f.id);
      if (f.type === 'tug') {
        if (f.other === f.id || fieldIds.has(f.other)) errors.push(`Duplicate field id "${f.other}"`);
        fieldIds.add(f.other);
      }
    }
  }
  for (const s of t.sections) {
    for (const f of s.fields) {
      if (f.type !== 'table') continue;
      for (const c of f.columns) {
        if (fieldIds.has(c.id)) errors.push(`Column "${f.id}.${c.id}" collides with a field id`);
        if (columnIds.has(c.id)) errors.push(`Duplicate column id "${c.id}"`);
        columnIds.add(c.id);
      }
    }
  }

  const flat0 = t.sections.flatMap((s) => s.fields);
  for (const s of t.sections) {
    if (s.layout === 'tabs' && s.fields.some((f) => !f.group)) errors.push(`Section "${s.id}": every field of a tabs layout needs a group`);
  }
  for (const f of flat0) {
    if (f.type === 'skill' && f.mark && fieldIds.has(`${f.id}_used`)) errors.push(`Field "${f.id}_used" collides with the tick of "${f.id}"`);
    if (f.type === 'skill' && f.named && fieldIds.has(`${f.id}_name`)) errors.push(`Field "${f.id}_name" collides with the name of "${f.id}"`);
    if (f.type === 'dots' && f.temp && fieldIds.has(`${f.id}_temp`)) errors.push(`Field "${f.id}_temp" collides with the temporary dots of "${f.id}"`);
    if ((f.type === 'text' || f.type === 'textarea') && f.mark && fieldIds.has(`${f.id}_used`)) errors.push(`Field "${f.id}_used" collides with the tick of "${f.id}"`);
    if ((f.type === 'dots' || f.type === 'number') && f.defaultAttribute) {
      const target = flat0.find((x) => x.id === f.defaultAttribute);
      if (!f.pool) errors.push(`Field "${f.id}": defaultAttribute needs pool`);
      else if ((target?.type !== 'dots' && target?.type !== 'number') || target.pool !== 'attribute') errors.push(`Field "${f.id}": defaultAttribute "${f.defaultAttribute}" is not an attribute of the pool`);
    }
    if (f.type === 'dots' && f.maxFrom) {
      const target = flat0.find((x) => x.id === f.maxFrom);
      if (target?.type !== 'number' && target?.type !== 'dots') errors.push(`Field "${f.id}": maxFrom "${f.maxFrom}" is not a number or dots field`);
    }
    if (f.type === 'dots' && f.temp && f.pool !== 'attribute') errors.push(`Field "${f.id}": temp is only for attributes of the pool`);
    if (f.type === 'levels') {
      const target = flat0.find((x) => x.id === f.of);
      if (target?.type !== 'dots') errors.push(`Field "${f.id}": of "${f.of}" is not a dots field`);
      else if (f.max < (target.max ?? 5)) errors.push(`Field "${f.id}": max ${f.max} is lower than the ${target.max ?? 5} dots of "${f.of}"`);
    }
    if (f.type === 'table') {
      if (f.skills) {
        const col = (id: string) => f.columns.find((c) => c.id === id);
        const prefix = col(f.skills.prefix);
        if (prefix?.type !== 'choice') errors.push(`Table "${f.id}": skills.prefix must be a choice column`);
        if (col(f.skills.name)?.type !== 'text') errors.push(`Table "${f.id}": skills.name must be a text column`);
        if (col(f.skills.base)?.type !== 'number') errors.push(`Table "${f.id}": skills.base must be a number column`);
        if (col(f.skills.value)?.type !== 'number') errors.push(`Table "${f.id}": skills.value must be a number column`);
        for (const k of f.skills.combat) if (prefix?.type === 'choice' && !prefix.options.includes(k)) errors.push(`Table "${f.id}": skills.combat "${k}" is not an option of the prefix`);
        if (!f.rowIds) errors.push(`Table "${f.id}": a table with skills needs rowIds`);
      }
      for (const c of f.columns) {
        if (c.type === 'select' && c.plus) {
          const t = flat0.find((x) => x.id === c.plus);
          if (!t || t.type !== 'table' || !t.skills) errors.push(`Column "${f.id}.${c.id}": plus "${c.plus}" is not a table with skills`);
        }
        if (c.type === 'select') {
          for (const o of c.options) {
            const target = flat0.find((x) => x.id === o);
            if (!target || !(target.type === 'number' || target.type === 'skill' || target.type === 'computed')) errors.push(`Column "${f.id}.${c.id}": "${o}" is not a number, skill or computed field`);
          }
        }
        if (c.type === 'number' && c.from && f.columns.find((x) => x.id === c.from)?.type !== 'select') errors.push(`Column "${f.id}.${c.id}": from "${c.from}" is not a select column`);
      }
    }
  }

  const flat = t.sections.flatMap((s) => s.fields);
  const rollable = flat.filter((f) => (f.type === 'number' || f.type === 'skill' || f.type === 'computed') && f.roll);
  for (const f of flat) {
    if (f.type !== 'table' || !f.rolls) continue;
    const col = (id: string) => f.columns.find((c) => c.id === id);
    if (col(f.rolls.name)?.type !== 'text') errors.push(`Table "${f.id}": rolls.name must be a text column`);
    if (col(f.rolls.attack)?.type !== 'number') errors.push(`Table "${f.id}": rolls.attack must be a number column`);
    if (col(f.rolls.damage)?.type !== 'text') errors.push(`Table "${f.id}": rolls.damage must be a text column`);
    if (f.rolls.malfunction && col(f.rolls.malfunction)?.type !== 'text') errors.push(`Table "${f.id}": rolls.malfunction must be a text column`);
  }
  const pools = flat.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool);
  if (t.roll === 'percentile' && rollable.length === 0) errors.push('roll "percentile" but no field has roll: true');
  if (t.percentileRules !== undefined && t.roll !== 'percentile') errors.push('percentileRules needs roll: "percentile"');
  if (t.roll === 'graal' && rollable.length === 0) errors.push('roll "graal" but no field has roll: true');
  if (t.roll === 'graal' && rollable.some((f) => f.type !== 'number')) errors.push('roll "graal": only number fields can have roll: true');
  // the Wind of Corruption is optional (some fan sheets have none; their rolls never apply it), but a field called wind must be one the roll can read
  if (t.roll === 'graal' && flat.some((f) => f.id === 'wind' && f.type !== 'number' && f.type !== 'dots')) errors.push('roll "graal": the field "wind" must be a number or dots');
  if (t.roll !== 'percentile' && t.roll !== 'graal' && t.roll !== 'yearzero' && rollable.length > 0) errors.push('Fields have roll: true but the template roll is not "percentile", "graal" or "yearzero"');
  if (t.roll === 'yearzero' && rollable.some((f) => f.type !== 'number')) errors.push('roll "yearzero": only number fields can have roll: true (they roll that many dice, with no push)');
  if (t.roll === 'pool') {
    for (const kind of ['attribute', 'ability'] as const) {
      if (!pools.some((f) => f.type === 'dots' && f.pool === kind)) errors.push(`roll "pool" but no dots field has pool: "${kind}"`);
    }
  }
  // suggestions, mirrors, picks from a list and the experience calculator name things that exist
  const lists = t.suggestions ?? {};
  for (const f of flat) {
    if (f.type === 'text' && f.suggest && !lists[f.suggest]) errors.push(`Field "${f.id}": no suggestions list "${f.suggest}"`);
    if (f.type === 'text' && f.mirror) {
      const target = flat.find((x) => x.id === f.mirror);
      if (target?.type !== 'text' || target.mirror) errors.push(`Field "${f.id}": mirror "${f.mirror}" is not a text field of its own`);
      if (f.options || f.suggest || f.mark || f.defaultFrom) errors.push(`Field "${f.id}": a mirror takes the look of the field it mirrors`);
    }
    if (f.type === 'table') for (const c of f.columns) if (c.type === 'text' && c.suggest && !lists[c.suggest]) errors.push(`Column "${f.id}.${c.id}": no suggestions list "${c.suggest}"`);
  }
  if (t.xp) {
    const isNum = (id: string, types: string[]) => flat.some((f) => f.id === id && types.includes(f.type));
    if (!isNum(t.xp.spent, ['number'])) errors.push(`xp: spent "${t.xp.spent}" is not a number field`);
    if (!isNum(t.xp.available, ['number', 'computed'])) errors.push(`xp: available "${t.xp.available}" is not a number or computed field`);
    const seen = new Set<string>();
    for (const g of t.xp.groups) {
      for (const id of g.fields) {
        if (!isNum(id, ['number', 'dots'])) errors.push(`xp.${g.id}: "${id}" is not a number or dots field`);
        if (seen.has(id)) errors.push(`xp: "${id}" is in two groups`);
        seen.add(id);
      }
      if (g.affinity) {
        const a = flat.find((f) => f.id === g.affinity!.field);
        if (a?.type !== 'text' || !a.options) errors.push(`xp.${g.id}: affinity "${g.affinity.field}" is not a text field with options`);
        else for (const o of a.options) if (!g.fields.includes(g.affinity.prefix + o)) errors.push(`xp.${g.id}: affinity option "${o}" is not a field of the group`);
      }
    }
  }
  if (t.advancement) {
    const a = t.advancement;
    if (!flat.some((f) => f.id === a.pool && f.type === 'number')) errors.push(`advancement: pool "${a.pool}" is not a number field`);
    if (new Set(a.questions).size !== a.questions.length) errors.push('advancement: a question is listed twice');
    if (a.spend) {
      for (const id of a.spend.skills) if (!flat.some((f) => f.id === id && f.type === 'number')) errors.push(`advancement.spend: skill "${id}" is not a number field`);
      const tl = a.spend.talents;
      if (tl) {
        const table = flat.find((f) => f.id === tl.table);
        if (table?.type !== 'table') errors.push(`advancement.spend: "${tl.table}" is not a table`);
        else for (const c of [tl.name, tl.description]) if (!table.columns.some((x) => x.id === c)) errors.push(`advancement.spend: table "${tl.table}" has no column "${c}"`);
      }
    }
  }
  if (t.regeneration) {
    const kinds = (t.conditions ?? []).map((k) => k.id);
    if (kinds.length === 0) errors.push('regeneration needs conditions (its kinds and their attributes)');
    for (const part of ['gifts', 'flaws'] as const) {
      const r = t.regeneration[part];
      const table = flat.find((f) => f.id === r.table);
      if (table?.type !== 'table') {
        errors.push(`regeneration.${part}: "${r.table}" is not a table`);
        continue;
      }
      if (!table.rowIds) errors.push(`regeneration.${part}: table "${r.table}" needs rowIds`);
      const col = (id: string) => table.columns.find((c) => c.id === id);
      if (!col(r.name)) errors.push(`regeneration.${part}: no column "${r.name}"`);
      if (col(r.permanent)?.type !== 'checkbox') errors.push(`regeneration.${part}: "${r.permanent}" is not a checkbox column`);
      const kind = col(r.kind);
      if (kind?.type !== 'choice') errors.push(`regeneration.${part}: "${r.kind}" is not a choice column`);
      else for (const o of kind.options) if (!kinds.includes(o)) errors.push(`regeneration.${part}: kind "${o}" is not a kind of conditions`);
    }
  }
  for (const p of t.presets ?? []) {
    if (t.roll !== 'pool') errors.push(`preset "${p.id}" needs roll "pool"`);
    const is = (id: string | undefined, kind: string) => pools.some((f) => f.id === id && (f.type === 'dots' || f.type === 'number') && f.pool === kind);
    if (!is(p.attribute, 'attribute')) errors.push(`preset "${p.id}": "${p.attribute}" is not an attribute of the pool`);
    if (p.ability !== undefined && !is(p.ability, 'ability')) errors.push(`preset "${p.id}": "${p.ability}" is not an ability of the pool`);
    if (p.difficultyFrom !== undefined && !t.sections.some((s) => s.fields.some((f) => f.id === p.difficultyFrom && f.type === 'number'))) errors.push(`preset "${p.id}": difficultyFrom "${p.difficultyFrom}" is not a number field`);
  }
  if (t.roll === 'yearzero') {
    for (const kind of ['attribute', 'ability'] as const) {
      if (!pools.some((f) => (f.type === 'dots' || f.type === 'number') && f.pool === kind)) errors.push(`roll "yearzero" but no dots or number field has pool: "${kind}"`);
    }
    for (const f of pools) if ((f.type === 'dots' || f.type === 'number') && f.pool === 'ability' && !f.defaultAttribute) errors.push(`roll "yearzero": the skill "${f.id}" needs a defaultAttribute (the Attribute it is rolled with)`);
  }
  if (t.conditions) {
    if (t.roll !== 'yearzero') errors.push('conditions need roll "yearzero"');
    const attributes = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'attribute').map((f) => f.id));
    const boxes = new Set(flat.filter((f) => f.type === 'checkbox').map((f) => f.id));
    const seenAttr = new Set<string>();
    const seenBox = new Set<string>();
    for (const k of t.conditions) {
      for (const a of k.attributes) {
        if (!attributes.has(a)) errors.push(`conditions.${k.id}: "${a}" is not an Attribute of the sheet`);
        if (seenAttr.has(a)) errors.push(`conditions: the Attribute "${a}" is in two kinds`);
        seenAttr.add(a);
      }
      for (const b of [...k.fields, k.exhausted]) {
        if (!boxes.has(b)) errors.push(`conditions.${k.id}: "${b}" is not a checkbox of the sheet`);
        if (seenBox.has(b)) errors.push(`conditions: the box "${b}" is in two kinds`);
        seenBox.add(b);
      }
    }
    for (const a of attributes) if (!seenAttr.has(a)) errors.push(`conditions: the Attribute "${a}" has no kind of Condition`);
  }
  // OBSCURE: the back of the card and the rolls
  for (const f of flat0) {
    if (f.type !== 'afterlife') continue;
    if (f.part === 'switch') {
      if (f.of) errors.push(`Field "${f.id}": a switch has no "of"`);
      continue;
    }
    const sw = flat0.find((x) => x.id === f.of);
    if (sw?.type !== 'afterlife' || sw.part !== 'switch') errors.push(`Field "${f.id}": of "${f.of}" is not the switch of the afterlife`);
    for (const key of ghostKeys(f.id)) if (fieldIds.has(key)) errors.push(`Field "${key}" collides with a tick of the ghost "${f.id}"`);
  }
  for (const s of t.sections) {
    if (!s.when) continue;
    const sw = flat0.find((x) => x.id === s.when);
    if (sw?.type !== 'afterlife' || sw.part !== 'switch') errors.push(`Section "${s.id}": when "${s.when}" is not the switch of an afterlife`);
  }
  if (t.roll === 'kepler') {
    const willpower = flat0.find((f) => f.id === 'willpower');
    if (willpower?.type !== 'number') errors.push('roll "kepler": the field "willpower" (the Willpower now) must be a number');
  }
  if (t.roll === 'obscure') {
    for (const id of ['pe', 'pl']) {
      const f = flat0.find((x) => x.id === id);
      if (f?.type !== 'dots' && f?.type !== 'number') errors.push(`roll "obscure": the field "${id}" (Energy or Fear Points) must be dots or a number`);
    }
  }
  if (t.creation?.kind === 'obscure') {
    const c = t.creation;
    if (t.roll !== 'obscure') errors.push('creation "obscure" needs roll "obscure"');
    for (const [role, id] of Object.entries(c.fields)) if (!flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    for (const id of c.text) if (!flat.some((f) => f.id === id && (f.type === 'text' || f.type === 'textarea'))) errors.push(`creation.text: "${id}" is not a text field`);
    const seen = new Set<string>();
    for (const cat of c.equipment) {
      const table = flat.find((f) => f.id === cat.table);
      if (table?.type !== 'table') {
        errors.push(`creation.equipment.${cat.id}: "${cat.table}" is not a table`);
        continue;
      }
      if (table.columns.find((col) => col.id === cat.name)?.type !== 'text') errors.push(`creation.equipment.${cat.id}: "${cat.name}" is not a text column of "${cat.table}"`);
      if (cat.mod && table.columns.find((col) => col.id === cat.mod)?.type !== 'number') errors.push(`creation.equipment.${cat.id}: "${cat.mod}" is not a number column of "${cat.table}"`);
      if (cat.supply && table.columns.find((col) => col.id === cat.supply)?.type !== 'supply') errors.push(`creation.equipment.${cat.id}: "${cat.supply}" is not a supply column of "${cat.table}"`);
      for (const it of cat.items) {
        if (seen.has(it.id)) errors.push(`creation: duplicate item "${it.id}"`);
        seen.add(it.id);
        if (it.mod !== undefined && !cat.mod) errors.push(`creation.equipment.${cat.id}: the item "${it.id}" has a modifier but the category has no modifier column`);
        if (it.supply !== undefined && !cat.supply) errors.push(`creation.equipment.${cat.id}: the item "${it.id}" has a supply but the category has no supply column`);
        if (it.roll && !cat.group) errors.push(`creation.equipment.${cat.id}: the item "${it.id}" has a place in a table but the category has no group`);
      }
    }
    // a table of the book that is rolled on (a die per column) has all its twelve places filled, each once
    for (const group of new Set(c.equipment.map((e) => e.group).filter((g): g is string => !!g))) {
      const places = c.equipment.filter((e) => e.group === group).flatMap((e) => e.items.map((i) => i.roll));
      for (const col of ['a', 'b'] as const) {
        for (let n = 1; n <= 6; n++) {
          const count = places.filter((r) => r && r[0] === col && r[1] === n).length;
          if (count !== 1) errors.push(`creation.equipment group "${group}": the place ${col}${n} is filled ${count} times (it has to be once)`);
        }
      }
      if (places.some((r) => !r)) errors.push(`creation.equipment group "${group}": every item of it needs a place (roll)`);
    }
  }
  if (t.ironangelsVehicle) {
    const v = t.ironangelsVehicle;
    const typeOf = (id: string) => flat.find((f) => f.id === id)?.type;
    if (t.roll !== 'ironangels') errors.push('the block "ironangelsVehicle" needs roll "ironangels"');
    for (const id of [v.ai.auto, v.ai.assist, v.aiLoss, v.armor, v.hull]) if (typeOf(id) !== 'number' && typeOf(id) !== 'computed') errors.push(`ironangelsVehicle: "${id}" is not a number`);
    if (typeOf(v.hullDamage) !== 'dots') errors.push(`ironangelsVehicle: "${v.hullDamage}" is not a dots field`);
    const wf = flat.find((x) => x.id === v.weapons.table);
    const wc = wf?.type === 'table' ? wf.columns : undefined;
    if (!wc?.some((c) => c.id === v.weapons.name && c.type === 'text') || !wc.some((c) => c.id === v.weapons.mod && c.type === 'number')) errors.push('ironangelsVehicle.weapons: the name or the modifier is not a column of the table');
    if (v.altitude && typeOf(v.altitude) !== 'number') errors.push(`ironangelsVehicle: "${v.altitude}" is not a number`);
    for (const col of [v.weapons.damage, v.weapons.count, v.weapons.points]) if (col && !wc?.some((c) => c.id === col && c.type === 'number')) errors.push(`ironangelsVehicle.weapons: "${col}" is not a number column of the table`);
  }
  if ((t.roll === 'ironangels' && !t.ironangelsVehicle) || t.ironangels) {
    const ia = t.ironangels;
    if (!ia) errors.push('roll "ironangels" needs the block "ironangels" (a character) or "ironangelsVehicle" (a vehicle)');
    else {
      const typeOf = (id: string) => flat.find((f) => f.id === id)?.type;
      const attrs = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'attribute').map((f) => f.id));
      const skills = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'ability').map((f) => f.id));
      for (const [a, id] of Object.entries(ia.power)) {
        if (!attrs.has(a)) errors.push(`ironangels.power: "${a}" is not an Attribute of the sheet`);
        const f = flat.find((x) => x.id === id);
        if (f?.type !== 'text' || !f.options) errors.push(`ironangels.power.${a}: "${id}" is not a text field with options`);
      }
      for (const a of [...ia.mental, ...Object.keys(ia.doublePush ?? {})]) if (!attrs.has(a)) errors.push(`ironangels: "${a}" is not an Attribute of the sheet`);
      for (const k of ia.holoComSkills ?? []) if (!ia.armorSkills.includes(k)) errors.push(`ironangels.holoComSkills: "${k}" is not one of the armorSkills`);
      if (ia.determination && typeOf(ia.determination) !== 'dots' && typeOf(ia.determination) !== 'number') errors.push(`ironangels.determination: "${ia.determination}" is not a number or dots field`);
      for (const id of ia.critical ? [ia.critical.physical, ia.critical.mental] : []) if (typeOf(id) !== 'number') errors.push(`ironangels.critical: "${id}" is not a number field`);
      for (const k of [...ia.armorSkills, ...ia.cortexSkills, ...ia.recognitionSkills]) if (!skills.has(k)) errors.push(`ironangels: "${k}" is not a skill of the sheet`);
      for (const id of [ia.cortex, ia.damage.physical, ia.damage.mental]) if (typeOf(id) !== 'dots') errors.push(`ironangels: "${id}" is not a dots field`);
      for (const id of [ia.recognition, ia.armorPoints]) if (typeOf(id) !== 'number' && typeOf(id) !== 'computed') errors.push(`ironangels: "${id}" is not a number`);
      const cols = (id: string) => {
        const f = flat.find((x) => x.id === id);
        return f?.type === 'table' ? f.columns : undefined;
      };
      if (!cols(ia.talents.table)?.some((c) => c.id === ia.talents.column && c.type === 'text')) errors.push('ironangels.talents: not a text column of a table');
      const wc = cols(ia.weapons.table);
      if (!wc?.some((c) => c.id === ia.weapons.name && c.type === 'text') || !wc.some((c) => c.id === ia.weapons.mod && c.type === 'number')) errors.push('ironangels.weapons: the name or the modifier is not a column of the table');
      if (ia.weapons.damage && !wc?.some((c) => c.id === ia.weapons.damage && c.type === 'number')) errors.push('ironangels.weapons: the damage is not a number column of the table');
    }
  }
  if (t.roll === 'fallout' || t.fallout) {
    const fo = t.fallout;
    if (!fo || t.roll !== 'fallout') errors.push('roll "fallout" and the block "fallout" go together');
    else {
      const typeOf = (id: string) => flat.find((f) => f.id === id)?.type;
      const need = (id: string, type: string, where: string) => {
        if (typeOf(id) !== type) errors.push(`fallout.${where}: "${id}" is not a ${type} field`);
      };
      need(fo.luck, 'number', 'luck');
      need(fo.luckPoints, 'number', 'luckPoints');
      if (fo.overload) need(fo.overload.field, 'computed', 'overload');
      need(fo.melee.field, 'number', 'melee');
      for (const k of fo.skills) {
        need(k.skill, 'number', 'skills');
        need(k.attribute, 'number', 'skills');
        need(k.spec, 'checkbox', 'skills');
        need(k.target, 'computed', 'skills');
      }
      for (const id of fo.melee.skills) if (!fo.skills.some((k) => k.skill === id)) errors.push(`fallout.melee: "${id}" is not a skill`);
      const table = flat.find((f) => f.id === fo.weapons.table);
      const cols = table?.type === 'table' ? table.columns : [];
      for (const [role, type] of [['name', 'text'], ['skill', 'select'], ['dice', 'number'], ['effects', 'text'], ['type', 'choice'], ['rate', 'number']] as const) {
        if (!cols.some((c) => c.id === fo.weapons[role] && c.type === type)) errors.push(`fallout.weapons.${role}: not a ${type} column of the table`);
      }
      const pick = cols.find((c) => c.id === fo.weapons.skill);
      if (pick?.type === 'select') for (const o of pick.options) if (!fo.skills.some((k) => k.target === o)) errors.push(`fallout.weapons.skill: "${o}" is not the target number of a skill`);
    }
  }
  if (t.creation?.kind === 'fallout') errors.push(...falloutCreationErrors(t));
  if (t.creation?.kind === 'graal') {
    const c = t.creation;
    if (t.roll !== 'graal') errors.push('creation "graal" needs roll "graal"');
    const typeOf = (id: string) => flat.find((f) => f.id === id)?.type;
    for (const [role, id] of Object.entries(c.fields)) {
      const want = role === 'taintLevel' ? ['dots'] : ['text', 'textarea'];
      if (!want.includes(typeOf(id) ?? '')) errors.push(`creation.fields.${role}: "${id}" is not a ${want.join(' or ')} field`);
    }
    if (Boolean(c.fields.taint) !== Boolean(c.fields.taintLevel)) errors.push('creation.fields: taint and taintLevel go together');
    if (c.taints && !c.fields.taint) errors.push('creation.taints: the sheet has no Taint field');
    if (new Set(c.archetypes.map((a) => a.id)).size !== c.archetypes.length) errors.push('creation.archetypes: duplicate Archetype');
    if (c.archetypes.length * c.perArchetype < c.dice) errors.push('creation: the dice do not fit in the Archetypes');
    for (const a of c.archetypes) {
      if (typeOf(a.id) !== 'number') errors.push(`creation.archetypes: "${a.id}" is not a number field`);
      if (a.name && typeOf(a.name) !== 'text') errors.push(`creation.archetypes.${a.id}: "${a.name}" is not a text field`);
      if (a.items && !c.fields.equipment) errors.push(`creation.archetypes.${a.id}: items, but the sheet has no equipment field`);
      if (a.items && new Set(a.items).size < Math.max(a.items.length, c.perArchetype)) errors.push(`creation.archetypes.${a.id}: a repeated item or fewer items than dice`);
    }
  }
  if (t.creation?.kind === 'mage') {
    const c = t.creation;
    if (t.roll !== 'pool') errors.push('creation "mage" needs roll "pool"');
    const { backgroundName, backgroundRating, focusSphere, focusItem, ...own } = c.fields;
    for (const [role, id] of Object.entries(own)) if (!flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    for (const id of c.text) if (!flat.some((f) => f.id === id && (f.type === 'text' || f.type === 'textarea'))) errors.push(`creation.text: "${id}" is not a text field`);
    for (const [table, cols] of [[c.fields.backgrounds, [backgroundName, backgroundRating]], [c.fields.foci, [focusSphere, focusItem]]] as const) {
      const f = flat.find((x) => x.id === table);
      for (const col of cols) if (f?.type !== 'table' || !f.columns.some((x) => x.id === col)) errors.push(`creation.fields: "${col}" is not a column of "${table}"`);
    }
    if (!t.suggestions?.[c.backgroundList]?.includes(c.avatar)) errors.push(`creation.avatar: "${c.avatar}" is not in the suggestions "${c.backgroundList}"`);
    for (const pool of ['attribute', 'ability'] as const) {
      const groups = new Set(flat.flatMap((f) => (f.type === 'dots' && f.pool === pool ? [f.group] : [])));
      if (groups.size !== 3) errors.push(`creation "mage": the ${pool} fields need three groups`);
    }
    const affinity = flat.find((f) => f.id === c.fields.affinity);
    const options = affinity?.type === 'text' ? (affinity.options ?? []) : [];
    if (options.length === 0) errors.push('creation.fields.affinity: not a text field with options');
    for (const x of c.traditions) if (x.sphere && !options.includes(x.sphere)) errors.push(`creation.traditions.${x.id}: no Sphere "${x.sphere}"`);
    for (const o of options) if (!flat.some((f) => f.id === c.spherePrefix + o && f.type === 'dots')) errors.push(`creation.fields.affinity: no Sphere "${c.spherePrefix}${o}"`);
  }
  if (t.creation?.kind === 'coc7') {
    const c = t.creation;
    if (t.roll !== 'percentile') errors.push('creation "coc7" needs roll "percentile"');
    const { extraSkills, ...own } = c.fields;
    const typeOf = (id: string) => flat.find((f) => f.id === id)?.type;
    for (const [role, id] of Object.entries(own)) if (!typeOf(id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    for (const id of [...c.text, ...c.backstory]) if (!['text', 'textarea'].includes(typeOf(id) ?? '')) errors.push(`creation: "${id}" is not a text field`);
    for (const id of Object.entries(c.start).flat()) if (typeOf(id) !== 'number') errors.push(`creation.start: "${id}" is not a number field`);
    const table = flat.find((f) => f.id === extraSkills.table);
    const kinds = table?.type === 'table' ? table.columns.find((x) => x.id === extraSkills.kind) : undefined;
    for (const col of [extraSkills.kind, extraSkills.name, extraSkills.base, extraSkills.value]) if (table?.type !== 'table' || !table.columns.some((x) => x.id === col)) errors.push(`creation.fields.extraSkills: "${col}" is not a column of "${extraSkills.table}"`);
    for (const [kind, id] of Object.entries(c.extras)) {
      if (kinds?.type !== 'choice' || !kinds.options.includes(kind)) errors.push(`creation.extras: "${kind}" is not a kind of the additional skills`);
      if (typeOf(id) !== 'skill') errors.push(`creation.extras: "${id}" is not a skill`);
    }
    const stats = c.rolls.flatMap((r) => r.stats);
    for (const id of stats) if (typeOf(id) !== 'number') errors.push(`creation.rolls: "${id}" is not a number field`);
    for (const id of [c.fields.app, c.fields.edu, c.fields.int, ...c.ages.flatMap((a) => a.share), ...c.occupations.flatMap((o) => o.points.flatMap((p) => Object.keys(p)))]) if (!stats.includes(id)) errors.push(`creation: "${id}" is not a rolled characteristic`);
    c.ages.forEach((a, i) => {
      if (a.to < a.from || (i > 0 && a.from !== c.ages[i - 1]!.to + 1)) errors.push(`creation.ages: a gap or an overlap at ${a.from}`);
    });
    const known = (key: string) => (key.startsWith('+') ? key.endsWith('#occ') && key.slice(1, -4) in c.extras : typeOf(key) === 'skill');
    if (new Set(c.occupations.map((o) => o.id)).size !== c.occupations.length) errors.push('creation.occupations: duplicate id');
    for (const o of c.occupations) {
      const fixed = o.skills.map((s) => s.skill);
      for (const id of [...fixed, ...o.picks.flatMap((p) => p.from ?? [])]) if (!known(id)) errors.push(`creation.occupations.${o.id}: unknown skill "${id}"`);
      if (new Set(fixed).size !== fixed.length) errors.push(`creation.occupations.${o.id}: a repeated skill`);
      for (const p of o.picks) if (p.from && p.from.filter((id) => !fixed.includes(id)).length < p.count) errors.push(`creation.occupations.${o.id}: fewer skills than picks`);
      if (o.credit[1] < o.credit[0]) errors.push(`creation.occupations.${o.id}: the credit range is upside down`);
    }
  }
  if (t.creation?.kind === 'deltagreen') {
    const c = t.creation;
    if (t.percentileRules !== 'dg') errors.push('creation "deltagreen" needs percentileRules "dg"');
    // the bond columns are columns of the bonds table, checked below
    for (const [role, id] of Object.entries(c.fields)) if (role !== 'bondName' && role !== 'bondValue' && !flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    const skills = new Set(flat.filter((f) => f.type === 'skill').map((f) => f.id));
    for (const id of c.statistics) if (!flat.some((f) => f.id === id && f.type === 'number')) errors.push(`creation.statistics: "${id}" is not a number field`);
    for (const id of Object.keys(c.kinds)) if (!flat.some((f) => f.id === id && f.type === 'skill' && f.named)) errors.push(`creation.kinds: "${id}" is not a named skill`);
    const extra = flat.find((f) => f.id === c.fields.extraSkills);
    if (extra?.type !== 'table' || !extra.skills) errors.push('creation.fields.extraSkills: not a table of extra skills');
    else {
      const kinds = extra.columns.find((col) => col.id === extra.skills!.prefix);
      const opts = kinds && kinds.type === 'choice' ? kinds.options : [];
      for (const k of [...Object.values(c.kinds), c.languageKind]) if (!opts.includes(k)) errors.push(`creation.kinds: "${k}" is not a kind of the extra skills`);
    }
    const bonds = flat.find((f) => f.id === c.fields.bonds);
    if (bonds?.type !== 'table' || !bonds.columns.some((col) => col.id === c.fields.bondName) || !bonds.columns.some((col) => col.id === c.fields.bondValue)) errors.push('creation.fields.bonds: not a table with the bond columns');
    const known = (id: string) => skills.has(id) || id === c.languageKind;
    for (const p of c.professions) {
      for (const e of [...p.skills, ...p.skills.flatMap((x) => x.alt ?? []), ...p.options]) if (!known(e.skill)) errors.push(`creation.professions.${p.id}: unknown skill "${e.skill}"`);
      if (p.choose > p.options.length) errors.push(`creation.professions.${p.id}: choose more than the options`);
    }
    for (const tr of c.traumas) for (const id of tr.adapt ?? []) if (!flat.some((f) => f.id === id && f.type === 'checkbox')) errors.push(`creation.traumas.${tr.id}: "${id}" is not a checkbox`);
  }
  if (t.creation?.kind === 'ironangels') {
    const c = t.creation;
    if (t.roll !== 'ironangels') errors.push('creation "ironangels" needs roll "ironangels"');
    for (const [role, id] of Object.entries(c.fields)) if (!flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    for (const id of c.text) if (!flat.some((f) => f.id === id && (f.type === 'text' || f.type === 'textarea'))) errors.push(`creation.text: "${id}" is not a text field`);
    const attrs = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'attribute').map((f) => f.id));
    const skills = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'ability').map((f) => f.id));
    for (const [a, slot] of Object.entries(c.profSlots)) {
      if (!attrs.has(a)) errors.push(`creation.profSlots: "${a}" is not an Attribute`);
      if (!flat.some((f) => f.id === slot.name && f.type === 'text')) errors.push(`creation.profSlots.${a}: "${slot.name}" is not a text field`);
      if (!skills.has(slot.level)) errors.push(`creation.profSlots.${a}: "${slot.level}" is not a skill`);
    }
    for (const sp of c.specializations) {
      if (!attrs.has(sp.main)) errors.push(`creation.specializations.${sp.id}: "${sp.main}" is not an Attribute`);
      for (const k of sp.skills) if (!skills.has(k)) errors.push(`creation.specializations.${sp.id}: "${k}" is not a skill`);
    }
    for (const r of c.roles) if (!c.profSlots[r.attribute]) errors.push(`creation.roles.${r.id}: the Attribute "${r.attribute}" has no professional slot`);
    for (const u of c.upgrades) if (!flat.some((f) => f.id === u.field && f.type === 'dots')) errors.push(`creation.upgrades.${u.id}: "${u.field}" is not a dots field`);
    if (!c.upgrades.some((u) => u.field === c.cargo.field)) errors.push('creation.cargo: the field is not one of the upgrades');
    if (c.freeWeapon && !c.weapons.some((w) => w.id === c.freeWeapon)) errors.push(`creation.freeWeapon: unknown weapon "${c.freeWeapon}"`);
    const powerOptions = Object.values(t.ironangels?.power ?? {}).map((id) => flat.find((f) => f.id === id)).map((f) => (f?.type === 'text' ? (f.options ?? []) : []));
    for (const opts of powerOptions) if (!opts.includes(c.coin.heads) || !opts.includes(c.coin.tails)) errors.push('creation.coin: heads and tails must be options of the Power Die fields');
    const tableCols = (id: string, cols: string[]) => {
      const f = flat.find((x) => x.id === id);
      if (f?.type !== 'table') return errors.push(`creation.tables: "${id}" is not a table`);
      for (const col of cols) if (!f.columns.some((x) => x.id === col)) errors.push(`creation.tables: "${col}" is not a column of "${id}"`);
    };
    const tb = c.tables;
    tableCols(tb.talents.table, [tb.talents.name, tb.talents.note]);
    tableCols(tb.weapons.table, [tb.weapons.name, tb.weapons.damage, tb.weapons.mod, tb.weapons.range, tb.weapons.gearPort, tb.weapons.traits]);
    tableCols(tb.gear.table, [tb.gear.name, tb.gear.gearPort, tb.gear.note]);
    tableCols(tb.relations.table, [tb.relations.kind, tb.relations.who]);
  }
  if (t.creation?.kind === 'ironangels-vehicle') {
    const c = t.creation;
    if (!t.ironangelsVehicle) errors.push('creation "ironangels-vehicle" needs the block "ironangelsVehicle"');
    for (const [role, id] of Object.entries(c.fields)) if (!flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    const kind = flat.find((f) => f.id === c.fields.kind);
    const kinds = kind?.type === 'text' ? (kind.options ?? []) : [];
    for (const m of c.models) if (!kinds.includes(m.kind)) errors.push(`creation.models.${m.id}: "${m.kind}" is not an option of "${c.fields.kind}"`);
    const wt = flat.find((f) => f.id === c.weapons.table);
    if (wt?.type !== 'table') errors.push(`creation.weapons: "${c.weapons.table}" is not a table`);
    else {
      const w = c.weapons;
      for (const col of [w.name, w.dmg, w.mod, w.range, w.count, w.points, w.traits]) if (!wt.columns.some((x) => x.id === col)) errors.push(`creation.weapons: "${col}" is not a column of "${c.weapons.table}"`);
      const range = wt.columns.find((x) => x.id === c.weapons.range);
      const ranges = range?.type === 'choice' ? range.options : [];
      for (const w of c.vehicleWeapons) if (!ranges.includes(w.range)) errors.push(`creation.vehicleWeapons.${w.id}: "${w.range}" is not an option of the range column`);
    }
    const models = new Set(c.models.map((m) => m.id));
    for (const w of c.vehicleWeapons) for (const m of w.fits) if (!models.has(m)) errors.push(`creation.vehicleWeapons.${w.id}: unknown model "${m}"`);
  }
  if (t.creation?.kind === 'kepler') {
    const c = t.creation;
    for (const [role, id] of Object.entries(c.fields)) if (!flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    const dotsOf = (id: string) => flat.find((f) => f.id === id && f.type === 'dots');
    const slotLevels = new Set(c.slots.map((s) => s.level));
    const slotNames = new Set(c.slots.map((s) => s.name));
    for (const s of c.slots) {
      if (!flat.some((f) => f.id === s.name && f.type === 'text')) errors.push(`creation.slots: "${s.name}" is not a text field`);
      if (!dotsOf(s.level)) errors.push(`creation.slots: "${s.level}" is not a dots field`);
    }
    if (slotLevels.size !== c.slots.length || slotNames.size !== c.slots.length) errors.push('creation.slots: a field is used twice');
    // the skills of the sheet: the dots fields that are not the level of a place for an extra skill
    const printed = new Set(flat.filter((f) => f.type === 'dots' && !slotLevels.has(f.id)).map((f) => f.id));
    if (new Set(c.extraSkills).size !== c.extraSkills.length) errors.push('creation.extraSkills: duplicate skill');
    for (const e of c.extraSkills) if (printed.has(e)) errors.push(`creation.extraSkills: "${e}" is already a skill of the sheet`);
    const ids = new Set<string>();
    for (const a of c.archetypes) {
      if (ids.has(a.id)) errors.push(`creation: duplicate archetype "${a.id}"`);
      ids.add(a.id);
      if (new Set(a.skills).size !== a.skills.length) errors.push(`creation.archetypes.${a.id}: a skill is listed twice`);
      for (const k of a.skills) if (!printed.has(k) && !c.extraSkills.includes(k)) errors.push(`creation.archetypes.${a.id}: "${k}" is neither a skill of the sheet nor an extra skill`);
      // every extra skill of an archetype needs a place on the sheet
      if (a.skills.filter((k) => c.extraSkills.includes(k)).length > c.slots.length) errors.push(`creation.archetypes.${a.id}: more extra skills than places`);
    }
    const traitIds = new Set<string>();
    for (const tr of c.traits) {
      if (traitIds.has(tr.id)) errors.push(`creation: duplicate trait "${tr.id}"`);
      traitIds.add(tr.id);
    }
    const columnsOf = (id: string) => {
      const f = flat.find((x) => x.id === id);
      return f?.type === 'table' ? f.columns : undefined;
    };
    const tc = columnsOf(c.fields.traits);
    const wc = columnsOf(c.fields.weapons);
    if (!tc) errors.push('creation.fields.traits: not a table');
    if (!wc) errors.push('creation.fields.weapons: not a table');
    if (tc && !tc.some((x) => x.id === c.columns.traitName && x.type === 'text')) errors.push(`creation.columns.traitName: "${c.columns.traitName}" is not a text column of the traits`);
    if (tc && !tc.some((x) => x.id === c.columns.traitEffect && x.type === 'textarea')) errors.push(`creation.columns.traitEffect: "${c.columns.traitEffect}" is not a textarea column of the traits`);
    if (wc && !wc.some((x) => x.id === c.columns.weaponName && x.type === 'text')) errors.push(`creation.columns.weaponName: "${c.columns.weaponName}" is not a text column of the weapons`);
    if (wc && !wc.some((x) => x.id === c.columns.weaponInfo && x.type === 'text')) errors.push(`creation.columns.weaponInfo: "${c.columns.weaponInfo}" is not a text column of the weapons`);
    for (const role of ['painMod', 'vitalityMod'] as const) if (flat.find((f) => f.id === c.fields[role])?.type !== 'number') errors.push(`creation.fields.${role}: not a number field`);
  }
  if (t.creation?.kind === 'archetype') {
    const c = t.creation;
    if (t.roll !== 'yearzero') errors.push('creation "archetype" needs roll "yearzero"');
    for (const [role, id] of Object.entries(c.fields)) if (!flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    for (const id of c.text) if (!flat.some((f) => f.id === id && (f.type === 'text' || f.type === 'textarea'))) errors.push(`creation.text: "${id}" is not a text field`);
    const skills = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'ability').map((f) => f.id));
    const attrs = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'attribute').map((f) => f.id));
    const ids = new Set<string>();
    for (const a of c.archetypes) {
      if (ids.has(a.id)) errors.push(`creation: duplicate archetype "${a.id}"`);
      ids.add(a.id);
      if (!attrs.has(a.bestAttribute)) errors.push(`creation.archetypes.${a.id}: best Attribute "${a.bestAttribute}" is not an Attribute of the sheet`);
      if (!skills.has(a.bestSkill)) errors.push(`creation.archetypes.${a.id}: best skill "${a.bestSkill}" is not a skill of the sheet`);
      if (a.resources.min > a.resources.max) errors.push(`creation.archetypes.${a.id}: the lowest Resources is above the highest`);
    }
    if (new Set(c.ages.map((a) => a.id)).size !== c.ages.length) errors.push('creation: duplicate age group');
  }
  if (t.creation?.kind === 'yearzero') {
    const c = t.creation;
    if (t.roll !== 'yearzero') errors.push('creation "yearzero" needs roll "yearzero"');
    for (const [role, id] of Object.entries(c.fields)) if (!flat.some((f) => f.id === id)) errors.push(`creation.fields.${role}: unknown field "${id}"`);
    for (const id of c.text) if (!flat.some((f) => f.id === id && (f.type === 'text' || f.type === 'textarea'))) errors.push(`creation.text: "${id}" is not a text field`);
    const skills = new Set(pools.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'ability').map((f) => f.id));
    const typeIds = new Set<string>();
    const itemIds = new Set<string>();
    for (const ty of c.types) {
      if (typeIds.has(ty.id)) errors.push(`creation: duplicate type "${ty.id}"`);
      typeIds.add(ty.id);
      for (const k of ty.keySkills) if (!skills.has(k)) errors.push(`creation.types.${ty.id}: key skill "${k}" is not a skill of the sheet`);
      if (new Set(ty.keySkills).size !== ty.keySkills.length) errors.push(`creation.types.${ty.id}: the key skills repeat`);
      for (const it of ty.items) {
        if (itemIds.has(it)) errors.push(`creation: duplicate item "${it}"`);
        itemIds.add(it);
      }
    }
  }
  if (t.roll !== 'pool' && t.roll !== 'yearzero' && t.roll !== 'ironangels' && t.roll !== 'fallout' && pools.length > 0) errors.push('Fields have pool set but the template roll is not "pool", "yearzero", "ironangels" or "fallout"');

  const known = new Set<string>(Object.keys(builtins));
  known.add('if');
  known.add('sum');
  if (t.rules && hasRules(t.rules)) Object.keys(getRuleFunctions(t.rules)).forEach((n) => known.add(n));

  const check = (src: string, scope: Set<string>, where: string) => {
    try {
      const { ids, fns } = collectNames(parseExpr(src));
      for (const id of ids) if (!scope.has(id)) errors.push(`${where}: unknown identifier "${id}"`);
      for (const fn of fns) if (!known.has(fn)) errors.push(`${where}: unknown function "${fn}"`);
    } catch (e) {
      errors.push(`${where}: ${(e as Error).message}`);
    }
  };

  for (const s of t.sections) {
    for (const f of s.fields) {
      if (f.type === 'number' || f.type === 'skill' || f.type === 'dots' || f.type === 'computed') {
        if (f.formula) check(f.formula, fieldIds, `Field "${f.id}"`);
      }
      if (f.type === 'table') {
        const rowScope = new Set([...fieldIds, ...f.columns.map((c) => c.id)]);
        for (const c of f.columns) {
          if ((c.type === 'computed' || c.type === 'number') && c.formula) {
            check(c.formula, rowScope, `Column "${f.id}.${c.id}"`);
          }
        }
        for (const r of f.fixedRows ?? []) {
          for (const [col, cell] of Object.entries(r.cells)) {
            if (!f.columns.some((c) => c.id === col)) errors.push(`Fixed row "${f.id}.${r.id}": unknown column "${col}"`);
            if (cell.formula) check(cell.formula, rowScope, `Fixed row "${f.id}.${r.id}.${col}"`);
          }
        }
      }
    }
  }

  if (errors.length === 0) {
    try {
      const ev = new CardEvaluator(t, {});
      for (const id of fieldIds) {
        ev.value(id);
        ev.defaultValue(id);
      }
      for (const s of t.sections) {
        for (const f of s.fields) {
          if (f.type !== 'table') continue;
          ev.row(f.id, {});
          for (const r of f.fixedRows ?? []) ev.row(f.id, { fixedId: r.id });
        }
      }
    } catch (e) {
      errors.push(e instanceof ExprError ? e.message : `Evaluation failed: ${(e as Error).message}`);
    }
  }

  return errors;
}
