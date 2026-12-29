export type HubLanguage = 'en' | 'fr' | 'darija';
export type CardBackId = 'zellige_gold' | 'majorelle_blue' | 'crimson_velvet' | 'atlas_emerald';
export type TableFeltId = 'emerald_zellige' | 'royal_navy' | 'sunset_mahogany';

export interface ShopItem {
  id: string;
  name: string;
  category: 'cardBack' | 'felt' | 'bundle';
  description: string;
  currency: 'coins' | 'diamonds';
  price: number;
  rewardCardBack?: CardBackId;
  rewardFelt?: TableFeltId;
  rewardCoins?: number;
}

export interface HubStats {
  rondaPlayed: number;
  rondaWins: number;
  rondaCallouts: number;
  tringaCallouts: number;
  missaSweeps: number;
  esteStrikes: number;
  bestStreak: number;
  currentStreak: number;
}

export interface HubProfileState {
  playerName: string;
  level: number;
  xp: number;
  xpToNext: number;
  coins: number;
  diamonds: number;
  language: HubLanguage;
  selectedCardBack: CardBackId;
  selectedFelt: TableFeltId;
  ownedCardBacks: CardBackId[];
  ownedFelts: TableFeltId[];
  dailyLastClaimedDate: string | null;
  dailyStreak: number;
  stats: HubStats;
  friends: Array<{ id: string; name: string; level: number; status: 'online' | 'playing' | 'away'; mode: string }>;
}

export const HUB_STORAGE_KEY = 'zanqa_hub_profile_v1';

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'cb-majorelle',
    name: 'Majorelle Cobalt',
    category: 'cardBack',
    description: 'Deep cobalt tilework card back with gilded corners.',
    currency: 'coins',
    price: 250,
    rewardCardBack: 'majorelle_blue',
  },
  {
    id: 'cb-crimson',
    name: 'Marrakech Crimson',
    category: 'cardBack',
    description: 'Imperial burgundy silk weave inspired by Fez carpets.',
    currency: 'coins',
    price: 450,
    rewardCardBack: 'crimson_velvet',
  },
  {
    id: 'cb-emerald',
    name: 'Atlas Emerald',
    category: 'cardBack',
    description: 'Emerald star geometry accented in antique brass.',
    currency: 'diamonds',
    price: 25,
    rewardCardBack: 'atlas_emerald',
  },
  {
    id: 'felt-navy',
    name: 'Midnight Medina Table',
    category: 'felt',
    description: 'Velvet indigo baize with silver geometric inlay.',
    currency: 'coins',
    price: 600,
    rewardFelt: 'royal_navy',
  },
  {
    id: 'felt-mahogany',
    name: 'Sunset Cedar Table',
    category: 'felt',
    description: 'Warm amber-lit mahogany tabletop for high stakes.',
    currency: 'diamonds',
    price: 35,
    rewardFelt: 'sunset_mahogany',
  },
  {
    id: 'bundle-coins',
    name: '500 Gold Coins',
    category: 'bundle',
    description: 'Convert 20 diamonds directly into 500 coins.',
    currency: 'diamonds',
    price: 20,
    rewardCoins: 500,
  },
];

export const LEADERBOARD_ENTRIES = [
  { rank: 1, name: 'Amine_Casa', level: 104, wins: 318, rating: 2490 },
  { rank: 2, name: 'Salma_Rabat', level: 99, wins: 294, rating: 2415 },
  { rank: 3, name: 'Youssef_Marrakech', level: 97, wins: 271, rating: 2360 },
  { rank: 4, name: 'Hamza_Tanger', level: 93, wins: 248, rating: 2295 },
  { rank: 5, name: 'Kenza_Fes', level: 89, wins: 215, rating: 2210 },
  { rank: 6, name: 'Redouane_Agadir', level: 85, wins: 192, rating: 2140 },
];

