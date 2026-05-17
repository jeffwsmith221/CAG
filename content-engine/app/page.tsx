import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <div className="max-w-2xl w-full text-center space-y-8">
        <div className="flex items-center justify-center gap-3">
          <span
            aria-hidden
            className="inline-block h-4 w-4 rounded-full"
            style={{ background: "var(--brand-red)" }}
          />
          <span
            aria-hidden
            className="inline-block h-4 w-4 rounded-full"
            style={{ background: "var(--brand-white)" }}
          />
          <span
            aria-hidden
            className="inline-block h-4 w-4 rounded-full"
            style={{ background: "var(--brand-teal)" }}
          />
        </div>
        <h1
          className="text-5xl font-extrabold tracking-tight"
          style={{ color: "var(--brand-white)" }}
        >
          Cagliari <span style={{ color: "var(--brand-red)" }}>Content Engine</span>
        </h1>
        <p className="text-lg opacity-80">
          Foundation is online. The studio, workflow canvas, and AI agents land in
          the upcoming tasks.
        </p>
        <Button size="lg">Forza Cagliari · Rossoblù</Button>
      </div>
    </main>
  );
}
