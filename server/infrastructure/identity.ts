import { createHash } from 'node:crypto';
import { DEFAULT_VIBE } from '../../shared/policy';
import type { Dependencies } from '../application/ports';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const eventIdentity: Dependencies['identity'] = {
  eventId: (actor, request) => hash(`${actor}:${request}`),
  fingerprint: (event) => {
    const { vibe, ...fields } = event;
    return hash(JSON.stringify(!vibe || vibe === DEFAULT_VIBE ? fields : { ...fields, vibe }));
  },
};
