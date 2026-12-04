import type { EventBus } from '../domain/events';
import type { Store } from '../domain/store';

export interface Deps {
  store: Store;
  bus: EventBus;
}
