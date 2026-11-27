import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { TRIAL_DAYS, TRIAL_STORAGE_BYTES } from '@snap5/shared';
import { sql } from '@snap5/db';
import { DbService, type AppTx } from '../db/db.module';

export interface QuotaInfo {
  usedBytes: number;
  limitBytes: number;
}

/**
 * Storage quota (CLAUDE.md: checked BEFORE an upload URL is issued; originals
 * only). Sprint 5 extends limitBytes() with purchased plans.
 */
@Injectable()
export class QuotaService {
  /**
   * Paid storage (active or grace plans). A workspace that has never paid gets
   * the trial allowance for TRIAL_DAYS; after that, nothing until it buys a plan.
   */
  async limitBytes(tx: AppTx, workspaceId: string): Promise<number> {
    const [p] = await DbService.rows<{
      storage_bytes: string;
      ever_paid: boolean;
      created_at: string;
    }>(
      tx,
      sql`select storage_bytes, ever_paid, created_at from app.workspace_plan(${workspaceId}::uuid)`,
    );
    if (!p) return 0;
    const paid = Number(p.storage_bytes);
    if (paid > 0) return paid;
    const inTrial = !p.ever_paid && Date.now() - Date.parse(p.created_at) < TRIAL_DAYS * 86_400_000;
    return inTrial ? TRIAL_STORAGE_BYTES : 0;
  }

  async info(tx: AppTx, workspaceId: string): Promise<QuotaInfo> {
    const [row] = await DbService.rows<{ b: string | null }>(
      tx,
      sql`select app.workspace_usage_bytes(${workspaceId}::uuid) as b`,
    );
    return { usedBytes: Number(row?.b ?? 0), limitBytes: await this.limitBytes(tx, workspaceId) };
  }

  /** Per-workspace transaction lock shared by uploads and restores. */
  async lock(tx: AppTx, workspaceId: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 42))`);
  }

  /**
   * Reserve `bytes` for an upload. Takes a per-workspace transaction lock so
   * concurrent uploads cannot both squeeze under the limit. Call inside the
   * same transaction that inserts the pending photo row.
   */
  async reserve(tx: AppTx, workspaceId: string, bytes: number) {
    await this.lock(tx, workspaceId);
    const { usedBytes, limitBytes } = await this.info(tx, workspaceId);
    if (usedBytes + bytes > limitBytes) {
      throw new HttpException(
        {
          statusCode: 413,
          code: 'quota_exceeded',
          message: 'Storage is full. Upgrade your plan to upload more.',
          usedBytes,
          limitBytes,
        },
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
  }
}
