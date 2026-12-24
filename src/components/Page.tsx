import { useEffect, type ReactNode } from "react";

/** The frame of every page: its title in the tab, one main heading and one opening sentence. */
export function Page({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = title === "ChurnLens" ? title : `${title} | ChurnLens`;
  }, [title]);
  return (
    <>
      <header className="max-w-3xl pb-8 pt-10 sm:pt-14">
        <h1 className="text-3xl leading-tight sm:text-4xl">{title}</h1>
        {lead && <p className="mt-4 max-w-prose text-lg text-muted-foreground">{lead}</p>}
      </header>
      {children}
    </>
  );
}

export function Section({ id, title, lead, children }: {
  id?: string;
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="border-t py-10">
      <h2 className="text-2xl">{title}</h2>
      {lead && <p className="mt-3 max-w-prose text-muted-foreground">{lead}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}
