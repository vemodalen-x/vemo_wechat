import { ApiError } from '../services/client';
const RETURN_KEY = 'mealmeet-profile-return';
export async function recoverProfile(error: unknown, returnTo: string) {
  if (!(error instanceof ApiError) || error.code !== 'PROFILE_REQUIRED') return false;
  try {
    const result = await wx.showModal({
      title: '先认识一下',
      content: '保存昵称后就能回来继续。',
      confirmText: '去完善',
      cancelText: '稍后再说',
    });
    if (result.confirm) {
      wx.setStorageSync(RETURN_KEY, returnTo);
      await wx.switchTab({ url: '/pages/profile/index' });
    }
  } catch {
    wx.showToast({ title: '请到「我的」完善昵称', icon: 'none' });
  }
  return true;
}
export async function resumeAfterProfile() {
  try {
    const target: unknown = wx.getStorageSync(RETURN_KEY);
    wx.removeStorageSync(RETURN_KEY);
    if (typeof target === 'string' && /^\/pages\/(detail|create)\/index(?:\?id=[\w-]+)?$/.test(target))
      await wx.navigateTo({ url: target });
  } catch {
    wx.showToast({ title: '资料已保存，请返回饭局继续', icon: 'none' });
  }
}
