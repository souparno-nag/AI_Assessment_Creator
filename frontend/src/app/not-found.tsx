import Link from "next/link";

export default function NotFound() {
  return (
    <section className="grid justify-items-start gap-4 py-6">
      <h1 className="font-display text-[32px] font-bold">This page doesn&apos;t exist</h1>
      <p className="text-muted">The address may be mistyped, or the page has moved.</p>
      <Link href="/assignments" className="btn-primary">
        Go to papers
      </Link>
    </section>
  );
}
