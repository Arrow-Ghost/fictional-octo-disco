import { randomUUID } from "node:crypto";
import type { AuditEntry, FaceMatch, FaceRecord, NewAuditEntry, Profile, Repo } from "./types.js";
import { cosineDistance, toVectorLiteral } from "./vector.js";

interface StoredFace extends FaceRecord {
  userId: string;
  embedding: number[];
}
interface StoredAudit extends AuditEntry {
  userId: string | null;
}

/** In-memory repository for tests and no-database local demos. Data is lost when the process stops. */
export class MemoryRepo implements Repo {
  private profiles = new Map<string, Profile>();
  private faces: StoredFace[] = [];
  private audits: StoredAudit[] = [];

  async upsertProfile(id: string, email: string): Promise<Profile> {
    const existing = this.profiles.get(id);
    if (existing) {
      existing.email = email;
      return { ...existing };
    }
    const created: Profile = { id, email, displayName: null, createdAt: new Date() };
    this.profiles.set(id, created);
    return { ...created };
  }

  async updateDisplayName(id: string, displayName: string): Promise<Profile> {
    const p = this.profiles.get(id);
    if (!p) throw new Error("Profile not found");
    p.displayName = displayName;
    return { ...p };
  }

  async addAudit(entry: NewAuditEntry): Promise<void> {
    this.audits.push({
      id: randomUUID(),
      userId: entry.userId,
      action: entry.action,
      ip: entry.ip ?? null,
      userAgent: entry.userAgent ?? null,
      createdAt: new Date(),
    });
  }

  async listAudit(userId: string, limit: number): Promise<AuditEntry[]> {
    return this.audits
      .filter((a) => a.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(({ userId: _u, ...rest }) => rest);
  }

  async addFace(userId: string, label: string, embedding: number[]): Promise<FaceRecord> {
    toVectorLiteral(embedding); // same validation as the database path
    const face: StoredFace = { id: randomUUID(), userId, label, embedding: [...embedding], createdAt: new Date() };
    this.faces.push(face);
    return { id: face.id, label: face.label, createdAt: face.createdAt };
  }

  async listFaces(userId: string): Promise<FaceRecord[]> {
    return this.faces.filter((f) => f.userId === userId).map(({ id, label, createdAt }) => ({ id, label, createdAt }));
  }

  async deleteFace(userId: string, faceId: string): Promise<boolean> {
    const before = this.faces.length;
    this.faces = this.faces.filter((f) => !(f.id === faceId && f.userId === userId));
    return this.faces.length < before;
  }

  async findSimilarFaces(userId: string, embedding: number[], limit: number): Promise<FaceMatch[]> {
    return this.faces
      .filter((f) => f.userId === userId)
      .map((f) => ({ id: f.id, label: f.label, distance: cosineDistance(f.embedding, embedding) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, limit);
  }
}
