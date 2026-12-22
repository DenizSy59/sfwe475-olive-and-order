import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/session";
import { STATUSES } from "@/lib/domain/types";
import { listQueue } from "@/lib/services/returns";
import { Page, Problem, SpecialLabel, StatusBadge } from "../_components/ui";
import { formatDateTime } from "../_lib/format";
import { load } from "../_lib/load";

export const metadata: Metadata = { title: "Return queue" };

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const query = await searchParams;
  const viewer = await getViewer();
  const { data: queue, problem } = await load(() => listQueue(viewer, query));
  if (problem) return <Problem problem={problem} />;

  const href = (page: number, status = queue.status) => ({
    pathname: "/staff",
    query: { ...(status ? { status } : {}), page },
  });
  // a page number past the end goes to the last real page
  if (queue.page > queue.pageCount) {
    redirect(`/staff?${new URLSearchParams({ ...(queue.status ? { status: queue.status } : {}), page: String(queue.pageCount) })}`);
  }

  return (
    <Page title="Return queue">
      <nav aria-label="Filter by status" className="filters">
        <Link href="/staff" className={`btn btn-sm btn-flat ${queue.status ? "btn-default" : "btn-primary"}`} aria-current={queue.status ? undefined : "page"}>
          All
        </Link>{" "}
        {STATUSES.map((status) => (
          <Link key={status} href={href(1, status)} className={`btn btn-sm btn-flat ${queue.status === status ? "btn-primary" : "btn-default"}`} aria-current={queue.status === status ? "page" : undefined}>
            {status}
          </Link>
        ))}
      </nav>

      <div className="box box-primary">
        <div className="box-header with-border">
          <h2 className="box-title">{queue.total} requests</h2>
        </div>
        {queue.items.length === 0 ? (
          <div className="box-body">No requests here.</div>
        ) : (
          <div className="box-body table-responsive no-padding">
            <table className="table table-hover table-striped">
              <thead>
                <tr>
                  <th scope="col">Request</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Order</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {queue.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link href={`/staff/returns/${item.id}`}>Return {item.id}</Link>
                      {item.isSpecialCase && <SpecialLabel />}
                    </td>
                    <td>{item.customerName}</td>
                    <td>{item.orderId}</td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td>{formatDateTime(item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="box-footer clearfix">
          <span className="pull-left text-muted">
            Page {queue.page} of {queue.pageCount} ({queue.total} requests)
          </span>
          <nav aria-label="Pages">
            <ul className="pagination pagination-sm no-margin pull-right">
              <li className={queue.page > 1 ? undefined : "disabled"}>
                {queue.page > 1 ? <Link href={href(queue.page - 1)}>« Newer</Link> : <span>« Newer</span>}
              </li>
              <li className={queue.page < queue.pageCount ? undefined : "disabled"}>
                {queue.page < queue.pageCount ? <Link href={href(queue.page + 1)}>Older »</Link> : <span>Older »</span>}
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </Page>
  );
}
