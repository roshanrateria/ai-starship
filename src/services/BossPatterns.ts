
export interface MovementPattern {
  name: string;
  calculate: (time: number, canvasWidth: number, boss: any, player: any) => { x: number; y: number };
}

export interface FiringStyle {
  name: string;
  execute: (boss: any, player: any, projectiles: any[], params: any) => void;
}

export interface AttackPattern {
  firingStyle: string;
  parameters: any;
}

export const MOVEMENT_PATTERNS: Record<string, MovementPattern> = {
  erratic_swooping: {
    name: 'Erratic Swooping',
    calculate: (time, canvasWidth) => ({
      x: canvasWidth / 2 + Math.sin(time * 2) * 300 + Math.cos(time * 3) * 100,
      y: 150 + Math.sin(time * 1.5) * 80
    })
  },
  aggressive_charging: {
    name: 'Aggressive Charging',
    calculate: (time, canvasWidth, boss, player) => ({
      x: boss.x + Math.sign(player.x - boss.x) * boss.speed * 0.8,
      y: boss.y + Math.sign(player.y - boss.y) * boss.speed * 0.3
    })
  },
  defensive_circling: {
    name: 'Defensive Circling',
    calculate: (time, canvasWidth) => {
      const angle = time * 0.5;
      return {
        x: canvasWidth / 2 + Math.cos(angle) * 250,
        y: 200 + Math.sin(angle) * 60
      };
    }
  },
  calculated_positioning: {
    name: 'Calculated Positioning',
    calculate: (time, canvasWidth, boss, player) => ({
      x: Math.abs(player.x - boss.x) > 200 ? boss.x + Math.sign(player.x - boss.x) * boss.speed * 0.5 : boss.x,
      y: 150 + Math.sin(time) * 40
    })
  },
  zigzag: {
    name: 'Zigzag',
    calculate: (time, canvasWidth, boss, player) => ({
      x: canvasWidth / 2 + Math.sin(time * 3) * (canvasWidth / 2 - 50),
      y: 100 + Math.sin(time * 10) * 50
    })
  }
};

export const FIRING_STYLES: Record<string, FiringStyle> = {
  spiral_burst: {
    name: 'Spiral Burst',
    execute: (boss, player, projectiles, params) => {
      const { count = 8, speed = 5, color = '#ff00ff' } = params;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 / count) * i + Date.now() * 0.001;
        projectiles.push({
          x: boss.x,
          y: boss.y + 30,
          dx: Math.cos(angle) * speed,
          dy: Math.sin(angle) * speed,
          damage: params.damage || 25,
          owner: 'enemy',
          color: color,
          trail: [],
          glowSize: 8
        });
      }
    }
  },
  tracking_volley: {
    name: 'Tracking Volley',
    execute: (boss, player, projectiles, params) => {
      const { count = 3, speed = 4, spread = 30, color = '#ff6600' } = params;
      const playerDx = player.x - boss.x;
      const playerDy = player.y - boss.y;
      const distance = Math.sqrt(playerDx * playerDx + playerDy * playerDy);
      
      for (let i = 0; i < count; i++) {
        const offsetX = (i - Math.floor(count / 2)) * spread;
        projectiles.push({
          x: boss.x + offsetX,
          y: boss.y + 30,
          dx: (playerDx / distance) * speed,
          dy: (playerDy / distance) * speed,
          damage: params.damage || 35,
          owner: 'enemy',
          color: color,
          trail: [],
          glowSize: 8
        });
      }
    }
  },
  wave_beam: {
    name: 'Wave Beam',
    execute: (boss, player, projectiles, params) => {
      const { width = 5, speed = 6, waveAmplitude = 0.5, color = '#00ffff' } = params;
      const baseAngle = Math.atan2(player.y - boss.y, player.x - boss.x);
      
      for (let i = 0; i < width; i++) {
        const angle = baseAngle + (i - Math.floor(width / 2)) * waveAmplitude;
        projectiles.push({
          x: boss.x,
          y: boss.y + 30,
          dx: Math.cos(angle) * speed,
          dy: Math.sin(angle) * speed,
          damage: params.damage || 30,
          owner: 'enemy',
          color: color,
          trail: [],
          glowSize: 8
        });
      }
    }
  },
  chaos_storm: {
    name: 'Chaos Storm',
    execute: (boss, player, projectiles, params) => {
      const { intensity = 12, speedMin = 3, speedMax = 7, color = '#ff0000' } = params;
      
      for (let i = 0; i < intensity; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        projectiles.push({
          x: boss.x + (Math.random() - 0.5) * 60,
          y: boss.y + 30,
          dx: Math.cos(angle) * speed,
          dy: Math.sin(angle) * speed,
          damage: params.damage || 20,
          owner: 'enemy',
          color: color,
          trail: [],
          glowSize: 8
        });
      }
    }
  },
  teleport_strike: {
    name: 'Teleport Strike',
    execute: (boss, player, projectiles, params) => {
      const { teleportRange = 150, strikeSpeed = 6, color = '#ff00ff' } = params;
      
      // Teleport logic
      const distance = Math.sqrt((player.x - boss.x) ** 2 + (player.y - boss.y) ** 2);
      if (distance > teleportRange) {
        boss.x = player.x + (Math.random() - 0.5) * 200;
        boss.y = player.y - 100 + (Math.random() - 0.5) * 100;
      }
      
      // Direct strike
      const dx = player.x - boss.x;
      const dy = player.y - boss.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      projectiles.push({
        x: boss.x,
        y: boss.y + 30,
        dx: (dx / dist) * strikeSpeed,
        dy: (dy / dist) * strikeSpeed,
        damage: params.damage || 40,
        owner: 'enemy',
        color: color,
        trail: [],
        glowSize: 8
      });
    }
  },
  earthquake: {
    name: 'Earthquake',
    execute: (boss, player, projectiles, params) => {
      const { spread = 50, count = 15, speed = 8, color = '#ff3300' } = params;
      // Emit a massive semi-circular wave downwards
      for (let i = 0; i < count; i++) {
        const angle = Math.PI * 0.2 + (Math.PI * 0.6 * (i / (count - 1)));
        projectiles.push({
          x: boss.x + (Math.random() - 0.5) * spread,
          y: boss.y + 50,
          dx: Math.cos(angle) * speed,
          dy: Math.sin(angle) * speed,
          damage: params.damage || 50,
          owner: 'enemy',
          color: color,
          trail: [],
          glowSize: 12
        });
      }
    }
  },
  beam: {
    name: 'Beam',
    execute: (boss, player, projectiles, params) => {
      const { speed = 15, duration = 2, color = '#ffffff' } = params;
      // Fire a fast straight beam (represented by rapid projectiles)
      for (let i = 0; i < 5; i++) {
        projectiles.push({
          x: boss.x,
          y: boss.y + 50 + (i * 20),
          dx: 0,
          dy: speed,
          damage: params.damage || 60,
          owner: 'enemy',
          color: color,
          trail: [],
          glowSize: 15
        });
      }
    }
  }
};

// Helper function to execute attack patterns
export const executeAttackPattern = (pattern: AttackPattern, boss: any, player: any, projectiles: any[]) => {
  const firingStyle = FIRING_STYLES[pattern.firingStyle];
  if (firingStyle) {
    firingStyle.execute(boss, player, projectiles, pattern.parameters);
  }
};
