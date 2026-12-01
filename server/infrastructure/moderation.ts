import { DomainError, check } from '../errors';
import type { ContentGuard } from '../application/ports';
import type { CloudSdk } from './cloud-sdk';
export function contentGuard(cloud: CloudSdk): ContentGuard {
  return async (actor, text) => {
    let verdict: string | undefined;
    try {
      const response = await cloud.openapi.security.msgSecCheck({
        openid: actor,
        version: 2,
        scene: 2,
        content: text,
      });
      verdict = response.result?.suggest;
    } catch {
      throw new DomainError('MODERATION_UNAVAILABLE', '内容检查暂时不可用，请稍后重试');
    }
    check(verdict === 'pass', 'CONTENT_REJECTED', '内容未通过安全检查，请修改后重试');
  };
}
