import paths from "./icon-paths.json";

export type IconName = keyof typeof paths;

/** Original OCCUR line icons (24px grid, currentColor). Module icons are m-<key>. */
export function Icon({ name, size = 20, className, label }: { name: string; size?: number; className?: string; label?: string }) {
  const d = (paths as Record<string, string>)[name] ?? paths.file;
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={name.startsWith("m-") ? 1.8 : 2}
      strokeLinecap="round" strokeLinejoin="round" className={className}
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
      dangerouslySetInnerHTML={{ __html: d }}
    />
  );
}
