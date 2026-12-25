import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, Flashlight, FlashlightOff, ImageUp, Loader2, X } from 'lucide-react';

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

interface AutofocusConstraintSet extends MediaTrackConstraintSet {
  focusMode?: ConstrainDOMString;
  exposureMode?: ConstrainDOMString;
}

interface ZoomRange {
  min: number;
  max: number;
  step: number;
  value: number;
}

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
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [torchError, setTorchError] = useState('');
  const [zoomRange, setZoomRange] = useState<ZoomRange | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    hasDetectedRef.current = false;
    setStarting(true);
    setCameraError('');
    setTorchSupported(false);
    setTorchEnabled(false);
    setTorchError('');
    setZoomRange(null);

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

      const scanConfig = {
        fps: 15,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
          width: Math.floor(viewfinderWidth * 0.96),
          height: Math.floor(Math.min(viewfinderHeight * 0.42, 190)),
        }),
        aspectRatio: 4 / 3,
      };
      const onScanSuccess = (decodedText: string, instance: Html5Qrcode) => {
        if (hasDetectedRef.current || cancelled) return;
        hasDetectedRef.current = true;
        void stopAndClear(instance).then(() => {
          scannerRef.current = null;
          onDetected(decodedText);
        });
      };
      const cameraOptions: (MediaTrackConstraints | undefined)[] = [
        {
          facingMode: { exact: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          advanced: [
            {
              focusMode: 'continuous',
              exposureMode: 'continuous',
            } as AutofocusConstraintSet,
          ],
        },
        {
          facingMode: 'environment',
          advanced: [{ focusMode: 'continuous' } as AutofocusConstraintSet],
        },
        { facingMode: 'environment' },
      ];
      let lastError: unknown;

      for (const constraints of cameraOptions) {
        if (cancelled) return;
        const instance = new Html5Qrcode(regionId, {
          formatsToSupport: BOOK_BARCODE_FORMATS,
          useBarCodeDetectorIfSupported: true,
          verbose: false,
        });
        scannerRef.current = instance;

        try {
          await instance.start(
            { facingMode: 'environment' },
            constraints ? { ...scanConfig, videoConstraints: constraints } : scanConfig,
            (decodedText) => onScanSuccess(decodedText, instance),
            () => {
              // Frame scan miss — ignore silently
            }
          );
          if (!cancelled) {
            const capabilities = instance.getRunningTrackCameraCapabilities();
            setTorchSupported(capabilities.torchFeature().isSupported());
            const zoom = capabilities.zoomFeature();
            if (zoom.isSupported() && zoom.max() > zoom.min()) {
              setZoomRange({
                min: zoom.min(),
                max: zoom.max(),
                step: zoom.step() || 0.1,
                value: zoom.value() ?? zoom.min(),
              });
            }
            setStarting(false);
          } else {
            await stopAndClear(instance);
          }
          return;
        } catch (error: unknown) {
          lastError = error;
          scannerRef.current = null;
          await stopAndClear(instance);
        }
      }

      if (cancelled) return;
      {
        const err = lastError;
        if (cancelled) return;
        setStarting(false);
        const errorName =
          err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
        const message = err instanceof Error ? err.message : String(err);
        const detail = message.replace(/\s+/g, ' ').slice(0, 140);
        if (
          errorName === 'NotAllowedError' ||
          message.includes('NotAllowedError') ||
          message.includes('Permission') ||
          message.includes('denied')
        ) {
          setCameraError(
            'Kamera izni verilmedi. Tarayıcı ayarlarından kameraya izin verebilir veya aşağıdan barkod fotoğrafı seçebilirsiniz.'
          );
        } else if (
          errorName === 'NotFoundError' ||
          message.includes('NotFoundError') ||
          message.includes('device')
        ) {
          setCameraError(
            'Bu cihazda aktif kamera bulunamadı. Aşağıdaki düğmeden barkod fotoğrafı yükleyebilirsiniz.'
          );
        } else if (errorName === 'NotReadableError' || errorName === 'AbortError') {
          setCameraError(
            'Kamera başka bir uygulama tarafından kullanılıyor olabilir. Diğer kamera uygulamalarını kapatıp tekrar deneyin.'
          );
        } else if (errorName === 'OverconstrainedError') {
          setCameraError(
            'Bu kamerada desteklenen görüntü ayarı bulunamadı. Tarayıcıyı yenileyip tekrar deneyin veya barkod fotoğrafı yükleyin.'
          );
        } else if (errorName === 'SecurityError') {
          setCameraError(
            'Tarayıcı kamera erişimini engelledi. HTTPS adresini açıp site ayarlarından kamera izni verin.'
          );
        } else {
          setCameraError(
            `Kamera başlatılamadı${errorName ? ` (${errorName})` : ''}. Tarayıcı izinlerini kontrol edin, başka kamera uygulamalarını kapatıp tekrar deneyin veya barkod fotoğrafı yükleyin.${detail ? ` Teknik bilgi: ${detail}` : ''}`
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

  const toggleTorch = async () => {
    const scanner = scannerRef.current;
    if (!scanner?.isScanning) return;

    const torch = scanner.getRunningTrackCameraCapabilities().torchFeature();
    if (!torch.isSupported()) {
      setTorchSupported(false);
      return;
    }

    const nextTorchState = !torchEnabled;
    setTorchError('');
    try {
      await torch.apply(nextTorchState);
      setTorchEnabled(nextTorchState);
    } catch {
      setTorchError('Bu cihazda flaş açılamadı.');
    }
  };

  const handleZoomChange = async (value: number) => {
    const scanner = scannerRef.current;
    if (!scanner?.isScanning) return;

    try {
      await scanner
        .getRunningTrackCameraCapabilities()
        .zoomFeature()
        .apply(value);
      setZoomRange((current) => (current ? { ...current, value } : current));
    } catch {
      setCameraError('Bu cihaz kameradan yakınlaştırmayı desteklemiyor.');
      setZoomRange(null);
    }
  };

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
          useBarCodeDetectorIfSupported: true,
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
            <div id={regionId} className="w-full h-full [&_video]:object-contain" />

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
              onClick={() => void toggleTorch()}
              disabled={starting || !torchSupported}
              title={
                torchSupported
                  ? torchEnabled
                    ? 'Flaşı kapat'
                    : 'Flaşı aç'
                  : 'Bu kamerada flaş desteklenmiyor'
              }
              aria-label={torchEnabled ? 'Flaşı kapat' : 'Flaşı aç'}
              aria-pressed={torchEnabled}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#D6CEBE] bg-white hover:bg-[#F3EEE6] text-[#1C1917] text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {torchEnabled ? (
                <FlashlightOff className="w-3.5 h-3.5 text-[#9A3412]" />
              ) : (
                <Flashlight className="w-3.5 h-3.5" />
              )}
              <span>{torchEnabled ? 'Flaşı Kapat' : 'Flaş'}</span>
            </button>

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
          {zoomRange && !cameraError && (
            <label className="flex items-center gap-3 text-xs text-[#57534E]">
              <span className="shrink-0">Yakınlaştır</span>
              <input
                type="range"
                min={zoomRange.min}
                max={zoomRange.max}
                step={zoomRange.step}
                value={zoomRange.value}
                onChange={(event) => void handleZoomChange(Number(event.target.value))}
                aria-label="Kamera yakınlaştırma"
                className="min-w-0 flex-1 accent-[#9A3412]"
              />
            </label>
          )}
          {torchError && (
            <p role="status" className="text-xs text-[#991B1B]">
              {torchError}
            </p>
          )}
          {!cameraError && (
            <p className="text-[11px] leading-relaxed text-[#78716C]">
              Kamera destekliyorsa sürekli otomatik odaklama ve yakınlaştırma kullanılır. Barkodu
              kadrajın içine alıp telefonu sabit tutun; flaş yalnızca desteklenen cihazlarda görünür.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
