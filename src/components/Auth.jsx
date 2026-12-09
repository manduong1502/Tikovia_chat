import React, { useEffect, useState } from 'react';
import { FiArrowLeft, FiCheckCircle, FiEye, FiEyeOff, FiKey, FiRefreshCw } from 'react-icons/fi';

export default function Auth({ onAuthSuccess }) {
  // mode: 'login' | 'register' | 'forgot'
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Trạng thái Quên mật khẩu (2 bước: 1 = nhập tài khoản/SĐT nhận Push OTP, 2 = nhập OTP 6 số + mật khẩu mới)
  const [forgotStep, setForgotStep] = useState(1);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetTargetInfo, setResetTargetInfo] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api') + '/auth';

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const switchMode = (nextMode) => {
    setError('');
    if (nextMode === 'forgot') {
      setResetIdentifier(username.trim());
      setForgotStep(1);
      setOtpCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setResetTargetInfo(null);
    }
    setMode(nextMode);
  };

  const handleSubmitLoginOrRegister = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const isLogin = mode === 'login';
    const endpoint = isLogin ? '/login' : '/register';
    const payload = isLogin
      ? { username, password }
      : { username, password, displayName, phone };

    try {
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Có lỗi xảy ra, vui lòng thử lại');
      }

      localStorage.setItem('chat_token', data.token);
      localStorage.setItem('chat_user', JSON.stringify(data.user));
      onAuthSuccess(data.user, data.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const requestOtpCode = async () => {
    const cleanId = resetIdentifier.trim();
    if (!cleanId) {
      setError('Vui lòng nhập tên đăng nhập hoặc số điện thoại');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/forgot-password/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId })
      });
      const data = await response.json();

      if (!response.ok) {
        if (data.cooldownSeconds) {
          setResendCooldown(Number(data.cooldownSeconds) || 0);
        }
        throw new Error(data.error || 'Không thể gửi mã OTP, vui lòng thử lại');
      }

      setResetTargetInfo({
        username: data.username,
        displayName: data.displayName,
        sentDevices: data.sentDevices || 1
      });
      setResendCooldown(Number(data.cooldownSeconds) || 45);
      setForgotStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtpSubmit = async (e) => {
    e.preventDefault();
    await requestOtpCode();
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanOtp = otpCode.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setError('Vui lòng nhập đủ 6 chữ số mã OTP');
      return;
    }
    if (newPassword.length < 8) {
      setError('Mật khẩu mới phải có ít nhất 8 ký tự');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/forgot-password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: resetIdentifier.trim(),
          otp: cleanOtp,
          newPassword
        })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Không thể đặt lại mật khẩu');
      }

      localStorage.setItem('chat_token', data.token);
      localStorage.setItem('chat_user', JSON.stringify(data.user));
      onAuthSuccess(data.user, data.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const isLogin = mode === 'login';
  const isRegister = mode === 'register';
  const isForgot = mode === 'forgot';

  return (
    <div style={styles.container}>
      {/* Background Floating Blobs */}
      <div className="bg-blob blob-1"></div>
      <div className="bg-blob blob-2"></div>
      <div className="bg-blob blob-3"></div>

      <div
        style={styles.authCard}
        className="glass-card anim-scale-in auth-card"
        key={isForgot ? `forgot-${forgotStep}` : mode}
      >
        {/* Brand / Security Logo Header */}
        <div style={styles.logoContainer}>
          <div style={styles.logoGlow}></div>
          <div style={{ zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {isForgot ? (
              <FiKey size={25} style={{ color: '#ffffff' }} />
            ) : (
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ color: '#ffffff' }}
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
              </svg>
            )}
          </div>
        </div>

        <h2 style={styles.title}>
          {isForgot
            ? 'Khôi phục mật khẩu'
            : isLogin
              ? 'Đăng nhập ChatTikovia'
              : 'Đăng ký Tài khoản'}
        </h2>
        <p style={styles.subtitle}>
          {isForgot
            ? forgotStep === 1
              ? 'Hệ thống sẽ gửi mã OTP 6 số qua thông báo đẩy về điện thoại đã bật thông báo của bạn'
              : 'Kiểm tra thông báo trên điện thoại và nhập mã OTP 6 chữ số bên dưới'
            : isLogin
              ? 'Ứng dụng chat nội bộ bảo mật của doanh nghiệp'
              : 'Điền thông tin của bạn để bắt đầu'}
        </p>

        {error && <div style={styles.errorAlert}>{error}</div>}

        {!isForgot && (
          <form onSubmit={handleSubmitLoginOrRegister} style={styles.form}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Tên đăng nhập</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Nhập tên đăng nhập"
                className="input-premium"
                style={styles.input}
              />
            </div>

            {isRegister && (
              <>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Tên hiển thị</label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nhập tên hiển thị (Ví dụ: Nguyễn Văn A)"
                    className="input-premium"
                    style={styles.input}
                  />
                </div>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Số điện thoại</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Nhập số điện thoại (tùy chọn)"
                    className="input-premium"
                    style={styles.input}
                  />
                </div>
              </>
            )}

            <div style={styles.inputGroup}>
              <div style={styles.labelRow}>
                <label style={styles.label}>Mật khẩu</label>
                {isLogin && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    style={styles.forgotLinkBtn}
                    className="btn-interactive"
                  >
                    Quên mật khẩu?
                  </button>
                )}
              </div>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className="input-premium"
                  style={{ ...styles.input, width: '100%', paddingRight: '44px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={styles.eyeBtn}
                  title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={styles.submitBtn}
              className="btn-interactive"
            >
              {loading ? 'Đang xử lý...' : isLogin ? 'Đăng Nhập' : 'Tạo Tài Khoản'}
            </button>
          </form>
        )}

        {isForgot && forgotStep === 1 && (
          <form onSubmit={handleRequestOtpSubmit} style={styles.form}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Tên đăng nhập hoặc Số điện thoại</label>
              <input
                type="text"
                required
                autoFocus
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                placeholder="Ví dụ: Bone hoặc 0702536927"
                className="input-premium"
                style={styles.input}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              style={styles.submitBtn}
              className="btn-interactive"
            >
              {loading ? 'Đang gửi mã OTP...' : 'Nhận mã OTP qua thông báo'}
            </button>

            <button
              type="button"
              onClick={() => switchMode('login')}
              style={styles.backToLoginBtn}
              className="btn-interactive"
            >
              <FiArrowLeft size={15} />
              <span>Quay lại đăng nhập</span>
            </button>
          </form>
        )}

        {isForgot && forgotStep === 2 && (
          <form onSubmit={handleResetPasswordSubmit} style={styles.form}>
            {resetTargetInfo && (
              <div style={styles.successInfoBox}>
                <FiCheckCircle size={16} style={{ color: '#34d399', flexShrink: 0, marginTop: '1px' }} />
                <div>
                  Đã gửi mã OTP về thiết bị của <strong>{resetTargetInfo.displayName}</strong>{' '}
                  <span style={{ opacity: 0.8 }}>@{resetTargetInfo.username}</span>. Mã có hiệu lực trong 5 phút.
                </div>
              </div>
            )}

            <div style={styles.inputGroup}>
              <div style={styles.labelRow}>
                <label style={styles.label}>Mã xác thực OTP (6 số)</label>
                <button
                  type="button"
                  disabled={loading || resendCooldown > 0}
                  onClick={requestOtpCode}
                  style={{
                    ...styles.resendBtn,
                    opacity: loading || resendCooldown > 0 ? 0.55 : 1,
                    cursor: loading || resendCooldown > 0 ? 'not-allowed' : 'pointer'
                  }}
                  className="btn-interactive"
                >
                  <FiRefreshCw size={12} />
                  <span>
                    {resendCooldown > 0 ? `Gửi lại (${resendCooldown}s)` : 'Gửi lại mã'}
                  </span>
                </button>
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                autoFocus
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="input-premium"
                style={styles.otpInput}
              />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>Mật khẩu mới</label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự"
                  className="input-premium"
                  style={{ ...styles.input, width: '100%', paddingRight: '44px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  style={styles.eyeBtn}
                  title={showNewPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showNewPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                </button>
              </div>
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>Nhập lại mật khẩu mới</label>
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Xác nhận mật khẩu mới"
                className="input-premium"
                style={styles.input}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              style={styles.submitBtn}
              className="btn-interactive"
            >
              {loading ? 'Đang đặt lại mật khẩu...' : 'Đặt lại mật khẩu & Đăng nhập'}
            </button>

            <button
              type="button"
              onClick={() => {
                setError('');
                setForgotStep(1);
              }}
              style={styles.backToLoginBtn}
              className="btn-interactive"
            >
              <FiArrowLeft size={15} />
              <span>Đổi tài khoản khác</span>
            </button>
          </form>
        )}

        {!isForgot && (
          <div style={styles.switchAuth}>
            <span>{isLogin ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'}</span>
            <button
              type="button"
              onClick={() => switchMode(isLogin ? 'register' : 'login')}
              style={styles.switchBtn}
              className="btn-interactive"
            >
              {isLogin ? 'Đăng ký ngay' : 'Đăng nhập'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    height: 'var(--app-height, 100dvh)',
    width: '100%',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    background: '#070a13',
    paddingTop: 'env(safe-area-inset-top, 0px)',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    position: 'relative',
    overflowY: 'auto',
    overflowX: 'hidden'
  },
  authCard: {
    width: '100%',
    maxWidth: '410px',
    padding: '38px 32px',
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    zIndex: 10,
    background: 'rgba(17, 21, 32, 0.65)',
    backdropFilter: 'blur(30px)',
    WebkitBackdropFilter: 'blur(30px)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-lg)'
  },
  logoContainer: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    width: '60px',
    height: '60px',
    borderRadius: '16px',
    background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.25) 0%, rgba(59, 130, 246, 0.45) 100%)',
    border: '1px solid rgba(99, 102, 241, 0.35)',
    margin: '0 auto 20px auto',
    position: 'relative',
    boxShadow: '0 8px 25px rgba(99, 102, 241, 0.35)'
  },
  logoGlow: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: 'inherit',
    background: 'inherit',
    filter: 'blur(10px)',
    opacity: 0.8,
    zIndex: 1
  },
  title: {
    fontSize: '1.6rem',
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: '8px',
    color: 'var(--text-primary)',
    letterSpacing: '-0.5px'
  },
  subtitle: {
    fontSize: '0.84rem',
    color: 'var(--text-secondary)',
    textAlign: 'center',
    marginBottom: '24px',
    lineHeight: '1.45'
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '15px'
  },
  inputGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px'
  },
  labelRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px'
  },
  label: {
    fontSize: '0.78rem',
    fontWeight: '600',
    color: 'var(--text-secondary)',
    letterSpacing: '0.2px',
    paddingLeft: '2px'
  },
  forgotLinkBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--primary)',
    fontSize: '0.77rem',
    fontWeight: '600',
    cursor: 'pointer',
    padding: '0 2px'
  },
  input: {
    padding: '12px 16px',
    borderRadius: 'var(--radius-sm)',
    background: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-primary)',
    fontSize: '0.92rem',
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box'
  },
  otpInput: {
    padding: '13px 16px',
    borderRadius: 'var(--radius-sm)',
    background: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-primary)',
    fontSize: '1.25rem',
    fontWeight: '700',
    letterSpacing: '0.45em',
    textAlign: 'center',
    fontVariantNumeric: 'tabular-nums',
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box'
  },
  submitBtn: {
    padding: '13px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--primary-gradient)',
    color: '#ffffff',
    border: 'none',
    fontSize: '0.92rem',
    fontWeight: '600',
    cursor: 'pointer',
    marginTop: '8px',
    boxShadow: '0 6px 20px rgba(99, 102, 241, 0.35)'
  },
  backToLoginBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    fontSize: '0.82rem',
    fontWeight: '500',
    cursor: 'pointer',
    padding: '6px',
    marginTop: '2px'
  },
  resendBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    background: 'none',
    border: 'none',
    color: 'var(--primary)',
    fontSize: '0.76rem',
    fontWeight: '600',
    fontVariantNumeric: 'tabular-nums',
    padding: '0 2px'
  },
  successInfoBox: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '10px',
    background: 'rgba(16, 185, 129, 0.12)',
    border: '1px solid rgba(16, 185, 129, 0.28)',
    color: '#d1fae5',
    padding: '11px 13px',
    borderRadius: 'var(--radius-sm)',
    fontSize: '0.8rem',
    lineHeight: '1.42'
  },
  errorAlert: {
    background: 'rgba(244, 63, 94, 0.15)',
    border: '1px solid rgba(244, 63, 94, 0.25)',
    color: '#fb7185',
    padding: '11px 14px',
    borderRadius: 'var(--radius-sm)',
    fontSize: '0.82rem',
    marginBottom: '16px',
    textAlign: 'center',
    lineHeight: '1.4'
  },
  switchAuth: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '8px',
    marginTop: '22px',
    fontSize: '0.82rem',
    color: 'var(--text-secondary)'
  },
  switchBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--primary)',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '0.82rem'
  },
  eyeBtn: {
    position: 'absolute',
    right: '12px',
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '4px',
    zIndex: 2
  }
};
