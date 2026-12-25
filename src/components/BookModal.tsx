import { lazy, Suspense, useState, useEffect, useRef, useCallback } from 'react';
import {
  Book,
  BookCategory,
  BookFormData,
  BOOK_CATEGORIES,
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
import {
  lookupBookByCoverPhoto,
  lookupBookWithAi,
  suggestBookCategory,
} from '../lib/aiBookLookup';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  X,
  Loader2,
  Check,
  ScanBarcode,
  Search,
  BookOpen,
  Plus,
  Camera,
  ImagePlus,
  Trash2,
  Sparkles,
} from 'lucide-react';

const BarcodeScanner = lazy(() => import('./BarcodeScanner'));

interface BookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: BookFormData, keepOpen?: boolean) => Promise<void>;
  onCreateLocation: (name: string) => Promise<string | null>;
  onCreateCategory: (name: string) => Promise<string | null>;
  editingBook: Book | null;
  initialLocation?: string;
  prefillData?: Partial<BookFormData> | null;
  existingLocations: string[];
  existingLanguages: string[];
  categories: BookCategory[];
}

function getSaveErrorMessage(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  let message = rawMessage;

  try {
    const parsed = JSON.parse(rawMessage) as { error?: unknown };
    if (typeof parsed.error === 'string') {
      message = parsed.error;
    }
  } catch {
    // Keep the original error message when it is not serialized JSON.
  }

  if (message.toLowerCase().includes('permission') || message.toLowerCase().includes('insufficient')) {
    return 'Firebase kaydetme iznini reddetti. Admin hesabıyla giriş yaptığınızı ve Firebase projesine güncel Firestore kurallarının yüklendiğini kontrol edin.';
  }
  if (
    message.toLowerCase().includes('resource-exhausted') ||
    message.toLowerCase().includes('maximum size')
  ) {
    return 'Firestore ücretsiz kota veya görsel boyutu sınırı aşıldı. Daha küçük bir fotoğraf deneyin ya da kota yenilenince tekrar kaydedin.';
  }

  return `Kayıt sırasında hata oluştu: ${message}`;
}

