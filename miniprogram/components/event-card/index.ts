import type { PresentedEvent } from '../../view-models/event';
Component({
  properties: {
    event: { type: Object, value: {} as Partial<PresentedEvent> },
    showStatus: { type: Boolean, value: false },
  },
  methods: {
    open() {
      this.triggerEvent('open', { id: this.data.event.id });
    },
  },
});
