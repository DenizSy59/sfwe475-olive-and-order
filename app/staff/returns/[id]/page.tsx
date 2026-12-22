import type { Metadata } from "next";
import Link from "next/link";
import { getViewer } from "@/lib/auth/session";
import { IdSchema } from "@/lib/schemas";
import { formatDate } from "@/lib/domain/eligibility";
import { nextStatuses } from "@/lib/domain/status";
import { getStaffView } from "@/lib/services/returns";
import { Page, Panel, Problem, SpecialLabel, StatusBadge } from "../../../_components/ui";
import { formatDateTime } from "../../../_lib/format";
import { load } from "../../../_lib/load";
import { InspectionForm, NoteForm, StatusForm } from "./forms";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = IdSchema.safeParse((await params).id);
  // only the number from the address; no order data goes into the title
  return { title: id.success ? `Handle return ${id.data}` : "Handle return" };
}

export default async function StaffReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  const { data: view, problem } = await load(() => getStaffView(viewer, id));
  if (problem) return <Problem problem={problem} />;

  const role = viewer?.kind === "user" ? viewer.user.role : "customer";
  const next = nextStatuses(view.status, role, view.isSpecialCase)
    .filter((status) => status !== "Inspected")
    .filter((status) => status !== "Requested" || !view.isSpecialCase);
  // Shown from "Approved" on, so the server's refusal of an early inspection can be seen.
  const canInspect = role === "warehouse" && (view.status === "Approved" || view.status === "Received");

  return (
    <Page title={`Return ${view.id}`} subtitle={`order ${view.orderId}`}>
      <p>
        <Link href="/staff">← Back to the queue</Link>
      </p>
      <p>
        <StatusBadge status={view.status} />
        {view.isSpecialCase && <SpecialLabel />}
      </p>
      {view.customerExplanation && (
        <p className="alert alert-warning warning">Customer explains: {view.customerExplanation}</p>
      )}

      <div className="row">
        <div className="col-md-7">
          <Panel title="Items">
            <div className="box-body">
              <p>
                {view.customerName}, order placed {formatDate(view.orderDate)}. Wants: {view.outcome}.
              </p>
              <ul>
                {view.lines.map((line) => (
                  <li key={line.id}>
                    {line.quantity} × {line.product}
                    {line.inspection && <strong> ({line.inspection})</strong>}
                  </li>
                ))}
              </ul>
              <p>
                Reason: {view.reasonLabel}. {view.reason}
              </p>
              {view.shippedAt && (
                <p>
                  Sent back with {view.carrier?.toLowerCase()} on {formatDateTime(view.shippedAt)}. Tracking:{" "}
                  <strong>{view.trackingNumber}</strong>
                </p>
              )}
            </div>
          </Panel>

          <Panel title="Next step" colour="box-success">
            <div className="box-body">
              {next.length === 0 && !canInspect && <p>Nothing for your role to do at this status.</p>}
              {/* kept mounted so the success message stays after the buttons change */}
              <StatusForm id={view.id} seen={view.history.length} next={next} needsReason={next.includes("Requested") || (view.isSpecialCase && (role === "support" || role === "admin"))} />
              {canInspect && <InspectionForm id={view.id} lines={view.lines} />}
            </div>
          </Panel>

          {view.decisions.length > 0 && (
            <Panel title="Special case decisions" colour="box-warning">
              <ul className="list-group list-group-unbordered box-body">
                {view.decisions.map((d) => (
                  <li key={d.id} className="list-group-item">
                    <strong>{d.decision}</strong> by {d.decidedBy}, {formatDateTime(d.createdAt)}: {d.reason}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <div className="col-md-5">
          <Panel title="Internal notes" colour="box-warning">
            <div className="box-body">
              <p className="text-muted">Customers never see these.</p>
              {view.notes.length === 0 && <p>No notes yet.</p>}
              {view.notes.map((note) => (
                <div key={note.id} className="well well-sm">
                  <p>{note.text}</p>
                  <small className="text-muted">
                    {note.author}, {formatDateTime(note.createdAt)}
                  </small>
                </div>
              ))}
              {role === "support" && <NoteForm id={view.id} />}
            </div>
          </Panel>

          <Panel title="History" colour="box-info">
            <ol className="list-group list-group-unbordered box-body">
              {view.history.map((step) => (
                <li key={step.id} className="list-group-item">
                  <StatusBadge status={step.to} /> {step.changedBy}
                  {step.from === step.to && " changed the request"}
                  <div className="text-muted small">{formatDateTime(step.changedAt)}</div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
