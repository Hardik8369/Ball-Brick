export interface Achievement {
  id: string;
  title: string;
  description: string;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-break', title: 'First Smash', description: 'Break your first brick.' },
  { id: 'power-hunter', title: 'Power Hunter', description: 'Catch a falling power-up.' },
  { id: 'level-three', title: 'Getting Serious', description: 'Reach level 3.' },
  { id: 'campaign-clear', title: 'Wall Crusher', description: 'Clear all five levels.' },
];

const STORAGE_KEY = 'ball-brick.achievements.v1';

export function loadAchievements(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(value)) return [];
    const knownIds = new Set(ACHIEVEMENTS.map(achievement => achievement.id));
    return [...new Set(value.filter((id): id is string => typeof id === 'string' && knownIds.has(id)))];
  } catch {
    return [];
  }
}

export function saveAchievements(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Achievements remain unlocked for this visit when browser storage is unavailable.
  }
}
