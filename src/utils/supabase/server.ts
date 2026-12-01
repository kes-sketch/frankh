import prisma from '@/lib/prisma';
import {
  clearSessionCookie,
  getSessionFromCookies,
  hashPassword,
  setSessionCookie,
  verifyPassword,
} from '@/lib/session';

export interface AppAuthUser {
  id: string;
  email: string;
  role: 'ADMIN' | 'CUSTOMER';
  email_confirmed_at: string;
  user_metadata: {
    username?: string;
    firstName?: string;
    lastName?: string;
    displayName?: string;
  };
}

/**
 * Native Neon/PostgreSQL authentication client (drop-in replacement for Supabase Auth).
 * Performs zero external HTTP calls to Supabase; all sessions use signed HttpOnly cookies.
 */
export async function createClient() {
  return {
    auth: {
      async getUser(): Promise<{ data: { user: AppAuthUser | null }; error: { message: string } | null }> {
        const session = await getSessionFromCookies();
        if (!session) {
          return { data: { user: null }, error: null };
        }
        return {
          data: {
            user: {
              id: session.uid,
              email: session.email,
              role: session.role,
              email_confirmed_at: new Date().toISOString(),
              user_metadata: {
                username: session.email.split('@')[0],
                displayName: session.email.split('@')[0],
              },
            },
          },
          error: null,
        };
      },

      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const cleanEmail = email.trim().toLowerCase();
        const dbUser = await prisma.user.findUnique({
          where: { email: cleanEmail },
        });

        if (!dbUser || !verifyPassword(password, dbUser.passwordHash)) {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials' },
          };
        }

        await setSessionCookie({
          id: dbUser.id,
          email: dbUser.email,
          role: dbUser.role,
        });

        const authUser: AppAuthUser = {
          id: dbUser.id,
          email: dbUser.email,
          role: dbUser.role,
          email_confirmed_at: dbUser.createdAt.toISOString(),
          user_metadata: {
            username: dbUser.email.split('@')[0],
          },
        };

        return {
          data: { user: authUser, session: { active: true } },
          error: null,
        };
      },

      async signUp({
        email,
        password,
        options,
      }: {
        email: string;
        password: string;
        options?: { data?: Record<string, any> };
      }) {
        const cleanEmail = email.trim().toLowerCase();
        const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });

        if (existing && (existing.passwordHash || existing.role === 'ADMIN')) {
          return {
            data: { user: null, session: null },
            error: { message: 'User already registered' },
          };
        }

        const passwordHash = hashPassword(password);
        const dbUser = existing
          ? await prisma.user.update({
              where: { id: existing.id },
              data: { passwordHash },
            })
          : await prisma.user.create({
              data: {
                email: cleanEmail,
                passwordHash,
                role: 'CUSTOMER',
              },
            });

        await setSessionCookie({
          id: dbUser.id,
          email: dbUser.email,
          role: dbUser.role,
        });

        const authUser: AppAuthUser = {
          id: dbUser.id,
          email: dbUser.email,
          role: dbUser.role,
          email_confirmed_at: dbUser.createdAt.toISOString(),
          user_metadata: {
            username: options?.data?.username || dbUser.email.split('@')[0],
          },
        };

        return {
          data: { user: authUser, session: { active: true } },
          error: null,
        };
      },

      async signOut(_opts?: { scope?: string }) {
        await clearSessionCookie();
        return { error: null };
      },

      async updateUser(updates: { email?: string; password?: string; data?: Record<string, any> }) {
        const session = await getSessionFromCookies();
        if (!session) {
          return { data: { user: null }, error: { message: 'Not authenticated' } };
        }

        const dataToUpdate: { email?: string; passwordHash?: string } = {};
        if (updates.email && updates.email.trim().toLowerCase() !== session.email) {
          const cleanEmail = updates.email.trim().toLowerCase();
          const conflict = await prisma.user.findUnique({ where: { email: cleanEmail } });
          if (conflict && conflict.id !== session.uid) {
            return { data: { user: null }, error: { message: 'Email already in use' } };
          }
          dataToUpdate.email = cleanEmail;
        }
        if (updates.password) {
          dataToUpdate.passwordHash = hashPassword(updates.password);
        }

        const updated =
          Object.keys(dataToUpdate).length > 0
            ? await prisma.user.update({
                where: { id: session.uid },
                data: dataToUpdate,
              })
            : await prisma.user.findUnique({ where: { id: session.uid } });

        if (!updated) {
          return { data: { user: null }, error: { message: 'User not found' } };
        }

        await setSessionCookie({
          id: updated.id,
          email: updated.email,
          role: updated.role,
        });

        return {
          data: {
            user: {
              id: updated.id,
              email: updated.email,
              role: updated.role,
              email_confirmed_at: updated.createdAt.toISOString(),
              user_metadata: updates.data || {},
            },
          },
          error: null,
        };
      },
    },
  };
}
