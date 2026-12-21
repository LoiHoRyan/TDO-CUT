import React from 'react';
import { ArrowLeft, Globe, ShieldCheck, FileText, Moon, Sun } from 'lucide-react';
import type { AppLanguage, StudioThemeMode } from '../utils/timelineEngine';

export type LegalPageType = 'terms' | 'privacy';

interface LegalPagesViewProps {
  page: LegalPageType;
  language: AppLanguage;
  themeMode: StudioThemeMode;
  onChangeLanguage: (lang: AppLanguage) => void;
  onToggleTheme?: () => void;
  onNavigatePage: (page: LegalPageType) => void;
  onBackToApp: () => void;
}

export const LegalPagesView: React.FC<LegalPagesViewProps> = ({
  page,
  language,
  themeMode,
  onChangeLanguage,
  onToggleTheme,
  onNavigatePage,
  onBackToApp,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';

  return (
    <div
      className={`min-h-screen w-full flex flex-col ${
        isLight ? 'bg-[#F8FAFC] text-[#0F172A]' : 'bg-[#090B10] text-[#E4E4E7]'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-20 border-b backdrop-blur-md ${
          isLight
            ? 'bg-white/90 border-[#E2E8F0]'
            : 'bg-[#0E1118]/90 border-[#232735]'
        }`}
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToApp}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                isLight
                  ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#171A24] hover:bg-[#202432] border-[#2C3142] text-white'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#00CAE0]" />
              <span>{isEn ? 'Back to Studio' : 'Về TDOCUT Studio'}</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <img
                src="/assets/logo.png"
                alt="TDOCUT"
                className="w-6 h-6 rounded-md object-contain bg-white p-0.5 shrink-0"
              />
              <span className="font-bold text-sm tracking-tight truncate">TDOCUT</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeLanguage(isEn ? 'vi' : 'en')}
              aria-label={isEn ? 'Switch language' : 'Chuyển ngôn ngữ'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                isLight
                  ? 'bg-[#ECFEFF] hover:bg-[#CFFAFE] border-[#A5F3FC] text-[#0E7490]'
                  : 'bg-[#171A24] hover:bg-[#202432] border-[#2C3142] text-[#00CAE0]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isEn ? 'EN / VI' : 'VI / EN'}</span>
            </button>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isEn ? 'Toggle theme' : 'Đổi giao diện'}
                className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#171A24] hover:bg-[#202432] border-[#2C3142] text-[#D4D4D8]'
                }`}
              >
                {isLight ? (
                  <Moon className="w-4 h-4 text-sky-600" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400" />
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Document Switcher Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigatePage('terms')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              page === 'terms'
                ? 'bg-[#00CAE0] text-[#071013] border-[#00CAE0]'
                : isLight
                ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#334155]'
                : 'bg-[#141720] hover:bg-[#1C202C] border-[#262B38] text-[#9CA3AF]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isEn ? 'Terms of Service' : 'Điều khoản dịch vụ (Terms)'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('privacy')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              page === 'privacy'
                ? 'bg-[#00CAE0] text-[#071013] border-[#00CAE0]'
                : isLight
                ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#334155]'
                : 'bg-[#141720] hover:bg-[#1C202C] border-[#262B38] text-[#9CA3AF]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{isEn ? 'Privacy Policy' : 'Chính sách bảo mật (Privacy)'}</span>
          </button>
        </div>

        <article
          className={`rounded-2xl border p-6 sm:p-8 space-y-6 shadow-sm ${
            isLight
              ? 'bg-white border-[#E2E8F0]'
              : 'bg-[#12151E] border-[#232735]'
          }`}
        >
          {page === 'terms' ? (
            isEn ? (
              <>
                <div className="space-y-1.5 border-b pb-4 border-[#232735]/30">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#00CAE0]">
                    TDOCUT Studio Legal
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    Terms of Service
                  </h1>
                  <p className={`text-xs ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    Last updated: December 2026 · Applies to TDOCUT Web & Windows Desktop
                  </p>
                </div>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">1. Acceptance of Terms</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    By accessing or using TDOCUT Studio via web (tdocut.vercel.app) or the Windows
                    Desktop application, you agree to comply with these Terms of Service and our
                    End User License Agreement (EULA.txt).
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">2. User Accounts & Authentication</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    You may use TDOCUT in Guest Mode with local browser/device storage, or sign in
                    via 6-digit Email OTP or Google OAuth to unlock cloud project synchronization
                    and high-resolution exports. You are responsible for keeping your credentials
                    and personal API keys secure.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">3. Content Ownership & Creative Rights</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    You retain 100% ownership and rights over all video footage, audio tracks,
                    images, subtitles, and exported projects created in TDOCUT. We claim no
                    ownership over your creative work.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">4. Acceptable Use</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    You agree not to misuse authentication endpoints, automate abusive requests,
                    reverse-engineer protected server components, or distribute unlawful content.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">5. Third-Party Services & Limitation of Liability</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Optional AI features (captions, translation, TTS, editing assistant) integrate
                    with third-party APIs such as Google Gemini. TDOCUT Studio is provided "as is"
                    without warranties of uninterrupted availability, and Licensor is not liable
                    for indirect or consequential damages to the fullest extent permitted by law.
                  </p>
                </section>

                <section className="space-y-1 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">6. Contact</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Questions regarding these Terms may be directed to{' '}
                    <a
                      href="mailto:hophucloihpl@gmail.com"
                      className="text-[#00CAE0] font-semibold hover:underline"
                    >
                      hophucloihpl@gmail.com
                    </a>
                    .
                  </p>
                </section>
              </>
            ) : (
              <>
                <div className="space-y-1.5 border-b pb-4 border-[#232735]/30">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#00CAE0]">
                    Pháp lý TDOCUT Studio
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    Điều khoản Dịch vụ (Terms of Service)
                  </h1>
                  <p className={`text-xs ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    Cập nhật lần cuối: Tháng 12/2026 · Áp dụng cho TDOCUT Web & Windows Desktop
                  </p>
                </div>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">1. Chấp nhận điều khoản</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Khi truy cập hoặc sử dụng TDOCUT Studio trên web (tdocut.vercel.app) hoặc ứng
                    dụng Windows Desktop, bạn đồng ý tuân thủ các Điều khoản dịch vụ này và Thỏa
                    thuận cấp phép người dùng cuối (EULA.txt).
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">2. Tài khoản & Xác thực</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Bạn có thể dùng TDOCUT ở Chế độ Khách (lưu cục bộ trên máy), hoặc đăng nhập
                    bằng mã OTP 6 chữ số qua Email / Google OAuth để đồng bộ dự án đám mây và mở
                    khóa xuất video độ phân giải cao. Bạn có trách nhiệm bảo mật tài khoản và API
                    key cá nhân của mình.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">3. Quyền sở hữu nội dung</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Bạn giữ toàn bộ 100% quyền sở hữu đối với video, âm thanh, hình ảnh, phụ đề và
                    sản phẩm xuất ra từ TDOCUT. Chúng tôi không đòi hỏi quyền sở hữu đối với tác
                    phẩm sáng tạo của bạn.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">4. Quy tắc sử dụng hợp lệ</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Bạn cam kết không lạm dụng hệ thống xác thực, không tấn công máy chủ, và không
                    sử dụng phần mềm cho các nội dung vi phạm pháp luật.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">5. Dịch vụ bên thứ ba & Giới hạn trách nhiệm</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Các tính năng AI (tạo phụ đề, dịch, TTS, trợ lý dựng video) kết nối tới dịch vụ
                    bên thứ ba như Google Gemini. Phần mềm được cung cấp theo nguyên trạng ("as
                    is") và chúng tôi không chịu trách nhiệm đối với các thiệt hại gián tiếp phát
                    sinh theo phạm vi pháp luật cho phép.
                  </p>
                </section>

                <section className="space-y-1 text-sm leading-relaxed">
                  <h2 className="text-base font-bold">6. Liên hệ</h2>
                  <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                    Mọi thắc mắc về điều khoản xin liên hệ{' '}
                    <a
                      href="mailto:hophucloihpl@gmail.com"
                      className="text-[#00CAE0] font-semibold hover:underline"
                    >
                      hophucloihpl@gmail.com
                    </a>
                    .
                  </p>
                </section>
              </>
            )
          ) : isEn ? (
            <>
              <div className="space-y-1.5 border-b pb-4 border-[#232735]/30">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#00CAE0]">
                  TDOCUT Studio Legal
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Privacy Policy
                </h1>
                <p className={`text-xs ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  Last updated: December 2026 · Data protection across Web & Windows Desktop
                </p>
              </div>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">1. Data We Collect</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  When you create an account or sign in with Google OAuth / Email OTP, we store your
                  display name, email address, avatar URL (if provided), and encrypted session
                  tokens in PostgreSQL (Neon DB) solely to authenticate you and sync your projects.
                </p>
              </section>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">2. Local Media & Windows Storage</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  Video files are processed locally inside your browser (WebCodecs / IndexedDB) or
                  on your Windows computer using local FFmpeg/Native engines. On Windows Desktop,
                  settings and session caches reside in{' '}
                  <code className="text-[#00CAE0]">%LocalAppData%\TDOCUT\UserData\</code> and
                  local projects/exports reside in{' '}
                  <code className="text-[#00CAE0]">%UserProfile%\Videos\TDOCUT\</code> so updates
                  never erase your data.
                </p>
              </section>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">3. API Keys & AI Requests</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  Personal Gemini API keys entered in AI settings are stored locally or scoped to
                  your authenticated account settings and never shared with other users.
                </p>
              </section>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">4. Data Deletion & User Control</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  You can delete projects, clear local cache from System Settings, or request full
                  account deletion via{' '}
                  <a
                    href="mailto:hophucloihpl@gmail.com"
                    className="text-[#00CAE0] font-semibold hover:underline"
                  >
                    hophucloihpl@gmail.com
                  </a>
                  .
                </p>
              </section>
            </>
          ) : (
            <>
              <div className="space-y-1.5 border-b pb-4 border-[#232735]/30">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#00CAE0]">
                  Pháp lý TDOCUT Studio
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Chính sách Bảo mật (Privacy Policy)
                </h1>
                <p className={`text-xs ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  Cập nhật lần cuối: Tháng 12/2026 · Áp dụng cho Web & Windows Desktop
                </p>
              </div>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">1. Dữ liệu chúng tôi thu thập</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  Khi bạn đăng ký hoặc đăng nhập qua Google OAuth / Email OTP, chúng tôi chỉ lưu tên
                  hiển thị, địa chỉ email, ảnh đại diện (nếu có) và mã phiên đăng nhập trong cơ sở
                  dữ liệu PostgreSQL (Neon DB) để xác thực tài khoản và đồng bộ dự án của bạn.
                </p>
              </section>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">2. Tệp Media & Lưu trữ bền vững trên Windows</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  Video được xử lý trực tiếp trên trình duyệt (WebCodecs / IndexedDB) hoặc trên máy
                  tính Windows qua FFmpeg/Native Engine. Trên phiên bản Windows Desktop, cài đặt và
                  phiên WebView2 được lưu cố định tại{' '}
                  <code className="text-[#00CAE0]">%LocalAppData%\TDOCUT\UserData\</code> và dự án/video
                  xuất lưu tại <code className="text-[#00CAE0]">%UserProfile%\Videos\TDOCUT\</code>{' '}
                  giúp không bao giờ mất dữ liệu khi cập nhật phần mềm.
                </p>
              </section>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">3. Bảo mật API Key & Tính năng AI</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  API Key Gemini bạn nhập chỉ dùng cho phiên làm việc hoặc cài đặt riêng của chính
                  tài khoản bạn, tuyệt đối không chia sẻ cho người dùng khác.
                </p>
              </section>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className="text-base font-bold">4. Quyền kiểm soát & Xóa dữ liệu</h2>
                <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                  Bạn có thể xóa dự án, xóa bộ nhớ đệm trong Cài đặt hệ thống hoặc gửi yêu cầu xóa
                  toàn bộ tài khoản tới{' '}
                  <a
                    href="mailto:hophucloihpl@gmail.com"
                    className="text-[#00CAE0] font-semibold hover:underline"
                  >
                    hophucloihpl@gmail.com
                  </a>
                  .
                </p>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
};
