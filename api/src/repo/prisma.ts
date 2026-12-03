import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import type { AuditEntry, FaceMatch, FaceRecord, NewAuditEntry, Profile, Repo } from "./types.js";
import { toVectorLiteral } from "./vector.js";

/**
 * Postgres repository.
 *
 * SQL injection defence: no query in this file is built by string concatenation.
 *  - Prisma Client methods always send values as bound parameters.
 *  - The few raw queries use the tagged-template form ($queryRaw`...${value}...`), which also binds every
 *    ${value} as a parameter. The unsafe variants ($queryRawUnsafe / $executeRawUnsafe) are never used.
 */
export function createPrismaRepo(databaseUrl: string): Repo {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

  const toProfile = (p: { id: string; email: string; displayName: string | null; createdAt: Date }): Profile => ({
    id: p.id,
    email: p.email,
    displayName: p.displayName,
    createdAt: p.createdAt,
  });

  return {
    async upsertProfile(id, email) {
      const p = await prisma.profile.upsert({ where: { id }, create: { id, email }, update: { email } });
      return toProfile(p);
    },

    async updateDisplayName(id, displayName) {
      const p = await prisma.profile.update({ where: { id }, data: { displayName } });
      return toProfile(p);
    },

    async addAudit(entry: NewAuditEntry) {
      await prisma.auditLog.create({
        data: {
          userId: entry.userId,
          action: entry.action,
          ip: entry.ip ?? null,
          userAgent: entry.userAgent?.slice(0, 300) ?? null,
          ...(entry.meta ? { meta: entry.meta } : {}),
        },
      });
    },

    async listAudit(userId, limit): Promise<AuditEntry[]> {
      const rows = await prisma.auditLog.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: limit,
        select: { id: true, action: true, ip: true, userAgent: true, createdAt: true },
      });
      return rows;
    },

    async addFace(userId, label, embedding): Promise<FaceRecord> {
      const id = randomUUID();
      const vector = toVectorLiteral(embedding);
      await prisma.$executeRaw`
        INSERT INTO face_embeddings (id, user_id, label, embedding)
        VALUES (${id}::uuid, ${userId}::uuid, ${label}, ${vector}::vector)`;
      return { id, label, createdAt: new Date() };
    },

    async listFaces(userId): Promise<FaceRecord[]> {
      return prisma.faceEmbedding.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { id: true, label: true, createdAt: true },
      });
    },

    async deleteFace(userId, faceId) {
      // Filtering on the owner as well as the id is what prevents IDOR.
      const result = await prisma.faceEmbedding.deleteMany({ where: { id: faceId, userId } });
      return result.count > 0;
    },

    async findSimilarFaces(userId, embedding, limit): Promise<FaceMatch[]> {
      const vector = toVectorLiteral(embedding);
      const rows = await prisma.$queryRaw<Array<{ id: string; label: string; distance: number }>>`
        SELECT id::text AS id, label, (embedding <=> ${vector}::vector)::float8 AS distance
        FROM face_embeddings
        WHERE user_id = ${userId}::uuid
        ORDER BY embedding <=> ${vector}::vector
        LIMIT ${limit}`;
      return rows.map((r) => ({ id: r.id, label: r.label, distance: Number(r.distance) }));
    },

    async close() {
      await prisma.$disconnect();
    },
  };
}
