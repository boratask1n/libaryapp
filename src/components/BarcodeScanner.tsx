import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, ImageUp, Loader2, X } from 'lucide-react';

interface BarcodeScannerProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

const BOOK_BARCODE_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
];

export default function BarcodeScanner({
  isOpen,
  title = 'Barkod Tara (ISBN)',
  subtitle = 'Kitabın arkasındaki barkodu çerçeve içine hizalayın.',
  onDetected,
  onClose,
}: BarcodeScannerProps) {
  const rawId = useId();
  const regionId = `barcode-reader-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasDetectedRef = useRef(false);

  const [starting, setStarting] = useState(true);
  const [cameraError, setCameraError] = useState('');
  const [scanningFile, setScanningFile] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    hasDetectedRef.current = false;
    setStarting(true);
    setCameraError('');

    const stopAndClear = async (instance: Html5Qrcode | null) => {
      if (!instance) return;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors during teardown
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors during teardown
      }
    };

    const startCamera = async () => {
      // Wait a tick for the dialog DOM container to mount
      await new Promise((resolve) => window.setTimeout(resolve, 60));
      if (cancelled) return;

      const element = document.getElementById(regionId);
      if (!element) return;

      try {
        const instance = new Html5Qrcode(regionId, {
          formatsToSupport: BOOK_BARCODE_FORMATS,
          verbose: false,
        });
        scannerRef.current = instance;

        await instance.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 260, height: 130 },
            aspectRatio: 1.5,
          },
          (decodedText) => {
            if (hasDetectedRef.current || cancelled) return;
            hasDetectedRef.current = true;
            void stopAndClear(instance).then(() => {
              scannerRef.current = null;
              onDetected(decodedText);
            });
          },
          () => {
            // Frame scan miss — ignore silently
          }
        );

        if (!cancelled) {
          setStarting(false);
        } else {
          await stopAndClear(instance);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        setStarting(false);
        const message = err instanceof Error ? err.message : String(err);
        if (
          message.includes('NotAllowedError') ||
          message.includes('Permission') ||
          message.includes('denied')
        ) {
          setCameraError(
            'Kamera izni verilmedi. Tarayıcı ayarlarından kameraya izin verebilir veya aşağıdan barkod fotoğrafı seçebilirsiniz.'
          );
        } else if (message.includes('NotFoundError') || message.includes('device')) {
          setCameraError(
            'Bu cihazda aktif kamera bulunamadı. Aşağıdaki düğmeden barkod fotoğrafı yükleyebilirsiniz.'
          );
        } else {
          setCameraError(
            'Kamera başlatılamadı. Barkodun fotoğrafını yükleyebilir veya ISBN numarasını elle girebilirsiniz.'
          );
        }
      }
    };

    void startCamera();

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleEsc);
      const active = scannerRef.current;
      scannerRef.current = null;
      void stopAndClear(active);
    };
  }, [isOpen, regionId, onDetected, onClose]);

  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCameraError('');
    setScanningFile(true);

    try {
      // Stop live stream first if running
      if (scannerRef.current?.isScanning) {
        await scannerRef.current.stop();
      }

      const instance =
        scannerRef.current ||
        new Html5Qrcode(regionId, {
          formatsToSupport: BOOK_BARCODE_FORMATS,
          verbose: false,
        });
      scannerRef.current = instance;

      const decodedText = await instance.scanFile(file, false);
      try {
        instance.clear();
      } catch {
        // Ignore
      }
      scannerRef.current = null;
      onDetected(decodedText);
    } catch {
      setCameraError(
        'Fotoğrafta okunabilir bir kitap barkodu bulunamadı. Daha net ve yakın çekim deneyin veya ISBN numarasını yazın.'
      );
    } finally {
      setScanningFile(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#1C1917]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-md rounded-xl border border-[#E6DFD3] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#EFE9DF]">
          <div>
            <h3
              id="barcode-scanner-title"
              className="font-serif text-lg font-medium text-[#1C1917]"
            >
              {title}
            </h3>
            <p className="text-xs text-[#57534E] mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Barkod tarayıcıyı kapat"
            className="w-9 h-9 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F3EEE6] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative w-full aspect-[4/3] rounded-lg overflow-hidden bg-[#1C1917] border border-[#E6DFD3]">
            <div id={regionId} className="w-full h-full [&_video]:object-cover" />

            {starting && !cameraError && (
              <div className="absolute inset-0 bg-[#1C1917] flex flex-col items-center justify-center gap-2.5 text-[#FAF7F2]">
                <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
                <span className="text-xs text-[#D6CEBE]">Kamera açılıyor...</span>
              </div>
            )}

            {cameraError && (
              <div className="absolute inset-0 bg-[#FAF7F2] flex flex-col items-center justify-center p-6 text-center gap-2.5">
                <Camera className="w-7 h-7 text-[#9A3412]" />
                <p className="text-xs text-[#57534E] leading-relaxed">{cameraError}</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleFileScan(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={scanningFile}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#D6CEBE] bg-[#FAF7F2] hover:bg-[#F3EEE6] text-[#1C1917] text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {scanningFile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageUp className="w-3.5 h-3.5" />
              )}
              <span>Fotoğraftan Barkod Oku</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EEE6] transition-colors cursor-pointer whitespace-nowrap"
            >
              Vazgeç
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
