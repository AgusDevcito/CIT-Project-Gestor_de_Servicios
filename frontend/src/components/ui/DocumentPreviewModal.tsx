import { useEffect, useState } from "react";
import { http } from "../../lib/http";
import { Alert } from "./Alert";
import { Button } from "./Button";
import { Modal } from "./Modal";
import { Skeleton } from "./Skeleton";

export interface DocumentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  endpoint: string | null;
  fileName?: string | null;
}

export function DocumentPreviewModal({
  open,
  onClose,
  title,
  endpoint,
  fileName,
}: DocumentPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [contentType, setContentType] = useState<string>("application/pdf");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !endpoint) {
      setBlobUrl(null);
      setError("");
      return;
    }

    let active = true;
    let currentUrl: string | null = null;
    setLoading(true);
    setError("");
    setBlobUrl(null);

    void http
      .get<Blob>(endpoint, { responseType: "blob" })
      .then((res) => {
        if (!active) return;
        const headerType = String(
          res.headers["content-type"] || res.data.type || "",
        ).toLowerCase();
        const isPdfByName = (fileName || "").toLowerCase().endsWith(".pdf");
        const resolvedType =
          headerType && headerType !== "application/octet-stream"
            ? headerType
            : isPdfByName
              ? "application/pdf"
              : "application/pdf";

        const typedBlob = new Blob([res.data], { type: resolvedType });
        currentUrl = URL.createObjectURL(typedBlob);
        setContentType(resolvedType);
        setBlobUrl(currentUrl);
      })
      .catch(() => {
        if (active) {
          setError(
            "No se pudo cargar el documento para visualizarlo. Verificá tu conexión o intentá nuevamente.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [open, endpoint, fileName]);

  const esImagen = contentType.startsWith("image/");

  const handleAbrirNuevaVentana = () => {
    if (!blobUrl) return;
    window.open(blobUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-4xl">
      <div className="space-y-4">
        {loading ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-[55vh] w-full rounded-lg" />
          </div>
        ) : error ? (
          <Alert variant="error">{error}</Alert>
        ) : blobUrl ? (
          esImagen ? (
            <img
              src={blobUrl}
              alt={fileName || title}
              className="max-h-[68vh] w-full rounded-lg border border-gh-border object-contain"
            />
          ) : (
            <iframe
              src={blobUrl}
              title={fileName || title}
              className="h-[68vh] w-full rounded-lg border border-gh-border bg-white"
            />
          )
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gh-border pt-3">
          <span className="truncate text-xs text-gh-muted">
            {fileName || "Documento adjunto"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {blobUrl && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAbrirNuevaVentana}
                >
                  Abrir en nueva ventana ↗
                </Button>
                <a
                  href={blobUrl}
                  download={fileName || "documento.pdf"}
                  className="inline-flex items-center gap-1.5 rounded-md bg-cit-accent px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cit-accent-hover"
                >
                  ⬇ Descargar
                </a>
              </>
            )}
            <Button type="button" size="sm" variant="secondary" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
