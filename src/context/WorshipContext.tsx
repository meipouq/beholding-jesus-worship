import React, { createContext, useContext, useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  TeamMember,
  SongCategory,
  Song,
  ServiceLineup,
  Rehearsal,
  Task,
  Announcement,
  NotificationItem,
  TeamActivity,
  WorshipResource
} from '../types';
import { StorageService } from '../services/storage';
import { pullAllFromSupabase, syncRecordToSupabase, deleteRecordFromSupabase, deleteTeamMemberPermanently, getSupabase } from '../services/supabase';
import { AuthService, account, AccessInfo, SessionExpired } from '../services/auth';
import { parseServiceDateTime } from '../utils/serviceSchedule';
import { dispatchPushBroadcast } from '../services/pushNotifications';

export type AppModule = 
  | 'admin'
  | 'dashboard'
  | 'songs'
  | 'vocalists'
  | 'lineups'
  | 'rehearsals'
  | 'tasks'
  | 'announcements'
  | 'resources';

interface WorshipContextType {
  isOnline: boolean;
  canManage: boolean;
  accessInfo: AccessInfo | null;
  refreshAccess: () => void;
  // Navigation & View State
  activeModule: AppModule;
  setActiveModule: (module: AppModule) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;

  // Active User / Auth Portal
  currentUser: TeamMember;
  setCurrentUser: (member: TeamMember) => void;
  isAuthenticated: boolean;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  isUserModalOpen: boolean; // Alias for backward compatibility
  setIsUserModalOpen: (open: boolean) => void;
  loginUser: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  registerUser: (data: {
    username: string;
    fullName: string;
    password: string;
    roleTitle?: string;
    vocalRange?: TeamMember['vocal_range'];
    instrument?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  logoutUser: () => void;

  // Modals & Players
  activeVideo: { title: string; url: string } | null;
  playVideo: (title: string, url: string) => void;
  closeVideo: () => void;
  activeSongChords: Song | null;
  openChords: (song: Song) => void;
  closeChords: () => void;

  // Songs & Categories
  songs: Song[];
  categories: SongCategory[];
  saveSong: (song: Song) => void;
  deleteSong: (id: string) => void;
  saveCategory: (category: SongCategory) => void;
  deleteCategory: (id: string) => void;
  checkDuplicateSong: (title: string, artist: string, currentId?: string) => Song | undefined;

  // Vocalists & Vocal Keys
  members: TeamMember[];
  saveMember: (member: TeamMember) => void;
  deleteMember: (id: string) => void;
  updateVocalKey: (songId: string, vocalistId: string, key: string) => void;

  // Service Lineups
  lineups: ServiceLineup[];
  activeLineupId: string | null;
  setActiveLineupId: (id: string | null) => void;
  shouldOpenLineupBuilder: boolean;
  openCreateLineup: () => void;
  clearOpenLineupBuilder: () => void;
  saveLineup: (lineup: ServiceLineup, notify?: boolean) => void;
  deleteLineup: (id: string) => void;
  duplicateLineup: (id: string) => ServiceLineup;
  cancelLineup: (id: string) => void;
  publishLineup: (id: string) => void;
  completeLineup: (id: string) => void;

  // Rehearsals & Schedule
  rehearsals: Rehearsal[];
  saveRehearsal: (rehearsal: Rehearsal) => void;
  deleteRehearsal: (id: string) => void;
  updateRsvp: (rehearsalId: string, memberId: string, status: 'going' | 'maybe' | 'cant_go') => void;

  // Tasks
  tasks: Task[];
  saveTask: (task: Task) => void;
  deleteTask: (id: string) => void;
  toggleTaskStatus: (id: string) => void;

  // Announcements
  announcements: Announcement[];
  saveAnnouncement: (announcement: Announcement) => void;
  deleteAnnouncement: (id: string) => void;
  publishAnnouncement: (id: string) => void;
  unpublishAnnouncement: (id: string) => void;

  // Notifications & Activity
  notifications: NotificationItem[];
  unreadNotifCount: number;
  markNotifRead: (id: string) => void;
  markAllNotifsRead: () => void;
  activities: TeamActivity[];

  // Resources
  resources: WorshipResource[];
  saveResource: (resource: WorshipResource) => void;
  deleteResource: (id: string) => void;
}

const WorshipContext = createContext<WorshipContextType | undefined>(undefined);

export const WorshipProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeModule, setActiveModule] = useState<AppModule>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  // Authentication State
  const [currentUser, setCurrentUser] = useState<TeamMember>(() => {
    return AuthService.getSession() || StorageService.getCurrentUser();
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return !!AuthService.getSession();
  });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Modals
  const [activeVideo, setActiveVideo] = useState<{ title: string; url: string } | null>(null);
  const [activeSongChords, setActiveSongChords] = useState<Song | null>(null);

