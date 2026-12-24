"use client";
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return <div className="mx-auto max-w-md py-20 text-center"><h1>This page didn&apos;t load</h1><p className="mt-3 text-soft">Your records are safe. It&apos;s usually a brief connection problem.</p><button className="btn btn-lime mt-6" onClick={reset}>Try again</button></div>;
}
