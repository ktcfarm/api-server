import { accountDeletionRepository } from './account-deletion.repository.js';

export class AccountDeletionService {
  async submitWebRequest(payload) {
    return accountDeletionRepository.createWebRequest(payload);
  }

  async listRequests(query) {
    return accountDeletionRepository.listRequests(query);
  }
}

export const accountDeletionService = new AccountDeletionService();
