import { useCallback, useEffect, useMemo, useState } from 'react';
import { User, signOut } from 'firebase/auth';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  Book,
  BookFormData,
  BookStatus,
  SortOption,
  StorageLocation,
  getBookTimestampMs,
  sanitizeLocationName,
} from '../types/book';
import {
  BookLookupResult,
  formatLookupNote,
  lookupBookByIsbn,
  normalizeIsbn,
} from '../lib/bookLookup';
import BookModal from './BookModal';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import LocationsView from './LocationsView';
import BarcodeScanner from './BarcodeScanner';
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

interface LibraryDashboardProps {
  user: User;
}

type ActiveTab = 'kitaplar' | 'konumlar';

interface ScannedSearchBanner {
  isbn: string;
  foundOnline: BookLookupResult | null;
  matchedInLibrary: boolean;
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

export default function LibraryDashboard({ user }: LibraryDashboardProps) {
  const [books, setBooks] = useState<Book[]>([]);
  const [savedLocations, setSavedLocations] = useState<StorageLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('kitaplar');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'tumu' | BookStatus>('tumu');
  const [locationFilter, setLocationFilter] = useState<string>('tumu');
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
    const q = query(collection(db, booksPath), where('userId', '==', user.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Book[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || ''),
            author: String(data.author || ''),
            location: String(data.location || ''),
            status: (data.status as BookStatus) || 'okunacak',
            notes: typeof data.notes === 'string' ? data.notes : '',
            userId: String(data.userId || ''),
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        setBooks(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, booksPath);
      }
    );

    return () => unsubscribe();
  }, [user.uid]);

  useEffect(() => {
    const locationsPath = 'locations';
    const q = query(collection(db, locationsPath), where('userId', '==', user.uid));

    const unsubscribe = onSnapshot(
      q,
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
      const matchesStatus = statusFilter === 'tumu' || book.status === statusFilter;
      const matchesLocation = locationFilter === 'tumu' || book.location === locationFilter;
      const matchesSearch =
        !term ||
        book.title.toLocaleLowerCase('tr').includes(term) ||
        book.author.toLocaleLowerCase('tr').includes(term) ||
        book.location.toLocaleLowerCase('tr').includes(term) ||
        book.notes.toLocaleLowerCase('tr').includes(term);

      return matchesStatus && matchesLocation && matchesSearch;
    });

    const sorted = [...matched];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'title_asc':
          return a.title.localeCompare(b.title, 'tr');
        case 'author_asc':
          return a.author.localeCompare(b.author, 'tr');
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
  }, [books, searchTerm, statusFilter, locationFilter, sortBy]);

  const hasActiveFilters =
    searchTerm.trim() !== '' || statusFilter !== 'tumu' || locationFilter !== 'tumu';

  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('tumu');
    setLocationFilter('tumu');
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

  const handleDeleteLocation = async (locationId: string, locationName: string) => {
    const path = `locations/${locationId}`;
    try {
      await deleteDoc(doc(db, 'locations', locationId));
      showToast(`"${locationName}" konumu silindi.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleSearchBarcodeDetected = useCallback(
    async (rawCode: string) => {
      setIsSearchScannerOpen(false);
      const isbn = normalizeIsbn(rawCode) || rawCode.trim();
      setActiveTab('kitaplar');
      setStatusFilter('tumu');
      setLocationFilter('tumu');
      setResolvingScan(true);
      setScannedBanner(null);

      try {
        const isbnLower = isbn.toLocaleLowerCase('tr');
        const directMatch = books.find((b) =>
          b.notes.toLocaleLowerCase('tr').includes(isbnLower)
        );

        const onlineBook = await lookupBookByIsbn(isbn);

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
    [books]
  );

  const handleSaveBook = async (data: BookFormData, keepOpen = false) => {
    if (editingBook) {
      const path = `books/${editingBook.id}`;
      try {
        await updateDoc(doc(db, 'books', editingBook.id), {
          title: data.title,
          author: data.author,
          location: data.location,
          status: data.status,
          notes: data.notes,
          updatedAt: serverTimestamp(),
        });
        showToast(`"${data.title}" güncellendi.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    } else {
      const path = 'books';
      try {
        await addDoc(collection(db, path), {
          title: data.title,
          author: data.author,
          location: data.location,
          status: data.status,
          notes: data.notes,
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setScannedBanner(null);
        showToast(`"${data.title}" — ${data.location} konumuna kaydedildi.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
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
    const path = `books/${book.id}`;
    setUpdatingBookId(book.id);
    try {
      await updateDoc(doc(db, 'books', book.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showToast(`"${book.title}" → ${STATUS_META[nextStatus].label}`);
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
      await deleteDoc(doc(db, 'books', target.id));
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
              Kitaplarım
            </button>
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
          </nav>

          {/* Zone 3: Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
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
                {uniqueLocations.length} konum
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

          <div className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-[#E6DFD3] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#EFE9DF] overflow-hidden">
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
          </div>
        </section>

        {activeTab === 'konumlar' ? (
          <LocationsView
            books={books}
            savedLocations={savedLocations}
            selectedLocation={selectedLocationInTab}
            onSelectCard={setSelectedLocationInTab}
            onCreateLocation={handleCreateLocation}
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
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Sıralama"
                    className="px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                  >
                    <option value="newest">En Yeni Eklenen</option>
                    <option value="title_asc">Kitap Adı (A–Z)</option>
                    <option value="author_asc">Yazar (A–Z)</option>
                    <option value="location_asc">Konuma Göre</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Interactive Segmented Status Filter */}
                <div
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
                </div>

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
            {scannedBanner && !scannedBanner.matchedInLibrary && (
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
                        Çevrimiçi kaynaklarda da eşleşme çıkmadı; isterseniz bilgilerini elle
                        ekleyebilirsiniz.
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
                    ? 'Önce Koliler & Raflar sekmesinden konumlarınızı tanımlayabilir veya doğrudan ilk kitabınızı ekleyebilirsiniz.'
                    : 'Arama kelimesini değiştirebilir veya aktif filtreleri temizleyebilirsiniz.'}
                </p>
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
                          <div className="min-w-0">
                            <h3 className="font-serif text-lg font-medium text-[#1C1917] leading-snug break-words">
                              {book.title}
                            </h3>
                            <p className="text-sm text-[#57534E] mt-0.5 break-words">
                              {book.author}
                            </p>
                          </div>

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
                        </div>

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

                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => void handleQuickStatusChange(book)}
                          title="Tek tıkla okuma durumunu değiştir"
                          className={`inline-flex items-center gap-1.5 text-xs font-medium py-1.5 px-2.5 -mr-2 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${meta.textClass} ${meta.hoverBgClass}`}
                        >
                          {meta.icon}
                          <span>{meta.label}</span>
                        </button>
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
        editingBook={editingBook}
        initialLocation={modalInitialLocation}
        prefillData={modalPrefillData}
        existingLocations={uniqueLocations}
      />

      <BarcodeScanner
        isOpen={isSearchScannerOpen}
        title="Barkodla Kütüphanede Ara"
        subtitle="Kitabın arkasındaki barkodu okutarak hangi kolide olduğunu hemen kontrol edin."
        onDetected={(code) => void handleSearchBarcodeDetected(code)}
        onClose={() => setIsSearchScannerOpen(false)}
      />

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
