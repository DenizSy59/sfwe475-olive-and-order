import type { Metadata } from "next";
import Link from "next/link";
import { getViewer } from "@/lib/auth/session";
import { getEditView } from "@/lib/services/returns";
import { Page, Panel, Problem } from "../../../_components/ui";
import { load } from "../../../_lib/load";
import ReturnForm from "../../../orders/[id]/ReturnForm";

export const metadata: Metadata = { title: "Edit return" };

export default async function EditReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  const { data: view, problem } = await load(() => getEditView(viewer, id));
  if (problem) return <Problem problem={problem} />;

  return (
    <Page title={`Edit return ${view.id}`} subtitle={`order ${view.orderId}`}>
      <p>
        <Link href={`/returns/${view.id}`}>← Back without saving</Link>
      </p>
      <Panel title="Your request">
        <div className="box-body">
          <ReturnForm
            orderId={view.orderId}
            lines={view.lines}
            canReturn
            edit={{ id: view.id, special: view.isSpecialCase, fields: view.fields }}
          />
        </div>
      </Panel>
    </Page>
  );
}
