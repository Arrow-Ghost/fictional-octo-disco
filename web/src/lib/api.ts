import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from "@reduxjs/toolkit/query/react";
import { apiBase, supabase } from "./supabase";

export interface AuditEvent {
  id: string;
  action: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  meta?: Record<string, unknown> | null;
}

export interface Me {
  user: { id: string; email: string | null; aal: "aal1" | "aal2"; sessionExpiresAt: number };
  profile: { displayName: string | null; createdAt: string };
}

export interface Control {
  id: string;
  title: string;
  status: "active" | "demo";
  detail: string;
}

export interface RouteResult {
  distanceMeters: number;
  bearingDegrees: number;
  direction: string;
  walkingMinutes: number;
}

export interface ImageAnalysis {
  service: "detection" | "safety";
  status: "model_not_connected" | "ok";
  supports: string[];
  detections?: unknown[];
  hazards?: unknown[];
  image: { width: number; height: number; bytes: number; brightness: number; dominant: [number, number, number] };
  pipeline: { originalType: string; originalBytes: number; sanitizedBytes: number; reencodedAs: string; metadataStripped: boolean };
}

const rawBase = fetchBaseQuery({
  baseUrl: apiBase,
  prepareHeaders: async (headers) => {
    const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
    if (data.session) headers.set("Authorization", `Bearer ${data.session.access_token}`);
    return headers;
  },
});

const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extra) => {
  const result = await rawBase(args, api, extra);
  if (result.error?.status === 401) void supabase?.auth.refreshSession(); // token may have just expired
  return result;
};

/** Pulls the API's `{ error: { message } }` out of an RTK Query error, with a safe fallback. */
export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  const e = err as { status?: unknown; data?: { error?: { message?: unknown } } } | undefined;
  if (e?.status === "FETCH_ERROR") return "Can't reach the API gateway. Is it running?";
  if (e?.status === 429) return "Too many requests — slow down for a moment.";
  const msg = e?.data?.error?.message;
  return typeof msg === "string" && msg.length < 200 ? msg : fallback;
}

export const api = createApi({
  reducerPath: "api",
  baseQuery,
  tagTypes: ["Me", "Audit"],
  endpoints: (b) => ({
    getMe: b.query<Me, void>({ query: () => "/api/me", providesTags: ["Me"] }),
    patchMe: b.mutation<unknown, { displayName: string }>({
      query: (body) => ({ url: "/api/me", method: "PATCH", body }),
      invalidatesTags: ["Me", "Audit"],
    }),
    getAudit: b.query<{ events: AuditEvent[] }, number | void>({
      query: (limit) => `/api/audit?limit=${limit ?? 20}`,
      providesTags: ["Audit"],
    }),
    getPosture: b.query<{ generatedAt: string; controls: Control[] }, void>({ query: () => "/api/security/posture" }),
    route: b.mutation<RouteResult, { from: { lat: number; lng: number }; to: { lat: number; lng: number } }>({
      query: (body) => ({ url: "/api/navigation/route", method: "POST", body }),
    }),
    analyze: b.mutation<ImageAnalysis, { service: "detection" | "safety"; file: File }>({
      query: ({ service, file }) => {
        const body = new FormData();
        body.append("image", file);
        return { url: service === "detection" ? "/api/detection/analyze" : "/api/safety/scan", method: "POST", body };
      },
      invalidatesTags: ["Audit"],
    }),
  }),
});

export const { useGetMeQuery, usePatchMeMutation, useGetAuditQuery, useGetPostureQuery, useRouteMutation, useAnalyzeMutation } = api;
