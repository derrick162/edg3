/**
 * Zone3 — the Harbour: the first town you can visit (Milestones → "Visit another town"). A seaside
 * village on the same 32×22 grid as the plaza so every renderer helper works unchanged: three homes
 * on a lane above a boardwalk, the sea below it, lamps and benches facing the water. Three other
 * companions live here; knocking on a door greets you in their voice. Pure data.
 */
import type { TownDef } from './layout3d';

// legend: '#' tree/border, '.' grass, '=' path, 'P' boardwalk paving, 'H' house (3×3), '~' sea
export const HARBOUR_MAP: readonly string[] = [
  '################################',
  '#..#.......#............#......#',
  '#....HHH.......HHH......HHH....#',
  '#....HHH.......HHH......HHH....#',
  '#....HHH.......HHH......HHH....#',
  '#.....=.........=.........=....#',
  '#.#...=....#....=....#....=..#.#',
  '#.....=.........=.........=....#',
  '#.....======================...#',
  '#..#.......=.........=.......#.#',
  '#........PPPPPPPPPPPPPPPPPPPP..#',
  '#........PPPPPPPPPPPPPPPPPPPP..#',
  '#........PPPPPPPPPPPPPPPPPPPP..#',
  '#~~~~~~~~PPPPPPPPPPPPPPPPPPPP~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '################################',
];

export const HARBOUR: TownDef = {
  id: 'harbour', name: 'The Harbour', rows: HARBOUR_MAP, spawn: { x: 18, y: 11 },
  decor: [
    { sprite: 'lamp', x: 10, y: 9, w: 1, solid: true, glow: true }, { sprite: 'lamp', x: 18, y: 9, w: 1, solid: true, glow: true }, { sprite: 'lamp', x: 26, y: 9, w: 1, solid: true, glow: true },
    { sprite: 'lamp', x: 13, y: 12, w: 1, solid: true, glow: true }, { sprite: 'lamp', x: 23, y: 12, w: 1, solid: true, glow: true },
    { sprite: 'bench', x: 11, y: 12, w: 1.7, solid: true }, { sprite: 'bench', x: 20, y: 12, w: 1.7, solid: true }, { sprite: 'bench', x: 25, y: 12, w: 1.7, solid: true },
    { sprite: 'treeGold', x: 3, y: 7, w: 2.2, solid: true }, { sprite: 'treeGold', x: 29, y: 7, w: 2.2, solid: true }, { sprite: 'treeGold', x: 12, y: 1, w: 2.2, solid: true }, { sprite: 'treeGold', x: 21, y: 1, w: 2.2, solid: true },
    { sprite: 'planterGrass', x: 9, y: 10, w: 1, solid: true }, { sprite: 'planterBlue', x: 28, y: 10, w: 1, solid: true },
  ],
  buildingSprites: ['home', 'cafe', 'home'],
  workshopIndex: -1, playersHomeIndex: -1,
  fountain: null, lookAt: { x: 16, z: 17 },
  water: 'sea',
  residents: { 0: 'a10', 1: 'a12', 2: 'a19' },   // Tide, Biscuit (the café), Breeze
};

/** What a resident says at the door, in their own manner (traits colour the line). */
export function doorGreeting(name: string, traits: readonly string[], firstName: string): string {
  const t = traits[0] ?? 'friendly';
  const by: Record<string, string> = {
    serene: `${name} opens the door slowly. "Oh. ${firstName}. Come sit a while, the water is good tonight."`,
    cozy: `${name} appears in a flour-dusted apron. "${firstName}! You are just in time, something is nearly out of the oven."`,
    light: `${name} is already halfway out the door with a kite under one arm. "${firstName}! Wind's up. Walk with me?"`,
  };
  return by[t] ?? `${name} opens the door and smiles. "Hey, ${firstName}. Didn't expect you out here. Come in a minute."`;
}
