import { useState } from 'react';
import { BookOpen, Loader2, ArrowRight, ShieldCheck } from 'lucide-react';

const HERO_IMAGE_PATH = '/src/assets/images/editorial_home_library_1795949896560.jpg';

interface AuthScreenProps {
  onUserLogin: () => Promise<void>;
  onAdminLogin: () => Promise<void>;
}

export default function AuthScreen({ onUserLogin, onAdminLogin }: AuthScreenProps) {
  const [loading, setLoading] = useState<'user' | 'admin' | null>(null);
  const [error, setError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);

  const handleLogin = async (mode: 'user' | 'admin') => {
    setError('');
    setLoading(mode);
    try {
      await (mode === 'admin' ? onAdminLogin() : onUserLogin());
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string };
      if (err instanceof Error && err.message === 'admin-not-found') {
        setError('Bu hesap için admin paneli bulunmuyor. Yalnızca yetkili admin hesabı giriş yapabilir.');
      } else {
        switch (firebaseErr.code) {
          case 'auth/popup-closed-by-user':
            setError('Giriş penceresi kapatıldı. Devam etmek için tekrar deneyin.');
            break;
          case 'auth/popup-blocked':
            setError('Tarayıcınız açılır pencereyi engelledi. Lütfen izin verip tekrar deneyin.');
            break;
          case 'auth/unauthorized-domain':
            setError(
              `Bu adres Firebase'de yetkili değil. Firebase Console > Authentication > Settings > Authorized domains bölümüne "${window.location.hostname}" adresini ekleyin.`
            );
            break;
          case 'auth/operation-not-allowed':
            setError(
              'Google ile giriş bu Firebase projesinde etkin değil. Firebase Console > Authentication > Sign-in method bölümünde Google sağlayıcısını etkinleştirin.'
            );
            break;
          case 'auth/invalid-api-key':
            setError(
              'Firebase API anahtarı geçersiz. firebase-applet-config.json dosyasının yeni Firebase projesinin web uygulaması ayarlarıyla eşleştiğini kontrol edin.'
            );
            break;
          case 'auth/network-request-failed':
            setError('Firebase’e bağlanılamadı. İnternet bağlantınızı ve tarayıcı ağ engellerini kontrol edip tekrar deneyin.');
            break;
          default:
            setError(
              `Google ile giriş başarısız (${firebaseErr.code || 'bilinmeyen hata'}). Firebase Console > Authentication > Sign-in method bölümünde Google'ın etkin, Authorized domains bölümünde "${window.location.hostname}" adresinin ekli olduğunu kontrol edin.`
            );
        }
      }
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1917] flex flex-col">
      <header className="w-full border-b border-[#E6DFD3]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-serif text-xl font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0">
            Ev Kütüphanem
          </span>
          <span className="text-xs text-[#78716C] whitespace-nowrap shrink-0 hidden sm:inline">
            Ortak Kitap Kataloğu · Kişisel Okuma Takibi
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="w-full max-w-6xl mx-auto px-6 py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Editorial Column */}
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div className="space-y-6">
                <p className="text-xs tracking-wide text-[#78716C]">
                  Kişisel Arşiv · Gerçek Zamanlı Senkronizasyon
                </p>

                <h1 className="font-serif text-4xl sm:text-5xl font-medium tracking-tight text-[#1C1917] leading-[1.12] max-w-xl">
                  Hangi kitap hangi kolide, hangisi okundu — hepsi tek katalogda.
                </h1>

                <p className="text-base text-[#57534E] leading-relaxed max-w-lg">
                  Kütüphanedeki kitapları keşfedin, okuma durumunuzu kişisel profilinizde takip
                  edin. Yetkili yönetici kitap ve konum bilgilerini düzenleyebilir.
                </p>

                <div className="pt-2 space-y-4 max-w-md">
                  {error && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm leading-snug"
                    >
                      {error}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={() => void handleLogin('user')}
                      disabled={loading !== null}
                      className="w-full sm:flex-1 px-5 py-3.5 rounded-lg bg-[#9A3412] hover:bg-[#7C2D12] text-white font-medium text-sm transition-colors duration-150 flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A3412] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2] whitespace-nowrap"
                    >
                      {loading === 'user' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.28-.96 2.36-2.05 3.08v2.56h3.32c1.94-1.79 3.06-4.43 3.06-7.53 0-.65-.06-1.28-.16-1.84z"
                          />
                          <path
                            fill="currentColor"
                            fillOpacity="0.85"
                            d="M12.17 22c2.77 0 5.1-.92 6.8-2.49l-3.32-2.56c-.92.62-2.1.98-3.48.98-2.68 0-4.95-1.81-5.76-4.24H2.98v2.64C4.67 19.69 8.15 22 12.17 22z"
                          />
                          <path
                            fill="currentColor"
                            fillOpacity="0.7"
                            d="M6.41 13.69a6.06 6.06 0 0 1 0-3.38V7.67H2.98a10.01 10.01 0 0 0 0 8.66l3.43-2.64z"
                          />
                          <path
                            fill="currentColor"
                            fillOpacity="0.9"
                            d="M12.17 6.07c1.51 0 2.86.52 3.93 1.54l2.95-2.95C17.26 2.98 14.94 2 12.17 2 8.15 2 4.67 4.31 2.98 7.67l3.43 2.64c.81-2.43 3.08-4.24 5.76-4.24z"
                          />
                        </svg>
                      )}
                      <span>Kullanıcı Girişi</span>
                      {loading !== 'user' && <ArrowRight className="w-4 h-4 shrink-0" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLogin('admin')}
                      disabled={loading !== null}
                      className="w-full sm:flex-1 px-5 py-3.5 rounded-lg border border-[#D6CEBE] bg-white hover:bg-[#F3EEE6] text-[#1C1917] font-medium text-sm transition-colors duration-150 flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A3412] focus-visible:ring-offset-2 whitespace-nowrap"
                    >
                      {loading === 'admin' ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#9A3412]" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-[#9A3412]" />
                      )}
                      <span>Admin Paneline Giriş</span>
                    </button>
                  </div>

                  <p className="text-xs text-[#78716C] leading-relaxed">
                    Herkes ortak kitap kataloğunu görür. Okuma listeniz hesabınıza özeldir; admin girişi yalnızca yetkili hesaba açıktır.
                  </p>
                </div>
              </div>

              {/* Clean editorial summary strip at bottom of left column */}
              <div className="mt-10 pt-6 border-t border-[#E6DFD3] grid grid-cols-3 gap-6">
                <div>
                  <p className="font-serif text-base font-medium text-[#1C1917]">Ortak Katalog</p>
                  <p className="text-xs text-[#78716C] mt-1 leading-relaxed">
                  Kitap ve konum bilgilerini yönetici günceller.
                  </p>
                </div>
                <div>
                  <p className="font-serif text-base font-medium text-[#1C1917]">Kişisel Takip</p>
                  <p className="text-xs text-[#78716C] mt-1 leading-relaxed">
                  Okuma durumunuz sadece kendi profilinize kaydedilir.
                  </p>
                </div>
                <div>
                  <p className="font-serif text-base font-medium text-[#1C1917]">Anlık Senkron</p>
                  <p className="text-xs text-[#78716C] mt-1 leading-relaxed">
                  Profilinizdeki okuma listenizi tüm cihazlarınızda kullanın.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Archival Photography Column */}
            <div className="lg:col-span-6 flex flex-col">
              <div className="relative w-full h-72 sm:h-96 lg:h-full min-h-[340px] rounded-xl overflow-hidden border border-[#E6DFD3] bg-[#EFE9DF]">
                {!imageFailed ? (
                  <img
                    src={HERO_IMAGE_PATH}
                    alt="Doğal ahşap kitaplıklar ve düzenli etiketlenmiş arşiv kolileriyle sıcak bir ev kütüphanesi"
                    referrerPolicy="no-referrer"
                    onError={() => setImageFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#F3EEE6] to-[#E6DFD3]">
                    <BookOpen className="w-10 h-10 text-[#9A3412] mb-3" />
                    <p className="font-serif text-lg text-[#1C1917]">Ev Kütüphanem</p>
                    <p className="text-xs text-[#57534E] mt-1">
                      Raflar, koliler ve okuma listeniz bir arada
                    </p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-5">
                  <p className="font-serif italic text-sm text-white/95">
                    Arşiv Notu — Koliler, raflar ve okuma durumu her zaman elinizin altında.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
