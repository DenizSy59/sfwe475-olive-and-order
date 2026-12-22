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

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string; q?: string }> }) {
  const query = await searchParams;
  const viewer = await getViewer();
  const { data: queue, problem } = await load(() => listQueue(viewer, query));
  if (problem) return <Problem problem={problem} />;

  // the status filter and the search stay when moving between pages
  const params = (page: number, status = queue.status) => ({
    ...(status ? { status } : {}),
    ...(queue.search ? { q: queue.search } : {}),
    page: String(page),
  });
  const href = (page: number, status = queue.status) => ({ pathname: "/staff", query: params(page, status) });
  // a page number past the end goes to the last real page
  if (queue.page > queue.pageCount) {
    redirect(`/staff?${new URLSearchParams(params(queue.pageCount))}`);
  }

  return (
    <Page title="Return queue">
      <nav aria-label="Filter by status" className="filters">
        <Link href={queue.search ? { pathname: "/staff", query: { q: queue.search } } : "/staff"} className={`btn btn-sm btn-flat ${queue.status ? "btn-default" : "btn-primary"}`} aria-current={queue.status ? undefined : "page"}>
          All
        </Link>{" "}
        {STATUSES.map((status) => (
          <Link key={status} href={href(1, status)} className={`btn btn-sm btn-flat ${queue.status === status ? "btn-primary" : "btn-default"}`} aria-current={queue.status === status ? "page" : undefined}>
            {status}
          </Link>
        ))}
      </nav>

      {/* a plain GET form: the search is in the address, so it survives a refresh */}
      <form action="/staff" role="search" className="form-inline">
        {queue.status && <input type="hidden" name="status" value={queue.status} />}
        <label htmlFor="q">Search by order number or customer name</label>{" "}
        <input key={queue.search} id="q" name="q" type="search" maxLength={50} defaultValue={queue.search} className="form-control" />{" "}
        <button type="submit" className="btn btn-primary">
          Search
        </button>{" "}
        {queue.search && <Link href={queue.status ? { pathname: "/staff", query: { status: queue.status } } : "/staff"}>Clear</Link>}
      </form>

      <div className="box box-primary">
        <div className="box-header with-border">
          <h2 className="box-title">{queue.total} requests</h2>
        </div>
        {queue.items.length === 0 ? (
          <div className="box-body">{queue.search ? `No requests match "${queue.search}".` : "No requests here."}</div>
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
