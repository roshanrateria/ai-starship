
import { GoogleGenerativeAI } from '@google/generative-ai';

export interface BossData {
  name: string;
  health: number;
  speed: number;
  attackPatterns: AttackPatternData[];
  weaknesses: string[];
  specialAbilities: string[];
  difficulty: number;
  visualDescription: string;
  movementPattern: string;
  attackFrequency: number;
  type: string;
}

export interface AttackPatternData {
  firingStyle: string;
  parameters: {
    damage: number;
    count?: number;
    speed?: number;
    color?: string;
    spread?: number;
    intensity?: number;
    [key: string]: any;
  };
}

export interface WeaponData {
  name: string;
  damage: number;
  fireRate: number;
  accuracy: number;
  specialEffect: string;
  rarity: string;
  energyCost: number;
  visualEffect: string;
  soundEffect: string;
}

export interface EnvironmentData {
  storyElements: string[];
  ambientEffects: string[];
  hazards: string[];
  visualTheme: string;
}

class AIServiceClass {
  private ai: GoogleGenerativeAI | null = null;
  private model: string = 'gemini-2.5-flash-lite';
  private generatedBosses: Set<string> = new Set();
  private generatedWeapons: Set<string> = new Set();
  private lastBossGeneration: number = 0;
  private lastWeaponGeneration: number = 0;
  private bossGenerationCooldown: number = 60000; // 1 minute
  private weaponGenerationCooldown: number = 30000; // 30 seconds
  private requestCount: number = 0;
  private lastRequestReset: number = Date.now();
  private maxRequestsPerMinute: number = 8; // Reduced for safety

  initialize(apiKey: string) {
    this.ai = new GoogleGenerativeAI(apiKey);
  }

  private canMakeRequest(): boolean {
    const now = Date.now();
    
    // Reset counter every minute
    if (now - this.lastRequestReset > 60000) {
      this.requestCount = 0;
      this.lastRequestReset = now;
    }
    
    return this.requestCount < this.maxRequestsPerMinute;
  }

