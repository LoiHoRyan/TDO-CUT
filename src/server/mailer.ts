/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';

let cachedTransporter: Transporter | null = null;
let cachedTransportKey = '';

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveGmailSmtpConfig(): {
  user: string;
  pass: string;
  configured: boolean;
} {
  const user = (process.env.GMAIL_USER || '').trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || '').trim();
  return {
    user,
    pass,
    configured: Boolean(user && pass),
  };
}

function getGmailTransporter(): { transporter: Transporter; fromAddress: string } | null {
  const { user, pass, configured } = resolveGmailSmtpConfig();
  if (!configured) return null;

  const keyDigest = createHash('sha256').update(`tdocut-smtp-cache-v1:${pass}`).digest('hex');
  const key = `${user}:${pass.length}:${keyDigest}`;
  if (!cachedTransporter || cachedTransportKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: {
        user,
        pass,
      },
    });
    cachedTransportKey = key;
  }

  return {
    transporter: cachedTransporter,
    fromAddress: `TDOCUT Studio <${user}>`,
  };
}

function buildEmailLayout(opts: {
  title: string;
  subtitle: string;
  greeting: string;
  bodyParagraphs: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote: string;
}): string {
  const paragraphsHtml = opts.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;color:#CBD5E1;font-size:14px;line-height:1.6;">${p}</p>`
    )
    .join('');

  const ctaHtml =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0 22px 0;text-align:center;">
          <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;padding:12px 26px;background:#00CAE0;color:#071013;font-weight:700;font-size:14px;text-decoration:none;border-radius:10px;">
            ${escapeHtml(opts.ctaLabel)}
          </a>
        </div>
        <p style="margin:0 0 14px 0;color:#94A3B8;font-size:12px;line-height:1.5;word-break:break-all;">
          Nếu nút không hoạt động, hãy dán liên kết sau vào trình duyệt:<br/>
          <a href="${escapeHtml(opts.ctaUrl)}" style="color:#00CAE0;">${escapeHtml(opts.ctaUrl)}</a>
        </p>`
      : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#0B0D14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:540px;margin:0 auto;background:#14161E;border:1px solid #262A38;border-radius:16px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid #222634;background:linear-gradient(135deg,#11141E 0%,#152430 100%);">
      <div style="font-size:16px;font-weight:800;letter-spacing:0.4px;color:#FFFFFF;">
        TDOCUT <span style="color:#00CAE0;">Studio</span>
      </div>
      <div style="margin-top:4px;font-size:12px;color:#94A3B8;">${escapeHtml(opts.subtitle)}</div>
    </div>
    <div style="padding:24px;">
      <h1 style="margin:0 0 14px 0;font-size:18px;font-weight:700;color:#FFFFFF;">${escapeHtml(opts.title)}</h1>
      <p style="margin:0 0 14px 0;color:#E2E8F0;font-size:14px;line-height:1.6;">${opts.greeting}</p>
      ${paragraphsHtml}
      ${ctaHtml}
    </div>
    <div style="padding:14px 24px;border-top:1px solid #222634;background:#101219;color:#64748B;font-size:11.5px;line-height:1.5;">
      ${escapeHtml(opts.footerNote)}
    </div>
  </div>
</body>
</html>`;
}

export interface MailDispatchResult {
  sent: boolean;
  reason?: string;
}

export async function sendVerificationEmailViaGmail(params: {
  to: string;
  name?: string;
  url: string;
}): Promise<MailDispatchResult> {
  const client = getGmailTransporter();
  if (!client) {
    console.warn('[TDO-CUT Mailer] GMAIL_USER / GMAIL_APP_PASSWORD not set; skipping verification email.');
    return { sent: false, reason: 'GMAIL_NOT_CONFIGURED' };
  }

  const displayName = escapeHtml(params.name || 'Nhà sáng tạo');
  const html = buildEmailLayout({
    title: 'Xác thực địa chỉ Email',
    subtitle: 'Bảo mật tài khoản TDOCUT Studio',
    greeting: `Xin chào <strong>${displayName}</strong>,`,
    bodyParagraphs: [
      'Cảm ơn bạn đã đăng ký tài khoản tại <strong>TDOCUT Studio</strong>.',
      'Vui lòng nhấn nút bên dưới để xác nhận địa chỉ email của bạn và hoàn tất kích hoạt bảo mật tài khoản:',
    ],
    ctaLabel: 'Xác thực Email ngay',
    ctaUrl: params.url,
    footerNote: 'Nếu bạn không thực hiện đăng ký này, bạn có thể bỏ qua email một cách an toàn.',
  });

  await client.transporter.sendMail({
    from: client.fromAddress,
    to: params.to,
    subject: '[TDOCUT] Xác thực địa chỉ email tài khoản của bạn',
    html,
  });
  return { sent: true };
}

