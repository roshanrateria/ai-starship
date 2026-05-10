import React, { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import { AIService, BossData, WeaponData } from '../services/AIService';
import { MOVEMENT_PATTERNS, executeAttackPattern } from '../services/BossPatterns';
import { toast } from 'sonner';
import { PowerUp, ActivePowerUp, getRandomPowerUp } from '../services/PowerUps';

interface GameState {
  player: {
    x: number;
    y: number;
    health: number;
    maxHealth: number;
    energy: number;
    maxEnergy: number;
    score: number;
    level: number;
    speed: number;
    weapons: WeaponData[];
    currentWeapon: number;
    lastShotAt: number;
    shield: number;
    isInvincible: boolean;
    invincibilityEnd: number;
    thrusterEffect: number;
  };
  enemies: Array<{
    x: number;
    y: number;
    health: number;
    speed: number;
    type: string;
    lastShot: number;
    rotation: number;
    explosionTime?: number;
  }>;
  boss: (BossData & {
    x: number;
    y: number;
    currentHealth: number;
    lastAttack: number;
    phase: number;
    active: boolean;
    rotation: number;
    thrusterEffect: number;
  }) | null;
  gamePaused: boolean;
  projectiles: Array<{
    x: number;
    y: number;
    dx: number;
    dy: number;
    damage: number;
    owner: 'player' | 'enemy';
    color: string;
    trail: Array<{x: number, y: number, alpha: number}>;
    glowSize: number;
  }>;
  particles: Array<{
    x: number;
    y: number;
    dx: number;
    dy: number;
    life: number;
    color: string;
    size: number;
    type: 'explosion' | 'thruster' | 'spark' | 'debris';
  }>;
  powerUps: Array<{
    x: number;
    y: number;
    powerUp: PowerUp;
    collected: boolean;
    pulsePhase: number;
    floatOffset: number;
  }>;
  activePowerUps: ActivePowerUp[];
  stars: Array<{
    x: number;
    y: number;
    speed: number;
    brightness: number;
    size: number;
    twinkle: number;
  }>;
  nebula: Array<{
    x: number;
    y: number;
    size: number;
    color: string;
    alpha: number;
    drift: number;
  }>;
  screenShake: {
    intensity: number;
    duration: number;
    remaining: number;
  };
  gameRunning: boolean;
  gameOver: boolean;
  gameOverTime: number;  // Frozen timestamp when game ends
  weaponMenuOpen: boolean;
  selectedWeaponIndex: number;
  showHelpScreen: boolean;
  gameStats: {
    enemiesKilled: number;
    bossesDefeated: number;
    powerUpsCollected: number;
    shotsFired: number;
    damageDealt: number;
    gameStartTime: number;
  };
  lastEnemySpawn: number;
  lastBossSpawn: number;
  lastPowerUpSpawn: number;
  keys: Set<string>;
  backgroundOffset: number;
}

export interface GameEngineHandle {
  destroy: () => void;
}

interface GameEngineProps {
  onExit?: () => void;
}

const STARTER_WEAPON: WeaponData = {
  name: 'Photon Cannons',
  damage: 35,
  fireRate: 150,
  accuracy: 0.95,
  specialEffect: 'Piercing energy blast',
  rarity: 'common',
  energyCost: 8,
  visualEffect: 'Bright blue plasma trail',
  soundEffect: 'Sharp energy discharge'
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const sanitizeLabel = (label: string | undefined, fallback: string, maxLength = 26) => {
  const normalized = (label ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[`"'“”]/g, '')
    .replace(/[^a-zA-Z0-9\s:-]/g, '')
    .trim();

  if (!normalized) {
    return fallback;
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
};

const getBossThreatClass = (difficulty: number) => {
  const tier = clamp(Math.round(difficulty || 1), 1, 10);

  if (tier >= 8) {
    return `OMEGA-${String(tier).padStart(2, '0')}`;
  }

  if (tier >= 5) {
    return `SIGMA-${String(tier).padStart(2, '0')}`;
  }

  return `DELTA-${String(tier).padStart(2, '0')}`;
};

const getRarityAccent = (rarity: string) => {
  switch (rarity) {
    case 'legendary':
      return 'text-amber-300 border-amber-300/35 bg-amber-400/10';
    case 'epic':
      return 'text-fuchsia-300 border-fuchsia-300/35 bg-fuchsia-400/10';
    case 'rare':
      return 'text-cyan-300 border-cyan-300/35 bg-cyan-400/10';
    default:
      return 'text-slate-100 border-white/10 bg-white/5';
  }
};

const getPilotRating = (score: number) => {
  if (score > 5000) {
    return { label: 'Legend', tone: 'text-amber-300 border-amber-300/35 bg-amber-400/10' };
  }

  if (score > 3000) {
    return { label: 'Ace Pilot', tone: 'text-rose-300 border-rose-300/35 bg-rose-400/10' };
  }

  if (score > 1500) {
    return { label: 'Veteran', tone: 'text-cyan-300 border-cyan-300/35 bg-cyan-400/10' };
  }

  if (score > 500) {
    return { label: 'Pilot', tone: 'text-emerald-300 border-emerald-300/35 bg-emerald-400/10' };
  }

  return { label: 'Cadet', tone: 'text-slate-300 border-white/10 bg-white/5' };
};

const formatMissionTime = (startTime: number, endTime: number) => {
  const totalSeconds = Math.max(0, Math.floor((endTime - startTime) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
};

const traceRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) => {
  const r = Math.min(radius, width / 2, height / 2);

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

export const GameEngine = forwardRef<GameEngineHandle, GameEngineProps>(({ onExit }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameStateRef = useRef<GameState>();
  const animationIdRef = useRef<number>();
  const isTouchFiring = useRef<boolean>(false);
  const [, setUiRefreshToken] = useState(0);

  useImperativeHandle(ref, () => ({
    destroy: () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
      if (gameStateRef.current) {
        gameStateRef.current.gameRunning = false;
      }
    }
  }));

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setUiRefreshToken((token) => token + 1);
    }, 100);

    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    // Initialize enhanced game state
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
        weapons: [{ ...STARTER_WEAPON }],
        currentWeapon: 0,
        lastShotAt: 0,
        shield: 0,
        isInvincible: false,
        invincibilityEnd: 0,
        thrusterEffect: 0
      },
      enemies: [],
      boss: null,
      projectiles: [],
      particles: [],
      powerUps: [],
      activePowerUps: [],
      stars: [],
      nebula: [],
      screenShake: { intensity: 0, duration: 0, remaining: 0 },
      gameRunning: true,
      gameOver: false,
      gameOverTime: 0,
      weaponMenuOpen: false,
      selectedWeaponIndex: 0,
      showHelpScreen: false,
      gamePaused: false,
      gameStats: {
        enemiesKilled: 0,
        bossesDefeated: 0,
        powerUpsCollected: 0,
        shotsFired: 0,
        damageDealt: 0,
        gameStartTime: Date.now()
      },
      lastEnemySpawn: 0,
      lastBossSpawn: Date.now(),
      lastPowerUpSpawn: 0,
      keys: new Set(),
      backgroundOffset: 0
    };

    gameStateRef.current = gameState;

    // Initialize enhanced starfield
    for (let i = 0; i < 300; i++) {
      gameState.stars.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        speed: Math.random() * 4 + 1,
        brightness: Math.random() * 0.9 + 0.1,
        size: Math.random() * 2 + 0.5,
        twinkle: Math.random() * Math.PI * 2
      });
    }

    // Initialize nebula clouds
    for (let i = 0; i < 8; i++) {
      gameState.nebula.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        size: Math.random() * 200 + 100,
        color: ['#ff00ff', '#00ffff', '#ff8800', '#8800ff'][Math.floor(Math.random() * 4)],
        alpha: Math.random() * 0.1 + 0.05,
        drift: Math.random() * 0.5 + 0.2
      });
    }

    // Event listeners
    const handleKeyDown = (e: KeyboardEvent) => {
      gameState.keys.add(e.key.toLowerCase());
      
      // Game restart functionality - works only when game is over
      if (gameState.gameOver && (e.key.toLowerCase() === 'r')) {
        e.preventDefault(); // Prevent any default browser behavior
        restartGame(gameState, canvas);
        return;
      }
      
      // Weapon menu handling
      if ((e.key.toLowerCase() === 'e' || e.key === 'Tab') && !gameState.gameOver && !gameState.gamePaused) {
        gameState.weaponMenuOpen = !gameState.weaponMenuOpen;
        if (gameState.weaponMenuOpen) {
          gameState.selectedWeaponIndex = gameState.player.currentWeapon;
        }
        e.preventDefault();
        return;
      }
      
      // Weapon menu navigation with arrow keys
      if (gameState.weaponMenuOpen) {
        if (e.key === 'ArrowUp') {
          gameState.selectedWeaponIndex = (gameState.selectedWeaponIndex - 1 + gameState.player.weapons.length) % gameState.player.weapons.length;
          e.preventDefault();
          return;
        } else if (e.key === 'ArrowDown') {
          gameState.selectedWeaponIndex = (gameState.selectedWeaponIndex + 1) % gameState.player.weapons.length;
          e.preventDefault();
          return;
        } else if (e.key === 'Enter') {
          gameState.player.currentWeapon = gameState.selectedWeaponIndex;
          gameState.weaponMenuOpen = false;
          toast.success(`🔫 Switched to: ${gameState.player.weapons[gameState.player.currentWeapon].name}`, {
            duration: 5000
          });
          e.preventDefault();
          return;
        }
      }
      
      // Add pause functionality - works only when game is not over
      if (!gameState.gameOver && (e.key.toLowerCase() === 'p' || e.key.toLowerCase() === 'escape')) {
        if (!gameState.weaponMenuOpen && !gameState.showHelpScreen) {  // Only pause if menus are not open
          e.preventDefault(); // Prevent any default browser behavior
          togglePause(gameState);
        } else {
          // Close menus if ESC is pressed
          gameState.weaponMenuOpen = false;
          gameState.showHelpScreen = false;
          e.preventDefault();
        }
      }
      
      // Help screen toggle with 'H' key
      if ((e.key.toLowerCase() === 'h') && !gameState.gameOver && !gameState.gamePaused && !gameState.weaponMenuOpen) {
        gameState.showHelpScreen = !gameState.showHelpScreen;
        e.preventDefault();
        return;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      gameState.keys.delete(e.key.toLowerCase());
    };

    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('resize', handleResize);

    // Game loop
    const gameLoop = (currentTime: number) => {
      if (!gameState.gameRunning) return;

      // For the first frame, use a static delta to avoid large jumps
      let deltaTime = 16; // ~60fps
      
      // For subsequent frames, calculate actual delta
      if (lastFrameTime !== 0) {
        deltaTime = currentTime - lastFrameTime;
      }
      
      // Cap delta time to prevent large jumps after tab switching or inactivity
      deltaTime = Math.min(deltaTime, 100);
      
      // Store current time for next frame
      lastFrameTime = currentTime;

      if (!gameState.gameOver && !gameState.gamePaused && !gameState.weaponMenuOpen && !gameState.showHelpScreen) {
        update(gameState, deltaTime, canvas);
      }
      render(ctx, gameState, canvas);

      animationIdRef.current = requestAnimationFrame(gameLoop);
    };

    let lastFrameTime = 0;
    gameLoop(performance.now());
    generateInitialContent(gameState);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
    };
  }, []);

  const restartGame = (gameState: GameState, canvas: HTMLCanvasElement) => {
    // Cancel any existing animation frame
    if (animationIdRef.current) {
      cancelAnimationFrame(animationIdRef.current);
      animationIdRef.current = undefined;
    }

    // Reset game state
    gameState.gameOver = false;
    gameState.gameOverTime = 0;
    gameState.gameRunning = true;
    gameState.gamePaused = false;
    gameState.player.health = gameState.player.maxHealth;
    gameState.player.energy = gameState.player.maxEnergy;  // Reset energy too
    gameState.player.x = canvas.width / 2;
    gameState.player.y = canvas.height - 100;
    gameState.player.score = 0;
    gameState.player.level = 1;
    gameState.player.weapons = [{ ...STARTER_WEAPON }];
    gameState.player.currentWeapon = 0;
    gameState.player.lastShotAt = 0;
    gameState.player.shield = 0;
    gameState.player.isInvincible = false;
    gameState.enemies = [];
    gameState.boss = null;
    gameState.projectiles = [];
    gameState.particles = [];
    gameState.powerUps = [];
    gameState.activePowerUps = [];
    gameState.weaponMenuOpen = false;
    gameState.selectedWeaponIndex = 0;
    gameState.showHelpScreen = false;
    gameState.gameStats = {
      enemiesKilled: 0,
      bossesDefeated: 0,
      powerUpsCollected: 0,
      shotsFired: 0,
      damageDealt: 0,
      gameStartTime: Date.now()
    };
    gameState.lastBossSpawn = Date.now();
    gameState.lastEnemySpawn = Date.now();
    gameState.lastPowerUpSpawn = Date.now();
    
    // Restart the animation loop
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Reuse the same game loop logic for consistency
      let restartLastFrameTime = 0;
      
      const gameLoop = (currentTime: number) => {
        if (!gameState.gameRunning) return;
        
        // For the first frame, use a static delta to avoid large jumps
        let deltaTime = 16; // ~60fps
        
        // For subsequent frames, calculate actual delta
        if (restartLastFrameTime !== 0) {
          deltaTime = currentTime - restartLastFrameTime;
        }
        
        // Cap delta time to prevent large jumps
        deltaTime = Math.min(deltaTime, 100);
        
        // Store current time for next frame
        restartLastFrameTime = currentTime;
        
        if (!gameState.gameOver && !gameState.gamePaused && !gameState.weaponMenuOpen && !gameState.showHelpScreen) {
          update(gameState, deltaTime, canvas);
        }
        render(ctx, gameState, canvas);
        
        // Set the next animation frame
        animationIdRef.current = requestAnimationFrame(gameLoop);
      };
      
      // Start the game loop
      gameLoop(performance.now());
    }
    
    generateInitialContent(gameState);

    toast.success('🚀 MISSION RESTARTED! Welcome back, Commander!', {
      position: 'top-center',
      duration: 5000,
    });
  };

  const togglePause = (gameState: GameState) => {
    // Only allow pausing when game is running and not over
    if (!gameState.gameOver) {
      gameState.gamePaused = !gameState.gamePaused;
      
      if (gameState.gamePaused) {
        // Reset screen shake when pausing
        gameState.screenShake = {
          intensity: 0,
          duration: 0,
          remaining: 0
        };
        
        toast.info(`⏸️ GAME PAUSED`, {
          position: 'top-center',
          duration: 5000,
        });
      } else {
        toast.info(`▶️ GAME RESUMED`, {
          position: 'top-center', 
          duration: 5000,
        });
      }
    }
  };

  const toggleWeaponMenu = () => {
    const gameState = gameStateRef.current;
    if (!gameState || gameState.gameOver || gameState.gamePaused) return;

    gameState.weaponMenuOpen = !gameState.weaponMenuOpen;
    if (gameState.weaponMenuOpen) {
      gameState.selectedWeaponIndex = gameState.player.currentWeapon;
    }

    setUiRefreshToken((token) => token + 1);
  };

  const openWeaponMenuFromPause = () => {
    const gameState = gameStateRef.current;
    if (!gameState || gameState.gameOver) return;

    gameState.gamePaused = false;
    gameState.weaponMenuOpen = true;
    gameState.selectedWeaponIndex = gameState.player.currentWeapon;
    setUiRefreshToken((token) => token + 1);
  };

  const closeWeaponMenu = () => {
    const gameState = gameStateRef.current;
    if (!gameState) return;

    gameState.weaponMenuOpen = false;
    setUiRefreshToken((token) => token + 1);
  };

  const quickSwitchWeapon = () => {
    const gameState = gameStateRef.current;
    if (!gameState || gameState.gameOver || gameState.player.weapons.length <= 1) return;

    gameState.player.currentWeapon = (gameState.player.currentWeapon + 1) % gameState.player.weapons.length;
    gameState.selectedWeaponIndex = gameState.player.currentWeapon;

    toast.success(`🔄 Switched to: ${gameState.player.weapons[gameState.player.currentWeapon].name}`, {
      duration: 5000
    });

    setUiRefreshToken((token) => token + 1);
  };

  const selectWeaponFromInventory = (index: number) => {
    const gameState = gameStateRef.current;
    if (!gameState || !gameState.player.weapons[index]) return;

    gameState.player.currentWeapon = index;
    gameState.selectedWeaponIndex = index;
    gameState.weaponMenuOpen = false;

    toast.success(`🔫 Switched to: ${gameState.player.weapons[index].name}`, {
      duration: 5000
    });

    setUiRefreshToken((token) => token + 1);
  };

  const handlePauseButton = () => {
    const gameState = gameStateRef.current;
    if (!gameState || gameState.gameOver) return;

    togglePause(gameState);
    setUiRefreshToken((token) => token + 1);
  };

  const handleRestartButton = () => {
    const gameState = gameStateRef.current;
    const canvas = canvasRef.current;
    if (!gameState || !canvas) return;

    restartGame(gameState, canvas);
    setUiRefreshToken((token) => token + 1);
  };

  const startContinuousFire = () => {
    isTouchFiring.current = true;
  };

  const stopContinuousFire = () => {
    isTouchFiring.current = false;
  };

  const drawPauseOverlay = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, gameState: GameState) => {
    // Semi-transparent overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    const isMobile = canvas.width <= 768;
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const panelWidth = Math.min(600, canvas.width - 40);
    const panelHeight = canvas.height - 100;
    const panelX = (canvas.width - panelWidth) / 2;
    const panelY = 50;
    
    // Main pause panel background
    ctx.fillStyle = 'rgba(20, 20, 40, 0.95)';
    ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
    
    // Panel border with glow
    ctx.strokeStyle = '#4ecdc4';
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX, panelY, panelWidth, panelHeight);
    ctx.strokeStyle = 'rgba(78, 205, 196, 0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(panelX - 2, panelY - 2, panelWidth + 4, panelHeight + 4);
    
    let currentY = panelY + 30;
    
    // Pause title
    ctx.fillStyle = '#4ecdc4';
    ctx.font = `bold ${isMobile ? 32 : 40}px Arial`;
    ctx.textAlign = 'center';
    ctx.shadowColor = '#4ecdc4';
    ctx.shadowBlur = 15;
    ctx.fillText('⏸️  GAME PAUSED', centerX, currentY);
    ctx.shadowBlur = 0;
    currentY += 50;
    
    // Player stats section
    ctx.fillStyle = '#ffd700';
    ctx.font = `bold ${isMobile ? 16 : 18}px Arial`;
    ctx.textAlign = 'left';
    ctx.fillText('📊 MISSION STATS', panelX + 20, currentY);
    currentY += 28;
    
    // Stats items
    ctx.fillStyle = '#ffffff';
    ctx.font = `${isMobile ? 13 : 14}px Arial`;
    const statsX = panelX + 30;
    const statLineHeight = 20;
    
    // Score
    ctx.fillText(`Score: ${gameState.player.score.toLocaleString()}`, statsX, currentY);
    currentY += statLineHeight;
    
    // Level
    ctx.fillText(`Level: ${gameState.player.level}`, statsX, currentY);
    currentY += statLineHeight;
    
    // Health with color coding
    const healthPercent = (gameState.player.health / gameState.player.maxHealth) * 100;
    const healthColor = healthPercent > 60 ? '#00ff00' : healthPercent > 30 ? '#ffaa00' : '#ff0000';
    ctx.fillStyle = healthColor;
    ctx.fillText(`❤️ Health: ${Math.floor(gameState.player.health)}/${gameState.player.maxHealth}`, statsX, currentY);
    currentY += statLineHeight;
    
    // Shield
    ctx.fillStyle = gameState.player.shield > 0 ? '#00ddff' : '#666666';
    ctx.fillText(`🛡️ Shield: ${Math.floor(gameState.player.shield)}`, statsX, currentY);
    currentY += statLineHeight;
    
    // Energy
    ctx.fillStyle = '#00ff00';
    ctx.fillText(`⚡ Energy: ${Math.floor(gameState.player.energy)}/${gameState.player.maxEnergy}`, statsX, currentY);
    currentY += statLineHeight + 10;
    
    // Current weapon
    ctx.fillStyle = '#ffaa00';
    ctx.font = `bold ${isMobile ? 13 : 14}px Arial`;
    ctx.fillText('🔫 ACTIVE WEAPON', statsX, currentY);
    currentY += 18;
    
    ctx.fillStyle = '#ffffff';
    const currentWeapon = gameState.player.weapons[gameState.player.currentWeapon];
    if (currentWeapon) {
      ctx.font = `${isMobile ? 12 : 13}px Arial`;
      ctx.fillText(`${currentWeapon.name}`, statsX + 10, currentY);
      currentY += 16;
      ctx.fillText(`Damage: ${currentWeapon.damage.toFixed(1)} | RateOfFire: ${(1000/currentWeapon.fireRate).toFixed(1)}/s`, statsX + 10, currentY);
      currentY += 18;
    }
    
    // Active power-ups section
    if (gameState.activePowerUps.length > 0) {
      ctx.fillStyle = '#ff00ff';
      ctx.font = `bold ${isMobile ? 13 : 14}px Arial`;
      ctx.fillText('🌟 ACTIVE POWER-UPS', statsX, currentY);
      currentY += 18;
      
      gameState.activePowerUps.forEach(powerUp => {
        const timeRemaining = powerUp.remainingTime! / 1000;
        ctx.fillStyle = '#ffffff';
        ctx.font = `${isMobile ? 11 : 12}px Arial`;
        ctx.fillText(`${powerUp.icon} ${powerUp.name} (${timeRemaining.toFixed(1)}s)`, statsX + 10, currentY);
        currentY += 16;
      });
      currentY += 5;
    }
    
    // Controls section
    ctx.fillStyle = '#00ffff';
    ctx.font = `bold ${isMobile ? 13 : 14}px Arial`;
    ctx.fillText('⌨️ CONTROLS', statsX, currentY);
    currentY += 18;
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = `${isMobile ? 11 : 12}px Arial`;
    const controls = [
      'WASD / Arrows: Move ship',
      'SPACE: Fire weapons',
      'Q: Switch weapons',
      'P / ESC: Pause/Resume',
      'R: Restart (when game over)',
      'W: Open weapon menu (coming soon)'
    ];
    
    controls.forEach(control => {
      ctx.fillText(control, statsX + 10, currentY);
      currentY += 16;
    });
    
    currentY += 10;
    
    // Resume/Restart buttons indicators
    ctx.fillStyle = '#00ff00';
    ctx.font = `bold ${isMobile ? 14 : 16}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('Press P or ESC to RESUME', centerX, currentY);
    currentY += 30;
    
    if (gameState.gameOver) {
      ctx.fillStyle = '#ff6600';
      ctx.fillText('Press R to RESTART', centerX, currentY);
    }
  };

  const drawWeaponSelectionPanel = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, gameState: GameState) => {
    // Semi-transparent overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    const isMobile = canvas.width <= 768;
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const panelWidth = Math.min(700, canvas.width - 40);
    const panelHeight = canvas.height - 80;
    const panelX = (canvas.width - panelWidth) / 2;
    const panelY = 40;
    
    // Main weapon panel background
    ctx.fillStyle = 'rgba(20, 30, 50, 0.95)';
    ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
    
    // Panel border with glow
    ctx.strokeStyle = '#ffaa00';
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX, panelY, panelWidth, panelHeight);
    ctx.strokeStyle = 'rgba(255, 170, 0, 0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(panelX - 2, panelY - 2, panelWidth + 4, panelHeight + 4);
    
    let currentY = panelY + 30;
    
    // Title
    ctx.fillStyle = '#ffaa00';
    ctx.font = `bold ${isMobile ? 32 : 40}px Arial`;
    ctx.textAlign = 'center';
    ctx.shadowColor = '#ffaa00';
    ctx.shadowBlur = 15;
    ctx.fillText('🔫 WEAPON ARSENAL', centerX, currentY);
    ctx.shadowBlur = 0;
    currentY += 50;
    
    const weapons = gameState.player.weapons;
    const weaponPanelHeight = (panelHeight - 120) / Math.max(weapons.length, 1);
    
    weapons.forEach((weapon, index) => {
      const isSelected = index === gameState.selectedWeaponIndex;
      const isActive = index === gameState.player.currentWeapon;
      
      // Background for selected weapon
      if (isSelected) {
        ctx.fillStyle = 'rgba(255, 170, 0, 0.2)';
        ctx.fillRect(panelX + 10, currentY - 20, panelWidth - 20, Math.min(80, weaponPanelHeight));
        ctx.strokeStyle = '#ffaa00';
        ctx.lineWidth = 2;
        ctx.strokeRect(panelX + 10, currentY - 20, panelWidth - 20, Math.min(80, weaponPanelHeight));
      }
      
      // Weapon name
      ctx.fillStyle = isActive ? '#00ff00' : isSelected ? '#ffff00' : '#ffffff';
      ctx.font = `bold ${isMobile ? 14 : 16}px Arial`;
      ctx.textAlign = 'left';
      const iconPrefix = isActive ? '✓ ' : '  ';
      ctx.fillText(`${iconPrefix}${weapon.name}${isActive ? ' (ACTIVE)' : ''}`, panelX + 30, currentY);
      currentY += 20;
      
      // Weapon stats
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.font = `${isMobile ? 11 : 12}px Arial`;
      ctx.fillText(`Damage: ${weapon.damage.toFixed(1)} | Fire Rate: ${(1000/weapon.fireRate).toFixed(1)}/s | Energy: ${weapon.energyCost}`, panelX + 50, currentY);
      currentY += 18;
      
      // Rarity and special effect
      const rarityColor = weapon.rarity === 'legendary' ? '#ffaa00' : weapon.rarity === 'epic' ? '#ff00ff' : weapon.rarity === 'rare' ? '#00ffff' : '#ffffff';
      ctx.fillStyle = rarityColor;
      ctx.font = `${isMobile ? 10 : 11}px Arial`;
      ctx.fillText(`⭐ ${weapon.rarity.toUpperCase()} - ${weapon.specialEffect}`, panelX + 50, currentY);
      currentY += 25;
    });
    
    currentY = panelY + panelHeight - 60;
    
    // Instructions
    ctx.fillStyle = '#00ff00';
    ctx.font = `bold ${isMobile ? 13 : 14}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('↑/↓ Arrow Keys to Select | ENTER to Confirm | ESC to Cancel', centerX, currentY);
    currentY += 25;
    ctx.fillStyle = '#ffaa00';
    ctx.fillText('Or Press Q to Quick-Switch to Next Weapon', centerX, currentY);
  };

  const drawHelpScreen = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => {
    // Semi-transparent overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    const isMobile = canvas.width <= 768;
    const centerX = canvas.width / 2;
    const panelWidth = Math.min(800, canvas.width - 40);
    const panelHeight = canvas.height - 60;
    const panelX = (canvas.width - panelWidth) / 2;
    const panelY = 30;
    
    // Main help panel background
    ctx.fillStyle = 'rgba(10, 20, 40, 0.95)';
    ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
    
    // Panel border
    ctx.strokeStyle = '#00ff00';
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX, panelY, panelWidth, panelHeight);
    
    let currentY = panelY + 25;
    
    // Title
    ctx.fillStyle = '#00ff00';
    ctx.font = `bold ${isMobile ? 24 : 32}px Arial`;
    ctx.textAlign = 'center';
    ctx.shadowColor = '#00ff00';
    ctx.shadowBlur = 15;
    ctx.fillText('❓ GAME HELP & ASSETS', centerX, currentY);
    ctx.shadowBlur = 0;
    currentY += 40;
    
    // Get assets documentation from AIService
    const assetsDoc = AIService.getAssetsDocumentation();
    const lines = assetsDoc.split('\n');
    
    // Display documentation with scrolling
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = `${isMobile ? 10 : 11}px monospace`;
    ctx.textAlign = 'left';
    
    const maxLinesVisible = Math.floor((panelHeight - 100) / 14);
    const scrollOffset = 0; // Could implement scrolling later
    
    for (let i = scrollOffset; i < Math.min(lines.length, scrollOffset + maxLinesVisible); i++) {
      const line = lines[i];
      
      // Color code based on content
      if (line.includes('COMMON')) {
        ctx.fillStyle = '#ffffff';
      } else if (line.includes('RARE')) {
        ctx.fillStyle = '#00ffff';
      } else if (line.includes('EPIC')) {
        ctx.fillStyle = '#ff00ff';
      } else if (line.includes('LEGENDARY')) {
        ctx.fillStyle = '#ffaa00';
      } else if (line.includes('•')) {
        ctx.fillStyle = '#cccccc';
      } else {
        ctx.fillStyle = '#ffffff';
      }
      
      ctx.fillText(line, panelX + 20, currentY);
      currentY += 14;
    }
    
    // Close instructions
    currentY = panelY + panelHeight - 30;
    ctx.fillStyle = '#00ff00';
    ctx.font = `bold ${isMobile ? 11 : 12}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('Press H or ESC to close | Press SPACE to see more', centerX, currentY);
  };

  const generateInitialContent = async (gameState: GameState) => {
    try {
      setTimeout(async () => {
        const newWeapon = await AIService.generateWeapon(gameState.player.level, []);
        gameState.player.weapons.push(newWeapon);
        toast.success(`🎉 NEW WEAPON: ${newWeapon.name}!`, {
          position: 'top-center',
          duration: 5000,
          style: {
            background: 'rgba(0, 0, 0, 0.9)',
            border: '2px solid #00ffaa',
            color: '#00ffaa',
            fontSize: '16px',
            fontWeight: 'bold'
          }
        });
      }, 3000);

      const environment = await AIService.generateEnvironment({ level: 1, score: 0 });
      toast.info(`🌌 MISSION: ${environment.storyElements[0]}`, {
        position: 'top-center',
        duration: 5000,
        style: {
          background: 'rgba(0, 0, 0, 0.9)',
          border: '2px solid #4ecdc4',
          color: '#4ecdc4',
          fontSize: '14px'
        }
      });
    } catch (error) {
      console.log('AI content generation will use fallbacks');
    }
  };

  const update = (gameState: GameState, deltaTime: number, canvas: HTMLCanvasElement) => {
    // Update screen shake
    if (gameState.screenShake.remaining > 0) {
      gameState.screenShake.remaining -= deltaTime;
      if (gameState.screenShake.remaining <= 0) {
        gameState.screenShake.intensity = 0;
      }
    }

    updatePlayer(gameState, deltaTime);
    updateEnemies(gameState, deltaTime);
    updateBoss(gameState, deltaTime);
    updateProjectiles(gameState, deltaTime);
    updateParticles(gameState, deltaTime);
    updatePowerUps(gameState, deltaTime);
    updateActivePowerUps(gameState, deltaTime);
    updateBackground(gameState, canvas, deltaTime);
    spawnEnemies(gameState, deltaTime);
    spawnPowerUps(gameState, deltaTime);
    checkBossSpawn(gameState);
    checkCollisions(gameState);
    updateUI(gameState);
  };

  const updatePlayer = (gameState: GameState, deltaTime: number) => {
    const { player, keys } = gameState;
    
    if (player.isInvincible && Date.now() > player.invincibilityEnd) {
      player.isInvincible = false;
    }
    
    const speedMultiplier = getActivePowerUpMultiplier(gameState, 'speed_boost');
    const currentSpeed = player.speed * speedMultiplier;
    
    let isMoving = false;
    
    if (keys.has('a') || keys.has('arrowleft')) {
      player.x = Math.max(30, player.x - currentSpeed);
      isMoving = true;
    }
    if (keys.has('d') || keys.has('arrowright')) {
      player.x = Math.min(canvasRef.current!.width - 30, player.x + currentSpeed);
      isMoving = true;
    }
    if (keys.has('w') || keys.has('arrowup')) {
      player.y = Math.max(30, player.y - currentSpeed);
      isMoving = true;
    }
    if (keys.has('s') || keys.has('arrowdown')) {
      player.y = Math.min(canvasRef.current!.height - 30, player.y + currentSpeed);
      isMoving = true;
    }
    
    // Update thruster effect
    if (isMoving) {
      player.thrusterEffect = Math.min(1, player.thrusterEffect + deltaTime * 0.005);
      createThrusterParticles(gameState, player.x, player.y + 20);
    } else {
      player.thrusterEffect = Math.max(0, player.thrusterEffect - deltaTime * 0.003);
    }
    
    if (keys.has(' ') || isTouchFiring.current) {
      shoot(gameState);
    }
    
    if (keys.has('q') && player.weapons.length > 1) {
      player.currentWeapon = (player.currentWeapon + 1) % player.weapons.length;
      keys.delete('q');
      toast.success(`🔄 Switched to: ${player.weapons[player.currentWeapon].name}`, {
        duration: 5000
      });
    }
    
    player.energy = Math.min(player.maxEnergy, player.energy + deltaTime * 0.03);
  };

  const updateEnemies = (gameState: GameState, deltaTime: number) => {
    gameState.enemies.forEach((enemy, index) => {
      enemy.y += enemy.speed;
      
      // Make enemies rotate to face player
      const dx = gameState.player.x - enemy.x;
      const dy = gameState.player.y - enemy.y;
      enemy.rotation = Math.atan2(dy, dx) + Math.PI / 2;
      
      if (enemy.y > canvasRef.current!.height + 50) {
        gameState.enemies.splice(index, 1);
        return;
      }
      
      if (Date.now() - enemy.lastShot > 1200 + Math.random() * 800) {
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        const projectile = {
          x: enemy.x,
          y: enemy.y + 25,
          dx: (dx / distance) * 4,
          dy: (dy / distance) * 4,
          damage: 20,
          owner: 'enemy' as const,
          color: '#ff3333',
          trail: [] as Array<{x: number, y: number, alpha: number}>,
          glowSize: 8
        };
        
        gameState.projectiles.push(projectile);
        enemy.lastShot = Date.now();
      }
    });
  };

  const updateBoss = (gameState: GameState, deltaTime: number) => {
    if (!gameState.boss || !gameState.boss.active) return;
    
    const boss = gameState.boss;
    const canvas = canvasRef.current!;
    const time = Date.now() * 0.001;
    
    boss.rotation += 0.01;
    boss.thrusterEffect = Math.sin(time * 3) * 0.5 + 0.5;
    
    const movementPattern = MOVEMENT_PATTERNS[boss.movementPattern];
    if (movementPattern) {
      const newPos = movementPattern.calculate(time, canvas.width, boss, gameState.player);
      boss.x = Math.max(60, Math.min(canvas.width - 60, newPos.x));
      boss.y = Math.max(60, Math.min(250, newPos.y));
    }
    
    if (Date.now() - boss.lastAttack > boss.attackFrequency) {
      const attackPattern = boss.attackPatterns[Math.floor(Math.random() * boss.attackPatterns.length)];
      
      if (attackPattern) {
        executeAttackPattern(attackPattern, boss, gameState.player, gameState.projectiles);
        createScreenShake(gameState, 5, 200);
      }
      
      boss.lastAttack = Date.now();
    }
  };

  const updateProjectiles = (gameState: GameState, deltaTime: number) => {
    gameState.projectiles.forEach((projectile, index) => {
      // Ensure trail array exists and is properly initialized
      if (!projectile.trail) {
        projectile.trail = [];
      }
      
      // Update trail
      projectile.trail.unshift({
        x: projectile.x,
        y: projectile.y,
        alpha: 1.0
      });
      
      if (projectile.trail.length > 8) {
        projectile.trail.pop();
      }
      
      projectile.trail.forEach((point, i) => {
        point.alpha = 1.0 - (i / projectile.trail.length);
      });
      
      projectile.x += projectile.dx;
      projectile.y += projectile.dy;
      projectile.glowSize = 6 + Math.sin(Date.now() * 0.01) * 2;
      
      if (projectile.x < -50 || projectile.x > canvasRef.current!.width + 50 ||
          projectile.y < -50 || projectile.y > canvasRef.current!.height + 50) {
        gameState.projectiles.splice(index, 1);
      }
    });
  };

  const updateParticles = (gameState: GameState, deltaTime: number) => {
    gameState.particles.forEach((particle, index) => {
      particle.x += particle.dx;
      particle.y += particle.dy;
      particle.life -= deltaTime * 0.001;
      
      if (particle.type === 'thruster') {
        particle.size *= 0.95;
        particle.dy += 0.1; // Gravity effect
      } else if (particle.type === 'explosion') {
        particle.size *= 0.98;
        particle.dx *= 0.95;
        particle.dy *= 0.95;
      }
      
      if (particle.life <= 0 || particle.size < 0.5) {
        gameState.particles.splice(index, 1);
      }
    });
  };

  const updateBackground = (gameState: GameState, canvas: HTMLCanvasElement, deltaTime: number) => {
    gameState.backgroundOffset += deltaTime * 0.05;
    
    // Update stars with parallax and twinkling
    gameState.stars.forEach(star => {
      star.y += star.speed;
      star.twinkle += deltaTime * 0.005;
      
      if (star.y > canvas.height + 10) {
        star.y = -10;
        star.x = Math.random() * canvas.width;
      }
    });
    
    // Update nebula drift
    gameState.nebula.forEach(cloud => {
      cloud.y += cloud.drift;
      cloud.x += Math.sin(Date.now() * 0.0005) * 0.2;
      
      if (cloud.y > canvas.height + cloud.size) {
        cloud.y = -cloud.size;
        cloud.x = Math.random() * canvas.width;
      }
    });
  };

  const spawnEnemies = (gameState: GameState, deltaTime: number) => {
    if (!gameState.boss?.active && Date.now() - gameState.lastEnemySpawn > 1800) {
      gameState.enemies.push({
        x: Math.random() * (canvasRef.current!.width - 100) + 50,
        y: -40,
        health: 60,
        speed: 2.5 + Math.random() * 2,
        type: 'interceptor',
        lastShot: Date.now(),
        rotation: 0
      });
      gameState.lastEnemySpawn = Date.now();
    }
  };

  const spawnPowerUps = (gameState: GameState, deltaTime: number) => {
    if (Date.now() - gameState.lastPowerUpSpawn > 15000 + Math.random() * 10000) {
      const powerUp = getRandomPowerUp();
      gameState.powerUps.push({
        x: Math.random() * (canvasRef.current!.width - 100) + 50,
        y: -40,
        powerUp: powerUp,
        collected: false,
        pulsePhase: 0,
        floatOffset: 0
      });
      gameState.lastPowerUpSpawn = Date.now();
      
      toast.info(`🎁 POWER-UP INCOMING: ${powerUp.name}!`, {
        duration: 5000,
      });
    }
  };

  const checkBossSpawn = (gameState: GameState) => {
    // Only spawn boss if no current boss exists and enough time has passed since last boss was defeated
    if (!gameState.boss && gameState.player.score > 800 && 
        Date.now() - gameState.lastBossSpawn > 45000) {
      generateBoss(gameState);
    }
  };

  const generateBoss = async (gameState: GameState) => {
    try {
      console.log('🔥 SUMMONING BOSS...');
      const bossData = await AIService.generateBoss({
        level: gameState.player.level,
        score: gameState.player.score,
        currentWeapon: gameState.player.weapons[gameState.player.currentWeapon].name,
        playerWeaknesses: gameState.player.health < 50 ? ['low_health'] : [],
        timeInLevel: Date.now() - gameState.lastBossSpawn
      }, gameState.player.level);
      
      gameState.boss = {
        ...bossData,
        x: canvasRef.current!.width / 2,
        y: 120,
        currentHealth: bossData.health,
        lastAttack: Date.now(),
        phase: 1,
        active: true,
        rotation: 0,
        thrusterEffect: 0
      };
      
      createScreenShake(gameState, 15, 1000);
      toast.warning(`⚠️ BOSS INCOMING: ${bossData.name}!`, {
        position: 'top-center',
        duration: 5000,
        style: {
          background: 'rgba(139, 0, 0, 0.95)',
          border: '3px solid #ff0000',
          color: '#ffffff',
          fontSize: '18px',
          fontWeight: 'bold',
          textAlign: 'center'
        }
      });
      gameState.lastBossSpawn = Date.now();
    } catch (error) {
      console.error('Boss generation failed:', error);
    }
  };

  const collectPowerUp = (gameState: GameState, powerUp: PowerUp) => {
    const player = gameState.player;
    
    if (powerUp.type === 'permanent') {
      switch (powerUp.effect.type) {
        case 'health_restore':
          player.health = Math.min(player.maxHealth, player.health + powerUp.effect.value);
          break;
        case 'energy_boost':
          player.energy = Math.min(player.maxEnergy, player.energy + powerUp.effect.value);
          break;
      }
    } else {
      const activePowerUp: ActivePowerUp = {
        ...powerUp,
        activatedAt: Date.now(),
        remainingTime: powerUp.duration
      };
      
      gameState.activePowerUps = gameState.activePowerUps.filter(p => p.id !== powerUp.id);
      gameState.activePowerUps.push(activePowerUp);
      
      switch (powerUp.effect.type) {
        case 'shield':
          player.shield = powerUp.effect.value;
          break;
        case 'invincibility':
          player.isInvincible = true;
          player.invincibilityEnd = Date.now() + powerUp.duration!;
          break;
        case 'shield_regen':
          // Shield regen applied via updateActivePowerUps
          break;
        case 'armor_plating':
          // Damage reduction applied in collision detection
          break;
      }
    }
    
    toast.success(`🥳 ${powerUp.icon} ${powerUp.name.toUpperCase()} ACTIVATED! 
    ⚡ ${powerUp.description}`, {
      duration: 5000,
    });
    
    createPowerUpCollectionEffect(gameState, gameState.player.x, gameState.player.y, powerUp.color);
  };

  const getActivePowerUpMultiplier = (gameState: GameState, effectType: string): number => {
    const activePowerUp = gameState.activePowerUps.find(p => p.effect.type === effectType);
    return activePowerUp ? activePowerUp.effect.value : 1.0;
  };

  const hasActivePowerUp = (gameState: GameState, effectType: string): boolean => {
    return gameState.activePowerUps.some(p => p.effect.type === effectType);
  };

  const updatePowerUps = (gameState: GameState, deltaTime: number) => {
    gameState.powerUps.forEach((powerUpItem, index) => {
      powerUpItem.y += 1.5;
      powerUpItem.pulsePhase += deltaTime * 0.005;
      powerUpItem.floatOffset = Math.sin(powerUpItem.pulsePhase) * 3;
      
      if (powerUpItem.y > canvasRef.current!.height + 50) {
        gameState.powerUps.splice(index, 1);
        return;
      }
      
      const dx = powerUpItem.x - gameState.player.x;
      const dy = powerUpItem.y - gameState.player.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      // Mobile: Slightly larger collection radius for better UX
      const collectionRadius = canvasRef.current!.width <= 768 ? 50 : 35;
      
      if (distance < collectionRadius && !powerUpItem.collected) {
        collectPowerUp(gameState, powerUpItem.powerUp);
        gameState.powerUps.splice(index, 1);
      }
    });
  };

  const updateActivePowerUps = (gameState: GameState, deltaTime: number) => {
    gameState.activePowerUps.forEach((activePowerUp, index) => {
      if (activePowerUp.type === 'temporary') {
        const elapsed = Date.now() - activePowerUp.activatedAt;
        if (elapsed >= activePowerUp.duration!) {
          gameState.activePowerUps.splice(index, 1);
          toast.info(`⏰ ${activePowerUp.name} effect expired`, {
            duration: 5000
          });
          
          // Remove effects when power-up expires
          if (activePowerUp.effect.type === 'shield') {
            gameState.player.shield = 0;
          } else if (activePowerUp.effect.type === 'invincibility') {
            gameState.player.isInvincible = false;
          }
        } else {
          activePowerUp.remainingTime = activePowerUp.duration! - elapsed;
          
          // Apply continuous effects
          if (activePowerUp.effect.type === 'shield_regen') {
            // Heal 5 HP per second (deltaTime is in milliseconds)
            const healAmount = (activePowerUp.effect.value / 1000) * deltaTime;
            gameState.player.health = Math.min(gameState.player.maxHealth, gameState.player.health + healAmount);
          }
        }
      }
    });
  };

  const createScreenShake = (gameState: GameState, intensity: number, duration: number) => {
    // Only apply screen shake if the game is active (not paused and not over)
    if (!gameState.gamePaused && !gameState.gameOver) {
      gameState.screenShake = {
        intensity,
        duration,
        remaining: duration
      };
    } else {
      // Reset screen shake if game is paused or over
      gameState.screenShake = {
        intensity: 0,
        duration: 0,
        remaining: 0
      };
    }
  };

  const createThrusterParticles = (gameState: GameState, x: number, y: number) => {
    for (let i = 0; i < 3; i++) {
      gameState.particles.push({
        x: x + (Math.random() - 0.5) * 15,
        y: y + 5,
        dx: (Math.random() - 0.5) * 2,
        dy: Math.random() * 3 + 2,
        life: 0.8,
        color: ['#00aaff', '#0088cc', '#ffffff'][Math.floor(Math.random() * 3)],
        size: Math.random() * 4 + 2,
        type: 'thruster'
      });
    }
  };

  const createPowerUpCollectionEffect = (gameState: GameState, x: number, y: number, color: string) => {
    for (let i = 0; i < 25; i++) {
      gameState.particles.push({
        x: x,
        y: y,
        dx: (Math.random() - 0.5) * 10,
        dy: (Math.random() - 0.5) * 10,
        life: 1.5,
        color: color,
        size: Math.random() * 6 + 3,
        type: 'explosion'
      });
    }
    createScreenShake(gameState, 8, 300);
  };

  const shoot = (gameState: GameState) => {
    const weapon = gameState.player.weapons[gameState.player.currentWeapon];
    const damageMultiplier = getActivePowerUpMultiplier(gameState, 'damage_boost');
    const rapidFire = hasActivePowerUp(gameState, 'rapid_fire');
    const multiShot = hasActivePowerUp(gameState, 'multi_shot');
    const infiniteAmmo = hasActivePowerUp(gameState, 'ammo_infinite');
    const multiShotCount = gameState.activePowerUps.find(p => p.effect.type === 'multi_shot')?.effect.value || 1;

    const now = Date.now();
    const fireDelay = rapidFire ? weapon.fireRate * 0.45 : weapon.fireRate;
    const energyCost = infiniteAmmo ? 0 : rapidFire ? weapon.energyCost * 0.3 : weapon.energyCost;

    if (now - gameState.player.lastShotAt < fireDelay) {
      return;
    }

    if (gameState.player.energy >= energyCost) {
      const damage = weapon.damage * damageMultiplier;
      const projectileColor = weapon.rarity === 'legendary' ? '#ffd700' : 
                             weapon.rarity === 'epic' ? '#ff6b6b' : 
                             weapon.rarity === 'rare' ? '#4ecdc4' : '#00aaff';
      
      gameState.player.lastShotAt = now;
      gameState.gameStats.shotsFired++;
      
      if (multiShot) {
        for (let i = 0; i < multiShotCount; i++) {
          const angle = (i - Math.floor(multiShotCount / 2)) * 0.4;
          const projectile = {
            x: gameState.player.x,
            y: gameState.player.y - 25,
            dx: Math.sin(angle) * 3,
            dy: -10,
            damage: damage,
            owner: 'player' as const,
            color: projectileColor,
            trail: [] as Array<{x: number, y: number, alpha: number}>,
            glowSize: 10
          };
          gameState.projectiles.push(projectile);
        }
      } else {
        const projectile = {
          x: gameState.player.x,
          y: gameState.player.y - 25,
          dx: 0,
          dy: -10,
          damage: damage,
          owner: 'player' as const,
          color: projectileColor,
          trail: [] as Array<{x: number, y: number, alpha: number}>,
          glowSize: 10
        };
        gameState.projectiles.push(projectile);
      }
      
      gameState.player.energy -= energyCost;
      
      // Enhanced muzzle flash
      const particleCount = multiShot ? 15 : 8;
      for (let i = 0; i < particleCount; i++) {
        gameState.particles.push({
          x: gameState.player.x + (Math.random() - 0.5) * 12,
          y: gameState.player.y - 20,
          dx: (Math.random() - 0.5) * 6,
          dy: -Math.random() * 4,
          life: 0.4,
          color: '#ffffff',
          size: Math.random() * 4 + 2,
          type: 'spark'
        });
      }
    }
  };

  const checkCollisions = (gameState: GameState) => {
    // Player projectiles vs enemies
    gameState.projectiles.forEach((projectile, pIndex) => {
      if (projectile.owner !== 'player') return;
      
      gameState.enemies.forEach((enemy, eIndex) => {
        const dx = projectile.x - enemy.x;
        const dy = projectile.y - enemy.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Mobile: Slightly larger collision radius
        const collisionRadius = canvasRef.current!.width <= 768 ? 32 : 28;
        
        if (distance < collisionRadius) {
          enemy.health -= projectile.damage;
          gameState.gameStats.damageDealt += projectile.damage;
          gameState.projectiles.splice(pIndex, 1);
          
          createExplosion(gameState, enemy.x, enemy.y, '#ff6b6b', 'medium');
          createScreenShake(gameState, 3, 150);
          
          if (enemy.health <= 0) {
            gameState.enemies.splice(eIndex, 1);
            gameState.player.score += 150;
            gameState.gameStats.enemiesKilled++;
            
            createExplosion(gameState, enemy.x, enemy.y, '#ffaa00', 'large');
            createScreenShake(gameState, 6, 250);
            
            if (Math.random() < 0.15) {
              const powerUp = getRandomPowerUp();
              gameState.powerUps.push({
                x: enemy.x,
                y: enemy.y,
                powerUp: powerUp,
                collected: false,
                pulsePhase: 0,
                floatOffset: 0
              });
            }
          }
        }
      });
      
      // Player projectiles vs boss
      if (gameState.boss?.active) {
        const dx = projectile.x - gameState.boss.x;
        const dy = projectile.y - gameState.boss.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Mobile: Slightly larger collision radius
        const bossCollisionRadius = canvasRef.current!.width <= 768 ? 60 : 55;
        
        if (distance < bossCollisionRadius) {
          gameState.boss.currentHealth -= projectile.damage;
          gameState.gameStats.damageDealt += projectile.damage;
          gameState.projectiles.splice(pIndex, 1);
          
          createExplosion(gameState, gameState.boss.x, gameState.boss.y, '#ff00ff', 'large');
          createScreenShake(gameState, 8, 200);
          
          if (gameState.boss.currentHealth <= 0) {
            gameState.player.score += 2000;
            gameState.gameStats.bossesDefeated++;
            gameState.boss.active = false;
            gameState.boss = null;
            gameState.lastBossSpawn = Date.now(); // Reset boss spawn timer
            
            toast.success(`🏆 BOSS DEFEATED! +2000 POINTS!`, {
              position: 'top-center',
              duration: 5000,
              style: {
                background: 'rgba(255, 215, 0, 0.95)',
                border: '3px solid #ffd700',
                color: '#000000',
                fontSize: '20px',
                fontWeight: 'bold'
              }
            });
            
            generateNewWeapon(gameState);
            
            // Guaranteed legendary power-up from boss
            const powerUp = getRandomPowerUp();
            gameState.powerUps.push({
              x: gameState.player.x,
              y: gameState.player.y - 60,
              powerUp: powerUp,
              collected: false,
              pulsePhase: 0,
              floatOffset: 0
            });
            
            createExplosion(gameState, gameState.player.x, gameState.player.y - 60, '#ffd700', 'massive');
            createScreenShake(gameState, 20, 800);
          }
        }
      }
    });
    
    // Enemy projectiles vs player
    gameState.projectiles.forEach((projectile, pIndex) => {
      if (projectile.owner !== 'enemy') return;
      
      const dx = projectile.x - gameState.player.x;
      const dy = projectile.y - gameState.player.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      // Mobile: Slightly larger player collision radius (more forgiving)
      const playerCollisionRadius = canvasRef.current!.width <= 768 ? 28 : 22;
      
      if (distance < playerCollisionRadius) {
        if (!gameState.player.isInvincible) {
          let damage = projectile.damage;
          
          if (gameState.player.shield > 0) {
            const shieldDamage = Math.min(damage, gameState.player.shield);
            gameState.player.shield -= shieldDamage;
            damage -= shieldDamage;
            
            if (gameState.player.shield <= 0) {
              // Remove shield power-up when shield is depleted
              gameState.activePowerUps = gameState.activePowerUps.filter(p => p.effect.type !== 'shield');
              toast.info('🛡️ SHIELD DEPLETED!', {
                duration: 5000
              });
            }
          }
          
          if (damage > 0) {
            gameState.player.health -= damage;
            createScreenShake(gameState, 10, 300);
          }
        }
        
        gameState.projectiles.splice(pIndex, 1);
        createExplosion(gameState, gameState.player.x, gameState.player.y, '#ff4444', 'medium');
        
        if (gameState.player.health <= 0) {
          gameState.gameOver = true;
          gameState.gameOverTime = Date.now();  // Freeze the timestamp at game over
          // Reset screen shake when game is over
          gameState.screenShake = {
            intensity: 0,
            duration: 0,
            remaining: 0
          };
          // Keep gameRunning true so render is still called, but game state stops updating
          // This allows us to continue displaying the game over screen
        }
      }
    });
  };

  const createExplosion = (gameState: GameState, x: number, y: number, color: string, size: 'small' | 'medium' | 'large' | 'massive') => {
    const particleCount = size === 'massive' ? 40 : size === 'large' ? 25 : size === 'medium' ? 15 : 8;
    const maxSize = size === 'massive' ? 12 : size === 'large' ? 8 : size === 'medium' ? 5 : 3;
    
    for (let i = 0; i < particleCount; i++) {
      gameState.particles.push({
        x: x,
        y: y,
        dx: (Math.random() - 0.5) * 12,
        dy: (Math.random() - 0.5) * 12,
        life: 0.8 + Math.random() * 0.7,
        color: color,
        size: Math.random() * maxSize + 2,
        type: 'explosion'
      });
    }
  };

  const generateNewWeapon = async (gameState: GameState) => {
    try {
      console.log('🔫 FORGING NEW WEAPON...');
      const weaponNames = gameState.player.weapons.map(w => w.name);
      const newWeapon = await AIService.generateWeapon(gameState.player.level, weaponNames);
      
      gameState.player.weapons.push(newWeapon);
      toast.success(`🥳 LEGENDARY WEAPON FORGED: ${newWeapon.name.toUpperCase()}! 
      ⚡ Special Power: ${newWeapon.specialEffect} 
      🔥 Rarity: ${newWeapon.rarity.toUpperCase()}`, {
        duration: 5000,
      });
    } catch (error) {
      console.error('Weapon generation failed:', error);
    }
  };

  const updateUI = (gameState: GameState) => {
    const scoreThreshold = gameState.player.level * 1200;
    if (gameState.player.score >= scoreThreshold) {
      gameState.player.level++;
      gameState.player.maxHealth += 25;
      gameState.player.health = gameState.player.maxHealth;
      toast.success(`🚀 RANK UP! Level ${gameState.player.level} 
      💪 Enhanced hull integrity: +25 HP!`, {
        duration: 5000,
      });
    }
  };

  const render = (ctx: CanvasRenderingContext2D, gameState: GameState, canvas: HTMLCanvasElement) => {
    // Reset transformation matrix at the beginning of each frame
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    
    // Only apply screen shake during active gameplay (not paused, not game over)
    const applyShake = gameState.screenShake.intensity > 0 && !gameState.gamePaused && !gameState.gameOver;
    if (applyShake) {
      const shakeX = (Math.random() - 0.5) * gameState.screenShake.intensity;
      const shakeY = (Math.random() - 0.5) * gameState.screenShake.intensity;
      ctx.translate(shakeX, shakeY);
    }
    
    // Enhanced space background
    const gradient = ctx.createRadialGradient(canvas.width/2, canvas.height/2, 0, canvas.width/2, canvas.height/2, canvas.width);
    gradient.addColorStop(0, '#0a0a2e');
    gradient.addColorStop(0.5, '#16213e');
    gradient.addColorStop(1, '#0f0f23');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Draw nebula clouds
    gameState.nebula.forEach(cloud => {
      ctx.globalAlpha = cloud.alpha;
      const nebulaGradient = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.size);
      nebulaGradient.addColorStop(0, cloud.color + '40');
      nebulaGradient.addColorStop(0.5, cloud.color + '20');
      nebulaGradient.addColorStop(1, 'transparent');
      ctx.fillStyle = nebulaGradient;
      ctx.fillRect(cloud.x - cloud.size, cloud.y - cloud.size, cloud.size * 2, cloud.size * 2);
    });
    ctx.globalAlpha = 1;
    
    // Enhanced starfield
    gameState.stars.forEach(star => {
      const twinkle = Math.sin(star.twinkle) * 0.3 + 0.7;
      ctx.fillStyle = `rgba(255, 255, 255, ${star.brightness * twinkle})`;
      ctx.fillRect(star.x, star.y, star.size, star.size);
      
      // Add star glow for larger stars
      if (star.size > 1.5) {
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 4;
        ctx.fillRect(star.x, star.y, star.size, star.size);
        ctx.shadowBlur = 0;
      }
    });
    
    if (!gameState.gameOver) {
      drawEnhancedPlayer(ctx, gameState);
      gameState.enemies.forEach(enemy => drawEnhancedEnemy(ctx, enemy));
      if (gameState.boss?.active) drawEnhancedBoss(ctx, gameState.boss);
      gameState.projectiles.forEach(projectile => drawEnhancedProjectile(ctx, projectile));
      gameState.powerUps.forEach(powerUpItem => drawEnhancedPowerUp(ctx, powerUpItem));
      gameState.particles.forEach(particle => drawEnhancedParticle(ctx, particle));
      
      // Draw help screen if open
      if (gameState.showHelpScreen) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        drawHelpScreen(ctx, canvas);
      }
    }
    
    // Reset transform matrix after drawing everything
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  const drawEnhancedPlayer = (ctx: CanvasRenderingContext2D, gameState: GameState) => {
    const player = gameState.player;
    
    if (player.isInvincible) {
      ctx.globalAlpha = Math.sin(Date.now() * 0.02) * 0.4 + 0.6;
    }
    
    // Enhanced player ship design
    ctx.save();
    ctx.translate(player.x, player.y);
    
    // Main hull with gradient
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
    
    // Hull outline
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // Cockpit
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -5, 4, 0, Math.PI * 2);
    ctx.fill();
    
    // Wing details
    ctx.strokeStyle = '#00ffaa';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-12, 5);
    ctx.lineTo(-8, 12);
    ctx.moveTo(12, 5);
    ctx.lineTo(8, 12);
    ctx.stroke();
    
    ctx.restore();
    
    // Shield effect
    if (player.shield > 0) {
      ctx.strokeStyle = '#4ecdc4';
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    
    // Enhanced thruster effects
    if (player.thrusterEffect > 0) {
      const thrusterGradient = ctx.createLinearGradient(player.x, player.y + 20, player.x, player.y + 35);
      thrusterGradient.addColorStop(0, '#00aaff');
      thrusterGradient.addColorStop(0.5, '#0088cc');
      thrusterGradient.addColorStop(1, 'transparent');
      
      ctx.fillStyle = thrusterGradient;
      ctx.globalAlpha = player.thrusterEffect;
      
      ctx.beginPath();
      ctx.moveTo(player.x - 6, player.y + 20);
      ctx.lineTo(player.x + 6, player.y + 20);
      ctx.lineTo(player.x, player.y + 35);
      ctx.closePath();
      ctx.fill();
      
      ctx.beginPath();
      ctx.moveTo(player.x - 12, player.y + 18);
      ctx.lineTo(player.x - 8, player.y + 18);
      ctx.lineTo(player.x - 10, player.y + 28);
      ctx.closePath();
      ctx.fill();
      
      ctx.beginPath();
      ctx.moveTo(player.x + 8, player.y + 18);
      ctx.lineTo(player.x + 12, player.y + 18);
      ctx.lineTo(player.x + 10, player.y + 28);
      ctx.closePath();
      ctx.fill();
    }
    
    ctx.globalAlpha = 1;
  };

  const drawEnhancedEnemy = (ctx: CanvasRenderingContext2D, enemy: any) => {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(enemy.rotation);
    
    // Enhanced enemy ship design pointing toward player
    const enemyGradient = ctx.createLinearGradient(0, -15, 0, 15);
    enemyGradient.addColorStop(0, '#ff6666');
    enemyGradient.addColorStop(0.5, '#ff4444');
    enemyGradient.addColorStop(1, '#cc2222');
    
    // Main hull
    ctx.fillStyle = enemyGradient;
    ctx.beginPath();
    ctx.moveTo(0, -20); // Front tip
    ctx.lineTo(-15, -5); // Left front wing
    ctx.lineTo(-12, 5); // Left mid section
    ctx.lineTo(-18, 10); // Left wing extension
    ctx.lineTo(-8, 15); // Left engine
    ctx.lineTo(0, 12); // Center back
    ctx.lineTo(8, 15); // Right engine
    ctx.lineTo(18, 10); // Right wing extension
    ctx.lineTo(12, 5); // Right mid section
    ctx.lineTo(15, -5); // Right front wing
    ctx.closePath();
    ctx.fill();
    
    // Hull details - armor plates
    ctx.strokeStyle = '#ff9999';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-8, -10);
    ctx.lineTo(8, -10);
    ctx.moveTo(-10, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    
    // Cockpit/sensor array with glow
    ctx.fillStyle = '#ffdd00';
    ctx.shadowColor = '#ffdd00';
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.arc(0, -5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // Engine glow with pulsing effect
    const glowIntensity = 0.6 + Math.sin(Date.now() * 0.01) * 0.4;
    const engineGradient = ctx.createRadialGradient(-8, 15, 0, -8, 15, 6);
    engineGradient.addColorStop(0, `rgba(255, 150, 0, ${glowIntensity})`);
    engineGradient.addColorStop(1, 'rgba(255, 0, 0, 0)');
    ctx.fillStyle = engineGradient;
    ctx.beginPath();
    ctx.arc(-8, 15, 6, 0, Math.PI * 2);
    ctx.fill();
    
    const engineGradient2 = ctx.createRadialGradient(8, 15, 0, 8, 15, 6);
    engineGradient2.addColorStop(0, `rgba(255, 150, 0, ${glowIntensity})`);
    engineGradient2.addColorStop(1, 'rgba(255, 0, 0, 0)');
    ctx.fillStyle = engineGradient2;
    ctx.beginPath();
    ctx.arc(8, 15, 6, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.restore();
    
    // Health bar with enhanced styling
    const healthBarWidth = 35;
    const healthPercentage = enemy.health / 60;
    
    ctx.fillStyle = '#333333';
    ctx.fillRect(enemy.x - healthBarWidth/2, enemy.y - 30, healthBarWidth, 5);
    
    const healthGradient = ctx.createLinearGradient(enemy.x - healthBarWidth/2, 0, enemy.x + healthBarWidth/2, 0);
    healthGradient.addColorStop(0, '#ff0000');
    healthGradient.addColorStop(0.5, '#ffaa00');
    healthGradient.addColorStop(1, '#00ff00');
    ctx.fillStyle = healthGradient;
    ctx.fillRect(enemy.x - healthBarWidth/2, enemy.y - 30, healthPercentage * healthBarWidth, 5);
  };

  const drawBossStatusBadge = (ctx: CanvasRenderingContext2D, boss: NonNullable<GameState['boss']>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const badgeWidth = Math.min(240, canvas.width - 32);
    const badgeHeight = 64;
    const anchorAboveY = boss.y - 118;
    const badgeY = anchorAboveY < 24 ? boss.y + 82 : anchorAboveY;
    const badgeX = clamp(boss.x - badgeWidth / 2, 16, canvas.width - badgeWidth - 16);
    const barX = badgeX + 18;
    const barY = badgeY + 42;
    const barWidth = badgeWidth - 36;
    const bossName = sanitizeLabel(boss.name, 'Unknown Dreadnought', 24).toUpperCase();
    const threatClass = getBossThreatClass(boss.difficulty);
    const healthPercentage = clamp(boss.currentHealth / boss.health, 0, 1);

    ctx.save();

    traceRoundedRect(ctx, badgeX, badgeY, badgeWidth, badgeHeight, 20);
    ctx.fillStyle = 'rgba(10, 7, 22, 0.88)';
    ctx.shadowColor = 'rgba(255, 60, 40, 0.35)';
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(255, 92, 46, 0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 170, 70, 0.82)';
    ctx.font = '700 11px Arial';
    ctx.textAlign = 'left';
    ctx.fillText(threatClass, badgeX + 18, badgeY + 18);

    let nameFontSize = 21;
    while (nameFontSize > 14) {
      ctx.font = `900 ${nameFontSize}px Arial`;
      if (ctx.measureText(bossName).width <= badgeWidth - 36) {
        break;
      }
      nameFontSize -= 1;
    }

    ctx.fillStyle = '#fff4df';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(255, 72, 0, 0.75)';
    ctx.shadowBlur = 12;
    ctx.fillText(bossName, badgeX + badgeWidth / 2, badgeY + 33);
    ctx.shadowBlur = 0;

    traceRoundedRect(ctx, barX, barY, barWidth, 10, 999);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fill();

    const healthGradient = ctx.createLinearGradient(barX, 0, barX + barWidth, 0);
    healthGradient.addColorStop(0, '#ff2d20');
    healthGradient.addColorStop(0.55, '#ff8f1f');
    healthGradient.addColorStop(1, '#ffd447');

    traceRoundedRect(ctx, barX, barY, Math.max(8, barWidth * healthPercentage), 10, 999);
    ctx.fillStyle = healthGradient;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    traceRoundedRect(ctx, barX, barY, barWidth, 10, 999);
    ctx.stroke();

    ctx.restore();
  };

  const drawEnhancedBoss = (ctx: CanvasRenderingContext2D, boss: any) => {
    ctx.save();
    ctx.translate(boss.x, boss.y);
    
    // LETHAL DREADNOUGHT - "ANNIHILATOR" CLASS
    
    // Time-based effects for dynamic visual elements
    const time = Date.now();
    const primaryPulse = Math.sin(time * 0.003) * 0.3 + 0.7;
    const secondaryPulse = Math.sin(time * 0.006) * 0.4 + 0.6;
    const weaponPulse = Math.sin(time * 0.008) * 0.5 + 0.5;
    
    // Cast shadow for depth
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 10;
    
    if (boss.type === 'stealth') {
      ctx.globalAlpha = 0.5 + Math.sin(time * 0.01) * 0.3;
      ctx.fillStyle = '#112233';
      ctx.beginPath();
      ctx.moveTo(0, -40); ctx.lineTo(-60, 20); ctx.lineTo(-20, 10);
      ctx.lineTo(0, 30); ctx.lineTo(20, 10); ctx.lineTo(60, 20);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#00ffff'; ctx.lineWidth = 1; ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    } else if (boss.type === 'tank') {
      ctx.fillStyle = '#444444';
      ctx.fillRect(-70, -40, 140, 80);
      ctx.fillStyle = '#222222';
      ctx.fillRect(-20, 20, 40, 50); // Cannon
      ctx.strokeStyle = '#ff0000'; ctx.lineWidth = 3;
      ctx.strokeRect(-70, -40, 140, 80);
      ctx.shadowBlur = 0;
    } else {
    // MENACING HULL DESIGN - Dark, aggressive shapes
    // Main hull gradient - dark metallic with red undertones
    const hullGradient = ctx.createLinearGradient(0, -70, 0, 70);
    hullGradient.addColorStop(0, '#272727');
    hullGradient.addColorStop(0.3, '#1a1a1a');
    hullGradient.addColorStop(0.7, '#0e0e0e');
    hullGradient.addColorStop(1, '#000000');
    ctx.fillStyle = hullGradient;
    
    // Sharp, angular hull shape with aggressive points
    ctx.beginPath();
    // Front spike
    ctx.moveTo(0, -70);
    
    // Left aggressive wing structure
    ctx.lineTo(-25, -55);
    ctx.lineTo(-45, -50);
    ctx.lineTo(-65, -60); // Sharp outer point
    ctx.lineTo(-70, -40);
    ctx.lineTo(-90, -20); // Wing tip
    ctx.lineTo(-75, -10);
    ctx.lineTo(-85, 20);
    ctx.lineTo(-65, 30);
    ctx.lineTo(-70, 50);
    
    // Rear section
    ctx.lineTo(-40, 60);
    ctx.lineTo(-20, 65);
    ctx.lineTo(0, 55);
    ctx.lineTo(20, 65);
    ctx.lineTo(40, 60);
    
    // Right aggressive wing structure (mirrored)
    ctx.lineTo(70, 50);
    ctx.lineTo(65, 30);
    ctx.lineTo(85, 20);
    ctx.lineTo(75, -10);
    ctx.lineTo(90, -20); // Wing tip
    ctx.lineTo(70, -40);
    ctx.lineTo(65, -60); // Sharp outer point
    ctx.lineTo(45, -50);
    ctx.lineTo(25, -55);
    
    ctx.closePath();
    ctx.fill();
    
    // Turn off shadow for internal details
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    
    // HULL ARMOR PLATES - metallic with red highlights
    const armorGradient = ctx.createLinearGradient(-80, 0, 80, 0);
    armorGradient.addColorStop(0, '#3d0000');
    armorGradient.addColorStop(0.3, '#610000');
    armorGradient.addColorStop(0.5, '#8a0000');
    armorGradient.addColorStop(0.7, '#610000');
    armorGradient.addColorStop(1, '#3d0000');
    
    ctx.strokeStyle = armorGradient;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    
    // ENERGY SHIELDS - crimson defensive barrier
    ctx.globalAlpha = 0.15 * secondaryPulse;
    const shieldGradient = ctx.createRadialGradient(0, 0, 50, 0, 0, 95);
    shieldGradient.addColorStop(0, 'transparent');
    shieldGradient.addColorStop(0.7, 'rgba(255, 30, 30, 0.4)');
    shieldGradient.addColorStop(0.9, 'rgba(255, 0, 0, 0.2)');
    shieldGradient.addColorStop(1, 'transparent');
    
    ctx.fillStyle = shieldGradient;
    ctx.beginPath();
    ctx.arc(0, 0, 95, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    
    // REACTOR CORE - pulsating dark matter energy source
    const coreSize = 20;
    ctx.shadowColor = '#ff0000';
    ctx.shadowBlur = 25 * primaryPulse;
    
    // Core gradient - dark red to bright red
    const coreGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, coreSize);
    coreGradient.addColorStop(0, `rgba(255, 255, 255, ${primaryPulse})`);  
    coreGradient.addColorStop(0.3, `rgba(255, 200, 200, ${primaryPulse * 0.9})`);
    coreGradient.addColorStop(0.6, `rgba(255, 100, 50, ${primaryPulse * 0.8})`);
    coreGradient.addColorStop(0.8, `rgba(200, 0, 0, ${primaryPulse * 0.7})`);
    coreGradient.addColorStop(1, `rgba(120, 0, 0, ${primaryPulse * 0.6})`);
    
    ctx.fillStyle = coreGradient;
    ctx.beginPath();
    ctx.arc(0, 0, coreSize, 0, Math.PI * 2);
    ctx.fill();
    
    // Energy containment rings
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(255, 100, 50, ${primaryPulse * 0.8})`;
    
    // Inner containment ring
    ctx.beginPath();
    ctx.arc(0, 0, coreSize + 5, 0, Math.PI * 2);
    ctx.stroke();
    
    // Outer containment ring
    ctx.strokeStyle = `rgba(255, 50, 0, ${primaryPulse * 0.6})`;
    ctx.beginPath();
    ctx.arc(0, 0, coreSize + 15, 0, Math.PI * 2);
    ctx.stroke();
    
    // Reset shadow
    ctx.shadowBlur = 0;
    
    // POWER CONDUITS - connecting core to weapons
    ctx.strokeStyle = `rgba(255, 30, 0, ${0.3 + primaryPulse * 0.3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    // Connect to all weapon systems
    // Main forward cannons
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -40);
    ctx.lineTo(-25, -50);
    ctx.moveTo(0, -40);
    ctx.lineTo(25, -50);
    
    // Side weapons
    ctx.moveTo(0, 0);
    ctx.lineTo(-60, -30);
    ctx.moveTo(0, 0);
    ctx.lineTo(-75, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(-60, 30);
    
    ctx.moveTo(0, 0);
    ctx.lineTo(60, -30);
    ctx.moveTo(0, 0);
    ctx.lineTo(75, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(60, 30);
    
    ctx.stroke();
    
    // COMMAND BRIDGE - reinforced with red tint
    const bridgeGradient = ctx.createLinearGradient(0, -45, 0, -25);
    bridgeGradient.addColorStop(0, '#000000');
    bridgeGradient.addColorStop(0.5, '#1a0000');
    bridgeGradient.addColorStop(1, '#400000');
    
    ctx.fillStyle = bridgeGradient;
    ctx.beginPath();
    ctx.ellipse(0, -35, 15, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // Bridge shield - protective energy barrier
    ctx.fillStyle = `rgba(255, 0, 0, ${0.2 + secondaryPulse * 0.1})`;
    ctx.shadowColor = 'rgba(255, 0, 0, 0.8)';
    ctx.shadowBlur = 10 * secondaryPulse;
    ctx.beginPath();
    ctx.ellipse(0, -35, 18, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // Bridge windows - sinister red glow
    ctx.fillStyle = `rgba(255, 50, 0, ${0.7 + secondaryPulse * 0.3})`;
    ctx.shadowColor = '#ff3000';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    
    // Command windows pattern
    for (let i = -4; i <= 4; i++) {
      const windowX = i * 3;
      const windowY = -38 + Math.abs(i) * 0.5;
      const windowSize = i % 2 === 0 ? 1.6 : 1.2;
      ctx.moveTo(windowX, windowY);
      ctx.arc(windowX, windowY, windowSize, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // DEVASTATING WEAPON SYSTEMS
    
    // Function to draw a deadly weapon turret
    const drawWeaponTurret = (x, y, size, rotation, color) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      
      // Turret base - heavy armor plating
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(0, 0, size, 0, Math.PI * 2);
      ctx.fill();
      
      // Energy core - power source
      ctx.shadowColor = color;
      ctx.shadowBlur = 8 * weaponPulse;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
      
      // Super-weapon barrels
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#000000';
      
      const barrelCount = size > 8 ? 3 : 2;
      const barrelWidth = size * 0.3;
      const barrelLength = size * 1.8;
      const barrelGap = size * 0.2;
      
      // Multi-barrel arrangements
      if (barrelCount === 3) {
        // Center barrel
        ctx.fillRect(-barrelWidth/2, -barrelLength, barrelWidth, barrelLength);
        // Side barrels
        ctx.fillRect(-barrelWidth/2 - barrelWidth - barrelGap, -barrelLength * 0.85, barrelWidth, barrelLength * 0.85);
        ctx.fillRect(barrelWidth/2 + barrelGap, -barrelLength * 0.85, barrelWidth, barrelLength * 0.85);
      } else {
        // Dual barrels
        ctx.fillRect(-barrelWidth - barrelGap/2, -barrelLength, barrelWidth, barrelLength);
        ctx.fillRect(barrelGap/2, -barrelLength, barrelWidth, barrelLength);
      }
      
      // Weapon charging effect
      ctx.shadowColor = color;
      ctx.shadowBlur = 10 * weaponPulse;
      ctx.fillStyle = color;
      
      if (barrelCount === 3) {
        // Center barrel glow
        ctx.beginPath();
        ctx.arc(0, -barrelLength, barrelWidth * 0.6, 0, Math.PI * 2);
        ctx.fill();
        // Side barrel glows
        ctx.beginPath();
        ctx.arc(-barrelWidth - barrelGap - barrelWidth/2, -barrelLength * 0.85, barrelWidth * 0.5, 0, Math.PI * 2);
        ctx.arc(barrelWidth/2 + barrelGap + barrelWidth/2, -barrelLength * 0.85, barrelWidth * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Dual barrel glows
        ctx.beginPath();
        ctx.arc(-barrelWidth - barrelGap/2 + barrelWidth/2, -barrelLength, barrelWidth * 0.5, 0, Math.PI * 2);
        ctx.arc(barrelGap/2 + barrelWidth/2, -barrelLength, barrelWidth * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      
      ctx.restore();
    };
    
    // Primary forward cannons - devastating firepower
    drawWeaponTurret(-25, -50, 11, Math.PI / 10, `rgba(255, 20, 20, ${weaponPulse})`);
    drawWeaponTurret(25, -50, 11, -Math.PI / 10, `rgba(255, 20, 20, ${weaponPulse})`);
    
    // Side-mounted heavy batteries
    drawWeaponTurret(-60, -30, 10, Math.PI / 3, `rgba(255, 80, 0, ${weaponPulse})`);
    drawWeaponTurret(60, -30, 10, -Math.PI / 3, `rgba(255, 80, 0, ${weaponPulse})`);
    
    // Broadside cannons
    drawWeaponTurret(-75, 0, 12, Math.PI / 2, `rgba(255, 30, 0, ${weaponPulse})`);
    drawWeaponTurret(75, 0, 12, -Math.PI / 2, `rgba(255, 30, 0, ${weaponPulse})`);
    
    // Rear defensive cannons
    drawWeaponTurret(-60, 30, 9, Math.PI * 2/3, `rgba(255, 60, 0, ${weaponPulse})`);
    drawWeaponTurret(60, 30, 9, -Math.PI * 2/3, `rgba(255, 60, 0, ${weaponPulse})`);
    
    // TARGETING SENSORS - enhanced threat detection
    ctx.fillStyle = `rgba(255, 0, 0, ${0.7 + secondaryPulse * 0.3})`;
    ctx.shadowColor = '#ff0000';
    ctx.shadowBlur = 6;
    
    // Forward targeting array
    ctx.beginPath();
    ctx.arc(-10, -58, 3, 0, Math.PI * 2);
    ctx.arc(0, -65, 4, 0, Math.PI * 2);
    ctx.arc(10, -58, 3, 0, Math.PI * 2);
    ctx.fill();
    
    // Wing targeting systems
    ctx.beginPath();
    ctx.arc(-80, -25, 3, 0, Math.PI * 2);
    ctx.arc(80, -25, 3, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.shadowBlur = 0;
    
    // ARMOR PLATING DETAILS - reinforced sections
    ctx.strokeStyle = '#4a0000';
    ctx.lineWidth = 1.5;
    
    // Main hull reinforcement lines
    ctx.beginPath();
    // Horizontal armor plates
    ctx.moveTo(-65, -35);
    ctx.lineTo(65, -35);
    ctx.moveTo(-75, -10);
    ctx.lineTo(75, -10);
    ctx.moveTo(-75, 15);
    ctx.lineTo(75, 15);
    ctx.moveTo(-50, 40);
    ctx.lineTo(50, 40);
    
    // Vertical reinforcement ribs
    ctx.moveTo(0, -65);
    ctx.lineTo(0, 50);
    ctx.moveTo(-45, -40);
    ctx.lineTo(-45, 40);
    ctx.moveTo(45, -40);
    ctx.lineTo(45, 40);
    ctx.stroke();
    
    // Technical details - armor paneling
    ctx.strokeStyle = '#300000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    
    // Create armored plate sections
    // Hull front sections
    for (let i = -40; i < 40; i += 20) {
      for (let j = -60; j < 40; j += 15) {
        if (Math.abs(i) + Math.abs(j) < 85) {
          // Draw armor panels in a scarred pattern
          ctx.moveTo(i, j);
          ctx.lineTo(i + 12, j - 2);
          ctx.lineTo(i + 14, j + 10);
          ctx.lineTo(i + 2, j + 12);
          ctx.closePath();
        }
      }
    }
    ctx.stroke();
    
    // ENGINE SYSTEMS - dark matter propulsion
    if (boss.thrusterEffect > 0.1) {
      const thrusterIntensity = boss.thrusterEffect;
      const enginePulse = Math.sin(time * 0.01) * 0.3 + 0.7;
      
      // Main engine glow - hellish red
      const mainEngineGradient = ctx.createLinearGradient(0, 50, 0, 90);
      mainEngineGradient.addColorStop(0, `rgba(255, 220, 180, ${thrusterIntensity})`);
      mainEngineGradient.addColorStop(0.3, `rgba(255, 100, 50, ${thrusterIntensity * 0.8})`);
      mainEngineGradient.addColorStop(0.7, `rgba(200, 0, 0, ${thrusterIntensity * 0.6})`);
      mainEngineGradient.addColorStop(1, `rgba(100, 0, 0, ${thrusterIntensity * 0.3})`);
      
      ctx.shadowColor = '#ff3000';
      ctx.shadowBlur = 20 * enginePulse;
      ctx.fillStyle = mainEngineGradient;
      
      // Main engine exhaust - large central thrust
      ctx.beginPath();
      ctx.moveTo(-20, 50);
      ctx.lineTo(-30, 90);
      ctx.lineTo(0, 85);
      ctx.lineTo(30, 90);
      ctx.lineTo(20, 50);
      ctx.closePath();
      ctx.fill();
      
      // Secondary engines - side thrusters
      const secondaryGradient = ctx.createLinearGradient(-50, 40, -50, 80);
      secondaryGradient.addColorStop(0, `rgba(255, 200, 100, ${thrusterIntensity * 0.9})`);
      secondaryGradient.addColorStop(0.5, `rgba(255, 80, 0, ${thrusterIntensity * 0.7})`);
      secondaryGradient.addColorStop(1, `rgba(180, 0, 0, ${thrusterIntensity * 0.4})`);
      
      ctx.fillStyle = secondaryGradient;
      
      // Left secondary engine
      ctx.beginPath();
      ctx.moveTo(-50, 45);
      ctx.lineTo(-60, 75);
      ctx.lineTo(-40, 75);
      ctx.closePath();
      ctx.fill();
      
      // Right secondary engine
      ctx.beginPath();
      ctx.moveTo(50, 45);
      ctx.lineTo(60, 75);
      ctx.lineTo(40, 75);
      ctx.closePath();
      ctx.fill();
      
      // Auxiliary maneuvering thrusters
      ctx.fillStyle = `rgba(255, 100, 50, ${thrusterIntensity * 0.8})`;
      
      // Left auxiliary thrusters
      ctx.beginPath();
      ctx.moveTo(-85, 0);
      ctx.lineTo(-95, 15);
      ctx.lineTo(-80, 15);
      ctx.closePath();
      ctx.fill();
      
      // Right auxiliary thrusters
      ctx.beginPath();
      ctx.moveTo(85, 0);
      ctx.lineTo(95, 15);
      ctx.lineTo(80, 15);
      ctx.closePath();
      ctx.fill();
      
      // Engine particles - burning debris
      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(255, 180, 50, ${thrusterIntensity * 0.9})`;
      
      for (let i = 0; i < 7; i++) {
        const particleSize = Math.random() * 3 + 1.5;
        const xOffset = Math.random() * 40 - 20;
        const yOffset = 85 + Math.random() * 10;
        
        ctx.beginPath();
        ctx.arc(xOffset, yOffset, particleSize, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    }
    
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();

    drawBossStatusBadge(ctx, boss);
  };

  const drawEnhancedProjectile = (ctx: CanvasRenderingContext2D, projectile: any) => {
    // Ensure trail exists before drawing
    if (projectile.trail && projectile.trail.length > 0) {
      projectile.trail.forEach((point, index) => {
        if (point && point.alpha > 0) {
          ctx.globalAlpha = point.alpha * 0.6;
          ctx.fillStyle = projectile.color;
          const size = (3 - (index / projectile.trail.length) * 2);
          ctx.beginPath();
          ctx.arc(point.x, point.y, size, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }
    
    // Main projectile with glow
    ctx.globalAlpha = 1;
    ctx.shadowColor = projectile.color;
    ctx.shadowBlur = projectile.glowSize;
    ctx.fillStyle = projectile.color;
    ctx.beginPath();
    ctx.arc(projectile.x, projectile.y, 4, 0, Math.PI * 2);
    ctx.fill();
    
    // Core highlight
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(projectile.x, projectile.y, 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawEnhancedPowerUp = (ctx: CanvasRenderingContext2D, powerUpItem: any) => {
    const powerUp = powerUpItem.powerUp;
    const y = powerUpItem.y + powerUpItem.floatOffset;
    const pulseSize = 25 + Math.sin(powerUpItem.pulsePhase * 2) * 5;
    
    // Outer glow ring
    ctx.shadowColor = powerUp.color;
    ctx.shadowBlur = 20;
    ctx.strokeStyle = powerUp.color + '80';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(powerUpItem.x, y, pulseSize, 0, Math.PI * 2);
    ctx.stroke();
    
    // Inner energy ring
    ctx.shadowBlur = 10;
    ctx.strokeStyle = powerUp.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(powerUpItem.x, y, pulseSize - 8, 0, Math.PI * 2);
    ctx.stroke();
    
    // Core background
    ctx.shadowBlur = 0;
    const coreGradient = ctx.createRadialGradient(powerUpItem.x, y, 0, powerUpItem.x, y, 15);
    coreGradient.addColorStop(0, powerUp.color + 'AA');
    coreGradient.addColorStop(1, powerUp.color + '40');
    ctx.fillStyle = coreGradient;
    ctx.beginPath();
    ctx.arc(powerUpItem.x, y, 15, 0, Math.PI * 2);
    ctx.fill();
    
    // Icon with enhanced styling
    ctx.shadowColor = powerUp.color;
    ctx.shadowBlur = 5;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(powerUp.icon, powerUpItem.x, y + 10);
    
    // Rarity indicator particles
    if (powerUp.rarity !== 'common') {
      for (let i = 0; i < 3; i++) {
        const angle = (Date.now() * 0.005 + i * Math.PI * 2 / 3);
        const sparkX = powerUpItem.x + Math.cos(angle) * 35;
        const sparkY = y + Math.sin(angle) * 35;
        
        ctx.fillStyle = powerUp.color;
        ctx.beginPath();
        ctx.arc(sparkX, sparkY, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    
    ctx.shadowBlur = 0;
  };

  const drawEnhancedParticle = (ctx: CanvasRenderingContext2D, particle: any) => {
    ctx.globalAlpha = particle.life;
    
    if (particle.type === 'explosion') {
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = particle.size;
    }
    
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  };

  const drawEnhancedUI = (ctx: CanvasRenderingContext2D, gameState: GameState, canvas: HTMLCanvasElement) => {
    const player = gameState.player;
    const isMobile = canvas.width <= 768;
    const uiScale = Math.max(0.7, Math.min(1.0, canvas.width / 1200));
    
    // HUD panel dimensions - responsive
    const hudWidth = isMobile ? 280 : 300;
    const hudHeight = isMobile ? 120 : 140;
    const hudPadding = isMobile ? 8 : 10;
    
    // Enhanced HUD background
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(hudPadding, hudPadding, hudWidth, hudHeight);
    ctx.strokeStyle = '#00ffaa';
    ctx.lineWidth = 2;
    ctx.strokeRect(hudPadding, hudPadding, hudWidth, hudHeight);
    
    // Health bar with glow
    ctx.shadowColor = '#00ff00';
    ctx.shadowBlur = 5;
    const barX = hudPadding + 15;
    const barY = hudPadding + 15;
    const barWidth = hudWidth - 30;
    const barHeight = 20;
    
    ctx.fillStyle = '#333333';
    ctx.fillRect(barX, barY, barWidth, barHeight);
    
    const healthGradient = ctx.createLinearGradient(barX, 0, barX + barWidth, 0);
    healthGradient.addColorStop(0, '#ff0000');
    healthGradient.addColorStop(0.5, '#ffaa00');
    healthGradient.addColorStop(1, '#00ff00');
    ctx.fillStyle = healthGradient;
    ctx.fillRect(barX, barY, (player.health / player.maxHealth) * barWidth, barHeight);
    
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    const healthFontSize = Math.max(10, Math.round(12 * uiScale));
    ctx.font = `bold ${healthFontSize}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText(`HULL: ${player.health}/${player.maxHealth}`, barX + barWidth / 2, barY + 14);
    
    // Shield bar (if active)
    let shieldBarY = barY + barHeight + 5;
    if (player.shield > 0) {
      ctx.shadowColor = '#4ecdc4';
      ctx.shadowBlur = 5;
      ctx.fillStyle = '#333333';
      const shieldBarHeight = 15;
      ctx.fillRect(barX, shieldBarY, barWidth, shieldBarHeight);
      ctx.fillStyle = '#4ecdc4';
      ctx.fillRect(barX, shieldBarY, (player.shield / 100) * barWidth, shieldBarHeight);
      ctx.shadowBlur = 0;
      
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(9, Math.round(10 * uiScale))}px Arial`;
      ctx.fillText(`SHIELD: ${Math.floor(player.shield)}`, barX + barWidth / 2, shieldBarY + 11);
      shieldBarY += shieldBarHeight + 3;
    }
    
    // Energy bar
    const energyBarHeight = 15;
    ctx.shadowColor = '#0088ff';
    ctx.shadowBlur = 5;
    ctx.fillStyle = '#333333';
    ctx.fillRect(barX, shieldBarY, barWidth, energyBarHeight);
    ctx.fillStyle = '#0088ff';
    ctx.fillRect(barX, shieldBarY, (player.energy / player.maxEnergy) * barWidth, energyBarHeight);
    ctx.shadowBlur = 0;
    
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(9, Math.round(10 * uiScale))}px Arial`;
    ctx.fillText(`ENERGY: ${Math.floor(player.energy)}/${player.maxEnergy}`, barX + barWidth / 2, shieldBarY + 11);
    
    // Score and level (left side)
    ctx.fillStyle = '#00ffaa';
    const scoreFontSize = Math.max(16, Math.round(22 * uiScale));
    ctx.font = `bold ${scoreFontSize}px Arial`;
    ctx.textAlign = 'left';
    const scoreY = hudPadding + hudHeight + 15;
    ctx.fillText(`SCORE: ${player.score.toLocaleString()}`, hudPadding, scoreY);
    
    if (!isMobile) {
      ctx.fillText(`RANK: ${player.level}`, hudPadding, scoreY + 25);
      
      // Current weapon info
      const weapon = player.weapons[player.currentWeapon];
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(14 * uiScale)}px Arial`;
      ctx.fillText(`WEAPON: ${weapon.name.toUpperCase()}`, hudPadding, scoreY + 50);
    }
    
    // Boss indicator (top center if boss active)
    if (gameState.boss?.active) {
      const bossPanelX = canvas.width / 2 - 120;
      const bossPanelY = hudPadding;
      const bossPanelWidth = 240;
      
      ctx.fillStyle = 'rgba(139, 0, 0, 0.8)';
      ctx.fillRect(bossPanelX, bossPanelY, bossPanelWidth, 50);
      ctx.strokeStyle = '#ff0000';
      ctx.lineWidth = 2;
      ctx.strokeRect(bossPanelX, bossPanelY, bossPanelWidth, 50);
      
      ctx.fillStyle = '#ff0000';
      ctx.font = `bold ${Math.round(18 * uiScale)}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText('⚠️ BOSS ENCOUNTER ⚠️', bossPanelX + bossPanelWidth / 2, bossPanelY + 18);
      
      ctx.fillStyle = '#ffaa00';
      ctx.font = `bold ${Math.round(14 * uiScale)}px Arial`;
      ctx.fillText(gameState.boss.name, bossPanelX + bossPanelWidth / 2, bossPanelY + 38);
      
      // Boss health bar (top right)
      const bossHealthX = canvas.width - 210;
      const bossHealthY = hudPadding;
      const bossHealthWidth = 200;
      const bossHealthHeight = 20;
      
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fillRect(bossHealthX, bossHealthY, bossHealthWidth, bossHealthHeight);
      ctx.strokeStyle = '#ff0000';
      ctx.lineWidth = 2;
      ctx.strokeRect(bossHealthX, bossHealthY, bossHealthWidth, bossHealthHeight);
      
      const bossHealthPercent = Math.max(0, Math.min(1, gameState.boss.currentHealth / gameState.boss.health));
      const bossHealthColor = bossHealthPercent > 0.5 ? '#00ff00' : bossHealthPercent > 0.25 ? '#ffaa00' : '#ff0000';
      ctx.fillStyle = bossHealthColor;
      ctx.fillRect(bossHealthX, bossHealthY, bossHealthPercent * bossHealthWidth, bossHealthHeight);
      
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(12 * uiScale)}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText(`BOSS HP: ${Math.max(0, Math.floor(gameState.boss.currentHealth))}/${gameState.boss.health}`, bossHealthX + bossHealthWidth / 2, bossHealthY + 14);
    }
    
    // Active power-ups panel (right side)
    if (gameState.activePowerUps.length > 0) {
      const panelX = canvas.width - (isMobile ? 200 : 320);
      const panelY = gameState.boss?.active ? 60 : 20;
      const panelHeight = Math.max(80, gameState.activePowerUps.length * 25 + 40);
      const panelWidth = isMobile ? 190 : 300;
      
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2;
      ctx.strokeRect(panelX, panelY, panelWidth, panelHeight);
      
      ctx.fillStyle = '#ffd700';
      ctx.font = `bold ${Math.round(14 * uiScale)}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText('⚡ POWER-UPS', panelX + panelWidth / 2, panelY + 20);
      
      gameState.activePowerUps.forEach((powerUp, index) => {
        const y = panelY + 40 + (index * 22);
        const timeLeft = Math.ceil((powerUp.remainingTime || 0) / 1000);
        
        ctx.fillStyle = powerUp.color;
        ctx.font = `bold ${Math.round(12 * uiScale)}px Arial`;
        ctx.textAlign = 'left';
        ctx.fillText(`${powerUp.icon} ${powerUp.name}`, panelX + 10, y);
        
        ctx.fillStyle = '#ffffff';
        ctx.font = `${Math.round(10 * uiScale)}px Arial`;
        ctx.textAlign = 'right';
        ctx.fillText(`${timeLeft}s`, panelX + panelWidth - 10, y);
      });
    }
    
    // Controls (simplified for mobile)
    if (!isMobile) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.font = `${Math.round(12 * uiScale)}px Arial`;
      ctx.textAlign = 'right';
      const controlY = canvas.height - 20;
      ctx.fillText('WASD/ARROWS: NAVIGATE | SPACE: FIRE | Q: SWITCH WEAPON', canvas.width - 10, controlY);
    } else {
      // Mobile: Show minimal touch controls info
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = `${Math.round(10 * uiScale)}px Arial`;
      ctx.textAlign = 'right';
      ctx.fillText('📱 TOUCH TO MOVE & SHOOT', canvas.width - 10, canvas.height - 10);
    }
    
    ctx.textAlign = 'left';
    ctx.shadowBlur = 0;
  };

  const drawGameOverOverlay = (ctx: CanvasRenderingContext2D, gameState: GameState, canvas: HTMLCanvasElement) => {
    // Dark overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Mobile responsiveness - scale based on screen width
    const isMobile = canvas.width <= 768;
    const scaleFactor = Math.max(0.6, Math.min(1.2, canvas.width / 1200));
    
    // Game Over title
    ctx.shadowColor = '#ff0000';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#ff0000';
    ctx.font = `bold ${Math.round(64 * scaleFactor)}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('GAME OVER', canvas.width / 2, canvas.height / 2 - (200 * scaleFactor));
    
    // Stats panel background - responsive sizing
    const panelWidth = Math.min(600, canvas.width - 40);
    const panelHeight = isMobile ? 500 : 400;
    const panelX = (canvas.width - panelWidth) / 2;
    const panelY = canvas.height / 2 - (150 * scaleFactor);
    
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
    ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
    ctx.strokeStyle = '#00ffaa';
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX, panelY, panelWidth, panelHeight);
    
    // Stats title
    ctx.fillStyle = '#00ffaa';
    ctx.font = `bold ${Math.round(32 * scaleFactor)}px Arial`;
    ctx.fillText('MISSION REPORT', canvas.width / 2, panelY + (50 * scaleFactor));
    
    // Calculate game duration using frozen gameOverTime
    const gameDuration = Math.floor((gameState.gameOverTime - gameState.gameStats.gameStartTime) / 1000);
    const minutes = Math.floor(gameDuration / 60);
    const seconds = gameDuration % 60;
    
    // Stats display
    const stats = [
      `🎯 FINAL SCORE: ${gameState.player.score.toLocaleString()}`,
      `🏅 RANK ACHIEVED: ${gameState.player.level}`,
      `💀 ENEMIES ELIMINATED: ${gameState.gameStats.enemiesKilled}`,
      `🐉 BOSSES DEFEATED: ${gameState.gameStats.bossesDefeated}`,
      `🎁 POWER-UPS COLLECTED: ${gameState.gameStats.powerUpsCollected}`,
      `🔫 SHOTS FIRED: ${gameState.gameStats.shotsFired}`,
      `💥 DAMAGE DEALT: ${gameState.gameStats.damageDealt.toLocaleString()}`,
      `⏱️ MISSION TIME: ${minutes}m ${seconds}s`,
      `🔫 WEAPONS ACQUIRED: ${gameState.player.weapons.length}`
    ];
    
    ctx.fillStyle = '#ffffff';
    const statFontSize = Math.round(20 * scaleFactor * 0.85);
    ctx.font = `bold ${statFontSize}px Arial`;
    ctx.textAlign = 'left';
    
    const statLineHeight = isMobile ? 32 * scaleFactor : 30 * scaleFactor;
    stats.forEach((stat, index) => {
      const y = panelY + (100 * scaleFactor) + (index * statLineHeight);
      const x = panelX + (40 * scaleFactor);
      
      // Add colored icons
      if (stat.includes('SCORE')) ctx.fillStyle = '#ffd700';
      else if (stat.includes('RANK')) ctx.fillStyle = '#ff6b6b';
      else if (stat.includes('ENEMIES')) ctx.fillStyle = '#ff4444';
      else if (stat.includes('BOSSES')) ctx.fillStyle = '#ff00ff';
      else if (stat.includes('POWER-UPS')) ctx.fillStyle = '#4ecdc4';
      else ctx.fillStyle = '#ffffff';
      
      ctx.fillText(stat, x, y);
    });
    
    // Restart instructions
    ctx.fillStyle = '#ffaa00';
    ctx.font = `bold ${Math.round(24 * scaleFactor)}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('🚀 PRESS [R] TO RESTART MISSION 🚀', canvas.width / 2, panelY + panelHeight + (60 * scaleFactor));
    
    // Performance rating
    let rating = 'CADET';
    let ratingColor = '#888888';
    
    if (gameState.player.score > 5000) {
      rating = 'LEGEND';
      ratingColor = '#ffd700';
    } else if (gameState.player.score > 3000) {
      rating = 'ACE PILOT';
      ratingColor = '#ff6b6b';
    } else if (gameState.player.score > 1500) {
      rating = 'VETERAN';
      ratingColor = '#4ecdc4';
    } else if (gameState.player.score > 500) {
      rating = 'PILOT';
      ratingColor = '#00ffaa';
    }
    
    ctx.fillStyle = ratingColor;
    ctx.font = `bold ${Math.round(28 * scaleFactor)}px Arial`;
    ctx.fillText(`PILOT RATING: ${rating}`, canvas.width / 2, panelY + panelHeight + (100 * scaleFactor));
  };

  const currentGameState = gameStateRef.current;
  const viewportWidth = canvasRef.current?.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const isMobileViewport = viewportWidth <= 768;
  const isCompactViewport = viewportWidth <= 1366;
  const isWideViewport = viewportWidth >= 1500;
  const player = currentGameState?.player;
  const weapons = player?.weapons ?? [{ ...STARTER_WEAPON }];
  const equippedWeapon = player ? player.weapons[player.currentWeapon] : STARTER_WEAPON;
  const boss = currentGameState?.boss?.active ? currentGameState.boss : null;
  const activePowerUps = currentGameState?.activePowerUps ?? [];
  const pilotRating = getPilotRating(player?.score ?? 0);
  const missionTime = currentGameState
    ? formatMissionTime(
        currentGameState.gameStats.gameStartTime,
        currentGameState.gameOverTime || Date.now()
      )
    : '0m 00s';
  const bossHpPercent = boss ? clamp((boss.currentHealth / boss.health) * 100, 0, 100) : 0;
  const maxVisiblePowerUps = isMobileViewport ? 2 : isCompactViewport ? 3 : 4;
  const visiblePowerUps = activePowerUps.slice(0, maxVisiblePowerUps);
  const hiddenPowerUpCount = Math.max(0, activePowerUps.length - visiblePowerUps.length);

  return (
    <div className="w-full h-screen overflow-hidden relative">
      <canvas
        ref={canvasRef}
        className="block w-full h-full touch-none"
        style={{ 
          background: 'radial-gradient(ellipse at center, #0a0a2e 0%, #16213e 50%, #0f0f23 100%)',
          cursor: 'crosshair'
        }}
        onTouchStart={(e) => {
          e.preventDefault();
          if (gameStateRef.current && !gameStateRef.current.gamePaused && !gameStateRef.current.gameOver) {
            startContinuousFire();
            const touch = e.touches[0];
            const rect = canvasRef.current?.getBoundingClientRect();
            if (rect) {
              gameStateRef.current.player.x = touch.clientX - rect.left;
              gameStateRef.current.player.y = (touch.clientY - rect.top) - 60;
            }
          }
        }}
        onTouchMove={(e) => {
          e.preventDefault();
          if (gameStateRef.current && !gameStateRef.current.gamePaused && !gameStateRef.current.gameOver) {
            const touch = e.touches[0];
            const rect = canvasRef.current?.getBoundingClientRect();
            if (rect) {
              gameStateRef.current.player.x = touch.clientX - rect.left;
              gameStateRef.current.player.y = (touch.clientY - rect.top) - 60;
            }
          }
        }}
        onTouchEnd={(e) => {
          e.preventDefault();
          stopContinuousFire();
        }}
      />
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-3 lg:p-4">
        {!currentGameState?.gameOver && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2.5 md:gap-3 xl:gap-4">
              <div className="retro-panel pointer-events-auto w-[min(16.25rem,calc(100vw-1rem))] sm:w-[17.5rem] lg:w-[18rem] p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.28em] text-cyan-200/70 sm:text-[10px]">
                  <span>Combat HUD</span>
                  <span>{missionTime}</span>
                </div>

                <div className="mt-3 space-y-2.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-200/80">
                      <span>Hull</span>
                      <span>{Math.round(player?.health ?? 0)}/{Math.round(player?.maxHealth ?? 100)}</span>
                    </div>
                    <div className="hud-meter">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 via-orange-400 to-lime-300"
                        style={{ width: `${clamp(((player?.health ?? 0) / Math.max(player?.maxHealth ?? 1, 1)) * 100, 0, 100)}%` }}
                      />
                    </div>
                  </div>

                  {(player?.shield ?? 0) > 0 && (
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-200/80">
                        <span>Shield</span>
                        <span>{Math.round(player?.shield ?? 0)}</span>
                      </div>
                      <div className="hud-meter">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-400 to-white"
                          style={{ width: `${clamp(((player?.shield ?? 0) / 100) * 100, 0, 100)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-200/80">
                      <span>Energy</span>
                      <span>{Math.round(player?.energy ?? 0)}/{Math.round(player?.maxEnergy ?? 100)}</span>
                    </div>
                    <div className="hud-meter">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-400 to-emerald-300"
                        style={{ width: `${clamp(((player?.energy ?? 0) / Math.max(player?.maxEnergy ?? 1, 1)) * 100, 0, 100)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 text-white">
                  <div className="rounded-[22px] border border-white/10 bg-white/5 px-3 py-2.5">
                    <p className="text-[9px] uppercase tracking-[0.22em] text-slate-400">Score</p>
                    <p className="mt-1.5 text-lg font-black text-cyan-200 sm:text-xl">{(player?.score ?? 0).toLocaleString()}</p>
                  </div>
                  <div className="rounded-[22px] border border-white/10 bg-white/5 px-3 py-2.5">
                    <p className="text-[9px] uppercase tracking-[0.22em] text-slate-400">Rank</p>
                    <p className="mt-1.5 text-lg font-black text-emerald-200 sm:text-xl">{player?.level ?? 1}</p>
                  </div>
                </div>

                <div className="mt-3 rounded-[22px] border border-white/10 bg-white/5 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[9px] uppercase tracking-[0.22em] text-slate-400">Primary Weapon</p>
                      <p className="mt-1.5 truncate text-xs font-semibold text-white sm:text-sm">
                        {sanitizeLabel(equippedWeapon.name, 'Photon Cannons', isCompactViewport ? 18 : 24)}
                      </p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] ${getRarityAccent(equippedWeapon.rarity)}`}>
                      {equippedWeapon.rarity}
                    </span>
                  </div>
                </div>
              </div>

              {isWideViewport && (
                <div className="hidden flex-1 justify-center xl:flex">
                  <div className="retro-panel px-6 py-3.5 text-center">
                  <p className="text-[10px] uppercase tracking-[0.34em] text-cyan-200/65">Arcade Protocol</p>
                  <h1 className="mt-1.5 text-2xl font-black tracking-[0.16em] text-cyan-100">
                    STARSHIP COMMANDER
                  </h1>
                  <p className="mt-1 text-xs text-cyan-200/80">Deep-space combat, smarter loadout control, and corrected boss telemetry.</p>
                </div>
                </div>
              )}

              <div className="pointer-events-auto ml-auto flex w-auto max-w-[17rem] flex-col items-end gap-2.5">
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" className="retro-button retro-button-secondary px-3 py-2 text-[11px] tracking-[0.14em]" onClick={toggleWeaponMenu}>
                    Arsenal
                  </button>
                  {weapons.length > 1 && (
                    <button type="button" className="retro-button retro-button-secondary px-3 py-2 text-[11px] tracking-[0.14em]" onClick={quickSwitchWeapon}>
                      Cycle
                    </button>
                  )}
                  <button type="button" className="retro-button retro-button-primary px-3 py-2 text-[11px] tracking-[0.14em]" onClick={handlePauseButton}>
                    {currentGameState?.gamePaused ? 'Resume' : 'Pause'}
                  </button>
                  {onExit && (
                    <button type="button" className="retro-button retro-button-danger px-3 py-2 text-[11px] tracking-[0.14em]" onClick={onExit}>
                      Hangar
                    </button>
                  )}
                </div>

                {!isMobileViewport && !isCompactViewport && (
                  <div className="retro-panel w-[17rem] p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Loadout</p>
                        <h2 className="mt-1.5 text-base font-bold text-white">{sanitizeLabel(equippedWeapon.name, 'Photon Cannons', 22)}</h2>
                      </div>
                      <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-cyan-200">
                        {weapons.length} Slots
                      </span>
                    </div>

                    <div className="mt-3 space-y-2">
                      {weapons.map((weapon, index) => {
                        const isActive = index === player?.currentWeapon;

                        return (
                          <button
                            key={`${weapon.name}-${index}`}
                            type="button"
                            onClick={() => selectWeaponFromInventory(index)}
                            className={`flex w-full items-center justify-between gap-3 rounded-[22px] border px-3 py-3 text-left transition ${
                              isActive
                                ? 'border-cyan-300/45 bg-cyan-400/10'
                                : 'border-white/10 bg-white/5 hover:border-cyan-300/25 hover:bg-white/10'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-white">{sanitizeLabel(weapon.name, 'Photon Cannons', 24)}</p>
                              <p className="mt-1 text-xs text-slate-400">
                                {weapon.damage.toFixed(0)} dmg • {(1000 / weapon.fireRate).toFixed(1)}/s • {weapon.energyCost.toFixed(0)} energy
                              </p>
                            </div>
                            <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] ${getRarityAccent(weapon.rarity)}`}>
                              {isActive ? 'Live' : weapon.rarity}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {boss && (
              <div className="mt-2.5 flex justify-center px-1.5 sm:px-2">
                <div className="retro-panel-danger w-full max-w-xl sm:max-w-2xl px-4 py-3 sm:px-5 sm:py-4">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.24em] text-orange-200/75 sm:text-[10px] sm:tracking-[0.32em]">Boss Encounter // {getBossThreatClass(boss.difficulty)}</p>
                      <h2 className="mt-1.5 text-lg font-black tracking-[0.12em] text-orange-50 sm:text-2xl sm:tracking-[0.16em]">
                        {sanitizeLabel(boss.name, 'Unknown Dreadnought', isCompactViewport ? 22 : 28).toUpperCase()}
                      </h2>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-[9px] uppercase tracking-[0.2em] text-orange-200/70 sm:text-[10px] sm:tracking-[0.28em]">Hull Integrity</p>
                      <p className="mt-1 text-sm font-bold text-white sm:text-lg">
                        {Math.max(0, Math.floor(boss.currentHealth))}/{boss.health}
                      </p>
                    </div>
                  </div>

                  <div className="hud-meter mt-3 h-2.5 sm:mt-4 sm:h-3">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 via-orange-400 to-amber-300"
                      style={{ width: `${bossHpPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="mt-auto flex flex-col gap-2.5 md:flex-row md:items-end md:justify-between">
              <div className="flex flex-col gap-3">
                {activePowerUps.length > 0 && (
                  <div className="retro-panel pointer-events-auto max-w-[15rem] sm:max-w-xs p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[9px] uppercase tracking-[0.22em] text-slate-400 sm:text-[10px] sm:tracking-[0.28em]">Active Boosts</p>
                      <span className="rounded-full border border-amber-300/20 bg-amber-400/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-200 sm:text-[10px] sm:tracking-[0.22em]">
                        {activePowerUps.length} Online
                      </span>
                    </div>

                    <div className="mt-2.5 space-y-2">
                      {visiblePowerUps.map((powerUp) => (
                        <div key={powerUp.id} className="flex items-center justify-between gap-3 rounded-[18px] border border-white/10 bg-white/5 px-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-white sm:text-sm">{powerUp.name}</p>
                            {!isCompactViewport && (
                              <p className="text-[11px] text-slate-400">{powerUp.description}</p>
                            )}
                          </div>
                          <span className="text-xs font-bold sm:text-sm" style={{ color: powerUp.color }}>
                            {Math.ceil((powerUp.remainingTime || 0) / 1000)}s
                          </span>
                        </div>
                      ))}
                      {hiddenPowerUpCount > 0 && (
                        <div className="rounded-[18px] border border-dashed border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] uppercase tracking-[0.18em] text-slate-400">
                          +{hiddenPowerUpCount} more active
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {isMobileViewport && (
                  <div className="retro-panel pointer-events-auto max-w-[13.5rem] px-3 py-2.5 text-xs text-cyan-100/85">
                    Drag to steer. Hold fire to keep the stream locked in.
                  </div>
                )}
              </div>

              {isMobileViewport && (
                <div className="pointer-events-auto flex items-end gap-2">
                  {weapons.length > 1 && (
                    <button type="button" className="retro-button retro-button-secondary min-h-12 px-3 text-[11px] tracking-[0.14em]" onClick={quickSwitchWeapon}>
                      Cycle
                    </button>
                  )}
                  <button type="button" className="retro-button retro-button-secondary min-h-12 px-3 text-[11px] tracking-[0.14em]" onClick={toggleWeaponMenu}>
                    Arsenal
                  </button>
                  <button
                    type="button"
                    className="retro-button retro-button-primary h-16 w-16 text-[11px] font-black uppercase tracking-[0.14em]"
                    onPointerDown={startContinuousFire}
                    onPointerUp={stopContinuousFire}
                    onPointerLeave={stopContinuousFire}
                    onPointerCancel={stopContinuousFire}
                  >
                    Fire
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {currentGameState?.weaponMenuOpen && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/65 px-4 py-6 backdrop-blur-xl">
          <div className="retro-panel pointer-events-auto w-full max-w-6xl p-5 sm:p-6 lg:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.34em] text-cyan-200/70">Arsenal Bay</p>
                <h2 className="mt-2 text-3xl font-black tracking-[0.14em] text-white sm:text-4xl">WEAPON SELECT</h2>
                <p className="mt-2 max-w-2xl text-sm text-slate-300 sm:text-base">
                  Tune the ship for the next exchange. Every weapon now respects its own cadence, energy draw, and rarity profile.
                </p>
              </div>

              <button type="button" className="retro-button retro-button-secondary self-start sm:self-auto" onClick={closeWeaponMenu}>
                Return to Combat
              </button>
            </div>

            <div className="mt-6 grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
              {weapons.map((weapon, index) => {
                const isActive = index === player?.currentWeapon;
                const isSelected = index === currentGameState.selectedWeaponIndex;

                return (
                  <button
                    key={`${weapon.name}-${index}`}
                    type="button"
                    onClick={() => selectWeaponFromInventory(index)}
                    className={`rounded-[28px] border p-4 text-left transition sm:p-5 ${
                      isActive
                        ? 'border-cyan-300/45 bg-cyan-400/12 shadow-[0_0_0_1px_rgba(103,232,249,0.08),0_22px_45px_rgba(14,116,144,0.18)]'
                        : isSelected
                          ? 'border-amber-300/40 bg-amber-400/10'
                          : 'border-white/10 bg-slate-950/55 hover:border-cyan-300/25 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">
                          {isActive ? 'Equipped' : isSelected ? 'Highlighted' : `Slot ${index + 1}`}
                        </p>
                        <h3 className="mt-2 truncate text-xl font-bold text-white">{sanitizeLabel(weapon.name, 'Photon Cannons', 26)}</h3>
                      </div>
                      <span className={`rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] ${getRarityAccent(weapon.rarity)}`}>
                        {weapon.rarity}
                      </span>
                    </div>

                    <p className="mt-4 text-sm text-slate-300">{weapon.specialEffect}</p>

                    <div className="mt-5 grid grid-cols-3 gap-2 text-center text-white">
                      <div className="rounded-[18px] border border-white/10 bg-white/5 px-3 py-3">
                        <p className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Damage</p>
                        <p className="mt-2 text-lg font-black">{weapon.damage.toFixed(0)}</p>
                      </div>
                      <div className="rounded-[18px] border border-white/10 bg-white/5 px-3 py-3">
                        <p className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Cadence</p>
                        <p className="mt-2 text-lg font-black">{(1000 / weapon.fireRate).toFixed(1)}/s</p>
                      </div>
                      <div className="rounded-[18px] border border-white/10 bg-white/5 px-3 py-3">
                        <p className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Energy</p>
                        <p className="mt-2 text-lg font-black">{weapon.energyCost.toFixed(0)}</p>
                      </div>
                    </div>

                    <div className="mt-4 rounded-[20px] border border-white/10 bg-white/5 px-3 py-3">
                      <p className="truncate text-sm text-slate-300">{weapon.visualEffect}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-white/10 bg-white/5 px-4 py-3 text-xs uppercase tracking-[0.24em] text-slate-300">
              <span>Keyboard shortcuts stay live: E or Tab to open, arrows to highlight, Enter to equip.</span>
              <span>Current pick: {sanitizeLabel(equippedWeapon.name, 'Photon Cannons', 24)}</span>
            </div>
          </div>
        </div>
      )}

      {currentGameState?.gamePaused && !currentGameState.weaponMenuOpen && !currentGameState.gameOver && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/60 px-4 py-6 backdrop-blur-xl">
          <div className="retro-panel pointer-events-auto w-full max-w-3xl p-6 sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.34em] text-cyan-200/70">Command Deck</p>
                <h2 className="mt-2 text-4xl font-black tracking-[0.16em] text-white">PAUSED</h2>
                <p className="mt-2 max-w-xl text-sm text-slate-300 sm:text-base">
                  Combat telemetry is frozen. Check the ship, swap hardware, then dive back in when you are ready.
                </p>
              </div>
              <span className={`rounded-full border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.28em] ${pilotRating.tone}`}>
                Pilot Rating // {pilotRating.label}
              </span>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-[24px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Score</p>
                <p className="mt-2 text-2xl font-black text-cyan-200">{(player?.score ?? 0).toLocaleString()}</p>
              </div>
              <div className="rounded-[24px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Rank</p>
                <p className="mt-2 text-2xl font-black text-emerald-200">{player?.level ?? 1}</p>
              </div>
              <div className="rounded-[24px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Enemies Down</p>
                <p className="mt-2 text-2xl font-black text-rose-200">{currentGameState.gameStats.enemiesKilled}</p>
              </div>
              <div className="rounded-[24px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Mission Time</p>
                <p className="mt-2 text-2xl font-black text-white">{missionTime}</p>
              </div>
            </div>

            <div className="mt-6 rounded-[28px] border border-white/10 bg-white/5 p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Live Weapon</p>
                  <h3 className="mt-2 text-2xl font-bold text-white">{sanitizeLabel(equippedWeapon.name, 'Photon Cannons', 26)}</h3>
                </div>
                <span className={`rounded-full border px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.24em] ${getRarityAccent(equippedWeapon.rarity)}`}>
                  {equippedWeapon.rarity}
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-[20px] border border-white/10 bg-slate-950/45 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-400">Damage</p>
                  <p className="mt-2 text-lg font-black text-white">{equippedWeapon.damage.toFixed(0)}</p>
                </div>
                <div className="rounded-[20px] border border-white/10 bg-slate-950/45 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-400">Cadence</p>
                  <p className="mt-2 text-lg font-black text-white">{(1000 / equippedWeapon.fireRate).toFixed(1)}/s</p>
                </div>
                <div className="rounded-[20px] border border-white/10 bg-slate-950/45 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-400">Energy</p>
                  <p className="mt-2 text-lg font-black text-white">{equippedWeapon.energyCost.toFixed(0)}</p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="retro-button retro-button-primary" onClick={handlePauseButton}>
                Resume Combat
              </button>
              <button type="button" className="retro-button retro-button-secondary" onClick={openWeaponMenuFromPause}>
                Open Arsenal
              </button>
              <button type="button" className="retro-button retro-button-secondary" onClick={handleRestartButton}>
                Restart Mission
              </button>
              {onExit && (
                <button type="button" className="retro-button retro-button-danger" onClick={onExit}>
                  Back to Hangar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {currentGameState?.gameOver && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 px-4 py-6 backdrop-blur-xl">
          <div className="retro-panel-danger pointer-events-auto w-full max-w-4xl p-6 sm:p-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.34em] text-orange-200/70">Mission Report</p>
                <h2 className="mt-2 text-4xl font-black tracking-[0.18em] text-orange-50 sm:text-5xl">GAME OVER</h2>
                <p className="mt-3 max-w-2xl text-sm text-slate-200/85 sm:text-base">
                  The run is over, but the telemetry is clean. Refit the loadout, tighten the route, and launch the next attempt with better discipline.
                </p>
              </div>
              <span className={`rounded-full border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.28em] ${pilotRating.tone}`}>
                Pilot Rating // {pilotRating.label}
              </span>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Final Score</p>
                <p className="mt-2 text-2xl font-black text-amber-200">{(player?.score ?? 0).toLocaleString()}</p>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Rank</p>
                <p className="mt-2 text-2xl font-black text-emerald-200">{player?.level ?? 1}</p>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Enemies Down</p>
                <p className="mt-2 text-2xl font-black text-rose-200">{currentGameState.gameStats.enemiesKilled}</p>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Bosses Broken</p>
                <p className="mt-2 text-2xl font-black text-fuchsia-200">{currentGameState.gameStats.bossesDefeated}</p>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Power-Ups</p>
                <p className="mt-2 text-2xl font-black text-cyan-200">{currentGameState.gameStats.powerUpsCollected}</p>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Shots Fired</p>
                <p className="mt-2 text-2xl font-black text-white">{currentGameState.gameStats.shotsFired}</p>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Damage Dealt</p>
                <p className="mt-2 text-2xl font-black text-orange-200">{currentGameState.gameStats.damageDealt.toLocaleString()}</p>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 px-4 py-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Mission Time</p>
                <p className="mt-2 text-2xl font-black text-white">{missionTime}</p>
              </div>
            </div>

            <div className="mt-6 rounded-[30px] border border-white/10 bg-white/5 p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Last Equipped Weapon</p>
                  <h3 className="mt-2 text-2xl font-bold text-white">{sanitizeLabel(equippedWeapon.name, 'Photon Cannons', 28)}</h3>
                </div>
                <span className={`rounded-full border px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.24em] ${getRarityAccent(equippedWeapon.rarity)}`}>
                  {equippedWeapon.rarity}
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-[20px] border border-white/10 bg-slate-950/45 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-400">Damage</p>
                  <p className="mt-2 text-lg font-black text-white">{equippedWeapon.damage.toFixed(0)}</p>
                </div>
                <div className="rounded-[20px] border border-white/10 bg-slate-950/45 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-400">Cadence</p>
                  <p className="mt-2 text-lg font-black text-white">{(1000 / equippedWeapon.fireRate).toFixed(1)}/s</p>
                </div>
                <div className="rounded-[20px] border border-white/10 bg-slate-950/45 px-4 py-3">
                  <p className="text-[10px] uppercase tracking-[0.24em] text-slate-400">Arsenal Size</p>
                  <p className="mt-2 text-lg font-black text-white">{weapons.length}</p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="retro-button retro-button-primary" onClick={handleRestartButton}>
                Retry Mission
              </button>
              {onExit && (
                <button type="button" className="retro-button retro-button-danger" onClick={onExit}>
                  Back to Hangar
                </button>
              )}
            </div>

            <p className="mt-5 text-xs uppercase tracking-[0.28em] text-slate-400">
              Keyboard shortcut remains active: press R at any time on this screen to relaunch instantly.
            </p>
          </div>
        </div>
      )}
    </div>
  );
});

GameEngine.displayName = 'GameEngine';
