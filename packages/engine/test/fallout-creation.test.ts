import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  CardEvaluator,
  falloutCreation,
  falloutProblems,
  falloutValues,
  foAmounts,
  foAttribute,
  foChoices,
  foPerkCount,
  foPerkOpen,
  foSkillPointsLeft,
  foThings,
  sanitizeValues,
  templateSchema,
  type FalloutChoice,
  type Labels,
} from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/fallout');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const human = templateSchema.parse(read('human.json'));
const robot = templateSchema.parse(read('robot.json'));
const pl: Labels = read('human.pl.json');
const plRobot: Labels = read('robot.pl.json');
const c = falloutCreation(human)!;

/** Every amount rolled as a 2 (two things a die). */
const rolled = (t: typeof human, choice: FalloutChoice): FalloutChoice => ({
  ...choice,
  dice: Object.fromEntries(foAmounts(falloutCreation(t)!, choice).map((x) => [x.key, Array.from({ length: x.dice }, () => 2)])),
});

/** A ghoul mercenary: Survival comes with the origin, 5 + 9 skill points. */
const ghoul = (over: Partial<FalloutChoice> = {}): FalloutChoice =>
  rolled(human, {
    origin: 'ghoul',
    traits: [],
    attributes: { strength: 6, endurance: 6, agility: 7, luck: 6 },
    raised: [],
    specs: ['survival', 'small_guns', 'sneak', 'barter'],
    skills: { survival: 1, small_guns: 1, sneak: 1, barter: 1, athletics: 3, repair: 3, lockpick: 3, medicine: 1 },
    perks: ['toughness'],
    kit: 'mercenary',
    options: { 'kit:armor': 1, 'kit:melee': 2, 'kit:ranged': 1 },
    sides: { leather_arm: 2 },
    dice: {},
    trinket: '',
    ...over,
  });
const problems = (over: Partial<FalloutChoice>) => falloutProblems(human, ghoul(over));

