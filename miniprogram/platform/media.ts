import type { EventView } from '@mealmeet/shared/contracts';
export async function chooseRestaurant(latitude = 1.3521, longitude = 103.8198) {
  const place = await wx.chooseLocation({ latitude, longitude });
  if (!place.name || !place.address) throw new Error('请选择带有名称和地址的餐厅');
  return place;
}
export function navigateToRestaurant(event: EventView) {
  return wx.openLocation({
    name: event.restaurant,
    address: event.address,
    latitude: event.latitude,
    longitude: event.longitude,
    scale: 16,
  });
}
export const copyLink = (data: string) => wx.setClipboardData({ data });
export async function uploadAvatar(actor: string, filePath: string) {
  const info = await new Promise<WechatMiniprogram.GetFileInfoSuccessCallbackResult>((success, fail) =>
    wx.getFileSystemManager().getFileInfo({ filePath, success, fail }),
  );
  if (info.size > 2 * 1024 * 1024) throw new Error('请选择小于 2 MB 的头像');
  return (await wx.cloud.uploadFile({ cloudPath: `avatars/${actor}/${Date.now()}.png`, filePath }))
    .fileID;
}
