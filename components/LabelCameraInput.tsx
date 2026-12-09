"use client";

/**
 * The camera input. `capture` opens the rear camera on a phone and the file picker on a
 * desktop. Its value is cleared after each pick so the same photo can be chosen again.
 */
export function LabelCameraInput({ onPhoto, className, children, label }: {
  onPhoto: (f: File) => void; className: string; children: React.ReactNode; label: string;
}) {
  return (
    <label className={className} aria-label={label} title={label}>
      {children}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPhoto(f);
        }}
      />
    </label>
  );
}
