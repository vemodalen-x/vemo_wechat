import sdk from 'wx-server-sdk';
import type { CloudSdk } from './infrastructure/cloud-sdk';
import { MealService } from './service';
import { handler } from './handler';
import { CloudRepository } from './infrastructure/cloud-repository';
import { eventIdentity } from './infrastructure/identity';
import { contentGuard } from './infrastructure/moderation';
// The SDK omits throwOnNotFound from its config types and types transactions as any.
const cloud = sdk as unknown as CloudSdk;
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const repository = new CloudRepository(cloud.database({ throwOnNotFound: false }));
const service = new MealService({
  events: repository,
  profiles: repository,
  clock: Date.now,
  identity: eventIdentity,
  moderate: contentGuard(cloud),
});
export const main = handler(service, () => cloud.getWXContext().OPENID);
