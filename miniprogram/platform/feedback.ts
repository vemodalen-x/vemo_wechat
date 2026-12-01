import { message } from '../services/client';
export function showError(error: unknown) {
  wx.showModal({ title: '稍等一下', content: message(error), showCancel: false });
}
export async function confirm(content: string) {
  return (await wx.showModal({ title: '请确认', content, confirmColor: '#245941' })).confirm;
}
