import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { fetchProfileById } from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { ProfileWithDepartment, UserRole, UserType } from '../types/database';

export interface SignUpUserParams {
  fullName: string;
  email: string;
  password: string;
  userType: UserType;
  departmentId: string;
}

export interface SignUpDepartmentParams {
  departmentId: string;
  email: string;
  password: string;
}

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: ProfileWithDepartment | null;
  role: UserRole | null;
  loading: boolean;
  isRecoverySession: boolean;
  signIn: (email: string, password: string) => Promise<{ user: User; profile: ProfileWithDepartment }>;
  signUpUser: (params: SignUpUserParams) => Promise<{ needsConfirmation: boolean }>;
  signUpDepartment: (params: SignUpDepartmentParams) => Promise<{ needsConfirmation: boolean }>;
  resendConfirmation: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<UserRole | null>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<ProfileWithDepartment | null>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileWithDepartment | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRecoverySession, setIsRecoverySession] = useState<boolean>(false);
  const activeUserIdRef = useRef<string | null>(null);

  const loadProfileForUser = useCallback(
    async (userId: string): Promise<ProfileWithDepartment | null> => {
      try {
        const fetched = await fetchProfileById(userId);
        if (activeUserIdRef.current === userId) {
          setProfile(fetched);
        }
        return fetched;
      } catch {
        if (activeUserIdRef.current === userId) {
          setProfile(null);
        }
        return null;
      }
    },
    []
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    const hash = window.location.hash;
    if (hash && hash.includes('type=recovery')) {
      setIsRecoverySession(true);
    }

    const initialize = async () => {
      try {
        const {
          data: { session: initialSession },
        } = await supabase.auth.getSession();

        if (!mounted) return;

        setSession(initialSession);
        activeUserIdRef.current = initialSession?.user.id ?? null;

        if (initialSession?.user.id) {
          const fetchedProfile = await fetchProfileById(initialSession.user.id).catch(() => null);
          if (mounted) {
            setProfile(fetchedProfile);
          }
        } else {
          setProfile(null);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void initialize();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoverySession(true);
      }

      if (event === 'SIGNED_OUT') {
        setIsRecoverySession(false);
        activeUserIdRef.current = null;
        setSession(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      setSession(nextSession);
      const nextUserId = nextSession?.user.id ?? null;
      const userChanged = activeUserIdRef.current !== nextUserId;
      activeUserIdRef.current = nextUserId;

      if (nextUserId) {
        if (userChanged || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          window.setTimeout(() => {
            if (mounted && activeUserIdRef.current === nextUserId) {
              void loadProfileForUser(nextUserId);
            }
          }, 0);
        }
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfileForUser]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error) throw error;
    if (!data.user) {
      throw new Error('Could not complete login. Please try again.');
    }

    activeUserIdRef.current = data.user.id;
    setSession(data.session);
    setIsRecoverySession(false);

    const fetchedProfile = await fetchProfileById(data.user.id);
    if (!fetchedProfile) {
      await supabase.auth.signOut().catch(() => undefined);
      setSession(null);
      activeUserIdRef.current = null;
      throw new Error('Your profile could not be loaded. Please contact your administrator.');
    }

    setProfile(fetchedProfile);
    return { user: data.user, profile: fetchedProfile };
  }, []);

  const signUpUser = useCallback(
    async ({ fullName, email, password, userType, departmentId }: SignUpUserParams) => {
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
          data: {
            full_name: fullName.trim(),
            user_type: userType,
            department_id: departmentId,
          },
        },
      });

      if (error) throw error;

      if (data.session && data.user) {
        activeUserIdRef.current = data.user.id;
        setSession(data.session);
        const fetchedProfile = await fetchProfileById(data.user.id).catch(() => null);
        if (fetchedProfile) {
          setProfile(fetchedProfile);
        }
      }

      return { needsConfirmation: !data.session };
    },
    []
  );

  const signUpDepartment = useCallback(
    async ({ departmentId, email, password }: SignUpDepartmentParams) => {
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
          data: {
            account_type: 'department',
            department_id: departmentId,
          },
        },
      });

      if (error) throw error;

      if (data.session && data.user) {
        activeUserIdRef.current = data.user.id;
        setSession(data.session);
        const fetchedProfile = await fetchProfileById(data.user.id).catch(() => null);
        if (fetchedProfile) {
          setProfile(fetchedProfile);
        }
      }

      return { needsConfirmation: !data.session };
    },
    []
  );

  const resendConfirmation = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: `${window.location.origin}/`,
      },
    });
    if (error) throw error;
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(
    async (newPassword: string) => {
      const { data, error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      let resolvedRole: UserRole | null = profile?.role ?? null;
      if (data.user) {
        const latestProfile = await fetchProfileById(data.user.id).catch(() => null);
        if (latestProfile) {
          resolvedRole = latestProfile.role;
        }
      }

      setIsRecoverySession(false);
      await supabase.auth.signOut();
      return resolvedRole;
    },
    [profile?.role]
  );

  const signOut = useCallback(async () => {
    setIsRecoverySession(false);
    activeUserIdRef.current = null;
    const { error } = await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    if (error) throw error;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user.id) return null;
    return loadProfileForUser(session.user.id);
  }, [loadProfileForUser, session?.user.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role: profile?.role ?? null,
      loading,
      isRecoverySession,
      signIn,
      signUpUser,
      signUpDepartment,
      resendConfirmation,
      sendPasswordReset,
      updatePassword,
      signOut,
      refreshProfile,
    }),
    [
      session,
      profile,
      loading,
      isRecoverySession,
      signIn,
      signUpUser,
      signUpDepartment,
      resendConfirmation,
      sendPasswordReset,
      updatePassword,
      signOut,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
