import type { Action, Api } from '@mealmeet/shared/contracts';
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
export interface Transport {
  send(action: Action, data: unknown): Promise<unknown>;
}
export function createApiClient(transport: Transport) {
  return async <K extends Action>(action: K, input: Api[K]['input']): Promise<Api[K]['output']> => {
    let result: unknown;
    try {
      result = await transport.send(action, input);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError('NETWORK', '未收到服务响应，请检查网络后重试');
    }
    if (result && typeof result === 'object' && 'ok' in result) {
      if (result.ok === true && 'data' in result) return result.data as Api[K]['output'];
      if (result.ok === false && 'error' in result) {
        const error = result.error;
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          'message' in error &&
          typeof error.code === 'string' &&
          typeof error.message === 'string'
        )
          throw new ApiError(error.code, error.message);
      }
    }
    throw new ApiError('PROTOCOL', '服务响应异常，请稍后重试');
  };
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : '操作未完成，请稍后重试';