export default function BookModal({
  isOpen,
  onClose,
  onSave,
  onCreateLocation,
  onCreateCategory,
  editingBook,
  initialLocation = '',
  prefillData = null,
  existingLocations,
  existingLanguages,
  categories,
}: BookModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [location, setLocation] = useState('');
  const [language, setLanguage] = useState('');
  const [category, setCategory] = useState('');
  const [suggestingCategory, setSuggestingCategory] = useState(false);
  const [categorySuggestionMessage, setCategorySuggestionMessage] = useState('');
  const [newCategoryDraft, setNewCategoryDraft] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [notes, setNotes] = useState('');
  const [coverPhotoFile, setCoverPhotoFile] = useState<File | null>(null);
  const [removeCoverPhoto, setRemoveCoverPhoto] = useState(false);
  const [existingCoverPhotoUrl, setExistingCoverPhotoUrl] = useState<string | null>(null);
  const [coverPhotoPreviewUrl, setCoverPhotoPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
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
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const coverScanInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    setValidationError('');
    setPhotoError('');
    setCoverPhotoFile(null);
    setRemoveCoverPhoto(false);
    setExistingCoverPhotoUrl(null);
    setBatchCount(0);
    setLookupQuery('');
    setLookupResults([]);
    setLookupFeedback(null);
    setIsScannerOpen(false);
    setCategorySuggestionMessage('');
    setSuggestingCategory(false);
    setNewLocationDraft('');
    setNewLocationError('');
    setShowNewLocationInput(existingLocations.length === 0);

    if (editingBook) {
      setTitle(editingBook.title);
      setAuthor(editingBook.author);
      setLocation(editingBook.location);
      setLanguage(editingBook.language);
      setCategory(editingBook.category || '');
      setNewCategoryDraft('');
      setNotes(editingBook.notes || '');
    } else {
      const targetLocation = prefillData?.location || initialLocation || '';
      setTitle(prefillData?.title || '');
      setAuthor(prefillData?.author || '');
      setLocation(targetLocation);
      setLanguage(prefillData?.language || '');
      setCategory(prefillData?.category || '');
      setNewCategoryDraft('');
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
  }, [editingBook, initialLocation, prefillData, isOpen]);

  useEffect(() => {
    if (!isOpen || !editingBook?.hasCoverPhoto) return;

    let active = true;
    void getDoc(doc(db, 'bookCovers', editingBook.id))
      .then((snapshot) => {
        const imageData = snapshot.data()?.imageData;
        if (active && typeof imageData === 'string') {
          setExistingCoverPhotoUrl(imageData);
        }
      })
      .catch((error: unknown) => {
        console.error(`Failed to load the cover photo for book ${editingBook.id}:`, error);
        if (active) setPhotoError('Mevcut kitap fotoğrafı yüklenemedi.');
      });

    return () => {
      active = false;
    };
  }, [editingBook, isOpen]);

  useEffect(() => {
    if (coverPhotoFile) {
      const previewUrl = URL.createObjectURL(coverPhotoFile);
      setCoverPhotoPreviewUrl(previewUrl);
      return () => URL.revokeObjectURL(previewUrl);
    }

    setCoverPhotoPreviewUrl(
      isOpen && !removeCoverPhoto ? existingCoverPhotoUrl : null
    );
  }, [coverPhotoFile, existingCoverPhotoUrl, isOpen, removeCoverPhoto]);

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
      setAuthor(result.author.slice(0, BOOK_CONSTRAINTS.AUTHOR_MAX));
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
          const aiResult = await lookupBookWithAi(normalizedIsbn);
          if (aiResult) {
            applyLookupResult(aiResult);
            return;
          }
          if (!notes.trim()) {
            setNotes(`ISBN: ${normalizedIsbn}`);
          }
          setLookupFeedback({
            type: 'info',
            text: `ISBN (${normalizedIsbn}) kitap kataloglarında ve AI web aramasında bulunamadı. Bilgileri elle doldurabilirsiniz.`,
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
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setLookupFeedback({
        type: 'error',
        text: errorMessage.includes('GEMINI_API_KEY')
          ? 'AI araması için GEMINI_API_KEY değerini Vercel sunucu ortamında tanımlayın.'
          : 'Kitap arama servisine ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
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
        let result = await lookupBookByIsbn(isbn || rawCode);
        if (!result && isbn) {
          result = await lookupBookWithAi(isbn);
        }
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
          type: 'info',
          text: 'Kitap kataloglarında eşleşme bulunamadı ve AI araması kullanılamıyor. Gemini anahtarını sunucu ortamında tanımlayın veya bilgileri elle girin.',
        });
      } finally {
        setLookupLoading(false);
      }
    },
    [applyLookupResult, notes]
  );

  const handleCoverScanSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLookupFeedback({ type: 'error', text: 'Kitap kapağının net bir fotoğrafını seçin.' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setLookupFeedback({
        type: 'error',
        text: 'Kapak fotoğrafı en fazla 10 MB olabilir. Daha küçük bir görsel deneyin.',
      });
      return;
    }

    setLookupLoading(true);
    setLookupFeedback(null);
    setLookupResults([]);
    try {
      const result = await lookupBookByCoverPhoto(file);
      if (result) {
        applyLookupResult(result);
      } else {
        setLookupFeedback({
          type: 'info',
          text: 'Kapaktaki kitap net olarak eşleştirilemedi. Başlık ve yazar görünür olacak şekilde tekrar deneyin veya elle arayın.',
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLookupFeedback({
        type: 'error',
        text: message.includes('GEMINI_API_KEY')
          ? 'Kapak taraması için GEMINI_API_KEY değerini Vercel sunucu ortamında tanımlayın.'
          : `Kapak taraması başarısız oldu: ${message}`,
      });
    } finally {
      setLookupLoading(false);
    }
  };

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

  const handleCoverPhotoSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError('Lütfen geçerli bir görsel dosyası seçin.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError('Fotoğraf en fazla 10 MB olabilir.');
      return;
    }

    setPhotoError('');
    setRemoveCoverPhoto(false);
    setCoverPhotoFile(file);
  };

  const handleSuggestCategory = async () => {
    if (!title.trim() || !author.trim()) {
      setCategorySuggestionMessage('Öneri için önce kitap adını ve yazarı girin.');
      return;
    }

    setSuggestingCategory(true);
    setCategorySuggestionMessage('');
    try {
      const suggestion = await suggestBookCategory(
        title.trim(),
        author.trim(),
        categories.map((item) => item.name)
      );
      const savedCategory = await onCreateCategory(suggestion);
      if (!savedCategory) throw new Error('Önerilen kategori listeye eklenemedi.');
      setCategory(savedCategory);
      setCategorySuggestionMessage(`Gemini önerisi listeye eklendi: ${savedCategory}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCategorySuggestionMessage(
        message.includes('GEMINI_API_KEY')
          ? 'AI kategori önerisi için GEMINI_API_KEY değerini Vercel sunucu ortamında tanımlayın.'
          : `AI kategori önerisi alınamadı: ${message}`
      );
    } finally {
      setSuggestingCategory(false);
    }
  };

  const handleAddCategory = async () => {
    const trimmed = newCategoryDraft.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      setCategorySuggestionMessage('Eklemek için kategori adı girin.');
      return;
    }
    if (trimmed.length > BOOK_CONSTRAINTS.CATEGORY_MAX) {
      setCategorySuggestionMessage(
        `Kategori adı en fazla ${BOOK_CONSTRAINTS.CATEGORY_MAX} karakter olabilir.`
      );
      return;
    }

    setCreatingCategory(true);
    setCategorySuggestionMessage('');
    try {
      const savedCategory = await onCreateCategory(trimmed);
      if (!savedCategory) throw new Error('Kategori listeye eklenemedi.');
      setCategory(savedCategory);
      setNewCategoryDraft('');
      setCategorySuggestionMessage(`Kategori listeye eklendi: ${savedCategory}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCategorySuggestionMessage(`Kategori eklenemedi: ${message}`);
    } finally {
      setCreatingCategory(false);
    }
  };

  if (!isOpen) return null;

  const selectableLocations =
    location && !existingLocations.includes(location)
      ? [location, ...existingLocations]
      : existingLocations;

  const submitForm = async (keepOpen: boolean) => {
    setValidationError('');
    const candidate: BookFormData = {
      title,
      author,
      location,
      language,
      category,
      notes,
      coverPhotoFile,
      removeCoverPhoto,
    };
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
        setCategory('');
        setCategorySuggestionMessage('');
        setNotes('');
        setCoverPhotoFile(null);
        setRemoveCoverPhoto(false);
        setPhotoError('');
        setLookupQuery('');
        setLookupResults([]);
        setLookupFeedback(null);
        setBatchCount((c) => c + 1);
        window.setTimeout(() => {
          titleInputRef.current?.focus();
        }, 40);
      }
    } catch (error) {
      setValidationError(getSaveErrorMessage(error));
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
                Barkod okut, ön kapağı tara veya internetten ara — bilgiler otomatik dolsun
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
                  <input
                    ref={coverScanInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleCoverScanSelected}
                    className="hidden"
                    aria-label="Kitabın ön kapağını taramak için fotoğraf çek"
                  />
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
                  <button
                    type="button"
                    disabled={lookupLoading}
                    onClick={() => coverScanInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-lg border border-[#D6CEBE] bg-white hover:bg-[#F3EEE6] text-[#1C1917] text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {lookupLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>Kapağı Tara</span>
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
              <p className="text-[11px] leading-relaxed text-[#78716C]">
                Kapak taraması fotoğrafı Gemini ile analiz eder; fotoğraf kitap kaydına eklenmez.
              </p>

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
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setCategory('');
                    setCategorySuggestionMessage('');
                  }}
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
                  onChange={(e) => {
                    setAuthor(e.target.value);
                    setCategory('');
                    setCategorySuggestionMessage('');
                  }}
                  placeholder="Örn: Fyodor Dostoyevski"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:bg-white focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="book-language-select"
                  className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                >
                  Kitap Dili
                </label>
                <select
                  id="book-language-select"
                  required
                  value={language}
                  onChange={(event) => setLanguage(event.target.value)}
                  className="w-full rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#9A3412] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#9A3412]/15"
                >
                  <option value="" disabled>
                    Diller sekmesinden dil ekleyip buradan seçin...
                  </option>
                  {existingLanguages.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                  {language && !existingLanguages.includes(language) && (
                    <option value={language}>{language}</option>
                  )}
                </select>
                {existingLanguages.length === 0 && (
                  <p className="mt-1.5 text-xs text-[#9A3412]">
                    Önce Admin Paneli içindeki Diller sekmesinden dil ekleyin.
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="book-category-select"
                    className="block text-sm font-medium text-[#1C1917]"
                  >
                    Kitap Kategorisi
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSuggestCategory()}
                    disabled={suggestingCategory || !title.trim() || !author.trim()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#9A3412] hover:text-[#7C2D12] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {suggestingCategory ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>{suggestingCategory ? 'Öneriliyor...' : 'AI ile öner'}</span>
                  </button>
                </div>
                <select
                  id="book-category-select"
                  required
                  value={category}
                  onChange={(event) => {
                    setCategory(event.target.value);
                    setCategorySuggestionMessage('');
                  }}
                  className="w-full rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#9A3412] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#9A3412]/15"
                >
                  <option value="" disabled>Kategori seçin veya AI'dan öneri alın...</option>
                  {BOOK_CATEGORIES.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                  {categories
                    .filter((item) => !BOOK_CATEGORIES.some((preset) => preset === item.name))
                    .map((item) => (
                      <option key={item.id} value={item.name}>{item.name}</option>
                    ))}
                  {category &&
                    !BOOK_CATEGORIES.some((item) => item === category) &&
                    !categories.some((item) => item.name === category) && (
                      <option value={category}>{category}</option>
                    )}
                </select>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    maxLength={BOOK_CONSTRAINTS.CATEGORY_MAX}
                    value={newCategoryDraft}
                    onChange={(event) => setNewCategoryDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void handleAddCategory();
                      }
                    }}
                    aria-label="Yeni kitap kategorisi"
                    placeholder="Listede yoksa yeni kategori yazın"
                    className="min-w-0 flex-1 rounded-lg border border-[#D6CEBE] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#9A3412]/15"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddCategory()}
                    disabled={creatingCategory || !newCategoryDraft.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#D6CEBE] bg-white px-3 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F3EEE6] disabled:opacity-50 cursor-pointer"
                  >
                    {creatingCategory ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Listeye ekle
                  </button>
                </div>
                {categorySuggestionMessage && (
                  <p
                    className={`mt-1.5 text-xs ${
                      categorySuggestionMessage.startsWith('AI kategori önerisi alınamadı')
                        ? 'text-[#991B1B]'
                        : 'text-[#57534E]'
                    }`}
                    role="status"
                  >
                    {categorySuggestionMessage}
                  </p>
                )}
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

              <div>
                <span className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                  Kitap Fotoğrafı (İsteğe bağlı)
                </span>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleCoverPhotoSelected}
                  className="hidden"
                  aria-label="Kamerayla kitap fotoğrafı çek"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverPhotoSelected}
                  className="hidden"
                  aria-label="Galeriden kitap fotoğrafı seç"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D6CEBE] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F3EEE6] disabled:opacity-50 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    Fotoğraf çek
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D6CEBE] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F3EEE6] disabled:opacity-50 cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4" />
                    Galeriden seç
                  </button>
                  {coverPhotoPreviewUrl && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setCoverPhotoFile(null);
                        setRemoveCoverPhoto(true);
                        setPhotoError('');
                      }}
                      className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      Fotoğrafı kaldır
                    </button>
                  )}
                </div>
                {coverPhotoPreviewUrl && (
                  <img
                    src={coverPhotoPreviewUrl}
                    alt="Kitap kapak fotoğrafı önizlemesi"
                    className="mt-3 h-32 w-24 rounded-lg border border-[#E6DFD3] object-cover"
                  />
                )}
                <p className="mt-1.5 text-xs text-[#78716C]">
                  Fotoğraf kaydedilmeden önce küçültülür; en fazla 10 MB seçebilirsiniz.
                </p>
                {photoError && (
                  <p role="alert" className="mt-1.5 text-xs text-[#991B1B]">
                    {photoError}
                  </p>
                )}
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

      {isScannerOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 text-white" role="status">
              Kamera yükleniyor...
            </div>
          }
        >
          <BarcodeScanner
            isOpen
            title="Kitap Barkodu Tara"
            subtitle="Kitabın arkasındaki ISBN barkodunu kameraya gösterin; bilgiler otomatik dolsun."
            onDetected={(code) => void handleBarcodeDetected(code)}
            onClose={() => setIsScannerOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
