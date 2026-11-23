import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {LiquidWorld, WALL} from '../src/liquids/engine.mjs';
import {simulationMaterialRecords} from '../src/liquids/materials.mjs';
import {applyContactReaction, convertReactionBlob} from '../src/liquids/reactions.mjs';
import {SurfaceParticles} from '../src/liquids/surface-particles.mjs';
import {DT, stepParticle} from '../src/liquids/particle-motion.mjs';
import {prepareReactionTank, RECIPE_TANK, stepRecipeTank} from '../src/reactions/experiment.js';

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const materials = simulationMaterialRecords(json('../src/data/FULL_MATERIALS_FINAL.json'));
const rule = json('../src/data/jsons/reactions.json').find(r => r.input_cell1 === 'lava' && r.input_cell2 === 'water');
const artworkFor = world => ({color: id => Number.parseInt(world.materials[id].graphics.color, 16)});

test('lava and water produce the original material cells and ordered cosmetic steam births', () => {
  // Noita build 17130612, 0x71ab50 and 0x716ce0, with both cosmetic RNGs initialized to 1.
  const world = new LiquidWorld({width: 12, height: 10, materials, reactions: [rule]});
  const lava = world.getMaterialId('lava'), water = world.getMaterialId('water');
  const rock = world.getMaterialId('rock_static'), steam = world.getMaterialId('steam');
  world.fillRect(0, 0, 6, 10, lava); world.fillRect(6, 0, 6, 10, water);
  const result = applyContactReaction(world.contactReactions, world, 5 * 12 + 5, 5 * 12 + 6, {roll: 0});
  assert.equal(result.changed, 76);
  assert.equal(world.countMaterials().get(rock), 59);
  assert.equal(world.countMaterials().get(steam), 17);
  assert.deepEqual(world.effects.map(e => [e.material, e.positions.length / 2]), [[steam, 16], [steam, 58]]);

  const particles = new SurfaceParticles(world), artwork = artworkFor(world);
  particles.random.state = 1; particles.ranges.state = 1;
  world.tick++; particles.advance(world, artwork);
  assert.equal(particles.items.length, 74);
  assert.equal(particles.random.state, 1127401868);
  assert.equal(particles.ranges.state, 639517285);
  const positions = Buffer.alloc(particles.items.length * 8);
  for (const [i, p] of particles.items.entries()) {
    positions.writeFloatLE(p.x, i * 8); positions.writeFloatLE(p.y, i * 8 + 4);
  }
  assert.equal(createHash('sha256').update(positions).digest('hex'), '9ef3fe779411914eea03b468ec54025dd4d1fa299036250ddf1000909805b710');
  const first = particles.items[0];
  assert.deepEqual([first.color, first.alpha, first.onGrid, first.singleWidth, first.back],
    [0x7fc5c5ff, Math.fround(127 / 255), true, false, false]);
  assert.deepEqual([first.x, first.y, first.vx, first.vy, first.life, first.fadeRate],
    [8, 6, 1.2717065811157227, -19.98748779296875, 0.5920764803886414, -1.6889710426330566]);
  const p = {...first};
  let time = 0;
  for (let i = 0; i < 4; i++) {stepParticle(p, time); time = Math.fround(time + DT);}
  assert.deepEqual([p.x, p.y, p.prevX, p.prevY, p.alpha, p.life],
    [8.077814102172852, 4.682568550109863, 8.058932304382324, 5.007930755615234, 0.3854411542415619, 0.5254098773002625]);

  particles.advance(world, artwork);
  assert.equal(particles.items.length, 74, 'redrawing a tick cannot emit a second burst');
  world.cells.fill(WALL); world.tick++; particles.advance(world, artwork);
  assert.equal(particles.items[0], first);
  assert.equal(first.prevY, 6);
  assert.ok(first.y < first.prevY, 'the visual steam can rise through the newly formed rock');
  world.clear(); particles.advance(world, artwork);
  assert.equal(particles.items.length, 0);
});

test('the recipe preview commits steam particles without changing cell chemistry or its random stream', () => {
  const world = new LiquidWorld({...RECIPE_TANK, materials}), control = new LiquidWorld({...RECIPE_TANK, materials});
  prepareReactionTank(world, rule, 1);
  prepareReactionTank(control, {...rule, cosmetic_particle: null}, 1);
  const particles = new SurfaceParticles(world), artwork = artworkFor(world);
  let sawBurst = false;
  for (let t = 0; t < 24; t++) {
    stepRecipeTank(world); stepRecipeTank(control);
    particles.advance(world, artwork);
    sawBurst ||= particles.items.some(p => p.freeFlight);
    assert.ok(world.cells.every((value, i) => value === control.cells[i]));
    assert.equal(world.reactionCount, control.reactionCount);
    assert.equal(world.random.state, control.random.state);
    assert.equal(world.effectRandom.state, control.effectRandom.state);
  }
  assert.ok(sawBurst);
  assert.ok(world.countMaterials().get(world.getMaterialId('steam')) > 0);
});

test('a blocked or canceled restricted blob produces no wisps and an unrestricted disk uses integer spawn sites', () => {
  const world = new LiquidWorld({width: 12, height: 10, materials, processes: false});
  const steam = world.getMaterialId('steam'), rock = world.getMaterialId('rock_static');
  const water = world.getMaterialId('water'), center = 65;
  world.fillRect(0, 0, 12, 10, rock);
  world.setCell(5, 5, water);
  world._inStep = true;
  convertReactionBlob(world, center, water, steam, 2, true, steam);
  assert.equal(world.effects.length, 0);
  world._inStep = false;
  world.setCell(5, 5, rock); world.step();
  assert.equal(world.effects.length, 0);
  world.setCell(5, 5, water);
  assert.equal(convertReactionBlob(world, center, water, steam, 2, true, steam), 1);
  assert.equal(world.effects.length, 0, 'the restricted center converts silently and rock blocks its rays');
  convertReactionBlob(world, center, water, rock, 2, false, steam);
  assert.deepEqual(world.effects[0].positions, [4,4, 5,4, 6,4, 4,5, 5,5, 6,5, 4,6, 5,6, 6,6]);
});
