import { phdTfApi } from './api';
import { PHD_RWC_DAYS } from './phd';

const file = w => (w.file ? w.file.fileName : w.link ? 'Link only' : 'No file uploaded');

// What is sent on from the demands, and the hard copies that come back. can(w): the demand can go; all: they go together, nothing is
// ticked; hint(w): beside its name
export const PHD_TF_SEND = {
  rwc: {
    title: 'Send to Research Work Coordinator', about: `These go together as one request, with ${PHD_RWC_DAYS} days to complete all of them.`, action: 'Send', noteLabel: 'Note for the Research Work Coordinator', all: true,
    can: w => w.canSend.includes('rwc'), run: (id, _items, note) => phdTfApi.sendToRwc(id, note), done: 'Sent to the Research Work Coordinator',
  },
  publisher: {
    title: 'Send to Publisher 1', about: 'Tick what you sent to Publisher 1 outside the CRM. The time is saved now. It should be back in 2 to 3 days.', action: 'Mark as sent',
    can: w => w.canSend.includes('publisher'), run: (id, items) => phdTfApi.sendOut(id, 'publisher', items), done: 'Marked as sent to Publisher 1',
  },
  printer: {
    title: 'Send to Publisher 2 for hard copies', about: 'Tick what you sent for hard copies outside the CRM. The time is saved now. It should be back in 1 to 2 days.', action: 'Mark as sent', hint: file,
    can: w => w.canSend.includes('printer'), run: (id, items) => phdTfApi.sendOut(id, 'printer', items), done: 'Marked as sent to Publisher 2',
  },
  received: {
    title: 'Hard copies received', about: 'Tick the hard copies you received from Publisher 2. The time is saved now.', action: 'Mark as received',
    can: w => !!w.printer && !w.printer.receivedAt, run: (id, items) => phdTfApi.received(id, items), done: 'Hard copies marked as received',
  },
};
