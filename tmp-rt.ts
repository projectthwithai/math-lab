import { appDataRowToSnapshot, snapshotToAppDataRow, type UserAppDataRow } from '@/lib/supabase/progress';

const snap = appDataRowToSnapshot({ user_id: 'u1' });
snap.totalXp = 321;
snap.streakDays = 4;
snap.energy = 120;
snap.consecutiveCorrect = 7;
snap.clearedPatternIds = ['p1', 'p2'];
const row = snapshotToAppDataRow('u1', snap);
console.log(Object.keys(row));
const back = appDataRowToSnapshot(JSON.parse(JSON.stringify(row)) as UserAppDataRow);
console.log(back.totalXp, back.streakDays, back.energy, back.consecutiveCorrect, back.clearedPatternIds);

const legacy = appDataRowToSnapshot({
  user_id: 'u1',
  xp: 50,
  consecutive_correct: 3,
  mastered_pattern_ids: ['a'],
  custom_files: [],
} as UserAppDataRow);
console.log(legacy.totalXp, legacy.consecutiveCorrect, legacy.clearedPatternIds);
