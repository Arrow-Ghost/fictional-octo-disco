import express from "express";
import { createServiceApp } from "./common.js";
import { parsed, routeSchema, validate } from "../security/validation.js";

interface Point {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_000;
const WALKING_SPEED_MS = 1.4;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;
const COMPASS = ["North", "North-east", "East", "South-east", "South", "South-west", "West", "North-west"] as const;

/** Great-circle distance and initial bearing between two coordinates, plus a walking estimate. */
export function computeRoute(from: Point, to: Point) {
  const phi1 = toRad(from.lat);
  const phi2 = toRad(to.lat);
  const dPhi = toRad(to.lat - from.lat);
  const dLambda = toRad(to.lng - from.lng);

  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  const distance = 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const bearing = (toDeg(Math.atan2(y, x)) + 360) % 360;

  return {
    service: "navigation" as const,
    distanceMeters: Math.round(distance),
    bearingDegrees: Math.round(bearing * 10) / 10,
    direction: COMPASS[Math.round(bearing / 45) % 8] ?? "North",
    walkingMinutes: Math.max(1, Math.ceil(distance / WALKING_SPEED_MS / 60)),
  };
}

export function createNavigationApp(secret: string) {
  return createServiceApp("navigation", secret, (app) => {
    app.use(express.json({ limit: "4kb" }));
    app.post("/route", validate(routeSchema, "body"), (_req, res) => {
      const { from, to } = parsed<{ from: Point; to: Point }>(res);
      res.json(computeRoute(from, to));
    });
  });
}
