/**
 * Firestore Rules Emulator scenarios for the shared catalog and private profiles.
 * These cases document the expected authorization outcomes for firestore.rules.
 */

export interface RulesScenario {
  id: number;
  name: string;
  operation: 'create' | 'get' | 'list' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  authEmail?: string;
  emailVerified?: boolean;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const FIRESTORE_RULE_SCENARIOS: RulesScenario[] = [
  {
    id: 1,
    name: 'Signed-in users can read the shared catalog',
    operation: 'list',
    path: 'books',
    authUid: 'user_1',
    expected: 'ALLOW',
  },
  {
    id: 2,
    name: 'Unauthenticated users cannot read the shared catalog',
    operation: 'list',
    path: 'books',
    authUid: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Regular users cannot create catalog books',
    operation: 'create',
    path: 'books/book_1',
    authUid: 'user_1',
    authEmail: 'reader@example.com',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Verified admin can create catalog books',
    operation: 'create',
    path: 'books/book_2',
    authUid: 'admin_1',
    authEmail: 'bora1n@hotmail.com',
    emailVerified: true,
    expected: 'ALLOW',
  },
  {
    id: 5,
    name: 'Unverified admin email cannot modify the catalog',
    operation: 'update',
    path: 'books/book_2',
    authUid: 'admin_1',
    authEmail: 'bora1n@hotmail.com',
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Regular users cannot delete storage locations',
    operation: 'delete',
    path: 'locations/location_1',
    authUid: 'user_1',
    authEmail: 'reader@example.com',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Users can save reading progress to their own profile',
    operation: 'create',
    path: 'profiles/user_1/reading/book_1',
    authUid: 'user_1',
    expected: 'ALLOW',
  },
  {
    id: 8,
    name: 'Users cannot read another profile reading progress',
    operation: 'get',
    path: 'profiles/user_1/reading/book_1',
    authUid: 'user_2',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Users cannot write another profile reading progress',
    operation: 'update',
    path: 'profiles/user_1/reading/book_1',
    authUid: 'user_2',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Signed-in users can read shared languages',
    operation: 'list',
    path: 'languages',
    authUid: 'user_1',
    expected: 'ALLOW',
  },
  {
    id: 11,
    name: 'Regular users cannot create shared languages',
    operation: 'create',
    path: 'languages/language_1',
    authUid: 'user_1',
    authEmail: 'reader@example.com',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Verified admin can create shared languages',
    operation: 'create',
    path: 'languages/language_1',
    authUid: 'admin_1',
    authEmail: 'bora1n@hotmail.com',
    emailVerified: true,
    expected: 'ALLOW',
  },
  {
    id: 13,
    name: 'Signed-in users can read shared categories',
    operation: 'list',
    path: 'categories',
    authUid: 'user_1',
    expected: 'ALLOW',
  },
  {
    id: 14,
    name: 'Regular users cannot create shared categories',
    operation: 'create',
    path: 'categories/category_1',
    authUid: 'user_1',
    authEmail: 'reader@example.com',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Verified admin can create shared categories',
    operation: 'create',
    path: 'categories/category_1',
    authUid: 'admin_1',
    authEmail: 'bora1n@hotmail.com',
    emailVerified: true,
    expected: 'ALLOW',
  },
];
