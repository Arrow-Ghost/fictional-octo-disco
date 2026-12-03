import { CheckCircle2, ImageUp, ScanSearch, ShieldAlert, Trash2, UploadCloud } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { PageHeader } from "../components/Layout";
import { Banner, Button, Card } from "../components/ui";
import { errorMessage, useAnalyzeMutation } from "../lib/api";
import { formatBytes } from "../lib/hooks";

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const MAX = 5 * 1024 * 1024;

const COPY = {
  detection: {
    icon: ScanSearch,
    title: "Detection",
    subtitle: "Object, currency and face detection.",
    action: "Analyse image",
    caps: ["Objects", "Currency", "Faces"],
    list: "detections" as const,
  },
  safety: {
    icon: ShieldAlert,
    title: "Safety scan",
    subtitle: "Hazard detection for fire and knives.",
    action: "Scan for hazards",
    caps: ["Fire", "Knife"],
    list: "hazards" as const,
  },
};

interface Finding { label?: unknown; confidence?: unknown }

export default function ImageTool({ service }: { service: "detection" | "safety" }) {
  const copy = COPY[service];
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [run, { data, isLoading, error, reset }] = useAnalyzeMutation();

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const accept = useCallback((f: File | undefined) => {
    reset();
    setProblem(undefined);
    if (!f) return;
    // These checks are for convenience only. The server re-checks the real bytes.
    if (!ALLOWED.includes(f.type)) return setProblem("Choose a JPEG, PNG or WebP image.");
    if (f.size > MAX) return setProblem("That file is over 5 MB.");
    setFile(f);
  }, [reset]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    accept(e.dataTransfer.files[0]);
  };

  const findings = ((data && (data[copy.list] as Finding[] | undefined)) ?? []);
  const Icon = copy.icon;

  return (
    <>
      <PageHeader title={copy.title} subtitle={copy.subtitle} />
      <div className="grid g2">
        <Card title="Image" action={<Icon size={20} className="muted" />}>
          <div
            className={`dropzone ${over ? "over" : ""} ${preview ? "has" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
          >
            {preview ? (
              <img src={preview} alt="Selected upload preview" />
            ) : (
              <button type="button" className="drop-empty" onClick={() => input.current?.click()}>
                <UploadCloud size={34} />
                <strong>Drop an image here</strong>
                <span>or click to browse · JPEG, PNG, WebP · up to 5 MB</span>
              </button>
            )}
          </div>
          <input ref={input} type="file" accept={ALLOWED.join(",")} hidden onChange={(e) => { accept(e.target.files?.[0]); e.target.value = ""; }} />
          {problem && <Banner kind="error">{problem}</Banner>}
          {error && <Banner kind="error">{errorMessage(error)}</Banner>}
          <div className="row gap">
            <Button loading={isLoading} disabled={!file} onClick={() => file && void run({ service, file })}><Icon size={16} /> {copy.action}</Button>
            {file && <Button variant="ghost" onClick={() => { setFile(null); reset(); }}><Trash2 size={16} /> Clear</Button>}
            {!file && <Button variant="outline" onClick={() => input.current?.click()}><ImageUp size={16} /> Choose file</Button>}
          </div>
          {file && <p className="muted small">{file.name.length > 40 ? `${file.name.slice(0, 37)}…` : file.name} · {formatBytes(file.size)}</p>}
        </Card>

        <Card title="Result">
          {data ? (
            <div className="stack">
              {data.status === "model_not_connected" && (
                <Banner kind="info"><span><strong>No model connected yet.</strong> Your image went through the full secure pipeline, but nothing was classified, so no results are shown.</span></Banner>
              )}
              <div className="caps">
                <span className="muted small">Supports</span>
                {copy.caps.map((c) => <span key={c} className="chip static">{c}</span>)}
              </div>
              {findings.length > 0 && (
                <ul className="findings">
                  {findings.map((f, i) => (
                    <li key={i}><strong>{String(f.label ?? "Item")}</strong>{typeof f.confidence === "number" && <span>{Math.round(f.confidence * 100)}%</span>}</li>
                  ))}
                </ul>
              )}
              <h3 className="mini-title">Secure pipeline</h3>
              <ol className="pipeline">
                <li><CheckCircle2 size={16} /> <span>Type verified from file contents <small>{data.pipeline.originalType}</small></span></li>
                <li><CheckCircle2 size={16} /> <span>Re-encoded and metadata removed <small>{formatBytes(data.pipeline.originalBytes)} → {formatBytes(data.pipeline.sanitizedBytes)}</small></span></li>
                <li><CheckCircle2 size={16} /> <span>Sent to the {data.service} service with a 60-second internal token</span></li>
              </ol>
              <h3 className="mini-title">Image details</h3>
              <div className="stats three">
                <div><span>Size</span><strong>{data.image.width}×{data.image.height}</strong></div>
                <div><span>Brightness</span><strong>{Math.round(data.image.brightness * 100)}%</strong></div>
                <div><span>Dominant</span>
                  <svg width="46" height="22" viewBox="0 0 46 22" role="img" aria-label="Dominant colour swatch">
                    <rect width="46" height="22" rx="6" fill={`rgb(${data.image.dominant.join(",")})`} />
                  </svg>
                </div>
              </div>
            </div>
          ) : (
            <div className="empty"><Icon size={34} /><p>Add an image and run the {service === "detection" ? "analysis" : "scan"} to see results.</p></div>
          )}
        </Card>
      </div>
    </>
  );
}