  // Entities
  const [members, setMembers] = useState<TeamMember[]>(StorageService.getMembers());
  const [categories, setCategories] = useState<SongCategory[]>(StorageService.getCategories());
  const [songs, setSongs] = useState<Song[]>(StorageService.getSongs());
  const [lineups, setLineups] = useState<ServiceLineup[]>(StorageService.getLineups());
  const [activeLineupId, setActiveLineupId] = useState<string | null>('lineup-1');
  const [shouldOpenLineupBuilder, setShouldOpenLineupBuilder] = useState(false);

  const openCreateLineup = () => {
    if (!canManage) return;
    setActiveLineupId(null);
    setShouldOpenLineupBuilder(true);
    setActiveModule('lineups');
  };

  const clearOpenLineupBuilder = () => {
    setShouldOpenLineupBuilder(false);
  };
  const [rehearsals, setRehearsals] = useState<Rehearsal[]>(StorageService.getRehearsals());
  const [tasks, setTasks] = useState<Task[]>(StorageService.getTasks());
  const [announcements, setAnnouncements] = useState<Announcement[]>(StorageService.getAnnouncements());
  const [notifications, setNotifications] = useState<NotificationItem[]>(StorageService.getNotifications());
  const [activities, setActivities] = useState<TeamActivity[]>(StorageService.getActivities());
  const [resources, setResources] = useState<WorshipResource[]>(StorageService.getResources());


  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    update();
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // Administrative rights are never restored from a cached profile.
  const [accessInfo, setAccessInfo] = useState<AccessInfo | null>(null);
  const [revision, refreshAccess] = React.useReducer((x:number) => x+1, 0);
  const unreadNotifCount = notifications.filter(n => !n.is_read).length + (accessInfo?.pending || 0);
  const canManage = isOnline && (accessInfo?.access === 'owner' || accessInfo?.access === 'admin');
  useEffect(() => {
    if (!isOnline || !isAuthenticated) { setAccessInfo(null); return; }
    let live = true;
    const verify = async () => {
      try {
        const next = await account<AccessInfo>('me');
        if (!live) return;
        if (next.profile.id !== currentUser.id) { logoutUser(); return; }
        setAccessInfo(next);
      } catch (e) {
        if (!live) return;
        setAccessInfo(null);
        if (e instanceof SessionExpired) logoutUser();
      }
    };
    void verify();
    const timer = setInterval(() => { if (!document.hidden) void verify(); }, 30000);
    window.addEventListener('focus',verify);
    return () => { live=false; clearInterval(timer); window.removeEventListener('focus',verify); };
  }, [isOnline,isAuthenticated,currentUser.id,revision]);

