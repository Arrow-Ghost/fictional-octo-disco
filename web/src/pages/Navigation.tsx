import { Footprints, LocateFixed, Navigation2, Route } from "lucide-react";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { PageHeader } from "../components/Layout";
import { Banner, Button, Card, Field } from "../components/ui";
import { errorMessage, useRouteMutation } from "../lib/api";
import { formatDistance } from "../lib/hooks";
import { check } from "../lib/validators";
import { useAppDispatch } from "../store";
import { toast } from "../store/uiSlice";

const PRESETS = [
  { name: "VIT Vellore", lat: "12.9692", lng: "79.1559" },
  { name: "Chennai Central", lat: "13.0827", lng: "80.2707" },
  { name: "Bengaluru", lat: "12.9716", lng: "77.5946" },
  { name: "Delhi", lat: "28.6139", lng: "77.2090" },
];

const coord = (min: number, max: number, name: string) =>
  z.string().trim().min(1, `Enter ${name}`).refine((v) => /^-?\d+(\.\d+)?$/.test(v) && Number(v) >= min && Number(v) <= max, `${name} must be between ${min} and ${max}`);

const schema = z.object({
  fromLat: coord(-90, 90, "latitude"), fromLng: coord(-180, 180, "longitude"),
  toLat: coord(-90, 90, "latitude"), toLng: coord(-180, 180, "longitude"),
});
type K = "fromLat" | "fromLng" | "toLat" | "toLng";

function Compass({ bearing, direction }: { bearing: number; direction: string }) {
  return (
    <div className="compass">
      <svg viewBox="0 0 200 200" role="img" aria-label={`Heading ${bearing} degrees, ${direction}`}>
        <circle cx="100" cy="100" r="92" className="c-ring" />
        <circle cx="100" cy="100" r="70" className="c-ring faint" />
        {Array.from({ length: 36 }, (_, i) => (
          <line key={i} x1="100" y1="10" x2="100" y2={i % 9 === 0 ? 22 : 16} className="tick" transform={`rotate(${i * 10} 100 100)`} />
        ))}
        <text x="100" y="40" className="c-label">N</text>
        <text x="168" y="106" className="c-label sm">E</text>
        <text x="100" y="172" className="c-label sm">S</text>
        <text x="32" y="106" className="c-label sm">W</text>
        <g transform={`rotate(${bearing} 100 100)`} className="needle">
          <path d="M100 38 L112 100 L100 92 L88 100 Z" className="needle-tip" />
          <path d="M100 162 L112 100 L100 108 L88 100 Z" className="needle-tail" />
        </g>
        <circle cx="100" cy="100" r="6" className="hub" />
      </svg>
    </div>
  );
}

export default function NavigationPage() {
  const dispatch = useAppDispatch();
  const [form, setForm] = useState<Record<K, string>>({ fromLat: PRESETS[0]!.lat, fromLng: PRESETS[0]!.lng, toLat: PRESETS[1]!.lat, toLng: PRESETS[1]!.lng });
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const [run, { data, isLoading, error, reset }] = useRouteMutation();
  const set = (k: K) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const preset = (side: "from" | "to", p: (typeof PRESETS)[number]) => setForm({ ...form, [`${side}Lat`]: p.lat, [`${side}Lng`]: p.lng });

  const locate = () => {
    if (!navigator.geolocation) return dispatch(toast("error", "Location isn't available in this browser."));
    navigator.geolocation.getCurrentPosition(
      (p) => setForm((f) => ({ ...f, fromLat: p.coords.latitude.toFixed(5), fromLng: p.coords.longitude.toFixed(5) })),
      () => dispatch(toast("error", "Couldn't get your location. Check the browser permission.")),
      { timeout: 8000 },
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = check<K>(schema, form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    reset();
    await run({ from: { lat: Number(form.fromLat), lng: Number(form.fromLng) }, to: { lat: Number(form.toLat), lng: Number(form.toLng) } });
  };

  return (
    <>
      <PageHeader title="Navigation" subtitle="Straight-line distance, heading and walking time, computed by the navigation microservice." />
      <div className="grid g2">
        <Card title="Plan a route" action={<Route size={20} className="muted" />}>
          <form onSubmit={submit} noValidate className="stack">
            <fieldset className="coords">
              <legend>From</legend>
              <div className="chips">{PRESETS.map((p) => <button type="button" key={p.name} className="chip" onClick={() => preset("from", p)}>{p.name}</button>)}</div>
              <div className="two">
                <Field label="Latitude" inputMode="decimal" value={form.fromLat} onChange={set("fromLat")} error={errors.fromLat} />
                <Field label="Longitude" inputMode="decimal" value={form.fromLng} onChange={set("fromLng")} error={errors.fromLng} />
              </div>
              <button type="button" className="link-btn" onClick={locate}><LocateFixed size={14} /> Use my location</button>
            </fieldset>
            <fieldset className="coords">
              <legend>To</legend>
              <div className="chips">{PRESETS.map((p) => <button type="button" key={p.name} className="chip" onClick={() => preset("to", p)}>{p.name}</button>)}</div>
              <div className="two">
                <Field label="Latitude" inputMode="decimal" value={form.toLat} onChange={set("toLat")} error={errors.toLat} />
                <Field label="Longitude" inputMode="decimal" value={form.toLng} onChange={set("toLng")} error={errors.toLng} />
              </div>
            </fieldset>
            {error && <Banner kind="error">{errorMessage(error)}</Banner>}
            <Button type="submit" block loading={isLoading}><Navigation2 size={16} /> Get directions</Button>
          </form>
        </Card>

        <Card title="Result" subtitle="Great-circle (haversine) distance">
          {data ? (
            <div className="route-result">
              <Compass bearing={data.bearingDegrees} direction={data.direction} />
              <div className="stats">
                <div><span>Distance</span><strong>{formatDistance(data.distanceMeters)}</strong></div>
                <div><span>Heading</span><strong>{data.direction} · {data.bearingDegrees}°</strong></div>
                <div><span><Footprints size={14} /> Walking</span><strong>{data.walkingMinutes >= 90 ? `${(data.walkingMinutes / 60).toFixed(1)} h` : `${data.walkingMinutes} min`}</strong></div>
              </div>
              <p className="muted small">Straight-line estimate at 5 km/h. It doesn't follow roads.</p>
            </div>
          ) : (
            <div className="empty"><Navigation2 size={34} /><p>Pick two places and press <b>Get directions</b>.</p></div>
          )}
        </Card>
      </div>
    </>
  );
}
