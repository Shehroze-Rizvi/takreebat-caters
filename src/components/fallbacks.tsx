"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button, Card, PageHeading, buttonClass } from "./ui";

/** Shown inside the workspace when a screen fails to load. */
export function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <>
      <PageHeading eyebrow="Something went wrong" title="This page did not load" subtitle="Nothing you entered elsewhere was lost. The connection to the database may have dropped for a moment." />
      <Card>
        <div className="flex gap-2">
          <Button onClick={() => retry()}>Try again</Button>
          <Link href="/" className={buttonClass("secondary")}>Go to dashboard</Link>
        </div>
      </Card>
    </>
  );
}

export function NotFoundScreen() {
  return (
    <>
      <PageHeading eyebrow="Not found" title="We could not find that" subtitle="It may have been removed, or the link may belong to a different account." />
      <Card><Link href="/" className={buttonClass("primary", "w-fit")}>Go to dashboard</Link></Card>
    </>
  );
}
