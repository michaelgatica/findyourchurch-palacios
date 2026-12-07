"use client";

import Link from "next/link";

export default function AdminError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="admin-content">
      <section className="panel" role="alert">
        <h1>We couldn&apos;t load this admin page</h1>
        <p>If you just saved a decision, it may have completed. Check the updates list before submitting it again.</p>
        <div className="button-row">
          <button type="button" className="button button--primary" onClick={retry}>Try loading again</button>
          <Link href="/admin/updates" className="button button--ghost">Back to updates</Link>
        </div>
      </section>
    </div>
  );
}
