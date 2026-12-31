import React from 'react';
import { ArrowLeft, FileText, Globe, Moon, Scale, ShieldCheck, Sun } from 'lucide-react';
import type { AppLanguage, StudioThemeMode } from '../utils/timelineEngine';

export type LegalPageType = 'terms' | 'privacy' | 'licenses';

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

  const headingCls = isLight ? 'text-[#0F172A]' : 'text-white';
  const bodyCls = isLight ? 'text-[#334155]' : 'text-[#D4D4D8]';
  const mutedCls = isLight ? 'text-[#64748B]' : 'text-[#A1A1AA]';
  const codeCls = isLight
    ? 'font-mono text-xs px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]'
    : 'font-mono text-xs px-1.5 py-0.5 rounded bg-[#1B1F2A] text-[#F4F4F5] border border-[#2C3142]';
  const linkCls = isLight
    ? 'text-[#0F172A] font-semibold underline decoration-[#94A3B8] hover:decoration-[#0F172A]'
    : 'text-white font-semibold underline decoration-white/40 hover:decoration-white';

  return (
    <div
      className={`flex-1 min-h-0 w-full flex flex-col overflow-y-auto overflow-x-hidden overscroll-contain font-sans ${
        isLight ? 'bg-[#F8FAFC] text-[#0F172A]' : 'bg-[#090B10] text-[#F4F4F5]'
      }`}
    >
      {/* Full-page Top Header */}
      <header
        className={`sticky top-0 shrink-0 z-20 border-b backdrop-blur-md ${
          isLight ? 'bg-white/95 border-[#E2E8F0]' : 'bg-[#0E1118]/95 border-[#222634]'
        }`}
      >
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToApp}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                isLight
                  ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#171A24] hover:bg-[#222634] border-[#2C3142] text-white'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isEn ? 'Back to Studio' : 'Về TDOCUT Studio'}</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <img
                src="/assets/logo.png"
                alt="TDOCUT"
                className="w-6 h-6 rounded-md object-contain bg-white p-0.5 shrink-0"
              />
              <span className={`font-bold text-sm tracking-tight truncate ${headingCls}`}>
                {isEn ? 'TDOCUT Studio · Legal & Licensing' : 'TDOCUT Studio · Điều khoản & Giấy phép'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeLanguage(isEn ? 'vi' : 'en')}
              aria-label={isEn ? 'Switch language' : 'Chuyển ngôn ngữ'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                isLight
                  ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#171A24] hover:bg-[#222634] border-[#2C3142] text-[#E4E4E7]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isEn ? 'English' : 'Tiếng Việt'}</span>
            </button>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isEn ? 'Toggle theme' : 'Đổi giao diện'}
                className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#171A24] hover:bg-[#222634] border-[#2C3142] text-[#E4E4E7]'
                }`}
              >
                {isLight ? (
                  <Moon className="w-4 h-4 text-[#475569]" />
                ) : (
                  <Sun className="w-4 h-4 text-[#E4E4E7]" />
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Wide Full-Screen Document Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 pt-8 pb-16 space-y-6 shrink-0">
        {/* Clean Neutral Tab Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              {
                id: 'terms' as const,
                label: isEn ? 'Terms of Service' : 'Điều khoản dịch vụ (Terms)',
                icon: FileText,
              },
              {
                id: 'privacy' as const,
                label: isEn ? 'Privacy Policy' : 'Chính sách bảo mật (Privacy)',
                icon: ShieldCheck,
              },
              {
                id: 'licenses' as const,
                label: isEn ? 'EULA & Open-Source Licenses' : 'EULA & Giấy phép Mã nguồn mở',
                icon: Scale,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigatePage(item.id)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  active
                    ? isLight
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-white text-[#090B10] border-white'
                    : isLight
                    ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#334155]'
                    : 'bg-[#141720] hover:bg-[#1C202C] border-[#262B38] text-[#D4D4D8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <article
          className={`rounded-2xl border p-6 sm:p-10 space-y-6 shadow-sm ${
            isLight ? 'bg-white border-[#E2E8F0]' : 'bg-[#11141D] border-[#222634]'
          }`}
        >
          {page === 'terms' &&
            (isEn ? (
              <>
                <div className={`space-y-1.5 border-b pb-5 ${isLight ? 'border-[#E2E8F0]' : 'border-[#232735]'}`}>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                    TDOCUT Studio Legal
                  </p>
                  <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${headingCls}`}>
                    Terms of Service
                  </h1>
                  <p className={`text-xs ${mutedCls}`}>
                    Last updated: December 2026 · Version 1.0.0 · Applies to TDOCUT Web App &amp; Windows Desktop
                  </p>
                </div>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>1. Acceptance of Terms</h2>
                  <p className={bodyCls}>
                    By accessing or using TDOCUT Studio via web (tdocut.vercel.app) or the Windows
                    Desktop application, you agree to comply with these Terms of Service and our
                    End User License Agreement (EULA.txt).
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>2. User Accounts &amp; Authentication</h2>
                  <p className={bodyCls}>
                    You may use TDOCUT in Guest Mode with local browser/device storage, or sign in
                    via 6-digit Email OTP or Google OAuth to unlock cloud project synchronization
                    and high-resolution exports. You are responsible for keeping your credentials
                    and personal API keys secure.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>3. Content Ownership &amp; Creative Rights</h2>
                  <p className={bodyCls}>
                    You retain 100% ownership and rights over all video footage, audio tracks,
                    images, subtitles, and exported projects created in TDOCUT. We claim no
                    ownership over your creative work.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>4. Acceptable Use &amp; Open-Source License</h2>
                  <p className={bodyCls}>
                    TDOCUT Studio source code is licensed under the permissive MIT License (LICENSE).
                    You are free to use, modify, and share the software, while agreeing not to misuse
                    hosted authentication/cloud endpoints or distribute unlawful content.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>5. Third-Party Services &amp; Limitation of Liability</h2>
                  <p className={bodyCls}>
                    Optional AI features (captions, translation, TTS, editing assistant) integrate
                    with third-party APIs such as Google Gemini. TDOCUT Studio is provided &ldquo;as is&rdquo;
                    without warranties of uninterrupted availability, and TDOCUT Studio is not liable
                    for indirect or consequential damages to the fullest extent permitted by law.
                  </p>
                </section>

                <section className="space-y-1 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>6. Contact</h2>
                  <p className={bodyCls}>
                    Questions regarding these Terms may be directed to{' '}
                    <a href="mailto:hophucloihpl@gmail.com" className={linkCls}>
                      hophucloihpl@gmail.com
                    </a>
                    .
                  </p>
                </section>
              </>
            ) : (
              <>
                <div className={`space-y-1.5 border-b pb-5 ${isLight ? 'border-[#E2E8F0]' : 'border-[#232735]'}`}>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                    Pháp lý TDOCUT Studio
                  </p>
                  <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${headingCls}`}>
                    Điều khoản Dịch vụ (Terms of Service)
                  </h1>
                  <p className={`text-xs ${mutedCls}`}>
                    Cập nhật lần cuối: Tháng 12/2026 · Phiên bản 1.0.0 · Áp dụng cho TDOCUT Web App &amp; Windows Desktop
                  </p>
                </div>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>1. Chấp nhận điều khoản</h2>
                  <p className={bodyCls}>
                    Khi truy cập hoặc sử dụng TDOCUT Studio trên web (tdocut.vercel.app) hoặc ứng
                    dụng Windows Desktop, bạn đồng ý tuân thủ các Điều khoản dịch vụ này và Thỏa
                    thuận cấp phép người dùng cuối (EULA.txt).
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>2. Tài khoản &amp; Xác thực</h2>
                  <p className={bodyCls}>
                    Bạn có thể dùng TDOCUT ở Chế độ Khách (lưu cục bộ trên máy), hoặc đăng nhập
                    bằng mã OTP 6 chữ số qua Email / Google OAuth để đồng bộ dự án đám mây và mở
                    khóa xuất video độ phân giải cao. Bạn có trách nhiệm bảo mật tài khoản và API
                    key cá nhân của mình.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>3. Quyền sở hữu nội dung</h2>
                  <p className={bodyCls}>
                    Bạn giữ toàn bộ 100% quyền sở hữu đối với video, âm thanh, hình ảnh, phụ đề và
                    sản phẩm xuất ra từ TDOCUT. Chúng tôi không đòi hỏi quyền sở hữu đối với tác
                    phẩm sáng tạo của bạn.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>4. Quy tắc sử dụng hợp lệ</h2>
                  <p className={bodyCls}>
                    Bạn cam kết không lạm dụng hệ thống xác thực, không tấn công máy chủ, và không
                    sử dụng phần mềm cho các nội dung vi phạm pháp luật.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>5. Dịch vụ bên thứ ba &amp; Giới hạn trách nhiệm</h2>
                  <p className={bodyCls}>
                    Các tính năng AI (tạo phụ đề, dịch, TTS, trợ lý dựng video) kết nối tới dịch vụ
                    bên thứ ba như Google Gemini. Phần mềm được cung cấp theo nguyên trạng (&ldquo;as
                    is&rdquo;) và chúng tôi không chịu trách nhiệm đối với các thiệt hại gián tiếp phát
                    sinh theo phạm vi pháp luật cho phép.
                  </p>
                </section>

                <section className="space-y-1 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>6. Liên hệ</h2>
                  <p className={bodyCls}>
                    Mọi thắc mắc về điều khoản xin liên hệ{' '}
                    <a href="mailto:hophucloihpl@gmail.com" className={linkCls}>
                      hophucloihpl@gmail.com
                    </a>
                    .
                  </p>
                </section>
              </>
            ))}

          {page === 'privacy' &&
            (isEn ? (
              <>
                <div className={`space-y-1.5 border-b pb-5 ${isLight ? 'border-[#E2E8F0]' : 'border-[#232735]'}`}>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                    TDOCUT Studio Legal
                  </p>
                  <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${headingCls}`}>
                    Privacy Policy
                  </h1>
                  <p className={`text-xs ${mutedCls}`}>
                    Last updated: December 2026 · Data protection across Web App &amp; Windows Desktop
                  </p>
                </div>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>1. Data We Collect</h2>
                  <p className={bodyCls}>
                    When you create an account or sign in with Google OAuth / Email OTP, we store your
                    display name, email address, avatar URL (if provided), and encrypted session
                    tokens in PostgreSQL (Neon DB) solely to authenticate you and sync your projects.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>2. Local Media &amp; Windows Storage</h2>
                  <p className={bodyCls}>
                    Video files are processed locally inside your browser (WebCodecs / IndexedDB) or
                    on your Windows computer using local FFmpeg/Native engines. On Windows Desktop,
                    settings and session caches reside in{' '}
                    <code className={codeCls}>%LocalAppData%\TDOCUT\UserData\</code> and
                    local projects/exports reside in{' '}
                    <code className={codeCls}>%UserProfile%\Videos\TDOCUT\</code> so updates
                    never erase your data.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>3. API Keys &amp; AI Requests</h2>
                  <p className={bodyCls}>
                    Personal Gemini API keys entered in AI settings are stored locally or scoped to
                    your authenticated account settings and never shared with other users.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>4. Data Deletion &amp; User Control</h2>
                  <p className={bodyCls}>
                    You can delete projects, clear local cache from System Settings, or request full
                    account deletion via{' '}
                    <a href="mailto:hophucloihpl@gmail.com" className={linkCls}>
                      hophucloihpl@gmail.com
                    </a>
                    .
                  </p>
                </section>
              </>
            ) : (
              <>
                <div className={`space-y-1.5 border-b pb-5 ${isLight ? 'border-[#E2E8F0]' : 'border-[#232735]'}`}>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                    Pháp lý TDOCUT Studio
                  </p>
                  <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${headingCls}`}>
                    Chính sách Bảo mật (Privacy Policy)
                  </h1>
                  <p className={`text-xs ${mutedCls}`}>
                    Cập nhật lần cuối: Tháng 12/2026 · Áp dụng cho Web App &amp; Windows Desktop
                  </p>
                </div>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>1. Dữ liệu chúng tôi thu thập</h2>
                  <p className={bodyCls}>
                    Khi bạn đăng ký hoặc đăng nhập qua Google OAuth / Email OTP, chúng tôi chỉ lưu tên
                    hiển thị, địa chỉ email, ảnh đại diện (nếu có) và mã phiên đăng nhập trong cơ sở
                    dữ liệu PostgreSQL (Neon DB) để xác thực tài khoản và đồng bộ dự án của bạn.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>2. Tệp Media &amp; Lưu trữ bền vững trên Windows</h2>
                  <p className={bodyCls}>
                    Video được xử lý trực tiếp trên trình duyệt (WebCodecs / IndexedDB) hoặc trên máy
                    tính Windows qua FFmpeg/Native Engine. Trên phiên bản Windows Desktop, cài đặt và
                    phiên WebView2 được lưu cố định tại{' '}
                    <code className={codeCls}>%LocalAppData%\TDOCUT\UserData\</code> và dự án/video
                    xuất lưu tại <code className={codeCls}>%UserProfile%\Videos\TDOCUT\</code>{' '}
                    giúp không bao giờ mất dữ liệu khi cập nhật phần mềm.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>3. Bảo mật API Key &amp; Tính năng AI</h2>
                  <p className={bodyCls}>
                    API Key Gemini bạn nhập chỉ dùng cho phiên làm việc hoặc cài đặt riêng của chính
                    tài khoản bạn, tuyệt đối không chia sẻ cho người dùng khác.
                  </p>
                </section>

                <section className="space-y-2 text-sm leading-relaxed">
                  <h2 className={`text-base font-bold ${headingCls}`}>4. Quyền kiểm soát &amp; Xóa dữ liệu</h2>
                  <p className={bodyCls}>
                    Bạn có thể xóa dự án, xóa bộ nhớ đệm trong Cài đặt hệ thống hoặc gửi yêu cầu xóa
                    toàn bộ tài khoản tới{' '}
                    <a href="mailto:hophucloihpl@gmail.com" className={linkCls}>
                      hophucloihpl@gmail.com
                    </a>
                    .
                  </p>
                </section>
              </>
            ))}

          {page === 'licenses' && (
            <>
              <div className={`space-y-1.5 border-b pb-5 ${isLight ? 'border-[#E2E8F0]' : 'border-[#232735]'}`}>
                <p className={`text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                  {isEn ? 'Software License & Open-Source Attribution' : 'Thỏa thuận bản quyền & Giấy phép nguồn mở'}
                </p>
                <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${headingCls}`}>
                  {isEn ? 'EULA & Third-Party Licenses' : 'Thỏa thuận người dùng (EULA) & Giấy phép bên thứ ba'}
                </h1>
                <p className={`text-xs ${mutedCls}`}>
                  {isEn ? 'TDOCUT Studio 1.0.0 · Full texts shipped in ' : 'TDOCUT Studio 1.0.0 · Toàn văn đính kèm tại '}
                  <code className={codeCls}>EULA.txt</code> &amp;{' '}
                  <code className={codeCls}>THIRD_PARTY_LICENSES.txt</code>
                </p>
              </div>

              <section className="space-y-2 text-sm leading-relaxed">
                <h2 className={`text-base font-bold ${headingCls}`}>
                  {isEn ? 'MIT License & Notice Summary' : 'Giấy phép Nguồn mở MIT (MIT License)'}
                </h2>
                <p className={bodyCls}>
                  {isEn
                    ? 'TDOCUT Studio is open-source software licensed under the MIT License (see LICENSE and EULA.txt). You are free to use, copy, modify, and distribute the software for personal or commercial video production and development, and you retain 100% ownership of all exported media and project files.'
                    : 'TDOCUT Studio là phần mềm mã nguồn mở phát hành theo giấy phép MIT (LICENSE và EULA.txt). Bạn được tự do sử dụng, sửa đổi và chia sẻ cho mục đích cá nhân hoặc thương mại, đồng thời giữ toàn quyền sở hữu đối với mọi video xuất ra và tệp dự án của mình.'}
                </p>
              </section>

              <section className="space-y-3 text-sm leading-relaxed">
                <h2 className={`text-base font-bold ${headingCls}`}>
                  {isEn ? 'Bundled & Referenced Open-Source Components' : 'Thư viện & Thành phần Mã nguồn mở'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { name: 'FFmpeg / FFprobe 9.0.2', license: 'GPL v3 / LGPL v2.1+ (External CLI)' },
                    { name: 'mp4-muxer & mp4box', license: 'MIT / BSD License' },
                    { name: 'better-auth', license: 'MIT License' },
                    { name: 'React, React DOM & Vite', license: 'MIT License' },
                    { name: 'Three.js', license: 'MIT License' },
                    { name: 'Microsoft.Web.WebView2 & .NET 11', license: 'Microsoft Software License / MIT' },
                    { name: 'Nodemailer, Express & node-postgres (pg)', license: 'MIT-0 / MIT License' },
                    { name: '@huggingface/transformers & msedge-tts', license: 'Apache 2.0 / MIT License' },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className={`p-3 rounded-xl border ${
                        isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#161924] border-[#262B3A]'
                      }`}
                    >
                      <div className={`font-semibold text-xs ${headingCls}`}>{item.name}</div>
                      <div className={`text-[11px] mt-0.5 ${mutedCls}`}>{item.license}</div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
};
