import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiCheck, FiPlus, FiRotateCcw, FiTrash2, FiX } from 'react-icons/fi';

export const DEFAULT_CATEGORY_TAGS = [
  { id: 'customer', name: 'Khách hàng', color: '#ef4444' },
  { id: 'family', name: 'Gia đình', color: '#ec4899' },
  { id: 'work', name: 'Công việc', color: '#f97316' },
  { id: 'friends', name: 'Bạn bè', color: '#eab308' },
  { id: 'reply_later', name: 'Trả lời sau', color: '#22c55e' },
  { id: 'colleague', name: 'Đồng nghiệp', color: '#3b82f6' }
];

export const TAG_COLOR_PALETTE = [
  '#ef4444',
  '#ec4899',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#8b5cf6'
];

// Biểu tượng thẻ phân loại hình ngũ giác ngang chuẩn Zalo
export function CategoryTagIcon({ color = '#3b82f6', size = 16, style = {}, title }) {
  const height = Math.round(size * 0.78);
  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 18 14"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle', ...style }}
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <path
        d="M2.6 1.5H11.55C12.15 1.5 12.71 1.78 13.07 2.26L16.7 6.32C17.08 6.74 17.08 7.26 16.7 7.68L13.07 11.74C12.71 12.22 12.15 12.5 11.55 12.5H2.6C1.72 12.5 1 11.78 1 10.9V3.1C1 2.22 1.72 1.5 2.6 1.5Z"
        fill={color}
      />
    </svg>
  );
}

