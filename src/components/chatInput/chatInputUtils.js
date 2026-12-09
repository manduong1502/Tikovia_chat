export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Giữ nguyên 100% độ phân giải và định dạng gốc của tệp ảnh (không thu nhỏ Canvas, không nén JPEG mất chi tiết)
export const compressImage = async (file) => file;

// Định dạng thời gian giây sang mm:ss
export const formatTime = (secs) => {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};
