import React from 'react';
import { createPortal } from 'react-dom';
import { FiTrash2, FiX } from 'react-icons/fi';

export default function DeleteConversationModal({
  conversation,
  currentUserId,
  loading = false,
  onDeleteForEveryone,
  onDeleteForMe,
  onClose
}) {
  if (!conversation || typeof document === 'undefined') return null;

  const isGroup = Boolean(conversation.isGroup);
  const myMember = conversation.members?.find((m) => m.user?.id === currentUserId);
  const canDeleteForEveryone = !isGroup
    ? true
    : conversation.createdById === currentUserId || myMember?.role === 'creator';

  const otherMember = !isGroup
    ? conversation.members?.find((m) => m.user?.id !== currentUserId)
    : null;
  const convTitle = isGroup
    ? conversation.name || 'Nhóm chat'
    : otherMember?.nickname || otherMember?.user?.displayName || 'Người dùng';

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100000,
        background: 'rgba(6, 9, 16, 0.78)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={() => !loading && onClose()}
      className="anim-fade"
    >
      <div
        style={{
          width: '100%',
          maxWidth: '390px',
          background: 'rgba(17, 21, 32, 0.96)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '18px',
          padding: '20px',
          boxShadow: '0 22px 54px rgba(0, 0, 0, 0.6)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}
        onClick={(e) => e.stopPropagation()}
        className="anim-scale-in"
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'rgba(244, 63, 94, 0.14)',
                border: '1px solid rgba(244, 63, 94, 0.3)',
                color: '#fb7185',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <FiTrash2 size={17} />
            </div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: '700', color: 'var(--text-primary)' }}>
              Xóa cuộc hội thoại
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            style={{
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
            }}
            className="btn-interactive"
          >
            <FiX size={18} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: '0.83rem', lineHeight: '1.48', color: 'var(--text-secondary)' }}>
          {canDeleteForEveryone ? (
            isGroup ? (
              <>
                Bạn muốn giải tán và xóa vĩnh viễn nhóm <strong style={{ color: 'var(--text-primary)' }}>{convTitle}</strong>{' '}
                đối với tất cả thành viên, hay chỉ ẩn lịch sử ở phía bạn?
              </>
            ) : (
              <>
                Chọn phạm vi xóa cuộc trò chuyện với <strong style={{ color: 'var(--text-primary)' }}>{convTitle}</strong>.
                Hành động xóa cho cả hai phía không thể hoàn tác.
              </>
            )
          ) : (
            <>
              Xóa toàn bộ tin nhắn cũ của nhóm <strong style={{ color: 'var(--text-primary)' }}>{convTitle}</strong> ở phía bạn.
              (Trong nhóm chat, chỉ Trưởng nhóm mới có thể xóa toàn bộ nhóm cho mọi người).
            </>
          )}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '2px' }}>
          {canDeleteForEveryone && (
            <button
              type="button"
              disabled={loading}
              onClick={() => onDeleteForEveryone(conversation.id)}
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: '11px',
                border: '1px solid rgba(244, 63, 94, 0.45)',
                background: 'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
                color: '#ffffff',
                fontSize: '0.85rem',
                fontWeight: '600',
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.65 : 1,
                boxShadow: '0 6px 18px rgba(225, 29, 72, 0.28)'
              }}
              className="btn-interactive"
            >
              {loading
                ? 'Đang xóa...'
                : isGroup
                  ? 'Giải tán & xóa nhóm cho tất cả'
                  : `Xóa vĩnh viễn cho cả hai phía`}
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => onDeleteForMe(conversation.id)}
            style={{
              width: '100%',
              padding: '10px 14px',
              borderRadius: '11px',
              border: '1px solid rgba(244, 63, 94, 0.28)',
              background: 'rgba(244, 63, 94, 0.1)',
              color: '#fda4af',
              fontSize: '0.84rem',
              fontWeight: '600',
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.65 : 1
            }}
            className="btn-interactive"
          >
            Chỉ xóa ở phía tôi
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            style={{
              width: '100%',
              padding: '9px 14px',
              borderRadius: '11px',
              border: '1px solid var(--border-color)',
              background: 'transparent',
              color: 'var(--text-secondary)',
              fontSize: '0.83rem',
              fontWeight: '600',
              cursor: loading ? 'not-allowed' : 'pointer'
            }}
            className="btn-interactive"
          >
            Hủy
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
