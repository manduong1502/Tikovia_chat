import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FiLogOut, FiUsers, FiSearch, FiX, FiPlus, FiMessageSquare, FiCompass, FiBookOpen, FiUser, FiMaximize, FiSun, FiMoon, FiCheckSquare, FiMoreHorizontal, FiTrash2, FiShield, FiChevronDown, FiChevronRight, FiCheck } from 'react-icons/fi';
import { BsPinAngle, BsPinAngleFill } from 'react-icons/bs';
import Avatar from './Avatar';
import CategoryTagsModal, { CategoryTagIcon, DEFAULT_CATEGORY_TAGS } from './CategoryTagsModal';

// Dùng chung 1 bộ định dạng giờ duy nhất thay vì tạo mới Intl.DateTimeFormat trên mỗi dòng hội thoại
const SIDEBAR_TIME_FORMATTER = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' });
function formatSidebarTime(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  return Number.isNaN(d.getTime()) ? '' : SIDEBAR_TIME_FORMATTER.format(d);
}

function Sidebar({
  user,
  token,
  conversations,
  activeConversation,
  setActiveConversation,
  onlineUsers,
  onLogout,
  onRefreshConversations,
  onShowProfile,
  mobileActiveView,
  setMobileActiveView,
  className,
  theme,
  toggleTheme,
  pushStatus,
  onEnablePush,
  dismissedPushBanner,
  onDismissPushBanner,
  onShowTasks,
  pendingTasksCount,
  lastReadTimestamps,
  onTogglePinConversation,
  onDeleteConversation,
  categoryTags = DEFAULT_CATEGORY_TAGS,
  onSetConversationTag,
  onSaveCategoryTags,
  onShowAdmin,
  showAdmin = false
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [allCompanyUsers, setAllCompanyUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'group'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unread'
  const [selectedFilterTagIds, setSelectedFilterTagIds] = useState([]);
  const [filterPopoverPos, setFilterPopoverPos] = useState(null);
  const [showManageTagsModal, setShowManageTagsModal] = useState(false);
  const [uncontactedUsers, setUncontactedUsers] = useState([]);
  const [convMenu, setConvMenu] = useState(null); // { conv, x, y, showTagSubmenu, isCompact }

  const filterBtnRef = useRef(null);
  const filterPopoverRef = useRef(null);

  const safeCategoryTags = useMemo(
    () =>
      Array.isArray(categoryTags) && categoryTags.length > 0
        ? categoryTags
        : DEFAULT_CATEGORY_TAGS,
    [categoryTags]
  );

  const tagMap = useMemo(
    () => new Map(safeCategoryTags.map((t) => [t.id, t])),
    [safeCategoryTags]
  );

  useEffect(() => {
    setSelectedFilterTagIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => tagMap.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [tagMap]);

  useEffect(() => {
    if (!filterPopoverPos) return;
    const handleOutside = (e) => {
      if (
        filterPopoverRef.current?.contains(e.target) ||
        filterBtnRef.current?.contains(e.target)
      ) {
        return;
      }
      setFilterPopoverPos(null);
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setFilterPopoverPos(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [filterPopoverPos]);

  useEffect(() => {
    if (!convMenu) return;
    const closeMenu = () => setConvMenu(null);
    const onKey = (e) => {
      if (e.key === 'Escape') setConvMenu(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKey);
    };
  }, [convMenu]);

  const toggleFilterPopover = (e) => {
    e.stopPropagation();
    setConvMenu(null);
    if (filterPopoverPos) {
      setFilterPopoverPos(null);
      return;
    }
    const rect = filterBtnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popoverWidth = 236;
    const estimatedHeight = Math.min(420, 175 + safeCategoryTags.length * 36);
    const left = Math.min(
      Math.max(10, rect.left),
      window.innerWidth - popoverWidth - 10
    );
    const top = Math.min(
      Math.max(10, rect.bottom + 6),
      Math.max(10, window.innerHeight - estimatedHeight - 12)
    );
    setFilterPopoverPos({ top, left });
  };

  const handleToggleFilterTagId = (tagId) => {
    setSelectedFilterTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleClearAllFilters = () => {
    setStatusFilter('all');
    setSelectedFilterTagIds([]);
  };

  const openConvContextMenu = (e, conv) => {
    e.preventDefault();
    e.stopPropagation();
    setFilterPopoverPos(null);
    const isCompact = window.innerWidth < 460;
    const menuWidth = isCompact ? 216 : 200;
    const menuHeight = 138;
    const x = Math.min(Math.max(10, e.clientX), window.innerWidth - menuWidth - 10);
    const y = Math.min(Math.max(10, e.clientY), window.innerHeight - menuHeight - 10);
    setConvMenu({ conv, x, y, showTagSubmenu: false, isCompact });
  };

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

  const normalizeVi = (str) =>
    String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();

  // Tìm kiếm người dùng mới từ ô tìm kiếm chính
  useEffect(() => {
    if (!searchTerm) {
      setUncontactedUsers([]);
      return;
    }

    const delayDebounceFn = setTimeout(() => {
      fetch(`${API_URL}/auth/search?query=${encodeURIComponent(searchTerm)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (Array.isArray(data)) {
            const existingChatUserIds = conversations
              .filter(c => !c.isGroup)
              .map(c => c.members.find(m => m.user.id !== user.id)?.user.id);
            
            const filtered = data.filter(u => !existingChatUserIds.includes(u.id));
            setUncontactedUsers(filtered);
          }
        })
        .catch(err => console.error('Lỗi tìm kiếm người dùng mới:', err));
    }, 400);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm, conversations, token, user.id]);

  const handleStartDirectChat = async (targetUser) => {
    try {
      const payload = {
        isGroup: false,
        memberIds: [targetUser.id]
      };

      const res = await fetch(`${API_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error('Không thể bắt đầu chat');

      const newConversation = await res.json();
      setActiveConversation(newConversation);
      onRefreshConversations();
      setSearchTerm('');
    } catch (e) {
      console.error(e);
      alert(e.message);
    }
  };

  // Tải sẵn danh sách toàn bộ tài khoản nội bộ ngay khi mở khung Tạo Nhóm / Cuộc hội thoại mới (không cần gõ tìm kiếm)
  useEffect(() => {
    if (!showCreateGroup || !token) return;
    let cancelled = false;
    setLoadingUsers(true);

    fetch(`${API_URL}/auth/search`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelled && Array.isArray(data)) {
          setAllCompanyUsers(data);
        }
      })
      .catch((err) => console.error('Lỗi tải danh sách tài khoản:', err))
      .finally(() => {
        if (!cancelled) setLoadingUsers(false);
      });

    return () => {
      cancelled = true;
    };
  }, [showCreateGroup, token, API_URL]);

  // Lọc nhanh tức thì theo từ khoá (hỗ trợ cả tiếng Việt không dấu)
  const filteredModalUsers = allCompanyUsers.filter((u) => {
    if (!searchQuery.trim()) return true;
    const kw = normalizeVi(searchQuery.trim());
    return (
      normalizeVi(u.displayName).includes(kw) ||
      normalizeVi(u.username).includes(kw) ||
      normalizeVi(u.phone).includes(kw)
    );
  });

  const handleToggleSelectAll = () => {
    const visibleIds = filteredModalUsers.map((u) => u.id);
    const allVisibleSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedUsers.some((su) => su.id === id));

    if (allVisibleSelected) {
      setSelectedUsers((prev) => prev.filter((su) => !visibleIds.includes(su.id)));
    } else {
      setSelectedUsers((prev) => {
        const existingMap = new Map(prev.map((su) => [su.id, su]));
        filteredModalUsers.forEach((u) => existingMap.set(u.id, u));
        return Array.from(existingMap.values());
      });
    }
  };

  const handleUserSelect = (targetUser) => {
    if (selectedUsers.some(u => u.id === targetUser.id)) {
      setSelectedUsers(selectedUsers.filter(u => u.id !== targetUser.id));
    } else {
      setSelectedUsers([...selectedUsers, targetUser]);
    }
  };

  const handleCreateChat = async (isGroupChat = false) => {
    if (isGroupChat && !groupName) {
      alert('Vui lòng nhập tên nhóm');
      return;
    }
    if (selectedUsers.length === 0) {
      alert('Vui lòng chọn ít nhất một người');
      return;
    }

    try {
      const payload = {
        name: isGroupChat ? groupName : null,
        isGroup: isGroupChat,
        memberIds: selectedUsers.map(u => u.id)
      };

      const res = await fetch(`${API_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error('Không thể tạo cuộc trò chuyện');

      const newConversation = await res.json();
      setActiveConversation(newConversation);
      onRefreshConversations();

      // Reset
      setShowCreateGroup(false);
      setGroupName('');
      setSearchQuery('');
      setSelectedUsers([]);
    } catch (e) {
      console.error(e);
      alert(e.message);
    }
  };

  // Tính số tin chưa đọc đồng nhất cho cả bộ lọc "Chưa đọc" và huy hiệu dòng chat
  const computeConvUnreadCount = (conv) => {
    if (activeConversation?.id === conv.id) return 0;
    const lastMsg = conv.messages && conv.messages.length > 0 ? conv.messages[0] : null;
    const lastRead = (lastReadTimestamps && lastReadTimestamps[conv.id]) || conv.lastReadAt || null;
    const serverUnread = typeof conv.unreadCount === 'number' ? conv.unreadCount : 0;
    const fallbackUnread =
      lastMsg &&
      lastMsg.senderId !== user?.id &&
      lastMsg.sender?.id !== user?.id &&
      (!lastRead || new Date(lastMsg.createdAt) > new Date(lastRead))
        ? 1
        : 0;
    return Math.max(serverUnread, fallbackUnread);
  };

  // Lọc cuộc hội thoại theo Tab (Tất cả / Nhóm), Trạng thái (Chưa đọc), Thẻ phân loại & Từ khóa
  const filteredConversations = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (activeTab === 'group' && !conv.isGroup) return false;
      if (statusFilter === 'unread' && computeConvUnreadCount(conv) <= 0) return false;
      if (
        selectedFilterTagIds.length > 0 &&
        (!conv.categoryTagId || !selectedFilterTagIds.includes(conv.categoryTagId))
      ) {
        return false;
      }
      if (!kw) return true;
      const other = conv.members ? conv.members.find((m) => m.user.id !== user.id) : null;
      const nameToSearch = conv.isGroup ? conv.name : other?.nickname || other?.user.displayName;
      return Boolean(nameToSearch?.toLowerCase().includes(kw));
    });
  }, [
    conversations,
    searchTerm,
    activeTab,
    statusFilter,
    selectedFilterTagIds,
    activeConversation?.id,
    lastReadTimestamps,
    user?.id
  ]);

  const hasActiveCategoryFilter = statusFilter === 'unread' || selectedFilterTagIds.length > 0;
  const activeFilterCount = (statusFilter === 'unread' ? 1 : 0) + selectedFilterTagIds.length;
  const singleFilteredTag =
    selectedFilterTagIds.length === 1 && statusFilter === 'all'
      ? tagMap.get(selectedFilterTagIds[0]) || null
      : null;

  // Helper lấy tên hiển thị cuộc hội thoại
  const getConversationDetails = (conv) => {
    if (conv.isGroup) {
      return {
        name: conv.name,
        avatar: conv.avatarUrl || null,
        isOnline: false
      };
    } else {
      const otherMember = conv.members ? conv.members.find(m => m.user.id !== user.id) : null;
      const isOnline = onlineUsers.includes(otherMember?.user.id);
      return {
        name: otherMember?.nickname || otherMember?.user.displayName || 'Người dùng Zalo',
        avatar: otherMember?.user.avatarUrl || null,
        isOnline
      };
    }
  };

  return (
    <div style={styles.sidebar} className={`glass ${className || ''}`}>
      {/* Header */}
      <div style={styles.header}>
        <div style={{...styles.userInfo, cursor: 'pointer'}} onClick={onShowProfile} title="Xem trang cá nhân">
          <div style={{ flexShrink: 0, display: 'flex' }}>
            <Avatar url={user.avatarUrl} name={user.displayName} size={40} />
          </div>
          <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
            <h4 style={styles.userName} title={user.displayName}>{user.displayName}</h4>
            <span style={styles.userStatus}><span className="badge-status status-online" style={{display: 'inline-block', marginRight: '5px', flexShrink: 0}}></span>Trực tuyến</span>
          </div>
        </div>
        <div style={styles.headerActions}>
          {user?.username === 'BossGk' && onShowAdmin && (
            <button
              title="Quản trị tài khoản hệ thống (Admin)"
              onClick={onShowAdmin}
              style={{
                ...styles.actionBtn,
                color: '#fbbf24',
                background: showAdmin ? 'rgba(245, 158, 11, 0.24)' : 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.32)'
              }}
              className="btn-interactive"
            >
              <FiShield size={17} />
            </button>
          )}
          <button 
            title="Công việc" 
            onClick={onShowTasks} 
            style={{ ...styles.actionBtn, position: 'relative' }} 
            className="btn-interactive"
          >
            <FiCheckSquare size={18} />
            {pendingTasksCount > 0 && (
              <span style={styles.sidebarBadge}>
                {pendingTasksCount}
              </span>
            )}
          </button>
          <button 
            title="Tạo nhóm chat" 
            onClick={() => setShowCreateGroup(true)} 
            style={styles.actionBtn} 
            className="btn-interactive"
          >
            <FiPlus size={20} />
          </button>
          <button 
            title={theme === 'light' ? 'Chuyển sang Chế độ tối' : 'Chuyển sang Chế độ sáng'} 
            onClick={toggleTheme} 
            style={styles.actionBtn} 
            className="btn-interactive"
          >
            {theme === 'light' ? <FiMoon size={18} /> : <FiSun size={18} />}
          </button>
          <button 
            title="Đăng xuất" 
            onClick={onLogout} 
            style={styles.actionBtn} 
            className="btn-interactive"
          >
            <FiLogOut size={18} />
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div style={styles.searchContainer}>
        <div style={styles.searchWrapper}>
          <FiSearch style={styles.searchIcon} />
          <input
            type="text"
            placeholder="Tìm kiếm cuộc trò chuyện..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input-premium"
            style={styles.searchInput}
          />
          <FiMaximize style={{position: 'absolute', right: '12px', color: 'var(--text-secondary)', cursor: 'pointer'}} title="Quét mã QR" />
        </div>
      </div>

      {/* Banner Đăng ký thông báo đẩy */}
      {(pushStatus === 'prompt' ||
        pushStatus === 'ios-browser' ||
        pushStatus === 'in-app-browser' ||
        pushStatus === 'android-browser' ||
        pushStatus === 'denied') &&
        !dismissedPushBanner && (
          <div style={styles.pushBanner}>
            <div style={styles.pushBannerContent}>
              <span style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center' }}>
                {pushStatus === 'ios-browser' ||
                pushStatus === 'in-app-browser' ||
                pushStatus === 'android-browser'
                  ? '📲'
                  : '🔔'}
              </span>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                  {pushStatus === 'ios-browser'
                    ? 'Cài ứng dụng vào Màn hình chính'
                    : pushStatus === 'in-app-browser'
                      ? 'Mở bằng trình duyệt Chrome'
                      : pushStatus === 'android-browser'
                        ? 'Dùng Chrome để bật thông báo'
                        : pushStatus === 'denied'
                          ? 'Thông báo đang bị chặn'
                          : 'Thông báo trên điện thoại'}
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', lineHeight: '0.9rem' }}>
                  {pushStatus === 'ios-browser'
                    ? 'Nhấn Chia sẻ ⬆️ -> Thêm vào MH chính để nhận thông báo'
                    : pushStatus === 'in-app-browser'
                      ? 'Trình duyệt trong Zalo/Messenger chặn thông báo đẩy'
                      : pushStatus === 'android-browser'
                        ? 'Trình duyệt mặc định của máy chặn thông báo Web'
                        : pushStatus === 'denied'
                          ? 'Bấm để xem cách bật lại quyền thông báo'
                          : 'Nhận cuộc gọi & tin nhắn mới cả khi tắt app'}
                </div>
              </div>
              <button
                onClick={onEnablePush}
                style={styles.pushBannerBtn}
                className="btn-interactive"
              >
                {pushStatus === 'ios-browser'
                  ? 'Hướng dẫn'
                  : pushStatus === 'in-app-browser' || pushStatus === 'android-browser'
                    ? 'Mở Chrome'
                    : 'Bật ngay'}
              </button>
              <button
                onClick={onDismissPushBanner}
                style={styles.pushBannerCloseBtn}
                title="Đóng thông báo"
              >
                <FiX size={14} />
              </button>
            </div>
          </div>
        )}

      {/* Thanh Tab Tất cả / Nhóm bên trái + Nút lọc Phân loại kiểu Zalo bên phải */}
      <div style={styles.filterHeaderBar}>
        <div style={styles.leftTabsGroup}>
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            style={{
              ...styles.zaloTabBtn,
              color: activeTab === 'all' ? 'var(--primary)' : 'var(--text-secondary)',
              fontWeight: activeTab === 'all' ? '700' : '600'
            }}
            className="btn-interactive"
          >
            <span>Tất cả</span>
            {activeTab === 'all' && <span style={styles.zaloTabIndicator} />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('group')}
            style={{
              ...styles.zaloTabBtn,
              color: activeTab === 'group' ? 'var(--primary)' : 'var(--text-secondary)',
              fontWeight: activeTab === 'group' ? '700' : '600'
            }}
            className="btn-interactive"
          >
            <span>Nhóm</span>
            {activeTab === 'group' && <span style={styles.zaloTabIndicator} />}
          </button>
        </div>

        <button
          ref={filterBtnRef}
          type="button"
          onClick={toggleFilterPopover}
          style={{
            ...styles.categoryFilterBtn,
            background:
              filterPopoverPos || hasActiveCategoryFilter
                ? 'rgba(59, 130, 246, 0.16)'
                : 'transparent',
            borderColor:
              filterPopoverPos || hasActiveCategoryFilter
                ? 'rgba(59, 130, 246, 0.36)'
                : 'transparent',
            color:
              filterPopoverPos || hasActiveCategoryFilter
                ? '#60a5fa'
                : 'var(--text-secondary)'
          }}
          className="btn-interactive"
          title="Lọc theo trạng thái & thẻ phân loại"
        >
          {singleFilteredTag ? (
            <>
              <CategoryTagIcon color={singleFilteredTag.color} size={13} />
              <span style={styles.categoryFilterBtnText}>{singleFilteredTag.name}</span>
            </>
          ) : (
            <span style={styles.categoryFilterBtnText}>
              {activeFilterCount > 0 ? `Phân loại (${activeFilterCount})` : 'Phân loại'}
            </span>
          )}
          <FiChevronDown
            size={14}
            style={{
              flexShrink: 0,
              transform: filterPopoverPos ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.16s ease'
            }}
          />
        </button>
      </div>

      {/* Conversation List */}
      <div style={styles.listContainer} className="mobile-list-padding">
        {filteredConversations.length === 0 && uncontactedUsers.length === 0 ? (
          <div style={styles.emptyState}>
            <div>
              {hasActiveCategoryFilter
                ? 'Không có cuộc hội thoại nào khớp bộ lọc phân loại'
                : 'Không tìm thấy cuộc hội thoại nào'}
            </div>
            {hasActiveCategoryFilter && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                style={styles.clearFilterInlineBtn}
                className="btn-interactive"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        ) : (
          <>
            {/* 1. Hiện cuộc hội thoại đang có */}
            {filteredConversations.map(conv => {
              const { name, avatar, isOnline } = getConversationDetails(conv);
              const lastMsg = conv.messages && conv.messages.length > 0 ? conv.messages[0] : null;
              const isSelected = activeConversation?.id === conv.id;
              const unreadCount = computeConvUnreadCount(conv);
              const isUnread = unreadCount > 0;
              const assignedTag = conv.categoryTagId ? tagMap.get(conv.categoryTagId) || null : null;

              return (
                <div
                  key={conv.id}
                  onClick={() => {
                    setActiveConversation(conv);
                    setMobileActiveView('chat');
                  }}
                  onContextMenu={(e) => openConvContextMenu(e, conv)}
                  className={`sidebar-item-premium ${isSelected ? 'active' : ''} ${isUnread ? 'unread' : ''} ${conv.isPinned ? 'is-pinned-conv' : ''}`}
                >
                  <Avatar url={avatar} name={name} size={42} isOnline={isOnline} />
                  <div style={styles.itemContent}>
                    <div style={styles.itemHeader}>
                      <span style={{ 
                        ...styles.itemTitle,
                        fontWeight: isUnread ? '700' : '600'
                      }}>
                        {name}
                        {conv.isMuted && <span title="Đã tắt thông báo" style={{ marginLeft: '6px', fontSize: '0.72rem', opacity: 0.7 }}>🔕</span>}
                      </span>
                      <span style={{
                        ...styles.itemTime,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        color: isUnread ? 'var(--primary)' : 'var(--text-muted)',
                        fontWeight: isUnread ? '600' : 'normal'
                      }}>
                        {conv.isPinned && (
                          <BsPinAngleFill
                            size={11}
                            style={{ color: '#818cf8', transform: 'rotate(45deg)', flexShrink: 0 }}
                            title="Cuộc hội thoại đã ghim"
                          />
                        )}
                        <span>{lastMsg ? formatSidebarTime(lastMsg.createdAt) : ''}</span>
                      </span>
                    </div>
                    <div style={{
                      ...styles.itemMessage,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: isUnread ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontWeight: isUnread ? '600' : 'normal'
                    }}>
                      {assignedTag && (
                        <span
                          style={{
                            ...styles.assignedTagPill,
                            backgroundColor: `${assignedTag.color}20`,
                            borderColor: `${assignedTag.color}55`
                          }}
                          title={`Thẻ phân loại: ${assignedTag.name}`}
                        >
                          <CategoryTagIcon color={assignedTag.color} size={11} />
                          <span style={styles.assignedTagPillText}>{assignedTag.name}</span>
                        </span>
                      )}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}>
                        {lastMsg ? (
                          lastMsg.isRecalled ? (
                            <span style={{ fontStyle: 'italic' }}>Tin nhắn đã được thu hồi</span>
                          ) : (
                            <>
                              {lastMsg.type === 'system'
                                ? ''
                                : lastMsg.sender?.id === user.id || lastMsg.senderId === user.id
                                  ? 'Bạn: '
                                  : conv.isGroup && lastMsg.sender?.displayName
                                    ? `${lastMsg.sender.displayName}: `
                                    : ''}
                              {(lastMsg.type === 'text' || lastMsg.type === 'system') && lastMsg.content}
                              {lastMsg.type === 'image' && '📷 [Hình ảnh]'}
                              {lastMsg.type === 'file' && '📁 [Tài liệu]'}
                              {lastMsg.type === 'voice' && '🎙️ [Tin nhắn thoại]'}
                              {lastMsg.type === 'location' && '📍 [Vị trí]'}
                              {lastMsg.type === 'sticker' && '✨ [Sticker]'}
                              {lastMsg.type === 'reminder' && `⏰ [Nhắc hẹn] ${lastMsg.content || ''}`}
                              {lastMsg.type === 'task' && `📋 [Công việc] ${lastMsg.content || ''}`}
                              {lastMsg.type === 'call' && `📞 ${lastMsg.content || '[Cuộc gọi]'}`}
                            </>
                          )
                        ) : (
                          <span style={{fontStyle: 'italic', color: 'var(--text-muted)'}}>Bắt đầu cuộc trò chuyện</span>
                        )}
                      </span>
                    </div>
                  </div>
                  {isUnread && (
                    <div style={{
                      ...styles.unreadBadge,
                      minWidth: '18px',
                      width: 'auto',
                      padding: unreadCount > 9 ? '0 5px' : '0',
                      borderRadius: '10px',
                      backgroundColor: conv.isMuted ? 'var(--text-muted)' : 'var(--danger)'
                    }}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </div>
                  )}
                  <button
                    type="button"
                    className="sidebar-conv-more-btn btn-interactive"
                    title="Tùy chọn hội thoại"
                    onClick={(e) => openConvContextMenu(e, conv)}
                  >
                    <FiMoreHorizontal size={15} />
                  </button>
                </div>
              );
            })}

            {/* 2. Hiện người dùng mới tìm thấy từ thanh tìm kiếm chính */}
            {uncontactedUsers.length > 0 && (
              <div style={{marginTop: '15px'}}>
                <div style={{fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--primary)', padding: '0 12px 8px 12px', borderBottom: '1px solid var(--border-color)', marginBottom: '8px'}}>
                  NGƯỜI DÙNG MỚI (TÌM THẤY {uncontactedUsers.length})
                </div>
                {uncontactedUsers.map(u => (
                  <div
                    key={u.id}
                    onClick={() => handleStartDirectChat(u)}
                    className="sidebar-item-premium"
                  >
                    <Avatar url={u.avatarUrl} name={u.displayName} size={42} isOnline={u.status === 'online'} />
                    <div style={styles.itemContent}>
                      <div style={styles.itemHeader}>
                        <span style={styles.itemTitle}>{u.displayName}</span>
                      </div>
                      <div style={styles.itemMessage}>
                        @{u.username} • Nhấp để bắt đầu trò chuyện
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>



      {/* Create Group Modal */}
      {showCreateGroup &&
        typeof document !== 'undefined' &&
        createPortal(
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent} className="glass-card anim-scale-in create-group-modal">
            <div style={styles.modalHeader}>
              <h3>Tạo cuộc hội thoại mới</h3>
              <button onClick={() => setShowCreateGroup(false)} style={styles.closeBtn}><FiX size={20} /></button>
            </div>
            
            <div style={styles.modalBody}>
              <div style={styles.inputGroup}>
                <label style={styles.modalLabel}>Tên nhóm (chỉ dành cho chat nhóm)</label>
                <input
                  type="text"
                  placeholder="Nhập tên nhóm..."
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  style={styles.modalInput}
                />
              </div>

              <div style={styles.inputGroup}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={styles.modalLabel}>
                    Chọn thành viên ({selectedUsers.length}/{allCompanyUsers.length})
                  </label>
                  {filteredModalUsers.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--primary)',
                        fontSize: '0.78rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                        padding: '2px 4px'
                      }}
                    >
                      {filteredModalUsers.every((u) => selectedUsers.some((su) => su.id === u.id))
                        ? 'Bỏ chọn hết'
                        : 'Chọn tất cả'}
                    </button>
                  )}
                </div>
                <div style={styles.modalSearchWrapper}>
                  <FiSearch style={styles.modalSearchIcon} />
                  <input
                    type="text"
                    placeholder="Lọc nhanh theo tên, tài khoản hoặc SĐT..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={styles.modalSearchInput}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        display: 'flex'
                      }}
                    >
                      <FiX size={15} />
                    </button>
                  )}
                </div>
              </div>

              {/* Selected Users Pill list */}
              {selectedUsers.length > 0 && (
                <div style={styles.pillContainer}>
                  {selectedUsers.map((u) => (
                    <span key={u.id} style={styles.userPill}>
                      {u.displayName}
                      <FiX style={styles.pillRemove} onClick={() => handleUserSelect(u)} />
                    </span>
                  ))}
                </div>
              )}

              {/* Danh sách toàn bộ tài khoản nội bộ hiển thị sẵn để tích chọn ngay */}
              <div style={styles.resultsList} className="scroll-optimized">
                {loadingUsers ? (
                  <div style={{ textAlign: 'center', padding: '18px 0', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                    Đang tải danh sách tài khoản...
                  </div>
                ) : filteredModalUsers.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '18px 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                    {searchQuery ? 'Không tìm thấy tài khoản phù hợp' : 'Chưa có tài khoản khác trong hệ thống'}
                  </div>
                ) : (
                  filteredModalUsers.map((u) => {
                    const isChecked = selectedUsers.some((su) => su.id === u.id);
                    const isUserOnline = onlineUsers.includes(u.id) || u.status === 'online';
                    return (
                      <div
                        key={u.id}
                        className="list-row-smooth"
                        style={{
                          ...styles.resultItem,
                          background: isChecked ? 'rgba(99, 102, 241, 0.14)' : 'rgba(255,255,255,0.025)',
                          border: isChecked ? '1px solid rgba(99, 102, 241, 0.45)' : '1px solid transparent'
                        }}
                        onClick={() => handleUserSelect(u)}
                      >
                        <div style={{ position: 'relative', flexShrink: 0 }}>
                          <Avatar url={u.avatarUrl} name={u.displayName} size={36} />
                          {isUserOnline && (
                            <span
                              className="badge-status status-online"
                              style={{ position: 'absolute', bottom: 0, right: 0 }}
                            />
                          )}
                        </div>
                        <div style={styles.resultInfo}>
                          <span style={styles.resultName}>{u.displayName}</span>
                          <span style={styles.resultSub}>
                            @{u.username}
                            {u.phone ? ` • ${u.phone}` : ''}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          style={styles.checkbox}
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button 
                disabled={selectedUsers.length === 0}
                onClick={() => handleCreateChat(false)}
                style={{...styles.btnSecondary, opacity: selectedUsers.length === 1 ? 1 : 0.5}}
              >
                Chat 1v1
              </button>
              <button 
                disabled={selectedUsers.length === 0 || !groupName}
                onClick={() => handleCreateChat(true)}
                style={{...styles.btnPrimary, opacity: (selectedUsers.length > 0 && groupName) ? 1 : 0.5}}
              >
                Tạo Nhóm Chat
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Popover Lọc Phân loại kiểu Zalo */}
      {filterPopoverPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={filterPopoverRef}
            style={{
              ...styles.filterPopover,
              top: `${filterPopoverPos.top}px`,
              left: `${filterPopoverPos.left}px`
            }}
            className="anim-fade"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={styles.popoverSectionTitle}>Theo trạng thái</div>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              style={styles.popoverOptionBtn}
              className="list-row-smooth"
            >
              <span
                style={{
                  ...styles.radioOuter,
                  borderColor: statusFilter === 'all' ? '#3b82f6' : 'var(--text-muted)'
                }}
              >
                {statusFilter === 'all' && <span style={styles.radioInner} />}
              </span>
              <span>Tất cả</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('unread')}
              style={styles.popoverOptionBtn}
              className="list-row-smooth"
            >
              <span
                style={{
                  ...styles.radioOuter,
                  borderColor: statusFilter === 'unread' ? '#3b82f6' : 'var(--text-muted)'
                }}
              >
                {statusFilter === 'unread' && <span style={styles.radioInner} />}
              </span>
              <span>Chưa đọc</span>
            </button>

            <div style={styles.popoverDivider} />

            <div style={styles.popoverSectionHeaderRow}>
              <span style={styles.popoverSectionTitleInline}>Theo thẻ phân loại</span>
              {hasActiveCategoryFilter && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  style={styles.popoverResetLink}
                >
                  Bỏ lọc
                </button>
              )}
            </div>

            <div style={styles.popoverTagScroll} className="scroll-optimized">
              {safeCategoryTags.map((tag) => {
                const checked = selectedFilterTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => handleToggleFilterTagId(tag.id)}
                    style={styles.popoverOptionBtn}
                    className="list-row-smooth"
                  >
                    <span
                      style={{
                        ...styles.checkboxBox,
                        backgroundColor: checked ? '#3b82f6' : 'transparent',
                        borderColor: checked ? '#3b82f6' : 'var(--text-muted)'
                      }}
                    >
                      {checked && <FiCheck size={11} color="#ffffff" />}
                    </span>
                    <CategoryTagIcon color={tag.color} size={15} />
                    <span style={styles.popoverTagLabel}>{tag.name}</span>
                  </button>
                );
              })}
            </div>

            <div style={styles.popoverDivider} />

            <button
              type="button"
              onClick={() => {
                setFilterPopoverPos(null);
                setShowManageTagsModal(true);
              }}
              style={styles.manageTagsFooterBtn}
              className="list-row-smooth"
            >
              Quản lý thẻ phân loại
            </button>
          </div>,
          document.body
        )}

      {/* Context Menu 3 chấm kiểu Zalo: 1. Ghim hội thoại, 2. Phân loại >, 3. Xóa cuộc hội thoại */}
      {convMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              style={{
                ...styles.convContextMenu,
                top: `${convMenu.y}px`,
                left: `${convMenu.x}px`,
                minWidth: convMenu.isCompact ? '216px' : '200px'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* 1. Ghim / Bỏ ghim hội thoại */}
              <button
                type="button"
                onMouseEnter={() => {
                  if (!convMenu.isCompact && convMenu.showTagSubmenu) {
                    setConvMenu((prev) => (prev ? { ...prev, showTagSubmenu: false } : prev));
                  }
                }}
                onClick={() => {
                  if (onTogglePinConversation) {
                    onTogglePinConversation(convMenu.conv.id, !convMenu.conv.isPinned);
                  }
                  setConvMenu(null);
                }}
                style={styles.convMenuItem}
                className="list-row-smooth"
              >
                <BsPinAngle size={14} style={{ transform: 'rotate(45deg)', color: '#818cf8', flexShrink: 0 }} />
                <span>{convMenu.conv.isPinned ? 'Bỏ ghim hội thoại' : 'Ghim hội thoại'}</span>
              </button>

              {/* 2. Phân loại > */}
              <button
                type="button"
                onMouseEnter={() => {
                  if (!convMenu.isCompact) {
                    setConvMenu((prev) => (prev ? { ...prev, showTagSubmenu: true } : prev));
                  }
                }}
                onClick={() => {
                  setConvMenu((prev) =>
                    prev ? { ...prev, showTagSubmenu: !prev.showTagSubmenu } : prev
                  );
                }}
                style={{
                  ...styles.convMenuItem,
                  background: convMenu.showTagSubmenu ? 'var(--bg-surface)' : 'transparent'
                }}
                className="list-row-smooth"
              >
                {convMenu.conv.categoryTagId && tagMap.get(convMenu.conv.categoryTagId) ? (
                  <CategoryTagIcon
                    color={tagMap.get(convMenu.conv.categoryTagId).color}
                    size={14}
                  />
                ) : (
                  <CategoryTagIcon color="#64748b" size={14} />
                )}
                <span style={{ flex: 1 }}>Phân loại</span>
                <FiChevronRight
                  size={15}
                  style={{
                    color: 'var(--text-secondary)',
                    transform:
                      convMenu.isCompact && convMenu.showTagSubmenu ? 'rotate(90deg)' : 'none',
                    transition: 'transform 0.15s ease'
                  }}
                />
              </button>

              {/* Danh sách thẻ mở gọn bên trong trên màn hình điện thoại hẹp */}
              {convMenu.isCompact && convMenu.showTagSubmenu && (
                <div style={styles.compactSubmenuBox}>
                  {safeCategoryTags.map((tag) => {
                    const isAssigned = convMenu.conv.categoryTagId === tag.id;
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => {
                          if (onSetConversationTag) {
                            onSetConversationTag(convMenu.conv.id, isAssigned ? null : tag.id);
                          }
                          setConvMenu(null);
                        }}
                        style={styles.submenuTagBtn}
                        className="list-row-smooth"
                      >
                        <CategoryTagIcon color={tag.color} size={14} />
                        <span style={styles.popoverTagLabel}>{tag.name}</span>
                        {isAssigned && (
                          <FiCheck size={14} style={{ color: '#3b82f6', flexShrink: 0 }} />
                        )}
                      </button>
                    );
                  })}
                  <div style={styles.popoverDivider} />
                  <button
                    type="button"
                    onClick={() => {
                      setConvMenu(null);
                      setShowManageTagsModal(true);
                    }}
                    style={styles.manageTagsSubmenuBtn}
                    className="list-row-smooth"
                  >
                    Quản lý thẻ phân loại
                  </button>
                </div>
              )}

              <div style={styles.popoverDivider} />

              {/* 3. Xóa cuộc hội thoại */}
              <button
                type="button"
                onMouseEnter={() => {
                  if (!convMenu.isCompact && convMenu.showTagSubmenu) {
                    setConvMenu((prev) => (prev ? { ...prev, showTagSubmenu: false } : prev));
                  }
                }}
                onClick={() => {
                  const targetConv = convMenu.conv;
                  setConvMenu(null);
                  if (onDeleteConversation) {
                    onDeleteConversation(targetConv);
                  }
                }}
                style={{
                  ...styles.convMenuItem,
                  color: 'var(--danger)'
                }}
                className="list-row-smooth"
              >
                <FiTrash2 size={14} style={{ flexShrink: 0 }} />
                <span>Xóa cuộc hội thoại</span>
              </button>
            </div>

            {/* Menu con Phân loại bay ngang bên cạnh chuẩn Zalo trên Desktop */}
            {!convMenu.isCompact && convMenu.showTagSubmenu && (
              <div
                style={{
                  ...styles.convContextSubmenu,
                  top: `${Math.max(
                    10,
                    Math.min(
                      convMenu.y + 36,
                      window.innerHeight - Math.min(340, safeCategoryTags.length * 36 + 64) - 10
                    )
                  )}px`,
                  left: `${
                    convMenu.x + 202 + 204 <= window.innerWidth - 8
                      ? convMenu.x + 198
                      : Math.max(8, convMenu.x - 202)
                  }px`
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={styles.popoverTagScroll} className="scroll-optimized">
                  {safeCategoryTags.map((tag) => {
                    const isAssigned = convMenu.conv.categoryTagId === tag.id;
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => {
                          if (onSetConversationTag) {
                            onSetConversationTag(convMenu.conv.id, isAssigned ? null : tag.id);
                          }
                          setConvMenu(null);
                        }}
                        style={{
                          ...styles.submenuTagBtn,
                          background: isAssigned ? 'rgba(59, 130, 246, 0.12)' : 'transparent'
                        }}
                        className="list-row-smooth"
                      >
                        <CategoryTagIcon color={tag.color} size={15} />
                        <span style={styles.popoverTagLabel}>{tag.name}</span>
                        {isAssigned && (
                          <FiCheck size={14} style={{ color: '#3b82f6', flexShrink: 0 }} />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div style={styles.popoverDivider} />
                <button
                  type="button"
                  onClick={() => {
                    setConvMenu(null);
                    setShowManageTagsModal(true);
                  }}
                  style={styles.manageTagsSubmenuBtn}
                  className="list-row-smooth"
                >
                  Quản lý thẻ phân loại
                </button>
              </div>
            )}
          </>,
          document.body
        )}

      {/* Modal Quản lý thẻ phân loại */}
      <CategoryTagsModal
        isOpen={showManageTagsModal}
        tags={safeCategoryTags}
        onSave={onSaveCategoryTags}
        onClose={() => setShowManageTagsModal(false)}
      />
    </div>
  );
}

export default React.memo(Sidebar);

const styles = {
  sidebar: {
    width: '340px',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    borderRight: '1px solid var(--border-color)',
    zIndex: 10
  },
  header: {
    padding: '16px 18px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '10px',
    borderBottom: '1px solid var(--border-color)'
  },
  userInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flex: 1,
    minWidth: 0,
    overflow: 'hidden'
  },
  avatar: {
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-circle)',
    objectFit: 'cover',
    border: '1.5px solid rgba(255,255,255,0.2)'
  },
  userName: {
    fontSize: '0.95rem',
    fontWeight: '600',
    color: 'var(--text-primary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    margin: 0
  },
  userStatus: {
    fontSize: '0.75rem',
    color: 'var(--text-secondary)',
    display: 'flex',
    alignItems: 'center',
    whiteSpace: 'nowrap'
  },
  headerActions: {
    display: 'flex',
    gap: '6px',
    flexShrink: 0
  },
  actionBtn: {
    background: 'rgba(255, 255, 255, 0.05)',
    border: 'none',
    color: 'var(--text-primary)',
    width: '34px',
    height: '34px',
    borderRadius: 'var(--radius-circle)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    ':hover': {
      background: 'rgba(255, 255, 255, 0.1)'
    }
  },
  sidebarBadge: {
    position: 'absolute',
    top: '-4px',
    right: '-4px',
    backgroundColor: 'var(--danger)',
    color: 'white',
    borderRadius: '10px',
    padding: '2px 4px',
    fontSize: '0.58rem',
    fontWeight: '700',
    lineHeight: '1',
    border: '1.5px solid var(--bg-secondary)',
    boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '13px',
    height: '13px'
  },
  searchContainer: {
    padding: '12px 20px 8px 20px'
  },
  searchWrapper: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center'
  },
  searchIcon: {
    position: 'absolute',
    left: '12px',
    color: 'var(--text-muted)'
  },
  searchInput: {
    width: '100%',
    padding: '10px 12px 10px 36px',
    fontSize: '0.85rem'
  },
  filterHeaderBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px',
    padding: '2px 18px 0 18px',
    borderBottom: '1px solid var(--border-color)'
  },
  leftTabsGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '18px'
  },
  zaloTabBtn: {
    position: 'relative',
    background: 'none',
    border: 'none',
    padding: '9px 2px 10px 2px',
    fontSize: '0.83rem',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    display: 'inline-flex',
    alignItems: 'center'
  },
  zaloTabIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '-1px',
    height: '2.5px',
    borderRadius: '999px',
    background: 'var(--primary)'
  },
  categoryFilterBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 10px',
    marginBottom: '4px',
    borderRadius: '999px',
    border: '1px solid transparent',
    fontSize: '0.78rem',
    fontWeight: '600',
    cursor: 'pointer',
    maxWidth: '155px'
  },
  categoryFilterBtnText: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  clearFilterInlineBtn: {
    marginTop: '10px',
    padding: '6px 14px',
    borderRadius: '999px',
    border: '1px solid rgba(59, 130, 246, 0.35)',
    background: 'rgba(59, 130, 246, 0.12)',
    color: '#60a5fa',
    fontSize: '0.78rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  filterPopover: {
    position: 'fixed',
    zIndex: 100005,
    width: '236px',
    backgroundColor: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    borderRadius: '12px',
    padding: '8px 6px',
    boxShadow: '0 16px 42px rgba(0, 0, 0, 0.45)',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
  },
  popoverSectionTitle: {
    fontSize: '0.74rem',
    fontWeight: '600',
    color: 'var(--text-secondary)',
    padding: '4px 10px 6px 10px'
  },
  popoverSectionHeaderRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '4px 10px 6px 10px'
  },
  popoverSectionTitleInline: {
    fontSize: '0.74rem',
    fontWeight: '600',
    color: 'var(--text-secondary)'
  },
  popoverResetLink: {
    background: 'none',
    border: 'none',
    padding: 0,
    color: '#60a5fa',
    fontSize: '0.73rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  popoverOptionBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    width: '100%',
    padding: '8px 10px',
    background: 'transparent',
    border: 'none',
    borderRadius: '8px',
    color: 'var(--text-primary)',
    fontSize: '0.82rem',
    fontWeight: '500',
    cursor: 'pointer',
    textAlign: 'left'
  },
  radioOuter: {
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    border: '1.5px solid var(--text-muted)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  radioInner: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: '#3b82f6'
  },
  checkboxBox: {
    width: '16px',
    height: '16px',
    borderRadius: '4px',
    border: '1.5px solid var(--text-muted)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  popoverTagScroll: {
    maxHeight: '230px',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
  },
  popoverTagLabel: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  popoverDivider: {
    height: '1px',
    backgroundColor: 'var(--border-color)',
    margin: '5px 6px'
  },
  manageTagsFooterBtn: {
    width: '100%',
    padding: '8px 10px',
    background: 'transparent',
    border: 'none',
    borderRadius: '8px',
    color: 'var(--text-primary)',
    fontSize: '0.81rem',
    fontWeight: '500',
    textAlign: 'center',
    cursor: 'pointer'
  },
  convContextMenu: {
    position: 'fixed',
    zIndex: 99999,
    backgroundColor: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    borderRadius: '12px',
    padding: '6px',
    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.48)',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
  },
  convMenuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '9px',
    width: '100%',
    padding: '9px 11px',
    background: 'transparent',
    border: 'none',
    borderRadius: '8px',
    color: 'var(--text-primary)',
    fontSize: '0.82rem',
    fontWeight: '500',
    cursor: 'pointer',
    textAlign: 'left'
  },
  convContextSubmenu: {
    position: 'fixed',
    zIndex: 100000,
    width: '202px',
    backgroundColor: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    borderRadius: '12px',
    padding: '6px',
    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.48)',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
  },
  compactSubmenuBox: {
    margin: '2px 4px',
    padding: '4px',
    borderRadius: '10px',
    backgroundColor: 'var(--bg-surface)',
    border: '1px solid var(--border-color)',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    maxHeight: '220px',
    overflowY: 'auto'
  },
  submenuTagBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '9px',
    width: '100%',
    padding: '8px 10px',
    background: 'transparent',
    border: 'none',
    borderRadius: '8px',
    color: 'var(--text-primary)',
    fontSize: '0.81rem',
    fontWeight: '500',
    cursor: 'pointer',
    textAlign: 'left'
  },
  manageTagsSubmenuBtn: {
    width: '100%',
    padding: '8px 10px',
    background: 'transparent',
    border: 'none',
    borderRadius: '8px',
    color: 'var(--text-secondary)',
    fontSize: '0.79rem',
    fontWeight: '500',
    textAlign: 'center',
    cursor: 'pointer'
  },
  unreadBadge: {
    backgroundColor: 'var(--danger)',
    color: '#ffffff',
    borderRadius: '50%',
    width: '18px',
    height: '18px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.7rem',
    fontWeight: '700',
    flexShrink: 0,
    marginLeft: '8px',
    boxShadow: '0 2px 5px rgba(244, 63, 94, 0.3)'
  },
  listContainer: {
    flex: 1,
    overflowY: 'auto',
    padding: '8px 12px',
    WebkitOverflowScrolling: 'touch',
    willChange: 'scroll-position',
    transform: 'translate3d(0, 0, 0)'
  },
  emptyState: {
    color: 'var(--text-muted)',
    fontSize: '0.85rem',
    textAlign: 'center',
    padding: '40px 20px'
  },
  listItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    transition: 'all var(--transition-fast)',
    marginBottom: '4px'
  },
  avatarWrapper: {
    position: 'relative'
  },
  listAvatar: {
    width: '46px',
    height: '46px',
    borderRadius: 'var(--radius-circle)',
    objectFit: 'cover'
  },
  onlineBadge: {
    position: 'absolute',
    bottom: '2px',
    right: '2px',
    border: '2px solid var(--bg-secondary)'
  },
  itemContent: {
    flex: 1,
    minWidth: 0 // Ngăn flex item tràn text
  },
  itemHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '4px'
  },
  itemTitle: {
    fontWeight: '600',
    fontSize: '0.9rem',
    color: 'var(--text-primary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    flex: 1,
    minWidth: 0
  },
  itemTime: {
    fontSize: '0.74rem',
    color: 'var(--text-muted)',
    whiteSpace: 'nowrap',
    flexShrink: 0
  },
  itemMessage: {
    fontSize: '0.8rem',
    color: 'var(--text-secondary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  assignedTagPill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '1px 7px',
    borderRadius: '999px',
    border: '1px solid transparent',
    fontSize: '0.68rem',
    fontWeight: '600',
    lineHeight: '1.35',
    color: 'var(--text-primary)',
    maxWidth: '116px',
    flexShrink: 0
  },
  assignedTagPillText: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  // Modal Styles
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    width: '100%',
    height: 'var(--app-height, 100dvh)',
    background: 'rgba(0,0,0,0.55)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999
  },
  modalContent: {
    width: '450px',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    maxHeight: '80vh'
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px'
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--text-primary)',
    cursor: 'pointer'
  },
  modalBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    overflowY: 'auto',
    flex: 1
  },
  inputGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px'
  },
  modalLabel: {
    fontSize: '0.8rem',
    fontWeight: '600',
    color: 'var(--text-secondary)'
  },
  modalInput: {
    padding: '10px 12px',
    borderRadius: 'var(--radius-sm)',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-primary)',
    fontSize: '0.9rem',
    outline: 'none'
  },
  modalSearchWrapper: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center'
  },
  modalSearchIcon: {
    position: 'absolute',
    left: '12px',
    color: 'var(--text-muted)'
  },
  modalSearchInput: {
    width: '100%',
    padding: '10px 12px 10px 36px',
    borderRadius: 'var(--radius-sm)',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-primary)',
    fontSize: '0.9rem',
    outline: 'none'
  },
  pillContainer: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
    padding: '8px',
    background: 'rgba(255,255,255,0.02)',
    borderRadius: 'var(--radius-sm)'
  },
  userPill: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    background: 'rgba(0,122,255,0.15)',
    color: 'var(--primary)',
    fontSize: '0.8rem',
    fontWeight: '600',
    padding: '4px 10px',
    borderRadius: '20px'
  },
  pillRemove: {
    cursor: 'pointer',
    color: 'var(--primary)',
    ':hover': { color: 'white' }
  },
  resultsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    maxHeight: '260px',
    overflowY: 'auto',
    paddingRight: '4px'
  },
  resultItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '8px',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    background: 'rgba(255,255,255,0.02)',
    transition: 'all var(--transition-fast)',
    ':hover': {
      background: 'rgba(255,255,255,0.05)'
    }
  },
  resultAvatar: {
    width: '36px',
    height: '36px',
    borderRadius: 'var(--radius-circle)'
  },
  resultInfo: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column'
  },
  resultName: {
    fontSize: '0.85rem',
    fontWeight: '600'
  },
  resultSub: {
    fontSize: '0.75rem',
    color: 'var(--text-muted)'
  },
  checkbox: {
    width: '18px',
    height: '18px',
    cursor: 'pointer'
  },
  modalFooter: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '12px',
    marginTop: '20px'
  },
  btnPrimary: {
    padding: '10px 18px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--primary-gradient)',
    color: 'white',
    border: 'none',
    fontWeight: '600',
    cursor: 'pointer'
  },
  btnSecondary: {
    padding: '10px 18px',
    borderRadius: 'var(--radius-sm)',
    background: 'rgba(255,255,255,0.05)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border-color)',
    fontWeight: '600',
    cursor: 'pointer'
  },
  pushBanner: {
    padding: '4px 20px 12px 20px',
  },
  pushBannerContent: {
    background: 'rgba(7, 102, 255, 0.1)',
    border: '1px solid rgba(7, 102, 255, 0.2)',
    borderRadius: 'var(--radius-sm)',
    padding: '10px 12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    position: 'relative'
  },
  pushBannerBtn: {
    background: 'var(--primary-gradient)',
    color: '#ffffff',
    border: 'none',
    borderRadius: '12px',
    padding: '4px 10px',
    fontSize: '0.7rem',
    fontWeight: 'bold',
    cursor: 'pointer'
  },
  pushBannerCloseBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '2px',
    transition: 'color var(--transition-fast)'
  }
};
