import { User } from 'firebase/auth';

export const ADMIN_EMAIL = 'bora1n@hotmail.com';

export function isAdminUser(user: User): boolean {
  return user.emailVerified && user.email?.toLocaleLowerCase('en-US') === ADMIN_EMAIL;
}
