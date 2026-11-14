"use client";

import { Star, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

const MAX_PHOTOS = 6;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

type Photo = {
  id: string;
  storage_path: string;
  position: number;
  is_primary: boolean;
  url?: string;
};

export function PhotoUploader({ userId }: { userId: string }) {
  const supabase = createClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("photos")
      .select("id, storage_path, position, is_primary")
      .eq("user_id", userId)
      .order("position");
    if (error) return setError(error.message);
    const withUrls = await Promise.all(
      (data ?? []).map(async (p) => {
        const { data: signed } = await supabase.storage
          .from("photos")
          .createSignedUrl(p.storage_path, 3600);
        return { ...p, url: signed?.signedUrl };
      }),
    );
    setPhotos(withUrls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    if (photos.length + files.length > MAX_PHOTOS) {
      return setError(`You can upload up to ${MAX_PHOTOS} photos.`);
    }
    setBusy(true);
    try {
      let pos = photos.length;
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) throw new Error("Only image files are allowed.");
        if (file.size > MAX_BYTES) throw new Error("Each photo must be under 5 MB.");
        const ext = file.name.split(".").pop() || "jpg";
        const path = `${userId}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("photos")
          .upload(path, file, { cacheControl: "3600", upsert: false });
        if (upErr) throw upErr;
        const { error: insErr } = await supabase.from("photos").insert({
          user_id: userId,
          storage_path: path,
          position: pos,
          is_primary: photos.length === 0 && pos === 0,
        });
        if (insErr) throw insErr;
        pos++;
      }
      await load();
    } catch (e: any) {
      setError(e?.message ?? "Upload failed.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove(photo: Photo) {
    setBusy(true);
    setError(null);
    try {
      await supabase.storage.from("photos").remove([photo.storage_path]);
      await supabase.from("photos").delete().eq("id", photo.id);
      await load();
    } catch (e: any) {
      setError(e?.message ?? "Could not remove photo.");
    } finally {
      setBusy(false);
    }
  }

  async function makePrimary(photo: Photo) {
    setBusy(true);
    try {
      await supabase.from("photos").update({ is_primary: false }).eq("user_id", userId);
      await supabase.from("photos").update({ is_primary: true }).eq("id", photo.id);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        {photos.map((p) => (
          <div key={p.id} className="group relative aspect-square overflow-hidden rounded-lg border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.url}
              alt="Profile photo"
              className="h-full w-full object-cover"
            />
            {p.is_primary && (
              <span className="absolute left-1 top-1 rounded bg-primary px-1.5 py-0.5 text-[10px] text-primary-foreground">
                Primary
              </span>
            )}
            <div className="absolute inset-x-1 bottom-1 flex justify-between opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={() => makePrimary(p)}
                disabled={busy || p.is_primary}
                className="rounded bg-background/90 p-1 disabled:opacity-40"
                aria-label="Set as primary"
              >
                <Star className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => remove(p)}
                disabled={busy}
                className="rounded bg-background/90 p-1 text-destructive"
                aria-label="Remove photo"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}

        {photos.length < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-muted-foreground hover:bg-accent"
          >
            <Upload className="h-5 w-5" />
            <span className="text-xs">{busy ? "Uploading…" : "Add"}</span>
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => onFiles(e.target.files)}
      />

      {error && <p className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">
        {photos.length}/{MAX_PHOTOS} photos · JPG/PNG · up to 5 MB each
      </p>
    </div>
  );
}
