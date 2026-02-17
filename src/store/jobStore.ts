import { db } from './db';
import type { DiscoveredJob, JobStatus, JobSource } from '@/types';

export const jobStore = {
  async add(job: Omit<DiscoveredJob, 'id'>): Promise<number> {
    return db.jobs.add(job as DiscoveredJob);
  },

  async addMany(jobs: Omit<DiscoveredJob, 'id'>[]): Promise<void> {
    await db.jobs.bulkAdd(jobs as DiscoveredJob[]);
  },

  async get(id: number): Promise<DiscoveredJob | undefined> {
    return db.jobs.get(id);
  },

  async getAll(): Promise<DiscoveredJob[]> {
    return db.jobs.orderBy('discoveredAt').reverse().toArray();
  },

  async getByStatus(status: JobStatus): Promise<DiscoveredJob[]> {
    return db.jobs.where('status').equals(status).toArray();
  },

  async getBySource(source: JobSource): Promise<DiscoveredJob[]> {
    return db.jobs.where('source').equals(source).toArray();
  },

  async getAboveThreshold(threshold: number): Promise<DiscoveredJob[]> {
    return db.jobs.where('matchScore').aboveOrEqual(threshold).toArray();
  },

  async updateStatus(id: number, status: JobStatus, errorMessage?: string): Promise<void> {
    await db.jobs.update(id, { status, errorMessage });
  },

  async exists(url: string): Promise<boolean> {
    const count = await db.jobs.where('url').equals(url).count();
    return count > 0;
  },

  async getCount(): Promise<number> {
    return db.jobs.count();
  },

  async getCountByStatus(status: JobStatus): Promise<number> {
    return db.jobs.where('status').equals(status).count();
  },

  async clear(): Promise<void> {
    await db.jobs.clear();
  },

  async delete(id: number): Promise<void> {
    await db.jobs.delete(id);
  },
};
