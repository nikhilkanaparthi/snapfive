import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { TRIAL_STORAGE_BYTES } from '@snap5/shared';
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
  async limitBytes(_tx: AppTx, _workspaceId: string): Promise<number> {
    return TRIAL_STORAGE_BYTES;
  }

  async info(tx: AppTx, workspaceId: string): Promise<QuotaInfo> {
    const [row] = await DbService.rows<{ b: string | null }>(
      tx,
      sql`select app.workspace_usage_bytes(${workspaceId}::uuid) as b`,
    );
    return { usedBytes: Number(row?.b ?? 0), limitBytes: await this.limitBytes(tx, workspaceId) };
  }

  /**
   * Reserve `bytes` for an upload. Takes a per-workspace transaction lock so
   * concurrent uploads cannot both squeeze under the limit. Call inside the
   * same transaction that inserts the pending photo row.
   */
  async reserve(tx: AppTx, workspaceId: string, bytes: number) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 42))`);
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
