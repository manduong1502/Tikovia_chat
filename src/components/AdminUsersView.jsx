import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FiAlertTriangle,
  FiChevronLeft,
  FiClock,
  FiPhone,
  FiRefreshCw,
  FiSearch,
  FiShield,
  FiTrash2,
  FiX
} from 'react-icons/fi';
import Avatar from './Avatar';

const SUPER_ADMIN_USERNAME = 'BossGk';

const ADMIN_DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : ADMIN_DATE_FORMATTER.format(d);
}

function normalizeVi(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export default function AdminUsersView({
  user,
  token,
  onlineUsers = [],
  onClose,
  onAccountDeleted,
  className = ''
}) {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'online' | 'recent' | 'dup_phone'
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'name' | 'online'
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  const isSuperAdmin = user?.username === SUPER_ADMIN_USERNAME;

  const fetchAccounts = useCallback(async () => {
    if (!token || !isSuperAdmin) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/auth/admin/users`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tải danh sách tài khoản');
      }
      setAccounts(Array.isArray(data.users) ? data.users : []);
    } catch (err) {
      setError(err.message || 'Lỗi kết nối máy chủ');
    } finally {
      setLoading(false);
    }
  }, [API_URL, token, isSuperAdmin]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const onlineSet = useMemo(() => new Set(onlineUsers), [onlineUsers]);

  // Thống kê các số điện thoại đang bị dùng trùng bởi >= 2 tài khoản
  const phoneCountMap = useMemo(() => {
    const map = new Map();
    accounts.forEach((acc) => {
      const p = String(acc.phone || '').trim();
      if (p) map.set(p, (map.get(p) || 0) + 1);
    });
    return map;
  }, [accounts]);

  const nowMs = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const twoDaysMs = 48 * 60 * 60 * 1000;

  const stats = useMemo(() => {
    let online = 0;
    let recent = 0;
    let dupPhone = 0;
    accounts.forEach((acc) => {
      const isOnline = onlineSet.has(acc.id) || acc.status === 'online';
      if (isOnline) online += 1;
      if (acc.createdAt && nowMs - new Date(acc.createdAt).getTime() <= sevenDaysMs) {
        recent += 1;
      }
      const p = String(acc.phone || '').trim();
      if (p && (phoneCountMap.get(p) || 0) > 1) {
        dupPhone += 1;
      }
    });
    return {
      total: accounts.length,
      online,
      recent,
      dupPhone
    };
  }, [accounts, onlineSet, phoneCountMap, nowMs, sevenDaysMs]);

  const visibleAccounts = useMemo(() => {
    const kw = normalizeVi(searchTerm.trim());
    const filtered = accounts.filter((acc) => {
      const isOnline = onlineSet.has(acc.id) || acc.status === 'online';
      const p = String(acc.phone || '').trim();
      const isDup = Boolean(p && (phoneCountMap.get(p) || 0) > 1);
      const isRecent = Boolean(
        acc.createdAt && nowMs - new Date(acc.createdAt).getTime() <= sevenDaysMs
      );

      if (activeFilter === 'online' && !isOnline) return false;
      if (activeFilter === 'recent' && !isRecent) return false;
      if (activeFilter === 'dup_phone' && !isDup) return false;

      if (!kw) return true;
      return (
        normalizeVi(acc.displayName).includes(kw) ||
        normalizeVi(acc.username).includes(kw) ||
        normalizeVi(p).includes(kw)
      );
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'name') {
        return String(a.displayName || '').localeCompare(String(b.displayName || ''), 'vi');
      }
      if (sortBy === 'online') {
        const oa = onlineSet.has(a.id) || a.status === 'online' ? 1 : 0;
        const ob = onlineSet.has(b.id) || b.status === 'online' ? 1 : 0;
        if (ob !== oa) return ob - oa;
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }, [accounts, searchTerm, activeFilter, sortBy, onlineSet, phoneCountMap, nowMs, sevenDaysMs]);

  const handleConfirmDelete = async () => {
    if (!confirmTarget || deletingId) return;
    setDeletingId(confirmTarget.id);
    setError('');
    try {
      const res = await fetch(`${API_URL}/auth/admin/users/${confirmTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Không thể xóa tài khoản này');
      }
      const deletedId = confirmTarget.id;
      setAccounts((prev) => prev.filter((item) => item.id !== deletedId));
      setConfirmTarget(null);
      if (onAccountDeleted) onAccountDeleted(deletedId);
    } catch (err) {
      setError(err.message || 'Lỗi khi xóa tài khoản');
    } finally {
      setDeletingId(null);
    }
  };

  if (!isSuperAdmin) return null;

  return (
    <div style={styles.container} className={`anim-fade ${className}`}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <button
            type="button"
            onClick={onClose}
            style={styles.backBtn}
            className="mobile-back-btn btn-interactive"
            title="Quay lại"
          >
            <FiChevronLeft size={22} />
          </button>
          <div style={styles.shieldBadge}>
            <FiShield size={19} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={styles.headerTitle}>Quản trị tài khoản hệ thống</h2>
            <p style={styles.headerSub}>
              Kiểm soát thành viên nội bộ & gỡ bỏ tài khoản lạ đăng ký trái phép
            </p>
          </div>
        </div>

        <div style={styles.headerActions}>
          <button
            type="button"
            onClick={fetchAccounts}
            disabled={loading}
            style={styles.refreshBtn}
            className="btn-interactive"
            title="Làm mới danh sách"
          >
            <FiRefreshCw size={15} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            style={styles.closeBtn}
            className="desktop-only btn-interactive"
            title="Đóng bảng quản trị"
          >
            <FiX size={18} />
          </button>
        </div>
      </div>

      {/* Bộ lọc nhanh & Tìm kiếm */}
      <div style={styles.controlsBar}>
        <div style={styles.filterPillsRow}>
          {[
            { id: 'all', label: `Tất cả (${stats.total})` },
            { id: 'online', label: `Trực tuyến (${stats.online})` },
            { id: 'recent', label: `Mới 7 ngày (${stats.recent})` },
            ...(stats.dupPhone > 0
              ? [{ id: 'dup_phone', label: `Trùng SĐT (${stats.dupPhone})`, warn: true }]
              : [])
          ].map((pill) => {
            const active = activeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setActiveFilter(pill.id)}
                style={{
                  ...styles.filterPill,
                  ...(active
                    ? styles.filterPillActive
                    : pill.warn
                      ? styles.filterPillWarn
                      : {})
                }}
                className="btn-interactive"
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div style={styles.searchAndSortRow}>
          <div style={styles.searchBox}>
            <FiSearch size={15} style={styles.searchIcon} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm tên hiển thị, @username hoặc số điện thoại..."
              className="input-premium"
              style={styles.searchInput}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                style={styles.clearSearchBtn}
                title="Xóa từ khóa"
              >
                <FiX size={14} />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="input-premium"
            style={styles.sortSelect}
            title="Sắp xếp danh sách"
          >
            <option value="newest">Mới đăng ký trước</option>
            <option value="online">Đang trực tuyến trước</option>
            <option value="name">Tên hiển thị A → Z</option>
          </select>
        </div>
      </div>

      {error && (
        <div style={styles.errorBanner}>
          <FiAlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Danh sách tài khoản */}
      <div style={styles.listWrapper} className="scroll-optimized mobile-list-padding">
        {loading ? (
          <div style={styles.emptyBox}>
            <span className="typing-dot"></span>
            <span className="typing-dot"></span>
            <span className="typing-dot"></span>
            <p style={{ marginTop: '10px' }}>Đang tải danh sách tài khoản hệ thống...</p>
          </div>
        ) : visibleAccounts.length === 0 ? (
          <div style={styles.emptyBox}>
            <p>Không tìm thấy tài khoản nào khớp với bộ lọc hiện tại.</p>
          </div>
        ) : (
          <div style={styles.rowsContainer}>
            {visibleAccounts.map((acc, index) => {
              const isAdminSelf = acc.username === SUPER_ADMIN_USERNAME || acc.id === user?.id;
              const isOnline = onlineSet.has(acc.id) || acc.status === 'online';
              const cleanPhone = String(acc.phone || '').trim();
              const isDuplicatePhone = Boolean(
                cleanPhone && (phoneCountMap.get(cleanPhone) || 0) > 1
              );
              const isBrandNew = Boolean(
                acc.createdAt && nowMs - new Date(acc.createdAt).getTime() <= twoDaysMs
              );

              return (
                <div key={acc.id} style={styles.accountRow} className="list-row-smooth">
                  <div style={styles.accountIdentity}>
                    <span style={styles.indexNum}>{index + 1}</span>
                    <Avatar
                      url={acc.avatarUrl}
                      name={acc.displayName || acc.username}
                      size={42}
                      isOnline={isOnline}
                    />
                    <div style={styles.nameCol}>
                      <div style={styles.displayNameRow}>
                        <span style={styles.displayName}>{acc.displayName}</span>
                        {isAdminSelf && <span style={styles.adminBadge}>Quản trị viên</span>}
                        {!isAdminSelf && isBrandNew && (
                          <span style={styles.newBadge}>Mới tạo</span>
                        )}
                      </div>
                      <span style={styles.usernameText}>@{acc.username}</span>
                    </div>
                  </div>

                  <div style={styles.metaCol}>
                    <div style={styles.metaLine}>
                      <FiPhone size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                      <span
                        style={{
                          color: cleanPhone ? 'var(--text-primary)' : 'var(--text-muted)',
                          fontVariantNumeric: 'tabular-nums'
                        }}
                      >
                        {cleanPhone || 'Chưa có SĐT'}
                      </span>
                      {isDuplicatePhone && <span style={styles.dupBadge}>Trùng SĐT</span>}
                    </div>
                    <div style={styles.metaLine}>
                      <FiClock size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                        Tạo: {formatDateTime(acc.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div style={styles.actionCol}>
                    <span
                      style={{
                        ...styles.statusPill,
                        ...(isOnline ? styles.statusOnline : styles.statusOffline)
                      }}
                    >
                      <span
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          background: isOnline ? '#10b981' : '#64748b'
                        }}
                      />
                      {isOnline ? 'Trực tuyến' : 'Ngoại tuyến'}
                    </span>

                    {isAdminSelf ? (
                      <span style={styles.protectedHint}>Đang đăng nhập</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmTarget(acc)}
                        style={styles.deleteBtn}
                        className="btn-interactive"
                        title={`Xóa tài khoản @${acc.username}`}
                      >
                        <FiTrash2 size={14} />
                        <span>Xóa</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hộp thoại xác nhận xóa tài khoản an toàn */}
      {confirmTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={styles.modalOverlay}
            onClick={() => !deletingId && setConfirmTarget(null)}
            className="anim-fade"
          >
            <div
              style={styles.modalCard}
              onClick={(e) => e.stopPropagation()}
              className="anim-scale-in"
            >
              <div style={styles.modalHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={styles.modalDangerIcon}>
                    <FiTrash2 size={17} />
                  </div>
                  <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-primary)' }}>
                    Xóa vĩnh viễn tài khoản?
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={() => setConfirmTarget(null)}
                  style={styles.modalCloseBtn}
                  className="btn-interactive"
                >
                  <FiX size={18} />
                </button>
              </div>

              <div style={styles.targetPreviewBox}>
                <Avatar
                  url={confirmTarget.avatarUrl}
                  name={confirmTarget.displayName || confirmTarget.username}
                  size={42}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                    {confirmTarget.displayName}
                  </div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    @{confirmTarget.username} • {confirmTarget.phone || 'Chưa có SĐT'}
                  </div>
                  <div
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                      marginTop: '2px',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    Đăng ký lúc: {formatDateTime(confirmTarget.createdAt)}
                  </div>
                </div>
              </div>

              <p style={styles.modalBodyText}>
                Tài khoản này sẽ bị <strong>đăng xuất ngay lập tức</strong> trên mọi thiết bị, xóa khỏi hệ thống và dọn sạch các cuộc trò chuyện cá nhân 1-1 liên quan. Thao tác này không thể hoàn tác.
              </p>

              <div style={styles.modalActions}>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={() => setConfirmTarget(null)}
                  style={styles.cancelModalBtn}
                  className="btn-interactive"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={handleConfirmDelete}
                  style={{
                    ...styles.confirmDeleteBtn,
                    opacity: deletingId ? 0.65 : 1,
                    cursor: deletingId ? 'not-allowed' : 'pointer'
                  }}
                  className="btn-interactive"
                >
                  {deletingId ? 'Đang xóa tài khoản...' : 'Xác nhận xóa vĩnh viễn'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const styles = {
  container: {
    flex: 1,
    height: '100%',
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    background: 'var(--bg-chat-gradient)',
    overflow: 'hidden'
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    padding: '16px 22px',
    borderBottom: '1px solid var(--border-color)',
    background: 'var(--bg-secondary)',
    flexShrink: 0
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    minWidth: 0
  },
  backBtn: {
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'none',
    border: 'none',
    color: 'var(--text-primary)',
    padding: '4px',
    cursor: 'pointer'
  },
  shieldBadge: {
    width: '40px',
    height: '40px',
    borderRadius: '12px',
    background: 'rgba(245, 158, 11, 0.14)',
    border: '1px solid rgba(245, 158, 11, 0.32)',
    color: '#fbbf24',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  headerTitle: {
    margin: 0,
    fontSize: '1.05rem',
    fontWeight: '700',
    color: 'var(--text-primary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  headerSub: {
    margin: '2px 0 0 0',
    fontSize: '0.76rem',
    color: 'var(--text-secondary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexShrink: 0
  },
  refreshBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '8px 13px',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    fontSize: '0.8rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  closeBtn: {
    width: '34px',
    height: '34px',
    borderRadius: '50%',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-surface)',
    color: 'var(--text-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer'
  },
  controlsBar: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    padding: '14px 22px',
    borderBottom: '1px solid var(--border-color)',
    flexShrink: 0
  },
  filterPillsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap'
  },
  filterPill: {
    padding: '6px 12px',
    borderRadius: '999px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-secondary)',
    color: 'var(--text-secondary)',
    fontSize: '0.77rem',
    fontWeight: '600',
    fontVariantNumeric: 'tabular-nums',
    cursor: 'pointer'
  },
  filterPillActive: {
    background: 'rgba(99, 102, 241, 0.2)',
    borderColor: 'rgba(99, 102, 241, 0.5)',
    color: '#c7d2fe'
  },
  filterPillWarn: {
    background: 'rgba(245, 158, 11, 0.1)',
    borderColor: 'rgba(245, 158, 11, 0.3)',
    color: '#fcd34d'
  },
  searchAndSortRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap'
  },
  searchBox: {
    position: 'relative',
    flex: '1 1 240px',
    display: 'flex',
    alignItems: 'center'
  },
  searchIcon: {
    position: 'absolute',
    left: '12px',
    color: 'var(--text-muted)',
    pointerEvents: 'none'
  },
  searchInput: {
    width: '100%',
    padding: '9px 32px 9px 35px',
    fontSize: '0.84rem'
  },
  clearSearchBtn: {
    position: 'absolute',
    right: '10px',
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
    padding: '2px'
  },
  sortSelect: {
    padding: '9px 12px',
    fontSize: '0.82rem',
    minWidth: '175px',
    cursor: 'pointer'
  },
  errorBanner: {
    margin: '12px 22px 0 22px',
    padding: '10px 14px',
    borderRadius: '10px',
    background: 'rgba(244, 63, 94, 0.14)',
    border: '1px solid rgba(244, 63, 94, 0.3)',
    color: '#fda4af',
    fontSize: '0.82rem',
    display: 'flex',
    alignItems: 'center',
    gap: '8px'
  },
  listWrapper: {
    flex: 1,
    overflowY: 'auto',
    padding: '14px 22px 28px 22px'
  },
  emptyBox: {
    padding: '48px 16px',
    textAlign: 'center',
    color: 'var(--text-secondary)',
    fontSize: '0.86rem'
  },
  rowsContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px'
  },
  accountRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '12px',
    padding: '12px 16px',
    borderRadius: '14px',
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)'
  },
  accountIdentity: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flex: '1 1 230px',
    minWidth: 0
  },
  indexNum: {
    width: '22px',
    fontSize: '0.75rem',
    fontWeight: '600',
    color: 'var(--text-muted)',
    fontVariantNumeric: 'tabular-nums',
    textAlign: 'right',
    flexShrink: 0
  },
  nameCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0
  },
  displayNameRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    flexWrap: 'wrap'
  },
  displayName: {
    fontSize: '0.9rem',
    fontWeight: '700',
    color: 'var(--text-primary)'
  },
  usernameText: {
    fontSize: '0.78rem',
    color: 'var(--text-secondary)'
  },
  adminBadge: {
    padding: '2px 8px',
    borderRadius: '999px',
    background: 'rgba(245, 158, 11, 0.16)',
    border: '1px solid rgba(245, 158, 11, 0.36)',
    color: '#fcd34d',
    fontSize: '0.68rem',
    fontWeight: '700'
  },
  newBadge: {
    padding: '2px 8px',
    borderRadius: '999px',
    background: 'rgba(59, 130, 246, 0.16)',
    border: '1px solid rgba(59, 130, 246, 0.36)',
    color: '#93c5fd',
    fontSize: '0.68rem',
    fontWeight: '700'
  },
  dupBadge: {
    padding: '1px 7px',
    borderRadius: '999px',
    background: 'rgba(245, 158, 11, 0.14)',
    border: '1px solid rgba(245, 158, 11, 0.3)',
    color: '#fcd34d',
    fontSize: '0.67rem',
    fontWeight: '600'
  },
  metaCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    flex: '1 1 210px',
    minWidth: 0
  },
  metaLine: {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    fontSize: '0.78rem',
    color: 'var(--text-secondary)'
  },
  actionCol: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: '10px',
    flex: '0 0 auto',
    marginLeft: 'auto'
  },
  statusPill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 10px',
    borderRadius: '999px',
    fontSize: '0.73rem',
    fontWeight: '600'
  },
  statusOnline: {
    background: 'rgba(16, 185, 129, 0.12)',
    border: '1px solid rgba(16, 185, 129, 0.28)',
    color: '#6ee7b7'
  },
  statusOffline: {
    background: 'rgba(148, 163, 184, 0.08)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-secondary)'
  },
  protectedHint: {
    fontSize: '0.74rem',
    fontWeight: '600',
    color: 'var(--text-muted)',
    padding: '6px 8px'
  },
  deleteBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '7px 12px',
    borderRadius: '9px',
    border: '1px solid rgba(244, 63, 94, 0.32)',
    background: 'rgba(244, 63, 94, 0.11)',
    color: '#fda4af',
    fontSize: '0.79rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 100000,
    background: 'rgba(6, 9, 16, 0.8)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px'
  },
  modalCard: {
    width: '100%',
    maxWidth: '405px',
    background: 'rgba(17, 21, 32, 0.97)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '18px',
    padding: '20px',
    boxShadow: '0 24px 56px rgba(0, 0, 0, 0.65)',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px'
  },
  modalHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px'
  },
  modalDangerIcon: {
    width: '36px',
    height: '36px',
    borderRadius: '10px',
    background: 'rgba(244, 63, 94, 0.14)',
    border: '1px solid rgba(244, 63, 94, 0.32)',
    color: '#fb7185',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  modalCloseBtn: {
    width: '30px',
    height: '30px',
    borderRadius: '50%',
    border: 'none',
    background: 'transparent',
    color: 'var(--text-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer'
  },
  targetPreviewBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '11px 13px',
    borderRadius: '12px',
    background: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid var(--border-color)'
  },
  modalBodyText: {
    margin: 0,
    fontSize: '0.82rem',
    lineHeight: '1.48',
    color: 'var(--text-secondary)'
  },
  modalActions: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: '8px',
    marginTop: '4px'
  },
  cancelModalBtn: {
    padding: '9px 15px',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'transparent',
    color: 'var(--text-secondary)',
    fontSize: '0.83rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  confirmDeleteBtn: {
    padding: '9px 16px',
    borderRadius: '10px',
    border: '1px solid rgba(244, 63, 94, 0.45)',
    background: 'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
    color: '#ffffff',
    fontSize: '0.83rem',
    fontWeight: '600',
    boxShadow: '0 6px 18px rgba(225, 29, 72, 0.28)'
  }
};
