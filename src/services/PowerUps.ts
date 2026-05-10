
export interface PowerUp {
  id: string;
  name: string;
  type: 'temporary' | 'permanent';
  duration?: number; // in milliseconds for temporary power-ups
  effect: PowerUpEffect;
  icon: string;
  color: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  description: string;
}

export interface PowerUpEffect {
  type: 'damage_boost' | 'speed_boost' | 'shield' | 'rapid_fire' | 'multi_shot' | 'health_restore' | 'energy_boost' | 'invincibility' | 'time_slow' | 'shield_regen' | 'ammo_infinite' | 'luck_boost' | 'weapon_cycle' | 'armor_plating';
  value: number;
}

export interface ActivePowerUp extends PowerUp {
  activatedAt: number;
  remainingTime?: number;
}

export const POWER_UPS: Record<string, PowerUp> = {
  damage_boost: {
    id: 'damage_boost',
    name: 'Plasma Amplifier',
    type: 'temporary',
    duration: 15000, // 15 seconds
    effect: { type: 'damage_boost', value: 2.5 },
    icon: '⚡',
    color: '#ff6b35',
    rarity: 'common',
    description: '2.5x weapon damage for 15 seconds'
  },
  speed_boost: {
    id: 'speed_boost',
    name: 'Quantum Thrusters',
    type: 'temporary',
    duration: 12000, // 12 seconds
    effect: { type: 'speed_boost', value: 1.8 },
    icon: '🚀',
    color: '#00d4ff',
    rarity: 'common',
    description: 'Boost speed by 80% for 12 seconds'
  },
  shield: {
    id: 'shield',
    name: 'Energy Barrier',
    type: 'temporary',
    duration: 25000, // 25 seconds
    effect: { type: 'shield', value: 100 },
    icon: '🛡️',
    color: '#4ecdc4',
    rarity: 'rare',
    description: 'Absorbs 100 damage before breaking'
  },
  rapid_fire: {
    id: 'rapid_fire',
    name: 'Overcharged Systems',
    type: 'temporary',
    duration: 10000, // 10 seconds
    effect: { type: 'rapid_fire', value: 0.2 },
    icon: '🔥',
    color: '#ff4757',
    rarity: 'rare',
    description: '5x fire rate for 10 seconds'
  },
  multi_shot: {
    id: 'multi_shot',
    name: 'Spread Cannons',
    type: 'temporary',
    duration: 12000, // 12 seconds
    effect: { type: 'multi_shot', value: 5 },
    icon: '💥',
    color: '#ffa502',
    rarity: 'epic',
    description: 'Fire 5 projectiles simultaneously'
  },
  health_restore: {
    id: 'health_restore',
    name: 'Medical Bay',
    type: 'permanent',
    effect: { type: 'health_restore', value: 75 },
    icon: '❤️',
    color: '#ff3838',
    rarity: 'common',
    description: 'Instantly restore 75 health points'
  },
  energy_boost: {
    id: 'energy_boost',
    name: 'Reactor Core',
    type: 'permanent',
    effect: { type: 'energy_boost', value: 50 },
    icon: '⚡',
    color: '#3742fa',
    rarity: 'common',
    description: 'Instantly restore 50 energy points'
  },
  invincibility: {
    id: 'invincibility',
    name: 'Phase Shift',
    type: 'temporary',
    duration: 8000, // 8 seconds
    effect: { type: 'invincibility', value: 1 },
    icon: '✨',
    color: '#ffd700',
    rarity: 'legendary',
    description: 'Become invincible for 8 seconds'
  },
  time_slow: {
    id: 'time_slow',
    name: 'Temporal Distortion',
    type: 'temporary',
    duration: 10000, // 10 seconds
    effect: { type: 'time_slow', value: 0.4 },
    icon: '⏱️',
    color: '#a29bfe',
    rarity: 'epic',
    description: 'Slow all enemies by 60% for 10 seconds'
  },
  shield_regen: {
    id: 'shield_regen',
    name: 'Regenerative Hull',
    type: 'temporary',
    duration: 15000, // 15 seconds
    effect: { type: 'shield_regen', value: 5 },
    icon: '🔄',
    color: '#00b894',
    rarity: 'epic',
    description: 'Heal 5 HP per second for 15 seconds'
  },
  ammo_infinite: {
    id: 'ammo_infinite',
    name: 'Infinite Cartridge',
    type: 'temporary',
    duration: 12000, // 12 seconds
    effect: { type: 'ammo_infinite', value: 0 },
    icon: '∞',
    color: '#ff7675',
    rarity: 'rare',
    description: 'Zero energy cost for 12 seconds'
  },
  luck_boost: {
    id: 'luck_boost',
    name: 'Fortune Multiplier',
    type: 'temporary',
    duration: 20000, // 20 seconds
    effect: { type: 'luck_boost', value: 2.5 },
    icon: '🍀',
    color: '#1abc9c',
    rarity: 'rare',
    description: '2.5x better power-up drop rates'
  },
  weapon_cycle: {
    id: 'weapon_cycle',
    name: 'Arsenal Rotation',
    type: 'temporary',
    duration: 15000, // 15 seconds
    effect: { type: 'weapon_cycle', value: 3 },
    icon: '🔀',
    color: '#f368e0',
    rarity: 'epic',
    description: 'Cycle through 3 weapons automatically'
  },
  armor_plating: {
    id: 'armor_plating',
    name: 'Reinforced Plating',
    type: 'temporary',
    duration: 14000, // 14 seconds
    effect: { type: 'armor_plating', value: 0.5 },
    icon: '🛠️',
    color: '#636e72',
    rarity: 'rare',
    description: 'Reduce all incoming damage by 50%'
  }
};

export const getRandomPowerUp = (): PowerUp => {
  const powerUpKeys = Object.keys(POWER_UPS);
  const rarityWeights = {
    common: 0.5,
    rare: 0.3,
    epic: 0.15,
    legendary: 0.05
  };
  
  // Create weighted array
  const weightedPowerUps: string[] = [];
  powerUpKeys.forEach(key => {
    const powerUp = POWER_UPS[key];
    const weight = Math.floor(rarityWeights[powerUp.rarity] * 100);
    for (let i = 0; i < weight; i++) {
      weightedPowerUps.push(key);
    }
  });
  
  const randomKey = weightedPowerUps[Math.floor(Math.random() * weightedPowerUps.length)];
  return POWER_UPS[randomKey] || POWER_UPS[powerUpKeys[0]];
};
