import { waitlistRepository } from './waitlist.repository.js';

export class WaitlistService {
  async joinWaitlist(payload) {
    return waitlistRepository.upsertEntry(payload);
  }

  async listWaitlist(query) {
    return waitlistRepository.listEntries(query);
  }
}

export const waitlistService = new WaitlistService();
