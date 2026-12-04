import { http } from "../lib/http";

export const ALLOWED_IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export const validateImageFile = (file: File): string | null => {
  const lower = file.name.toLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return "Formato no válido. Solo se permiten imágenes PNG, JPG o WEBP.";
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
    return "La imagen no puede estar vacía ni superar los 5 MB.";
  }
  return null;
};

export const uploadImagen = async (file: File): Promise<string> => {
  const formData = new FormData();
  formData.append("imagen", file);
  const { data } = await http.post<{ url: string; filename: string }>(
    "/media/imagen",
    formData,
  );
  return data.url;
};