export async function sendPasswordResetEmailViaGmail(params: {
  to: string;
  name?: string;
  url: string;
}): Promise<MailDispatchResult> {
  const client = getGmailTransporter();
  if (!client) {
    console.warn('[TDO-CUT Mailer] GMAIL_USER / GMAIL_APP_PASSWORD not set; skipping password reset email.');
    return { sent: false, reason: 'GMAIL_NOT_CONFIGURED' };
  }

  const displayName = escapeHtml(params.name || 'bạn');
  const html = buildEmailLayout({
    title: 'Đặt lại mật khẩu TDOCUT',
    subtitle: 'Khôi phục quyền truy cập tài khoản',
    greeting: `Xin chào <strong>${displayName}</strong>,`,
    bodyParagraphs: [
      'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản TDOCUT gắn với địa chỉ email này.',
      'Nhấn nút bên dưới để tạo mật khẩu mới (liên kết chỉ có hiệu lực trong thời gian ngắn):',
    ],
    ctaLabel: 'Đặt lại mật khẩu',
    ctaUrl: params.url,
    footerNote:
      'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này — mật khẩu hiện tại của bạn vẫn giữ nguyên.',
  });

  await client.transporter.sendMail({
    from: client.fromAddress,
    to: params.to,
    subject: '[TDOCUT] Yêu cầu đặt lại mật khẩu',
    html,
  });
  return { sent: true };
}

export async function sendPasswordChangedNoticeViaGmail(params: {
  to: string;
  name?: string;
}): Promise<MailDispatchResult> {
  const client = getGmailTransporter();
  if (!client) {
    console.warn('[TDO-CUT Mailer] GMAIL_USER / GMAIL_APP_PASSWORD not set; skipping password change alert.');
    return { sent: false, reason: 'GMAIL_NOT_CONFIGURED' };
  }

  const displayName = escapeHtml(params.name || 'bạn');
  const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const html = buildEmailLayout({
    title: 'Mật khẩu tài khoản vừa được thay đổi',
    subtitle: 'Cảnh báo bảo mật TDOCUT Studio',
    greeting: `Xin chào <strong>${displayName}</strong>,`,
    bodyParagraphs: [
      `Mật khẩu đăng nhập tài khoản <strong>TDOCUT Studio</strong> của bạn vừa được cập nhật thành công lúc <strong>${escapeHtml(timestamp)}</strong>.`,
      'Nếu chính bạn vừa thực hiện thao tác này, bạn không cần làm thêm gì.',
      'Nếu không phải bạn, hãy sử dụng tính năng Quên mật khẩu ngay lập tức để lấy lại quyền kiểm soát tài khoản.',
    ],
    footerNote: 'Email bảo mật được gửi tự động từ hệ thống TDOCUT Studio.',
  });

  await client.transporter.sendMail({
    from: client.fromAddress,
    to: params.to,
    subject: '[TDOCUT] Thông báo đổi mật khẩu thành công',
    html,
  });
  return { sent: true };
}

