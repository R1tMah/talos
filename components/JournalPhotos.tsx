"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export function JournalPhotos({ entryId, editing }: { entryId: string; editing: boolean }) {
  const [folder, setFolder] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [shown, setShown] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const objectUrl = useRef("");
  const mounted = useRef(false);

  const load = useCallback(async (path: string) => {
    const bucket = createClient().storage.from("journal-photos");
    const results: string[] = [];
    for (;;) {
      const limit = 100;
      const { data, error } = await bucket.list(path, {
        limit, offset: results.length, sortBy: { column: "name", order: "asc" },
      });
      if (error) throw error;
      results.push(...data.map((item) => item.name));
      if (data.length < limit) return results;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    void (async () => {
      const { data } = await createClient().auth.getSession();
      if (!data.session) throw new Error();
      const path = `${data.session.user.id}/${entryId}`;
      const existing = await load(path);
      if (!current) return;
      setFolder(path);
      setNames(existing);
    })().catch(() => {
      if (current) setStatus("Couldn’t load photos.");
    });
    return () => {
      current = false;
      mounted.current = false;
      URL.revokeObjectURL(objectUrl.current);
    };
  }, [entryId, load]);

  async function run(job: () => Promise<void>, failure: string) {
    setBusy(true);
    setStatus("");
    try {
      await job();
    } catch {
      if (mounted.current) setStatus(failure);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <section aria-label="Journal photos">
      {editing && <label>Add photo <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
        disabled={!folder || busy} onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (file.size > 10 * 1024 * 1024) {
            setStatus("Choose a photo under 10 MB.");
            return;
          }
          void run(async () => {
            const name = crypto.randomUUID();
            const { error } = await createClient().storage.from("journal-photos").upload(`${folder}/${name}`, file);
            if (error) throw error;
            if (mounted.current) setNames((previous) => [...previous, name]);
          }, "Couldn’t upload photo. Choose the photo to try again.");
        }} /></label>}
      {status && <p role="status">{status}</p>}
      {names.map((name, index) => (
        <div key={name}>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => {
            void run(async () => {
              const { data, error } = await createClient().storage.from("journal-photos").download(`${folder}/${name}`);
              if (error) throw error;
              if (!mounted.current) return;
              URL.revokeObjectURL(objectUrl.current);
              objectUrl.current = URL.createObjectURL(data);
              setShown(name);
            }, "Couldn’t open photo.");
          }}>View photo {index + 1}</button>
          {editing && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => {
            if (!window.confirm("Delete this photo?")) return;
            void run(async () => {
              const { error } = await createClient().storage.from("journal-photos").remove([`${folder}/${name}`]);
              if (error) throw error;
              if (!mounted.current) return;
              setNames((previous) => previous.filter((item) => item !== name));
              if (shown === name) {
                URL.revokeObjectURL(objectUrl.current);
                setShown("");
              }
            }, "Couldn’t delete photo.");
          }}>Delete photo {index + 1}</button>}
          {shown === name && <img src={objectUrl.current} alt={`Journal photo ${index + 1}`} style={{ maxWidth: "100%" }} />}
        </div>
      ))}
    </section>
  );
}