  // Multi-device real-time sync with Supabase
  useEffect(() => {
    if (!isOnline || !isAuthenticated || !accessInfo) return;
    let lastPullTime = 0;

    // 1. Initial & On-Demand Pull
    const syncAll = (force = false) => {
      // Prevent background egress: do not pull if the tab/app is minimized or hidden unless forced
      if (!force && typeof document !== 'undefined' && document.hidden) {
        return;
      }

      // Throttle pulls to at most once every 10 seconds unless forced by a realtime event
      const now = Date.now();
      if (!force && now - lastPullTime < 10000) {
        return;
      }
      lastPullTime = now;

      pullAllFromSupabase().then((res) => {
        if (res.success) {
          setMembers(StorageService.getMembers());
          setCategories(StorageService.getCategories());
          setSongs(StorageService.getSongs());
          setLineups(StorageService.getLineups());
          setRehearsals(StorageService.getRehearsals());
          setTasks(StorageService.getTasks());
          setAnnouncements(StorageService.getAnnouncements());
        }
      }).catch((err) => {
        console.warn('Supabase sync note:', err);
      });
    };

    // Initial sync
    syncAll(true);

    // 2. Subscribe to Supabase Realtime channel for instant broadcast across devices
    // Realtime uses lightweight WebSocket events with near-zero egress
    const client = getSupabase();
    let channel: any = null;
    if (client) {
      try {
        channel = client
          .channel('worship-team-realtime')
          .on('postgres_changes', { event: '*', schema: 'public' }, () => {
            syncAll(true);
          })
          .subscribe();
      } catch (e) {
        console.warn('Realtime subscription error:', e);
      }
    }

    // 3. Smart visibility & focus sync (syncs when user returns to this tab)
    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        const now = Date.now();
        if (now - lastPullTime > 30000) {
          syncAll(true);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    // 4. Relaxed 2-minute fallback poll (ONLY runs if tab is active/visible, NEVER in background)
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        syncAll(false);
      }
    }, 120000);

    // 5. Automatic Service Expiration & Upcoming Rotation Watcher
    const checkServiceExpiration = () => {
      if (!canManage) return;
      const now = new Date();
      let hasChanges = false;
      const currentLineups = StorageService.getLineups();

      const updatedList = currentLineups.map(l => {
        if (l.status === 'published' || l.status === 'upcoming' || l.status === 'ongoing') {
          const { endDate } = parseServiceDateTime(l.service_date, l.service_time);
          if (now.getTime() >= endDate.getTime()) {
            hasChanges = true;
            const updated: ServiceLineup = {
              ...l,
              status: 'completed',
              updated_at: new Date().toISOString()
            };
            syncRecordToSupabase('service_lineups', updated);
            return updated;
          }
        }
        return l;
      });

      if (hasChanges) {
        StorageService.setLineups(updatedList);
        setLineups(updatedList);
      }
    };

    const rotationInterval = setInterval(checkServiceExpiration, 10000);

