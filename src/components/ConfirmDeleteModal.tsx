import { useEffect } from 'react';
import { Book } from '../types/book';
import { Loader2, Trash2 } from 'lucide-react';

interface ConfirmDeleteModalProps {
  book: Book | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export default function ConfirmDeleteModal({
  book,
  deleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEffect(() => {
    if (!book) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [book, deleting, onCancel]);

  if (!book) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1917]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div className="bg-white w-full max-w-md rounded-xl border border-[#E6DFD3] shadow-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h2
              id="delete-modal-title"
              className="font-serif text-lg font-medium text-[#1C1917]"
            >
              Kitabı kütüphaneden sil
            </h2>
            <p className="text-sm text-[#57534E] mt-1 leading-relaxed">
              <span className="font-medium text-[#1C1917]">&ldquo;{book.title}&rdquo;</span> ({book.location})
              kaydını silmek istediğinize emin misiniz? Bu işlem geri alınamaz.
            </p>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EEE6] transition-colors cursor-pointer whitespace-nowrap"
          >
            Vazgeç
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void onConfirm()}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-[#B91C1C] hover:bg-[#991B1B] text-white inline-flex items-center gap-2 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Evet, Sil</span>
          </button>
        </div>
      </div>
    </div>
  );
}
