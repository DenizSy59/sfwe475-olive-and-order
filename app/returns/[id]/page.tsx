import type { Metadata } from "next";
import Link from "next/link";
import { getViewer } from "@/lib/auth/session";
import { IdSchema } from "@/lib/schemas";
import { getCustomerView } from "@/lib/services/returns";
import { Page, Panel, Problem, StatusBadge } from "../../_components/ui";
import { formatDateTime } from "../../_lib/format";
import { load } from "../../_lib/load";
import DeleteForm from "./DeleteForm";
import ShipForm from "./ShipForm";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = IdSchema.safeParse((await params).id);
  // only the number from the address; no order data goes into the title
  return { title: id.success ? `Return ${id.data}` : "Return" };
}

export default async function ReturnStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string; saved?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const viewer = await getViewer();
  const { data: view, problem } = await load(() => getCustomerView(viewer, id));
  if (problem) return <Problem problem={problem} />;

  return (
    <Page title={`Return ${view.id}`}>
      {query.new && (
        <p className="alert alert-success notice" role="status">
          Your request was saved. Its number is {view.id}.
        </p>
      )}
      {query.saved && (
        <p className="alert alert-success notice" role="status">
          Your changes were saved.
        </p>
      )}
      <p>
        Current status: <StatusBadge status={view.status} />
      </p>
      {view.status === "Requested" && (
        <p>
          <Link href={`/returns/${view.id}/edit`} className="btn btn-default">
            Edit request
          </Link>
        </p>
      )}
      {view.status === "Requested" && <DeleteForm id={view.id} />}
      <p>
        <Link href={`/orders/${view.orderId}`}>Back to order {view.orderId}</Link>
      </p>
      {view.isSpecialCase && !view.decision && (
        <p className="alert alert-warning warning">This is a special case. Staff are reviewing it.</p>
      )}
      {view.decision && (
        <p className={`alert ${view.decision.decision === "approved" ? "alert-success notice" : "alert-warning warning"}`}>
          Special review {view.decision.decision} on {formatDateTime(view.decision.at)}: {view.decision.reason}
        </p>
      )}

      {view.status === "Approved" && (
        <Panel title={view.shipment ? "Your parcel is on its way" : "Send it back"} colour="box-success">
          <div className="box-body">
            {view.shipment ? (
              <p>
                Sent with {view.shipment.carrier.toLowerCase()} on {formatDateTime(view.shipment.at)}. Tracking number:{" "}
                <strong>{view.shipment.trackingNumber}</strong>
              </p>
            ) : (
              <ol>
                <li>Pack the items listed below. You do not need to enter them again.</li>
                <li>Write this on the parcel:</li>
                <li>Send the parcel, then enter its tracking number here.</li>
              </ol>
            )}
            <div className="well">
              <strong>RMA-{view.id}</strong>
              <br />
              From: {view.customerName}, order {view.orderId}
              <br />
              To: Olive &amp; Order, returns warehouse
            </div>
            <ShipForm id={view.id} carrier={view.shipment?.carrier ?? ""} trackingNumber={view.shipment?.trackingNumber ?? ""} />
          </div>
        </Panel>
      )}

      <Panel title="Items">
        <div className="box-body no-padding">
          <table className="table table-striped">
            <tbody>
              {view.lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    {line.quantity} × {line.product}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="box-footer">
          <p>
            Reason: {view.reasonLabel}. {view.reason}
          </p>
          <p>You asked for: {view.outcome}. No money is moved by this app.</p>
        </div>
      </Panel>

      <Panel title="Progress" colour="box-info">
        <ol className="list-group list-group-unbordered box-body">
          {view.history.map((step) => (
            <li key={step.id} className="list-group-item">
              <StatusBadge status={step.status} /> <span className="pull-right text-muted">{formatDateTime(step.at)}</span>
            </li>
          ))}
        </ol>
      </Panel>
    </Page>
  );
}
