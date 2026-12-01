import { CLOUD_ENV } from '../config';
import { ApiError, type Transport } from '../services/client';
export const cloudTransport: Transport = {
  async send(action, data) {
    if (!CLOUD_ENV) throw new ApiError('CONFIGURATION', '服务尚未开放，请稍后再来');
    return (await wx.cloud.callFunction({ name: 'mealmeet', data: { action, data } })).result;
  },
};