export default function CategoryTagsModal({ isOpen, tags = DEFAULT_CATEGORY_TAGS, onSave, onClose }) {
  const [draftTags, setDraftTags] = useState([]);
  const [editingColorTagId, setEditingColorTagId] = useState(null);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_COLOR_PALETTE[0]);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const source = Array.isArray(tags) && tags.length > 0 ? tags : DEFAULT_CATEGORY_TAGS;
    setDraftTags(source.map((t) => ({ id: t.id, name: t.name, color: t.color })));
    setEditingColorTagId(null);
    setNewTagName('');
    setNewTagColor(TAG_COLOR_PALETTE[source.length % TAG_COLOR_PALETTE.length]);
    setErrorMsg('');
    setSaving(false);
  }, [isOpen, tags]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleRenameTag = (id, value) => {
    setErrorMsg('');
    setDraftTags((prev) => prev.map((t) => (t.id === id ? { ...t, name: value.slice(0, 30) } : t)));
  };

  const handleRecolorTag = (id, color) => {
    setDraftTags((prev) => prev.map((t) => (t.id === id ? { ...t, color } : t)));
    setEditingColorTagId(null);
  };

  const handleDeleteTag = (id) => {
    if (draftTags.length <= 1) {
      setErrorMsg('Cần giữ lại ít nhất 1 thẻ phân loại.');
      return;
    }
    setErrorMsg('');
    setDraftTags((prev) => prev.filter((t) => t.id !== id));
    if (editingColorTagId === id) setEditingColorTagId(null);
  };

  const handleAddTag = () => {
    const trimmed = newTagName.trim();
    if (!trimmed) {
      setErrorMsg('Vui lòng nhập tên thẻ phân loại mới.');
      return;
    }
    if (draftTags.length >= 20) {
      setErrorMsg('Tối đa 20 thẻ phân loại cho mỗi tài khoản.');
      return;
    }
    const newId = `tag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextList = [...draftTags, { id: newId, name: trimmed.slice(0, 30), color: newTagColor }];
    setDraftTags(nextList);
    setNewTagName('');
    setNewTagColor(TAG_COLOR_PALETTE[nextList.length % TAG_COLOR_PALETTE.length]);
    setErrorMsg('');
  };

  const handleResetDefaults = () => {
    setDraftTags(DEFAULT_CATEGORY_TAGS.map((t) => ({ ...t })));
    setEditingColorTagId(null);
    setErrorMsg('');
  };

  const handleSubmit = async () => {
    const cleaned = draftTags.map((t) => ({
      ...t,
      name: String(t.name || '').trim()
    }));
    if (cleaned.some((t) => !t.name)) {
      setErrorMsg('Tên thẻ phân loại không được để trống.');
      return;
    }
    if (!onSave) {
      onClose();
      return;
    }
    setSaving(true);
    setErrorMsg('');
    const result = await onSave(cleaned);
    setSaving(false);
    if (result && result.ok === false) {
      setErrorMsg(result.error || 'Không thể lưu thẻ phân loại.');
      return;
    }
    onClose();
  };

  return createPortal(
    <div
      style={styles.overlay}
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        style={styles.modal}
        className="anim-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={styles.header}>
          <h3 style={styles.title}>Quản lý thẻ phân loại</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            style={styles.closeBtn}
            className="btn-interactive"
            aria-label="Đóng"
          >
            <FiX size={19} />
          </button>
        </div>

        {/* Body */}
        <div style={styles.body} className="scroll-optimized">
          <p style={styles.subtitle}>
            Nhấn vào biểu tượng màu để đổi màu sắc, sửa trực tiếp tên thẻ hoặc thêm thẻ phân loại mới.
          </p>

          <div style={styles.tagList}>
            {draftTags.map((tag) => {
              const isPickingColor = editingColorTagId === tag.id;
              return (
                <div key={tag.id} style={styles.tagRowWrap}>
                  <div style={styles.tagRow}>
                    <button
                      type="button"
                      title="Đổi màu thẻ"
                      onClick={() => setEditingColorTagId(isPickingColor ? null : tag.id)}
                      style={{
                        ...styles.colorTriggerBtn,
                        borderColor: isPickingColor ? 'var(--primary)' : 'var(--border-color)'
                      }}
                      className="btn-interactive"
                    >
                      <CategoryTagIcon color={tag.color} size={18} />
                    </button>

                    <input
                      type="text"
                      value={tag.name}
                      maxLength={30}
                      onChange={(e) => handleRenameTag(tag.id, e.target.value)}
                      placeholder="Tên thẻ phân loại..."
                      style={styles.tagNameInput}
                    />

                    <button
                      type="button"
                      title={draftTags.length <= 1 ? 'Cần giữ lại ít nhất 1 thẻ' : 'Xóa thẻ phân loại'}
                      disabled={draftTags.length <= 1}
                      onClick={() => handleDeleteTag(tag.id)}
                      style={{
                        ...styles.deleteBtn,
                        opacity: draftTags.length <= 1 ? 0.35 : 0.85,
                        cursor: draftTags.length <= 1 ? 'not-allowed' : 'pointer'
                      }}
                      className="btn-interactive"
                    >
                      <FiTrash2 size={15} />
                    </button>
                  </div>

                  {isPickingColor && (
                    <div style={styles.inlinePalette}>
                      {TAG_COLOR_PALETTE.map((c) => {
                        const active = tag.color.toLowerCase() === c.toLowerCase();
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => handleRecolorTag(tag.id, c)}
                            style={{
                              ...styles.colorDot,
                              backgroundColor: c,
                              boxShadow: active ? `0 0 0 2px var(--bg-secondary), 0 0 0 4px ${c}` : 'none'
                            }}
                            aria-label={`Chọn màu ${c}`}
                          >
                            {active && <FiCheck size={12} color="#ffffff" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Form thêm thẻ mới */}
          <div style={styles.addBox}>
            <div style={styles.addLabel}>Thêm thẻ phân loại mới</div>
            <div style={styles.paletteRow}>
              {TAG_COLOR_PALETTE.map((c) => {
                const active = newTagColor.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewTagColor(c)}
                    style={{
                      ...styles.colorDot,
                      backgroundColor: c,
                      boxShadow: active ? `0 0 0 2px var(--bg-secondary), 0 0 0 4px ${c}` : 'none'
                    }}
                    aria-label={`Màu thẻ mới ${c}`}
                  >
                    {active && <FiCheck size={12} color="#ffffff" />}
                  </button>
                );
              })}
            </div>
            <div style={styles.addInputRow}>
              <div style={styles.previewBadge}>
                <CategoryTagIcon color={newTagColor} size={17} />
              </div>
              <input
                type="text"
                value={newTagName}
                maxLength={30}
                onChange={(e) => {
                  setErrorMsg('');
                  setNewTagName(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Nhập tên thẻ mới (VD: Ưu tiên, Đối tác...)"
                style={styles.addInput}
              />
              <button
                type="button"
                onClick={handleAddTag}
                style={styles.addBtn}
                className="btn-interactive"
              >
                <FiPlus size={15} />
                <span>Thêm</span>
              </button>
            </div>
          </div>

          {errorMsg && <div style={styles.errorBox}>{errorMsg}</div>}
        </div>

        {/* Footer */}
        <div style={styles.footer}>
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving}
            style={styles.resetBtn}
            className="btn-interactive"
            title="Khôi phục 6 thẻ mặc định giống Zalo"
          >
            <FiRotateCcw size={13} />
            <span>Mặc định</span>
          </button>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              style={styles.cancelBtn}
              className="btn-interactive"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              style={{
                ...styles.saveBtn,
                opacity: saving ? 0.7 : 1
              }}
              className="btn-interactive"
            >
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

const styles = {
  overlay: {
    position: 'fixed',
    inset: 0,
    width: '100vw',
    height: 'var(--app-height, 100dvh)',
    backgroundColor: 'rgba(6, 9, 16, 0.68)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    zIndex: 100020,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px'
  },
  modal: {
    width: 'min(440px, 95vw)',
    maxHeight: '84vh',
    backgroundColor: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    borderRadius: '16px',
    boxShadow: '0 22px 54px rgba(0, 0, 0, 0.5)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden'
  },
  header: {
    padding: '16px 20px',
    borderBottom: '1px solid var(--border-color)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  title: {
    margin: 0,
    fontSize: '1rem',
    fontWeight: '700',
    color: 'var(--text-primary)'
  },
  closeBtn: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    border: 'none',
    background: 'var(--bg-surface)',
    color: 'var(--text-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer'
  },
  body: {
    padding: '16px 20px',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    flex: 1
  },
  subtitle: {
    margin: 0,
    fontSize: '0.78rem',
    lineHeight: '1.45',
    color: 'var(--text-secondary)'
  },
  tagList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px'
  },
  tagRowWrap: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px'
  },
  tagRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px'
  },
  colorTriggerBtn: {
    width: '38px',
    height: '36px',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-surface)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0
  },
  tagNameInput: {
    flex: 1,
    minWidth: 0,
    height: '36px',
    padding: '0 12px',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    fontSize: '0.84rem',
    fontWeight: '500'
  },
  deleteBtn: {
    width: '34px',
    height: '36px',
    borderRadius: '10px',
    border: '1px solid transparent',
    background: 'transparent',
    color: 'var(--danger)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  inlinePalette: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '10px',
    padding: '8px 12px',
    borderRadius: '10px',
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-color)'
  },
  colorDot: {
    width: '22px',
    height: '22px',
    borderRadius: '50%',
    border: 'none',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0
  },
  addBox: {
    padding: '12px',
    borderRadius: '12px',
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-color)',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px'
  },
  addLabel: {
    fontSize: '0.78rem',
    fontWeight: '600',
    color: 'var(--text-secondary)'
  },
  paletteRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '10px'
  },
  addInputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px'
  },
  previewBadge: {
    width: '34px',
    height: '36px',
    borderRadius: '9px',
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  addInput: {
    flex: 1,
    minWidth: 0,
    height: '36px',
    padding: '0 11px',
    borderRadius: '9px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-secondary)',
    color: 'var(--text-primary)',
    fontSize: '0.83rem'
  },
  addBtn: {
    height: '36px',
    padding: '0 12px',
    borderRadius: '9px',
    border: '1px solid rgba(99, 102, 241, 0.35)',
    background: 'var(--primary-light)',
    color: 'var(--primary)',
    fontSize: '0.8rem',
    fontWeight: '600',
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    cursor: 'pointer',
    flexShrink: 0
  },
  errorBox: {
    padding: '8px 12px',
    borderRadius: '9px',
    background: 'var(--danger-light)',
    border: '1px solid rgba(244, 63, 94, 0.3)',
    color: 'var(--danger)',
    fontSize: '0.78rem',
    fontWeight: '500'
  },
  footer: {
    padding: '14px 20px',
    borderTop: '1px solid var(--border-color)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px'
  },
  resetBtn: {
    height: '36px',
    padding: '0 11px',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'transparent',
    color: 'var(--text-secondary)',
    fontSize: '0.78rem',
    fontWeight: '500',
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    cursor: 'pointer'
  },
  cancelBtn: {
    height: '36px',
    padding: '0 14px',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    fontSize: '0.82rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  saveBtn: {
    height: '36px',
    padding: '0 16px',
    borderRadius: '10px',
    border: 'none',
    background: 'var(--primary-gradient)',
    color: '#ffffff',
    fontSize: '0.82rem',
    fontWeight: '600',
    cursor: 'pointer'
  }
};
