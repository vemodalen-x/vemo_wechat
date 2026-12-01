import type { EventView } from '../../shared/contracts';
import { DEFAULT_VIBE } from '../../shared/policy';
import { confirmedCount } from '../domain/event';
import type { MealEvent } from '../domain/model';
export function eventView(e: MealEvent, actor: string): EventView {
  return {
    id: e._id,
    revision: e.revision,
    title: e.title,
    description: e.description,
    restaurant: e.restaurant,
    address: e.address,
    region: e.region,
    latitude: e.latitude,
    longitude: e.longitude,
    startAt: e.startAt,
    endAt: e.endAt,
    capacity: e.capacity,
    budget: e.budget,
    payment: e.payment,
    vibe: e.vibe ?? DEFAULT_VIBE,
    state: e.state,
    ownerName: e.ownerName,
    isOwner: e.ownerId === actor,
    confirmed: confirmedCount(e),
    pending: e.members.filter((m) => m.status === 'pending').length,
    myStatus:
      e.ownerId === actor ? 'organizer' : (e.members.find((m) => m.userId === actor)?.status ?? 'none'),
  };
}
