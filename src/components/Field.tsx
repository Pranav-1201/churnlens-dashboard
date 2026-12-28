import { useId, type ReactNode } from "react";

/** A labelled input with its hint and its problem, tied together for screen readers. */
export function Field({ label, hint, problem, children }: {
  label: string;
  hint?: ReactNode;
  problem?: string;
  children: (ids: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-medium">{label}</label>
      {children({ id, "aria-describedby": described || undefined, "aria-invalid": problem ? true : undefined })}
      {problem && <p id={`${id}-problem`} className="mt-2 text-sm font-medium text-risk">{problem}</p>}
      {hint && <p id={`${id}-hint`} className="mt-2 max-w-prose text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const FILE_INPUT = {
  type: "file",
  accept: ".csv,.tsv,.txt,text/csv",
  className: "block w-full max-w-md text-sm file:mr-4 file:min-h-11 file:rounded file:border file:border-solid file:border-input file:bg-card file:px-4 file:font-medium file:text-foreground",
} as const;
