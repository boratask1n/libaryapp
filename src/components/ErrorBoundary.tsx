import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  activeFirebaseProjectId,
  activeFirestoreDatabaseId,
  FirestoreErrorInfo,
} from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isDailyReadQuota: boolean;
}

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isDailyReadQuota: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsedMessage = error.message || 'Beklenmeyen bir hata oluştu.';
    try {
      const parsed = JSON.parse(error.message) as FirestoreErrorInfo;
      if (parsed && parsed.error) {
        parsedMessage = parsed.error;
      }
    } catch {
      // Keep raw error message
    }

    const isDailyReadQuota = parsedMessage.includes(
      "Quota exceeded for quota metric 'Free daily read units per project (free tier database)'"
    );
    const isQuotaError = isDailyReadQuota || parsedMessage.includes('Quota exceeded');

    return {
      hasError: true,
      message: parsedMessage,
      isQuotaError,
      isDailyReadQuota,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Uygulama hata sınırı:', error, info);
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      message: '',
      isQuotaError: false,
      isDailyReadQuota: false,
    });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${activeFirebaseProjectId}/firestore/databases/${activeFirestoreDatabaseId}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1C1917] flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-[#E6DFD3] rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#9A3412]">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h1 className="font-serif text-2xl font-semibold text-[#1C1917]">
              Bir sorun oluştu
            </h1>
          </div>

          {this.state.isQuotaError ? (
            <div className="space-y-3 text-sm text-[#57534E] leading-relaxed">
              <p>
                Firestore ücretsiz günlük kullanım kotasına ulaşıldı. Kota ertesi gün otomatik olarak
                yenilenir.
              </p>
              {this.state.isDailyReadQuota && (
                <p>
                  Veritabanı planınızı yükseltmek için Firebase Console üzerinden{' '}
                  <a
                    href={upgradeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#9A3412] underline hover:text-[#7C2D12]"
                  >
                    veritabanı yükseltme ekranını
                  </a>{' '}
                  açabilirsiniz.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-[#57534E] leading-relaxed">
              Veritabanı bağlantısı veya yetki kontrolü sırasında bir hata meydana geldi. Oturumunuzu
              kontrol edip sayfayı yenileyebilirsiniz.
            </p>
          )}

          <div className="border-t border-[#EFE9DF] pt-4 text-xs font-mono text-[#78716C] break-words">
            {this.state.message}
          </div>

          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#9A3412] hover:bg-[#7C2D12] text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Sayfayı Yenile
          </button>
        </div>
      </div>
    );
  }
}
