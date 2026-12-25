import { useMemo, useState } from 'react';
import {
  Book,
  BOOK_CONSTRAINTS,
  StorageLocation,
  validateLocationName,
} from '../types/book';
import {
  Archive,
  ArrowRight,
  Check,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface LocationsViewProps {
  books: Book[];
  savedLocations: StorageLocation[];
  selectedLocation: string | null;
  onSelectCard: (location: string | null) => void;
  onCreateLocation: (name: string) => Promise<string | null>;
  onRenameLocation: (
    locationId: string | null,
    oldName: string,
    newName: string
  ) => Promise<string | null>;
  onDeleteLocation: (locationId: string, locationName: string) => Promise<void>;
  onViewLocationBooks: (location: string) => void;
  onAddBookToLocation: (location: string) => void;
}

interface LocationGroup {
  location: string;
  savedLocationId: string | null;
  books: Book[];
  total: number;
  okundu: number;
  okunuyor: number;
  okunacak: number;
}

export default function LocationsView({
  books,
  savedLocations,
  selectedLocation,
  onSelectCard,
  onCreateLocation,
  onRenameLocation,
  onDeleteLocation,
  onViewLocationBooks,
  onAddBookToLocation,
}: LocationsViewProps) {
  const [locationSearch, setLocationSearch] = useState('');
  const [newLocationName, setNewLocationName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingLocation, setEditingLocation] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renamingLocation, setRenamingLocation] = useState(false);
  const [renameError, setRenameError] = useState('');

  const groups = useMemo<LocationGroup[]>(() => {
    const map = new Map<string, { savedLocationId: string | null; books: Book[] }>();

    for (const loc of savedLocations) {
      const key = loc.name.trim();
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, { savedLocationId: loc.id, books: [] });
      }
    }

    for (const book of books) {
      const key = book.location.trim();
      if (!key) continue;
      const existing = map.get(key);
      if (existing) {
        existing.books.push(book);
      } else {
        map.set(key, { savedLocationId: null, books: [book] });
      }
    }

    const result: LocationGroup[] = Array.from(map.entries()).map(
      ([location, { savedLocationId, books: items }]) => ({
        location,
        savedLocationId,
        books: items,
        total: items.length,
        okundu: items.filter((b) => b.status === 'okundu').length,
        okunuyor: items.filter((b) => b.status === 'okunuyor').length,
        okunacak: items.filter((b) => b.status === 'okunacak').length,
      })
    );

    result.sort((a, b) => a.location.localeCompare(b.location, 'tr', { numeric: true }));
    return result;
  }, [books, savedLocations]);

  const filteredGroups = useMemo(() => {
    const term = locationSearch.toLocaleLowerCase('tr').trim();
    if (!term) return groups;
    return groups.filter(
      (g) =>
        g.location.toLocaleLowerCase('tr').includes(term) ||
        g.books.some(
          (b) =>
            b.title.toLocaleLowerCase('tr').includes(term) ||
            b.author.toLocaleLowerCase('tr').includes(term)
        )
    );
  }, [groups, locationSearch]);

  const handleAddLocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    const err = validateLocationName(newLocationName);
    if (err) {
      setCreateError(err);
      return;
    }

    setCreating(true);
    try {
      const createdName = await onCreateLocation(newLocationName);
      if (createdName) {
        setNewLocationName('');
        onSelectCard(createdName);
      }
    } catch {
      setCreateError('Koli veya raf eklenirken bir hata oluştu.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteEmptyLocation = async (
    e: React.MouseEvent,
    locationId: string,
    locationName: string
  ) => {
    e.stopPropagation();
    setDeletingId(locationId);
    try {
      await onDeleteLocation(locationId, locationName);
      if (selectedLocation === locationName) {
        onSelectCard(null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleRenameSubmit = async (
    event: React.FormEvent,
    group: LocationGroup
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setRenameError('');
    const validationError = validateLocationName(renameDraft);
    if (validationError) {
      setRenameError(validationError);
      return;
    }

    setRenamingLocation(true);
    try {
      const renamedLocation = await onRenameLocation(
        group.savedLocationId,
        group.location,
        renameDraft
      );
      if (renamedLocation) {
        if (selectedLocation === group.location) onSelectCard(renamedLocation);
        setEditingLocation(null);
      }
    } catch (error) {
      setRenameError(
        error instanceof Error ? error.message : 'Konum adı güncellenirken bir hata oluştu.'
      );
    } finally {
      setRenamingLocation(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-medium text-[#1C1917]">Koliler ve Raflar</h2>
          <p className="text-sm text-[#57534E] mt-1">
            <span className="font-mono tabular-nums text-[#1C1917] font-medium">
              {groups.length}
            </span>{' '}
            konum <span aria-hidden="true">·</span>{' '}
            <span className="font-mono tabular-nums text-[#1C1917] font-medium">
              {books.length}
            </span>{' '}
            kitap
          </p>
        </div>

        {groups.length > 0 && (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={locationSearch}
              onChange={(e) => setLocationSearch(e.target.value)}
              placeholder="Koli, raf veya kitap ara..."
              aria-label="Koli veya raf ara"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#D6CEBE] bg-white text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
            />
          </div>
        )}
      </div>

      {/* Add New Koli / Raf Form */}
      <form
        onSubmit={(e) => void handleAddLocationSubmit(e)}
        className="bg-white border border-[#E6DFD3] rounded-xl p-4 sm:p-5 space-y-2.5"
      >
        <label
          htmlFor="new-location-input"
          className="block text-sm font-medium text-[#1C1917]"
        >
          Yeni Koli veya Raf Tanımla
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="new-location-input"
            type="text"
            maxLength={BOOK_CONSTRAINTS.LOCATION_MAX}
            value={newLocationName}
            onChange={(e) => {
              setNewLocationName(e.target.value);
              if (createError) setCreateError('');
            }}
            placeholder="Örn: Koli 1, Salon Üst Raf, Çalışma Odası Dolap..."
            className="flex-1 px-3.5 py-2.5 rounded-lg border border-[#D6CEBE] bg-[#FAF7F2]/50 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:bg-white focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 transition-colors"
          />
          <button
            type="submit"
            disabled={creating || !newLocationName.trim()}
            className="px-5 py-2.5 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-[#FAF7F2] text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {creating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>Koli / Raf Ekle</span>
          </button>
        </div>
        {createError ? (
          <p role="alert" className="text-xs text-[#991B1B]">
            {createError}
          </p>
        ) : (
          <p className="text-xs text-[#78716C]">
            Eklediğiniz tüm koliler ve raflar kitap ekleme listesinde görünür. Aşağıdan bir konum
            seçip &ldquo;Kitap Ekle&rdquo;ye basarak doğrudan o konuma kitap kaydedebilirsiniz.
          </p>
        )}
      </form>

      {/* Active Selected Location Banner */}
      {selectedLocation && (
        <div className="bg-[#F3EEE6] border border-[#D6CEBE] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-[#1C1917] min-w-0">
            <Check className="w-4 h-4 text-[#9A3412] shrink-0" />
            <span className="truncate">
              Seçili konum: <strong className="font-semibold">{selectedLocation}</strong> — Kitap
              Ekle&apos;ye bastığınızda doğrudan bu konuma eklenecek.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onAddBookToLocation(selectedLocation)}
              className="px-3.5 py-1.5 rounded-lg bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Bu Konuma Kitap Ekle</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectCard(null)}
              aria-label="Konum seçimini kaldır"
              className="p-1.5 rounded-md text-[#57534E] hover:text-[#1C1917] hover:bg-white/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-12 text-center space-y-2.5">
          <Archive className="w-9 h-9 text-[#A8A29E] mx-auto" />
          <h3 className="font-serif text-xl font-medium text-[#1C1917]">
            Henüz kayıtlı bir koli veya raf yok
          </h3>
          <p className="text-sm text-[#57534E] max-w-md mx-auto leading-relaxed">
            Yukarıdaki alandan ilk kolinizi veya rafınızı ekleyin (ör. Koli 1, Salon Üst Raf);
            ardından kitap eklerken listeden kolayca seçebilirsiniz.
          </p>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-10 text-center space-y-2">
          <p className="font-serif text-lg text-[#1C1917]">Eşleşen konum bulunamadı</p>
          <p className="text-sm text-[#57534E]">
            Farklı bir koli adı veya kitap başlığı ile aramayı deneyin.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredGroups.map((group) => {
            const isSelected = selectedLocation === group.location;
            const readPercent =
              group.total > 0 ? Math.round((group.okundu / group.total) * 100) : 0;

            return (
              <article
                key={group.location}
                onClick={() => onSelectCard(isSelected ? null : group.location)}
                className={`rounded-xl p-5 flex flex-col justify-between transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#FAF7F2] border border-[#9A3412]'
                    : 'bg-white border border-[#E6DFD3] hover:border-[#C7BBAE]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {editingLocation === group.location ? (
                        <form
                          onSubmit={(event) => void handleRenameSubmit(event, group)}
                          onClick={(event) => event.stopPropagation()}
                          className="space-y-1.5"
                        >
                          <div className="flex items-center gap-1.5">
                            <input
                              autoFocus
                              type="text"
                              required
                              maxLength={BOOK_CONSTRAINTS.LOCATION_MAX}
                              aria-label={`${group.location} için yeni koli veya raf adı`}
                              value={renameDraft}
                              onChange={(event) => setRenameDraft(event.target.value)}
                              className="min-w-0 flex-1 rounded-md border border-[#D6CEBE] bg-white px-2 py-1 text-sm text-[#1C1917] focus:border-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#9A3412]/15"
                            />
                            <button
                              type="submit"
                              disabled={renamingLocation || !renameDraft.trim()}
                              aria-label="Konum adını kaydet"
                              title="Kaydet"
                              className="rounded-md p-1.5 text-[#166534] hover:bg-[#F0FDF4] disabled:opacity-50 cursor-pointer"
                            >
                              {renamingLocation ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={renamingLocation}
                              onClick={() => {
                                setEditingLocation(null);
                                setRenameError('');
                              }}
                              aria-label="Düzenlemeyi iptal et"
                              title="İptal"
                              className="rounded-md p-1.5 text-[#57534E] hover:bg-[#F3EEE6] disabled:opacity-50 cursor-pointer"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                          {renameError && (
                            <p role="alert" className="text-xs text-[#991B1B]">
                              {renameError}
                            </p>
                          )}
                        </form>
                      ) : (
                        <div className="flex items-center gap-1">
                          <h3 className="min-w-0 flex-1 truncate font-serif text-lg font-medium text-[#1C1917]">
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              onClick={(event) => {
                                event.stopPropagation();
                                onSelectCard(isSelected ? null : group.location);
                              }}
                              className="text-left cursor-pointer focus-visible:outline-none focus-visible:underline"
                            >
                              {group.location}
                            </button>
                          </h3>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setEditingLocation(group.location);
                              setRenameDraft(group.location);
                              setRenameError('');
                            }}
                            aria-label={`${group.location} adını düzenle`}
                            title="Koli / raf adını düzenle"
                            className="shrink-0 rounded-md p-1.5 text-[#78716C] hover:bg-[#F3EEE6] hover:text-[#1C1917] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                      {isSelected && (
                        <p className="text-xs font-medium text-[#9A3412] mt-0.5 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Seçili konum</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono tabular-nums text-sm font-medium text-[#9A3412]">
                        {group.total} kitap
                      </span>
                      {group.total === 0 && group.savedLocationId && (
                        <button
                          type="button"
                          disabled={deletingId === group.savedLocationId}
                          onClick={(e) =>
                            void handleDeleteEmptyLocation(
                              e,
                              group.savedLocationId!,
                              group.location
                            )
                          }
                          title="Boş konumu sil"
                          aria-label={`${group.location} konumunu sil`}
                          className="p-1.5 rounded-md text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Clean unboxed reading breakdown */}
                  <div className="mt-2 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-[#57534E]">
                    <span>
                      <span className="font-mono tabular-nums text-[#166534] font-medium">
                        {group.okundu}
                      </span>{' '}
                      okundu
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <span className="font-mono tabular-nums text-[#1E40AF] font-medium">
                        {group.okunuyor}
                      </span>{' '}
                      okunuyor
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <span className="font-mono tabular-nums text-[#57534E] font-medium">
                        {group.okunacak}
                      </span>{' '}
                      okunacak
                    </span>
                  </div>

                  {/* Subtle reading progress bar */}
                  <div
                    className="mt-3 h-1 w-full bg-[#EFE9DF] rounded-full overflow-hidden"
                    aria-label={`Okunma oranı %${readPercent}`}
                  >
                    <div
                      className="h-full bg-[#166534] transition-[width] duration-200"
                      style={{ width: `${readPercent}%` }}
                    />
                  </div>

                  {/* Preview of books inside this box */}
                  {group.books.length > 0 ? (
                    <>
                      <ul className="mt-4 space-y-1.5 text-sm">
                        {group.books.slice(0, 4).map((book) => (
                          <li
                            key={book.id}
                            className="flex items-baseline justify-between gap-2 text-[#1C1917]"
                          >
                            <span className="truncate font-medium">{book.title}</span>
                            <span className="text-xs text-[#78716C] truncate shrink-0 max-w-[42%]">
                              {book.author}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {group.books.length > 4 && (
                        <p className="mt-2 text-xs text-[#78716C]">
                          +{group.books.length - 4} kitap daha
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-4 text-xs text-[#78716C] leading-relaxed">
                      Bu konumda henüz kitap yok. Seçip &ldquo;Kitap Ekle&rdquo;ye basarak hemen
                      ekleyebilirsiniz.
                    </p>
                  )}
                </div>

                <div className="mt-5 pt-3.5 border-t border-[#EFE9DF] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCard(group.location);
                      onAddBookToLocation(group.location);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] py-1.5 px-2.5 -ml-2.5 rounded-md hover:bg-[#F3EEE6] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Bu Konuma Ekle</span>
                  </button>

                  {group.total > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onViewLocationBooks(group.location);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A3412] hover:text-[#7C2D12] py-1.5 px-2.5 -mr-2.5 rounded-md hover:bg-[#9A3412]/5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Kitapları Gör</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
