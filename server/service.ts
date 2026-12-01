import type { Action, Api } from '../shared/contracts';
import type { Dependencies } from './application/ports';
import { eventUseCases } from './application/events';
import { participationUseCases } from './application/participation';
import { queryUseCases } from './application/queries';
import { profileUseCases } from './application/profiles';
import { check } from './errors';
import { object } from './validation';
type Handlers = { [K in Action]: (input: unknown, actor: string) => Promise<Api[K]['output']> };
export class MealService {
  private readonly handlers: Handlers;
  constructor(deps: Dependencies) {
    this.handlers = {
      ...profileUseCases(deps.profiles, deps.moderate),
      ...queryUseCases(deps.events, deps.clock),
      ...eventUseCases(deps),
      ...participationUseCases(deps),
    };
  }
  async execute<K extends Action>(action: K, input: unknown, actor: string): Promise<Api[K]['output']> {
    check(
      typeof actor === 'string' && /^[\w-]{1,128}$/.test(actor),
      'UNAUTHORIZED',
      '请通过微信小程序登录',
    );
    check(Object.hasOwn(this.handlers, action), 'INVALID_ACTION', '未知操作');
    return this.handlers[action](object(input), actor);
  }
}