export async function sendOtpCodeEmailViaGmail(params: {
  to: string;
  otp: string;
  type: 'email-verification' | 'forget-password' | 'sign-in' | 'change-email';
  verifyUrl?: string;
}): Promise<MailDispatchResult> {
  const client = getGmailTransporter();
  if (!client) {
    console.warn('[TDOCUT Mailer] GMAIL_USER / GMAIL_APP_PASSWORD not set; skipping OTP email.');
    return { sent: false, reason: 'GMAIL_NOT_CONFIGURED' };
  }

  const safeOtp = escapeHtml(params.otp);
  const titleMap = {
    'email-verification': 'Mã xác thực Email TDOCUT',
    'forget-password': 'Mã đặt lại mật khẩu TDOCUT',
    'sign-in': 'Mã đăng nhập TDOCUT',
    'change-email': 'Mã xác nhận đổi Email TDOCUT',
  } as const;
  const descMap = {
    'email-verification': 'Dùng mã OTP 6 chữ số bên dưới để nhập trên phần mềm TDOCUT hoặc nhấn nút Xác thực ngay:',
    'forget-password': 'Dùng mã OTP 6 chữ số bên dưới để đặt lại mật khẩu tài khoản <strong>TDOCUT</strong> hoặc nhấn nút xác nhận:',
    'sign-in': 'Dùng mã OTP 6 chữ số dưới đây để đăng nhập nhanh vào <strong>TDOCUT</strong>:',
    'change-email': 'Dùng mã OTP 6 chữ số dưới đây để xác nhận đổi email trên <strong>TDOCUT</strong>:',
  } as const;

  const html = buildEmailLayout({
    title: titleMap[params.type] || 'Mã xác thực TDOCUT',
    subtitle: 'Mã xác thực OTP 6 chữ số (hiệu lực 10 phút)',
    greeting: 'Xin chào,',
    bodyParagraphs: [
      descMap[params.type] || 'Mã xác thực tài khoản TDOCUT của bạn:',
      `<div style="margin:22px 0;padding:22px 24px;background:#0B0F17;border:2px solid #00CAE0;border-radius:14px;text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#94A3B8;margin-bottom:10px;">MÃ XÁC THỰC OTP 6 CHỮ SỐ</div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:900;letter-spacing:10px;color:#FFFFFF;text-align:center;line-height:1.2;">${safeOtp}</div>
      </div>`,
      'Bạn có thể nhập trực tiếp <strong>6 chữ số</strong> trên vào ứng dụng TDOCUT (Desktop/Web), hoặc nhấn nút bên dưới để hoàn tất nhanh:',
    ],
    ctaLabel: params.verifyUrl ? 'Xác thực ngay' : undefined,
    ctaUrl: params.verifyUrl,
    footerNote:
      'Mã chỉ có hiệu lực trong vòng 10 phút. Tuyệt đối không chia sẻ mã OTP này cho người khác.',
  });

  await client.transporter.sendMail({
    from: client.fromAddress,
    to: params.to,
    subject: `[TDOCUT] Mã xác thực của bạn là ${safeOtp}`,
    html,
  });
  return { sent: true };
}

const ADMIN_PERM_VI_LABELS: Record<string, string> = {
  view_users: 'Xem danh sách người dùng & thống kê',
  manage_users: 'Xác minh email & thu hồi phiên đăng nhập',
  reset_passwords: 'Đặt lại mật khẩu tài khoản thường',
  delete_users: 'Xóa tài khoản người dùng thường',
  manage_projects: 'Quản lý & dọn dẹp dự án Cloud',
  view_system: 'Xem nhật ký hệ thống & Neon DB',
  appoint_admins: 'Bổ nhiệm / thu hồi quyền Co-Admin cấp dưới',
};

export async function sendCoAdminOtpEmailViaGmail(params: {
  to: string;
  targetName?: string;
  inviterEmail: string;
  otp: string;
  permissions: string[];
  confirmUrl?: string;
}): Promise<MailDispatchResult> {
  const client = getGmailTransporter();
  if (!client) {
    console.warn('[TDOCUT Mailer] GMAIL_USER / GMAIL_APP_PASSWORD not set; skipping Co-Admin OTP email.');
    return { sent: false, reason: 'GMAIL_NOT_CONFIGURED' };
  }

  const safeOtp = escapeHtml(params.otp);
  const safeName = escapeHtml(params.targetName || params.to);
  const safeInviter = escapeHtml(params.inviterEmail);
  const permItemsHtml = (params.permissions || [])
    .map((p) => `<li style="margin:4px 0;">${escapeHtml(ADMIN_PERM_VI_LABELS[p] || p)}</li>`)
    .join('');

  const html = buildEmailLayout({
    title: 'Xác thực bổ nhiệm Quản trị viên TDOCUT Studio',
    subtitle: 'Lời mời phân quyền Quản trị viên (Co-Admin)',
    greeting: `Xin chào <strong>${safeName}</strong>,`,
    bodyParagraphs: [
      `Tài khoản quản trị <strong>${safeInviter}</strong> vừa bổ nhiệm bạn làm <strong>Quản trị viên phụ (Co-Admin)</strong> trên hệ thống <strong>TDOCUT Studio</strong>.`,
      permItemsHtml
        ? `<div style="margin:14px 0;padding:12px 16px;background:#101521;border:1px solid #263147;border-radius:10px;color:#CBD5E1;font-size:13px;">
            <div style="font-weight:700;color:#00CAE0;margin-bottom:6px;">Các quyền được cấp phép:</div>
            <ul style="margin:0;padding-left:18px;">${permItemsHtml}</ul>
          </div>`
        : 'Các quyền quản trị sẽ chỉ có hiệu lực sau khi bạn xác thực mã OTP bên dưới.',
      `<div style="margin:22px 0;padding:22px 24px;background:#0B0F17;border:2px solid #00CAE0;border-radius:14px;text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#94A3B8;margin-bottom:10px;">MÃ OTP KÍCH HOẠT QUYỀN ADMIN</div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:900;letter-spacing:10px;color:#FFFFFF;text-align:center;line-height:1.2;">${safeOtp}</div>
      </div>`,
      'Hãy đăng nhập vào <strong>TDOCUT Studio</strong> bằng đúng địa chỉ email này và nhập mã OTP 6 chữ số để kích hoạt quyền quản trị, hoặc nhấn nút bên dưới:',
    ],
    ctaLabel: params.confirmUrl ? 'Xác nhận quyền Quản trị ngay' : undefined,
    ctaUrl: params.confirmUrl,
    footerNote:
      'Mã OTP có hiệu lực 24 giờ. Lưu ý: Quản trị viên phụ không thể xóa hoặc tác động lên tài khoản Quản trị viên chính.',
  });

  await client.transporter.sendMail({
    from: client.fromAddress,
    to: params.to,
    subject: `[TDOCUT Studio] Mã OTP kích hoạt quyền Quản trị viên: ${safeOtp}`,
    html,
  });
  return { sent: true };
}

