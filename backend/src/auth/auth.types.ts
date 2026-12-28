import type { User } from '../database/entities/user.entity.js';

export type AuthenticatedUser = Pick<User, 'id' | 'name' | 'email' | 'role'>;

export type AuthenticatedRequest = {
  user: AuthenticatedUser;
  headers: {
    authorization?: string;
  };
};

export type NewUser = Pick<User, 'name' | 'email' | 'passwordHash' | 'role'>;

export const toAuthenticatedUser = (user: User): AuthenticatedUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
});
