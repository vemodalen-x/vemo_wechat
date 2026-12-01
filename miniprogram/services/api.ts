import { cloudTransport } from '../platform/transport';
import { createApiClient } from './client';
export const rpc = createApiClient(cloudTransport);
