import React, { useRef, useState } from 'react';
import {
  Activity,
  Bomb,
  Clover,
  Crosshair,
  Gauge,
  HeartPulse,
  Infinity,
  Layers3,
  Shield,
  Sparkles,
  TimerReset,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { GameEngine, GameEngineHandle } from '../components/GameEngine';
import { AIService } from '../services/AIService';
import { POWER_UPS, type PowerUp, type PowerUpEffect } from '../services/PowerUps';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';

type BoosterCategory = 'Offense' | 'Defense' | 'Mobility' | 'Recovery' | 'Utility';

const BOOSTER_CATEGORY_META: Array<{
  category: BoosterCategory;
  title: string;
  description: string;
}> = [
  {
    category: 'Offense',
    title: 'Offense Systems',
    description: 'Burst damage, multi-shot pressure, and sustained fire upgrades for aggressive pilots.',
  },
  {
    category: 'Defense',
    title: 'Defense Matrix',
    description: 'Shield layers, armor plating, and survivability tools for hard encounters.',
  },
  {
    category: 'Mobility',
    title: 'Mobility Suite',
    description: 'Speed and battlefield control modules that keep the ship one step ahead.',
  },
  {
    category: 'Recovery',
    title: 'Recovery Bay',
    description: 'Emergency repairs and reactor refills that stabilize a failing run.',
  },
  {
    category: 'Utility',
    title: 'Utility Protocols',
    description: 'Rare tactical modifiers that reshape the pace and reward curve of a mission.',
  },
];

const BOOSTER_RARITY_ORDER: Record<PowerUp['rarity'], number> = {
  legendary: 0,
  epic: 1,
  rare: 2,
  common: 3,
};

const BOOSTER_ENTRIES = Object.values(POWER_UPS).sort((left, right) => {
  const rarityDelta = BOOSTER_RARITY_ORDER[left.rarity] - BOOSTER_RARITY_ORDER[right.rarity];
  if (rarityDelta !== 0) {
    return rarityDelta;
  }

  return left.name.localeCompare(right.name);
});

const getBoosterCategory = (powerUp: PowerUp): BoosterCategory => {
  switch (powerUp.effect.type) {
    case 'damage_boost':
    case 'rapid_fire':
    case 'multi_shot':
    case 'ammo_infinite':
    case 'weapon_cycle':
      return 'Offense';
    case 'shield':
    case 'armor_plating':
    case 'invincibility':
      return 'Defense';
    case 'speed_boost':
    case 'time_slow':
      return 'Mobility';
    case 'health_restore':
    case 'energy_boost':
    case 'shield_regen':
      return 'Recovery';
    case 'luck_boost':
      return 'Utility';
    default:
      return 'Utility';
  }
};

const getBoosterIcon = (effectType: PowerUpEffect['type']): LucideIcon => {
  switch (effectType) {
    case 'damage_boost':
      return Crosshair;
    case 'speed_boost':
      return Gauge;
    case 'shield':
      return Shield;
    case 'rapid_fire':
      return Bomb;
    case 'multi_shot':
      return Layers3;
    case 'health_restore':
      return HeartPulse;
    case 'energy_boost':
      return Zap;
    case 'invincibility':
      return Sparkles;
    case 'time_slow':
      return Activity;
    case 'shield_regen':
      return TimerReset;
    case 'ammo_infinite':
      return Infinity;
    case 'luck_boost':
      return Clover;
    case 'weapon_cycle':
      return Layers3;
    case 'armor_plating':
      return Shield;
    default:
      return Sparkles;
  }
};

const getRarityClasses = (rarity: PowerUp['rarity']) => {
  switch (rarity) {
    case 'legendary':
      return 'border-amber-300/30 bg-amber-400/10 text-amber-100';
    case 'epic':
      return 'border-fuchsia-300/30 bg-fuchsia-400/10 text-fuchsia-100';
    case 'rare':
      return 'border-cyan-300/30 bg-cyan-400/10 text-cyan-100';
    default:
      return 'border-white/15 bg-white/10 text-slate-100';
  }
};

const formatDuration = (powerUp: PowerUp) => {
  if (powerUp.type === 'permanent' || !powerUp.duration) {
    return 'Instant';
  }

  return `${Math.round(powerUp.duration / 1000)}s`;
};

const Index = () => {
  const [gameStarted, setGameStarted] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const gameEngineRef = useRef<GameEngineHandle | null>(null);

  const boosterGroups = BOOSTER_CATEGORY_META.map((section) => ({
    ...section,
    boosters: BOOSTER_ENTRIES.filter((powerUp) => getBoosterCategory(powerUp) === section.category),
  })).filter((section) => section.boosters.length > 0);

  const startGame = () => {
    const trimmedApiKey = apiKey.trim();

    if (!trimmedApiKey) {
      toast.error('Please enter your Gemini API key to start the game');
      return;
    }

    AIService.initialize(trimmedApiKey);
    setGameStarted(true);
    toast.success('Welcome to AI Nexus: Starship Commander!');
  };

  const resetGame = () => {
    setGameStarted(false);
    if (gameEngineRef.current) {
      gameEngineRef.current.destroy();
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[radial-gradient(circle_at_top,#1d2a63_0%,#0f172a_38%,#020617_100%)] text-white">
      {!gameStarted ? (
        <div className="relative min-h-screen overflow-hidden">
          <div className="pointer-events-none absolute inset-0 opacity-60">
            <div className="absolute left-[8%] top-20 h-44 w-44 rounded-full bg-cyan-500/12 blur-3xl" />
            <div className="absolute right-[10%] top-36 h-56 w-56 rounded-full bg-fuchsia-500/10 blur-3xl" />
            <div className="absolute bottom-12 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-amber-400/10 blur-3xl" />
          </div>

          <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(22rem,0.8fr)]">
              <Card className="border-cyan-400/20 bg-slate-950/55 backdrop-blur-xl">
                <CardHeader className="space-y-5 pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="border-cyan-300/30 bg-cyan-400/10 text-cyan-100">
                      AI-Driven Combat
                    </Badge>
                    <Badge variant="outline" className="border-fuchsia-300/30 bg-fuchsia-400/10 text-fuchsia-100">
                      Dynamic Bosses
                    </Badge>
                    <Badge variant="outline" className="border-amber-300/30 bg-amber-400/10 text-amber-100">
                      14 Boosters
                    </Badge>
                  </div>

                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.38em] text-cyan-200/70">
                      Mission Briefing
                    </p>
                    <CardTitle className="max-w-4xl text-4xl font-black tracking-[0.12em] text-white sm:text-5xl">
                      STARSHIP COMMANDER
                    </CardTitle>
                    <p className="max-w-3xl text-sm leading-7 text-slate-300 sm:text-base">
                      Enter a live-fire sector where enemy formations, weapons, and bosses are generated in real time.
                      Study the booster catalog before launch so every pickup in combat becomes an informed decision
                      instead of a random guess.
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="rounded-[28px] border border-white/10 bg-white/5 p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.3em] text-slate-400">
                      Flight Intel
                    </p>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-[22px] border border-white/10 bg-slate-950/45 p-4">
                        <p className="text-[11px] uppercase tracking-[0.22em] text-slate-400">Boss AI</p>
                        <p className="mt-2 text-sm leading-6 text-slate-200">
                          Expect adaptive movement patterns, escalating phases, and rotating attack styles.
                        </p>
                      </div>
                      <div className="rounded-[22px] border border-white/10 bg-slate-950/45 p-4">
                        <p className="text-[11px] uppercase tracking-[0.22em] text-slate-400">Weapon Forge</p>
                        <p className="mt-2 text-sm leading-6 text-slate-200">
                          New weapon drops can completely change energy management, fire cadence, and boss pressure.
                        </p>
                      </div>
                      <div className="rounded-[22px] border border-white/10 bg-slate-950/45 p-4">
                        <p className="text-[11px] uppercase tracking-[0.22em] text-slate-400">Controls</p>
                        <p className="mt-2 text-sm leading-6 text-slate-200">
                          `WASD` or arrows to move, `space` to fire, `E` or `Tab` for the arsenal, `P` to pause.
                        </p>
                      </div>
                      <div className="rounded-[22px] border border-white/10 bg-slate-950/45 p-4">
                        <p className="text-[11px] uppercase tracking-[0.22em] text-slate-400">Mobile Play</p>
                        <p className="mt-2 text-sm leading-6 text-slate-200">
                          Drag to steer, use the compact arsenal controls, and hold the fire button for sustained output.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[28px] border border-white/10 bg-white/5 p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.3em] text-slate-400">
                      Booster Doctrine
                    </p>
                    <div className="mt-4 space-y-3 text-sm leading-6 text-slate-200">
                      <p>
                        Common boosters stabilize the run, rare boosters create tactical spikes, epic boosters let you
                        reshape tempo, and legendary modules are designed to flip losing fights.
                      </p>
                      <p>
                        Permanent boosters restore critical resources immediately. Temporary boosters create timing
                        windows, which means the best pilots plan their route and boss engagement around their uptime.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-fuchsia-400/20 bg-slate-950/60 backdrop-blur-xl">
                <CardHeader className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.34em] text-fuchsia-200/70">
                        Launch Console
                      </p>
                      <CardTitle className="mt-2 text-3xl font-black tracking-[0.1em] text-white">
                        Mission Setup
                      </CardTitle>
                    </div>
                    <Badge variant="outline" className="border-emerald-300/30 bg-emerald-400/10 text-emerald-100">
                      Session Key
                    </Badge>
                  </div>
                  <p className="text-sm leading-7 text-slate-300">
                    Insert your Gemini API key to enable live boss, weapon, and encounter generation. The key is only
                    used for the current play session on this device.
                  </p>
                </CardHeader>

                <CardContent className="space-y-5">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-200">
                      Gemini API Key
                    </label>
                    <Input
                      type="password"
                      placeholder="Paste your Gemini API key"
                      value={apiKey}
                      onChange={(event) => setApiKey(event.target.value)}
                      className="border-slate-600 bg-slate-800/70 text-white placeholder:text-slate-500"
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          startGame();
                        }
                      }}
                    />
                    <p className="text-xs leading-6 text-slate-400">
                      Need a key? Create one in{' '}
                      <a
                        href="https://makersuite.google.com/app/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-fuchsia-300 underline decoration-fuchsia-400/50 underline-offset-4 hover:text-fuchsia-200"
                      >
                        Google AI Studio
                      </a>
                      .
                    </p>
                  </div>

                  <div className="rounded-[26px] border border-white/10 bg-white/5 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
                      Pre-Flight Checklist
                    </p>
                    <div className="mt-3 space-y-2 text-sm text-slate-200">
                      <p>1. Review the booster codex below so drop decisions are instant.</p>
                      <p>2. Keep energy in reserve before major boss phases.</p>
                      <p>3. Use the arsenal menu when a new weapon changes your optimal range.</p>
                    </div>
                  </div>

                  <Button
                    onClick={startGame}
                    className="h-12 w-full rounded-full bg-gradient-to-r from-fuchsia-600 via-violet-600 to-cyan-600 text-sm font-bold uppercase tracking-[0.22em] text-white hover:from-fuchsia-500 hover:via-violet-500 hover:to-cyan-500"
                  >
                    Launch Mission
                  </Button>
                </CardContent>
              </Card>
            </div>

            <Card className="border-cyan-400/15 bg-slate-950/55 backdrop-blur-xl">
              <CardHeader className="space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.34em] text-cyan-200/70">
                      Booster Codex
                    </p>
                    <CardTitle className="mt-2 text-3xl font-black tracking-[0.08em] text-white">
                      Know Every Pickup Before The Fight Starts
                    </CardTitle>
                  </div>
                  <p className="max-w-2xl text-sm leading-7 text-slate-300">
                    Every active booster below is pulled directly from the game data. If a module exists in the run,
                    it is documented here with its role, duration, and battlefield impact.
                  </p>
                </div>
              </CardHeader>

              <CardContent>
                <ScrollArea className="h-[60rem] pr-4 sm:h-[54rem] lg:h-[42rem]">
                  <div className="space-y-6">
                    {boosterGroups.map((section) => (
                      <section key={section.category} className="space-y-4">
                        <div className="flex flex-col gap-2 border-b border-white/10 pb-3 lg:flex-row lg:items-end lg:justify-between">
                          <div>
                            <h3 className="text-xl font-bold text-white">{section.title}</h3>
                            <p className="mt-1 text-sm text-slate-400">{section.description}</p>
                          </div>
                          <Badge
                            variant="outline"
                            className="w-fit border-white/10 bg-white/5 text-slate-200"
                          >
                            {section.boosters.length} modules
                          </Badge>
                        </div>

                        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                          {section.boosters.map((powerUp) => {
                            const BoosterIcon = getBoosterIcon(powerUp.effect.type);

                            return (
                              <div
                                key={powerUp.id}
                                className="rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(15,23,42,0.92),rgba(2,6,23,0.82))] p-5 shadow-[0_20px_50px_rgba(2,6,23,0.35)]"
                              >
                                <div className="flex items-start justify-between gap-4">
                                  <div
                                    className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10"
                                    style={{ backgroundColor: `${powerUp.color}20`, color: powerUp.color }}
                                  >
                                    <BoosterIcon className="h-6 w-6" />
                                  </div>
                                  <div className="flex flex-wrap justify-end gap-2">
                                    <Badge
                                      variant="outline"
                                      className={getRarityClasses(powerUp.rarity)}
                                    >
                                      {powerUp.rarity}
                                    </Badge>
                                    <Badge
                                      variant="outline"
                                      className="border-white/10 bg-white/5 text-slate-200"
                                    >
                                      {powerUp.type}
                                    </Badge>
                                  </div>
                                </div>

                                <div className="mt-4 space-y-2">
                                  <div className="flex items-center justify-between gap-3">
                                    <h4 className="text-lg font-bold text-white">{powerUp.name}</h4>
                                    <span className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
                                      {formatDuration(powerUp)}
                                    </span>
                                  </div>
                                  <p className="text-sm leading-6 text-slate-300">
                                    {powerUp.description}
                                  </p>
                                </div>

                                <div className="mt-4 rounded-[20px] border border-white/10 bg-white/5 px-4 py-3">
                                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                                    Tactical Use
                                  </p>
                                  <p className="mt-2 text-sm leading-6 text-slate-200">
                                    {section.category === 'Offense' &&
                                      'Use it when you can stay on target and convert uptime into direct damage.'}
                                    {section.category === 'Defense' &&
                                      'Trigger it before a dense projectile pattern or when a boss phase is about to spike.'}
                                    {section.category === 'Mobility' &&
                                      'Best used to reposition, outrun pattern locks, or create a clean firing lane.'}
                                    {section.category === 'Recovery' &&
                                      'Take it immediately when your next exchange could drain hull or reactor reserves.'}
                                    {section.category === 'Utility' &&
                                      'Treat it as a tempo tool that improves drops, pacing, or decision flexibility.'}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <div className="relative">
          <GameEngine ref={gameEngineRef} onExit={resetGame} />
        </div>
      )}
    </div>
  );
};

export default Index;
