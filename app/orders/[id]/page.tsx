import type { Metadata } from "next";
import Link from "next/link";
import { getViewer } from "@/lib/auth/session";
import { IdSchema } from "@/lib/schemas";
import { formatDate } from "@/lib/domain/eligibility";
import { getOrderForViewer } from "@/lib/services/orders";
import { Page, Panel, Problem, StatusBadge } from "../../_components/ui";
import { load } from "../../_lib/load";
import ReturnForm from "./ReturnForm";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = IdSchema.safeParse((await params).id);
  // only the number from the address; no order data goes into the title
  return { title: id.success ? `Order ${id.data}` : "Order" };
}

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deleted?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const deleted = IdSchema.safeParse(query.deleted);
  const viewer = await getViewer();
  const { data: order, problem } = await load(() => getOrderForViewer(viewer, id));
  if (problem) return <Problem problem={problem} />;
  const anythingLeft = order.lines.some((line) => line.remaining > 0);

  return (
    <Page title={`Order ${order.id}`} subtitle={`placed ${formatDate(order.orderDate)}`}>
      {deleted.success && (
        <p className="alert alert-success notice" role="status">
          Return {deleted.data} was deleted.
        </p>
      )}
      {order.canReturn ? (
        <p className="alert alert-success notice">
          {order.specialApproved
            ? "A special review was approved for this order, so you can return items."
            : `You can return items until ${formatDate(order.lastReturnDay)}.`}
        </p>
      ) : (
        <p className="alert alert-warning warning">{order.windowMessage} You can still ask for a special review.</p>
      )}

      {order.returns.length > 0 && (
        <Panel title="Your return requests" colour="box-info">
          <div className="box-body no-padding">
            <table className="table table-hover">
              <tbody>
                {order.returns.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/returns/${r.id}`}>Return {r.id}</Link>
                      {r.status === "Approved" && (
                        <>
                          {" · "}
                          <Link href={`/returns/${r.id}`}>Send it back</Link>
                        </>
                      )}
                    </td>
                    <td className="text-right">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Panel title="Start a return">
        <div className="box-body">
          {order.waiting ? (
            <p>
              Return {order.waiting.id} is waiting for a decision, so you cannot start another one yet.{" "}
              {order.waiting.status === "Requested" && <Link href={`/returns/${order.waiting.id}/edit`}>Edit return {order.waiting.id}</Link>}
            </p>
          ) : anythingLeft ? (
            // folded once there is a return, so it does not look like a request to type it all again
            <details key={order.returns.length} open={order.returns.length === 0}>
              <summary className={order.returns.length === 0 ? "sr-only" : "btn btn-primary btn-lg"}>Start a new return</summary>
              <ReturnForm orderId={order.id} lines={order.lines} canReturn={order.canReturn} />
            </details>
          ) : (
            <p>Every item of this order is already in a return request.</p>
          )}
        </div>
      </Panel>
    </Page>
  );
}
