/**
 * Security rules verification checklist for Ev Kütüphanem (/books/{bookId}).
 * Run against Firebase Firestore Emulator with @firebase/rules-unit-testing
 * to verify all 12 adversarial payloads from security_spec.md return PERMISSION_DENIED.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'create' | 'get' | 'list' | 'update' | 'delete';
  authUid: string | null;
  emailVerified: boolean;
  docId: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Create',
    operation: 'create',
    authUid: null,
    emailVerified: false,
    docId: 'book_1',
    payload: {
      title: 'Suç ve Ceza',
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'okunacak',
      notes: '',
      userId: 'user_1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Create',
    operation: 'create',
    authUid: 'user_1',
    emailVerified: false,
    docId: 'book_2',
    payload: {
      title: 'Suç ve Ceza',
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'okunacak',
      notes: '',
      userId: 'user_1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create',
    operation: 'create',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_3',
    payload: {
      title: 'Suç ve Ceza',
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'okunacak',
      notes: '',
      userId: 'other_user',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Create',
    operation: 'create',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_4',
    payload: {
      title: 'Suç ve Ceza',
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'okunacak',
      notes: '',
      userId: 'user_1',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Invalid Status Enum',
    operation: 'create',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_5',
    payload: {
      title: 'Suç ve Ceza',
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'odunc-verildi',
      notes: '',
      userId: 'user_1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Oversized Title Resource Poisoning',
    operation: 'create',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_6',
    payload: {
      title: 'A'.repeat(205),
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'okunacak',
      notes: '',
      userId: 'user_1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Empty Required Title',
    operation: 'create',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_7',
    payload: {
      title: '',
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'okunacak',
      notes: '',
      userId: 'user_1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_8',
    payload: {
      title: 'Suç ve Ceza',
      author: 'Dostoyevski',
      location: 'Koli 1',
      status: 'okunacak',
      notes: '',
      userId: 'user_1',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Cross-User Read',
    operation: 'get',
    authUid: 'user_2',
    emailVerified: true,
    docId: 'book_owned_by_user_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable userId Hijack on Update',
    operation: 'update',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_owned_by_user_1',
    payload: { userId: 'user_2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Shadow Field Update',
    operation: 'update',
    authUid: 'user_1',
    emailVerified: true,
    docId: 'book_owned_by_user_1',
    payload: { rating: 5 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-User Delete',
    operation: 'delete',
    authUid: 'user_2',
    emailVerified: true,
    docId: 'book_owned_by_user_1',
    expected: 'PERMISSION_DENIED',
  },
];
