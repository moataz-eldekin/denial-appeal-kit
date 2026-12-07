import { connection } from "next/server";
import { NewVisitForm } from "@/components/visit/NewVisitForm";
import { PageHeading } from "@/components/ui/Card";
import { requirePageUser } from "@/lib/auth";
import { listSamples } from "@/lib/samples";
import { listServices } from "@/lib/criteria";

export default async function NewVisitPage() {
  await connection();
  await requirePageUser("provider");
  const samples = await listSamples();
  return (
    <div className="flex flex-col">
      <section className="mx-auto w-full max-w-[1200px] px-6 pt-10 pb-12">
        <PageHeading before="New" highlight="denial">
          Paste the denial letter and the visit note, add the policy text if you have it, and fill in the claim form. The app tells you whether to appeal, fix and resubmit, or wait. You sign any appeal before it goes anywhere.
        </PageHeading>
      </section>
      <section className="bg-cream">
        <div className="mx-auto w-full max-w-[880px] px-6 py-12">
          <NewVisitForm samples={samples} services={listServices()} />
        </div>
      </section>
    </div>
  );
}
