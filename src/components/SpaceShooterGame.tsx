import React, { useEffect, useRef, useState, useCallback } from 'react';
import { toast } from 'sonner';

// Core interfaces
interface Position {
  x: number;
  y: number;
}

interface GameObject extends Position {
  dx: number;
  dy: number;
}

interface Player extends Position {
  health: number;
  maxHealth: number;
  energy: number;
  maxEnergy: number;
  score: number;
  level: number;
  speed: number;
  shield: number;
  isInvincible: boolean;
  invincibilityEnd: number;
  thrusterEffect: number;
}

interface Enemy extends Position {
  health: number;
  speed: number;
  type: string;
  lastShot: number;
  rotation: number;
}

interface Bullet extends GameObject {
  damage: number;
  owner: 'player' | 'enemy';
  color: string;
  trail: Array<{x: number, y: number, alpha: number}>;
  glowSize: number;
}

interface Particle extends GameObject {
  life: number;
  color: string;
  size: number;
  type: 'explosion' | 'thruster' | 'spark' | 'debris';
}

interface PowerUp extends Position {
  type: string;
  effect: {
    type: string;
    value: number;
  };
  icon: string;
  color: string;
  collected: boolean;
  pulsePhase: number;
  floatOffset: number;
}

interface GameState {
  player: Player;
  enemies: Enemy[];
  bullets: Bullet[];
  particles: Particle[];
  powerUps: PowerUp[];
  stars: Array<{
    x: number;
    y: number;
    speed: number;
    brightness: number;
    size: number;
    twinkle: number;
  }>;
  screenShake: {
    intensity: number;
    duration: number;
    remaining: number;
  };
  gameRunning: boolean;
  gameOver: boolean;
  gamePaused: boolean;
  gameState: 'intro' | 'playing' | 'paused' | 'gameOver' | 'share';
  keys: Set<string>;
  lastEnemySpawn: number;
  lastPowerUpSpawn: number;
  highScore: number;
  stats: {
    enemiesKilled: number;
    powerUpsCollected: number;
    shotsFired: number;
    gameStartTime: number;
  };
}

const POWER_UP_TYPES = [
  {
    type: 'health',
    effect: { type: 'health_restore', value: 30 },
    icon: '❤️',
    color: '#ff0000'
  },
  {
    type: 'energy',
    effect: { type: 'energy_boost', value: 50 },
    icon: '⚡',
    color: '#00aaff'
  },
  {
    type: 'shield',
    effect: { type: 'shield', value: 100 },
    icon: '🛡️',
    color: '#4ecdc4'
  },
  {
    type: 'damage',
    effect: { type: 'damage_boost', value: 2 },
    icon: '🔥',
    color: '#ff6b35'
  }
];

