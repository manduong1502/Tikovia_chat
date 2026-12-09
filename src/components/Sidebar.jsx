import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { FiLogOut, FiUsers, FiSearch, FiX, FiPlus, FiMessageSquare, FiCompass, FiBookOpen, FiUser, FiMaximize, FiSun, FiMoon, FiCheckSquare, FiMoreHorizontal, FiTrash2, FiShield } from 'react-icons/fi';
import { BsPinAngle, BsPinAngleFill } from 'react-icons/bs';
import Avatar from './Avatar';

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
  const [activeTab, setActiveTab] = useState('all'); // 'all', 'direct', 'group'
  const [uncontactedUsers, setUncontactedUsers] = useState([]);
  const [convMenu, setConvMenu] = useState(null); // { conv, x, y }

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

  const openConvContextMenu = (e, conv) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 196;
    const menuHeight = 96;
    const x = Math.min(Math.max(10, e.clientX), window.innerWidth - menuWidth - 10);
    const y = Math.min(Math.max(10, e.clientY), window.innerHeight - menuHeight - 10);
    setConvMenu({ conv, x, y });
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

  // Lọc cuộc hội thoại (memo hóa để không duyệt lại khi state không liên quan đổi)
  const filteredConversations = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (activeTab === 'direct' && conv.isGroup) return false;
      if (activeTab === 'group' && !conv.isGroup) return false;
      if (!kw) return true;
      const other = conv.members ? conv.members.find((m) => m.user.id !== user.id) : null;
      const nameToSearch = conv.isGroup ? conv.name : other?.nickname || other?.user.displayName;
      return Boolean(nameToSearch?.toLowerCase().includes(kw));
    });
  }, [conversations, searchTerm, activeTab, user.id]);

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

      {/* Tabs */}
      <div style={styles.tabsContainer}>
        <div style={{
          ...styles.tabCapsule,
          left: activeTab === 'all' ? '4px' : activeTab === 'direct' ? 'calc(33.333% + 2px)' : 'calc(66.666% + 2px)'
        }} />
        <button 
          onClick={() => setActiveTab('all')} 
          style={{
            ...styles.tab, 
            color: activeTab === 'all' ? '#ffffff' : 'var(--text-secondary)',
            zIndex: 2,
            position: 'relative'
          }}
          className="btn-interactive"
        >
          Tất cả
        </button>
        <button 
          onClick={() => setActiveTab('direct')} 
          style={{
            ...styles.tab, 
            color: activeTab === 'direct' ? '#ffffff' : 'var(--text-secondary)',
            zIndex: 2,
            position: 'relative'
          }}
          className="btn-interactive"
        >
          Cá nhân
        </button>
        <button 
          onClick={() => setActiveTab('group')} 
          style={{
            ...styles.tab, 
            color: activeTab === 'group' ? '#ffffff' : 'var(--text-secondary)',
            zIndex: 2,
            position: 'relative'
          }}
          className="btn-interactive"
        >
          Nhóm
        </button>
      </div>

      {/* Conversation List */}
      <div style={styles.listContainer} className="mobile-list-padding">
        {filteredConversations.length === 0 && uncontactedUsers.length === 0 ? (
          <div style={styles.emptyState}>Không tìm thấy cuộc hội thoại nào</div>
        ) : (
          <>
            {/* 1. Hiện cuộc hội thoại đang có */}
            {filteredConversations.map(conv => {
              const { name, avatar, isOnline } = getConversationDetails(conv);
              const lastMsg = conv.messages && conv.messages.length > 0 ? conv.messages[0] : null;
              const isSelected = activeConversation?.id === conv.id;
              const lastRead = (lastReadTimestamps && lastReadTimestamps[conv.id]) || conv.lastReadAt || null;
              const serverUnread = typeof conv.unreadCount === 'number' ? conv.unreadCount : 0;
              const fallbackUnread =
                lastMsg &&
                lastMsg.senderId !== user?.id &&
                lastMsg.sender?.id !== user?.id &&
                (!lastRead || new Date(lastMsg.createdAt) > new Date(lastRead))
                  ? 1
                  : 0;
              const unreadCount = isSelected ? 0 : Math.max(serverUnread, fallbackUnread);
              const isUnread = unreadCount > 0;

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
                      color: isUnread ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontWeight: isUnread ? '600' : 'normal'
                    }}>
                      {lastMsg ? (
                        lastMsg.isRecalled ? (
                          <span style={{ fontStyle: 'italic' }}>Tin nhắn đã được thu hồi</span>
                        ) : (
                          <>
                            {lastMsg.sender?.id === user.id || lastMsg.senderId === user.id ? 'Bạn: ' : `${lastMsg.sender?.displayName || 'Hệ thống'}: `}
                            {lastMsg.type === 'text' && lastMsg.content}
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

      {/* Context Menu Ghim / Xóa cuộc hội thoại */}
      {convMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: `${convMenu.y}px`,
              left: `${convMenu.x}px`,
              zIndex: 99999,
              minWidth: '190px',
              background: 'rgba(17, 21, 32, 0.96)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '12px',
              padding: '6px',
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              gap: '2px'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                if (onTogglePinConversation) {
                  onTogglePinConversation(convMenu.conv.id, !convMenu.conv.isPinned);
                }
                setConvMenu(null);
              }}
              style={{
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
              }}
              className="list-row-smooth"
            >
              <BsPinAngle size={14} style={{ transform: 'rotate(45deg)', color: '#818cf8', flexShrink: 0 }} />
              <span>{convMenu.conv.isPinned ? 'Bỏ ghim hội thoại' : 'Ghim hội thoại'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const targetConv = convMenu.conv;
                setConvMenu(null);
                if (onDeleteConversation) {
                  onDeleteConversation(targetConv);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '9px',
                width: '100%',
                padding: '9px 11px',
                background: 'transparent',
                border: 'none',
                borderRadius: '8px',
                color: 'var(--danger)',
                fontSize: '0.82rem',
                fontWeight: '500',
                cursor: 'pointer',
                textAlign: 'left'
              }}
              className="list-row-smooth"
            >
              <FiTrash2 size={14} style={{ flexShrink: 0 }} />
              <span>Xóa cuộc hội thoại</span>
            </button>
          </div>,
          document.body
        )}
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
  tabsContainer: {
    display: 'flex',
    padding: '4px',
    margin: '8px 20px',
    gap: '4px',
    background: 'rgba(255, 255, 255, 0.03)',
    borderRadius: '24px',
    border: '1px solid var(--border-color)',
    position: 'relative'
  },
  tabCapsule: {
    position: 'absolute',
    top: '4px',
    bottom: '4px',
    width: 'calc(33.333% - 6px)',
    background: 'var(--primary-gradient)',
    borderRadius: '20px',
    transition: 'left 0.25s cubic-bezier(0.25, 1, 0.5, 1)',
    zIndex: 1,
    boxShadow: '0 4px 12px rgba(99, 102, 241, 0.15)'
  },
  tab: {
    flex: 1,
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    fontSize: '0.8rem',
    fontWeight: '600',
    padding: '7px 10px',
    borderRadius: '20px',
    cursor: 'pointer',
    textAlign: 'center',
    whiteSpace: 'nowrap',
    transition: 'all var(--transition-spring)'
  },
  activeTab: {
    background: 'var(--primary-gradient)',
    color: '#ffffff',
    boxShadow: '0 4px 12px rgba(99, 102, 241, 0.25)'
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
    marginBottom: '4px',
    ':hover': {
      background: 'rgba(255, 255, 255, 0.03)'
    }
  },
  listActiveItem: {
    background: 'rgba(255, 255, 255, 0.06)',
    borderLeft: '3px solid var(--primary)',
    borderRadius: '0 var(--radius-sm) var(--radius-sm) 0'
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