  private async generateContent(prompt: string): Promise<any> {
    if (!this.ai) {
      throw new Error('AI service not initialized');
    }

    if (!this.canMakeRequest()) {
      console.log('Rate limit reached, using fallback');
      throw new Error('Rate limit reached');
    }

    try {
      this.requestCount++;
      console.log(`Making AI request ${this.requestCount}/${this.maxRequestsPerMinute}`);
      
      const model = this.ai.getGenerativeModel({ 
        model: this.model,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.9,
          maxOutputTokens: 1000,
        }
      });

      const result = await model.generateContent(prompt);
      const response = result.response;
      const text = response.text();
      
      console.log('AI Response:', text);
      
      // Parse JSON more carefully
      let jsonStr = text.trim();
      if (jsonStr.startsWith('```json')) {
        jsonStr = jsonStr.replace(/```json\n?/, '').replace(/\n?```$/, '');
      }
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/```\n?/, '').replace(/\n?```$/, '');
      }
      
      return JSON.parse(jsonStr);
    } catch (error) {
      console.error('AI generation error:', error);
      return this.getFallbackData(prompt);
    }
  }

  async generateBoss(playerStats: any, currentLevel: number): Promise<BossData> {
    const now = Date.now();
    
    // Check cooldown to prevent spam
    if (now - this.lastBossGeneration < this.bossGenerationCooldown) {
      console.log('Boss generation on cooldown, using fallback');
      return this.getFallbackData('boss');
    }

    this.lastBossGeneration = now;
    const excludedNames = Array.from(this.generatedBosses).join(', ');
    const timestamp = Date.now();
    
    // Determine boss type based on difficulty (level)
    let bossType = 'mega';
    let difficultyLevel = Math.min(10, currentLevel + 2);
    if (difficultyLevel < 3) bossType = 'standard';
    else if (difficultyLevel < 6) bossType = 'standard';
    else if (difficultyLevel < 8) bossType = 'stealth';
    else bossType = Math.random() > 0.5 ? 'mega' : 'tank';
    
    // Generate name suggestions based on type
    let nameContext = '';
    if (bossType === 'mega') {
      nameContext = 'Boss names for MEGA type (colossal dreadnoughts): Examples: "Armageddon", "Cataclysm", "Decimator", "Void Annihilator"';
    } else if (bossType === 'stealth') {
      nameContext = 'Boss names for STEALTH type (shadow hunters): Examples: "Phantom Wraith", "Invisible Menace", "Shadow Reaper", "Spectral Assassin"';
    } else if (bossType === 'tank') {
      nameContext = 'Boss names for TANK type (armored fortresses): Examples: "Iron Fortress", "Bastion Prime", "Steel Colossus", "Armor Nexus"';
    } else {
      nameContext = 'Boss names for STANDARD type (balanced fighters): Examples: "Quantum Defender", "Cosmic Sentinel", "Echo Striker", "Nexus Guardian"';
    }
    
    const prompt = `Generate a unique space boss for level ${currentLevel}. Player has ${playerStats.score || 0} points.
    
${nameContext}

CRITICAL: Return ONLY valid JSON with this EXACT structure:
{
  "name": "Unique boss name that matches the type description",
  "health": ${400 + currentLevel * 150},
  "speed": ${2 + Math.random() * 3},
  "attackPatterns": [
    {
      "firingStyle": "spiral_burst",
      "parameters": {
        "damage": ${20 + currentLevel * 5},
        "count": ${6 + Math.floor(Math.random() * 6)},
        "speed": ${4 + Math.random() * 3},
        "color": "#ff00ff"
      }
    },
    {
      "firingStyle": "tracking_volley",
      "parameters": {
        "damage": ${25 + currentLevel * 5},
        "count": ${2 + Math.floor(Math.random() * 4)},
        "speed": ${3 + Math.random() * 2},
        "spread": ${20 + Math.random() * 20},
        "color": "#ff6600"
      }
    }
  ],
  "weaknesses": ["energy_overload", "cooling_systems"],
  "specialAbilities": ["adaptive_shields", "quantum_phase"],
  "difficulty": ${difficultyLevel},
  "visualDescription": "Boss appearance description in 10-15 words",
  "movementPattern": "erratic_swooping",
  "attackFrequency": ${1200 + Math.random() * 800},
  "type": "${bossType}"
}

Available firing styles: spiral_burst, tracking_volley, wave_beam, chaos_storm, teleport_strike, earthquake, beam
Available movement patterns: erratic_swooping, aggressive_charging, defensive_circling, calculated_positioning, zigzag
Boss type MUST be: ${bossType}

Generate a ${bossType} boss with a fitting name. Make damage scale with level.
Exclude names: ${excludedNames}
Timestamp: ${timestamp}`;

    const bossData = await this.generateContent(prompt);
    if (bossData && bossData.name) {
      this.generatedBosses.add(bossData.name);
    }
    return bossData;
  }

  async generateWeapon(playerLevel: number, previousWeapons: string[]): Promise<WeaponData> {
    const now = Date.now();
    
    // Check cooldown
    if (now - this.lastWeaponGeneration < this.weaponGenerationCooldown) {
      console.log('Weapon generation on cooldown, using fallback');
      return this.getFallbackData('weapon');
    }

    this.lastWeaponGeneration = now;
    const excludedNames = [...previousWeapons, ...Array.from(this.generatedWeapons)].join(', ');
    const timestamp = Date.now();
    
    const prompt = `Generate a unique weapon for player level ${playerLevel}.

CRITICAL: Return ONLY valid JSON with this EXACT structure:
{
  "name": "Unique weapon name",
  "damage": ${20 + playerLevel * 12},
  "fireRate": ${150 + Math.random() * 200},
  "accuracy": ${0.75 + Math.random() * 0.25},
  "specialEffect": "Weapon special effect description",
  "rarity": "${['common', 'rare', 'epic', 'legendary'][Math.min(3, Math.floor(playerLevel / 3))]}",
  "energyCost": ${6 + Math.random() * 8},
  "visualEffect": "Visual effect description",
  "soundEffect": "Sound effect description"
}

Make it exciting and powerful! Scale with player level.
Exclude these names: ${excludedNames}
Timestamp: ${timestamp}`;

    const weaponData = await this.generateContent(prompt);
    if (weaponData && weaponData.name) {
      this.generatedWeapons.add(weaponData.name);
    }
    return weaponData;
  }

  async generateEnvironment(gameState: any): Promise<EnvironmentData> {
    const timestamp = Date.now();
    
    const prompt = `Generate environment elements for space game level ${gameState.level || 1}, score ${gameState.score || 0}.

CRITICAL: Return ONLY valid JSON with this EXACT structure:
{
  "storyElements": ["Story element 1", "Story element 2", "Story element 3"],
  "ambientEffects": ["Ambient effect 1", "Ambient effect 2"],
  "hazards": ["Hazard 1", "Hazard 2"],
  "visualTheme": "Theme description"
}

Timestamp: ${timestamp}`;

    return await this.generateContent(prompt);
  }

  getAssetsDocumentation(): string {
    const powerUpsDoc = `
🎮 POWER-UPS SYSTEM (14 Types Total):

⭐ COMMON POWER-UPS (50% Drop Rate):
  • ⚡ Plasma Amplifier: 2.5x weapon damage for 15s | Boost firepower
  • 🚀 Quantum Thrusters: 1.8x speed for 12s | Boost mobility
  • ❤️ Medical Bay: +75 HP instantly | Emergency healing
  • ⚡ Reactor Core: +50 energy instantly | Recharge systems

🎯 RARE POWER-UPS (30% Drop Rate):
  • 🛡️ Energy Barrier: Absorbs 100 damage for 25s | Defense shield
  • 🔥 Overcharged Systems: 5x fire rate for 10s | Rapid-fire weapons
  • ∞ Infinite Cartridge: Zero energy cost for 12s | Unlimited ammo
  • 🍀 Fortune Multiplier: 2.5x power-up drop rates for 20s | Better loot
  • 🛠️ Reinforced Plating: 50% damage reduction for 14s | Damage mitigation
  • 🔀 Arsenal Rotation: Auto-cycle weapons for 15s | Strategic combat

💎 EPIC POWER-UPS (15% Drop Rate):
  • 💥 Spread Cannons: Fire 5 projectiles for 12s | Area damage
  • ⏱️ Temporal Distortion: Slow enemies 60% for 10s | Crowd control
  • 🔄 Regenerative Hull: +5 HP/sec for 15s | Sustained healing

✨ LEGENDARY POWER-UPS (5% Drop Rate):
  • ✨ Phase Shift: 8 seconds invincibility | Ultimate protection

BOSS TYPES (4 Variants):
  • 🔴 MEGA: Colossal dreadnoughts - High damage, aggressive
  • 🟡 STANDARD: Balanced fighters - Moderate difficulty
  • 🟣 STEALTH: Shadow hunters - Evasive, tactical
  • 🔵 TANK: Armored fortresses - High HP, defensive

WEAPONS:
  • Dynamically generated based on player level
  • Rarities: Common, Rare, Epic, Legendary
  • Stats: Damage, Fire Rate, Accuracy, Energy Cost, Special Effect

GAME FEATURES:
  ✓ Real-time pause menu with mission stats
  ✓ Weapon selection UI with detailed stats
  ✓ Enhanced HUD with power-up tracking
  ✓ Mobile-optimized gameplay (768px breakpoint)
  ✓ Boss health bar integration
  ✓ Screen shake effects and particle systems
  ✓ Toast notifications for key events (5s timeout)
  ✓ AI-powered dynamic boss generation
`;
    return powerUpsDoc;
  }

  private getFallbackData(prompt: string): any {
    const timestamp = Date.now();
    const randomSeed = Math.floor(Math.random() * 1000);
    
    if (prompt.includes('boss') || prompt === 'boss') {
      const fallbackBosses = [
        {
          name: `Iron Fortress Alpha ${randomSeed}`,
          health: 600 + randomSeed,
          speed: 2 + (randomSeed % 3),
          attackPatterns: [
            {
              firingStyle: "spiral_burst",
              parameters: { damage: 30, count: 8, speed: 5, color: "#ff00ff" }
            },
            {
              firingStyle: "chaos_storm",
              parameters: { damage: 25, intensity: 10, speedMin: 3, speedMax: 6, color: "#ff0000" }
            }
          ],
          weaknesses: ["energy_drain", "overheating"],
          specialAbilities: ["cloaking_field", "gravity_well"],
          difficulty: 5 + (randomSeed % 3),
          visualDescription: "Massive armored tank with heavy shielding systems",
          movementPattern: "erratic_swooping",
          attackFrequency: 1500 + (randomSeed % 1000),
          type: "tank"
        },
        {
          name: `Void Annihilator ${randomSeed}`,
          health: 750 + randomSeed,
          speed: 3 + (randomSeed % 2),
          attackPatterns: [
            {
              firingStyle: "tracking_volley",
              parameters: { damage: 35, count: 4, speed: 4, spread: 25, color: "#ff6600" }
            },
            {
              firingStyle: "wave_beam",
              parameters: { damage: 40, width: 5, speed: 6, waveAmplitude: 0.6, color: "#00ffff" }
            }
          ],
          weaknesses: ["shield_cooldown", "weapon_jamming"],
          specialAbilities: ["time_dilation", "particle_beam"],
          difficulty: 6 + (randomSeed % 3),
          visualDescription: "Colossal dreadnought with destructive firepower",
          movementPattern: "aggressive_charging",
          attackFrequency: 1200 + (randomSeed % 800),
          type: "mega"
        }
      ];
      return fallbackBosses[randomSeed % 2];
    } else if (prompt.includes('weapon') || prompt === 'weapon') {
      const fallbackWeapons = [
        {
          name: `Plasma Destroyer Mk${randomSeed % 10}`,
          damage: 55 + (randomSeed % 40),
          fireRate: 250 + (randomSeed % 150),
          accuracy: 0.8 + (randomSeed % 20) / 100,
          specialEffect: "Explosive plasma burst with area damage",
          rarity: ["rare", "epic", "legendary"][randomSeed % 3],
          energyCost: 10 + (randomSeed % 8),
          visualEffect: "Brilliant red plasma with trailing particles",
          soundEffect: "Thunder-like plasma discharge"
        },
        {
          name: `Ion Annihilator ${randomSeed}`,
          damage: 45 + (randomSeed % 35),
          fireRate: 200 + (randomSeed % 100),
          accuracy: 0.85 + (randomSeed % 15) / 100,
          specialEffect: "Chain lightning that jumps between enemies",
          rarity: ["common", "rare", "epic"][randomSeed % 3],
          energyCost: 8 + (randomSeed % 10),
          visualEffect: "Electric blue energy with crackling arcs",
          soundEffect: "Electrical discharge with metal resonance"
        }
      ];
      return fallbackWeapons[randomSeed % 2];
    } else {
      return {
        storyElements: [`Ancient wreckage drifts nearby ${randomSeed}`, "Energy readings spike", "Unknown signals detected"],
        ambientEffects: ["Stellar wind", "Cosmic radiation"],
        hazards: ["Asteroid field", "Energy storm"],
        visualTheme: "Deep space nebula"
      };
    }
  }
}

export const AIService = new AIServiceClass();
