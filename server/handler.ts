import type { Action, Result } from '../shared/contracts';
import type { MealService } from './service';
import { DomainError } from './errors';
import { object, string } from './validation';
export function handler(service: MealService, identity: () => string) {
  return async (request: unknown): Promise<Result<unknown>> => {
    try {
      const body = object(request);
      const action = string(body.action, '操作', 1, 30) as Action;
      return { ok: true, data: await service.execute(action, body.data ?? {}, identity()) };
    } catch (error) {
      if (error instanceof DomainError)
        return { ok: false, error: { code: error.code, message: error.message } };
      console.error(
        'mealmeet: unexpected request failure',
        error instanceof Error ? error.name : 'unknown',
      );
      return { ok: false, error: { code: 'INTERNAL', message: '服务暂时不可用，请重试' } };
    }
  };
}
