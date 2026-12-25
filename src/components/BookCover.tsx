import { useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { BookOpen } from 'lucide-react';
import { db } from '../lib/firebase';

interface BookCoverProps {
  bookId: string;
  title: string;
  hasCoverPhoto?: boolean;
}

export default function BookCover({ bookId, title, hasCoverPhoto }: BookCoverProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [imageData, setImageData] = useState<string | null>(null);

  useEffect(() => {
    if (!hasCoverPhoto || !containerRef.current) return;

    if (typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [hasCoverPhoto]);

  useEffect(() => {
    if (!shouldLoad || !hasCoverPhoto) return;

    let active = true;
    void getDoc(doc(db, 'bookCovers', bookId))
      .then((snapshot) => {
        const data = snapshot.data()?.imageData;
        if (active && typeof data === 'string' && data.startsWith('data:image/jpeg;base64,')) {
          setImageData(data);
        }
      })
      .catch((error: unknown) => {
        console.error(`Failed to load the cover photo for book ${bookId}:`, error);
      });

    return () => {
      active = false;
    };
  }, [bookId, hasCoverPhoto, shouldLoad]);

  if (!hasCoverPhoto) return null;

  return (
    <div
      ref={containerRef}
      className="h-20 w-14 shrink-0 rounded-md border border-[#E6DFD3] bg-[#F3EEE6] overflow-hidden flex items-center justify-center"
    >
      {imageData ? (
        <img
          src={imageData}
          alt={`${title} kapak fotoğrafı`}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <BookOpen className="h-4 w-4 text-[#78716C]" />
      )}
    </div>
  );
}