export async function sendPrimaryTransferNoticeViaGmail(params: {
  to: string;
  role: 'sender' | 'recipient';
  fromEmail: string;
  toEmail: string;
  otp: string;
  confirmUrl?: string;
}): Promise<MailDispatchResult> {
  const client = getGmailTransporter();
  if (!client) {
    console.warn('[TDOCUT Mailer] GMAIL_USER / GMAIL_APP_PASSWORD not set; skipping Primary Transfer email.');
    return { sent: false, reason: 'GMAIL_NOT_CONFIGURED' };
  }

  const safeOtp = escapeHtml(params.otp);
  const safeFrom = escapeHtml(params.fromEmail);
  const safeTo = escapeHtml(params.toEmail);
  const isSender = params.role === 'sender';

  const html = buildEmailLayout({
    title: isSender
      ? 'Xác nhận chuyển quyền Quản trị viên chính (Email nguồn)'
      : 'Xác nhận tiếp nhận quyền Quản trị viên chính (Email đích)',
    subtitle: 'Bảo mật kép TDOCUT Studio — Bắt buộc xác nhận từ CẢ HAI email',
    greeting: `Xin chào <strong>${escapeHtml(params.to)}</strong>,`,
    bodyParagraphs: [
      isSender
        ? `Hệ thống <strong>TDOCUT Studio</strong> ghi nhận yêu cầu <strong>chuyển toàn bộ quyền Quản trị viên chính</strong> từ tài khoản của bạn (<strong>${safeFrom}</strong>) sang tài khoản mới (<strong>${safeTo}</strong>).`
        : `Quản trị viên chính hiện tại (<strong>${safeFrom}</strong>) đã gửi yêu cầu <strong>chuyển quyền Quản trị viên chính TDOCUT Studio</strong> cho tài khoản của bạn (<strong>${safeTo}</strong>).`,
      'Quá trình chuyển quyền chỉ hoàn tất khi <strong>CẢ HAI bên</strong> (email gửi và email nhận) đều xác nhận mã OTP riêng từ hộp thư của mình.',
      `<div style="margin:22px 0;padding:22px 24px;background:#0B0F17;border:2px solid #00CAE0;border-radius:14px;text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#94A3B8;margin-bottom:10px;">MÃ XÁC NHẬN CHUYỂN QUYỀN (${isSender ? 'CHỦ CŨ' : 'CHỦ MỚI'})</div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:900;letter-spacing:10px;color:#FFFFFF;text-align:center;line-height:1.2;">${safeOtp}</div>
      </div>`,
      'Đăng nhập đúng tài khoản email của bạn trên TDOCUT Studio để nhập mã OTP này hoặc nhấn nút xác nhận bên dưới:',
    ],
    ctaLabel: params.confirmUrl ? 'Xác nhận chuyển quyền ngay' : undefined,
    ctaUrl: params.confirmUrl,
    footerNote:
      'Nếu bạn không thực hiện hoặc không đồng ý với giao dịch chuyển quyền này, vui lòng bỏ qua email và đổi mật khẩu ngay lập tức.',
  });

  await client.transporter.sendMail({
    from: client.fromAddress,
    to: params.to,
    subject: `[TDOCUT Studio] Xác nhận chuyển quyền Admin chính (${isSender ? 'Email gửi' : 'Email nhận'}): ${safeOtp}`,
    html,
  });
  return { sent: true };
}
