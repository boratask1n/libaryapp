import { FormEvent, useState } from 'react';
import { Book, BookLanguage, BOOK_CONSTRAINTS, validateLanguageName } from '../types/book';
import { BookOpen, Loader2, Plus, Trash2 } from 'lucide-react';

interface LanguagesViewProps {
  languages: BookLanguage[];
  books: Book[];
  loadError: string;
  onCreateLanguage: (name: string) => Promise<string | null>;
  onDeleteLanguage: (language: BookLanguage) => Promise<void>;
}

export default function LanguagesView({
  languages,
  books,
  loadError,
  onCreateLanguage,
  onDeleteLanguage,
}: LanguagesViewProps) {
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validateLanguageName(name);
    if (validationError) {
      setError(validationError);
      return;
    }

    setCreating(true);
    setError('');
    try {
      const created = await onCreateLanguage(name);
      if (created) setName('');
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Dil eklenemedi.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (language: BookLanguage) => {
    setDeletingId(language.id);
    setError('');
    try {
      await onDeleteLanguage(language);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Dil silinemedi.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="space-y-6">
      <header>
        <h2 className="font-serif text-2xl font-medium text-[#1C1917]">Kitap Dilleri</h2>
        <p className="mt-1 text-sm text-[#57534E]">
          Dilleri burada tanımlayın; kitap eklerken listeden seçin.
        </p>
      </header>

      {loadError && (
        <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]">
          {loadError}
        </p>
      )}

      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3 rounded-xl border border-[#E6DFD3] bg-white p-5">
        <label htmlFor="new-language" className="block text-sm font-medium text-[#1C1917]">
          Yeni dil ekle
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="new-language"
            value={name}
            maxLength={BOOK_CONSTRAINTS.LANGUAGE_MAX}
            onChange={(event) => setName(event.target.value)}
            placeholder="Örn: Türkçe, İngilizce, Almanca"
            className="min-w-0 flex-1 rounded-lg border border-[#D6CEBE] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#9A3412]/15"
          />
          <button
            type="submit"
            disabled={creating || !name.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1C1917] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#292524] disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Dil Ekle
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-[#991B1B]">{error}</p>}
      </form>

      {languages.length === 0 ? (
        <div className="rounded-xl border border-[#E6DFD3] bg-white p-12 text-center">
          <BookOpen className="mx-auto mb-3 h-9 w-9 text-[#A8A29E]" />
          <h3 className="font-serif text-xl font-medium text-[#1C1917]">Henüz dil eklenmedi</h3>
          <p className="mt-2 text-sm text-[#57534E]">Kitap kaydetmeden önce en az bir dil tanımlayın.</p>
        </div>
      ) : (
        <ul className="divide-y divide-[#EFE9DF] overflow-hidden rounded-xl border border-[#E6DFD3] bg-white">
          {languages.map((language) => {
            const bookCount = books.filter((book) => book.language === language.name).length;
            return (
              <li key={language.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="font-medium text-[#1C1917]">{language.name}</p>
                  <p className="mt-0.5 text-xs text-[#78716C]">
                    {bookCount} kitapta kullanılıyor
                  </p>
                </div>
                <button
                  type="button"
                  disabled={bookCount > 0 || deletingId === language.id}
                  onClick={() => void handleDelete(language)}
                  title={bookCount > 0 ? 'Önce bu dili kullanan kitapları düzenleyin' : 'Dili sil'}
                  aria-label={`${language.name} dilini sil`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#78716C] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {deletingId === language.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
