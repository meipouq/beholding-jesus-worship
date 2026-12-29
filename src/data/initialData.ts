import {
  TeamMember,
  SongCategory,
  Song,
  ServiceLineup,
  Rehearsal,
  NotificationItem,
  TeamActivity,
} from '../types';

export const INITIAL_MEMBERS: TeamMember[] = [];

export const INITIAL_CATEGORIES: SongCategory[] = [
  { id: 'cat-1', name: 'Joyful', is_default: true },
  { id: 'cat-2', name: 'Fast Praise', is_default: true },
  { id: 'cat-3', name: 'Slow Worship', is_default: true },
  { id: 'cat-4', name: 'Solemn', is_default: true },
  { id: 'cat-5', name: 'Hymns', is_default: true },
  { id: 'cat-6', name: 'Intimate Worship', is_default: true },
  { id: 'cat-7', name: 'Uplifting', is_default: true },
  { id: 'cat-8', name: 'Thanksgiving', is_default: true },
  { id: 'cat-9', name: 'Tagalog Worship', is_default: true },
  { id: 'cat-10', name: 'English Worship', is_default: true },
];

export const INITIAL_SONGS: Song[] = [];

export const INITIAL_LINEUPS: ServiceLineup[] = [];

export const INITIAL_REHEARSALS: Rehearsal[] = [];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];

export const INITIAL_ACTIVITIES: TeamActivity[] = [];
