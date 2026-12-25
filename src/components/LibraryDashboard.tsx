import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { User, signOut } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isAdminUser } from '../lib/roles';
import {
  Book,
  BookCategory,
  BookFormData,
  BookStatus,
  BookLanguage,
  SortOption,
  StorageLocation,
  getBookTimestampMs,
  sanitizeLanguageName,
  sanitizeLocationName,
  validateLocationName,
} from '../types/book';
import {
  BookLookupResult,
  formatLookupNote,
  lookupBookByIsbn,
  normalizeIsbn,
} from '../lib/bookLookup';
import { lookupBookWithAi } from '../lib/aiBookLookup';
import BookCover from './BookCover';
import BookModal from './BookModal';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import LocationsView from './LocationsView';
import LanguagesView from './LanguagesView';
import {
  BookOpen,
  Plus,
  Search,
  MapPin,
  LogOut,
  Pencil,
  Trash2,
  CheckCircle2,
  Clock,
  Bookmark,
  X,
  ScanBarcode,
  Loader2,
} from 'lucide-react';

const BarcodeScanner = lazy(() => import('./BarcodeScanner'));

async function compressBookCover(file: File): Promise<string> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Fotoğraf açılamadı. Başka bir görsel deneyin.'));
      image.src = imageUrl;
    });

    for (const maxDimension of [1400, 1200, 1000, 800]) {
      const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

      const context = canvas.getContext('2d');
      if (!context) throw new Error('Fotoğraf işlenemedi. Başka bir görsel deneyin.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.78, 0.64, 0.5]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', quality)
        );
        if (!blob) throw new Error('Fotoğraf JPEG biçimine dönüştürülemedi.');
        if (blob.size <= 580 * 1024) {
          return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Fotoğraf okunamadı.'));
            reader.onerror = () => reject(new Error('Fotoğraf okunamadı.'));
            reader.readAsDataURL(blob);
          });
        }
      }
    }

    throw new Error('Fotoğraf ücretsiz Firestore sınırına sığacak kadar küçültülemedi.');
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

interface LibraryDashboardProps {
  user: User;
  mode: 'user' | 'admin';
}

type ActiveTab = 'kitaplar' | 'konumlar' | 'diller';

interface ScannedSearchBanner {
  isbn: string;
  foundOnline: BookLookupResult | null;
  matchedInLibrary: boolean;
  lookupError?: string;
}

const STATUS_META: Record<
  BookStatus,
  {
    label: string;
    next: BookStatus;
    textClass: string;
    hoverBgClass: string;
    icon: React.ReactNode;
  }
> = {
  okunacak: {
    label: 'Okunacak',
    next: 'okunuyor',
    textClass: 'text-[#57534E]',
    hoverBgClass: 'hover:bg-[#F3EEE6]',
    icon: <Bookmark className="w-3.5 h-3.5 shrink-0" />,
  },
  okunuyor: {
    label: 'Okunuyor',
    next: 'okundu',
    textClass: 'text-[#1E40AF]',
    hoverBgClass: 'hover:bg-[#EFF6FF]',
    icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
  },
  okundu: {
    label: 'Okundu',
    next: 'okunacak',
    textClass: 'text-[#166534]',
    hoverBgClass: 'hover:bg-[#F0FDF4]',
    icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
  },
};
const BOOK_STATUS_VALUES: BookStatus[] = ['okunacak', 'okunuyor', 'okundu'];

