import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, auditLog, clients, eq, isNull, workspaces } from '@snap5/db';
import type { CreateClientInput } from '@snap5/shared';
import { DbService } from '../db/db.module';
import { PermissionService, UUID_RE } from '../permissions/permission.service';

/** Clients exist only in studio workspaces; team members manage them, the owner deletes. */
@Injectable()
export class ClientsService {
  constructor(
    private readonly db: DbService,
    private readonly permissions: PermissionService,
  ) {}

  private async assertStudio(
    userId: string,
    workspaceId: string,
    roles: ('owner' | 'studio_staff')[],
  ) {
    await this.permissions.assertWorkspace(userId, workspaceId, roles);
    const [ws] = await this.db.asUser(userId, (tx) =>
      tx.select({ type: workspaces.type }).from(workspaces).where(eq(workspaces.id, workspaceId)),
    );
    if (ws?.type !== 'studio')
      throw new BadRequestException('Clients are available for studios only');
  }

  async list(userId: string, workspaceId: string) {
    await this.assertStudio(userId, workspaceId, ['owner', 'studio_staff']);
    return this.db.asUser(userId, (tx) =>
      tx
        .select({
          id: clients.id,
          name: clients.name,
          phone: clients.phone,
          email: clients.email,
          createdAt: clients.createdAt,
        })
        .from(clients)
        .where(and(eq(clients.workspaceId, workspaceId), isNull(clients.deletedAt)))
        .orderBy(asc(clients.name)),
    );
  }

  async create(userId: string, workspaceId: string, input: CreateClientInput) {
    await this.assertStudio(userId, workspaceId, ['owner', 'studio_staff']);
    return this.db.asUser(userId, async (tx) => {
      const [c] = await tx
        .insert(clients)
        .values({
          workspaceId,
          name: input.name,
          phone: input.phone ?? null,
          email: input.email ?? null,
        })
        .returning({
          id: clients.id,
          name: clients.name,
          phone: clients.phone,
          email: clients.email,
        });
      await tx.insert(auditLog).values({
        workspaceId,
        actorUserId: userId,
        action: 'client.create',
        entityType: 'client',
        entityId: c!.id,
      });
      return c!;
    });
  }

  async update(
    userId: string,
    workspaceId: string,
    clientId: string,
    input: Partial<CreateClientInput>,
  ) {
    await this.assertStudio(userId, workspaceId, ['owner', 'studio_staff']);
    if (!UUID_RE.test(clientId)) throw new NotFoundException();
    const [c] = await this.db.asUser(userId, (tx) =>
      tx
        .update(clients)
        .set(input)
        .where(
          and(
            eq(clients.id, clientId),
            eq(clients.workspaceId, workspaceId),
            isNull(clients.deletedAt),
          ),
        )
        .returning({
          id: clients.id,
          name: clients.name,
          phone: clients.phone,
          email: clients.email,
        }),
    );
    if (!c) throw new NotFoundException();
    return c;
  }

  async remove(userId: string, workspaceId: string, clientId: string) {
    await this.assertStudio(userId, workspaceId, ['owner']);
    if (!UUID_RE.test(clientId)) throw new NotFoundException();
    await this.db.asUser(userId, async (tx) => {
      const r = await tx
        .update(clients)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(clients.id, clientId),
            eq(clients.workspaceId, workspaceId),
            isNull(clients.deletedAt),
          ),
        )
        .returning({ id: clients.id });
      if (!r.length) throw new NotFoundException();
      await tx.insert(auditLog).values({
        workspaceId,
        actorUserId: userId,
        action: 'client.delete',
        entityType: 'client',
        entityId: clientId,
      });
    });
  }
}
