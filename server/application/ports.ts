import type { ListInput, MineTab, Profile, EventInput } from '../../shared/contracts';
import type { MealEvent } from '../domain/model';
export interface Query extends ListInput {
  userId?: string;
  tab?: MineTab;
  now: number;
}
export interface ProfileRepository {
  profile(actor: string): Promise<Profile | null>;
  saveProfile(actor: string, profile: Profile): Promise<void>;
}
export interface EventRepository {
  get(id: string): Promise<MealEvent | null>;
  list(query: Query): Promise<MealEvent[]>;
  create(event: MealEvent): Promise<MealEvent>;
  mutate(id: string, operation: (event: MealEvent) => void): Promise<MealEvent>;
}
export type ContentGuard = (actor: string, text: string) => Promise<void>;
export interface Dependencies {
  events: EventRepository;
  profiles: ProfileRepository;
  moderate: ContentGuard;
  clock: () => number;
  identity: { eventId(actor: string, request: string): string; fingerprint(event: EventInput): string };
}