export function createDefaultHubProfile(): HubProfileState {
  return {
    playerName: 'ZANQA',
    level: 96,
    xp: 720,
    xpToNext: 1000,
    coins: 1200,
    diamonds: 80,
    language: 'en',
    selectedCardBack: 'zellige_gold',
    selectedFelt: 'emerald_zellige',
    ownedCardBacks: ['zellige_gold'],
    ownedFelts: ['emerald_zellige'],
    dailyLastClaimedDate: null,
    dailyStreak: 0,
    stats: {
      rondaPlayed: 14,
      rondaWins: 9,
      rondaCallouts: 18,
      tringaCallouts: 2,
      missaSweeps: 7,
      esteStrikes: 11,
      bestStreak: 4,
      currentStreak: 2,
    },
    friends: [
      { id: 'f1', name: 'Amine', level: 94, status: 'online', mode: 'RONDA Lobby' },
      { id: 'f2', name: 'Salma', level: 91, status: 'playing', mode: 'RONDA 2v2' },
      { id: 'f3', name: 'Mehdi', level: 88, status: 'online', mode: 'Shoot Room' },
      { id: 'f4', name: 'Kenza', level: 82, status: 'away', mode: 'Offline' },
    ],
  };
}

export function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function canClaimDailyReward(profile: HubProfileState): boolean {
  return profile.dailyLastClaimedDate !== getTodayKey();
}

export function claimDailyReward(profile: HubProfileState): HubProfileState {
  if (!canClaimDailyReward(profile)) return profile;
  const nextStreak = Math.min(7, profile.dailyStreak + 1);
  const coinBonus = 150 + nextStreak * 50;
  const diamondBonus = nextStreak >= 7 ? 25 : 5;
  return {
    ...profile,
    coins: profile.coins + coinBonus,
    diamonds: profile.diamonds + diamondBonus,
    dailyLastClaimedDate: getTodayKey(),
    dailyStreak: nextStreak,
  };
}

export function applyMatchReward(
  profile: HubProfileState,
  opts: {
    won: boolean;
    entryFee: number;
    rondas: number;
    tringas: number;
    missas: number;
    estes: number;
  }
): HubProfileState {
  const coinGain = opts.won ? Math.max(120, opts.entryFee * 2 + 100) : 35;
  const diamondGain = opts.won ? 4 : 1;
  const xpGain = opts.won ? 240 : 95;
  let nextXp = profile.xp + xpGain;
  let nextLevel = profile.level;
  let nextXpToNext = profile.xpToNext;
  while (nextXp >= nextXpToNext) {
    nextXp -= nextXpToNext;
    nextLevel += 1;
    nextXpToNext = Math.round(nextXpToNext * 1.05);
  }
  const currentStreak = opts.won ? profile.stats.currentStreak + 1 : 0;
  return {
    ...profile,
    level: nextLevel,
    xp: nextXp,
    xpToNext: nextXpToNext,
    coins: profile.coins + coinGain,
    diamonds: profile.diamonds + diamondGain,
    stats: {
      rondaPlayed: profile.stats.rondaPlayed + 1,
      rondaWins: profile.stats.rondaWins + (opts.won ? 1 : 0),
      rondaCallouts: profile.stats.rondaCallouts + opts.rondas,
      tringaCallouts: profile.stats.tringaCallouts + opts.tringas,
      missaSweeps: profile.stats.missaSweeps + opts.missas,
      esteStrikes: profile.stats.esteStrikes + opts.estes,
      bestStreak: Math.max(profile.stats.bestStreak, currentStreak),
      currentStreak,
    },
  };
}

export function loadHubProfile(): HubProfileState {
  if (typeof window === 'undefined') return createDefaultHubProfile();
  try {
    const raw = localStorage.getItem(HUB_STORAGE_KEY);
    if (!raw) return createDefaultHubProfile();
    const parsed = JSON.parse(raw) as Partial<HubProfileState>;
    const def = createDefaultHubProfile();
    return {
      ...def,
      ...parsed,
      ownedCardBacks: Array.isArray(parsed.ownedCardBacks) && parsed.ownedCardBacks.length > 0
        ? parsed.ownedCardBacks
        : def.ownedCardBacks,
      ownedFelts: Array.isArray(parsed.ownedFelts) && parsed.ownedFelts.length > 0
        ? parsed.ownedFelts
        : def.ownedFelts,
      stats: { ...def.stats, ...(parsed.stats || {}) },
      friends: Array.isArray(parsed.friends) && parsed.friends.length > 0 ? parsed.friends : def.friends,
    };
  } catch {
    return createDefaultHubProfile();
  }
}

export function saveHubProfile(profile: HubProfileState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HUB_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}
