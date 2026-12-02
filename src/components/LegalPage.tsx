import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, type ReactNode } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { LEGAL } from "@/lib/legal";

export default function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  useDocumentTitle(title);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <h1 className="font-artisan text-3xl font-bold sm:text-4xl">{title}</h1>
        <p className="mb-6 mt-2 text-sm text-muted-foreground">Versão {LEGAL.versao}</p>
        <article className="space-y-7 rounded-lg border bg-card p-5 leading-relaxed text-muted-foreground sm:p-8 [&_h2]:mb-2 [&_h2]:font-artisan [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_a]:text-primary-text [&_a]:underline [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
          {children}
        </article>
      </main>
      <Footer />
    </div>
  );
}
