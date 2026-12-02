import { useEffect, type ReactNode } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { LEGAL } from "@/lib/legal";

export default function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | ${LEGAL.marca}`;
    window.scrollTo(0, 0);
    return () => { document.title = previousTitle; };
  }, [title]);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <h1 className="font-artisan text-3xl font-bold sm:text-4xl">{title}</h1>
        <p className="mb-6 mt-2 text-sm text-muted-foreground">Versão {LEGAL.versao}</p>
        <article className="space-y-7 rounded-lg border bg-card p-5 leading-relaxed text-muted-foreground sm:p-8 [&_h2]:mb-2 [&_h2]:font-artisan [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_a]:text-primary [&_a]:underline [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
          {children}
        </article>
      </main>
      <Footer />
    </div>
  );
}