    return () => {
      clearInterval(interval);
      clearInterval(rotationInterval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      if (client && channel) {
        client.removeChannel(channel);
      }
    };
  }, [isOnline,isAuthenticated,accessInfo?.access,revision]);

  const playVideo = (title: string, url: string) => {
    setActiveVideo({ title, url });
  };

  const closeVideo = () => {
    setActiveVideo(null);
  };

  const openChords = (song: Song) => {
    setActiveSongChords(song);
  };

  const closeChords = () => {
    setActiveSongChords(null);
  };

  const handleSetCurrentUser = (member: TeamMember) => {
    if (member.id !== currentUser.id) return;
    setCurrentUser(member);
    StorageService.setCurrentUser(member);
    AuthService.saveSession(member);
  };

  const loginUser = async (username: string, password: string) => {
    const res = await AuthService.loginUser(username, password);
    if (res.success && res.user) {
      const loggedUser = res.user;
      setCurrentUser(loggedUser);
      setIsAuthenticated(true);
      StorageService.setCurrentUser(loggedUser);
      logActivity('signed in', `@${loggedUser.username}`);
      confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });

    }
    return res;
  };

  const registerUser = async (data: {
    username: string;
    fullName: string;
    password: string;
    roleTitle?: string;
    vocalRange?: TeamMember['vocal_range'];
    instrument?: string;
  }) => {
    const res = await AuthService.registerUser(data);
    if (res.success && res.user) {
      const createdMember = res.user;
      setCurrentUser(createdMember);
      setIsAuthenticated(true);
      StorageService.setCurrentUser(createdMember);
      setMembers(StorageService.saveMember(createdMember));
      logActivity('registered new worship member', `@${createdMember.username}`);
      confetti({ particleCount: 80, spread: 80, origin: { y: 0.5 } });

    }
    return res;
  };

  const logoutUser = () => {
    setAccessInfo(null);
    setActiveModule('dashboard');
    setSearchQuery('');
    setShouldOpenLineupBuilder(false);
    setActiveSongChords(null);
    setActiveVideo(null);
    AuthService.clearSession();
    setIsAuthenticated(false);
    setIsAuthModalOpen(false);
  };

  const logActivity = (action: string, target?: string) => {
    const act: TeamActivity = {
      id: `act-${Date.now()}`,
      user_name: currentUser.name,
      user_avatar: currentUser.avatar,
      action,
      timestamp: 'Just now',
      target
    };
    const updated = StorageService.addActivity(act);
    setActivities(updated);
  };

  // Songs & Categories
  const saveSong = (song: Song) => {
    if (!canManage) return;
    const isNew = !songs.some(s => s.id === song.id);
    const updatedSong: Song = {
      ...song,
      created_by: song.created_by || currentUser.name,
      updated_by: currentUser.name,
      updated_at: new Date().toISOString()
    };
    if (isNew) {
      updatedSong.created_at = new Date().toISOString();
    }
    const updated = StorageService.saveSong(updatedSong);
    setSongs(updated);
    logActivity(isNew ? 'added song' : 'updated song', updatedSong.title);
    syncRecordToSupabase('songs', updatedSong);

    if (isNew) {
      const notif: NotificationItem = {
        id: `notif-${Date.now()}`,
        title: 'New Song Added',
        message: `${currentUser.name} added "${updatedSong.title}" by ${updatedSong.artist} (${updatedSong.category}).`,
        type: 'song',
        link_module: 'songs',
        is_read: false,
        created_at: 'Just now'
      };
      setNotifications(StorageService.addNotification(notif));
    }
  };

  const deleteSong = (id: string) => {
    if (!canManage) return;
    const song = songs.find(s => s.id === id);
    const updated = StorageService.deleteSong(id);
    setSongs(updated);
    if (song) {
      logActivity('deleted song', song.title);
    }
    deleteRecordFromSupabase('songs', id);
  };

  const saveCategory = (cat: SongCategory) => {
    if (!canManage) return;
    const updated = StorageService.saveCategory(cat);
    setCategories(updated);
    syncRecordToSupabase('song_categories', cat);
  };

  const deleteCategory = (id: string) => {
    if (!canManage) return;
    const updated = StorageService.deleteCategory(id);
    setCategories(updated);
    deleteRecordFromSupabase('song_categories', id);
  };

  const checkDuplicateSong = (title: string, artist: string, currentId?: string) => {
    const cleanTitle = title.trim().toLowerCase();
    const cleanArtist = artist.trim().toLowerCase();
    return songs.find(s => 
      s.id !== currentId &&
      s.title.trim().toLowerCase() === cleanTitle &&
      s.artist.trim().toLowerCase() === cleanArtist
    );
  };

  // Team Members
  const saveMember = async (member: TeamMember) => {
    if (!canManage) return;
    const result=await syncRecordToSupabase('team_members', member);
    if (!result.success){window.alert('Could not save. Check your connection and permission to edit this profile.');return}
    const updated = StorageService.saveMember(member);
    setMembers(updated);
    logActivity('updated team member profile', member.name);
  };

  const deleteMember = async (id: string) => {
    if (!canManage || accessInfo?.access !== 'owner') return;
    const result = await deleteTeamMemberPermanently(id);
    if (result.success) setMembers(StorageService.deleteMember(id));
    else window.alert('Linked accounts must be managed in the Admin Panel.');
  };

  const updateVocalKey = (songId: string, vocalistId: string, key: string) => {
    if (!canManage) return;
    const song = songs.find(s => s.id === songId);
    if (!song) return;
    const vocalKeys = { ...song.vocal_keys, [vocalistId]: key };
    const updatedSong = { ...song, vocal_keys: vocalKeys, updated_by: currentUser.name, updated_at: new Date().toISOString() };
    saveSong(updatedSong);
  };

  // Service Lineups
  const saveLineup = (lineup: ServiceLineup, notify = false) => {
    if (!canManage) return;
    const isNew = !lineups.some(l => l.id === lineup.id);
    const updatedLineup: ServiceLineup = {
      ...lineup,
      created_by: lineup.created_by || currentUser.name,
      updated_by: currentUser.name,
      updated_at: new Date().toISOString(),
      history: isNew
        ? [
            {
              id: `h-${Date.now()}`,
              action: 'Created worship set',
              user_name: currentUser.name,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }
          ]
        : notify
        ? [
            ...(lineup.history || []),
            {
              id: `h-${Date.now()}`,
              action: lineup.status === 'published' ? 'Published worship set' : 'Updated lineup',
              user_name: currentUser.name,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }
          ]
        : (lineup.history || [])
    };
    if (isNew) {
      updatedLineup.created_at = new Date().toISOString();
    }
    const updated = StorageService.saveLineup(updatedLineup);
    setLineups(updated);
    if (isNew || notify) {
      logActivity(isNew ? 'created service lineup' : 'saved service lineup', updatedLineup.title);
    }
    syncRecordToSupabase('service_lineups', updatedLineup);

    if (notify) {
      const notif: NotificationItem = {
        id: `notif-${Date.now()}`,
        title: updatedLineup.status === 'published' ? 'Service Lineup Published!' : 'Lineup Updated',
        message: `${updatedLineup.title} for ${updatedLineup.service_date} (${updatedLineup.songs.length} songs) posted by ${currentUser.name}.`,
        type: 'lineup',
        link_module: 'lineups',
        is_read: false,
        created_at: 'Just now'
      };
      setNotifications(StorageService.addNotification(notif));

      // Trigger Web Push notification for mobile lock-screen & home-screen alerts
      if (updatedLineup.status === 'published') {
        dispatchPushBroadcast({
          title: 'Service Lineup Published!',
          body: `${updatedLineup.title} for ${updatedLineup.service_date} (${updatedLineup.songs.length} songs) posted by ${currentUser.name}.`,
          url: '/?module=lineups',
          category: 'lineup'
        });
      }
    }
  };

  const deleteLineup = (id: string) => {
    if (!canManage) return;
    const updated = StorageService.deleteLineup(id);
    setLineups(updated);
    deleteRecordFromSupabase('service_lineups', id);
    if (activeLineupId === id) {
      setActiveLineupId(updated[0]?.id || null);
    }
  };

  const duplicateLineup = (id: string): ServiceLineup => {
    const currentList = StorageService.getLineups();
    if (!canManage) throw Error("Administrator access required");
    const original = currentList.find(l => l.id === id);
    if (!original) throw new Error('Lineup not found');
    const newLineup: ServiceLineup = {
      ...original,
      id: `lineup-${Date.now()}`,
      title: `${original.title} (Copy)`,
      status: 'draft',
      created_by: currentUser.name,
      updated_by: currentUser.name,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      history: [{
        id: `h-${Date.now()}`,
        action: `Duplicated from ${original.title}`,
        user_name: currentUser.name,
        timestamp: 'Just now'
      }]
    };
    const updated = StorageService.saveLineup(newLineup);
    setLineups(updated);
    setActiveLineupId(newLineup.id);
    syncRecordToSupabase('service_lineups', newLineup);
    return newLineup;
  };

  const cancelLineup = (id: string) => {
    if (!canManage) return;
    const currentList = StorageService.getLineups();
    const target = currentList.find(l => l.id === id);
    if (!target) return;
    const cleanNotes = (target.notes || '').replace(/\[COMPLETED\]\s*/g, '').trim();
    const notesWithCancelled = cleanNotes.includes('[CANCELLED]')
      ? cleanNotes
      : (cleanNotes ? `[CANCELLED] ${cleanNotes}` : '[CANCELLED]');
    const updatedLineup: ServiceLineup = {
      ...target,
      status: 'cancelled',
      notes: notesWithCancelled,
      updated_by: currentUser.name,
      updated_at: new Date().toISOString()
    };
    const updated = StorageService.saveLineup(updatedLineup);
    setLineups(updated);
    logActivity('cancelled service', updatedLineup.title);
    syncRecordToSupabase('service_lineups', updatedLineup);
  };

  const publishLineup = (id: string) => {
    if (!canManage) return;
    const currentList = StorageService.getLineups();
    const target = currentList.find(l => l.id === id);
    if (!target) return;
    const cleanNotes = (target.notes || '')
      .replace(/\[COMPLETED\]\s*/g, '')
      .replace(/\[CANCELLED\]\s*/g, '')
      .trim();
    const updatedLineup: ServiceLineup = {
      ...target,
      status: 'published',
      notes: cleanNotes,
      updated_by: currentUser.name,
      updated_at: new Date().toISOString()
    };
    const updated = StorageService.saveLineup(updatedLineup);
    setLineups(updated);
    logActivity('published service lineup', updatedLineup.title);
    syncRecordToSupabase('service_lineups', updatedLineup);

    // Broadcast Web Push alert to all team members
    dispatchPushBroadcast({
      title: 'Service Lineup Published!',
      body: `${updatedLineup.title} for ${updatedLineup.service_date} is now published by ${currentUser.name}!`,
      url: '/?module=lineups',
      category: 'lineup'
    });
  };

  const completeLineup = (id: string) => {
    if (!canManage) return;
    const currentList = StorageService.getLineups();
    const target = currentList.find(l => l.id === id);
    if (!target) return;
    const cleanNotes = (target.notes || '').replace(/\[CANCELLED\]\s*/g, '').trim();
    const notesWithCompleted = cleanNotes.includes('[COMPLETED]')
      ? cleanNotes
      : (cleanNotes ? `[COMPLETED] ${cleanNotes}` : '[COMPLETED]');
    const updatedLineup: ServiceLineup = {
      ...target,
      status: 'completed',
      notes: notesWithCompleted,
      updated_by: currentUser.name,
      updated_at: new Date().toISOString()
    };
    const updated = StorageService.saveLineup(updatedLineup);
    setLineups(updated);
    logActivity('marked service completed', updatedLineup.title);
    syncRecordToSupabase('service_lineups', updatedLineup);
  };

  // Rehearsals & RSVP
  const saveRehearsal = (rehearsal: Rehearsal) => {
    if (!canManage) return;
    const isNew = !rehearsals.some(r => r.id === rehearsal.id);
    const updatedRehearsal: Rehearsal = {
      ...rehearsal,
      created_by: rehearsal.created_by || currentUser.name
    };
    const updated = StorageService.saveRehearsal(updatedRehearsal);
    setRehearsals(updated);
    logActivity('scheduled rehearsal', rehearsal.title);
    syncRecordToSupabase('rehearsals', updatedRehearsal);

    if (isNew) {
      const notif: NotificationItem = {
        id: `notif-${Date.now()}`,
        title: 'Rehearsal Scheduled',
        message: `${rehearsal.title} on ${rehearsal.date} at ${rehearsal.start_time} (${rehearsal.venue}) by ${currentUser.name}.`,
        type: 'rehearsal',
        link_module: 'rehearsals',
        is_read: false,
        created_at: 'Just now'
      };
      setNotifications(StorageService.addNotification(notif));

      dispatchPushBroadcast({
        title: 'Rehearsal Scheduled',
        body: `${rehearsal.title} on ${rehearsal.date} at ${rehearsal.start_time} (${rehearsal.venue}) by ${currentUser.name}.`,
        url: '/?module=rehearsals',
        category: 'rehearsal'
      });
    }
  };

  const deleteRehearsal = (id: string) => {
    if (!canManage) return;
    const updated = StorageService.deleteRehearsal(id);
    setRehearsals(updated);
    deleteRecordFromSupabase('rehearsals', id);
  };

  const updateRsvp = (rehearsalId: string, memberId: string, status: 'going' | 'maybe' | 'cant_go') => {
    const rehearsal = rehearsals.find(r => r.id === rehearsalId);
    if (!rehearsal) return;
    const participantIndex = rehearsal.participants.findIndex(p => p.member_id === memberId);
    let updatedParticipants = [...rehearsal.participants];
    if (participantIndex >= 0) {
      updatedParticipants[participantIndex] = {
        ...updatedParticipants[participantIndex],
        rsvp: status
      };
    } else {
      const member = members.find(m => m.id === memberId);
      if (member) {
        updatedParticipants.push({
          member_id: member.id,
          member_name: member.name,
          rsvp: status
        });
      }
    }
    if (!canManage) {
      void getSupabase()?.rpc('my_rsvp',{event_id:rehearsalId,answer:status}).then(({error})=>{if(!error)refreshAccess()});
      return;
    }
    const updatedRehearsal = {
      ...rehearsal,
      participants: updatedParticipants
    };
    saveRehearsal(updatedRehearsal);
  };

  // Tasks
  const saveTask = (task: Task) => {
    if (!canManage) return;
    const isNew = !tasks.some(t => t.id === task.id);
    const updatedTask: Task = {
      ...task,
      updated_at: new Date().toISOString()
    };
    if (isNew) {
      updatedTask.created_by = currentUser.name;
      updatedTask.created_at = new Date().toISOString();
    }
    const updated = StorageService.saveTask(updatedTask);
    setTasks(updated);
    logActivity(isNew ? 'created new task' : 'updated task', task.title);
    syncRecordToSupabase('tasks', updatedTask);

    if (isNew && task.assigned_to_id !== currentUser.id) {
      const notif: NotificationItem = {
        id: `notif-${Date.now()}`,
        title: 'Task Assigned to You',
        message: `${currentUser.name} assigned you: ${task.title}. Due ${task.due_date}.`,
        type: 'task',
        link_module: 'tasks',
        is_read: false,
        created_at: 'Just now'
      };
      setNotifications(StorageService.addNotification(notif));
    }
  };

  const deleteTask = (id: string) => {
    if (!canManage) return;
    const updated = StorageService.deleteTask(id);
    setTasks(updated);
    deleteRecordFromSupabase('tasks', id);
  };

  const toggleTaskStatus = (id: string) => {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    const nextStatus: Record<string, Task['status']> = {
      'Pending': 'In Progress',
      'In Progress': 'Completed',
      'Completed': 'Pending'
    };
    const updatedTask: Task = {
      ...task,
      status: nextStatus[task.status] || 'Pending',
      updated_at: new Date().toISOString()
    };
    if (updatedTask.status === 'Completed') {
      confetti({ particleCount: 50, spread: 50, origin: { y: 0.8 } });
    }
    saveTask(updatedTask);
  };

  // Announcements
  const saveAnnouncement = (ann: Announcement) => {
    if (!canManage) return;
    const isNew = !announcements.some(a => a.id === ann.id);
    const updatedAnn: Announcement = {
      ...ann,
      author_id: ann.author_id || currentUser.id,
      author_name: ann.author_name || currentUser.name,
      author_avatar: ann.author_avatar || currentUser.avatar
    };
    const updated = StorageService.saveAnnouncement(updatedAnn);
    setAnnouncements(updated);
    logActivity(isNew ? 'published announcement' : 'updated announcement', ann.title);
    syncRecordToSupabase('announcements', updatedAnn);

    if (isNew) {
      const notif: NotificationItem = {
        id: `notif-${Date.now()}`,
        title: ann.is_important ? 'Important Announcement' : 'New Announcement',
        message: `${ann.title} - posted by ${currentUser.name}`,
        type: 'announcement',
        link_module: 'announcements',
        is_read: false,
        created_at: 'Just now'
      };
      setNotifications(StorageService.addNotification(notif));

      if (updatedAnn.status === 'published') {
        dispatchPushBroadcast({
          title: ann.is_important ? 'Important Announcement' : 'New Announcement',
          body: `${ann.title} - posted by ${currentUser.name}`,
          url: '/?module=announcements',
          category: 'announcement'
        });
      }
    }
  };

  const deleteAnnouncement = (id: string) => {
    if (!canManage) return;
    const updated = StorageService.deleteAnnouncement(id);
    setAnnouncements(updated);
    deleteRecordFromSupabase('announcements', id);
  };

  const publishAnnouncement = (id: string) => {
    if (!canManage) return;
    const target = announcements.find(a => a.id === id);
    if (!target) return;
    const updatedAnn: Announcement = {
      ...target,
      status: 'published',
      updated_at: new Date().toISOString()
    };
    const updated = StorageService.saveAnnouncement(updatedAnn);
    setAnnouncements(updated);
    logActivity('published announcement', updatedAnn.title);
    syncRecordToSupabase('announcements', updatedAnn);

    dispatchPushBroadcast({
      title: updatedAnn.is_important ? 'Important Announcement' : 'New Announcement',
      body: `${updatedAnn.title} - posted by ${currentUser.name}`,
      url: '/?module=announcements',
      category: 'announcement'
    });
  };

  const unpublishAnnouncement = (id: string) => {
    if (!canManage) return;
    const target = announcements.find(a => a.id === id);
    if (!target) return;
    const updatedAnn: Announcement = {
      ...target,
      status: 'draft',
      updated_at: new Date().toISOString()
    };
    const updated = StorageService.saveAnnouncement(updatedAnn);
    setAnnouncements(updated);
    logActivity('unpublished announcement', updatedAnn.title);
    syncRecordToSupabase('announcements', updatedAnn);
  };

  // Notifications
  const markNotifRead = (id: string) => {
    const updated = StorageService.markNotificationRead(id);
    setNotifications(updated);
  };

  const markAllNotifsRead = () => {
    const updated = StorageService.markAllNotificationsRead();
    setNotifications(updated);
  };

  // Resources
  const saveResource = (res: WorshipResource) => {
    if (!canManage) return;
    const updatedResource = {
      ...res,
      uploaded_by: res.uploaded_by || currentUser.name
    };
    const updated = StorageService.saveResource(updatedResource);
    setResources(updated);
  };

  const deleteResource = (id: string) => {
    if (!canManage) return;
    const updated = StorageService.deleteResource(id);
    setResources(updated);
  };


  return (
    <WorshipContext.Provider
      value={{
        activeModule,
        setActiveModule,
        searchQuery,
        setSearchQuery,
        currentUser,
        setCurrentUser: handleSetCurrentUser,
        isAuthenticated,
        isOnline, canManage, accessInfo, refreshAccess,
        isAuthModalOpen,
        setIsAuthModalOpen,
        isUserModalOpen: isAuthModalOpen,
        setIsUserModalOpen: setIsAuthModalOpen,
        loginUser,
        registerUser,
        logoutUser,
        activeVideo,
        playVideo,
        closeVideo,
        activeSongChords,
        openChords,
        closeChords,
        songs,
        categories,
        saveSong,
        deleteSong,
        saveCategory,
        deleteCategory,
        checkDuplicateSong,
        members,
        saveMember,
        deleteMember,
        updateVocalKey,
        lineups,
        activeLineupId,
        setActiveLineupId,
        shouldOpenLineupBuilder,
        openCreateLineup,
        clearOpenLineupBuilder,
        saveLineup,
        deleteLineup,
        duplicateLineup,
        cancelLineup,
        publishLineup,
        completeLineup,
        rehearsals,
        saveRehearsal,
        deleteRehearsal,
        updateRsvp,
        tasks,
        saveTask,
        deleteTask,
        toggleTaskStatus,
        announcements,
        saveAnnouncement,
        deleteAnnouncement,
        publishAnnouncement,
        unpublishAnnouncement,
        notifications,
        unreadNotifCount,
        markNotifRead,
        markAllNotifsRead,
        activities,
        resources,
        saveResource,
        deleteResource
      }}
    >
      {children}
    </WorshipContext.Provider>
  );
};

export const useWorship = () => {
  const context = useContext(WorshipContext);
  if (!context) {
    throw new Error('useWorship must be used within a WorshipProvider');
  }
  return context;
};
