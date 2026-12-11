import React, { useState, useEffect, useRef } from 'react';
import { FiX, FiCamera, FiEye, FiEyeOff, FiUser, FiLock, FiBell, FiShield } from 'react-icons/fi';
import Avatar from './Avatar';

export default function ProfileView({
  user,
  token,
  onClose,
  onProfileUpdate,
  pushStatus,
  pushDiagnostic,
  onEnablePush,
  onTestPush,
  mobileActiveView,
  currentSocketId,
  onOpenAdmin
}) {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const avatarFileInputRef = useRef(null);

  // Đồng bộ lại state khi prop user thay đổi (đặc biệt khi SWR load xong bản mới nhất từ server)
  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName || '');
      setPhone(user.phone || '');
      setAvatarUrl(user.avatarUrl || '');
    }
  }, [user]);

  // Password states
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  // Tự động tắt thông báo toast sau 3 giây
  useEffect(() => {
    if (success || error) {
      const timer = setTimeout(() => {
        setSuccess('');
        setError('');
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [success, error]);

  // Active section for desktop dashboard layout: 'info', 'security', 'notifications'
  const [activeSection, setActiveSection] = useState('info');
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 768
  );

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const getPermissionText = (status) => {
    switch (status) {
      case 'granted': return 'Đã bật thông báo';
      case 'local-only': return 'Đã bật chuông & thông báo trực tiếp';
      case 'prompt': return 'Chưa kích hoạt';
      case 'ios-browser': return 'Cần thêm vào Màn hình chính (iOS)';
      case 'ios-old': return 'Cần cập nhật iOS 16.4+';
      case 'in-app-browser': return 'Đang mở trong Zalo/Messenger (Cần mở bằng Chrome)';
      case 'android-browser': return 'Cần mở bằng Google Chrome / Edge';
      case 'denied': return 'Bị chặn bởi trình duyệt';
      case 'unsupported': return 'Trình duyệt không hỗ trợ';
      case 'insecure': return 'Không bảo mật (Cần HTTPS)';
      case 'checking': return 'Đang kiểm tra...';
      default: return 'Không xác định';
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'granted':
      case 'local-only': return '#10b981';
      case 'prompt':
      case 'ios-browser':
      case 'in-app-browser':
      case 'android-browser': return '#f59e0b';
      case 'ios-old':
      case 'denied': return '#ef4444';
      case 'unsupported':
      case 'insecure': return '#ef4444';
      default: return 'var(--text-secondary)';
    }
  };

  const shouldShowButton = (status) => {
    return (
      status === 'prompt' ||
      status === 'granted' ||
      status === 'local-only' ||
      status === 'ios-browser' ||
      status === 'in-app-browser' ||
      status === 'android-browser' ||
      status === 'denied'
    );
  };

  const getHelpText = (status) => {
    switch (status) {
      case 'insecure':
        return '⚠️ Tính năng thông báo đẩy yêu cầu kết nối HTTPS bảo mật. Vui lòng thiết lập SSL/HTTPS cho tên miền của bạn để kích hoạt.';
      case 'ios-browser':
        return '📲 Trên iPhone/iPad: Nhấn nút Chia sẻ (Share ⬆️) ở thanh công cụ Safari -> Chọn "Thêm vào MH chính" (Add to Home Screen) -> Mở ứng dụng ChatTikovia từ màn hình chính rồi bấm "Bật thông báo".';
      case 'ios-old':
        return '⚠️ Máy iPhone này đang ở phiên bản thấp hơn iOS 16.4. Vui lòng vào Cài đặt -> Cài đặt chung -> Cập nhật phần mềm để nhận thông báo đẩy.';
      case 'in-app-browser':
        return '📲 Bạn đang mở link bên trong Zalo/Messenger nên bị chặn thông báo. Hãy bấm nút "Mở bằng Chrome" bên trên (hoặc dấu 3 chấm góc trên -> Mở bằng trình duyệt) rồi lưu ra màn hình chính.';
      case 'android-browser':
        return '📲 Điện thoại của bạn rất tốt nhưng trình duyệt mặc định của hãng (như Mi Browser trên Xiaomi/Redmi) không hỗ trợ thông báo Web. Hãy bấm "Mở bằng Chrome" (hoặc tải Google Chrome / Microsoft Edge) rồi chọn "Thêm vào màn hình chính" từ Chrome là bật được ngay!';
      case 'local-only':
        return '✅ Đã bật chuông & thông báo trực tiếp! (Lưu ý trên máy Xiaomi/Redmi nội địa: nếu muốn nhận thông báo cả khi vuốt đóng hẳn Chrome, hãy bật "Dịch vụ Google cơ bản" trong Cài đặt -> Cài đặt bổ sung -> Tài khoản & đồng bộ, và đặt Pin của Chrome thành "Không hạn chế").';
      case 'unsupported':
        return '⚠️ Trình duyệt hiện tại không hỗ trợ thông báo Web. Vui lòng mở địa chỉ chat.bonix.site bằng Google Chrome, Microsoft Edge (Android/PC) hoặc Safari (iPhone).';
      case 'denied':
        return '❌ Quyền thông báo đang bị từ chối. Hãy vào Cài đặt điện thoại -> Thông báo -> ChatTikovia (hoặc Chrome) để bật lại "Cho phép thông báo" và "Âm thanh".';
      case 'granted':
        return '✅ Thiết bị này đã đăng ký nhận thông báo đẩy thành công. Bạn sẽ nhận được chuông/rung khi có tin nhắn, công việc, nhắc hẹn và cuộc gọi mới kể cả khi đóng ứng dụng.';
      case 'prompt':
      default:
        return '💡 Bật thông báo đẩy để nhận tin nhắn mới, công việc KiotViet và cuộc gọi đến ngay tức thì khi ứng dụng đang đóng hoặc chạy nền.';
    }
  };

  const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api') + '/auth/profile';
  const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').endsWith('/api')
    ? (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').slice(0, -4)
    : (import.meta.env.VITE_API_URL || 'http://localhost:5000/api');

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    const payload = {
      displayName,
      phone,
      avatarUrl
    };

    const isChangingPassword = Boolean(password && newPassword);
    if (isChangingPassword) {
      if (newPassword.length < 8) {
        setError('Mật khẩu mới phải có ít nhất 8 ký tự');
        setLoading(false);
        return;
      }
      payload.password = password;
      payload.newPassword = newPassword;
      payload.currentSocketId = currentSocketId || null;
      // Gửi kèm thiết bị hiện tại để máy chủ giữ lại thông báo đẩy của máy này, gỡ các máy khác
      try {
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          const reg = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((resolve) => setTimeout(() => resolve(null), 1500))
          ]);
          const sub = reg ? await reg.pushManager.getSubscription() : null;
          if (sub?.endpoint) payload.currentEndpoint = sub.endpoint;
        }
      } catch (e) { }
    }

    try {
      const res = await fetch(API_URL, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Lỗi cập nhật trang cá nhân');
      }

      localStorage.setItem('chat_user', JSON.stringify(data.user));
      if (data.token) {
        // Đổi mật khẩu thành công: máy chủ cấp token mới cho thiết bị này, các thiết bị khác bị đăng xuất
        localStorage.setItem('chat_token', data.token);
      }
      onProfileUpdate(data.user, data.token || null);
      setSuccess(data.token ? 'Đổi mật khẩu thành công! Các thiết bị khác đã được đăng xuất.' : 'Cập nhật thông tin trang cá nhân thành công!');

      setPassword('');
      setNewPassword('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRandomAvatar = () => {
    const randomSeed = Math.random().toString(36).substring(7);
    const newAvatar = `https://api.dicebear.com/7.x/adventurer/svg?seed=${randomSeed}`;
    setAvatarUrl(newAvatar);
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      setLoading(true);
      setError('');
      setSuccess('Đang tải ảnh lên ổ cứng máy chủ...');

      const res = await fetch(`${BASE_URL}/api/chat/upload?type=avatar`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!res.ok) throw new Error('Không thể tải ảnh lên server');

      const data = await res.json();
      const fullUrl = data.url;
      setAvatarUrl(fullUrl);
      setError('');
      setSuccess('Tải ảnh đại diện lên thành công! Đang tự động lưu...');

      const saveRes = await fetch(API_URL, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          displayName,
          phone,
          avatarUrl: fullUrl
        })
      });

      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        throw new Error(saveData.error || 'Lỗi cập nhật ảnh đại diện mới');
      }

      localStorage.setItem('chat_user', JSON.stringify(saveData.user));
      onProfileUpdate(saveData.user);
      setError('');
      setSuccess('Cập nhật ảnh đại diện thành công!');
    } catch (err) {
      setError(err.message || 'Lỗi khi upload và lưu ảnh đại diện');
      setSuccess('');
    } finally {
      setLoading(false);
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  return (
    <div style={styles.container} className="anim-fade scroll-optimized">
      <div className="bg-blob blob-1"></div>
      <div className="bg-blob blob-2"></div>

      {(error || success) && (
        <div style={styles.toastContainer} className="anim-scale-in">
          <div style={error ? styles.errorToast : styles.successToast}>
            <span>{error || success}</span>
          </div>
        </div>
      )}

      <div className="profile-header-bar glass">
        <h3 className="profile-header-title">Trang cá nhân của bạn</h3>
        <button onClick={onClose} className="profile-close-btn btn-interactive" title="Đóng">
          <FiX size={20} />
        </button>
      </div>

      <div className="profile-dashboard-wrapper">
        <div className="glass-card profile-left-card">
          <div style={styles.avatarEditContainer}>
            <div style={styles.avatarBorderGlow}>
              <Avatar url={avatarUrl} name={displayName || user?.displayName || user?.username || ''} size={110} />
            </div>
            <div style={styles.avatarButtons}>
              <button type="button" onClick={handleRandomAvatar} style={styles.avatarActionBtn} className="btn-interactive" title="Tạo avatar ngẫu nhiên">
                <FiCamera size={14} />
                <span>Ngẫu nhiên</span>
              </button>
              <button type="button" onClick={() => avatarFileInputRef.current?.click()} style={styles.avatarActionBtn} className="btn-interactive" title="Tải ảnh lên">
                <span>📤</span>
                <span>Tải ảnh</span>
              </button>
            </div>
            <input
              type="file"
              ref={avatarFileInputRef}
              onChange={handleAvatarUpload}
              accept="image/*"
              style={{ display: 'none' }}
            />
          </div>

          <div style={styles.userMeta}>
            <h2 style={styles.metaName}>{displayName || user?.displayName || ''}</h2>
            <span style={styles.metaUsername}>@{user?.username || ''}</span>
            <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>Bản cập nhật: v2.0.0 (Local SSD)</span>
            {phone && <span style={styles.metaPhone}>📞 {phone}</span>}
          </div>

          <div className="profile-desktop-tabs">
            <button
              type="button"
              onClick={() => setActiveSection('info')}
              style={{ ...styles.desktopTabBtn, ...(activeSection === 'info' ? styles.desktopTabBtnActive : {}) }}
              className="btn-interactive"
            >
              <FiUser size={18} />
              <span>Thông tin tài khoản</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('security')}
              style={{ ...styles.desktopTabBtn, ...(activeSection === 'security' ? styles.desktopTabBtnActive : {}) }}
              className="btn-interactive"
            >
              <FiLock size={18} />
              <span>Đổi mật khẩu</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('notifications')}
              style={{ ...styles.desktopTabBtn, ...(activeSection === 'notifications' ? styles.desktopTabBtnActive : {}) }}
              className="btn-interactive"
            >
              <FiBell size={18} />
              <span>Thông báo điện thoại</span>
            </button>
          </div>
          {user?.username === 'BossGk' && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              style={{
                marginTop: '14px',
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '10px 14px',
                borderRadius: '12px',
                border: '1px solid rgba(245, 158, 11, 0.36)',
                background: 'rgba(245, 158, 11, 0.14)',
                color: '#fcd34d',
                fontSize: '0.83rem',
                fontWeight: '700',
                cursor: 'pointer'
              }}
              className="btn-interactive"
            >
              <FiShield size={16} />
              <span>Quản trị tài khoản (Admin)</span>
            </button>
          )}
        </div>

        <div className="profile-right-content">
          <form onSubmit={handleSave} style={styles.formContainer}>
            {(activeSection === 'info' || isMobileViewport) && (
              <div style={styles.sectionCard} className="glass-card">
                <div style={styles.sectionHeader}>
                  <FiUser size={20} style={{ color: 'var(--primary)' }} />
                  <h3>Thông tin tài khoản</h3>
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Tên tài khoản (Không thể sửa)</label>
                    <input type="text" value={user?.username || ''} disabled className="input-premium" style={styles.disabledInput} />
                  </div>

                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Tên hiển thị</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Nhập tên hiển thị..."
                      className="input-premium"
                      style={styles.input}
                    />
                  </div>

                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Số điện thoại liên hệ</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Nhập số điện thoại..."
                      className="input-premium"
                      style={styles.input}
                    />
                  </div>

                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Đường dẫn ảnh đại diện (Avatar URL)</label>
                    <input
                      type="text"
                      value={avatarUrl}
                      onChange={(e) => setAvatarUrl(e.target.value)}
                      placeholder="/api/uploads/avatars/..."
                      className="input-premium"
                      style={styles.input}
                    />
                  </div>
                </div>
              </div>
            )}

            {(activeSection === 'security' || isMobileViewport) && (
              <div style={styles.sectionCard} className="glass-card">
                <div style={styles.sectionHeader}>
                  <FiLock size={20} style={{ color: 'var(--primary)' }} />
                  <h3>Bảo mật & Thay đổi mật khẩu</h3>
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Mật khẩu hiện tại</label>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        type={showOldPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Nhập mật khẩu cũ..."
                        className="input-premium"
                        style={{ ...styles.input, width: '100%', paddingRight: '44px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowOldPassword(!showOldPassword)}
                        style={styles.eyeBtn}
                        className="btn-interactive"
                      >
                        {showOldPassword ? <FiEyeOff size={16} /> : <FiEye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Mật khẩu mới</label>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Nhập mật khẩu mới (tối thiểu 8 ký tự)..."
                        className="input-premium"
                        style={{ ...styles.input, width: '100%', paddingRight: '44px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        style={styles.eyeBtn}
                        className="btn-interactive"
                      >
                        {showNewPassword ? <FiEyeOff size={16} /> : <FiEye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(activeSection === 'notifications' || isMobileViewport) && (
              <div style={styles.sectionCard} className="glass-card">
                <div style={styles.sectionHeader}>
                  <FiBell size={20} style={{ color: 'var(--primary)' }} />
                  <h3>Cấu hình nhận thông báo điện thoại</h3>
                </div>

                <div style={styles.notificationWrapper}>
                  <div style={{ ...styles.notificationStatusRow, flexWrap: 'wrap', gap: '10px' }}>
                    <span style={styles.statusLabel}>
                      Trạng thái hiện tại: <strong style={{ color: getStatusColor(pushStatus) }}>{getPermissionText(pushStatus)}</strong>
                    </span>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {shouldShowButton(pushStatus) && (
                        <button
                          type="button"
                          onClick={onEnablePush}
                          style={styles.enablePushBtn}
                          className="btn-interactive"
                        >
                          {pushStatus === 'granted' || pushStatus === 'local-only'
                            ? 'Đồng bộ lại'
                            : pushStatus === 'in-app-browser' || pushStatus === 'android-browser'
                              ? '🚀 Mở bằng Chrome'
                              : 'Bật thông báo'}
                        </button>
                      )}
                      {(pushStatus === 'granted' || pushStatus === 'local-only') && onTestPush && (
                        <button
                          type="button"
                          onClick={onTestPush}
                          style={{
                            ...styles.enablePushBtn,
                            background: 'rgba(16, 185, 129, 0.15)',
                            color: '#10b981',
                            border: '1px solid rgba(16, 185, 129, 0.35)'
                          }}
                          className="btn-interactive"
                        >
                          🔔 Gửi thông báo thử
                        </button>
                      )}
                    </div>
                  </div>
                  <p style={styles.notificationHelpText}>
                    {getHelpText(pushStatus)}
                  </p>
                  {pushDiagnostic && pushStatus !== 'granted' && (
                    <p style={{ ...styles.notificationHelpText, fontSize: '0.7rem', opacity: 0.75, marginTop: '4px' }}>
                      Chẩn đoán thiết bị: {pushDiagnostic}
                    </p>
                  )}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      marginTop: '10px',
                      paddingTop: '10px',
                      borderTop: '1px dashed var(--border-color)'
                    }}
                  >
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      Phiên bản ứng dụng: <strong style={{ color: 'var(--text-primary)' }}>v3.8.2</strong>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          if ('serviceWorker' in navigator) {
                            const regs = await navigator.serviceWorker.getRegistrations();
                            await Promise.all(regs.map((r) => r.update().catch(() => { })));
                          }
                          if ('caches' in window) {
                            const keys = await caches.keys();
                            await Promise.all(
                              keys
                                .filter((k) => k.startsWith('workbox-precache'))
                                .map((k) => caches.delete(k).catch(() => { }))
                            );
                          }
                        } catch (e) { }
                        window.location.replace(`/?v=${Date.now()}`);
                      }}
                      style={{
                        padding: '6px 12px',
                        fontSize: '0.74rem',
                        fontWeight: '600',
                        borderRadius: '10px',
                        border: '1px solid var(--border-color)',
                        background: 'rgba(255,255,255,0.05)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer'
                      }}
                      className="btn-interactive"
                    >
                      🔄 Cập nhật bản mới nhất
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div style={styles.actionButtons}>
              <button type="submit" disabled={loading} style={styles.submitBtn} className="btn-interactive">
                {loading ? 'Đang cập nhật...' : 'Lưu tất cả thay đổi'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 90,
    backgroundColor: 'var(--bg-primary)',
    paddingTop: 'env(safe-area-inset-top, 0px)',
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'auto',
    overflowAnchor: 'none',
    WebkitOverflowScrolling: 'touch',
    willChange: 'transform'
  },
  toastContainer: {
    position: 'fixed',
    top: 'calc(12px + env(safe-area-inset-top, 0px))',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 9999,
    width: '90%',
    maxWidth: '400px',
    display: 'flex',
    justifyContent: 'center'
  },
  errorToast: {
    padding: '12px 20px',
    backgroundColor: '#ef4444',
    color: '#ffffff',
    borderRadius: '16px',
    fontSize: '0.88rem',
    fontWeight: '600',
    boxShadow: '0 10px 25px rgba(239, 68, 68, 0.3)',
    textAlign: 'center',
    width: '100%'
  },
  successToast: {
    padding: '12px 20px',
    backgroundColor: '#10b981',
    color: '#ffffff',
    borderRadius: '16px',
    fontSize: '0.88rem',
    fontWeight: '600',
    boxShadow: '0 10px 25px rgba(16, 185, 129, 0.3)',
    textAlign: 'center',
    width: '100%'
  },
  avatarEditContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '16px',
    marginBottom: '24px'
  },
  avatarBorderGlow: {
    position: 'relative',
    borderRadius: '50%',
    padding: '4px',
    background: 'var(--primary-gradient)',
    boxShadow: '0 0 24px var(--border-glow)'
  },
  avatarButtons: {
    display: 'flex',
    gap: '8px'
  },
  avatarActionBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    fontSize: '0.75rem',
    fontWeight: '600',
    color: 'var(--text-primary)',
    background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid var(--border-color)',
    borderRadius: '12px',
    cursor: 'pointer'
  },
  userMeta: {
    textAlign: 'center',
    marginBottom: '30px'
  },
  metaName: {
    fontSize: '1.3rem',
    fontWeight: '700',
    color: 'var(--text-primary)',
    marginBottom: '4px'
  },
  metaUsername: {
    fontSize: '0.85rem',
    color: 'var(--primary)',
    fontWeight: '600',
    display: 'block',
    marginBottom: '6px'
  },
  metaPhone: {
    fontSize: '0.8rem',
    color: 'var(--text-secondary)'
  },
  desktopTabBtn: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px 16px',
    background: 'none',
    border: '1px solid transparent',
    color: 'var(--text-secondary)',
    borderRadius: 'var(--radius-sm)',
    fontSize: '0.88rem',
    fontWeight: '600',
    textAlign: 'left',
    cursor: 'pointer',
    transition: 'all 0.2s var(--transition-spring)'
  },
  desktopTabBtnActive: {
    background: 'rgba(99, 102, 241, 0.08)',
    borderColor: 'rgba(99, 102, 241, 0.15)',
    color: 'var(--primary)'
  },
  formContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '24px'
  },
  sectionCard: {
    padding: '28px',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px'
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    borderBottom: '1px solid var(--border-color)',
    paddingBottom: '12px'
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '20px'
  },
  inputGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px'
  },
  label: {
    fontSize: '0.8rem',
    fontWeight: '600',
    color: 'var(--text-secondary)'
  },
  input: {
    padding: '10px 12px',
    fontSize: '0.88rem'
  },
  disabledInput: {
    padding: '10px 12px',
    fontSize: '0.88rem',
    opacity: 0.5,
    cursor: 'not-allowed'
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
    padding: '4px'
  },
  notificationWrapper: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px'
  },
  notificationStatusRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  statusLabel: {
    fontSize: '0.85rem',
    color: 'var(--text-secondary)'
  },
  enablePushBtn: {
    padding: '8px 16px',
    fontSize: '0.78rem',
    fontWeight: '600',
    color: '#ffffff',
    background: 'var(--primary-gradient)',
    border: 'none',
    borderRadius: '12px',
    cursor: 'pointer'
  },
  notificationHelpText: {
    fontSize: '0.78rem',
    color: 'var(--text-muted)',
    lineHeight: '1.3rem',
    margin: 0
  },
  actionButtons: {
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: '10px'
  },
  submitBtn: {
    padding: '12px 24px',
    fontSize: '0.9rem',
    fontWeight: '600',
    color: '#ffffff',
    background: 'var(--primary-gradient)',
    border: 'none',
    borderRadius: '14px',
    cursor: 'pointer',
    boxShadow: '0 8px 24px rgba(99, 102, 241, 0.25)'
  }
};
