import type { EventInput, Member } from '../../shared/contracts';
export interface MealEvent extends EventInput {
  _id: string;
  ownerId: string;
  ownerName: string;
  state: 'active' | 'cancelled';
  revision: number;
  createFingerprint: string;
  members: Member[];
  participants: string[];
  createdAt: number;
  updatedAt: number;
}
