import { BasketReview } from "@/components/grocery/BasketReview";

// The link in the weekly approval email. No sign-in needed: the token in the URL is the credential,
// so the page sends no Referer that could leak it.
export const metadata = { title: "Review your basket – NutriPlan", referrer: "no-referrer" };

export default async function BasketReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { id } = await params;
  const { t = "" } = await searchParams;
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="container mx-auto px-4 py-6 max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Your grocery basket</h1>
        <BasketReview id={id} token={t} />
      </div>
    </main>
  );
}
