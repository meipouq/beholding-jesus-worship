import React, { createContext, useContext, useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  TeamMember,
  AccountRole,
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
import { AuthService } from '../services/auth';
import { isAdminUser, isSuperAdminUser } from '../utils/teamRoles';
import { cleanLineupNotes, publicationNotice } from '../utils/lineupPublishing';
import { parseServiceDateTime } from '../utils/serviceSchedule';
import { dispatchPushBroadcast } from '../services/pushNotifications';

export type AppModule = 
  | 'dashboard'
  | 'songs'
  | 'vocalists'
  | 'lineups'
  | 'rehearsals'
  | 'tasks'
  | 'announcements'
  | 'resources'
  | 'admin';

interface WorshipContextType {
  isOnline: boolean;
  // Navigation & View State
  activeModule: AppModule;
  setActiveModule: (module: AppModule) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;

  // Active User / Auth Portal
  currentUser: TeamMember;
  setCurrentUser: (member: TeamMember) => void;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  badgeRoles: ReadonlyMap<string, AccountRole>;
  hasAnyAdmin: boolean;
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
  selfResetPassword: (username: string, fullName: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  adminResetMemberPassword: (params: {
    targetId?: string;
    targetUsername?: string;
    targetEmail?: string;
    targetName?: string;
    targetRoleTitle?: string;
    newPassword: string;
  }) => Promise<{ success: boolean; username?: string; createdNewAuth?: boolean; error?: string }>;
  appointMemberAdmin: (accountId: string, accountName: string, makeAdmin: boolean) => Promise<{ success: boolean; error?: string }>;
  claimInitialAdmin: () => Promise<{ success: boolean; error?: string }>;
  refreshAdminState: () => Promise<void>;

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
  openEditLineup: (id: string) => void;
  clearOpenLineupBuilder: () => void;
  saveLineup: (lineup: ServiceLineup, notify?: boolean) => Promise<boolean>;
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
  const [activeModule, setActiveModule] = useState<AppModule>(() =>
    new URLSearchParams(window.location.search).get('lineup') ? 'lineups' : 'dashboard'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Authentication State
  const [currentUser, setCurrentUser] = useState<TeamMember>(() => {
    return AuthService.getSession() || StorageService.getCurrentUser();
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return !!AuthService.getSession();
  });
  const [hasAnyAdmin, setHasAnyAdmin] = useState<boolean>(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isAdmin = isAdminUser(currentUser, hasAnyAdmin);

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

  const openCreateLineup = () => openEditLineup(null);
  const openEditLineup = (id: string | null) => {
    setActiveLineupId(id);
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

  const unreadNotifCount = notifications.filter(n => !n.is_read).length;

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

  // Other devices derive the same bell entry from the saved publication event.
  // Never mark previously read notices unread after a poll.
  const receivePublications = (records: ServiceLineup[]) => {
    const seen = new Set(StorageService.getNotifications().map((n) => n.id));
    let next: NotificationItem[] | undefined;
    for (const item of records) {
      const notice = publicationNotice(item);
      if (!notice || seen.has(notice.id)) continue;
      if (parseServiceDateTime(item.service_date, item.service_time).endDate.getTime() <= Date.now())
        continue;
      seen.add(notice.id);
      next = StorageService.addNotification(notice);
    }
    if (next) setNotifications(next);
  };

  // Multi-device real-time sync with Supabase
  useEffect(() => {
    if (!isOnline) return;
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
          const syncedLineups = StorageService.getLineups();
          setLineups(syncedLineups);
          if (isAuthenticated) receivePublications(syncedLineups);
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
  }, [isOnline, isAuthenticated, currentUser.id]);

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
      logActivity('logged in as author', `@${loggedUser.username}`);
      confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
      pullAllFromSupabase().then(() => {
        setMembers(StorageService.getMembers());
        setSongs(StorageService.getSongs());
        setLineups(StorageService.getLineups());
        setRehearsals(StorageService.getRehearsals());
        setTasks(StorageService.getTasks());
        setAnnouncements(StorageService.getAnnouncements());
      }).catch(console.warn);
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
      pullAllFromSupabase().then(() => {
        const pulledMembers = StorageService.getMembers();
        if (!pulledMembers.some(m => m.id === createdMember.id)) {
          StorageService.saveMember(createdMember);
          syncRecordToSupabase('team_members', createdMember);
        }
        setMembers(StorageService.getMembers());
        setSongs(StorageService.getSongs());
        setLineups(StorageService.getLineups());
        setRehearsals(StorageService.getRehearsals());
        setTasks(StorageService.getTasks());
        setAnnouncements(StorageService.getAnnouncements());
      }).catch(console.warn);
    }
    return res;
  };

  const logoutUser = () => {
    AuthService.clearSession();
    setIsAuthenticated(false);
    setIsAuthModalOpen(false);
    if (activeModule === 'admin') {
      setActiveModule('dashboard');
    }
  };

  const [badgeRoles, setBadgeRoles] = useState<ReadonlyMap<string, AccountRole>>(new Map());
  const roleRequest = React.useRef(0);
  const refreshAdminState = async () => {
    if (!isAuthenticated || !isOnline) return;
    const request = ++roleRequest.current;
    const synced = await AuthService.syncUserRoleFromCloud(currentUser);
    if (request !== roleRequest.current) return;
    if (!synced.isValidWorshipMember) {
      // Clear any leftover BJC Church App session so Worship App stays strictly separate
      logoutUser();
      return;
    }
    if (synced.badgeRoles) setBadgeRoles(synced.badgeRoles);
    setHasAnyAdmin(synced.hasAnyAdmin);
    if (
      synced.role !== currentUser.role ||
      (synced.username && synced.username !== currentUser.username)
    ) {
      const updatedUser: TeamMember = {
        ...currentUser,
        role: synced.role,
        username: synced.username || currentUser.username
      };
      setCurrentUser(updatedUser);
      StorageService.setCurrentUser(updatedUser);
      AuthService.saveSession(updatedUser);
    }
  };

  const syncVisibleSession = React.useEffectEvent(() => {
    if (!document.hidden) refreshAdminState();
  });

  useEffect(() => {
    if (!isAuthenticated) setBadgeRoles(new Map());
    if (!isAuthenticated || !isOnline) return;
    refreshAdminState();
    const resume = () => syncVisibleSession();
    document.addEventListener('visibilitychange', resume);
    return () => {
      roleRequest.current++;
      document.removeEventListener('visibilitychange', resume);
    };
  }, [isAuthenticated, isOnline, currentUser.id]);

  useEffect(() => {
    if (activeModule === 'admin' && !isAdmin) {
      setActiveModule('dashboard');
    }
  }, [activeModule, isAdmin]);

  const selfResetPassword = async (username: string, fullName: string, newPassword: string) => {
    return AuthService.selfResetPassword(username, fullName, newPassword);
  };

  const changeOwnPassword = async (currentPassword: string, newPassword: string) => {
    const uname = currentUser.username || (currentUser.email ? currentUser.email.split('@')[0] : '');
    const res = await AuthService.changeOwnPassword(uname, currentPassword, newPassword);
    if (res.success) {
      logActivity('updated own account password');
    }
    return res;
  };

  const adminResetMemberPassword = async (params: {
    targetId?: string;
    targetUsername?: string;
    targetEmail?: string;
    targetName?: string;
    targetRoleTitle?: string;
    newPassword: string;
  }) => {
    if (!isAdmin) {
      return { success: false, error: 'Only an appointed Admin can reset member accounts.' };
    }
    const res = await AuthService.adminResetMemberPassword({
      ...params,
      actingIsSuperAdmin: isSuperAdmin
    });
    if (res.success) {
      logActivity('reset account password for', params.targetName || `@${res.username}`);
    }
    return res;
  };

  const appointMemberAdmin = async (accountId: string, accountName: string, makeAdmin: boolean) => {
    if (!isSuperAdmin) {
      return { success: false, error: 'Only the Super Admin (@quopiem) can appoint or remove Admins.' };
    }
    const res = await AuthService.setMemberAdminRole(accountId, makeAdmin);
    if (res.success) {
      logActivity(makeAdmin ? 'appointed as Admin' : 'removed Admin role from', accountName);
      await refreshAdminState();
    }
    return res;
  };

  const claimInitialAdmin = async () => {
    const res = await AuthService.claimInitialAdmin(currentUser);
    if (res.success) {
      const updatedUser: TeamMember = { ...currentUser, role: 'admin' };
      setCurrentUser(updatedUser);
      setHasAnyAdmin(true);
      StorageService.setCurrentUser(updatedUser);
      AuthService.saveSession(updatedUser);
      logActivity('initialized Ministry Admin access');
    }
    return res;
  };

  const logActivity = (action: string, target?: string) => {
    const act: TeamActivity = {
      id: `act-${Date.now()}`,
      user_name: currentUser.name,
      user_id: currentUser.id,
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
        actor_id: currentUser.id,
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
    const song = songs.find(s => s.id === id);
    const updated = StorageService.deleteSong(id);
    setSongs(updated);
    if (song) {
      logActivity('deleted song', song.title);
    }
    deleteRecordFromSupabase('songs', id);
  };

  const saveCategory = (cat: SongCategory) => {
    const updated = StorageService.saveCategory(cat);
    setCategories(updated);
    syncRecordToSupabase('song_categories', cat);
  };

  const deleteCategory = (id: string) => {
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
  const saveMember = (member: TeamMember) => {
    const updated = StorageService.saveMember(member);
    setMembers(updated);
    logActivity('updated team member profile', member.name);
    syncRecordToSupabase('team_members', member);
  };

  const deleteMember = (id: string) => {
    const member = members.find(m => m.id === id);
    const updated = StorageService.deleteMember(id);
    setMembers(updated);
    if (member) {
      logActivity('permanently removed team member', member.name);
    }
    deleteTeamMemberPermanently(id, member?.email).catch(console.warn);
  };

  const updateVocalKey = (songId: string, vocalistId: string, key: string) => {
    const song = songs.find(s => s.id === songId);
    if (!song) return;
    const vocalKeys = { ...song.vocal_keys, [vocalistId]: key };
    const updatedSong = { ...song, vocal_keys: vocalKeys, updated_by: currentUser.name, updated_at: new Date().toISOString() };
    saveSong(updatedSong);
  };

  // Service Lineups
  const saveLineup = async (lineup: ServiceLineup, notify = false) => {
    const isNew = !lineups.some((l) => l.id === lineup.id);
    const updatedLineup: ServiceLineup = {
      ...lineup,
      created_by: lineup.created_by || currentUser.name,
      updated_by: currentUser.name,
      updated_at: new Date().toISOString(),
      notes: notify ? cleanLineupNotes(lineup.notes) : lineup.notes,
      history: [
        ...(lineup.history || []),
        ...(isNew
          ? [
              {
                id: 'created-' + Date.now(),
                action: 'Created worship set',
                user_name: currentUser.name,
                timestamp: new Date().toLocaleTimeString(),
              },
            ]
          : []),
        ...(notify
          ? [
              {
                id: 'pub-' + Date.now(),
                action: 'Published worship set',
                user_name: currentUser.name,
                timestamp: new Date().toLocaleString(),
              },
            ]
          : []),
      ],
    };
    if (isNew) {
      updatedLineup.created_at = new Date().toISOString();
    }
    if (!notify) setLineups(StorageService.saveLineup(updatedLineup));
    const result = await syncRecordToSupabase('service_lineups', updatedLineup);
    if (!result.success) return false;
    if (isNew || notify)
      logActivity(notify ? 'published service lineup' : 'created service lineup', updatedLineup.title);
    if (!notify) return true;
    setLineups(StorageService.saveLineup(updatedLineup));
    const notice = publicationNotice(updatedLineup);
    if (notice) {
      if (!StorageService.getNotifications().some((n) => n.id === notice.id)) {
        setNotifications(StorageService.addNotification({ ...notice, actor_id: currentUser.id }));
      }
      const result = await dispatchPushBroadcast({
        title: notice.title,
        body: notice.message,
        url: '/?module=lineups',
        category: 'lineup',
        notification_id: notice.id,
      });
      const ended =
        parseServiceDateTime(updatedLineup.service_date, updatedLineup.service_time).endDate.getTime() <=
        Date.now();
      const destination = ended ? 'Service history' : 'the Home dashboard';
      const delivery = !result.success
        ? 'Phone alerts failed. ' + (result.error || 'Check push settings.')
        : !result.sentCount
          ? 'No devices accepted a push notification. Check notification settings.'
          : 'Push accepted for ' +
            result.sentCount +
            ' device(s).' +
            (result.failedCount ? ' Failed for ' + result.failedCount + '.' : '');
      alert('Published to ' + destination + '. ' + delivery);
    }
    return true;
  };

  const deleteLineup = (id: string) => {
    const updated = StorageService.deleteLineup(id);
    setLineups(updated);
    deleteRecordFromSupabase('service_lineups', id);
    if (activeLineupId === id) {
      setActiveLineupId(updated[0]?.id || null);
    }
  };

  const duplicateLineup = (id: string): ServiceLineup => {
    const currentList = StorageService.getLineups();
    const original = currentList.find(l => l.id === id);
    if (!original) throw new Error('Lineup not found');
    const newLineup: ServiceLineup = {
      ...original,
      id: `lineup-${Date.now()}`,
      notes: cleanLineupNotes(original.notes),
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
    const currentList = StorageService.getLineups();
    const target = currentList.find((l) => l.id === id);
    if (!target) return;
    void saveLineup({ ...target, status: 'published' }, true).then((success) => {
      if (!success) alert('Could not publish. Check your connection and try again.');
    });
  };

  const completeLineup = (id: string) => {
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
      history: [
        ...(target.history || []),
        {
          id: 'completed-' + Date.now(),
          action: 'Completed service',
          user_name: currentUser.name,
          timestamp: new Date().toLocaleString(),
        },
      ],
      updated_by: currentUser.name,
      updated_at: new Date().toISOString(),
    };
    const updated = StorageService.saveLineup(updatedLineup);
    setLineups(updated);
    logActivity('marked service completed', updatedLineup.title);
    syncRecordToSupabase('service_lineups', updatedLineup);
  };

  // Rehearsals & RSVP
  const saveRehearsal = (rehearsal: Rehearsal) => {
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
        actor_id: currentUser.id,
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
    const updatedRehearsal = {
      ...rehearsal,
      participants: updatedParticipants
    };
    saveRehearsal(updatedRehearsal);
  };

  // Tasks
  const saveTask = (task: Task) => {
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
        actor_id: currentUser.id,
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
        actor_id: currentUser.id,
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
    const updated = StorageService.deleteAnnouncement(id);
    setAnnouncements(updated);
    deleteRecordFromSupabase('announcements', id);
  };

  const publishAnnouncement = (id: string) => {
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
    const updatedResource = {
      ...res,
      uploaded_by: res.uploaded_by || currentUser.name
    };
    const updated = StorageService.saveResource(updatedResource);
    setResources(updated);
  };

  const deleteResource = (id: string) => {
    const updated = StorageService.deleteResource(id);
    setResources(updated);
  };

  if (typeof window !== 'undefined') {
    (window as any).__worshipContext = {
      lineups,
      saveLineup,
      cancelLineup,
      publishLineup,
      completeLineup,
      saveAnnouncement,
      publishAnnouncement,
      unpublishAnnouncement,
      deleteAnnouncement
    };
  }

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
        isAdmin,
        isSuperAdmin,
        badgeRoles,
        hasAnyAdmin,
        isOnline,
        isAuthModalOpen,
        setIsAuthModalOpen,
        isUserModalOpen: isAuthModalOpen,
        setIsUserModalOpen: setIsAuthModalOpen,
        loginUser,
        registerUser,
        logoutUser,
        selfResetPassword,
        changeOwnPassword,
        adminResetMemberPassword,
        appointMemberAdmin,
        claimInitialAdmin,
        refreshAdminState,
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
        openEditLineup,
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