export default function LibraryDashboard({ user, mode }: LibraryDashboardProps) {
  const [catalogBooks, setCatalogBooks] = useState<Book[]>([]);
  const [readingStatuses, setReadingStatuses] = useState<Record<string, BookStatus>>({});
  const [savedLocations, setSavedLocations] = useState<StorageLocation[]>([]);
  const [languages, setLanguages] = useState<BookLanguage[]>([]);
  const [categories, setCategories] = useState<BookCategory[]>([]);
  const [languagesLoadError, setLanguagesLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('kitaplar');
  const isAdminMode = mode === 'admin' && isAdminUser(user);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'tumu' | BookStatus>('tumu');
  const [locationFilter, setLocationFilter] = useState<string>('tumu');
  const [languageFilter, setLanguageFilter] = useState<string>('tumu');
  const [categoryFilter, setCategoryFilter] = useState<string>('tumu');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Selected box/shelf in the "Koliler & Raflar" tab
  const [selectedLocationInTab, setSelectedLocationInTab] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [modalInitialLocation, setModalInitialLocation] = useState('');
  const [modalPrefillData, setModalPrefillData] = useState<Partial<BookFormData> | null>(null);

  const [isSearchScannerOpen, setIsSearchScannerOpen] = useState(false);
  const [resolvingScan, setResolvingScan] = useState(false);
  const [scannedBanner, setScannedBanner] = useState<ScannedSearchBanner | null>(null);

  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingBookId, setUpdatingBookId] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const booksPath = 'books';

    const unsubscribe = onSnapshot(
      collection(db, booksPath),
      (snapshot) => {
        const list: Book[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || ''),
            author: String(data.author || ''),
            location: String(data.location || ''),
            language: String(data.language || ''),
            category: typeof data.category === 'string' ? data.category : '',
            status: 'okunacak',
            notes: typeof data.notes === 'string' ? data.notes : '',
            hasCoverPhoto: data.hasCoverPhoto === true,
            userId: String(data.userId || ''),
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        setCatalogBooks(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, booksPath);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const locationsPath = 'locations';

    const unsubscribe = onSnapshot(
      collection(db, locationsPath),
      (snapshot) => {
        const list: StorageLocation[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            userId: String(data.userId || ''),
            createdAt: data.createdAt ?? null,
          };
        });
        setSavedLocations(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, locationsPath);
      }
    );

    return () => unsubscribe();
  }, [user.uid]);

  useEffect(() => {
    const languagesPath = 'languages';
    const unsubscribe = onSnapshot(
      collection(db, languagesPath),
      (snapshot) => {
        setLanguages(
          snapshot.docs.map((d) => ({
            id: d.id,
            name: String(d.data().name || ''),
            userId: String(d.data().userId || ''),
            createdAt: d.data().createdAt ?? null,
          }))
        );
        setLanguagesLoadError('');
      },
      (error) => {
        setLanguagesLoadError('Dil listesi yüklenemedi. Firebase Rules bölümünde languages için okuma iznini kontrol edin.');
        handleFirestoreError(error, OperationType.LIST, languagesPath);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const categoriesPath = 'categories';
    const unsubscribe = onSnapshot(
      collection(db, categoriesPath),
      (snapshot) => {
        setCategories(
          snapshot.docs.map((d) => ({
            id: d.id,
            name: String(d.data().name || ''),
            userId: String(d.data().userId || ''),
            createdAt: d.data().createdAt ?? null,
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, categoriesPath);
      }
    );

    return () => unsubscribe();
  }, []);

  const books = useMemo(
    () =>
      catalogBooks.map((book) => ({
        ...book,
        status: readingStatuses[book.id] || 'okunacak',
      })),
    [catalogBooks, readingStatuses]
  );

  useEffect(() => {
    const readingPath = `profiles/${user.uid}/reading`;
    const unsubscribe = onSnapshot(
      collection(db, 'profiles', user.uid, 'reading'),
      (snapshot) => {
        const statuses: Record<string, BookStatus> = {};
        for (const reading of snapshot.docs) {
          const status = reading.data().status;
          if (BOOK_STATUS_VALUES.includes(status as BookStatus)) {
            statuses[reading.id] = status as BookStatus;
          }
        }
        setReadingStatuses(statuses);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, readingPath);
      }
    );

    return () => unsubscribe();
  }, [user.uid]);

  const uniqueLocations = useMemo(() => {
    const set = new Set<string>();
    for (const loc of savedLocations) {
      const trimmed = loc.name.trim();
      if (trimmed) set.add(trimmed);
    }
    for (const book of books) {
      const trimmed = book.location.trim();
      if (trimmed) set.add(trimmed);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
  }, [books, savedLocations]);

  const stats = useMemo(
    () => ({
      total: books.length,
      okundu: books.filter((b) => b.status === 'okundu').length,
      okunuyor: books.filter((b) => b.status === 'okunuyor').length,
      okunacak: books.filter((b) => b.status === 'okunacak').length,
    }),
    [books]
  );

  const filteredBooks = useMemo(() => {
    const term = searchTerm.toLocaleLowerCase('tr').trim();
    const matched = books.filter((book) => {
      const matchesStatus =
        isAdminMode || statusFilter === 'tumu' || book.status === statusFilter;
      const matchesLocation = locationFilter === 'tumu' || book.location === locationFilter;
      const matchesLanguage = languageFilter === 'tumu' || book.language === languageFilter;
      const matchesCategory = categoryFilter === 'tumu' || book.category === categoryFilter;
      const matchesSearch =
        !term ||
        book.title.toLocaleLowerCase('tr').includes(term) ||
        book.author.toLocaleLowerCase('tr').includes(term) ||
        book.location.toLocaleLowerCase('tr').includes(term) ||
        book.language.toLocaleLowerCase('tr').includes(term) ||
        (book.category || '').toLocaleLowerCase('tr').includes(term) ||
        book.notes.toLocaleLowerCase('tr').includes(term);

      return matchesStatus && matchesLocation && matchesLanguage && matchesCategory && matchesSearch;
    });

    const sorted = [...matched];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'title_asc':
          return a.title.localeCompare(b.title, 'tr');
        case 'author_asc':
          return a.author.localeCompare(b.author, 'tr');
        case 'language_asc':
          return a.language.localeCompare(b.language, 'tr') || a.title.localeCompare(b.title, 'tr');
        case 'location_asc': {
          const locDiff = a.location.localeCompare(b.location, 'tr', { numeric: true });
          return locDiff !== 0 ? locDiff : a.title.localeCompare(b.title, 'tr');
        }
        case 'newest':
        default:
          return getBookTimestampMs(b.createdAt) - getBookTimestampMs(a.createdAt);
      }
    });

    return sorted;
  }, [books, searchTerm, statusFilter, locationFilter, languageFilter, categoryFilter, sortBy, isAdminMode]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    (!isAdminMode && statusFilter !== 'tumu') ||
    locationFilter !== 'tumu' ||
    languageFilter !== 'tumu' ||
    categoryFilter !== 'tumu';

  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('tumu');
    setLocationFilter('tumu');
    setLanguageFilter('tumu');
    setCategoryFilter('tumu');
    setCategoryFilter('tumu');
    setScannedBanner(null);
  };

  const openAddModal = (presetLocation = '', prefill: Partial<BookFormData> | null = null) => {
    setEditingBook(null);
    setModalInitialLocation(presetLocation);
    setModalPrefillData(prefill);
    setIsModalOpen(true);
  };

  const openEditModal = (book: Book) => {
    setEditingBook(book);
    setModalInitialLocation('');
    setModalPrefillData(null);
    setIsModalOpen(true);
  };

  const handleHeaderAddClick = () => {
    if (activeTab === 'konumlar' && selectedLocationInTab) {
      openAddModal(selectedLocationInTab);
      return;
    }
    if (activeTab === 'kitaplar' && locationFilter !== 'tumu') {
      openAddModal(locationFilter);
      return;
    }
    openAddModal('');
  };

  const handleCreateLocation = async (rawName: string): Promise<string | null> => {
    const cleanName = sanitizeLocationName(rawName);
    if (!cleanName) return null;

    // Avoid duplicate location names (case-insensitive Turkish check)
    const lowerClean = cleanName.toLocaleLowerCase('tr');
    const existingExact = uniqueLocations.find(
      (loc) => loc.toLocaleLowerCase('tr') === lowerClean
    );
    if (existingExact) {
      showToast(`"${existingExact}" zaten kayıtlı, otomatik seçildi.`);
      return existingExact;
    }

    const path = 'locations';
    try {
      await addDoc(collection(db, path), {
        name: cleanName,
        userId: user.uid,
        createdAt: serverTimestamp(),
      });
      showToast(`"${cleanName}" konumu eklendi.`);
      return cleanName;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const handleRenameLocation = async (
    locationId: string | null,
    oldName: string,
    rawName: string
  ): Promise<string> => {
    const newName = sanitizeLocationName(rawName);
    const validationError = validateLocationName(newName);
    if (validationError) throw new Error(validationError);
    if (newName === oldName) return oldName;

    const normalizedName = newName.toLocaleLowerCase('tr');
    const duplicate = uniqueLocations.find(
      (location) =>
        location.toLocaleLowerCase('tr') !== oldName.toLocaleLowerCase('tr') &&
        location.toLocaleLowerCase('tr') === normalizedName
    );
    if (duplicate) {
      throw new Error(`"${duplicate}" adlı başka bir koli veya raf zaten var.`);
    }

    const booksToMove = catalogBooks.filter((book) => book.location.trim() === oldName);
    if (booksToMove.length > 499) {
      throw new Error('Bu konumdaki kitap sayısı tek işlem sınırını aşıyor; destek için yöneticinize başvurun.');
    }

    const path = locationId ? `locations/${locationId}` : 'locations';
    const batch = writeBatch(db);
    if (locationId) {
      batch.update(doc(db, 'locations', locationId), { name: newName });
    } else {
      const locationRef = doc(collection(db, 'locations'));
      batch.set(locationRef, {
        name: newName,
        userId: user.uid,
        createdAt: serverTimestamp(),
      });
    }
    for (const book of booksToMove) {
      batch.update(doc(db, 'books', book.id), {
        location: newName,
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      if (selectedLocationInTab === oldName) setSelectedLocationInTab(newName);
      showToast(`"${oldName}" konumu "${newName}" olarak güncellendi.`);
      return newName;
    } catch (error) {
      handleFirestoreError(error, locationId ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handleDeleteLocation = async (locationId: string, locationName: string) => {
    const path = `locations/${locationId}`;
    try {
      await deleteDoc(doc(db, 'locations', locationId));
      showToast(`"${locationName}" konumu silindi.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleCreateLanguage = async (rawName: string): Promise<string | null> => {
    const name = sanitizeLanguageName(rawName);
    if (!name) return null;
    const existing = languages.find(
      (language) => language.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')
    );
    if (existing) {
      showToast(`"${existing.name}" dili zaten kayıtlı.`);
      return existing.name;
    }

    const path = 'languages';
    try {
      const createdLanguage = await addDoc(collection(db, path), {
        name,
        userId: user.uid,
        createdAt: serverTimestamp(),
      });
      setLanguages((current) =>
        current.some((language) => language.id === createdLanguage.id)
          ? current
          : [...current, { id: createdLanguage.id, name, userId: user.uid, createdAt: null }]
      );
      showToast(`"${name}" dili eklendi.`);
      return name;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const handleDeleteLanguage = async (language: BookLanguage) => {
    if (catalogBooks.some((book) => book.language === language.name)) {
      throw new Error('Bu dil en az bir kitapta kullanılıyor. Önce ilgili kitapların dilini değiştirin.');
    }
    const path = `languages/${language.id}`;
    try {
      await deleteDoc(doc(db, 'languages', language.id));
      showToast(`"${language.name}" dili silindi.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleCreateCategory = async (rawName: string): Promise<string | null> => {
    const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!name) return null;
    const existing = categories.find(
      (category) => category.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')
    );
    if (existing) return existing.name;

    const path = 'categories';
    try {
      const createdCategory = await addDoc(collection(db, path), {
        name,
        userId: user.uid,
        createdAt: serverTimestamp(),
      });
      setCategories((current) =>
        current.some((category) => category.id === createdCategory.id)
          ? current
          : [...current, { id: createdCategory.id, name, userId: user.uid, createdAt: null }]
      );
      return name;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const handleSearchBarcodeDetected = useCallback(
    async (rawCode: string) => {
      setIsSearchScannerOpen(false);
      const isbn = normalizeIsbn(rawCode) || rawCode.trim();
      setActiveTab('kitaplar');
      setStatusFilter('tumu');
      setLocationFilter('tumu');
      setLanguageFilter('tumu');
      setCategoryFilter('tumu');
      setResolvingScan(true);
      setScannedBanner(null);

      try {
        const isbnLower = isbn.toLocaleLowerCase('tr');
        const directMatch = books.find((b) =>
          b.notes.toLocaleLowerCase('tr').includes(isbnLower)
        );

        let onlineBook = await lookupBookByIsbn(isbn);
        let lookupError: string | undefined;
        if (!onlineBook && isAdminMode) {
          try {
            onlineBook = await lookupBookWithAi(isbn);
          } catch (error) {
            lookupError = error instanceof Error ? error.message : String(error);
            console.error('AI book lookup failed after public catalog lookup:', error);
          }
        }

        if (directMatch) {
          setSearchTerm(directMatch.title);
          setScannedBanner(null);
          showToast(`Kütüphanenizde bulundu: "${directMatch.title}" (${directMatch.location})`);
          return;
        }

        if (onlineBook) {
          const titleLower = onlineBook.title.toLocaleLowerCase('tr');
          const titleMatch = books.find(
            (b) =>
              b.title.toLocaleLowerCase('tr').includes(titleLower) ||
              titleLower.includes(b.title.toLocaleLowerCase('tr'))
          );

          if (titleMatch) {
            setSearchTerm(titleMatch.title);
            setScannedBanner(null);
            showToast(`Kütüphanenizde bulundu: "${titleMatch.title}" (${titleMatch.location})`);
          } else {
            setSearchTerm(onlineBook.title);
            setScannedBanner({
              isbn,
              foundOnline: onlineBook,
              matchedInLibrary: false,
            });
          }
        } else {
          setSearchTerm(isbn);
          setScannedBanner({
            isbn,
            foundOnline: null,
            matchedInLibrary: false,
            lookupError,
          });
        }
      } catch {
        setSearchTerm(isbn);
        setScannedBanner({
          isbn,
          foundOnline: null,
          matchedInLibrary: false,
        });
      } finally {
        setResolvingScan(false);
      }
    },
    [books, isAdminMode]
  );

  const handleSaveBook = async (data: BookFormData, keepOpen = false) => {
    if (editingBook) {
      const path = `books/${editingBook.id}`;
      const coverImageData = data.coverPhotoFile
        ? await compressBookCover(data.coverPhotoFile)
        : null;
      const batch = writeBatch(db);
      batch.update(doc(db, 'books', editingBook.id), {
        title: data.title,
        author: data.author,
        location: data.location,
        language: data.language,
        category: data.category,
        notes: data.notes,
        hasCoverPhoto: coverImageData
          ? true
          : data.removeCoverPhoto
            ? false
            : Boolean(editingBook.hasCoverPhoto),
        updatedAt: serverTimestamp(),
      });

      const coverRef = doc(db, 'bookCovers', editingBook.id);
      if (coverImageData) {
        batch.set(coverRef, {
          imageData: coverImageData,
          contentType: 'image/jpeg',
          updatedAt: serverTimestamp(),
        });
      } else if (data.removeCoverPhoto) {
        batch.delete(coverRef);
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      showToast(`"${data.title}" güncellendi.`);
    } else {
      const path = 'books';
      const bookRef = doc(collection(db, path));
      const coverImageData = data.coverPhotoFile
        ? await compressBookCover(data.coverPhotoFile)
        : null;
      const batch = writeBatch(db);
      batch.set(bookRef, {
        title: data.title,
        author: data.author,
        location: data.location,
        language: data.language,
        category: data.category,
        status: 'okunacak',
        notes: data.notes,
        hasCoverPhoto: Boolean(coverImageData),
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (coverImageData) {
        batch.set(doc(db, 'bookCovers', bookRef.id), {
          imageData: coverImageData,
          contentType: 'image/jpeg',
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      setScannedBanner(null);
      showToast(`"${data.title}" — ${data.location} konumuna kaydedildi.`);
    }

    if (!keepOpen) {
      setIsModalOpen(false);
      setEditingBook(null);
      setModalInitialLocation('');
      setModalPrefillData(null);
    }
  };

  const handleQuickStatusChange = async (book: Book) => {
    const nextStatus = STATUS_META[book.status].next;
    const path = `profiles/${user.uid}/reading/${book.id}`;
    setUpdatingBookId(book.id);
    try {
      await setDoc(doc(db, 'profiles', user.uid, 'reading', book.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setReadingStatuses((current) => ({ ...current, [book.id]: nextStatus }));
      showToast(`"${book.title}" — ${STATUS_META[nextStatus].label} olarak kaydedildi.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } finally {
      setUpdatingBookId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!bookToDelete) return;
    const target = bookToDelete;
    const path = `books/${target.id}`;
    setDeleting(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'books', target.id));
      if (target.hasCoverPhoto) {
        batch.delete(doc(db, 'bookCovers', target.id));
      }
      await batch.commit();
      setBookToDelete(null);
      showToast(`"${target.title}" kütüphaneden silindi.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setDeleting(false);
    }
  };

  const handleJumpToLocation = (loc: string) => {
    setLocationFilter(loc);
    setStatusFilter('tumu');
    setLanguageFilter('tumu');
    setCategoryFilter('tumu');
    setSearchTerm('');
    setScannedBanner(null);
    setActiveTab('kitaplar');
  };

  const handleMetricClick = (targetStatus: 'tumu' | BookStatus) => {
    setStatusFilter(targetStatus);
    setActiveTab('kitaplar');
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1917] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-[#FAF7F2]/95 backdrop-blur-xs border-b border-[#E6DFD3] sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('kitaplar')}
            className="font-serif text-xl font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0 cursor-pointer text-left"
          >
            Ev Kütüphanem
          </button>

          {/* Zone 2: Clean Single-Line Text Nav Links */}
          <nav
            aria-label="Ana gezinme"
            className="flex items-center gap-5 sm:gap-7 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setActiveTab('kitaplar')}
              className={`py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === 'kitaplar'
                  ? 'text-[#1C1917] border-[#9A3412]'
                  : 'text-[#57534E] border-transparent hover:text-[#1C1917]'
              }`}
            >
              Kitaplar
            </button>
            {isAdminMode && (
              <button
                type="button"
                onClick={() => setActiveTab('konumlar')}
                className={`py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === 'konumlar'
                    ? 'text-[#1C1917] border-[#9A3412]'
                    : 'text-[#57534E] border-transparent hover:text-[#1C1917]'
                }`}
              >
                Koliler &amp; Raflar
              </button>
            )}
            {isAdminMode && (
              <button
                type="button"
                onClick={() => setActiveTab('diller')}
                className={`py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === 'diller'
                    ? 'text-[#1C1917] border-[#9A3412]'
                    : 'text-[#57534E] border-transparent hover:text-[#1C1917]'
                }`}
              >
                Diller
              </button>
            )}
          </nav>

          {/* Zone 3: Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            {isAdminMode && (
              <button
                type="button"
                onClick={handleHeaderAddClick}
                title={
                  activeTab === 'konumlar' && selectedLocationInTab
                    ? `${selectedLocationInTab} konumuna kitap ekle`
                    : 'Yeni kitap ekle'
                }
                className="px-4 py-2 rounded-lg bg-[#9A3412] hover:bg-[#7C2D12] text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Kitap Ekle</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Compact Account + Editorial Metric Strip */}
        <section aria-label="Kütüphane özeti" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate text-[#57534E] font-medium">
                {user.displayName || user.email}
              </span>
              {user.displayName && user.email && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate hidden sm:inline">{user.email}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {isAdminMode ? 'Admin Paneli' : 'Kişisel Okuma Listesi'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="inline-flex items-center gap-1.5 text-xs text-[#57534E] hover:text-[#9A3412] transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Çıkış Yap</span>
            </button>
          </div>

          {!isAdminMode && <div className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-[#E6DFD3] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#EFE9DF] overflow-hidden">
            {(
              [
                {
                  key: 'tumu' as const,
                  label: 'Toplam Kitap',
                  value: stats.total,
                  accent: 'text-[#1C1917]',
                },
                {
                  key: 'okundu' as const,
                  label: 'Okundu',
                  value: stats.okundu,
                  accent: 'text-[#166534]',
                },
                {
                  key: 'okunuyor' as const,
                  label: 'Okunuyor',
                  value: stats.okunuyor,
                  accent: 'text-[#1E40AF]',
                },
                {
                  key: 'okunacak' as const,
                  label: 'Okunacak',
                  value: stats.okunacak,
                  accent: 'text-[#57534E]',
                },
              ] as const
            ).map((metric) => {
              const isSelected = activeTab === 'kitaplar' && statusFilter === metric.key;
              return (
                <button
                  key={metric.key}
                  type="button"
                  onClick={() => handleMetricClick(metric.key)}
                  className={`p-4 sm:p-5 text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#FAF7F2]' : 'hover:bg-[#FAF7F2]/60'
                  }`}
                >
                  <p className="text-xs font-medium text-[#78716C]">{metric.label}</p>
                  <p
                    className={`mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-medium ${metric.accent}`}
                  >
                    {loading ? '—' : metric.value}
                  </p>
                </button>
              );
            })}
          </div>}
        </section>

        {isAdminMode && activeTab === 'diller' ? (
          <LanguagesView
            languages={languages}
            books={catalogBooks}
            loadError={languagesLoadError}
            onCreateLanguage={handleCreateLanguage}
            onDeleteLanguage={handleDeleteLanguage}
          />
        ) : isAdminMode && activeTab === 'konumlar' ? (
          <LocationsView
            books={books}
            savedLocations={savedLocations}
            selectedLocation={selectedLocationInTab}
            onSelectCard={setSelectedLocationInTab}
            onCreateLocation={handleCreateLocation}
            onRenameLocation={handleRenameLocation}
            onDeleteLocation={handleDeleteLocation}
            onViewLocationBooks={handleJumpToLocation}
            onAddBookToLocation={(loc) => openAddModal(loc)}
          />
        ) : (
          <section className="space-y-5">
            {/* Search & Filter Toolbar */}
            <div className="space-y-3">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="flex items-stretch gap-2 flex-1">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        if (scannedBanner) setScannedBanner(null);
                      }}
                      placeholder="Kitap adı, yazar, koli veya ISBN ara..."
                      aria-label="Kitaplarda ara"
                      className="w-full pl-10 pr-9 py-2.5 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setScannedBanner(null);
                        }}
                        aria-label="Aramayı temizle"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={resolvingScan}
                    onClick={() => setIsSearchScannerOpen(true)}
                    title="Barkod okutarak kütüphanede ara"
                    aria-label="Barkod okutarak kütüphanede ara"
                    className="px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-white hover:bg-[#F3EEE6] text-[#1C1917] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {resolvingScan ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#9A3412]" />
                    ) : (
                      <ScanBarcode className="w-4 h-4 text-[#9A3412]" />
                    )}
                    <span className="hidden sm:inline">Barkodla Ara</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <select
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                    aria-label="Konum veya koliye göre filtrele"
                    className="px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors min-w-[190px]"
                  >
                    <option value="tumu">Tüm Konumlar / Koliler</option>
                    {uniqueLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>

                  <select
                    value={languageFilter}
                    onChange={(e) => setLanguageFilter(e.target.value)}
                    aria-label="Dile göre filtrele"
                    className="px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors min-w-[145px]"
                  >
                    <option value="tumu">Tüm Diller</option>
                    {Array.from(new Set(books.map((book) => book.language).filter(Boolean)))
                      .sort((a, b) => a.localeCompare(b, 'tr'))
                      .map((language) => (
                        <option key={language} value={language}>
                          {language}
                        </option>
                      ))}
                  </select>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Kategoriye göre filtrele"
                    className="px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors min-w-[145px]"
                  >
                    <option value="tumu">Tüm Kategoriler</option>
                    {Array.from(
                      new Set(
                        books
                          .map((book) => book.category)
                          .filter((category): category is string => Boolean(category))
                      )
                    )
                      .sort((a, b) => a.localeCompare(b, 'tr'))
                      .map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                  </select>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Sıralama"
                    className="px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                  >
                    <option value="newest">En Yeni Eklenen</option>
                    <option value="title_asc">Kitap Adı (A–Z)</option>
                    <option value="author_asc">Yazar (A–Z)</option>
                    <option value="language_asc">Dile Göre</option>
                    <option value="location_asc">Konuma Göre</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Interactive Segmented Status Filter */}
                {!isAdminMode && <div
                  role="tablist"
                  aria-label="Okuma durumu filtresi"
                  className="inline-flex items-center gap-1 p-1 bg-[#F3EEE6] rounded-lg overflow-x-auto max-w-full"
                >
                  {(
                    [
                      { key: 'tumu', label: 'Tümü' },
                      { key: 'okunacak', label: 'Okunacak' },
                      { key: 'okunuyor', label: 'Okunuyor' },
                      { key: 'okundu', label: 'Okundu' },
                    ] as const
                  ).map((tab) => {
                    const active = statusFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setStatusFilter(tab.key)}
                        className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-white text-[#1C1917] shadow-xs'
                            : 'text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>}

                <div className="flex items-center gap-3 text-xs text-[#78716C]">
                  {!loading && books.length > 0 && (
                    <span>
                      <span className="font-mono tabular-nums text-[#1C1917] font-medium">
                        {filteredBooks.length}
                      </span>{' '}
                      / <span className="font-mono tabular-nums">{books.length}</span> kitap
                      listeleniyor
                    </span>
                  )}

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-[#9A3412] hover:text-[#7C2D12] font-medium underline underline-offset-2 cursor-pointer whitespace-nowrap"
                    >
                      Filtreleri Temizle
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Scanned book not in library quick-add banner */}
            {isAdminMode && scannedBanner && !scannedBanner.matchedInLibrary && (
              <div className="bg-white border border-[#E6DFD3] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  {scannedBanner.foundOnline ? (
                    <>
                      <p className="font-serif text-base font-medium text-[#1C1917]">
                        {scannedBanner.foundOnline.title}
                      </p>
                      <p className="text-xs text-[#57534E]">
                        {scannedBanner.foundOnline.author
                          ? `${scannedBanner.foundOnline.author} · `
                          : ''}
                        Bu kitap kütüphanenizde kayıtlı görünmüyor.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-serif text-base font-medium text-[#1C1917]">
                        ISBN {scannedBanner.isbn} kütüphanenizde bulunamadı
                      </p>
                      <p className="text-xs text-[#57534E]">
                        {scannedBanner.lookupError
                          ? `AI araması tamamlanamadı: ${scannedBanner.lookupError}`
                          : 'Çevrimiçi kaynaklarda da eşleşme çıkmadı; isterseniz bilgilerini elle ekleyebilirsiniz.'}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const online = scannedBanner.foundOnline;
                      openAddModal(
                        locationFilter !== 'tumu' ? locationFilter : '',
                        online
                          ? {
                              title: online.title,
                              author: online.author,
                              notes: formatLookupNote(online),
                            }
                          : {
                              notes: `ISBN: ${scannedBanner.isbn}`,
                            }
                      );
                    }}
                    className="px-4 py-2 rounded-lg bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Kütüphaneme Ekle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannedBanner(null)}
                    aria-label="Bildirimi kapat"
                    className="p-2 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F3EEE6] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Book List / Loading / Empty States */}
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-3 animate-pulse"
                  >
                    <div className="h-5 w-2/3 bg-[#EFE9DF] rounded" />
                    <div className="h-4 w-1/3 bg-[#F3EEE6] rounded" />
                    <div className="pt-4 border-t border-[#EFE9DF] flex justify-between">
                      <div className="h-4 w-24 bg-[#F3EEE6] rounded" />
                      <div className="h-4 w-20 bg-[#F3EEE6] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredBooks.length === 0 ? (
              <div className="bg-white border border-[#E6DFD3] rounded-xl p-12 text-center space-y-3">
                <BookOpen className="w-9 h-9 text-[#A8A29E] mx-auto" />
                <h2 className="font-serif text-xl font-medium text-[#1C1917]">
                  {books.length === 0
                    ? 'Kütüphaneniz henüz boş'
                    : 'Seçili filtrelere uygun kitap bulunamadı'}
                </h2>
                <p className="text-sm text-[#57534E] max-w-md mx-auto leading-relaxed">
                  {books.length === 0
                    ? isAdminMode
                      ? 'Admin Paneli üzerinden önce konumları tanımlayın ve kitap kataloğunu oluşturun.'
                      : 'Kütüphane yöneticisi henüz kitap eklememiş.'
                    : 'Arama kelimesini değiştirebilir veya aktif filtreleri temizleyebilirsiniz.'}
                </p>
                {isAdminMode && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                    {books.length === 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveTab('konumlar')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#D6CEBE] bg-white hover:bg-[#FAF7F2] text-[#1C1917] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Önce Koli / Raf Ekle</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddModal('')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#9A3412] hover:bg-[#7C2D12] text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        <span>İlk Kitabını Ekle</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D6CEBE] bg-white hover:bg-[#FAF7F2] text-[#1C1917] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Filtreleri Temizle
                    </button>
                  )}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredBooks.map((book) => {
                  const meta = STATUS_META[book.status];
                  const isUpdating = updatingBookId === book.id;

                  return (
                    <article
                      key={book.id}
                      className="bg-white border border-[#E6DFD3] hover:border-[#C7BBAE] rounded-xl p-5 flex flex-col justify-between transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <BookCover
                              bookId={book.id}
                              title={book.title}
                              hasCoverPhoto={book.hasCoverPhoto}
                            />
                            <div className="min-w-0">
                              <h3 className="font-serif text-lg font-medium text-[#1C1917] leading-snug break-words">
                                {book.title}
                              </h3>
                              <p className="text-sm text-[#57534E] mt-0.5 break-words">
                                {book.author}
                              </p>
                            </div>
                          </div>

                          {isAdminMode && (
                            <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(book)}
                                title="Kitabı düzenle"
                                aria-label={`${book.title} kitabını düzenle`}
                                className="w-9 h-9 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F3EEE6] flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setBookToDelete(book)}
                                title="Kitabı sil"
                                aria-label={`${book.title} kitabını sil`}
                                className="w-9 h-9 rounded-lg text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        <p className="text-xs text-[#78716C] mt-2">
                          {book.category || 'Kategori belirtilmemiş'} <span aria-hidden="true">·</span>{' '}
                          {book.language || 'Dil belirtilmemiş'}
                        </p>
                        {book.notes && (
                          <p className="text-xs text-[#57534E] mt-3 leading-relaxed break-words">
                            {book.notes}
                          </p>
                        )}
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-[#EFE9DF] flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setLocationFilter(book.location)}
                          title={`${book.location} konumundaki tüm kitapları göster`}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#78350F] hover:text-[#9A3412] py-1 px-2 -ml-2 rounded-md hover:bg-[#F3EEE6] transition-colors cursor-pointer min-w-0"
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{book.location}</span>
                        </button>

                        {!isAdminMode && <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => void handleQuickStatusChange(book)}
                          title="Tek tıkla okuma durumunu değiştir"
                          className={`inline-flex items-center gap-1.5 text-xs font-medium py-1.5 px-2.5 -mr-2 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${meta.textClass} ${meta.hoverBgClass}`}
                        >
                          {meta.icon}
                          <span>{meta.label}</span>
                        </button>}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 border-t border-[#E6DFD3]/70 text-xs text-[#78716C] flex flex-wrap items-center justify-between gap-2">
        <span>Ev Kütüphanem</span>
        <span>Kişisel arşivin tüm cihazlarında anlık senkronize</span>
      </footer>

      <BookModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingBook(null);
          setModalInitialLocation('');
          setModalPrefillData(null);
        }}
        onSave={handleSaveBook}
        onCreateLocation={handleCreateLocation}
        onCreateCategory={handleCreateCategory}
        editingBook={editingBook}
        initialLocation={modalInitialLocation}
        prefillData={modalPrefillData}
        existingLocations={uniqueLocations}
        existingLanguages={languages.map((language) => language.name)}
        categories={categories}
      />

      {isSearchScannerOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 text-white" role="status">
              Barkod tarayıcı yükleniyor...
            </div>
          }
        >
          <BarcodeScanner
            isOpen
            title="Barkodla Kütüphanede Ara"
            subtitle="Kitabın arkasındaki barkodu okutarak hangi kolide olduğunu hemen kontrol edin."
            onDetected={(code) => void handleSearchBarcodeDetected(code)}
            onClose={() => setIsSearchScannerOpen(false)}
          />
        </Suspense>
      )}

      <ConfirmDeleteModal
        book={bookToDelete}
        deleting={deleting}
        onCancel={() => setBookToDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 max-w-sm bg-[#1C1917] text-[#FAF7F2] text-sm px-4 py-3 rounded-lg shadow-lg border border-[#292524]"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
