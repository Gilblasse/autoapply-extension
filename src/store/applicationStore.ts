import { db } from './db';
import type { GeneratedApplication, ApplicationStatus } from '@/types';

export const applicationStore = {
  async add(application: Omit<GeneratedApplication, 'id'>): Promise<number> {
    return db.applications.add(application as GeneratedApplication);
  },

  async get(id: number): Promise<GeneratedApplication | undefined> {
    return db.applications.get(id);
  },

  async getByJobId(jobId: number): Promise<GeneratedApplication | undefined> {
    return db.applications.where('jobId').equals(jobId).first();
  },

  async getAll(): Promise<GeneratedApplication[]> {
    return db.applications.orderBy('createdAt').reverse().toArray();
  },

  async getByStatus(status: ApplicationStatus): Promise<GeneratedApplication[]> {
    return db.applications.where('status').equals(status).toArray();
  },

  async getPendingReview(): Promise<GeneratedApplication[]> {
    return db.applications.where('status').equals('pending_review').toArray();
  },

  async updateStatus(id: number, status: ApplicationStatus): Promise<void> {
    const updates: Partial<GeneratedApplication> = { status };
    if (status === 'approved') {
      updates.reviewedAt = Date.now();
    }
    await db.applications.update(id, updates);
  },

  async update(id: number, updates: Partial<GeneratedApplication>): Promise<void> {
    await db.applications.update(id, updates);
  },

  async getCount(): Promise<number> {
    return db.applications.count();
  },

  async getPendingCount(): Promise<number> {
    return db.applications.where('status').equals('pending_review').count();
  },

  async clear(): Promise<void> {
    await db.applications.clear();
  },

  async delete(id: number): Promise<void> {
    await db.applications.delete(id);
  },
};