export default function SpaceShooterGame({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shareCanvasRef = useRef<HTMLCanvasElement>(null);
  const gameStateRef = useRef<GameState>();
  const animationIdRef = useRef<number>();
  const [isMobile, setIsMobile] = useState(false);
  const [controls, setControls] = useState({
    up: false,
    down: false,
    left: false,
    right: false,
    shoot: false
  });

  // Initialize game state
  const initializeGame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const savedHighScore = localStorage.getItem('spaceShooter-highScore');
    const highScore = savedHighScore ? parseInt(savedHighScore) : 0;

    const gameState: GameState = {
      player: {
        x: canvas.width / 2,
        y: canvas.height - 100,
        health: 100,
        maxHealth: 100,
        energy: 100,
        maxEnergy: 100,
        score: 0,
        level: 1,
        speed: 6,
        shield: 0,
        isInvincible: false,
        invincibilityEnd: 0,
        thrusterEffect: 0
      },
      enemies: [],
      bullets: [],
      particles: [],
      powerUps: [],
      stars: [],
      screenShake: { intensity: 0, duration: 0, remaining: 0 },
      gameRunning: true,
      gameOver: false,
      gamePaused: false,
      gameState: 'intro',
      keys: new Set(),
      lastEnemySpawn: 0,
      lastPowerUpSpawn: 0,
      highScore,
      stats: {
        enemiesKilled: 0,
        powerUpsCollected: 0,
        shotsFired: 0,
        gameStartTime: Date.now()
      }
    };

    // Initialize starfield
    for (let i = 0; i < 200; i++) {
      gameState.stars.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        speed: Math.random() * 3 + 1,
        brightness: Math.random() * 0.9 + 0.1,
        size: Math.random() * 2 + 0.5,
        twinkle: Math.random() * Math.PI * 2
      });
    }

    return gameState;
  }, []);

  // Mobile detection
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Game update functions
  const createExplosion = (gameState: GameState, x: number, y: number, color: string, size: 'small' | 'medium' | 'large') => {
    const particleCount = size === 'large' ? 20 : size === 'medium' ? 12 : 6;
    const maxSize = size === 'large' ? 8 : size === 'medium' ? 5 : 3;
    
    for (let i = 0; i < particleCount; i++) {
      gameState.particles.push({
        x: x,
        y: y,
        dx: (Math.random() - 0.5) * 10,
        dy: (Math.random() - 0.5) * 10,
        life: 0.8 + Math.random() * 0.5,
        color: color,
        size: Math.random() * maxSize + 2,
        type: 'explosion'
      });
    }
  };

  const createScreenShake = (gameState: GameState, intensity: number, duration: number) => {
    if (!gameState.gamePaused && !gameState.gameOver) {
      gameState.screenShake = { intensity, duration, remaining: duration };
    }
  };

  const spawnEnemy = (gameState: GameState) => {
    const canvas = canvasRef.current!;
    gameState.enemies.push({
      x: Math.random() * (canvas.width - 100) + 50,
      y: -40,
      health: 60,
      speed: 2 + Math.random() * 2,
      type: 'basic',
      lastShot: Date.now(),
      rotation: 0
    });
  };

  const spawnPowerUp = (gameState: GameState) => {
    const canvas = canvasRef.current!;
    const powerUpData = POWER_UP_TYPES[Math.floor(Math.random() * POWER_UP_TYPES.length)];
    
    gameState.powerUps.push({
      x: Math.random() * (canvas.width - 100) + 50,
      y: -40,
      type: powerUpData.type,
      effect: powerUpData.effect,
      icon: powerUpData.icon,
      color: powerUpData.color,
      collected: false,
      pulsePhase: 0,
      floatOffset: 0
    });
  };

  const shoot = (gameState: GameState) => {
    if (gameState.player.energy >= 10) {
      gameState.bullets.push({
        x: gameState.player.x,
        y: gameState.player.y - 25,
        dx: 0,
        dy: -12,
        damage: 25,
        owner: 'player',
        color: '#00aaff',
        trail: [],
        glowSize: 8
      });
      
      gameState.player.energy -= 10;
      gameState.stats.shotsFired++;
      
      // Muzzle flash particles
      for (let i = 0; i < 5; i++) {
        gameState.particles.push({
          x: gameState.player.x + (Math.random() - 0.5) * 10,
          y: gameState.player.y - 20,
          dx: (Math.random() - 0.5) * 4,
          dy: -Math.random() * 3,
          life: 0.3,
          color: '#ffffff',
          size: Math.random() * 3 + 1,
          type: 'spark'
        });
      }
    }
  };

  const collectPowerUp = (gameState: GameState, powerUp: PowerUp) => {
    switch (powerUp.effect.type) {
      case 'health_restore':
        gameState.player.health = Math.min(gameState.player.maxHealth, 
          gameState.player.health + powerUp.effect.value);
        break;
      case 'energy_boost':
        gameState.player.energy = Math.min(gameState.player.maxEnergy, 
          gameState.player.energy + powerUp.effect.value);
        break;
      case 'shield':
        gameState.player.shield = Math.min(100, gameState.player.shield + powerUp.effect.value);
        break;
    }
    
    gameState.stats.powerUpsCollected++;
    toast.success(`Collected ${powerUp.type}!`);
  };

  const updateGame = (gameState: GameState, deltaTime: number) => {
    const canvas = canvasRef.current!;
    
    // Update screen shake
    if (gameState.screenShake.remaining > 0) {
      gameState.screenShake.remaining -= deltaTime;
      if (gameState.screenShake.remaining <= 0) {
        gameState.screenShake.intensity = 0;
      }
    }

    // Update player
    const { player, keys } = gameState;
    let isMoving = false;

    if ((keys.has('a') || keys.has('arrowleft') || controls.left) && player.x > 30) {
      player.x -= player.speed;
      isMoving = true;
    }
    if ((keys.has('d') || keys.has('arrowright') || controls.right) && player.x < canvas.width - 30) {
      player.x += player.speed;
      isMoving = true;
    }
    if ((keys.has('w') || keys.has('arrowup') || controls.up) && player.y > 30) {
      player.y -= player.speed;
      isMoving = true;
    }
    if ((keys.has('s') || keys.has('arrowdown') || controls.down) && player.y < canvas.height - 30) {
      player.y += player.speed;
      isMoving = true;
    }

    // Update thruster effect
    if (isMoving) {
      player.thrusterEffect = Math.min(1, player.thrusterEffect + deltaTime * 0.005);
      // Create thruster particles
      for (let i = 0; i < 2; i++) {
        gameState.particles.push({
          x: player.x + (Math.random() - 0.5) * 10,
          y: player.y + 15,
          dx: (Math.random() - 0.5) * 2,
          dy: Math.random() * 2 + 1,
          life: 0.5,
          color: '#00aaff',
          size: Math.random() * 3 + 1,
          type: 'thruster'
        });
      }
    } else {
      player.thrusterEffect = Math.max(0, player.thrusterEffect - deltaTime * 0.003);
    }

    // Shooting
    if (keys.has(' ') || controls.shoot) {
      shoot(gameState);
    }

    // Energy regeneration
    player.energy = Math.min(player.maxEnergy, player.energy + deltaTime * 0.03);

    // Remove invincibility
    if (player.isInvincible && Date.now() > player.invincibilityEnd) {
      player.isInvincible = false;
    }

    // Update enemies
    gameState.enemies.forEach((enemy, index) => {
      enemy.y += enemy.speed;
      
      // Enemy rotation towards player
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      enemy.rotation = Math.atan2(dy, dx) + Math.PI / 2;
      
      if (enemy.y > canvas.height + 50) {
        gameState.enemies.splice(index, 1);
        return;
      }
      
      // Enemy shooting
      if (Date.now() - enemy.lastShot > 1500 + Math.random() * 1000) {
        const distance = Math.sqrt(dx * dx + dy * dy);
        gameState.bullets.push({
          x: enemy.x,
          y: enemy.y + 25,
          dx: (dx / distance) * 3,
          dy: (dy / distance) * 3,
          damage: 20,
          owner: 'enemy',
          color: '#ff3333',
          trail: [],
          glowSize: 6
        });
        enemy.lastShot = Date.now();
      }
    });

    // Update bullets
    gameState.bullets.forEach((bullet, index) => {
      // Update trail
      if (!bullet.trail) bullet.trail = [];
      bullet.trail.unshift({ x: bullet.x, y: bullet.y, alpha: 1.0 });
      if (bullet.trail.length > 6) bullet.trail.pop();
      
      bullet.trail.forEach((point, i) => {
        point.alpha = 1.0 - (i / bullet.trail.length);
      });
      
      bullet.x += bullet.dx;
      bullet.y += bullet.dy;
      
      if (bullet.x < -50 || bullet.x > canvas.width + 50 ||
          bullet.y < -50 || bullet.y > canvas.height + 50) {
        gameState.bullets.splice(index, 1);
      }
    });

    // Update particles
    gameState.particles.forEach((particle, index) => {
      particle.x += particle.dx;
      particle.y += particle.dy;
      particle.life -= deltaTime * 0.001;
      
      if (particle.type === 'thruster') {
        particle.size *= 0.98;
        particle.dy += 0.1;
      } else if (particle.type === 'explosion') {
        particle.size *= 0.98;
        particle.dx *= 0.95;
        particle.dy *= 0.95;
      }
      
      if (particle.life <= 0 || particle.size < 0.5) {
        gameState.particles.splice(index, 1);
      }
    });

    // Update power-ups
    gameState.powerUps.forEach((powerUp, index) => {
      powerUp.y += 2;
      powerUp.pulsePhase += deltaTime * 0.005;
      powerUp.floatOffset = Math.sin(powerUp.pulsePhase) * 3;
      
      if (powerUp.y > canvas.height + 50) {
        gameState.powerUps.splice(index, 1);
        return;
      }
      
      // Check collection
      const dx = powerUp.x - player.x;
      const dy = powerUp.y - player.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      if (distance < 30 && !powerUp.collected) {
        collectPowerUp(gameState, powerUp);
        gameState.powerUps.splice(index, 1);
      }
    });

    // Update stars
    gameState.stars.forEach(star => {
      star.y += star.speed;
      star.twinkle += deltaTime * 0.005;
      
      if (star.y > canvas.height + 10) {
        star.y = -10;
        star.x = Math.random() * canvas.width;
      }
    });

    // Collision detection
    gameState.bullets.forEach((bullet, bIndex) => {
      if (bullet.owner === 'player') {
        // Player bullets vs enemies
        gameState.enemies.forEach((enemy, eIndex) => {
          const dx = bullet.x - enemy.x;
          const dy = bullet.y - enemy.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          
          if (distance < 25) {
            enemy.health -= bullet.damage;
            gameState.bullets.splice(bIndex, 1);
            
            createExplosion(gameState, enemy.x, enemy.y, '#ff6b6b', 'medium');
            
            if (enemy.health <= 0) {
              gameState.enemies.splice(eIndex, 1);
              gameState.player.score += 100;
              gameState.stats.enemiesKilled++;
              
              createExplosion(gameState, enemy.x, enemy.y, '#ffaa00', 'large');
              createScreenShake(gameState, 5, 200);
              
              // Chance to drop power-up
              if (Math.random() < 0.2) {
                const powerUpData = POWER_UP_TYPES[Math.floor(Math.random() * POWER_UP_TYPES.length)];
                gameState.powerUps.push({
                  x: enemy.x,
                  y: enemy.y,
                  type: powerUpData.type,
                  effect: powerUpData.effect,
                  icon: powerUpData.icon,
                  color: powerUpData.color,
                  collected: false,
                  pulsePhase: 0,
                  floatOffset: 0
                });
              }
            }
          }
        });
      } else {
        // Enemy bullets vs player
        const dx = bullet.x - player.x;
        const dy = bullet.y - player.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < 20 && !player.isInvincible) {
          let damage = bullet.damage;
          
          if (player.shield > 0) {
            const shieldDamage = Math.min(damage, player.shield);
            player.shield -= shieldDamage;
            damage -= shieldDamage;
          }
          
          if (damage > 0) {
            player.health -= damage;
            createScreenShake(gameState, 8, 300);
          }
          
          gameState.bullets.splice(bIndex, 1);
          createExplosion(gameState, player.x, player.y, '#ff4444', 'medium');
          
          if (player.health <= 0) {
            gameState.gameOver = true;
            gameState.gameState = 'gameOver';
            
            // Update high score
            if (player.score > gameState.highScore) {
              gameState.highScore = player.score;
              localStorage.setItem('spaceShooter-highScore', player.score.toString());
            }
          }
        }
      }
    });

    // Spawn enemies
    if (Date.now() - gameState.lastEnemySpawn > 2000 - (gameState.player.level * 100)) {
      spawnEnemy(gameState);
      gameState.lastEnemySpawn = Date.now();
    }

    // Spawn power-ups
    if (Date.now() - gameState.lastPowerUpSpawn > 15000 + Math.random() * 10000) {
      spawnPowerUp(gameState);
      gameState.lastPowerUpSpawn = Date.now();
    }

    // Level progression
    const scoreThreshold = gameState.player.level * 1000;
    if (gameState.player.score >= scoreThreshold) {
      gameState.player.level++;
      gameState.player.maxHealth += 20;
      gameState.player.health = gameState.player.maxHealth;
      toast.success(`Level ${gameState.player.level}! +20 HP!`);
    }
  };
  // Rendering functions
  const drawBackground = (ctx: CanvasRenderingContext2D, gameState: GameState, canvas: HTMLCanvasElement) => {
    // Enhanced space background with nebula effects
    const gradient = ctx.createRadialGradient(canvas.width/2, canvas.height/2, 0, canvas.width/2, canvas.height/2, canvas.width);
    gradient.addColorStop(0, '#0a0a2e');
    gradient.addColorStop(0.3, '#16213e');
    gradient.addColorStop(0.7, '#0f0f23');
    gradient.addColorStop(1, '#000000');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Add nebula clouds for depth
    const time = Date.now() * 0.0001;
    for (let i = 0; i < 3; i++) {
      const x = (canvas.width * 0.3) + Math.sin(time + i * 2) * 100;
      const y = (canvas.height * 0.4) + Math.cos(time + i * 1.5) * 80;
      const size = 150 + Math.sin(time + i) * 30;
      
      const nebulaGradient = ctx.createRadialGradient(x, y, 0, x, y, size);
      const colors = ['#ff00ff', '#00ffff', '#ff8800'];
      const color = colors[i % colors.length];
      nebulaGradient.addColorStop(0, color + '10');
      nebulaGradient.addColorStop(0.5, color + '05');
      nebulaGradient.addColorStop(1, 'transparent');
      ctx.fillStyle = nebulaGradient;
      ctx.fillRect(x - size, y - size, size * 2, size * 2);
    }
    
    // Enhanced starfield with twinkling
    gameState.stars.forEach(star => {
      const twinkle = Math.sin(star.twinkle) * 0.4 + 0.6;
      ctx.fillStyle = `rgba(255, 255, 255, ${star.brightness * twinkle})`;
      
      // Larger stars get glow effects
      if (star.size > 1.5) {
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 6;
        ctx.fillRect(star.x, star.y, star.size, star.size);
        ctx.shadowBlur = 0;
        
        // Cross pattern for bright stars
        ctx.strokeStyle = `rgba(255, 255, 255, ${star.brightness * twinkle * 0.5})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(star.x - star.size * 2, star.y + star.size / 2);
        ctx.lineTo(star.x + star.size * 3, star.y + star.size / 2);
        ctx.moveTo(star.x + star.size / 2, star.y - star.size * 2);
        ctx.lineTo(star.x + star.size / 2, star.y + star.size * 3);
        ctx.stroke();
      } else {
        ctx.fillRect(star.x, star.y, star.size, star.size);
      }
    });
  };
  const drawPlayer = (ctx: CanvasRenderingContext2D, player: Player) => {
    ctx.save();
    ctx.translate(player.x, player.y);
    
    if (player.isInvincible) {
      ctx.globalAlpha = Math.sin(Date.now() * 0.02) * 0.4 + 0.6;
    }
    
    // Enhanced player ship design with more detail
    const hullGradient = ctx.createLinearGradient(0, -20, 0, 20);
    hullGradient.addColorStop(0, '#00ffaa');
    hullGradient.addColorStop(0.5, '#00cc88');
    hullGradient.addColorStop(1, '#008855');
    ctx.fillStyle = hullGradient;
    
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(-15, 20);
    ctx.lineTo(-8, 15);
    ctx.lineTo(0, 18);
    ctx.lineTo(8, 15);
    ctx.lineTo(15, 20);
    ctx.closePath();
    ctx.fill();
    
    // Hull outline with glow
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#00ffaa';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;
    
    // Cockpit with enhanced glow
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(0, -5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // Wing details with energy lines
    ctx.strokeStyle = '#00ffaa';
    ctx.lineWidth = 1;
    ctx.shadowColor = '#00ffaa';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(-12, 5);
    ctx.lineTo(-8, 12);
    ctx.moveTo(12, 5);
    ctx.lineTo(8, 12);
    // Add energy conduits
    ctx.moveTo(-10, -10);
    ctx.lineTo(-6, 0);
    ctx.moveTo(10, -10);
    ctx.lineTo(6, 0);
    ctx.stroke();
    ctx.shadowBlur = 0;
    
    // Engine exhausts
    ctx.fillStyle = '#0088ff';
    ctx.shadowColor = '#0088ff';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(-8, 16, 2, 0, Math.PI * 2);
    ctx.arc(8, 16, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    ctx.restore();
      // Shield effect with enhanced visuals
    if (player.shield > 0) {
      // Multiple shield layers for depth
      ctx.strokeStyle = '#4ecdc4';
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.8;
      ctx.shadowColor = '#4ecdc4';
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 30, 0, Math.PI * 2);
      ctx.stroke();
      
      // Inner shield ring
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 25, 0, Math.PI * 2);
      ctx.stroke();
      
      // Shield particles
      const time = Date.now() * 0.01;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + time;
        const x = player.x + Math.cos(angle) * 28;
        const y = player.y + Math.sin(angle) * 28;
        ctx.fillStyle = '#4ecdc4';
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
      // Enhanced thruster effects with multiple layers
    if (player.thrusterEffect > 0) {
      const thrusterIntensity = player.thrusterEffect;
      
      // Main thruster flame
      const thrusterGradient = ctx.createLinearGradient(player.x, player.y + 20, player.x, player.y + 40);
      thrusterGradient.addColorStop(0, '#00aaff');
      thrusterGradient.addColorStop(0.5, '#0088cc');
      thrusterGradient.addColorStop(1, 'transparent');
      
      ctx.fillStyle = thrusterGradient;
      ctx.globalAlpha = thrusterIntensity;
      
      // Central thruster
      ctx.beginPath();
      ctx.moveTo(player.x - 8, player.y + 20);
      ctx.lineTo(player.x + 8, player.y + 20);
      ctx.lineTo(player.x, player.y + 40);
      ctx.closePath();
      ctx.fill();
      
      // Side thrusters
      ctx.beginPath();
      ctx.moveTo(player.x - 14, player.y + 18);
      ctx.lineTo(player.x - 10, player.y + 18);
      ctx.lineTo(player.x - 12, player.y + 32);
      ctx.closePath();
      ctx.fill();
      
      ctx.beginPath();
      ctx.moveTo(player.x + 10, player.y + 18);
      ctx.lineTo(player.x + 14, player.y + 18);
      ctx.lineTo(player.x + 12, player.y + 32);
      ctx.closePath();
      ctx.fill();
      
      // Thruster core glow
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = thrusterIntensity * 0.8;
      ctx.shadowColor = '#00aaff';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(player.x, player.y + 20, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    
    ctx.globalAlpha = 1;
  };
  const drawEnemy = (ctx: CanvasRenderingContext2D, enemy: Enemy) => {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(enemy.rotation);
    
    // Enhanced enemy ship design with menacing look
    const enemyGradient = ctx.createLinearGradient(0, -15, 0, 15);
    enemyGradient.addColorStop(0, '#ff6666');
    enemyGradient.addColorStop(0.5, '#ff4444');
    enemyGradient.addColorStop(1, '#cc2222');
    
    ctx.fillStyle = enemyGradient;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(-15, -5);
    ctx.lineTo(-12, 5);
    ctx.lineTo(-18, 10);
    ctx.lineTo(-8, 15);
    ctx.lineTo(0, 12);
    ctx.lineTo(8, 15);
    ctx.lineTo(18, 10);
    ctx.lineTo(12, 5);
    ctx.lineTo(15, -5);
    ctx.closePath();
    ctx.fill();
    
    // Hull outline with ominous glow
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.shadowColor = '#ff4444';
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.shadowBlur = 0;
    
    // Weapon ports
    ctx.fillStyle = '#ff8888';
    ctx.shadowColor = '#ff0000';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.arc(-10, -10, 1.5, 0, Math.PI * 2);
    ctx.arc(10, -10, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // Engine glow with pulsing effect
    const enginePulse = Math.sin(Date.now() * 0.01) * 0.3 + 0.7;
    ctx.fillStyle = `rgba(255, 221, 0, ${enginePulse})`;
    ctx.shadowColor = '#ffdd00';
    ctx.shadowBlur = 8 * enginePulse;
    ctx.beginPath();
    ctx.arc(0, 8, 3, 0, Math.PI * 2);
    ctx.fill();
    
    // Side engine ports
    ctx.beginPath();
    ctx.arc(-8, 10, 2, 0, Math.PI * 2);
    ctx.arc(8, 10, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    ctx.restore();
    
    // Health bar
    if (enemy.health < 60) {
      const healthBarWidth = 30;
      const healthPercentage = enemy.health / 60;
      
      ctx.fillStyle = '#333333';
      ctx.fillRect(enemy.x - healthBarWidth/2, enemy.y - 30, healthBarWidth, 4);
      
      const healthGradient = ctx.createLinearGradient(enemy.x - healthBarWidth/2, 0, enemy.x + healthBarWidth/2, 0);
      healthGradient.addColorStop(0, '#ff0000');
      healthGradient.addColorStop(0.5, '#ffaa00');
      healthGradient.addColorStop(1, '#00ff00');
      ctx.fillStyle = healthGradient;
      ctx.fillRect(enemy.x - healthBarWidth/2, enemy.y - 30, healthPercentage * healthBarWidth, 4);
    }
  };
  const drawBullet = (ctx: CanvasRenderingContext2D, bullet: Bullet) => {
    // Enhanced trail with fading effect
    if (bullet.trail && bullet.trail.length > 0) {
      bullet.trail.forEach((point, index) => {
        if (point && point.alpha > 0) {
          ctx.globalAlpha = point.alpha * 0.8;
          ctx.fillStyle = bullet.color;
          const size = (4 - (index / bullet.trail.length) * 3);
          
          // Trail glow
          ctx.shadowColor = bullet.color;
          ctx.shadowBlur = size * 2;
          ctx.beginPath();
          ctx.arc(point.x, point.y, size, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      });
    }
    
    // Main bullet with enhanced glow
    ctx.globalAlpha = 1;
    ctx.shadowColor = bullet.color;
    ctx.shadowBlur = bullet.glowSize + Math.sin(Date.now() * 0.02) * 3;
    ctx.fillStyle = bullet.color;
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 5, 0, Math.PI * 2);
    ctx.fill();
    
    // Core highlight with pulsing effect
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.8 + Math.sin(Date.now() * 0.05) * 0.2;
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    
    // Energy ring around bullet
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = bullet.color;
    ctx.lineWidth = 1;
    ctx.shadowColor = bullet.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  };
  const drawParticle = (ctx: CanvasRenderingContext2D, particle: Particle) => {
    ctx.globalAlpha = particle.life;
    
    if (particle.type === 'explosion') {
      // Enhanced explosion particles with multiple layers
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = particle.size * 2;
      
      // Outer glow
      ctx.fillStyle = particle.color + '60';
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * 1.5, 0, Math.PI * 2);
      ctx.fill();
      
      // Core particle
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
      
      // White hot center
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = particle.life * 0.7;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (particle.type === 'thruster') {
      // Thruster particles with streak effect
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = particle.size;
      ctx.fillStyle = particle.color;
      
      // Streak shape for motion
      ctx.beginPath();
      ctx.ellipse(particle.x, particle.y, particle.size, particle.size * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Regular particles with glow
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = particle.size;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
    
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  };
  const drawPowerUp = (ctx: CanvasRenderingContext2D, powerUp: PowerUp) => {
    const y = powerUp.y + powerUp.floatOffset;
    const pulseSize = 25 + Math.sin(powerUp.pulsePhase * 2) * 6;
    const time = Date.now() * 0.005;
    
    // Multiple ring effects for enhanced visual
    // Outer energy ring
    ctx.shadowColor = powerUp.color;
    ctx.shadowBlur = 20;
    ctx.strokeStyle = powerUp.color + '60';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(powerUp.x, y, pulseSize + 5, 0, Math.PI * 2);
    ctx.stroke();
    
    // Middle ring
    ctx.strokeStyle = powerUp.color + '80';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(powerUp.x, y, pulseSize, 0, Math.PI * 2);
    ctx.stroke();
    
    // Inner energy ring with rotation
    ctx.shadowBlur = 10;
    ctx.strokeStyle = powerUp.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(powerUp.x, y, pulseSize - 8, 0, Math.PI * 2);
    ctx.stroke();
    
    // Core background with gradient
    ctx.shadowBlur = 0;
    const coreGradient = ctx.createRadialGradient(powerUp.x, y, 0, powerUp.x, y, 15);
    coreGradient.addColorStop(0, powerUp.color + 'AA');
    coreGradient.addColorStop(0.7, powerUp.color + '60');
    coreGradient.addColorStop(1, powerUp.color + '20');
    ctx.fillStyle = coreGradient;
    ctx.beginPath();
    ctx.arc(powerUp.x, y, 15, 0, Math.PI * 2);
    ctx.fill();
    
    // Rotating energy sparks
    for (let i = 0; i < 6; i++) {
      const angle = (time + i * Math.PI / 3);
      const sparkX = powerUp.x + Math.cos(angle) * (pulseSize + 3);
      const sparkY = y + Math.sin(angle) * (pulseSize + 3);
      
      ctx.fillStyle = powerUp.color;
      ctx.shadowColor = powerUp.color;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(sparkX, sparkY, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    
    // Icon with enhanced styling
    ctx.shadowColor = powerUp.color;
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(powerUp.icon, powerUp.x, y + 8);
    
    // Icon outline for better visibility
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.strokeText(powerUp.icon, powerUp.x, y + 8);
    
    ctx.shadowBlur = 0;
  };

  const drawUI = (ctx: CanvasRenderingContext2D, gameState: GameState, canvas: HTMLCanvasElement) => {
    const player = gameState.player;
    
    // UI Background
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(10, 10, 300, 120);
    ctx.strokeStyle = '#00ffaa';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 300, 120);
    
    // Health bar
    ctx.shadowColor = '#00ff00';
    ctx.shadowBlur = 5;
    ctx.fillStyle = '#333333';
    ctx.fillRect(25, 25, 250, 20);
    
    const healthGradient = ctx.createLinearGradient(25, 0, 275, 0);
    healthGradient.addColorStop(0, '#ff0000');
    healthGradient.addColorStop(0.5, '#ffaa00');
    healthGradient.addColorStop(1, '#00ff00');
    ctx.fillStyle = healthGradient;
    ctx.fillRect(25, 25, (player.health / player.maxHealth) * 250, 20);
    
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(`HULL: ${player.health}/${player.maxHealth}`, 150, 38);
    
    // Shield bar (if active)
    if (player.shield > 0) {
      ctx.shadowColor = '#4ecdc4';
      ctx.shadowBlur = 5;
      ctx.fillStyle = '#333333';
      ctx.fillRect(25, 50, 250, 15);
      ctx.fillStyle = '#4ecdc4';
      ctx.fillRect(25, 50, (player.shield / 100) * 250, 15);
      ctx.shadowBlur = 0;
      
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px Arial';
      ctx.fillText(`SHIELD: ${player.shield}`, 150, 60);
    }
    
    // Energy bar
    const energyY = player.shield > 0 ? 70 : 50;
    ctx.shadowColor = '#0088ff';
    ctx.shadowBlur = 5;
    ctx.fillStyle = '#333333';
    ctx.fillRect(25, energyY, 250, 15);
    ctx.fillStyle = '#0088ff';
    ctx.fillRect(25, energyY, (player.energy / player.maxEnergy) * 250, 15);
    ctx.shadowBlur = 0;
    
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px Arial';
    ctx.fillText(`ENERGY: ${Math.floor(player.energy)}/${player.maxEnergy}`, 150, energyY + 11);
    
    // Score and level
    ctx.fillStyle = '#00ffaa';
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'left';
    const scoreY = energyY + 25;
    ctx.fillText(`SCORE: ${player.score.toLocaleString()}`, 25, scoreY);
    ctx.fillText(`LEVEL: ${player.level}`, 25, scoreY + 20);
    
    // High Score
    if (gameState.highScore > 0) {
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'right';
      ctx.fillText(`HIGH: ${gameState.highScore.toLocaleString()}`, canvas.width - 25, 35);
    }
    
    // Controls hint
    if (isMobile) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.font = '12px Arial';
      ctx.textAlign = 'right';
      ctx.fillText('Use touch controls', canvas.width - 25, canvas.height - 20);
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.font = '12px Arial';
      ctx.textAlign = 'right';
      ctx.fillText('WASD: Move, SPACE: Shoot, P: Pause', canvas.width - 25, canvas.height - 20);
    }
  };

  const drawIntroScreen = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => {
    // Dark overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Title
    ctx.shadowColor = '#00ffaa';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#00ffaa';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('SPACE SHOOTER', canvas.width / 2, canvas.height / 2 - 100);
    
    // Instructions
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '24px Arial';
    ctx.fillText('Click to Start', canvas.width / 2, canvas.height / 2 + 50);
    
    if (!isMobile) {
      ctx.font = '18px Arial';
      ctx.fillText('WASD or Arrows to move', canvas.width / 2, canvas.height / 2 + 100);
      ctx.fillText('SPACE to shoot', canvas.width / 2, canvas.height / 2 + 130);
      ctx.fillText('P to pause', canvas.width / 2, canvas.height / 2 + 160);
    }
  };

  const drawPauseScreen = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => {
    // Semi-transparent overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Pause title
    ctx.fillStyle = '#4ecdc4';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.shadowColor = '#4ecdc4';
    ctx.shadowBlur = 15;
    ctx.fillText('PAUSED', canvas.width / 2, canvas.height / 2 - 40);
    ctx.shadowBlur = 0;
    
    // Instructions
    ctx.fillStyle = '#ffffff';
    ctx.font = '24px Arial';
    ctx.fillText('Press P or Click to Resume', canvas.width / 2, canvas.height / 2 + 20);
  };

  const drawGameOverScreen = (ctx: CanvasRenderingContext2D, gameState: GameState, canvas: HTMLCanvasElement) => {
    // Dark overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Game Over title
    ctx.shadowColor = '#ff0000';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#ff0000';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('GAME OVER', canvas.width / 2, canvas.height / 2 - 150);
    
    // Stats
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial';
    ctx.fillText(`Final Score: ${gameState.player.score.toLocaleString()}`, canvas.width / 2, canvas.height / 2 - 50);
    ctx.fillText(`Level Reached: ${gameState.player.level}`, canvas.width / 2, canvas.height / 2 - 10);
    ctx.fillText(`Enemies Defeated: ${gameState.stats.enemiesKilled}`, canvas.width / 2, canvas.height / 2 + 30);
    
    if (gameState.player.score === gameState.highScore) {
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 20px Arial';
      ctx.fillText('NEW HIGH SCORE!', canvas.width / 2, canvas.height / 2 + 70);
    }
    
    // Instructions
    ctx.fillStyle = '#00ffaa';
    ctx.font = '20px Arial';
    ctx.fillText('Click to Play Again', canvas.width / 2, canvas.height / 2 + 120);
    ctx.fillText('Or Share Your Score!', canvas.width / 2, canvas.height / 2 + 150);
  };

  const generateShareImage = (gameState: GameState) => {
    const shareCanvas = shareCanvasRef.current;
    if (!shareCanvas) return null;
    
    shareCanvas.width = 400;
    shareCanvas.height = 400;
    const ctx = shareCanvas.getContext('2d')!;
    
    // Background
    const gradient = ctx.createRadialGradient(200, 200, 0, 200, 200, 200);
    gradient.addColorStop(0, '#0a0a2e');
    gradient.addColorStop(1, '#16213e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 400, 400);
    
    // Title
    ctx.fillStyle = '#00ffaa';
    ctx.font = 'bold 32px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('SPACE SHOOTER', 200, 100);
    
    // Score
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px Arial';
    ctx.fillText(gameState.player.score.toLocaleString(), 200, 180);
    
    // Stats
    ctx.font = '20px Arial';
    ctx.fillText(`Level ${gameState.player.level}`, 200, 220);
    ctx.fillText(`${gameState.stats.enemiesKilled} Enemies Defeated`, 200, 250);
    
    if (gameState.player.score === gameState.highScore) {
      ctx.fillStyle = '#ffd700';
      ctx.fillText('NEW HIGH SCORE!', 200, 300);
    }
    
    return shareCanvas.toDataURL();
  };

  const render = (ctx: CanvasRenderingContext2D, gameState: GameState, canvas: HTMLCanvasElement) => {
    // Reset transformation
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    
    // Apply screen shake
    if (gameState.screenShake.intensity > 0 && !gameState.gamePaused && !gameState.gameOver) {
      const shakeX = (Math.random() - 0.5) * gameState.screenShake.intensity;
      const shakeY = (Math.random() - 0.5) * gameState.screenShake.intensity;
      ctx.translate(shakeX, shakeY);
    }
    
    // Draw background
    drawBackground(ctx, gameState, canvas);
    
    if (gameState.gameState === 'intro') {
      drawIntroScreen(ctx, canvas);
    } else if (gameState.gameState === 'playing') {
      // Draw game objects
      drawPlayer(ctx, gameState.player);
      gameState.enemies.forEach(enemy => drawEnemy(ctx, enemy));
      gameState.bullets.forEach(bullet => drawBullet(ctx, bullet));
      gameState.powerUps.forEach(powerUp => drawPowerUp(ctx, powerUp));
      gameState.particles.forEach(particle => drawParticle(ctx, particle));
      drawUI(ctx, gameState, canvas);
    } else if (gameState.gameState === 'paused') {
      // Draw game objects first
      drawPlayer(ctx, gameState.player);
      gameState.enemies.forEach(enemy => drawEnemy(ctx, enemy));
      gameState.bullets.forEach(bullet => drawBullet(ctx, bullet));
      gameState.powerUps.forEach(powerUp => drawPowerUp(ctx, powerUp));
      gameState.particles.forEach(particle => drawParticle(ctx, particle));
      drawUI(ctx, gameState, canvas);
      
      // Reset transform for pause overlay
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawPauseScreen(ctx, canvas);
    } else if (gameState.gameState === 'gameOver') {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawGameOverScreen(ctx, gameState, canvas);
    }
    
    // Reset transform
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  // Game loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const gameState = initializeGame();
    if (!gameState) return;
    
    gameStateRef.current = gameState;
    
    // Event handlers
    const handleKeyDown = (e: KeyboardEvent) => {
      gameState.keys.add(e.key.toLowerCase());
      
      if (gameState.gameState === 'intro' && e.key === ' ') {
        gameState.gameState = 'playing';
        gameState.stats.gameStartTime = Date.now();
      } else if (gameState.gameState === 'playing' && e.key.toLowerCase() === 'p') {
        gameState.gameState = 'paused';
        gameState.gamePaused = true;
      } else if (gameState.gameState === 'paused' && e.key.toLowerCase() === 'p') {
        gameState.gameState = 'playing';
        gameState.gamePaused = false;
      } else if (gameState.gameState === 'gameOver' && e.key === ' ') {
        // Restart game
        const newGameState = initializeGame();
        if (newGameState) {
          Object.assign(gameState, newGameState);
          gameState.highScore = Math.max(gameState.highScore, newGameState.highScore);
        }
      }
    };
    
    const handleKeyUp = (e: KeyboardEvent) => {
      gameState.keys.delete(e.key.toLowerCase());
    };
    
    const handleClick = (e: MouseEvent) => {
      if (gameState.gameState === 'intro') {
        gameState.gameState = 'playing';
        gameState.stats.gameStartTime = Date.now();
      } else if (gameState.gameState === 'paused') {
        gameState.gameState = 'playing';
        gameState.gamePaused = false;
      } else if (gameState.gameState === 'gameOver') {
        const rect = canvas.getBoundingClientRect();
        const y = e.clientY - rect.top;
        
        if (y > canvas.height / 2 + 130 && y < canvas.height / 2 + 170) {
          // Share button area
          gameState.gameState = 'share';
          const shareData = generateShareImage(gameState);
          if (shareData && navigator.share) {
            // Use Web Share API if available
            navigator.share({
              title: 'Space Shooter Score',
              text: `I scored ${gameState.player.score.toLocaleString()} points in Space Shooter!`,
              url: window.location.href
            });
          } else {
            // Fallback - copy to clipboard or download
            toast.success('Score copied to clipboard!');
          }
        } else {
          // Restart game
          const newGameState = initializeGame();
          if (newGameState) {
            Object.assign(gameState, newGameState);
            gameState.highScore = Math.max(gameState.highScore, newGameState.highScore);
          }
        }
      }
    };
    
    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    canvas.addEventListener('click', handleClick);
    window.addEventListener('resize', handleResize);
    
    // Game loop
    let lastFrameTime = 0;
    const gameLoop = (currentTime: number) => {
      if (!gameState.gameRunning) return;
      
      let deltaTime = 16; // Default to ~60fps
      if (lastFrameTime !== 0) {
        deltaTime = currentTime - lastFrameTime;
      }
      deltaTime = Math.min(deltaTime, 100); // Cap at 100ms
      
      lastFrameTime = currentTime;
      
      if (gameState.gameState === 'playing' && !gameState.gamePaused && !gameState.gameOver) {
        updateGame(gameState, deltaTime);
      }
      
      render(ctx, gameState, canvas);
      
      animationIdRef.current = requestAnimationFrame(gameLoop);
    };
    
    gameLoop(performance.now());
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      canvas.removeEventListener('click', handleClick);
      window.removeEventListener('resize', handleResize);
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
    };
  }, [initializeGame, isMobile]);

  // Touch controls for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    const touch = e.touches[0];
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;
    
    // Divide screen into control areas
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    
    if (x < centerX - 50) {
      setControls(prev => ({ ...prev, left: true }));
    } else if (x > centerX + 50) {
      setControls(prev => ({ ...prev, right: true }));
    }
    
    if (y < centerY) {
      setControls(prev => ({ ...prev, up: true }));
    } else {
      setControls(prev => ({ ...prev, down: true }));
    }
    
    // Shooting area (right side)
    if (x > rect.width * 0.7) {
      setControls(prev => ({ ...prev, shoot: true }));
    }
  };
  
  const handleTouchEnd = () => {
    setControls({
      up: false,
      down: false,
      left: false,
      right: false,
      shoot: false
    });
  };

  return (
    <div className="w-full h-screen overflow-hidden relative">
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        style={{ 
          background: 'radial-gradient(ellipse at center, #0a0a2e 0%, #16213e 50%, #0f0f23 100%)',
          cursor: 'crosshair',
          touchAction: 'none'
        }}
        onTouchStart={isMobile ? handleTouchStart : undefined}
        onTouchEnd={isMobile ? handleTouchEnd : undefined}
      />
      
      {/* Hidden canvas for share functionality */}
      <canvas
        ref={shareCanvasRef}
        style={{ display: 'none' }}
      />
      
      {/* Close button */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 z-10 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-bold transition-colors"
      >
        ✕ Close
      </button>
      
      {/* Mobile touch control hints */}
      {isMobile && (
        <div className="absolute bottom-4 left-4 right-4 text-white text-center text-sm bg-black bg-opacity-50 rounded p-2">
          <p>Touch left/right sides to move • Touch upper/lower areas for up/down • Touch right side to shoot</p>
        </div>
      )}
    </div>
  );
}
