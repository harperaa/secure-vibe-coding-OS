import { Show } from '@clerk/nextjs'
import CustomClerkPricing from "../../../components/custom-clerk-pricing";

function UpgradeCard() {
  return (
    <>
      <div className="mx-auto max-w-2xl space-y-4 text-center">
        <h1 className="text-center text-2xl font-semibold lg:text-3xl">Upgrade to a paid plan</h1>
        <p>This page is available on paid plans. Choose a plan that fits your needs.</p>
      </div>
      <div className="px-8 lg:px-12">
        <CustomClerkPricing />
      </div>
    </>
  )
}


function FeaturesCard() {
  return (
    <div className="px-4 lg:px-6">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Advanced features</h1>
        </div>
        <div className="rounded-lg border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">Page with advanced features</h2>
            <p className="text-muted-foreground">
              Access to advanced features.
            </p>
          </div>
        </div>
      </div>
    )
}


export default function TeamPage() {
  return (
    <Show
    when={(has) => {
      // List every paid plan slug from your Clerk Dashboard here; a plan that is missing is locked out.
      // Never check for the absence of the free plan: has() is also false when the plan is unknown.
      return has({ plan: "starter" }) || has({ plan: "hobby" }) || has({ plan: "pro" })
    }}
      fallback={<UpgradeCard/>}
    >
      <FeaturesCard />
    </Show>
  )
} 