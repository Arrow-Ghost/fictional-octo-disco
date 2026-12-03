export interface Profile {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
}

export interface AuditEntry {
  id: string;
  action: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export interface NewAuditEntry {
  userId: string | null;
  action: string;
  ip?: string | null;
  userAgent?: string | null;
  meta?: Record<string, string | number | boolean>;
}

export interface FaceRecord {
  id: string;
  label: string;
  createdAt: Date;
}

export interface FaceMatch {
  id: string;
  label: string;
  /** Cosine distance: 0 means identical direction, 2 means opposite. */
  distance: number;
}

/**
 * Every method takes the user id from the verified token, never from the request body or URL.
 * Per-record methods (deleteFace) filter by BOTH the record id and the owner, so one user can
 * never touch another user's rows (no IDOR).
 */
export interface Repo {
  upsertProfile(id: string, email: string): Promise<Profile>;
  updateDisplayName(id: string, displayName: string): Promise<Profile>;
  addAudit(entry: NewAuditEntry): Promise<void>;
  listAudit(userId: string, limit: number): Promise<AuditEntry[]>;
  addFace(userId: string, label: string, embedding: number[]): Promise<FaceRecord>;
  listFaces(userId: string): Promise<FaceRecord[]>;
  deleteFace(userId: string, faceId: string): Promise<boolean>;
  findSimilarFaces(userId: string, embedding: number[], limit: number): Promise<FaceMatch[]>;
  close?(): Promise<void>;
}
