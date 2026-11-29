import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Book,
  BookFormData,
  BookStatus,
  BOOK_CONSTRAINTS,
  sanitizeBookFormData,
  validateBookFormData,
  validateLocationName,
} from '../types/book';
import {
  BookLookupResult,
  formatLookupNote,
  lookupBookByIsbn,
  normalizeIsbn,
  searchBooksOnline,
} from '../lib/bookLookup';
import BarcodeScanner from './BarcodeScanner';
import {
  X,
  Loader2,
  Check,
  ScanBarcode,
  Search,
  BookOpen,
  Plus,
} from 'lucide-react';

interface BookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: BookFormData, keepOpen?: boolean) => Promise<void>;
  onCreateLocation: (name: string) => Promise<string | null>;
  editingBook: Book | null;
  initialLocation?: string;
  prefillData?: Partial<BookFormData> | null;
  existingLocations: string[];
}

const STATUS_OPTIONS: { value: BookStatus; label: string }[] = [
  { value: 'okunacak', label: 'Okunacak' },
  { value: 'okunuyor', label: 'Okunuyor' },
  { value: 'okundu', label: 'Okundu' },
];

export default function BookModal({
  isOpen,
  onClose,
  onSave,
  onCreateLocation,
  editingBook,
  initialLocation = '',
  prefillData = null,
  existingLocations,
}: BookModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<BookStatus>('okunacak');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [batchCount, setBatchCount] = useState(0);

  // Inline quick location creator inside modal
  const [showNewLocationInput, setShowNewLocationInput] = useState(false);
  const [newLocationDraft, setNewLocationDraft] = useState('');
  const [creatingLocation, setCreatingLocation] = useState(false);
  const [newLocationError, setNewLocationError] = useState('');

  // Online lookup & barcode state
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResults, setLookupResults] = useState<BookLookupResult[]>([]);
  const [lookupFeedback, setLookupFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  const titleInputRef = useRef<HTMLInputElement>(null);
  const locationSelectRef = useRef<HTMLSelectElement>(null);
  const newLocationInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    setValidationError('');
    setBatchCount(0);
    setLookupQuery('');
    setLookupResults([]);
    setLookupFeedback(null);
    setIsScannerOpen(false);
    setNewLocationDraft('');
    setNewLocationError('');
    setShowNewLocationInput(existingLocations.length === 0);

    if (editingBook) {
      setTitle(editingBook.title);
      setAuthor(editingBook.author);
      setLocation(editingBook.location);
      setStatus(editingBook.status);
      setNotes(editingBook.notes || '');
    } else {
      const targetLocation = prefillData?.location || initialLocation || '';
      setTitle(prefillData?.title || '');
      setAuthor(prefillData?.author || '');
      setLocation(targetLocation);
      setStatus(prefillData?.status || 'okunacak');
      setNotes(prefillData?.notes || '');
    }

    const timer = window.setTimeout(() => {
      if (prefillData?.title && !(prefillData?.location || initialLocation)) {
        locationSelectRef.current?.focus();
      } else {
        titleInputRef.current?.focus();
      }
    }, 50);

    return () => window.clearTimeout(timer);
  }, [editingBook, initialLocation, prefillData, isOpen, existingLocations.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !isScannerOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, isScannerOpen, onClose]);

  const applyLookupResult = useCallback(
    (result: BookLookupResult) => {
      setTitle(result.title.slice(0, BOOK_CONSTRAINTS.TITLE_MAX));
      if (result.author) {
        setAuthor(result.author.slice(0, BOOK_CONSTRAINTS.AUTHOR_MAX));
      }
      const autoNote = formatLookupNote(result);
      if (autoNote) {
        setNotes(autoNote.slice(0, BOOK_CONSTRAINTS.NOTES_MAX));
      }
      setLookupResults([]);
      setValidationError('');
      setLookupFeedback({
        type: 'success',
        text: `Bilgiler otomatik dolduruldu (${result.source}).`,
      });

      window.setTimeout(() => {
        if (!location.trim()) {
          locationSelectRef.current?.focus();
        }
      }, 40);
    },
    [location]
  );

  const handleOnlineSearch = async () => {
    const trimmed = lookupQuery.trim();
    if (!trimmed) return;

    setLookupLoading(true);
    setLookupFeedback(null);
    setLookupResults([]);

    try {
      const { isIsbnQuery, normalizedIsbn, results } = await searchBooksOnline(trimmed);

      if (results.length === 0) {
        if (isIsbnQuery && normalizedIsbn) {
          if (!notes.trim()) {
            setNotes(`ISBN: ${normalizedIsbn}`);
          }
          setLookupFeedback({
            type: 'info',
            text: `ISBN (${normalizedIsbn}) çevrimiçi kaynaklarda bulunamadı. Kitap bilgilerini elle doldurabilirsiniz.`,
          });
        } else {
          setLookupFeedback({
            type: 'info',
            text: 'Eşleşen kitap bulunamadı. Farklı anahtar kelime veya ISBN deneyebilirsiniz.',
          });
        }
        return;
      }

      if (isIsbnQuery || results.length === 1) {
        applyLookupResult(results[0]);
      } else {
        setLookupResults(results);
      }
    } catch {
      setLookupFeedback({
        type: 'error',
        text: 'Kitap arama servisine ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
      });
    } finally {
      setLookupLoading(false);
    }
  };

  const handleBarcodeDetected = useCallback(
    async (rawCode: string) => {
      setIsScannerOpen(false);
      const isbn = normalizeIsbn(rawCode);
      setLookupQuery(isbn || rawCode);
      setLookupLoading(true);
      setLookupFeedback(null);
      setLookupResults([]);

      try {
        const result = await lookupBookByIsbn(isbn || rawCode);
        if (result) {
          applyLookupResult(result);
        } else {
          if (isbn && !notes.trim()) {
            setNotes(`ISBN: ${isbn}`);
          }
          setLookupFeedback({
            type: 'info',
            text: `Barkod okundu (${isbn || rawCode}), ancak çevrimiçi veritabanında eşleşme bulunamadı. Bilgileri elle girebilirsiniz.`,
          });
          window.setTimeout(() => titleInputRef.current?.focus(), 40);
        }
      } catch {
        setLookupFeedback({
          type: 'error',
          text: 'Barkod okundu fakat kitap bilgileri alınamadı. Lütfen tekrar deneyin veya elle girin.',
        });
      } finally {
        setLookupLoading(false);
      }
    },
    [applyLookupResult, notes]
  );

  const handleQuickAddLocation = async () => {
    setNewLocationError('');
    const err = validateLocationName(newLocationDraft);
    if (err) {
      setNewLocationError(err);
      return;
    }

    setCreatingLocation(true);
    try {
      const savedName = await onCreateLocation(newLocationDraft);
      if (savedName) {
        setLocation(savedName);
        setNewLocationDraft('');
        setShowNewLocationInput(false);
        setValidationError('');
      }
    } catch {
      setNewLocationError('Konum eklenirken bir hata oluştu.');
    } finally {
      setCreatingLocation(false);
    }
  };

  if (!isOpen) return null;

  const selectableLocations =
    location && !existingLocations.includes(location)
      ? [location, ...existingLocations]
      : existingLocations;

  const submitForm = async (keepOpen: boolean) => {
    setValidationError('');
    const candidate: BookFormData = { title, author, location, status, notes };
    const err = validateBookFormData(candidate);
    if (err) {
      setValidationError(err);
      return;
    }

    const sanitized = sanitizeBookFormData(candidate);

    setSaving(true);
    try {
      await onSave(sanitized, keepOpen);
      if (keepOpen) {
        // Seri ekleme: seçili koli/raf sabit kalır, yeni kitap için alanlar sıfırlanır
        setTitle('');
        setAuthor('');
        setNotes('');
        setLookupQuery('');
        setLookupResults([]);
        setLookupFeedback(null);
        setBatchCount((c) => c + 1);
        window.setTimeout(() => {
          titleInputRef.current?.focus();
        }, 40);
      }
    } catch {
      setValidationError('Kayıt sırasında bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitForm(false);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-[#1C1917]/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="book-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget && !saving) onClose();
        }}
      >
        <div className="bg-white w-full max-w-lg rounded-xl border border-[#E6DFD3] shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#EFE9DF] shrink-0">
            <div>
              <h2
                id="book-modal-title"
                className="font-serif text-xl font-medium text-[#1C1917]"
              >
                {editingBook ? 'Kitabı Düzenle' : 'Yeni Kitap Ekle'}
              </h2>
              {!editingBook && batchCount > 0 && (
                <p className="text-xs text-[#166534] mt-0.5 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Bu oturumda <span className="font-mono tabular-nums">{batchCount}</span> kitap
                    eklendi · Konum sabit tutuldu
                  </span>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Pencereyi kapat"
              className="w-10 h-10 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F3EEE6] flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="overflow-y-auto flex-1">
            {/* Online Lookup & Barcode Auto-Fill Strip */}
            <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#EFE9DF] space-y-3">
              <label
                htmlFor="book-lookup-input"
                className="block text-xs font-medium text-[#57534E]"
              >
                Barkod okut veya internetten ara — bilgiler otomatik dolsun
              </label>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="book-lookup-input"
                    type="text"
                    value={lookupQuery}
                    onChange={(e) => setLookupQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleOnlineSearch();
                      }
                    }}
                    placeholder="ISBN (978...) veya kitap adı yaz..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={lookupLoading || !lookupQuery.trim()}
                    onClick={() => void handleOnlineSearch()}
                    className="px-3.5 py-2 rounded-lg border border-[#D6CEBE] bg-white hover:bg-[#F3EEE6] text-[#1C1917] text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {lookupLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Getir</span>
                  </button>

                  <button
                    type="button"
                    disabled={lookupLoading}
                    onClick={() => setIsScannerOpen(true)}
                    className="px-3.5 py-2 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-[#FAF7F2] text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ScanBarcode className="w-4 h-4 shrink-0" />
                    <span>Barkod Tara</span>
                  </button>
                </div>
              </div>

              {lookupFeedback && (
                <p
                  role="status"
                  className={`text-xs leading-relaxed ${
                    lookupFeedback.type === 'success'
                      ? 'text-[#166534]'
                      : lookupFeedback.type === 'error'
                        ? 'text-[#991B1B]'
                        : 'text-[#57534E]'
                  }`}
                >
                  {lookupFeedback.text}
                </p>
              )}

              {lookupResults.length > 0 && (
                <div className="divide-y divide-[#EFE9DF] border-t border-[#E6DFD3] pt-1 max-h-56 overflow-y-auto">
                  {lookupResults.map((item) => {
                    const thumbBroken = brokenThumbs[item.id];
                    const metaParts = [item.author, item.publisher, item.publishedYear].filter(
                      Boolean
                    );

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => applyLookupResult(item)}
                        className="w-full py-2.5 px-2 text-left hover:bg-white rounded-md transition-colors flex items-start gap-3 cursor-pointer"
                      >
                        <div className="w-9 h-12 rounded bg-[#EFE9DF] border border-[#E6DFD3] overflow-hidden shrink-0 flex items-center justify-center">
                          {item.thumbnail && !thumbBroken ? (
                            <img
                              src={item.thumbnail}
                              alt={`${item.title} kapak görseli`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenThumbs((prev) => ({ ...prev, [item.id]: true }))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <BookOpen className="w-4 h-4 text-[#78716C]" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="font-serif text-sm font-medium text-[#1C1917] leading-snug line-clamp-1">
                            {item.title}
                          </p>
                          <p className="text-xs text-[#57534E] mt-0.5 line-clamp-1">
                            {metaParts.length > 0 ? metaParts.join(' · ') : item.source}
                          </p>
                          {item.isbn && (
                            <p className="text-[11px] font-mono tabular-nums text-[#78716C] mt-0.5">
                              ISBN {item.isbn}
                            </p>
                          )}
                        </div>

                        <span className="text-xs font-medium text-[#9A3412] shrink-0 self-center whitespace-nowrap">
                          Seç
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
              {validationError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm"
                >
                  {validationError}
                </div>
              )}

              <div>
                <label
                  htmlFor="book-title-input"
                  className="block text-sm font-medium text-[#1C1917] mb-1.5"
                >
                  Kitap Adı
                </label>
                <input
                  ref={titleInputRef}
                  id="book-title-input"
                  type="text"
                  required
                  maxLength={BOOK_CONSTRAINTS.TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Örn: Suç ve Ceza"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:bg-white focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="book-author-input"
                  className="block text-sm font-medium text-[#1C1917] mb-1.5"
                >
                  Yazar
                </label>
                <input
                  id="book-author-input"
                  type="text"
                  required
                  maxLength={BOOK_CONSTRAINTS.AUTHOR_MAX}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Örn: Fyodor Dostoyevski"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:bg-white focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                />
              </div>

              {/* Location Listbox + Quick New Koli/Raf Creator */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="book-location-select"
                    className="block text-sm font-medium text-[#1C1917]"
                  >
                    Evdeki Konumu / Koli
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewLocationInput((prev) => !prev);
                      setNewLocationError('');
                      window.setTimeout(() => newLocationInputRef.current?.focus(), 40);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#9A3412] hover:text-[#7C2D12] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showNewLocationInput ? 'Listeden Seç' : 'Yeni Koli / Raf Ekle'}</span>
                  </button>
                </div>

                <select
                  ref={locationSelectRef}
                  id="book-location-select"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 text-[#1C1917] text-sm focus:outline-none focus:bg-white focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                >
                  <option value="" disabled>
                    {selectableLocations.length === 0
                      ? 'Önce aşağıdan bir koli veya raf ekleyin...'
                      : 'Listeden koli veya raf seçin...'}
                  </option>
                  {selectableLocations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>

                {showNewLocationInput && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#EFE9DF] space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        ref={newLocationInputRef}
                        type="text"
                        maxLength={BOOK_CONSTRAINTS.LOCATION_MAX}
                        value={newLocationDraft}
                        onChange={(e) => setNewLocationDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleQuickAddLocation();
                          }
                        }}
                        placeholder="Yeni koli veya raf adı (Örn: Koli 1, Salon Üst Raf)"
                        aria-label="Yeni koli veya raf adı"
                        className="flex-1 px-3 py-2 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15"
                      />
                      <button
                        type="button"
                        disabled={creatingLocation || !newLocationDraft.trim()}
                        onClick={() => void handleQuickAddLocation()}
                        className="px-3.5 py-2 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-[#FAF7F2] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {creatingLocation && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Listeye Ekle</span>
                      </button>
                    </div>
                    {newLocationError && (
                      <p className="text-xs text-[#991B1B]">{newLocationError}</p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <span className="block text-sm font-medium text-[#1C1917] mb-1.5">
                  Okuma Durumu
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F3EEE6] rounded-lg">
                  {STATUS_OPTIONS.map((item) => {
                    const active = status === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => setStatus(item.value)}
                        className={`py-2 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-white text-[#1C1917] shadow-xs'
                            : 'text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="book-notes-input"
                    className="block text-sm font-medium text-[#1C1917]"
                  >
                    Not (İsteğe bağlı)
                  </label>
                  <span className="text-xs font-mono tabular-nums text-[#78716C]">
                    {notes.length}/{BOOK_CONSTRAINTS.NOTES_MAX}
                  </span>
                </div>
                <textarea
                  id="book-notes-input"
                  rows={2}
                  maxLength={BOOK_CONSTRAINTS.NOTES_MAX}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Örn: İş Bankası Yayınları, 140. sayfadayım..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:bg-white focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 resize-none transition-colors"
                />
              </div>

              <div className="pt-3 border-t border-[#EFE9DF] flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EEE6] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Kapat
                </button>

                {!editingBook && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void submitForm(true)}
                    className="px-4 py-2.5 rounded-lg text-sm font-medium border border-[#9A3412] text-[#9A3412] hover:bg-[#9A3412]/5 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Kaydet ve Yeni Ekle
                  </button>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-lg text-sm font-medium bg-[#9A3412] hover:bg-[#7C2D12] text-white flex items-center gap-2 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingBook ? 'Güncelle' : 'Kaydet'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <BarcodeScanner
        isOpen={isScannerOpen}
        title="Kitap Barkodu Tara"
        subtitle="Kitabın arkasındaki ISBN barkodunu kameraya gösterin; bilgiler otomatik dolsun."
        onDetected={(code) => void handleBarcodeDetected(code)}
        onClose={() => setIsScannerOpen(false)}
      />
    </>
  );
}