describe('creating a Fallout 2D20 character (pp. 51-81)', () => {
  it('accepts a character made by the rules', () => {
    assert.deepEqual(falloutProblems(human, ghoul()), []);
  });

  it('counts the attribute points: 5, one more for each attribute lowered to 4, none above 10', () => {
    assert.deepEqual(problems({ attributes: { strength: 6 } }), ['attribute_points', 'perks'], 'too few points; Endurance 6 for the perk is missing too');
    assert.deepEqual(problems({ attributes: { strength: 6, endurance: 6, agility: 8, luck: 6, charisma: 4 } }), []);
    assert.ok(problems({ attributes: { strength: 11, endurance: 6, luck: 6, charisma: 4, perception: 4, agility: 4 } }).includes('attribute_range'));
    assert.ok(problems({ attributes: { charisma: 3, endurance: 6, agility: 9, luck: 7 } }).includes('attribute_range'));
  });

  it('wants the skill of the origin among the specialisations and the right number of them', () => {
    assert.ok(problems({ specs: ['speech', 'small_guns', 'sneak', 'barter'] }).includes('specs'), 'a ghoul has Survival');
    assert.ok(problems({ specs: ['survival', 'small_guns', 'sneak'] }).includes('specs'));
    assert.ok(falloutProblems(human, ghoul({ origin: 'brotherhood', specs: ['survival', 'small_guns', 'sneak', 'barter'], kit: 'scribe' })).includes('specs'), 'Energy Weapons, Repair or Science');
  });

  it('keeps every skill at 3 and spends INT + 9', () => {
    assert.ok(problems({ skills: { small_guns: 2, athletics: 3, repair: 3, lockpick: 3, medicine: 3 } }).includes('skill_range'), 'a specialisation starts at 2');
    assert.deepEqual(problems({ skills: { athletics: 3 } }), ['skill_points']);
    assert.equal(foSkillPointsLeft(c, ghoul({ attributes: { intelligence: 10 }, skills: {} })), 19);
  });

  it('checks the requirements of a perk, and keeps two natures apart', () => {
    assert.equal(foPerkOpen(c, ghoul(), 'gun_fu'), false);
    assert.equal(foPerkOpen(c, ghoul(), 'toughness'), true);
    assert.equal(foPerkOpen(c, ghoul({ attributes: { luck: 7, perception: 7 }, perks: ['daring_nature'] }), 'cautious_nature'), false);
  });

  it('gives a survivor two traits, or one trait and a second perk (p. 55)', () => {
    const survivor = (over: Partial<FalloutChoice>) => ghoul({ origin: 'survivor', specs: ['small_guns', 'sneak', 'barter'], skills: { small_guns: 1, sneak: 1, barter: 1, athletics: 3, repair: 3, lockpick: 3, medicine: 2 }, ...over });
    assert.deepEqual(falloutProblems(human, survivor({ traits: ['brutal', 'small_frame'] })), []);
    assert.equal(foPerkCount(c, survivor({ traits: ['brutal'] })), 2);
    assert.deepEqual(falloutProblems(human, survivor({ traits: ['brutal'] })), ['perks']);
    assert.deepEqual(falloutProblems(human, survivor({ traits: ['brutal'], perks: ['toughness', 'light_step'] })), []);
    assert.ok(falloutProblems(human, survivor({ traits: [] })).includes('traits'));
    assert.ok(falloutProblems(human, survivor({ traits: ['gifted', 'brutal'] })).includes('raised'), 'two attributes to raise');
    const gifted = survivor({ traits: ['gifted', 'brutal'], raised: ['strength', 'charisma'] });
    assert.deepEqual(falloutProblems(human, gifted), []);
    assert.equal(foAttribute(c, gifted, 'strength'), 7);
    const v = falloutValues(human, gifted, { name: '', text: (k) => pl[k] });
    assert.equal(v['luck_mod'], -1);
    assert.equal(v['melee_bonus'], 1);
    assert.equal(new CardEvaluator(human, v).value('melee_dice'), 2);
  });

  it('makes a super mutant strong and slow-witted (p. 58)', () => {
    const mutant = ghoul({ origin: 'super_mutant', specs: ['melee', 'small_guns', 'sneak'], attributes: { strength: 10 }, skills: { melee: 1, athletics: 3, small_guns: 1, sneak: 1, survival: 3, throwing: 3, unarmed: 2 }, perks: ['big_leagues'], kit: 'skirmisher', options: { 'kit:limb': 1, 'spec:melee': 0 } });
    assert.deepEqual(falloutProblems(human, mutant), []);
    assert.equal(foAttribute(c, mutant, 'strength'), 12);
    assert.ok(falloutProblems(human, { ...mutant, attributes: { intelligence: 7, strength: 8 } }).includes('attribute_range'));
  });

  it('lists the choices and refuses a kit of another origin or an amount that was not rolled', () => {
    assert.deepEqual(foChoices(c, ghoul()).map((x) => x.key), ['kit:armor', 'kit:melee', 'kit:ranged']);
    assert.ok(problems({ kit: 'scribe', options: { 'kit:sidearm': 0 } }).includes('kit'));
    assert.deepEqual(problems({ options: { 'kit:armor': 0, 'kit:melee': 0 } }), ['options']);
    assert.deepEqual(falloutProblems(human, { ...ghoul(), dice: {} }), ['dice']);
  });

  it('gives ammunition for the picked weapon and, for Small Guns, of a calibre already owned (p. 80)', () => {
    const items = foThings(c, ghoul()).filter((x) => c.items[x.item]!.ammo).map((x) => [x.item, x.base, x.dice]);
    assert.deepEqual(items, [['ammo_44', 10, 5], ['ammo_44', 6, 3]]);
  });

  it('writes the sheet: levels, weapons, the better of clothes and armour, gear, caps (pp. 76-80, 130)', () => {
    const v = falloutValues(human, ghoul(), { name: ' Raul ', text: (k) => pl[k] });
    assert.equal(v['name'], 'Raul');
    assert.equal(v['origin'], 'Ghul');
    assert.match(String(v['origin_trait']), /^Nekrotyczny postczłowiek: /);
    assert.equal(v['small_guns'], 3);
    assert.equal(v['small_guns_spec'], true);
    assert.equal(v['athletics_spec'], undefined);
    assert.equal(v['caps'], 19, '15 and 2k20');
    assert.deepEqual([v['arm2_phys'], v['arm2_energy'], v['arm1_phys'], v['arm1_energy']], [2, 2, 2, 1], 'the leather arm is on the right; Toughness adds 1 everywhere');
    assert.equal(v['head_phys'], 1);
    const weapons = v['weapons'] as Array<Record<string, unknown>>;
    assert.deepEqual(weapons.map((w) => w['weapon_name']), ['Bez broni', 'Maczeta', 'Rewolwer .44']);
    assert.deepEqual([weapons[2]!['weapon_skill'], weapons[2]!['weapon_dice'], weapons[2]!['weapon_effects'], weapons[2]!['weapon_ammo']], ['small_guns_tn', 6, 'Brutalne', '.44 Magnum']);
    assert.deepEqual(v['ammo'], [{ ammo_name: '.44 Magnum', ammo_count: 32 }]);
    const gear = (v['gear'] as Array<Record<string, unknown>>).map((g) => `${g['gear_count']} ${g['gear_name']}`);
    assert.ok(gear.includes('1 Skórzany ochraniacz na rękę (prawa ręka)'));
    assert.ok(gear.includes('2 Oczyszczona woda'));
    assert.deepEqual(sanitizeValues(human, v), { values: v, errors: [] }, 'every value is one the sheet takes');
    assert.equal(new CardEvaluator(human, v).value('load'), 2 + 4 + 3 + 2 + 2);
  });

  it('writes the trinket only for a kit that has one', () => {
    const base = { kit: 'wanderer', options: { 'kit:melee': 0, 'kit:chem': 0 }, trinket: 'Medal' };
    const names = (x: Partial<FalloutChoice>) => (falloutValues(human, ghoul(x), { name: '', text: (k) => pl[k] })['gear'] as Array<Record<string, unknown>>).map((g) => g['gear_name']);
    assert.ok(names(base).includes('Medal'));
    assert.ok(!names({ trinket: 'Medal' }).includes('Medal'));
  });

  it('makes every robot model with its arms, plating and 20 shots per weapon arm (pp. 56, 78-79)', () => {
    const rc = falloutCreation(robot)!;
    for (const kit of rc.kits) {
      const choice = rolled(robot, {
        origin: 'mister_handy', traits: [], attributes: { perception: 8, luck: 7 }, raised: [], specs: ['repair', 'science', 'medicine'],
        skills: { repair: 1, science: 1, medicine: 1, melee: 3, energy_weapons: 3, big_guns: 3, small_guns: 2 }, perks: ['light_step'], kit: kit.id,
        options: Object.fromEntries(kit.choices.map((x) => [`kit:${x.id}`, 0])), sides: {}, dice: {}, trinket: '',
      });
      assert.deepEqual(falloutProblems(robot, choice), [], kit.id);
      const v = falloutValues(robot, choice, { name: 'X', text: (k) => plRobot[k] });
      assert.equal((v['weapons'] as unknown[]).length, 3, `${kit.id} has three arms`);
      assert.equal(v['leg1_phys'], 2, 'the third arm has the plating too');
      for (const a of (v['ammo'] as Array<Record<string, unknown>>) ?? []) assert.equal(a['ammo_count'], 20);
      assert.deepEqual(sanitizeValues(robot, v), { values: v, errors: [] });
      if (kit.id === 'gutsy') assert.equal(new CardEvaluator(robot, v).value('carry_max'), 135);
    }
  });
});
